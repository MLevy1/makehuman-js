// Pose controls are rotations of the existing MakeHuman head-pivot bones.
// All coordinates used by the fit are in the neutral mesh's local space.
import * as THREE from 'three';
import {createAnatomy,anatomyResiduals,mirrorMap,setPoseParameter,symmetricIndices,symmetricPose} from './pose-anatomy.mjs';
export {symmetricPose} from './pose-anatomy.mjs';
import {basis,fitCamera,fitCameraOffset,projectPoint,rmsError,cameraLimits,defaultCamera,perspectiveDistance} from './camera-fit.js';
import {placePoints,placementQuaternion} from './character-placement.mjs';
import {contactKeys,contactState,sceneCost} from './scene-fit.js';
const D=Math.PI/180,clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const vec=a=>new THREE.Vector3(...a);
const xyz=[new THREE.Vector3(1,0,0),new THREE.Vector3(0,1,0),new THREE.Vector3(0,0,1)];
const configs=[
 ['root','Pelvis',[85,180,85]],['spine04','Lower spine',[40,45,35]],['spine02','Upper spine',[45,50,40]],
 ['neck01','Neck',[35,40,30]],['head','Head',[45,65,35]],
 ...['L','R'].flatMap((s,i)=>{const side=i?'Right':'Left';return [
  ['clavicle.'+s,side+' collar',[18,20,25]],
  ['shoulder01.'+s,side+' shoulder blade',[18,20,22]],
  ['upperarm01.'+s,side+' upper arm',null,'arm'],
  ['lowerarm01.'+s,side+' elbow',null,'elbow'],
  ['lowerarm02.'+s,side+' forearm rotation',null,'forearm'],
  ['wrist.'+s,side+' wrist',null,'wrist'],
  ['upperleg01.'+s,side+' thigh',null,'hip'],
  ['lowerleg01.'+s,side+' knee',null,'knee'],
  ['lowerleg02.'+s,side+' shin rotation',null,'shin'],
  ['foot.'+s,side+' ankle',null,'foot']
 ];})
];
export function createPoseRig(mesh,midY,landmarks,bodyIds=null){
 mesh.updateMatrixWorld(true);
 const inverse=new THREE.Matrix4().getInverse(mesh.matrixWorld),byName=new Map(mesh.skeleton.bones.map(b=>[b.name,b]));
 const pivot=name=>{const b=byName.get(name+'____head');if(!b)return null;return new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().multiplyMatrices(inverse,b.matrixWorld)).sub(new THREE.Vector3(0,midY,0));};
 const joints=[],byBone=new Map(),params=[];
 for(const [name,label,limits,kind] of configs){
  const bone=byName.get(name+'____head'),p=pivot(name);if(!bone||!p)continue;
  const localMatrix=new THREE.Matrix4().multiplyMatrices(inverse,bone.matrixWorld);
  const orientation=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(localMatrix));
  const j={name,label,bone,p,orientation,rest:bone.quaternion.clone(),restPosition:bone.position.clone(),parent:-1,params:[]};
  let axes=xyz, ranges=limits?.map(x=>[-x,x]),labels=['X · bend','Y · turn','Z · tilt'];
  if(kind){
   const s=name.slice(-1),side=s==='L'?1:-1,front=xyz[2].clone();
   const along=(from,to)=>{const a=pivot(from+'.'+s),b=pivot(to+'.'+s);return a&&b?b.sub(a).normalize():xyz[1].clone().negate();};
   const arm=along('upperarm01','lowerarm01'),fore=along('lowerarm01','wrist'),thigh=along('upperleg01','lowerleg01'),shin=along('lowerleg01','foot');
   const long=({arm,elbow:fore,forearm:fore,wrist:fore,hip:thigh,knee:shin,shin,foot:along('foot','toe2-1')})[kind];
   const flex=long.clone().cross(front).normalize(),sideAxis=long.clone().cross(flex).normalize().multiplyScalar(-side);
   if(kind==='arm'||kind==='hip'){
    axes=[flex,sideAxis,long];labels=['X · flexion','Z · abduction','Twist'];
    ranges=kind==='arm'?[[-50,165],[-45,110],[-90,90]]:[[-35,135],[-50,65],[-55,60]];
   }else if(kind==='elbow'||kind==='knee'){
    const proximal=kind==='elbow'?arm:thigh,distal=kind==='elbow'?fore:shin;
    const bend=proximal.angleTo(distal)/D,hinge=proximal.clone().cross(distal);
    // Angles are offsets from the actual bent rest skeleton, not from a
    // straight limb. Use its bend plane so full extension really is straight.
    axes=[hinge.lengthSq()>1e-8?hinge.normalize():(kind==='elbow'?flex:flex.clone().negate())];labels=['Flex'];
    ranges=[[-bend-(kind==='elbow'?3:5),Math.max(0,(kind==='elbow'?150:140)-bend)]];
   }else if(kind==='forearm'||kind==='shin'){
    axes=[long];labels=['Twist'];ranges=[kind==='forearm'?[-85,85]:[-12,12]];
   }else if(kind==='wrist'){
    axes=[flex,sideAxis];labels=['Flex / extend','Side deviation'];ranges=[[-75,75],[-30,35]];
   }else{
    axes=[xyz[0],xyz[2],xyz[1]];labels=['Flex / extend','Inversion / eversion','Twist'];ranges=[[-45,35],[-25,30],[-12,12]];
   }
  }
  for(let i=0;i<axes.length;i++){j.params.push(params.length);params.push({joint:name,label:labels[i],axis:axes[i],min:ranges[i][0],max:ranges[i][1]});}
  if(name==='root'){
   const parentMatrix=bone.parent?new THREE.Matrix4().multiplyMatrices(inverse,bone.parent.matrixWorld):new THREE.Matrix4();
   j.meshToParent=new THREE.Matrix4().getInverse(parentMatrix);
   for(let i=0;i<3;i++){j.params.push(params.length);params.push({joint:name,label:['X · shift','Y · shift','Z · shift'][i],axis:xyz[i],min:-150,max:150,kind:'translation'});}
  }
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
  const point=vec(value.point),joint=ancestor(bone),samples=[];
  // Surface markers follow the same blended skin weights as the actual mesh.
  const g=mesh.geometry,ids=value.vertices;
  if(ids?.length&&g?.skinIndices&&g?.skinWeights){
   const groups=new Map();
   for(const id of ids){const v=g.vertices[id],si=g.skinIndices[id],sw=g.skinWeights[id];if(!v||!si||!sw)continue;
    for(const c of ['x','y','z','w']){const w=sw[c]/ids.length;if(!(w>0))continue;const j=ancestor(mesh.skeleton.bones[si[c]]);if(!groups.has(j))groups.set(j,{joint:j,point:new THREE.Vector3(),weight:0});const group=groups.get(j);group.point.addScaledVector(v.clone().sub(new THREE.Vector3(0,midY,0)),w);group.weight+=w;}
   }
   const total=[...groups.values()].reduce((a,g)=>a+g.weight,0);
   if(total>0)for(const group of groups.values()){group.point.divideScalar(group.weight);group.weight/=total;samples.push(group);}
  }
  points[key]={point,joint,samples};
 }
 const rig={joints,params,points,mirrors:mirrorMap(params)};rig.anatomy=createAnatomy(rig,mesh,midY,bodyIds);return rig;
}
export const zeroPose=rig=>new Array(rig.params.length).fill(0);
function localQ(rig,j,pose){
 const q=new THREE.Quaternion();
 for(const index of j.params){const a=rig.params[index];if(a.kind!=='translation')q.multiply(new THREE.Quaternion().setFromAxisAngle(a.axis,(pose[index]||0)*D));}
 return q;
}
function rootOffset(rig,j,pose){
 const v=new THREE.Vector3();for(const i of j.params){const p=rig.params[i];if(p.kind==='translation')v.addScaledVector(p.axis,(pose[i]||0)/10);}return v;
}
function poseTransforms(rig,pose){
 const rotations=[],positions=[];
 for(const j of rig.joints){
  const parent=j.parent,local=localQ(rig,j,pose);
  if(parent<0){positions.push(j.p.clone().add(rootOffset(rig,j,pose)));rotations.push(local);}
  else{positions.push(j.p.clone().sub(rig.joints[parent].p).applyQuaternion(rotations[parent]).add(positions[parent]));rotations.push(rotations[parent].clone().multiply(local));}
 }
 return {rotations,positions};
}
export function poseAnatomy(rig,pose){return anatomyResiduals(rig,pose,poseTransforms(rig,pose));}
export function anatomyCost(rig,pose){const a=poseAnatomy(rig,pose);return a.soft.reduce((s,x)=>s+x*x,0)*3+a.collision.reduce((s,x)=>s+x*x,0)*45;}
export function constrainPoseChange(rig,from,to,enabled=true){
 if(!enabled)return to;
 const baseline=poseAnatomy(rig,from);
 // Allow existing overlaps to be undone. Sample the path as well as its end
 // so a slider cannot teleport a wrist across the torso in a single event.
 const allowed=p=>{const a=poseAnatomy(rig,p);return a.collision.every((v,i)=>v<=Math.max(.14*rig.anatomy.scale,baseline.collision[i]+.0001))&&
    a.soft.every((v,i)=>v<=Math.max(.35,baseline.soft[i]+.0001));};
 const distance=Math.max(0,...to.map((x,i)=>Math.abs((x||0)-(from[i]||0))));
 const steps=Math.max(1,Math.ceil(distance/6));let last=0;
 const at=f=>rig.params.map((_,i)=>(from[i]||0)+((to[i]||0)-(from[i]||0))*f);
 for(let i=1;i<=steps;i++){const f=i/steps;if(!allowed(at(f))){let lo=last,hi=f;for(let j=0;j<7;j++){const mid=(lo+hi)/2;if(allowed(at(mid)))lo=mid;else hi=mid;}return at(lo);}last=f;}
 return to;
}
export function editPoseAngle(rig,initial,i,value,options={}){
 const next=rig.params.map((_,j)=>initial[j]||0);setPoseParameter(rig,next,i,value,options.symmetry);
 return constrainPoseChange(rig,initial,next,options.anatomical!==false);
}
// A shape-independent starting pose for clothing and orthographic references.
export function relaxedStandingPose(rig,armPreset='relaxed-standing'){
 const pose=zeroPose(rig),byName=new Map(rig.joints.map((j,i)=>[j.name,i]));
 const position=(trans,name)=>trans.positions[byName.get(name)];
 const direction=(trans,a,b)=>position(trans,b).clone().sub(position(trans,a)).normalize();
 // Optimize small, independent chains, preserving the existing bone lengths.
 function adjust(names,score){
  const indices=names.flatMap(n=>rig.joints[byName.get(n)]?.params||[]);
  let best=score(poseTransforms(rig,pose));
  for(const step of [30,15,7,3,1,.3])for(let sweep=0;sweep<5;sweep++){
   let changed=false;
   for(const i of indices){
    const p=rig.params[i],value=pose[i];let chosen=value;
    for(const sign of [-1,1]){
     pose[i]=clamp(value+step*sign,p.min,p.max);
     const trial=score(poseTransforms(rig,pose));
     if(trial<best-1e-9){best=trial;chosen=pose[i];changed=true;}
    }
    pose[i]=chosen;
   }
   if(!changed)break;
  }
 }
 for(const s of ['L','R']){
  const n=name=>name+'.'+s;
  const has=names=>names.every(a=>byName.has(n(a)));
  const side=s==='L'?1:-1;
  if(has(['upperarm01','lowerarm01','wrist'])){
  const armSide=Math.sign(rig.joints[byName.get(n('upperarm01'))].p.x)||side;
  const angle=armPreset==='t-pose'?0:Math.PI/4;
  const target=new THREE.Vector3(armSide*Math.cos(angle),-Math.sin(angle),0);
  const standard=armPreset==='t-pose'||armPreset==='a-pose';
  const armTarget=standard?target:new THREE.Vector3(side*.035,-1,-.07).normalize(),foreTarget=standard?target:new THREE.Vector3(side*.015,-1,.14).normalize();
  adjust([n('upperarm01'),n('lowerarm01')],t=>direction(t,n('upperarm01'),n('lowerarm01')).distanceToSquared(armTarget)+direction(t,n('lowerarm01'),n('wrist')).distanceToSquared(foreTarget));
  }
  if(has(['upperleg01','lowerleg01','foot'])){
  const thighTarget=new THREE.Vector3(side*.035,-1,.04).normalize(),shinTarget=new THREE.Vector3(side*.015,-1,-.06).normalize();
  adjust([n('upperleg01'),n('lowerleg01')],t=>direction(t,n('upperleg01'),n('lowerleg01')).distanceToSquared(thighTarget)+direction(t,n('lowerleg01'),n('foot')).distanceToSquared(shinTarget));
  const footIndex=byName.get(n('foot'));
  adjust([n('foot')],t=>1-Math.abs(t.rotations[footIndex].w));
  }
 }
 // Preserve floor level as bent knees and splayed legs straighten.
 const feet=['foot.L','foot.R'].filter(name=>byName.has(name));
 if(feet.length){
  const t=poseTransforms(rig,pose),delta=Math.min(...feet.map(n=>rig.joints[byName.get(n)].p.y))-Math.min(...feet.map(n=>position(t,n).y));
  const y=rig.params.findIndex(p=>p.joint==='root'&&p.kind==='translation'&&p.axis.y===1);
  if(y>=0)pose[y]=clamp(10*delta,rig.params[y].min,rig.params[y].max);
 }
 return pose;
}
export function posedPoints(rig,pose,placement=null,floor=0){
 const {rotations,positions}=poseTransforms(rig,pose);
 const out={};
 const transform=(point,joint)=>joint<0?point:point.clone().sub(rig.joints[joint].p).applyQuaternion(rotations[joint]).add(positions[joint]);
 for(const [key,{point,joint,samples}] of Object.entries(rig.points)){
  const p=samples.length?samples.reduce((v,s)=>v.addScaledVector(transform(s.point,s.joint),s.weight),new THREE.Vector3()):transform(point,joint);
  out[key]=p.toArray();
 }
 return placePoints(out,placement,floor);
}
// Local anatomical basis: neutral model axes follow the selected joint and character placement.
export function landmarkAxes(rig,pose,key,placement){
 const j=rig.points[key]?.joint??-1,q=placementQuaternion(placement);
 if(j>=0)q.multiply(poseTransforms(rig,pose).rotations[j]);
 return xyz.map(a=>a.clone().applyQuaternion(q).toArray());
}
export function applyPose(rig,pose){
 if(!rig)return;
 for(const j of rig.joints){
  const q=localQ(rig,j,pose||[]);
  const delta=j.orientation.clone().inverse().multiply(q).multiply(j.orientation);
  j.bone.quaternion.copy(j.rest).multiply(delta);
  if(j.meshToParent){const offset=rootOffset(rig,j,pose||[]),origin=new THREE.Vector3().applyMatrix4(j.meshToParent);j.bone.position.copy(j.restPosition).add(offset.applyMatrix4(j.meshToParent).sub(origin));}
 }
}
export function resetPose(rig){if(rig)for(const j of rig.joints){j.bone.quaternion.copy(j.rest);j.bone.position.copy(j.restPosition);}}
const torso=new Set(['l-hip','r-hip','l-shoulder','r-shoulder']);
export function fitCameraAndPose(rig,observations,which,frame,initialCamera,initialPose=[],fitScale=true,options={}){
 if(observations.length<4)throw Error('Mark at least four distinct landmarks.');
 const zero=zeroPose(rig),start=zero.map((_,i)=>clamp(initialPose[i]||0,rig.params[i].min,rig.params[i].max));
 const pairsFor=pose=>{const points=posedPoints(rig,pose,options.placement,options.neutralFloor);return observations.map(p=>({...p,point:points[p.key]}));};
 const before=rmsError(pairsFor(start),which,initialCamera,frame),ground=options.ground,neutralFloor=options.neutralFloor||0,groundOn=contactKeys(ground).length>0;
 // Fit the torso first (when possible): a bent wrist should not dictate the global camera.
 const anchors=observations.filter(p=>torso.has(p.key));
 const seeds=[{camera:{...initialCamera},pose:start.slice()}];if(!options.lockCamera)seeds.push({camera:{...initialCamera,yaw:0,pitch:0,roll:0},pose:start.slice()});
 for(const subset of options.lockCamera?[]:[anchors,observations]){
  if(subset.length<4)continue;
  try{const pts=posedPoints(rig,start,options.placement,options.neutralFloor),result=fitCamera(subset.map(p=>({...p,point:pts[p.key]})),which,frame,initialCamera,fitScale,{sceneCost:state=>sceneCost(options.evidence,which,state,frame)});seeds.push({camera:result.state,pose:start.slice()});}catch{}
 }
 // Only optimize rotations that influence observed landmarks.
 const relevant=new Set();
 for(const p of observations){const pt=rig.points[p.key];for(let j of [pt?.joint??-1,...(pt?.samples||[]).map(s=>s.joint)])while(j>=0){for(const i of rig.joints[j].params)relevant.add(i);j=rig.joints[j].parent;}}
 for(const key of contactKeys(ground)){let j=rig.points[key]?.joint??-1;while(j>=0){for(const i of rig.joints[j].params)relevant.add(i);j=rig.joints[j].parent;}}
 const order=symmetricIndices(rig,[...relevant].filter(i=>rig.params[i].kind!=='translation').sort((a,b)=>a-b),options.symmetry);
 // Regularization favors modest rotations and keeps depth-ambiguous solutions near neutral.
 // Camera offsets are solved analytically each trial rather than as independent parameters.
 function evaluate(pose,camera){
  const pts=posedPoints(rig,pose,options.placement,options.neutralFloor);
  const pairs=observations.map(p=>({...p,point:pts[p.key]}));
  const state=options.lockCamera?camera:fitCameraOffset(pairs,which,camera,frame);
  let error=0,sq=0;
  for(const p of pairs){const q=projectPoint(p.point,which,state,frame),e=Math.hypot(q.x-p.photo.x,q.y-p.photo.y),w=p.weight??1;sq+=e*e;const n=e/Math.max(1,frame.ppm);error+=w*(n<1.2?n*n:2.4*n-1.44);}
  // Small penalties disambiguate unconstrained angles, not bone lengths.
  const penalty=pose.reduce((s,a,i)=>s+(rig.params[i].kind==='translation'?0:.000025*a*a*(rig.params[i].joint==='root'?3:1)),0);
  const anglePenalty=.000012*(camera.pitch**2+camera.roll**2)+.000004*camera.yaw**2;
  const contact=contactState(pts,ground,neutralFloor),scene=sceneCost(options.evidence,which,state,frame);
  return {cost:error+penalty+anglePenalty+(options.anatomical?anatomyCost(rig,pose):0)+35*contact.errors.reduce((s,x)=>s+x*x,0)+scene*40,contact,rms:Math.sqrt(sq/observations.length),state:{...state},pose:pose.slice()};
 }
 let best=null;
 for(const seed of seeds){
  const pose=seed.pose.slice(),cam={...seed.camera};let current=evaluate(pose,cam);
  for(const step of [30,15,8,4,2,1]){
   for(let sweep=0;sweep<5;sweep++){
    const old=current.cost;
    for(const i of order){
     const value=pose[i],original=pose.slice();let local=current,chosen=original;
     for(const sign of [-1,1]){const trial=original.slice();setPoseParameter(rig,trial,i,value+sign*step,options.symmetry);if(trial[i]===value)continue;const c=evaluate(trial,cam);if(c.cost<local.cost){local=c;chosen=trial;}}
     pose.splice(0,pose.length,...chosen);current=local;
    }
    for(const key of options.lockCamera?[]:['yaw','pitch','roll',...(fitScale?['zoom']:[]),...(cam.projection==='perspective'?['distance']:[])]){
     const v=key==='distance'?perspectiveDistance(cam):cam[key],delta=key==='zoom'||key==='distance'?v*step/160:step/2;let local=current,chosen=v;
     for(const sign of [-1,1]){cam[key]=clamp(v+sign*delta,...cameraLimits[key]);if(cam[key]===v)continue;const c=evaluate(pose,cam);if(c.cost<local.cost){local=c;chosen=cam[key];}}
     cam[key]=chosen;current=local;
    }
    if(old-current.cost<.00005)break;
   }
  }
  if(!best||current.cost<best.cost)best=current;
 }
 if(!best||!Number.isFinite(best.rms))throw Error('Pose fit failed');
 if(options.anatomical){const next=constrainPoseChange(rig,start,best.pose);if(next!==best.pose)best=evaluate(next,best.state);}
 if(!groundOn&&!options.evidence&&best.rms>before)return {state:{...initialCamera},pose:start,before,rms:before,poseFit:true,noImprovement:true};
 return {...best,before,poseFit:true,nearLimit:order.some(i=>Math.min(best.pose[i]-rig.params[i].min,rig.params[i].max-best.pose[i])<1.1)};
}

