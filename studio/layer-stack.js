/* Non-destructive, bounded rest-mesh fitting. Mesh coordinates are decimeters. */
import * as THREE from 'three';
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const number=(v,d,min,max)=>typeof v==='number'&&Number.isFinite(v)?clamp(v,min,max):d;
export function defaults(){return {offset:0,clearance:2,fit:true};}
export function sanitizeSettings(s){return {offset:number(s?.offset,0,0,25),clearance:number(s?.clearance,2,0,10),fit:s?.fit!==false};}
export function normalizeLayerState(input,visibleKeys,valid){
 const entries=[],seen=new Set();
 for(const e of Array.isArray(input)?input:[]){if(typeof e?.key!=='string'||seen.has(e.key)||!valid(e.key))continue;seen.add(e.key);entries.push({key:e.key,...sanitizeSettings(e)});}
 for(const key of visibleKeys)if(valid(key)&&!seen.has(key)){seen.add(key);entries.push({key,...defaults()});}
 return entries;
}
const reach=.45,cap=.38;
function boxDistance(p,min,max){
 const dx=Math.max(0,min[0]-p.x,p.x-max[0]),dy=Math.max(0,min[1]-p.y,p.y-max[1]),dz=Math.max(0,min[2]-p.z,p.z-max[2]);return dx*dx+dy*dy+dz*dz;
}
function buildTree(items){
 if(!items.length)return null;
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(const t of items)for(let a=0;a<3;a++){min[a]=Math.min(min[a],t.min[a]);max[a]=Math.max(max[a],t.max[a]);}
 if(items.length<=8)return {min,max,items};
 const span=max.map((v,i)=>v-min[i]),axis=span.indexOf(Math.max(...span));
 items.sort((a,b)=>a.min[axis]+a.max[axis]-b.min[axis]-b.max[axis]);const m=items.length>>1;
 return {min,max,left:buildTree(items.slice(0,m)),right:buildTree(items.slice(m))};
}
function vertexNormals(g){
 const out=g.vertices.map(()=>new THREE.Vector3()),ab=new THREE.Vector3(),ac=new THREE.Vector3();
 for(const f of g.faces){ab.subVectors(g.vertices[f.b],g.vertices[f.a]);ac.subVectors(g.vertices[f.c],g.vertices[f.a]);ab.cross(ac);out[f.a].add(ab);out[f.b].add(ab);out[f.c].add(ab);}
 return out.map(v=>v.normalize());
}
export class SurfaceIndex {
 constructor(g,filter=()=>true,searchReach=reach){
  this.reach=searchReach;const items=[],ab=new THREE.Vector3(),ac=new THREE.Vector3();
  for(const f of g.faces){if(!filter(f))continue;const a=g.vertices[f.a],b=g.vertices[f.b],c=g.vertices[f.c];ab.subVectors(b,a);ac.subVectors(c,a);const n=ab.cross(ac).clone();if(n.lengthSq()<1e-14)continue;n.normalize();
   const min=[Math.min(a.x,b.x,c.x),Math.min(a.y,b.y,c.y),Math.min(a.z,b.z,c.z)],max=[Math.max(a.x,b.x,c.x),Math.max(a.y,b.y,c.y),Math.max(a.z,b.z,c.z)];
   items.push({tri:new THREE.Triangle(a,b,c),n,min,max});
  }
  this.tree=buildTree(items);
 }
 // Find the nearest plausible contact. Facing tests reject opposite sides
 // of sleeves/legs; the tangent limit rejects contacts beyond a free edge.
 // Hair cards deliberately do not supply a normal: their winding varies.
 contact(p,normal,gap,out=new THREE.Vector3()){
  const q=new THREE.Vector3(),v=new THREE.Vector3();let closest=this.reach*this.reach,best=null,signed=0;
  const check=t=>{if(normal&&t.n.dot(normal)<.18)return;if(boxDistance(p,t.min,t.max)>=closest)return;t.tri.closestPointToPoint(p,q);v.subVectors(p,q);const ds=v.lengthSq();if(ds>=closest)return;
   const d=v.dot(t.n),tangent=Math.max(0,ds-d*d);if(tangent>.0036)return;
   closest=ds;best=t.n;signed=d;};
  const visit=(branch,d)=>{if(!branch||d>=closest)return;if(branch.items){for(const t of branch.items)check(t);return;}
   const l=boxDistance(p,branch.left.min,branch.left.max),r=boxDistance(p,branch.right.min,branch.right.max);
   if(l<r){visit(branch.left,l);visit(branch.right,r);}else{visit(branch.right,r);visit(branch.left,l);}
  };
  if(this.tree)visit(this.tree,boxDistance(p,this.tree.min,this.tree.max));
  return best?out.copy(best).multiplyScalar(Math.max(0,gap-signed)):out.set(0,0,0);
 }
 correction(p,normal,gap){return Math.min(cap,this.contact(p,normal,gap).length());}
 outward(p,gap,limit){const d=this.contact(p,null,gap);if(d.length()>limit)d.setLength(limit);return d;}
}
function finish(g){g.computeFaceNormals();g.computeVertexNormals();g.verticesNeedUpdate=true;g.normalsNeedUpdate=true;g.elementsNeedUpdate=true;g.computeBoundingSphere();g.computeBoundingBox();}
function adjacency(g){const a=g.vertices.map(()=>new Set());for(const f of g.faces)for(const [i,j] of [[f.a,f.b],[f.b,f.c],[f.c,f.a]]){a[i].add(j);a[j].add(i);}return a;}
function samples(g){
 // Sample triangle centroids and unique edge midpoints as well as vertices.
 // Extra quarter-edge samples are important on low-density hair cards.
 const result=[],edges=new Set(),v=g.vertices;
 for(const f of g.faces){const i=f.a,j=f.b,k=f.c;
  if(Math.max(v[i].distanceToSquared(v[j]),v[j].distanceToSquared(v[k]),v[k].distanceToSquared(v[i]))>.0025)result.push([[i,j,k],[1/3,1/3,1/3]]);
  for(const [a,b] of [[i,j],[j,k],[k,i]]){const key=Math.min(a,b)+'/'+Math.max(a,b);if(edges.has(key))continue;edges.add(key);const ds=v[a].distanceToSquared(v[b]);if(ds>.0025)result.push([[a,b],[.5,.5]]);if(ds>.04){result.push([[a,b],[.75,.25]],[[a,b],[.25,.75]]);}}
 }
 return result;
}
const empty=g=>({adjusted:0,capped:0,maxMM:0,remaining:0,vertices:g.vertices.length});
export function solveClearance(g,surfaces,clearanceMM,{twoSided=false,limit=cap,passes=3}={}){
 if(!surfaces.length||!g.vertices.length)return empty(g);
 const vertices=g.vertices,initial=vertices.map(v=>v.clone()),normals=twoSided?null:vertexNormals(g),neighbors=adjacency(g),probes=samples(g),gap=clearanceMM/100;
 const p=new THREE.Vector3(),n=new THREE.Vector3(),tmp=new THREE.Vector3(),best=new THREE.Vector3(),delta=new THREE.Vector3();
 const point=(ids,weights)=>{p.set(0,0,0);n.set(0,0,0);for(let j=0;j<ids.length;j++){p.addScaledVector(vertices[ids[j]],weights[j]);if(normals)n.addScaledVector(normals[ids[j]],weights[j]);}if(normals)n.normalize();};
 const contact=(pt,norm)=>{best.set(0,0,0);for(const s of surfaces){s.contact(pt,norm,gap,tmp);if(tmp.lengthSq()>best.lengthSq())best.copy(tmp);}return best;};
 // Jacobi-style passes avoid geometry depending on the order of vertices.
 // For interior probes distribute a contact to its vertices and blend one
 // neighbor ring to keep seams from forming sharp isolated spikes.
 for(let pass=0;pass<passes;pass++){
  const pushes=vertices.map(()=>new THREE.Vector3());let count=0;
  const offer=(i,d)=>{const cur=pushes[i];if(d.lengthSq()>cur.lengthSq())cur.copy(d);};
  for(let i=0;i<vertices.length;i++){const d=contact(vertices[i],normals?normals[i]:null);if(d.lengthSq()>1e-8){offer(i,d);count++;}}
  for(const [ids,weights] of probes){point(ids,weights);const d=contact(p,normals?n:null);if(d.lengthSq()>1e-8){for(const i of ids)offer(i,d);count++;}}
  if(!count)break;
  const avg=new THREE.Vector3();
  for(let i=0;i<vertices.length;i++){const d=pushes[i];avg.set(0,0,0);for(const j of neighbors[i])avg.add(pushes[j]);if(neighbors[i].size)avg.multiplyScalar(.30/neighbors[i].size);
   // Neighbor correction only extends displacement in its existing
   // direction; an opposing face may be a different side of the sleeve.
   delta.copy(d);if(d.lengthSq()<1e-8){if(!normals||avg.dot(normals[i])>0)delta.copy(avg);}else if(avg.dot(d)>0&&avg.lengthSq()>d.lengthSq())delta.copy(avg);
   if(delta.lengthSq()<1e-8)continue;delta.add(vertices[i]).sub(initial[i]);if(delta.length()>limit)delta.setLength(limit);vertices[i].copy(initial[i]).add(delta);
  }
 }
 let adjusted=0,capped=0,max=0,remaining=0;
 for(let i=0;i<vertices.length;i++){const d=vertices[i].distanceTo(initial[i]);if(d>.0001){adjusted++;max=Math.max(max,d);if(d>=limit-.0001)capped++;}if(contact(vertices[i],normals?normals[i]:null).length()>.012)remaining++;}
 for(const [ids,weights] of probes){point(ids,weights);if(contact(p,normals?n:null).length()>.012)remaining++;}
 if(adjusted)finish(g);
 return {adjusted,capped,maxMM:max*100,remaining,vertices:vertices.length};
}
export function fitGeometry(g,offsetMM,clearanceMM,surfaces){
 if(offsetMM){const normals=vertexNormals(g),offset=offsetMM/100;for(let i=0;i<g.vertices.length;i++)g.vertices[i].addScaledVector(normals[i],offset);finish(g);}
 return solveClearance(g,surfaces,clearanceMM);
}
export class LayerFitter{
 constructor(){this.results=new Map();this.inner=[];this.body=null;}
 apply(human,entries,isClothing){
  this.results.clear();const proxies=human.proxies.children;
  const clothes=entries.map(e=>[e,proxies.find(p=>p.key===e.key)]).filter(([e,p])=>p?.visible&&p.mesh&&isClothing(e.key));
  for(const [,p] of clothes){p.updatePositions();p.mesh.geometry.computeFaceNormals();p.mesh.geometry.computeVertexNormals();p.mesh.geometry.normalsNeedUpdate=true;}
  this.body=null;this.inner=[];
  for(let i=0;i<clothes.length;i++){
   const [e,p]=clothes[i],g=p.mesh.geometry;p.mesh.renderOrder=20+i;
   const surfaces=e.fit?[this.bodySurface(human),...this.clothingSurfaces()]:[];
   this.results.set(e.key,fitGeometry(g,e.offset,e.clearance,surfaces));this.inner.push({geometry:g,index:null});
  }
  return this.results;
 }
 bodySurface(human){return this.body||(this.body=new SurfaceIndex(human.mesh.geometry,f=>(f.oldMaterialIndex??f.materialIndex)===0,.55));}
 clothingSurfaces(){return this.inner.map(it=>it.index||(it.index=new SurfaceIndex(it.geometry,()=>true,.45)));}
}
