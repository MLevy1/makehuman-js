// Joint log-linear RGB illumination fit. A link describes the same physical
// patch, not merely two regions with similar names. Unknown absolute exposure
// remains a gauge ambiguity; the solver stays near conservative local priors.
import {calibrate,center,robust,clamp,ENV} from './core.mjs?v=14';
const groups=['sun','shade','diffuse'];
const key=(p,g)=>p.id+'|'+g;
const log=c=>c.map(x=>Math.log2(Math.max(.004,x)));
const norm=s=>String(s||'').trim().toLowerCase();
export function solveLighting(photos){
 const nodes=new Map(),links=new Map();
 for(const p of photos)for(const g of groups){
  const samples=p.samples.filter(s=>s.lighting===g),prior=calibrate(samples.map(s=>({...s,pair:''})),{},g);
  const n={key:key(p,g),p,g,prior,x:prior.automatic.slice(),edges:[],absolute:prior.absoluteWeight>=.5,referenceLight:g!=='shade'&&samples.length>0,linked:false};
  nodes.set(n.key,n);
  for(const s of samples){
   const name=s.kind==='env'?norm(s.pair):norm(s.anchor);
   if(!name||!s.pixels?.length)continue;
   // Sky/water/vegetation are not reliable fixed reflectance correspondences.
   if(s.kind==='env'&&['Sky','Ocean / water','Grass / foliage'].includes(s.type)&&!s.known)continue;
   const id=s.kind==='env'?'env:'+name:'subject:'+s.family+':'+name;
   if(!links.has(id))links.set(id,[]);
   links.get(id).push({n,l:log(center(robust(s.pixels))),w:clamp(s.weight||1,.1,2)});
  }
 }
 const edges=[];
 for(const list of links.values()){
  // One observation per photo-light node; extra circles don't overpower other photos.
  const by=new Map();for(const e of list){if(!by.has(e.n.key))by.set(e.n.key,[]);by.get(e.n.key).push(e);}
  const a=[...by.values()].map(es=>({n:es[0].n,l:[0,1,2].map(k=>es.reduce((s,e)=>s+e.l[k]*e.w,0)/es.reduce((s,e)=>s+e.w,0)),w:es.reduce((s,e)=>s+e.w,0)/es.length}));
  for(let i=0;i<a.length;i++)for(let j=i+1;j<a.length;j++){
   const u=a[i],v=a[j],d=v.l.map((x,k)=>x-u.l[k]);if(d.some(x=>Math.abs(x)>3.25))continue;
   const edge={u:u.n,v:v.n,d,w:Math.min(u.w,v.w)*1.8/Math.max(1,a.length-1)};edges.push(edge);u.n.edges.push(edge);v.n.edges.push(edge);
  }
 }
 // Propagate evidence from credible absolute anchors along relative links.
 for(const n of nodes.values())n.linked=n.edges.length>0;
 for(let i=0;i<nodes.size;i++){let dirty=false;for(const e of edges){if(e.u.absolute!==e.v.absolute){e.u.absolute=e.v.absolute=true;dirty=true;}if(e.u.referenceLight!==e.v.referenceLight){e.u.referenceLight=e.v.referenceLight=true;dirty=true;}}if(!dirty)break;}
 // Robust iteratively reweighted least squares, with Gauss-Seidel sweeps.
 for(let iter=0;iter<36;iter++){
  for(const e of edges){const err=Math.sqrt(e.d.reduce((s,x,k)=>s+(e.u.x[k]-e.v.x[k]-x)**2,0)/3);e.rw=e.w*Math.min(1,.40/Math.max(.001,err));}
  for(const n of nodes.values()){const pw=.32+n.prior.weight*3.2;for(let k=0;k<3;k++){let sum=pw*n.prior.automatic[k],w=pw;for(const e of n.edges){const other=e.u===n?e.v:e.u,offset=e.u===n?e.d[k]:-e.d[k];sum+=e.rw*(other.x[k]+offset);w+=e.rw;}n.x[k]=clamp(sum/w,-2.5,2.5);}}
 }
 return {edges:edges.length, anchors:[...links.values()].filter(a=>new Set(a.map(e=>e.n.key)).size>1).length,
  calibration(photo,group){const n=nodes.get(key(photo,group));if(!n)return calibrate(photo.samples,photo.manual,group);const m=photo.manual||{},strength=(m.strength??100)/100,ev=m.ev||0,temp=(m.temp||0)/100,tint=(m.tint||0)/100;
   const gain=n.x.map((v,i)=>2**(v*strength+ev+[temp*.55,tint*.42,-temp*.55][i]));
   return {...n.prior,gain,automatic:n.x.slice(),linked:n.linked,referenceLight:n.referenceLight,absolute:n.absolute,absoluteWeight:n.absolute?Math.max(.5,n.prior.absoluteWeight):n.prior.absoluteWeight,weight:n.prior.weight+(n.linked?.5:0),relativeLinks:n.edges.length};
  }};
}
