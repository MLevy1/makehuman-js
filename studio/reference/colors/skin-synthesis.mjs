import {linear,srgb,clamp,center,robust,lab} from './core.mjs?v=14';
export const REGIONS=[['face','Head / face'],['neck','Neck'],['chest','Chest'],['abdomen','Abdomen'],['back','Back'],['hips','Hips / seat'],['arms','Arms'],['hands','Hands'],['legs','Legs'],['feet','Feet'],['underarms','Underarms'],['lips','Lips'],['areolae','Areolae']];
const labels=Object.fromEntries(REGIONS);
export const LOCATIONS=[['Forehead','Head / face'],['Left cheek','Head / face'],['Right cheek','Head / face'],['Chin','Head / face'],['Left ear','Head / face'],['Right ear','Head / face'],['Front neck','Neck'],['Back neck','Neck'],['Upper chest','Chest'],['Abdomen','Abdomen'],['Upper back','Back'],['Lower back','Back'],['Hip','Hips / seat'],['Left upper arm','Arms'],['Right upper arm','Arms'],['Left forearm','Arms'],['Right forearm','Arms'],['Left hand','Hands'],['Right hand','Hands'],['Left thigh','Legs'],['Right thigh','Legs'],['Left calf','Legs'],['Right calf','Legs'],['Left foot','Feet'],['Right foot','Feet'],['Underarm','Underarms']];
export function regionKey(name,family='Skin'){
 if(family==='Lips')return 'lips';if(family==='Pigmentation / areola'&&/areola|nipple/i.test(name))return 'areolae';if(family!=='Skin')return null;
 const s=String(name).toLowerCase();
 for(const [key,label] of REGIONS)if(s===key||s===label.toLowerCase())return key;
 return /lip/.test(s)?'lips':/areola|nipple/.test(s)?'areolae':/under.?arm|armpit/.test(s)?'underarms':/face|head|cheek|forehead|chin|nose|\bear\b|jaw|temple/.test(s)?'face':/neck|throat/.test(s)?'neck':/chest|breast|sternum/.test(s)?'chest':/abdomen|belly|stomach|waist/.test(s)?'abdomen':/back/.test(s)?'back':/hip|seat|butt|pelvis/.test(s)?'hips':/hand|palm|finger|knuckle/.test(s)?'hands':/arm|elbow|shoulder/.test(s)?'arms':/foot|feet|toe|sole|ankle/.test(s)?'feet':/leg|thigh|calf|knee|shin/.test(s)?'legs':/torso|trunk/.test(s)?'chest':null;
}
const weighted=(entries)=>[0,1,2].map(i=>entries.reduce((s,e)=>s+e.c[i]*e.w,0)/entries.reduce((s,e)=>s+e.w,0));
export function skinPlan(profiles,overrides={},variation=100){
 const by=new Map(),unknown=[];
 for(const p of profiles){const key=regionKey(p.region,p.family);if(!key){if(p.family==='Skin')unknown.push(p.region);continue;}if(!by.has(key))by.set(key,[]);const direct=(p.direct??p.samples)>0,strong=(p.absolute||0)>0,linked=(p.linked||0)>0;by.get(key).push({c:p.observedBase||p.baseColor,w:Math.sqrt(Math.max(1,p.photos))*(strong?1.7:direct?1:.22),direct,strong,linked,p});}
 const broad=[...by].filter(([k])=>!['lips','areolae'].includes(k)).flatMap(([,v])=>v);
 if(!broad.length)return null;
 const good=broad.filter(e=>e.direct),global=weighted(good.length?good:broad);
 const rows=REGIONS.map(([key,label])=>{
  const entries=by.get(key)||[],fine=['lips','areolae'].includes(key);
  const direct=entries.some(e=>e.direct),strong=entries.some(e=>e.strong),linked=entries.some(e=>e.linked);
  const measured=entries.length?weighted(entries):null,mix=strong?.92:direct?.76:.20;
  let color=measured?global.map((v,i)=>v+(measured[i]-v)*Math.min(1,mix*variation/100)):global.slice();
  if(fine&&!measured)color=null; // preserve native anatomical pigment instead
  const manual=Array.isArray(overrides[key])&&overrides[key].length===3&&overrides[key].every(x=>Number.isFinite(x)&&x>=0&&x<=1);
  if(manual)color=overrides[key].slice();
  return {key,label,color,measured,status:manual?'Edited':!measured?'Inferred from complexion':strong?'Calibrated estimate':!direct?'Shade only · inferred':linked?'Linked estimate':'Photo estimate',support:manual?1:strong?.92:direct?.76:measured?.20:0};
 });
 return {global,rows,unknown,unanchored:!broad.some(e=>e.strong),shadeOnly:!good.length};
}
const srgbLut=Array.from({length:256},(_,i)=>linear(i/255));
const ratio=(a,b)=>Math.log2((a+.008)/(b+.008));
export function synthesizeSkin(source,width,height,masks,size,plan,strength=1){
 if(masks.length!==REGIONS.length||masks.some(m=>m.length!==size*size)||!plan)throw Error('Invalid skin atlas');
 // Determine representative source tone from each actual anatomical UV region.
 const samples=REGIONS.map(()=>[]),globalSamples=[];
 for(let y=0;y<size;y+=2)for(let x=0;x<size;x+=2){
  const at=y*size+x,k=(Math.min(height-1,Math.floor((y+.5)*height/size))*width+Math.min(width-1,Math.floor((x+.5)*width/size)))*4;
  if(source[k+3]<220)continue;const c=[srgbLut[source[k]],srgbLut[source[k+1]],srgbLut[source[k+2]]];
  const l=lab(c);if(l[0]<.12||l[0]>.98||Math.hypot(l[1],l[2])>.25)continue;
  const fine=Math.max(masks[11][at],masks[12][at]);for(let i=0;i<masks.length;i++)if(masks[i][at]>155&&(i>=11||fine<40))samples[i].push(c);
  if(fine<40&&[2,3,4,5,6,8].some(i=>masks[i][at]>155))globalSamples.push(c);
 }
 if(globalSamples.length<40)throw Error('Base skin or region mask does not match the MakeHuman UV layout.');
 const base=center(robust(globalSamples)),global=plan.global.map((v,k)=>clamp(ratio(v,base[k]),-3,3));
 const gains=plan.rows.map((r,i)=>{
  if(!r.color||samples[i].length<6||(!r.measured&&r.status!=='Edited'))return global;
  const native=center(robust(samples[i]));return r.color.map((v,k)=>clamp(ratio(v,native[k]),-3,3));
 });
 // Smooth, normalized contributions. Unsampled regions retain source differences.
 const n=size*size,fields=[0,1,2].map(()=>new Float32Array(n));
 for(let i=0;i<n;i++){
  let total=0;const a=[0,0,0];
  for(let r=0;r<masks.length;r++){if(gains[r]===global)continue;const w=masks[r][i]/255;total+=w;for(let k=0;k<3;k++)a[k]+=w*(gains[r][k]-global[k]);}
  for(let k=0;k<3;k++)fields[k][i]=(global[k]+a[k]/Math.max(1,total))*strength;
 }
 const out=new Uint8ClampedArray(source.length),s0=new Uint16Array(width),s1=new Uint16Array(width),fx=new Float32Array(width);
 for(let x=0;x<width;x++){const v=clamp((x+.5)*size/width-.5,0,size-1);s0[x]=Math.floor(v);s1[x]=Math.min(size-1,s0[x]+1);fx[x]=v-s0[x];}
 // Per-pixel interpolation of smooth regional gains; clamp to display gamut.
 for(let y=0;y<height;y++){
  const v=clamp((y+.5)*size/height-.5,0,size-1),ya=Math.floor(v),yb=Math.min(size-1,ya+1),t=v-ya;
  for(let x=0;x<width;x++){const i=(y*width+x)*4,a=s0[x],b=s1[x],u=fx[x];for(let k=0;k<3;k++){const f=fields[k],d=(f[ya*size+a]*(1-u)+f[ya*size+b]*u)*(1-t)+(f[yb*size+a]*(1-u)+f[yb*size+b]*u)*t;const p=srgbLut[source[i+k]],g=2**d;out[i+k]=Math.round(255*srgb(clamp(p*g)));}out[i+3]=source[i+3];}
 }
 return out;
}
