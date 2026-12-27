/* Hair cards: depth-safe alpha cutouts and non-destructive rest-mesh fitting. */
import * as THREE from 'three';
import {normalizeStructure,structuralVertices,topology,setHiddenFaces} from './hair-selection.mjs';
import {SurfaceIndex,solveClearance} from './layer-stack.js';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const number=(n,d,a,b)=>typeof n==='number'&&Number.isFinite(n)?clamp(n,a,b):d;
export const hairDefaults=()=>({length:100,width:100,volume:100,clearance:3,fit:true,clothing:true,mode:'cutout',cutoff:25,protectRoots:true,localEdits:[],structure:normalizeStructure()});
export function sanitizeHair(s={}){
 const d=hairDefaults();
 return {length:number(s?.length,d.length,65,150),width:number(s?.width,d.width,75,140),volume:number(s?.volume,d.volume,75,140),clearance:number(s?.clearance,d.clearance,0,25),fit:s?.fit!==false,clothing:s?.clothing!==false,mode:s?.mode==='soft'?'soft':'cutout',cutoff:number(s?.cutoff,d.cutoff,5,80),protectRoots:s?.protectRoots!==false,localEdits:sanitizeLocalEdits(s?.localEdits),structure:normalizeStructure(s?.structure)};
}
// Vertex IDs identify areas on the original asset, so edits survive morphs
// and are independent of the automatic collision pass. Coordinates use dm.
export const newHairEdit=vertex=>({vertex,radius:100,x:0,y:0,z:0});
export function sanitizeLocalEdits(edits){
 return (Array.isArray(edits)?edits:[]).filter(e=>Number.isSafeInteger(e?.vertex)&&e.vertex>=0).slice(0,20).map(e=>({vertex:e.vertex,radius:number(e.radius,100,20,250),x:number(e.x,0,-150,150),y:number(e.y,0,-150,150),z:number(e.z,0,-150,150)}));
}
// Quick region anchors are based on the shaped asset's bounding box, not
// exact anatomical hair groups; use an actual vertex to preserve saved edits.
export function hairRegionVertex(vertices,region){
 if(!vertices?.length)return -1;
 const targets={ends:[.5,.13,.5],back:[.5,.45,.08],front:[.5,.45,.92],left:[.12,.48,.5],right:[.88,.48,.5],crown:[.5,.91,.5]};
 const t=targets[region]||targets.ends,b=new THREE.Box3().setFromPoints(vertices),size=b.getSize();
 const wanted=new THREE.Vector3(b.min.x+t[0]*size.x,b.min.y+t[1]*size.y,b.min.z+t[2]*size.z);
 let best=0,dist=Infinity;vertices.forEach((v,i)=>{const d=v.distanceToSquared(wanted);if(d<dist){dist=d;best=i;}});
 return best;
}
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
export function localHairVertices(base,reference,settings){
 const s=sanitizeHair(settings),edits=s.localEdits.filter(e=>e.vertex<reference.length),top=reference.reduce((m,v)=>Math.max(m,v.y),-Infinity);
 // The top 70 mm is kept unchanged by local edits; blend over the next
 // 80 mm. This is a crown protection band, not actual follicle metadata.
 return base.map((v,i)=>{
  const r=reference[i],weight=s.protectRoots?smooth((top-r.y-.7)/.8):1,out=v.clone();
  for(const e of edits){const d=r.distanceTo(reference[e.vertex])*100;if(d>=e.radius)continue;const w=smooth(1-d/e.radius)*weight/100;out.x+=w*e.x;out.y+=w*e.y;out.z+=w*e.z;}
  return out;
 });
}
function refreshGeometry(g){g.computeFaceNormals();g.computeVertexNormals();g.verticesNeedUpdate=true;g.normalsNeedUpdate=true;g.elementsNeedUpdate=true;g.computeBoundingSphere();g.computeBoundingBox();}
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
 const surfaces=Array.isArray(surface)?surface:surface?[surface]:[];
 return solveClearance(g,surfaces,clearanceMM,{twoSided:true,limit:.55,passes:3});
}
export class HairFitter{
 constructor(){this.body=null;this.vertices=null;this.results=new Map();this.localBases=new Map();}
 apply(human,isHair,getSettings,layerFitter=null){
  const g=human.mesh.geometry;
  if(this.vertices!==g.vertices){this.body=null;this.vertices=g.vertices;}
  this.results.clear();this.localBases.clear();
  for(const p of human.proxies.children){
   if(!p.visible||!p.mesh||!isHair(p.key))continue;
   const s=sanitizeHair(getSettings(p.key));styleHairMaterials(p.mesh,s);
   // Start from MakeHuman's native fitted mesh, never from last fit.
   const geom=p.mesh.geometry;setHiddenFaces(geom,[]);p.updatePositions();
   if(!geom.vertices.length)continue;
   shapeHair(geom,s);
   const reference=geom.vertices.map(v=>v.clone());
   if(s.fit&&!layerFitter&&!this.body)this.body=new SurfaceIndex(g,f=>(f.oldMaterialIndex??f.materialIndex)===0,.55);
   const surfaces=s.fit?[layerFitter?layerFitter.bodySurface(human):this.body,...(s.clothing&&layerFitter?layerFitter.clothingSurfaces():[])]:[];
   const result=fitHairSurface(geom,surfaces,s.clearance);
   this.results.set(p.key,result);
   this.localBases.set(p.key,{geometry:geom,reference,base:geom.vertices.map(v=>v.clone())});
   this.applyLocal(p,s);
  }
  return this.results;
 }
 applyLocal(p,settings){
  const entry=this.localBases.get(p.key);if(!entry||entry.geometry!==p.mesh?.geometry)return false;
  const g=entry.geometry, s=sanitizeHair(settings),t=topology(g);
  const shaped=localHairVertices(entry.base,entry.reference,s);
  g.vertices=structuralVertices(shaped,t.faces,s.structure.operations,s.protectRoots);
  setHiddenFaces(g,s.structure.hidden);refreshGeometry(g);return true;
 }
}