// Interactive IK: the selected joint has priority; camera, shape, and photo
// observations are never modified. Limit the solve to the relevant body chain.
const dragChain=key=>{
 const side=key[0]==='l'?'L':'R';
 if(key==='crown'||key==='nose')return ['neck01','head'];
 if(key.endsWith('-shoulder'))return ['clavicle.'+side,'shoulder01.'+side,'spine02'];
 if(key.endsWith('-elbow'))return ['upperarm01.'+side,'clavicle.'+side,'shoulder01.'+side];
 if(key.endsWith('-wrist'))return ['upperarm01.'+side,'lowerarm01.'+side,'lowerarm02.'+side];
 if(key.endsWith('-hip'))return ['root'];
 if(key.endsWith('-knee'))return ['upperleg01.'+side];
 if(key.endsWith('-ankle'))return ['upperleg01.'+side,'lowerleg01.'+side];
 if(key.endsWith('-toe')||key.endsWith('-heel'))return ['foot.'+side,'lowerleg02.'+side];
 return [];
};
export const isDraggable=key=>dragChain(key).length>0;
export function twistParameter(rig,key){
 const side=key[0]==='l'?'L':'R';
 const joint=key.endsWith('-shoulder')?'upperarm01.'+side:key.endsWith('-elbow')||key.endsWith('-wrist')?'lowerarm02.'+side:key.endsWith('-hip')?'upperleg01.'+side:key.endsWith('-knee')?'lowerleg02.'+side:(key.endsWith('-ankle')||key.endsWith('-toe')||key.endsWith('-heel'))?'foot.'+side:key==='crown'||key==='nose'?'head':'';
 return rig.params.findIndex(p=>p.joint===joint&&(p.label==='Twist'||joint==='head'&&p.label.startsWith('Y')));
}
const depthOf=(point,which,camera)=>basis(which,camera).direction.reduce((s,x,i)=>s+x*point[i],0);
export function beginLandmarkDrag(rig,key,which,frame,camera,pose=[],markedKeys=[],options={}){
 if(!rig.points[key])return null;
 const chain=dragChain(key).slice();
 // A second projection can keep the distal joint aligned while its upstream
 // joint moves. Permit its hinge to compensate, never stretch a bone.
 const side=key[0]==='l'?'L':'R';
 if(options.reference&&key.endsWith('-elbow'))chain.push('lowerarm01.'+side);
 if(options.reference&&key.endsWith('-knee'))chain.push('lowerleg01.'+side);
 if(contactKeys(options.ground).length&&['-hip','-knee','-ankle'].some(k=>key.endsWith(k)))chain.push('upperleg01.'+side,'lowerleg01.'+side,'foot.'+side);
 const hip=key.endsWith('-hip');
 const indices=rig.params.map((p,i)=>chain.includes(p.joint)&&(p.joint!=='root'||p.kind==='translation')?i:-1).filter(i=>i>=0);
 if(!indices.length)return null;
 const start=zeroPose(rig).map((_,i)=>pose[i]||0),points=posedPoints(rig,start,options.placement,options.neutralFloor);
 const project=k=>projectPoint(points[k],which,camera,frame);
 const reference=options.reference;
 // Preserve the current projection (not assumed or unmarked photo targets).
 // The selected target in the editing view remains the dominant goal.
 const locks=reference?[...new Set(reference.keys||[key])].filter(k=>points[k]).map(k=>({
  key:k,point:projectPoint(reference.targetPoints?.[k]||points[k],reference.which,reference.camera,reference.frame),
  weight:k===key?1.8:1.15
 })): [];
 return {rig,key,which,frame:{...frame},camera:{...camera},start,indices,origin:project(key),depth:depthOf(points[key],which,camera),
  symmetry:!!options.symmetry,anatomical:!!options.anatomical,placement:options.placement?{...options.placement}:null,ground:options.ground,neutralFloor:options.neutralFloor||0,reference:reference?{which:reference.which,camera:{...reference.camera},frame:{...reference.frame},locks}:null,
  anchors:[...new Set(hip?[]:markedKeys)].filter(k=>k!==key&&(!options.symmetry||k!==key.replace(/^[lr]-/,m=>m==='l-'?'r-':'l-'))&&points[k]).map(k=>({key:k,point:project(k),weight:.035}))};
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
export function dragLandmark(session,target,previous=session.start,depthTarget=null){
 const {rig,key,which,camera,frame,start,indices,anchors,reference,ground,neutralFloor,placement,symmetry,anatomical}=session;
 const scale=Math.max(1,frame.ppm*camera.zoom),pose=start.slice();
 for(const i of indices)setPoseParameter(rig,pose,i,previous[i]??start[i],symmetry);
 const goals=[{key,point:target,weight:1},...anchors],prior=.0012;
 function evaluate(v){
  const pts=posedPoints(rig,v,placement,neutralFloor),res=[];
  for(const g of goals){const p=projectPoint(pts[g.key],which,camera,frame),w=Math.sqrt(g.weight)/scale;res.push((p.x-g.point.x)*w,(p.y-g.point.y)*w);}
  if(reference){
   const refScale=Math.max(1,reference.frame.ppm*reference.camera.zoom);
   for(const g of reference.locks){const p=projectPoint(pts[g.key],reference.which,reference.camera,reference.frame),w=Math.sqrt(g.weight)/refScale;res.push((p.x-g.point.x)*w,(p.y-g.point.y)*w);}
  }
  for(const x of contactState(pts,ground,neutralFloor).errors)res.push(x*5);
  if(Number.isFinite(depthTarget))res.push(depthOf(pts[key],which,camera)-depthTarget);
  for(const i of indices)res.push((v[i]-start[i])*prior*(anatomical&&['nose','crown'].includes(key)?(rig.params[i].joint==='neck01'?8:4):1));
  if(anatomical){const a=poseAnatomy(rig,v);res.push(...a.soft.map(x=>x*1.8),...a.collision.map(x=>x*7));}
  return {res,cost:res.reduce((s,x)=>s+x*x,0)};
 }
 let best=evaluate(pose);
 for(let iter=0;iter<6;iter++){
  const j=indices.map(i=>{
   const old=pose[i],trial=pose.slice();setPoseParameter(rig,trial,i,old+.4,symmetry);if(Math.abs(trial[i]-old)<1e-8)setPoseParameter(rig,trial,i,old-.4,symmetry);const d=trial[i]-old;if(Math.abs(d)<1e-8)return best.res.map(()=>0);const r=evaluate(trial).res;return r.map((x,k)=>(x-best.res[k])/d);
  });
  const a=j.map((v,i)=>j.map((w,k)=>v.reduce((s,x,t)=>s+x*w[t],0)+(i===k?.00004:0)));
  const b=j.map(v=>-v.reduce((s,x,t)=>s+x*best.res[t],0)),delta=linearSolve(a,b);
  if(!delta)break;
  let improved=false;
  for(const factor of [1,.5,.25]){
   const candidate=pose.slice();indices.forEach((i,k)=>{setPoseParameter(rig,candidate,i,pose[i]+clamp(delta[k],-25,25)*factor,symmetry);});
   const trial=evaluate(candidate);
   if(trial.cost<best.cost-1e-10){pose.splice(0,pose.length,...candidate);best=trial;improved=true;break;}
  }
  if(!improved){
   // Escape a straight-chain singularity or a clamped direction.
   let choice=null;
   for(const i of indices)for(const sign of [-1,1]){
    const candidate=pose.slice();setPoseParameter(rig,candidate,i,pose[i]+sign*6,symmetry);const trial=evaluate(candidate);
    if(trial.cost<(choice?.trial.cost??best.cost)-1e-10)choice={candidate,trial};
   }
   if(!choice)break;pose.splice(0,pose.length,...choice.candidate);best=choice.trial;
  }
 }
 const guarded=anatomical?constrainPoseChange(rig,previous,pose):pose,blocked=guarded!==pose;if(blocked)pose.splice(0,pose.length,...guarded);
 const finalPoints=posedPoints(rig,pose,placement,neutralFloor),projected=projectPoint(finalPoints[key],which,camera,frame);
 const referenceError=reference?.locks.length?Math.sqrt(reference.locks.reduce((sum,g)=>{const p=projectPoint(finalPoints[g.key],reference.which,reference.camera,reference.frame);return sum+(p.x-g.point.x)**2+(p.y-g.point.y)**2;},0)/reference.locks.length):null;
 return {pose,blocked,projected,depth:depthOf(finalPoints[key],which,camera),error:Math.hypot(projected.x-target.x,projected.y-target.y),referenceError,nearLimit:indices.filter(i=>Math.min(pose[i]-rig.params[i].min,rig.params[i].max-pose[i])<.5).map(i=>rig.params[i].joint+' · '+rig.params[i].label)};
}

// World-axis position targets use the same bounded inverse-kinematics solver,
// regardless of the independent inspector camera's orientation.
export function beginLandmarkPosition(rig,key,frame,pose=[],options={}){
 return beginLandmarkDrag(rig,key,'front',frame,defaultCamera(),pose,[],options);
}
export function moveLandmarkPosition(session,target,previous=session.start){
 const out=dragLandmark(session,projectPoint(target,'front',session.camera,session.frame),previous,target[2]);
 const position=posedPoints(session.rig,out.pose,session.placement,session.neutralFloor)[session.key];
 return {...out,position,distance:Math.hypot(...position.map((v,i)=>v-target[i]))};
}

// Apply ground contacts independently of photo fitting. Keep the rest of the
// pose fixed and optionally penalize movement of marked photo joints.
export function fitGroundPose(rig,initial,ground,neutralFloor,reference=null,placement=null,options={}){
 const pose=zeroPose(rig).map((_,i)=>clamp(initial[i]||0,rig.params[i].min,rig.params[i].max)),start=pose.slice(),keys=contactKeys(ground);
 if(!keys.length)throw Error('Select at least one planted foot.');
 const sides=new Set(keys.map(k=>k.startsWith('l')?'L':'R'));
 const indices=symmetricIndices(rig,rig.params.map((p,i)=>sides.has(p.joint.slice(-1))&&/^(upperleg01|lowerleg01|foot)\./.test(p.joint)?i:-1).filter(i=>i>=0),options.symmetry);
 const original=posedPoints(rig,pose,placement,neutralFloor);
 function evaluate(p){const points=posedPoints(rig,p,placement,neutralFloor),contact=contactState(points,ground,neutralFloor);
  let cost=70*contact.errors.reduce((s,x)=>s+x*x,0)+indices.reduce((s,i)=>s+.00013*(p[i]-start[i])**2,0);
  if(reference)for(const k of reference.keys||[]){if(!points[k]||!original[k])continue;const a=projectPoint(points[k],reference.which,reference.camera,reference.frame),b=projectPoint(original[k],reference.which,reference.camera,reference.frame);cost+=.6*((a.x-b.x)**2+(a.y-b.y)**2)/Math.max(1,reference.frame.ppm*reference.camera.zoom)**2;}
  return {cost:cost+(options.anatomical?anatomyCost(rig,p):0),contact};
 }
 let best=evaluate(pose);
 for(const step of [25,12,6,3,1,.3])for(let sweep=0;sweep<12;sweep++){let changed=false;for(const i of indices){const old=pose[i],original=pose.slice();let chosen=original;for(const sign of [-1,1]){const trial=original.slice();setPoseParameter(rig,trial,i,old+sign*step,options.symmetry);let v=evaluate(trial);if(v.cost<best.cost-1e-8){best=v;chosen=trial;changed=true;}}pose.splice(0,pose.length,...chosen);}if(!changed)break;}
 const guarded=options.anatomical?constrainPoseChange(rig,start,pose):pose;return {pose:guarded,contact:evaluate(guarded).contact};
}

