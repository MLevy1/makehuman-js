// Pose controls are rotations of the existing MakeHuman head-pivot bones.
// All coordinates used by the fit are in the neutral mesh's local space.
import * as THREE from 'three';
import {basis,fitCamera,projectPoint,rmsError,cameraLimits} from './camera-fit.js';
const D=Math.PI/180,clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const vec=a=>new THREE.Vector3(...a);
const xyz=[new THREE.Vector3(1,0,0),new THREE.Vector3(0,1,0),new THREE.Vector3(0,0,1)];
const configs=[
 ['root','Pelvis',[30,35,30]],['spine04','Lower spine',[30,28,25]],['spine02','Upper spine',[35,35,30]],
 ['neck01','Neck',[35,40,30]],['head','Head',[45,65,35]],
 ...['L','R'].flatMap((s,i)=>{const side=i?'Right':'Left';return [
  ['clavicle.'+s,side+' collar',[18,20,25]],
  ['upperarm01.'+s,side+' upper arm',[125,115,145]],
  ['lowerarm01.'+s,side+' elbow',[-38,125],'elbow'],
  ['upperleg01.'+s,side+' thigh',[120,55,60]],
  ['lowerleg01.'+s,side+' knee',[-8,140],'knee']
 ];})
];
export function createPoseRig(mesh,midY,landmarks){
 mesh.updateMatrixWorld(true);
 const inverse=new THREE.Matrix4().getInverse(mesh.matrixWorld),byName=new Map(mesh.skeleton.bones.map(b=>[b.name,b]));
 const pivot=name=>{const b=byName.get(name+'____head');if(!b)return null;return new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().multiplyMatrices(inverse,b.matrixWorld)).sub(new THREE.Vector3(0,midY,0));};
 const joints=[],byBone=new Map(),params=[];
 for(const [name,label,limits,kind] of configs){
  const bone=byName.get(name+'____head'),p=pivot(name);if(!bone||!p)continue;
  const localMatrix=new THREE.Matrix4().multiplyMatrices(inverse,bone.matrixWorld);
  const orientation=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(localMatrix));
  const j={name,label,bone,p,orientation,rest:bone.quaternion.clone(),parent:-1,params:[]};
  let axes=xyz, ranges=limits.map(x=>[-x,x]);
  if(kind){
   const s=name.slice(-1);let axis;
   if(kind==='elbow'){
    const upper=pivot('upperarm01.'+s);
    axis=upper?p.clone().sub(upper).cross(new THREE.Vector3(0,0,1)).normalize():xyz[0].clone();
   }else axis=xyz[0].clone();
   if(axis.lengthSq()<.5)axis=xyz[0].clone();
   axes=[axis];ranges=[limits];
  }
  for(let i=0;i<axes.length;i++){j.params.push(params.length);params.push({joint:name,label:kind?'Flex': ['X · bend','Y · turn','Z · tilt'][i],axis:axes[i],min:ranges[i][0],max:ranges[i][1]});}
  byBone.set(bone,joints.length);joints.push(j);
 }
 function ancestor(b){while(b){if(byBone.has(b))return byBone.get(b);b=b.parent;}return -1;}
 for(const j of joints)j.parent=ancestor(j.bone.parent);
 // Ensure forward kinematics visits parents before children.
 for(let i=0;i<joints.length;i++)if(joints[i].parent>=i)throw Error('Unexpected pose hierarchy');
 const points={};
 for(const [key,value] of Object.entries(landmarks)){
  if(!value.point)continue;
  const bone=byName.get(value.bone+'____head');
  points[key]={point:vec(value.point),joint:ancestor(bone)};
 }
 return {joints,params,points};
}
export const zeroPose=rig=>new Array(rig.params.length).fill(0);
function localQ(rig,j,pose){
 const q=new THREE.Quaternion();
 for(const index of j.params){const a=rig.params[index];q.multiply(new THREE.Quaternion().setFromAxisAngle(a.axis,(pose[index]||0)*D));}
 return q;
}
export function posedPoints(rig,pose){
 const rotations=[],positions=[];
 for(const j of rig.joints){
  const parent=j.parent,local=localQ(rig,j,pose);
  if(parent<0){positions.push(j.p.clone());rotations.push(local);}
  else{positions.push(j.p.clone().sub(rig.joints[parent].p).applyQuaternion(rotations[parent]).add(positions[parent]));rotations.push(rotations[parent].clone().multiply(local));}
 }
 const out={};
 for(const [key,{point,joint}] of Object.entries(rig.points)){
  const p=joint<0?point:point.clone().sub(rig.joints[joint].p).applyQuaternion(rotations[joint]).add(positions[joint]);
  out[key]=p.toArray();
 }
 return out;
}
export function applyPose(rig,pose){
 if(!rig)return;
 for(const j of rig.joints){
  const q=localQ(rig,j,pose||[]);
  const delta=j.orientation.clone().inverse().multiply(q).multiply(j.orientation);
  j.bone.quaternion.copy(j.rest).multiply(delta);
 }
}
export function resetPose(rig){if(rig)for(const j of rig.joints)j.bone.quaternion.copy(j.rest);}
const torso=new Set(['l-hip','r-hip','l-shoulder','r-shoulder']);
export function fitCameraAndPose(rig,observations,which,frame,initialCamera,initialPose=[],fitScale=true){
 if(observations.length<4)throw Error('Mark at least four distinct landmarks.');
 const zero=zeroPose(rig),start=zero.map((_,i)=>clamp(initialPose[i]||0,rig.params[i].min,rig.params[i].max));
 const pairsFor=pose=>{const points=posedPoints(rig,pose);return observations.map(p=>({...p,point:points[p.key]}));};
 const before=rmsError(pairsFor(start),which,initialCamera,frame);
 // Fit the torso first (when possible): a bent wrist should not dictate the global camera.
 const anchors=observations.filter(p=>torso.has(p.key));
 const seeds=[{camera:{...initialCamera},pose:start.slice()},{camera:{...initialCamera,yaw:0,pitch:0,roll:0},pose:start.slice()}];
 for(const subset of [anchors,observations]){
  if(subset.length<4)continue;
  try{const pts=posedPoints(rig,start),result=fitCamera(subset.map(p=>({...p,point:pts[p.key]})),which,frame,initialCamera,fitScale);seeds.push({camera:result.state,pose:start.slice()});}catch{}
 }
 // Only optimize rotations that influence observed landmarks.
 const relevant=new Set();
 for(const p of observations){let j=rig.points[p.key]?.joint??-1;while(j>=0){for(const i of rig.joints[j].params)relevant.add(i);j=rig.joints[j].parent;}}
 const order=[...relevant].sort((a,b)=>a-b);
 // Regularization favors modest rotations and keeps depth-ambiguous solutions near neutral.
 // Camera offsets are solved analytically each trial rather than as independent parameters.
 function evaluate(pose,camera){
  const pts=posedPoints(rig,pose),b=basis(which,camera),scale=frame.ppm*camera.zoom;
  let sw=0,dx=0,dy=0;
  const projections=observations.map(p=>{
   const q=pts[p.key],w=p.weight??1,x=scale*(q[0]*b.right[0]+q[1]*b.right[1]+q[2]*b.right[2]),y=-scale*(q[0]*b.up[0]+q[1]*b.up[1]+q[2]*b.up[2]);
   sw+=w;dx+=w*(p.photo.x-frame.cx-x);dy+=w*(p.photo.y-frame.cy-y);return {p,x,y,w};
  });
  dx/=sw;dy/=sw;
  let error=0,sq=0;
  for(const {p,x,y,w} of projections){const e=Math.hypot(frame.cx+dx+x-p.photo.x,frame.cy+dy+y-p.photo.y);sq+=e*e;const n=e/Math.max(1,frame.ppm);error+=w*(n<1.2?n*n:2.4*n-1.44);}
  // Small penalties disambiguate unconstrained angles, not bone lengths.
  const penalty=pose.reduce((s,a,i)=>s+.000025*a*a*(rig.params[i].joint==='root'?3:1),0);
  const anglePenalty=.000012*(camera.pitch**2+camera.roll**2)+.000004*camera.yaw**2;
  return {cost:error+penalty+anglePenalty,rms:Math.sqrt(sq/observations.length),state:{...camera,dx,dy},pose:pose.slice()};
 }
 let best=null;
 for(const seed of seeds){
  const pose=seed.pose.slice(),cam={...seed.camera};let current=evaluate(pose,cam);
  for(const step of [30,15,8,4,2,1]){
   for(let sweep=0;sweep<5;sweep++){
    const old=current.cost;
    for(const i of order){
     const p=rig.params[i],value=pose[i];let local=current,chosen=value;
     for(const sign of [-1,1]){pose[i]=clamp(value+sign*step,p.min,p.max);if(pose[i]===value)continue;const c=evaluate(pose,cam);if(c.cost<local.cost){local=c;chosen=pose[i];}}
     pose[i]=chosen;current=local;
    }
    for(const key of ['yaw','pitch','roll',...(fitScale?['zoom']:[])]){
     const v=cam[key],delta=key==='zoom'?v*step/160:step/2;let local=current,chosen=v;
     for(const sign of [-1,1]){cam[key]=clamp(v+sign*delta,...cameraLimits[key]);if(cam[key]===v)continue;const c=evaluate(pose,cam);if(c.cost<local.cost){local=c;chosen=cam[key];}}
     cam[key]=chosen;current=local;
    }
    if(old-current.cost<.00005)break;
   }
  }
  if(!best||current.cost<best.cost)best=current;
 }
 if(!best||!Number.isFinite(best.rms))throw Error('Pose fit failed');
 if(best.rms>before)return {state:{...initialCamera},pose:start,before,rms:before,poseFit:true,noImprovement:true};
 return {...best,before,poseFit:true,nearLimit:order.some(i=>Math.min(best.pose[i]-rig.params[i].min,rig.params[i].max-best.pose[i])<1.1)};
}

