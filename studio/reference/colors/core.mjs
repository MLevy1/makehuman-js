// All calculations use linear-light RGB except display and perceptual matching.
export const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
export const linear=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
export const srgb=x=>x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055;
export const rgb=h=>h.match(/[a-f0-9]{2}/gi).map(v=>linear(parseInt(v,16)/255));
export const hex=v=>'#'+v.map(x=>Math.round(clamp(srgb(clamp(x)))*255).toString(16).padStart(2,'0')).join('');
export const lum=c=>c[0]*.2126+c[1]*.7152+c[2]*.0722;
const mean=(cs,weights=cs.map(()=>1))=>cs[0].map((_,i)=>cs.reduce((s,c,j)=>s+c[i]*weights[j],0)/weights.reduce((a,b)=>a+b,0));
const median=a=>{const s=[...a].sort((a,b)=>a-b);return (s[Math.floor((s.length-1)/2)]+s[Math.floor(s.length/2)])/2};
export function robust(pixels){if(!pixels.length)return [];const valid=pixels.filter(c=>Math.max(...c)<.97&&lum(c)>.003);if(valid.length<5)return pixels;const sorted=[...valid].sort((a,b)=>lum(a)-lum(b));const cut=Math.floor(sorted.length*.08);return sorted.slice(cut,sorted.length-cut);}
export const center=cs=>cs.length?[0,1,2].map(i=>median(cs.map(c=>c[i]))):[0,0,0];
export const ENV={
 'Neutral gray': ['#808080',.85], 'White paint / paper':['#e8e6e0',.75], 'Concrete':['#aaa69e',.55], 'Red brick':['#aa654e',.35], 'Mortar':['#b6b1a3',.5], 'Dark asphalt':['#505050',.4], 'Grass / foliage':['#647944',.15], 'Sand':['#c1ac8c',.35], 'Ocean / water':['#477384',.03], 'Sky':['#92b7db',.03], 'Unknown same material':['#808080',0]
};
const families={
 Skin:['#4c2d23','#654231','#80543d','#a27052','#bd8a6c','#d0a187','#e0b79b','#edcbb2','#a77869','#bd9080','#b49a74'],
 Hair:['#211c19','#3e2b23','#65442e','#89623e','#b18752','#d0b384','#b7613f','#7e7770','#ded9d2'],
 Eyes:['#4c3526','#756445','#8a7950','#69765c','#6a8795','#8298a1','#3e5559'],
 Lips:['#74463d','#99574f','#b66b68','#ce8b84','#ae7d73','#87585a'],
 'Pigmentation / areola':['#674134','#875a48','#aa7864','#bc8b79','#8e5856','#c4928a'],
 'Tattoo / pigment':['#25282c','#424a4d','#6d4d46','#53645b','#777385'],
 Fabric:['#26292b','#565c60','#95948c','#e0ddd4','#45596c','#764a47','#6b7051','#bc9c75','#5a4767'],
 'Other material':[]
};
export const FAMILIES=Object.keys(families);
const logGain=(actual,expected)=>actual.map((x,i)=>clamp(Math.log2((expected[i]+.002)/(x+.002)),-2.5,2.5));
export function calibrate(samples,manual={},group='diffuse'){
 const local=samples.filter(s=>s.kind==='env'&&s.lighting===group&&s.pixels.length);
 const estimate=(s,known=s.known,type=s.type,weight=s.weight)=>{const w=(known?1.5:ENV[type][1])*weight;let l=logGain(center(robust(s.pixels)),rgb(known||ENV[type][0]));const weak=!known&&['Sky','Ocean / water','Grass / foliage'].includes(type);if(weak){const avg=l.reduce((a,b)=>a+b,0)/3;l=l.map(x=>x-avg);}return {l,w,absolute:!weak&&w>0};};
 const estimates=local.map(s=>estimate(s));
 // A matched patch can transfer a better-supported calibration between illumination groups.
 for(const s of local.filter(s=>s.pair)){
  for(const t of samples.filter(t=>t.kind==='env'&&t.pair===s.pair&&t.lighting!==group&&t.pixels.length)){
   const w=(t.known?1.5:ENV[t.type][1])*Math.min(s.weight,t.weight)*.65;
   if(w)estimates.push(estimate(s,t.known||null,t.type,Math.min(s.weight,t.weight)*.65));
  }
 }
 const weight=estimates.reduce((a,e)=>a+e.w,0),absoluteWeight=estimates.filter(e=>e.absolute).reduce((a,e)=>a+e.w,0);
 // Zero-centered regularization stops weak priors from imposing large color casts.
 const automatic=[0,1,2].map(i=>estimates.reduce((a,e)=>a+e.l[i]*e.w,0)/(weight+.22));
 const strength=(manual.strength??100)/100,ev=manual.ev||0,temp=(manual.temp||0)/100,tint=(manual.tint||0)/100;
 const gain=automatic.map((v,i)=>2**(v*strength+ev+[temp*.55,tint*.42,-temp*.55][i]));
 return {gain,weight,absoluteWeight,automatic};
}
export const correct=(c,g)=>c.map((v,i)=>clamp(v*g[i]));
// Oklab perceptual comparison for prototype fitting and palette clustering.
export function lab(c){const [r,g,b]=c;const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);return [.2104542553*l+.793617785*m-.0040720468*s,1.9779984951*l-2.428592205*m+.4505937099*s,.0259040371*l+.7827717662*m-.808675766*s]}
const dist=(a,b)=>a.reduce((s,v,i)=>s+(v-b[i])**2,0);
export function palette(points,k=5){
 if(!points.length)return []; const labs=points.map(p=>lab(p.c));let cs=[center(points.map(p=>p.c))];
 while(cs.length<Math.min(k,points.length)){const cl=cs.map(lab);let winner=0,best=0;for(let i=0;i<points.length;i++){const d=Math.min(...cl.map(x=>dist(x,labs[i])))*points[i].w;if(d>best){best=d;winner=i}}if(best<.00004)break;cs.push(points[winner].c)}
 let groups=[];
 for(let iter=0;iter<8;iter++){groups=cs.map(()=>[]);const cl=cs.map(lab);points.forEach((p,i)=>{let j=0;for(let q=1;q<cl.length;q++)if(dist(cl[q],labs[i])<dist(cl[j],labs[i]))j=q;groups[j].push(p)});cs=groups.map((g,i)=>g.length?mean(g.map(p=>p.c),g.map(p=>p.w)):cs[i]);}
 const total=points.reduce((a,p)=>a+p.w,0);return groups.map((g,i)=>({color:cs[i],fraction:g.reduce((a,p)=>a+p.w,0)/total})).filter(p=>p.fraction>.005).sort((a,b)=>b.fraction-a.fraction);
}
export function fitColor(color,family,strength){const pool=(families[family]||[]).map(rgb);if(!pool.length)return color;const target=lab(color);pool.sort((a,b)=>dist(lab(a),target)-dist(lab(b),target));const close=pool.slice(0,3),prior=mean(close,close.map(c=>1/(dist(lab(c),target)+.001)));const mix=clamp(strength/100)*.65;return color.map((v,i)=>v*(1-mix)+prior[i]*mix);}
export function profiles(photos,strength=35,calibration=null){
 const groups=new Map();
 for(const photo of photos)for(const s of photo.samples.filter(s=>s.kind==='subject'&&s.pixels.length)){const key=s.family+' / '+s.region.trim().toLowerCase();if(!groups.has(key))groups.set(key,[]);const cal=calibration?calibration(photo,s.lighting):calibrate(photo.samples,photo.manual,s.lighting),valid=robust(s.pixels);if(valid.length)groups.get(key).push({photo,s,cal,valid:valid.map(c=>correct(c,cal.gain))});}
 return [...groups.values()].map(entries=>{const {family,region}=entries[0].s;const counts=new Map();for(const e of entries)counts.set(e.photo.id,(counts.get(e.photo.id)||0)+1);const med=center(entries.map(e=>center(e.valid))),ml=lab(med);
 const points=entries.flatMap(e=>{const agreement=1/(1+dist(lab(center(e.valid)),ml)*12);const quality=(.45+.55*Math.min(1,e.cal.weight))*e.s.weight*agreement*(e.s.lighting==='shade'&&!e.cal.absolute&&!e.cal.referenceLight?.35:1);return e.valid.map(c=>({c,w:quality/(e.valid.length*counts.get(e.photo.id))}))});const observed=palette(points);const fitted=observed.map(p=>({color:fitColor(p.color,family,strength),fraction:p.fraction}));const spread=Math.sqrt(entries.reduce((sum,e)=>sum+dist(lab(center(e.valid)),ml),0)/entries.length),n=counts.size;
 const confidence=n>=3&&entries.every(e=>e.cal.absoluteWeight>=.5)&&spread<.07?'Higher support':n>=2&&spread<.13?'Moderate support':'Limited support';
 const direct=entries.filter(e=>e.s.lighting!=='shade'||e.cal.absolute||e.cal.referenceLight).length,absolute=entries.filter(e=>e.cal.absolute||e.cal.absoluteWeight>=.5).length,linked=entries.filter(e=>e.cal.linked).length;
 return {family,region,photos:n,samples:entries.length,confidence,spread,direct,absolute,linked,observed,fitted,baseColor:mean(fitted.map(p=>p.color),fitted.map(p=>p.fraction))};
 });
}

