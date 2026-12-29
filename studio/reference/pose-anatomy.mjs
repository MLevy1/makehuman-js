// Approximate anatomical envelopes: local joint coupling and conservative
// body-volume exclusion. Units: decimetres, angles in degrees.
import * as THREE from 'three';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),V=(x,y,z)=>new THREE.Vector3(x,y,z);
export function mirrorMap(params){
 return params.map(p=>{
  const match=/\.([LR])$/.exec(p.joint);if(!match)return null;
  const other=p.joint.slice(0,-1)+(match[1]==='L'?'R':'L'),i=params.findIndex(q=>q.joint===other&&q.label===p.label);
  if(i<0)return null;
  // Rotation axes are pseudovectors; reflection flips Y and Z, not X.
  const sign=p.axis.clone().multiply(V(1,-1,-1)).dot(params[i].axis)<0?-1:1;
  return {i,sign};
 });
}
// Matched deltas preserve any existing asymmetric pose, and share both limits.
export function setPoseParameter(rig,pose,i,value,symmetry=false){
 const p=rig.params[i],old=pose[i]||0,m=symmetry&&rig.mirrors?.[i];let lo=p.min-old,hi=p.max-old;
 if(m){const q=rig.params[m.i],v=pose[m.i]||0,a=(q.min-v)*m.sign,b=(q.max-v)*m.sign;lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));}
 const delta=lo<=hi?clamp(value-old,lo,hi):0;pose[i]=old+delta;if(m)pose[m.i]=(pose[m.i]||0)+delta*m.sign;return pose;
}
export function symmetricPose(rig,initial,source='L'){
 const pose=rig.params.map((_,i)=>initial[i]||0);
 for(const [i,p] of rig.params.entries()){const m=rig.mirrors?.[i];if(!m||!p.joint.endsWith('.'+source))continue;const q=rig.params[m.i],a=q.min*m.sign,b=q.max*m.sign;pose[i]=clamp(pose[i],Math.max(p.min,Math.min(a,b)),Math.min(p.max,Math.max(a,b)));pose[m.i]=pose[i]*m.sign;}
 return pose;
}
export function symmetricIndices(rig,indices,enabled){
 if(!enabled)return indices;const seen=new Set();return indices.filter(i=>{if(seen.has(i))return false;seen.add(i);const m=rig.mirrors?.[i];if(m)seen.add(m.i);return true;});
}
export function createAnatomy(rig,mesh,midY,bodyIds){
 const index=new Map(rig.joints.map((j,i)=>[j.name,i])),p=n=>rig.joints[index.get(n)]?.p;
 const scale=p('head')&&p('foot.L')?p('head').distanceTo(p('foot.L'))/14.5:1;
 const torso=[],probes=[],legs=[],g=mesh.geometry;
 // Fit conservative section ellipsoids from the neutral body vertices only.
 // Weighted torso vertices exclude limbs, skirts/helpers and hair.
 const points=[],limbPoints=new Map();
 if(g?.skinIndices&&g?.skinWeights&&bodyIds)for(const id of bodyIds){
  const v=g.vertices[id],si=g.skinIndices[id],sw=g.skinWeights[id];if(!v||!si||!sw)continue;
  let dominant='x';for(const c of ['y','z','w'])if(sw[c]>sw[dominant])dominant=c;
  const name=mesh.skeleton.bones[si[dominant]]?.name||'';
  if(/^(root|pelvis|spine|breast)/.test(name))points.push(V(v.x,v.y-midY,v.z));
  const limb=/^(upperleg|lowerleg|upperarm|lowerarm)\d*\.([LR])/.exec(name);if(limb){const k=limb[1]+'.'+limb[2];if(!limbPoints.has(k))limbPoints.set(k,[]);limbPoints.get(k).push(V(v.x,v.y-midY,v.z));}
 }
 const quant=(arr,q)=>{arr.sort((a,b)=>a-b);return arr[Math.floor((arr.length-1)*q)];};
 for(const [bone,yOffset,ry,rx,rz] of [['root',.1,1.25,1.4,.85],['spine04',.7,1.25,1.25,.75],['spine02',1.05,1.55,1.5,.85]]){
  const j=index.get(bone),pivot=p(bone);if(!pivot)continue;const y=pivot.y+yOffset*scale;
  const section=points.filter(v=>Math.abs(v.y-y)<ry*scale*.68);
  let center=V(0,y,pivot.z),r=V(rx*scale,ry*scale,rz*scale);
  if(section.length>10){const xs=section.map(v=>v.x),zs=section.map(v=>v.z),x0=quant(xs,.03),x1=quant(xs,.97),z0=quant(zs,.03),z1=quant(zs,.97);center.x=(x0+x1)/2;center.z=(z0+z1)/2;r.x=Math.max(.35*scale,(x1-x0)*.47);r.z=Math.max(.28*scale,(z1-z0)*.47);}
  torso.push({j,center,r,name:bone});
 }
 // Wrist and forearm cores (and hand direction) rather than skin-tight volumes:
 // light surface contact remains possible without permitting deep penetration.
 for(const s of ['L','R']){
  const elbow=p('lowerarm01.'+s),wrist=p('wrist.'+s);
  if(!elbow||!wrist)continue;
  const fore=elbow.clone().lerp(wrist,.55),hand=wrist.clone().add(wrist.clone().sub(elbow).normalize().multiplyScalar(.65*scale));
  for(const [name,point,r] of [['lowerarm01',fore,.13],['wrist',wrist,.14],['wrist',hand,.19]])probes.push({j:index.get(name+'.'+s),point,r:r*scale,name:s+' '+(name==='wrist'?'hand':'forearm')});
 }
 // Leg/core contact: trim the connected hip and knee seams, allow surface
 // contact and crossed legs when the actual depth separates their cores.
 function radius(key,a,b,fallback){
  const axis=b.clone().sub(a),length=axis.lengthSq(),dist=[];
  for(const v of limbPoints.get(key)||[]){const d=v.clone().sub(a),u=d.dot(axis)/length;if(u>.3&&u<.8)dist.push(d.addScaledVector(axis,-u).length());}
  return dist.length>10?clamp(quant(dist,.45)*.72,.12*scale,.65*scale):fallback*scale;
 }
 for(const s of ['L','R']){
  const hip=p('upperleg01.'+s),knee=p('lowerleg01.'+s),ankle=p('foot.'+s);
  if(!hip||!knee||!ankle)continue;
  for(const [name,a,b,lo,hi,r] of [['upperleg',hip,knee,.35,.88,.38],['lowerleg',knee,ankle,.12,.9,.25]]){
   legs.push({side:s,j:index.get(name+'01.'+s),a:a.clone().lerp(b,lo),b:a.clone().lerp(b,hi),r:radius(name+'.'+s,a,b,r)});
  }
 }
 // Store continuous, fixed-size residual definitions for the numerical solver.
 const coupling=[];
 const indices=joint=>rig.joints[index.get(joint)]?.params||[];
 for(const n of ['neck01','head','spine02','spine04','clavicle.L','clavicle.R','shoulder01.L','shoulder01.R','upperleg01.L','upperleg01.R','upperarm01.L','upperarm01.R','wrist.L','wrist.R','foot.L','foot.R']){
  const ids=indices(n);if(ids.length>1)coupling.push({ids,name:n});
 }
 const neck=[indices('neck01'),indices('head')];const shin=['L','R'].map(s=>({hinge:indices('lowerleg01.'+s)[0],twist:indices('lowerleg02.'+s)[0]})).filter(x=>x.hinge!=null&&x.twist!=null);
 return {torso,probes,legs,coupling,neck,shin,scale};
}
const transform=(rig,t,j,point)=>point.clone().sub(rig.joints[j].p).applyQuaternion(t.rotations[j]).add(t.positions[j]);
export function anatomyResiduals(rig,pose,t){
 const a=rig.anatomy;if(!a)return {soft:[],collision:[]};
 const soft=[],collision=[];
 for(const {ids} of a.coupling){
  let n=0;for(const i of ids){const p=rig.params[i],v=pose[i]||0;n+=(v/Math.max(1,v<0?-p.min:p.max))**2;}
  soft.push(Math.max(0,Math.sqrt(n)-1)*.8);
 }
 if(a.neck.every(x=>x.length>=3)){
  const [n,h]=a.neck;
  // Combined neck/head bend, turn and tilt, not independent limits.
  const angles=n.map((i,k)=>(pose[i]||0)+(pose[h[k]]||0)),ratio=Math.hypot(angles[0]/65,angles[1]/85,angles[2]/45);
  soft.push(Math.max(0,ratio-.8)*1.8);
 }
 for(const {hinge,twist} of a.shin){
  const p=rig.params[hinge],bend=Math.max(0,(pose[hinge]||0)-p.min-5),allowed=3+9*clamp(bend/45,0,1);
  soft.push(Math.max(0,Math.abs(pose[twist]||0)-allowed)/12);
 }
 for(const b of a.probes)for(const e of a.torso){
  const center=transform(rig,t,e.j,e.center),q=transform(rig,t,b.j,b.point).sub(center).applyQuaternion(t.rotations[e.j].clone().inverse());
  const rx=e.r.x+b.r,ry=e.r.y+b.r,rz=e.r.z+b.r,n=Math.hypot(q.x/rx,q.y/ry,q.z/rz);
  collision.push(Math.max(0,(1-n)*Math.min(rx,ry,rz)-.09*a.scale));
 }
 for(const l of a.legs.filter(x=>x.side==='L'))for(const r of a.legs.filter(x=>x.side==='R')){
  const la=transform(rig,t,l.j,l.a),lb=transform(rig,t,l.j,l.b),ra=transform(rig,t,r.j,r.a),rb=transform(rig,t,r.j,r.b);
  const pointSegment=(p,u,v)=>{const d=v.clone().sub(u),q=p.clone().sub(u),f=clamp(q.dot(d)/Math.max(1e-8,d.lengthSq()),0,1);return q.addScaledVector(d,-f).length();};
  let d=Infinity;for(let i=0;i<=4;i++){const f=i/4;d=Math.min(d,pointSegment(la.clone().lerp(lb,f),ra,rb),pointSegment(ra.clone().lerp(rb,f),la,lb));}
  collision.push(Math.max(0,l.r+r.r-d-.07*a.scale));
 }
 return {soft,collision};
}
