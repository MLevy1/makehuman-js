import * as THREE from 'three';
import {SurfaceIndex} from './layer-stack.js';
const V=()=>new THREE.Vector3();
function faces(mesh,body){return mesh.geometry.faces.filter(f=>body?(f.oldMaterialIndex??f.materialIndex)===0:(mesh.material.materials||[mesh.material])[f.materialIndex??0]?.visible!==false);}
function skinPoints(mesh){
 const g=mesh.geometry,s=mesh.skeleton,p=V(),sum=V(),tmp=V(),matrices=s.bones.map((bone,i)=>new THREE.Matrix4().multiplyMatrices(bone.matrixWorld,s.boneInverses[i]));
 return g.vertices.map((v,i)=>{const js=g.skinIndices[i],ws=g.skinWeights[i];if(!js||!ws)return v.clone().applyMatrix4(mesh.matrixWorld);
  p.copy(v).applyMatrix4(mesh.bindMatrix);sum.set(0,0,0);for(const k of ['x','y','z','w'])if(ws[k]>0&&matrices[js[k]])sum.addScaledVector(tmp.copy(p).applyMatrix4(matrices[js[k]]),ws[k]);
  return sum.clone().applyMatrix4(mesh.bindMatrixInverse).applyMatrix4(mesh.matrixWorld)
 });
}
export function captureStressGeometry(items){
 return items.map(({mesh,name,body})=>{const f=faces(mesh,body),edges=new Map(),used=new Set();for(const face of f)for(const [a,b] of [[face.a,face.b],[face.b,face.c],[face.c,face.a]]){used.add(a);used.add(b);edges.set(Math.min(a,b)+'/'+Math.max(a,b),[a,b])}
 const rest=skinPoints(mesh),groups=new Map(),seams=[];for(const i of used){const p=rest[i],k=[p.x,p.y,p.z].map(v=>Math.round(v*10000)).join('/');if(groups.has(k))seams.push([groups.get(k),i]);else groups.set(k,i)}
 let lo=Infinity,hi=-Infinity;for(const i of used){lo=Math.min(lo,rest[i].y);hi=Math.max(hi,rest[i].y)}
 return {mesh,name,body,f,used:[...used],edges:[...edges.values()],rest,seams,height:hi-lo}
 });
}
export function inspectStress(records,visible){
 const body=records.find(r=>r.body),h=Math.max(body?.height||16,.001),posed=new Map(records.map(r=>[r,skinPoints(r.mesh)]));
 const surface=body?new SurfaceIndex({vertices:posed.get(body),faces:body.f},()=>true,h*.025):null;
 return records.filter(r=>r.body||visible.has(r.mesh)).map(r=>{
  const p=posed.get(r);let flagged=0,edges=0,splits=0,overlap=0,samples=0,max=0;for(const [a,b] of r.edges){const d=r.rest[a].distanceTo(r.rest[b]);if(d<h*.001)continue;edges++;const ratio=p[a].distanceTo(p[b])/d;if(ratio>1.5||ratio<.5)flagged++}
  for(const [a,b] of r.seams)if(p[a].distanceTo(p[b])-r.rest[a].distanceTo(r.rest[b])>h*.0006)splits++;
  if(!r.body&&surface){const step=Math.max(1,Math.ceil(r.used.length/800)),normal=r.mesh.geometry.vertices.map(()=>V());for(const f of r.f){const n=p[f.b].clone().sub(p[f.a]).cross(p[f.c].clone().sub(p[f.a]));for(const i of [f.a,f.b,f.c])normal[i].add(n)}normal.forEach(n=>n.normalize());const out=V();for(let j=0;j<r.used.length;j+=step){const i=r.used[j];samples++;const depth=surface.contact(p[i],normal[i],0,out).length();if(depth>h*.0015){overlap++;max=Math.max(max,depth)}}}
  return {name:r.name,body:r.body,flagged,edges,splits,seams:r.seams.length,overlap,samples,maxMM:max*100}
 });
}
