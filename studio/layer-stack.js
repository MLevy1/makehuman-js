/* Non-destructive, approximate rest-mesh layer fitting. Mesh units = dm. */
import * as THREE from 'three';
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const number=(v,defaultValue,min,max)=>typeof v==='number'&&Number.isFinite(v)?clamp(v,min,max):defaultValue;
export function defaults(){return {offset:0,clearance:2,fit:false};}
export function sanitizeSettings(s){return {offset:number(s?.offset,0,0,25),clearance:number(s?.clearance,2,0,10),fit:s?.fit===true};}
export function normalizeLayerState(input,visibleKeys,valid){
 const entries=[],seen=new Set();
 for(const e of Array.isArray(input)?input:[]){if(typeof e?.key!=='string'||seen.has(e.key)||!valid(e.key))continue;seen.add(e.key);entries.push({key:e.key,...sanitizeSettings(e)});}
 for(const key of visibleKeys)if(valid(key)&&!seen.has(key)){seen.add(key);entries.push({key,...defaults()});}
 return entries;
}
const cell=.45,reach=.30,cap=.25;
const hash=(x,y,z)=>x+'|'+y+'|'+z;
const grid=n=>Math.floor(n/cell);
function vertexNormals(g){
 const out=g.vertices.map(()=>new THREE.Vector3()),ab=new THREE.Vector3(),ac=new THREE.Vector3();
 for(const f of g.faces){ab.subVectors(g.vertices[f.b],g.vertices[f.a]);ac.subVectors(g.vertices[f.c],g.vertices[f.a]);ab.cross(ac);out[f.a].add(ab);out[f.b].add(ab);out[f.c].add(ab);}
 return out.map(v=>v.normalize());
}
export class SurfaceIndex {
 constructor(g,filter=()=>true,searchReach=reach){
  this.reach=searchReach;
  this.cells=new Map();this.large=[];const ab=new THREE.Vector3(),ac=new THREE.Vector3();
  for(const f of g.faces){if(!filter(f))continue;const a=g.vertices[f.a],b=g.vertices[f.b],c=g.vertices[f.c];ab.subVectors(b,a);ac.subVectors(c,a);const n=ab.cross(ac).clone();if(n.lengthSq()<1e-14)continue;n.normalize();
   const item={tri:new THREE.Triangle(a,b,c),n};
   const lo=[grid(Math.min(a.x,b.x,c.x)-searchReach),grid(Math.min(a.y,b.y,c.y)-searchReach),grid(Math.min(a.z,b.z,c.z)-searchReach)];
   const hi=[grid(Math.max(a.x,b.x,c.x)+searchReach),grid(Math.max(a.y,b.y,c.y)+searchReach),grid(Math.max(a.z,b.z,c.z)+searchReach)];
   if((hi[0]-lo[0]+1)*(hi[1]-lo[1]+1)*(hi[2]-lo[2]+1)>240){this.large.push(item);continue;}
   for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++)for(let z=lo[2];z<=hi[2];z++){const k=hash(x,y,z);let list=this.cells.get(k);if(!list){list=[];this.cells.set(k,list);}list.push(item);}
  }
 }
 // Nearby, similarly oriented surfaces only; do not bridge unrelated folds or open edges.
 correction(p,normal,gap){
  const candidates=this.cells.get(hash(grid(p.x),grid(p.y),grid(p.z)))||[],q=new THREE.Vector3(),v=new THREE.Vector3();let closest=reach*reach,needed=0;
  const check=t=>{const align=t.n.dot(normal);if(align<.45)return;t.tri.closestPointToPoint(p,q);v.subVectors(p,q);const ds=v.lengthSq();if(ds>=closest)return;const signed=v.dot(t.n);if(ds-signed*signed>.0036)return;
   closest=ds;needed=clamp((gap-signed)/align,0,cap);};
  for(const t of candidates)check(t);for(const t of this.large)check(t);
  return needed;
 }
 // Hair cards have two sides and inconsistent winding. Use body surface
 // normals, not card normals, to push shallow intersections outward.
 outward(p,gap,limit){
  const candidates=this.cells.get(hash(grid(p.x),grid(p.y),grid(p.z)))||[];
  const q=new THREE.Vector3(),delta=new THREE.Vector3();let nearest=this.reach*this.reach,best=null;
  const check=t=>{t.tri.closestPointToPoint(p,q);delta.subVectors(p,q);const ds=delta.lengthSq();if(ds>=nearest)return;
   nearest=ds;const signed=delta.dot(t.n),tangent=ds-signed*signed;
   best=tangent<=.0036?{signed,n:t.n}:null;
  };
  for(const t of candidates)check(t);for(const t of this.large)check(t);
  if(!best)return new THREE.Vector3();
  return best.n.clone().multiplyScalar(clamp(gap-best.signed,0,limit));
 }

}
export function fitGeometry(g,offsetMM,clearanceMM,surfaces){
 if(!offsetMM&&!surfaces.length)return {adjusted:0,capped:0,maxMM:0,vertices:g.vertices.length};
 const normals=vertexNormals(g),offset=offsetMM/100,gap=clearanceMM/100;let adjusted=0,capped=0,max=0;
 for(let i=0;i<g.vertices.length;i++){const p=g.vertices[i],n=normals[i];if(n.lengthSq()<.5)continue;if(offset)p.addScaledVector(n,offset);
  let correction=0;for(const surface of surfaces)correction=Math.max(correction,surface.correction(p,n,gap));
  if(correction>.0001){p.addScaledVector(n,correction);adjusted++;if(correction>=cap-.0001)capped++;max=Math.max(max,correction);}
 }
 if(offset||adjusted){g.computeFaceNormals();g.computeVertexNormals();g.verticesNeedUpdate=true;g.normalsNeedUpdate=true;g.elementsNeedUpdate=true;g.computeBoundingSphere();g.computeBoundingBox();}
 return {adjusted,capped,maxMM:max*100,vertices:g.vertices.length};
}
export class LayerFitter{
 constructor(){this.results=new Map();}
 apply(human,entries,isClothing){
  this.results.clear();const proxies=human.proxies.children;
  const visible=entries.map(e=>[e,proxies.find(p=>p.key===e.key)]).filter(([,p])=>p?.visible&&p.mesh);
  // Restore native mapping every time; offsets never accumulate.
  const clothes=visible.filter(([e])=>isClothing(e.key));
  for(const [,p] of clothes){p.updatePositions();p.mesh.geometry.computeFaceNormals();p.mesh.geometry.computeVertexNormals();p.mesh.geometry.normalsNeedUpdate=true;}
  let body=null;const inner=[];
  for(let i=0;i<clothes.length;i++){
   const [e,p]=clothes[i],g=p.mesh.geometry;p.mesh.renderOrder=20+i;
   const surfaces=[];
   if(e.fit){if(!body)body=new SurfaceIndex(human.mesh.geometry,f=>(f.oldMaterialIndex??f.materialIndex)===0);surfaces.push(body,...inner.map(it=>{if(!it.index)it.index=new SurfaceIndex(it.geometry);return it.index;}));}
   const result=fitGeometry(g,e.offset,e.clearance,surfaces);this.results.set(e.key,result);
   inner.push({geometry:g,index:null});
  }
  return this.results;
 }
}
