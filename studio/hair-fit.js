/* Hair cards: depth-safe alpha cutouts and non-destructive rest-mesh fitting. */
import * as THREE from 'three';
import {SurfaceIndex} from './layer-stack.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const number=(n,d,a,b)=>typeof n==='number'&&Number.isFinite(n)?clamp(n,a,b):d;
export const hairDefaults=()=>({length:100,width:100,volume:100,clearance:3,fit:true,mode:'cutout',cutoff:25});
export function sanitizeHair(s={}){
 const d=hairDefaults();
 return {length:number(s?.length,d.length,65,150),width:number(s?.width,d.width,75,140),volume:number(s?.volume,d.volume,75,140),clearance:number(s?.clearance,d.clearance,0,25),fit:s?.fit!==false,mode:s?.mode==='soft'?'soft':'cutout',cutoff:number(s?.cutoff,d.cutoff,5,80)};
}
export function normalizeHairSettings(s,valid=()=>true){
 const out=new Map();
 for(const [key,value] of Object.entries(s&&typeof s==='object'&&!Array.isArray(s)?s:{}))if(valid(key))out.set(key,sanitizeHair(value));
 return out;
}
// Alpha cutouts are sorted as opaque geometry so each card participates in
// the depth buffer. Soft mode is available for assets that need translucency.
const originals=new WeakMap();
export function styleHairMaterials(mesh,settings){
 const s=sanitizeHair(settings);
 for(const m of mesh.material.materials||[mesh.material]){
  if(!originals.has(m))originals.set(m,{transparent:m.transparent,alphaTest:m.alphaTest,depthWrite:m.depthWrite,side:m.side});
  const o=originals.get(m);
  // Untextured/opaque sculpted hair doesn't need alpha conversion.
  const alpha=!!(m.map||m.alphaMap)&&(o.transparent||o.alphaTest>0||!!m.alphaMap);
  const soft=alpha&&(s.mode==='soft'||m.opacity<.999);
  const next={side:alpha?THREE.DoubleSide:o.side,transparent:soft||(!alpha&&o.transparent),alphaTest:alpha?(soft?.035:s.cutoff/100):o.alphaTest,depthWrite:alpha?!soft:o.depthWrite};
  if(Object.keys(next).some(k=>m[k]!==next[k])){Object.assign(m,next);m.needsUpdate=true;}
 }
}
// Transform from the native hair bounding box. Length stays anchored near
// the upper/root region; width and depth use the head-relative center.
export function shapeHair(g,s){
 const b=new THREE.Box3().setFromPoints(g.vertices),size=b.getSize(),cx=(b.min.x+b.max.x)/2,cz=(b.min.z+b.max.z)/2;
 const rootY=b.max.y-size.y*.18,volume=s.volume/100,width=s.width/100,length=s.length/100;
 for(const v of g.vertices){
  v.x=cx+(v.x-cx)*width*volume;v.z=cz+(v.z-cz)*volume;
  v.y=rootY+(v.y-rootY)*(v.y<rootY?length:volume);
 }
}
// Smooth nearby pushes, but retain the actual minimum displacement required
// at intersecting vertices. A bounded correction cannot guarantee all
// intersections are resolved (especially fully buried cards or posed bodies).
export function fitHairSurface(g,surface,clearanceMM){
 const gap=clearanceMM/100,limit=.45,vertices=g.vertices;
 if(!surface)return {adjusted:0,capped:0,maxMM:0};
 const offsets=vertices.map(v=>surface.outward(v,gap,limit));
 const adjacency=vertices.map(()=>new Set());
 for(const f of g.faces)for(const [a,b] of [[f.a,f.b],[f.b,f.c],[f.c,f.a]]){adjacency[a].add(b);adjacency[b].add(a);}
 const softened=offsets.map((d,i)=>{
  const neighbors=adjacency[i];if(!neighbors.size)return d;
  const avg=new THREE.Vector3();for(const n of neighbors)avg.add(offsets[n]);avg.multiplyScalar(.4/neighbors.size);
  // Do not average opposing directions into a push through the body.
  if(d.lengthSq()>.000001){if(avg.dot(d)<=0)return d;const n=d.clone().normalize(),extra=Math.max(0,avg.dot(n)-d.length());return d.clone().addScaledVector(n,extra);}
  return avg;
 });
 let adjusted=0,capped=0,maxMM=0;
 for(let i=0;i<vertices.length;i++){
  const d=softened[i],len=d.length();if(len<.0001)continue;
  if(len>=limit-.0001)capped++;if(len>limit)d.multiplyScalar(limit/len);
  vertices[i].add(d);adjusted++;maxMM=Math.max(maxMM,d.length()*100);
 }
 return {adjusted,capped,maxMM};
}
export class HairFitter{
 constructor(){this.body=null;this.vertices=null;this.results=new Map();}
 apply(human,isHair,getSettings){
  const g=human.mesh.geometry;
  if(this.vertices!==g.vertices){this.body=null;this.vertices=g.vertices;}
  this.results.clear();
  for(const p of human.proxies.children){
   if(!p.visible||!p.mesh||!isHair(p.key))continue;
   const s=sanitizeHair(getSettings(p.key));styleHairMaterials(p.mesh,s);
   // Start from MakeHuman's native fitted mesh, never from last fit.
   p.updatePositions();const geom=p.mesh.geometry;
   if(!geom.vertices.length)continue;
   shapeHair(geom,s);
   if(s.fit&&!this.body)this.body=new SurfaceIndex(g,f=>(f.oldMaterialIndex??f.materialIndex)===0,.55);
   const result=fitHairSurface(geom,s.fit?this.body:null,s.clearance);
   this.results.set(p.key,result);
   geom.computeFaceNormals();geom.computeVertexNormals();geom.verticesNeedUpdate=true;geom.normalsNeedUpdate=true;geom.elementsNeedUpdate=true;geom.computeBoundingSphere();geom.computeBoundingBox();
  }
  return this.results;
 }
}
