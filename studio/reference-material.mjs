// Portable, bounded Reference Studio color recipe. RGB is sRGB, not linear.
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const hex=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v.toLowerCase():null;
const rgb=v=>[1,3,5].map(i=>parseInt(v.slice(i,i+2),16));
const lum=(r,g,b)=>.2126*r+.7152*g+.0722*b;
const label=(v,f)=>typeof v==='string'&&v.trim()?v.trim().slice(0,100):f;
export const families=['Skin','Hair','Eyes','Lips','Pigmentation / areola','Tattoo / pigment','Fabric','Other material'];
export function normalizeReference(v){
 if(!v||typeof v!=='object')return null;
 const base=hex(v.baseHex),family=families.includes(v.family)?v.family:null;
 if(!base||!family||!Array.isArray(v.fitted))return null;
 const fitted=v.fitted.slice(0,24).flatMap(s=>{
  const c=hex(s?.hex);
  return c&&Number.isFinite(s?.fraction)&&s.fraction>0?[{hex:c,fraction:Math.min(1,s.fraction),role:label(s.role,'Color variation')}]:[];
 });
 const n=fitted.reduce((a,b)=>a+b.fraction,0);
 if(!n)return null;
 return {family,region:label(v.region,family),baseHex:base,fitted:fitted.map(s=>({...s,fraction:s.fraction/n})),strength:Number.isFinite(v.strength)?clamp(v.strength,0,100):100};
}
export function readReferenceProfiles(doc){
 if(doc?.format!=='reference-material-profiles'||doc.version!==2||!Array.isArray(doc.profiles))throw Error('Choose the Reference Studio Export JSON file (material profiles v2).');
 const profiles=doc.profiles.slice(0,128).map(normalizeReference).filter(Boolean);
 if(!profiles.length)throw Error('No valid material color recipes found.');
 return profiles;
}
const smooth=(a,b,x)=>{let t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
export function irisMask(x,y,w,h){
 let a=0;
 for(const [cx,cy] of [[.706,.296],[.294,.702]]){
  const r=Math.hypot((x+.5)/w-cx,(y+.5)/h-cy)/.115;
  // Pupil, outer ring and sclera outside this annulus remain untouched.
  a=Math.max(a,smooth(.24,.36,r)*(1-smooth(.91,1.04,r)));
 }
 return a;
}
// A continuous, coverage-weighted palette ramp sorted by luminance. Mapping
// existing luminance ranks preserves strand, weave and pigment spatial detail.
function ramp(p){
 const sorted=p.fitted.map(s=>({...s,c:rgb(s.hex)})).sort((a,b)=>lum(...a.c)-lum(...b.c));
 let at=0;const stops=sorted.map(s=>{const t=at+s.fraction/2;at+=s.fraction;return {t,c:s.c};});
 const result=new Float32Array(256*3);
 for(let i=0;i<256;i++){
  const t=i/255;let j=stops.findIndex(s=>s.t>=t),a,b,f;
  if(j<=0){a=b=j===0?stops[0]:stops.at(-1);f=0;}else{a=stops[j-1];b=stops[j];f=(t-a.t)/(b.t-a.t);}
  for(let k=0;k<3;k++)result[i*3+k]=a.c[k]+(b.c[k]-a.c[k])*f;
 }
 return result;
}
// The mask is optional, and can select iris pixels or a skin UV region.
// Histogram sampling and application masks may differ to color UV gutters.
export function transferReferencePixels(data,w,h,raw,{sampleMask=null,applyMask=null}={}){
 const p=normalizeReference(raw);if(!p||!p.strength)return data;
 const hist=new Float64Array(256);let sum=0;
 const step=Math.max(1,Math.floor(Math.sqrt(w*h/350000)));
 for(let y=0;y<h;y+=step)for(let x=0;x<w;x+=step){
  const i=(y*w+x)*4,a=data[i+3]/255*(sampleMask?sampleMask(x,y):1);
  if(a<.02)continue;
  hist[Math.round(lum(data[i],data[i+1],data[i+2]))]+=a;sum+=a;
 }
 if(!sum)return data;
 let accum=0,mean=0;const ranks=new Float32Array(256);
 for(let i=0;i<256;i++){ranks[i]=(accum+hist[i]*.5)/sum;accum+=hist[i];mean+=i*hist[i]/sum;}
 const lut=ramp(p),strength=p.strength/100;
 // Interpolate the palette with deterministic fine variation only where the
 // original texture has little local contrast; no new UV-direction assumptions.
 const flat=hist.reduce((s,n,i)=>s+n*(i-mean)**2,0)/sum<20;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=(y*w+x)*4;if(!data[i+3])continue;
  const mix=strength*(applyMask?applyMask(x,y):1);if(mix<=0)continue;
  const r=data[i],g=data[i+1],b=data[i+2],l=lum(r,g,b);
  const q=Math.floor(l),f=l-q;
  let rank=ranks[q]*(1-f)+ranks[Math.min(255,q+1)]*f;
  if(flat){let n=Math.imul(x+53,374761393)^Math.imul(y+91,668265263);n=Math.imul(n^(n>>>13),1274126177);rank=clamp(rank+(((n^(n>>>16))>>>0)/4294967295-.5)*.28);}
  const j=Math.round(clamp(rank)*255)*3;
  // Keep small original chromatic differences and local detail. Skin retains
  // more chroma than dyed hair, and deep texture features do not become flat.
  const chroma=p.family==='Skin'?.24:p.family==='Fabric'?.18:.10;
  const detail=(l-mean)*.12;
  data[i]=r+(clamp(lut[j]+detail+(r-l)*chroma,0,255)-r)*mix;
  data[i+1]=g+(clamp(lut[j+1]+detail+(g-l)*chroma,0,255)-g)*mix;
  data[i+2]=b+(clamp(lut[j+2]+detail+(b-l)*chroma,0,255)-b)*mix;
 }
 return data;
}