// Interactive IK: the selected joint has priority; camera, shape, and photo
// observations are never modified. Limit the solve to the relevant body chain.
const dragChain=key=>{
 const side=key[0]==='l'?'L':'R';
 if(key==='crown'||key==='nose')return ['neck01','head'];
 if(key.endsWith('-shoulder'))return ['clavicle.'+side,'spine02'];
 if(key.endsWith('-elbow'))return ['upperarm01.'+side,'clavicle.'+side];
 if(key.endsWith('-wrist'))return ['upperarm01.'+side,'lowerarm01.'+side];
 if(key.endsWith('-hip'))return ['root'];
 if(key.endsWith('-knee'))return ['upperleg01.'+side];
 if(key.endsWith('-ankle'))return ['upperleg01.'+side,'lowerleg01.'+side];
 return [];
};
export function beginLandmarkDrag(rig,key,which,frame,camera,pose=[],markedKeys=[]){
 if(!rig.points[key])return null;
 const chain=dragChain(key),indices=rig.params.map((p,i)=>chain.includes(p.joint)?i:-1).filter(i=>i>=0);
 if(!indices.length)return null;
 const start=zeroPose(rig).map((_,i)=>pose[i]||0),points=posedPoints(rig,start);
 const project=k=>projectPoint(points[k],which,camera,frame);
 return {rig,key,which,frame:{...frame},camera:{...camera},start,indices,origin:project(key),
  anchors:[...new Set(markedKeys)].filter(k=>k!==key&&points[k]).map(k=>({key:k,point:project(k),weight:.035}))};
}
function linearSolve(a,b){
 const n=b.length;
 for(let i=0;i<n;i++){
  let k=i;for(let j=i+1;j<n;j++)if(Math.abs(a[j][i])>Math.abs(a[k][i]))k=j;
  [a[i],a[k]]=[a[k],a[i]];[b[i],b[k]]=[b[k],b[i]];
  if(Math.abs(a[i][i])<1e-12)return null;
  for(let j=i+1;j<n;j++){const f=a[j][i]/a[i][i];for(let h=i;h<n;h++)a[j][h]-=f*a[i][h];b[j]-=f*b[i];}
 }
 const x=Array(n).fill(0);for(let i=n-1;i>=0;i--){let v=b[i];for(let j=i+1;j<n;j++)v-=a[i][j]*x[j];x[i]=v/a[i][i];}return x;
}
export function dragLandmark(session,target,previous=session.start){
 const {rig,key,which,camera,frame,start,indices,anchors}=session;
 const scale=Math.max(1,frame.ppm*camera.zoom),pose=start.slice();
 for(const i of indices)pose[i]=clamp(previous[i]??start[i],rig.params[i].min,rig.params[i].max);
 const goals=[{key,point:target,weight:1},...anchors],prior=.0012;
 function evaluate(v){
  const pts=posedPoints(rig,v),res=[];
  for(const g of goals){const p=projectPoint(pts[g.key],which,camera,frame),w=Math.sqrt(g.weight)/scale;res.push((p.x-g.point.x)*w,(p.y-g.point.y)*w);}
  for(const i of indices)res.push((v[i]-start[i])*prior);
  return {res,cost:res.reduce((s,x)=>s+x*x,0)};
 }
 let best=evaluate(pose);
 for(let iter=0;iter<6;iter++){
  const j=indices.map(i=>{
   const old=pose[i],p=rig.params[i],v=old+.4<=p.max?old+.4:old-.4;pose[i]=v;const r=evaluate(pose).res;pose[i]=old;return r.map((x,k)=>(x-best.res[k])/(v-old));
  });
  const a=j.map((v,i)=>j.map((w,k)=>v.reduce((s,x,t)=>s+x*w[t],0)+(i===k?.00004:0)));
  const b=j.map(v=>-v.reduce((s,x,t)=>s+x*best.res[t],0)),delta=linearSolve(a,b);
  if(!delta)break;
  let improved=false;
  for(const factor of [1,.5,.25]){
   const candidate=pose.slice();indices.forEach((i,k)=>{const p=rig.params[i];candidate[i]=clamp(pose[i]+clamp(delta[k],-25,25)*factor,p.min,p.max);});
   const trial=evaluate(candidate);
   if(trial.cost<best.cost-1e-10){indices.forEach(i=>pose[i]=candidate[i]);best=trial;improved=true;break;}
  }
  if(!improved){
   // Escape a straight-chain singularity or a clamped direction.
   let choice=null;
   for(const i of indices)for(const sign of [-1,1]){
    const candidate=pose.slice(),p=rig.params[i];candidate[i]=clamp(pose[i]+sign*6,p.min,p.max);const trial=evaluate(candidate);
    if(trial.cost<(choice?.trial.cost??best.cost)-1e-10)choice={candidate,trial};
   }
   if(!choice)break;indices.forEach(i=>pose[i]=choice.candidate[i]);best=choice.trial;
  }
 }
 const projected=projectPoint(posedPoints(rig,pose)[key],which,camera,frame);
 return {pose,projected,error:Math.hypot(projected.x-target.x,projected.y-target.y)};
}
