import assert from 'node:assert/strict';
import fs from 'node:fs';
import THREE from 'three';
import {createPoseRig,zeroPose,relaxedStandingPose,posedPoints,applyPose,resetPose,fitCameraAndPose,beginLandmarkDrag,dragLandmark,beginLandmarkPosition,moveLandmarkPosition} from './pose-fit.js';
import {projectPoint,fitCamera,defaultCamera,basis,fitCameraOffset} from './camera-fit.js';

// Test the actual MakeHuman joint hierarchy rather than a simplified stick figure.
const data=JSON.parse(fs.readFileSync(new URL('../node_modules/makehuman-data/public/data/models/human_full_size.json',import.meta.url),'utf8'));
const mesh=new THREE.Object3D(),bones=data.bones.map(b=>{const node=new THREE.Bone();node.name=b.name;node.position.fromArray(b.pos);node.quaternion.fromArray(b.rotq);return node;});
for(let i=0;i<bones.length;i++){const parent=data.bones[i].parent;(parent<0?mesh:bones[parent]).add(bones[i]);}mesh.skeleton={bones};mesh.updateMatrixWorld(true);
const midY=0,point=name=>new THREE.Vector3().setFromMatrixPosition(bones.find(b=>b.name===name+'____head').matrixWorld);
const landmarks={};
for(const [key,name] of [['shoulder','upperarm01'],['elbow','lowerarm01'],['wrist','wrist'],['hip','upperleg01'],['knee','lowerleg01'],['ankle','foot']])for(const side of ['L','R']){
 const bone=name+'.'+side;landmarks[side.toLowerCase()+'-'+key]={bone,point:point(bone).toArray()};
}
landmarks.crown={bone:'head',point:point('head').add(new THREE.Vector3(0,2,0)).toArray()};
landmarks.nose={bone:'head',point:point('head').add(new THREE.Vector3(0,.8,1)).toArray()};
const rig=createPoseRig(mesh,midY,landmarks),pose=zeroPose(rig);
function set(j,l,v){const i=rig.params.findIndex(a=>a.joint===j&&a.label.startsWith(l));assert(i>=0);pose[i]=v;}
set('upperarm01.L','Z',100);set('lowerarm01.L','Flex',35);set('upperarm01.R','Z',25);set('lowerarm01.R','Flex',60);set('spine02','Z',15);set('head','Z',-25);set('upperleg01.R','X',30);set('lowerleg01.R','Flex',25);
const observed=posedPoints(rig,pose),neutral=posedPoints(rig,zeroPose(rig)),frame={ppm:35,cx:270,cy:340},cam={yaw:13,pitch:-7,roll:2,zoom:1,dx:10,dy:0};
const neutralLengths=bones.map(b=>b.position.length());
applyPose(rig,pose);mesh.updateMatrixWorld(true);
assert(bones.some(b=>b.quaternion.angleTo?b.quaternion.angleTo(new THREE.Quaternion())>.1:Math.abs(b.quaternion.w-1)>.01));
for(const [key,{bone}] of Object.entries(landmarks)){if(key==='crown'||key==='nose')continue;assert(point(bone).distanceTo(new THREE.Vector3(...observed[key]))<1e-6,key);}
assert.deepEqual(bones.map(b=>b.position.length()),neutralLengths);
resetPose(rig);mesh.updateMatrixWorld(true);for(const j of rig.joints)assert(j.bone.quaternion.equals(j.rest));
for(const subset of [Object.keys(landmarks),['crown','nose','l-shoulder','r-shoulder','l-hip','r-hip','l-elbow']]){
 const pairs=subset.map(key=>({key,point:neutral[key],photo:projectPoint(observed[key],'front',cam,frame)}));
 const rigid=fitCamera(pairs,'front',frame,defaultCamera(),true);
 const result=fitCameraAndPose(rig,pairs,'front',frame,rigid.state,[],true);
 console.log(subset.length+' landmarks: rigid '+rigid.rms.toFixed(2)+' px → pose '+result.rms.toFixed(2)+' px');
 assert(result.rms<rigid.rms*.65);assert(result.pose.some(v=>Math.abs(v)>15));
 assert(result.pose.every((v,i)=>v>=rig.params[i].min&&v<=rig.params[i].max));
}
console.log('Rig rotations, bone lengths, neutral restoration, full and cropped pose fits passed');

// Interactive target is reachable by the local limb chain; fixed camera
// and opposite shoulder must not move. Repeat through a side projection.
for(const which of ['front','side']){
 const start=zeroPose(rig),targetPose=start.slice(),index=rig.params.findIndex(p=>p.joint==='lowerarm01.L'&&p.label==='Flex');
 targetPose[index]=35;
 const goal=projectPoint(posedPoints(rig,targetPose)['l-wrist'],which,cam,frame);
 const session=beginLandmarkDrag(rig,'l-wrist',which,frame,cam,start,['l-elbow','r-shoulder','r-wrist','l-hip']);
 const initial=Math.hypot(session.origin.x-goal.x,session.origin.y-goal.y);
 const r=dragLandmark(session,goal);
 console.log(which+' wrist: '+initial.toFixed(2)+' px → '+r.error.toFixed(2)+' px');
 assert(r.error<Math.max(1,initial*.12));assert.deepEqual(session.camera,cam);
 assert.deepEqual(posedPoints(rig,r.pose)['r-shoulder'],neutral['r-shoulder']);
 assert.deepEqual(start,zeroPose(rig));
 assert(r.pose.every((v,i)=>v>=rig.params[i].min&&v<=rig.params[i].max));
}
console.log('Interactive landmark drags passed');

// A depth target uses the camera's third axis, rather than changing scale.
// The same projected position admits two possible limb configurations.
const bent=zeroPose(rig);bent[rig.params.findIndex(p=>p.joint==='lowerarm01.L')]=60;
const ds=beginLandmarkDrag(rig,'l-wrist','front',frame,defaultCamera(),bent);
const dp=dragLandmark(ds,ds.origin,ds.start,ds.depth+.8);
console.log('Wrist depth: requested 8 cm, achieved '+((dp.depth-ds.depth)*10).toFixed(1)+' cm; screen residual '+dp.error.toFixed(2)+' px');
assert(Math.abs(dp.depth-ds.depth-.8)<.35);assert(dp.error<12);
assert.deepEqual(ds.camera,defaultCamera());
for(const side of ['L','R']){
 for(const joint of ['upperarm01','upperleg01','lowerarm02','lowerleg02','wrist','foot'])assert(rig.params.some(p=>p.joint===joint+'.'+side));
 assert.equal(rig.params.filter(p=>p.joint==='lowerarm01.'+side).length,1);
 assert.equal(rig.params.filter(p=>p.joint==='lowerleg01.'+side).length,1);
}
// Test surface association with two independently moving weighted bones.
const g=new THREE.JSONLoader().parse({...data,materials:[]}).geometry;
mesh.geometry=g;
const ids=[8450,8451,8452,8453];
const surfacePoint=ids.reduce((v,i)=>v.add(g.vertices[i]),new THREE.Vector3()).divideScalar(ids.length);
const rig2=createPoseRig(mesh,0,{surface:{point:surfacePoint.toArray(),bone:'spine02',vertices:ids}});
assert(rig2.points.surface.samples.length>0);
assert(new THREE.Vector3(...posedPoints(rig2,zeroPose(rig2)).surface).distanceTo(surfacePoint)<1e-6);
const v=zeroPose(rig2);v[rig2.params.findIndex(p=>p.joint==='spine02')]=25;
assert(new THREE.Vector3(...posedPoints(rig2,v).surface).distanceTo(surfacePoint)>.05);
console.log('Depth, new joint controls, and weighted surface landmarks passed');

// Edit a side-fitted arm from the front. A horizontal correction is ambiguous
// in the side image; the second projection should resist unnecessary drift.
const sideCam={...defaultCamera(),yaw:7,pitch:3},frontCam=defaultCamera(),start=zeroPose(rig);
start[rig.params.findIndex(p=>p.joint==='upperarm01.R'&&p.label.startsWith('Z'))]=30;
start[rig.params.findIndex(p=>p.joint==='lowerarm01.R'&&p.label==='Flex')]=65;
const sidePoints=posedPoints(rig,start),keys=['r-shoulder','r-elbow','r-wrist'];
const free=beginLandmarkDrag(rig,'r-wrist','front',frame,frontCam,start);
const locked=beginLandmarkDrag(rig,'r-wrist','front',frame,frontCam,start,[],{reference:{which:'side',camera:sideCam,frame,keys}});
const goal={x:free.origin.x+35,y:free.origin.y};
const loose=dragLandmark(free,goal),held=dragLandmark(locked,goal);
function drift(pose){const pts=posedPoints(rig,pose);return Math.sqrt(keys.reduce((sum,k)=>{const a=projectPoint(pts[k],'side',sideCam,frame),b=projectPoint(sidePoints[k],'side',sideCam,frame);return sum+(a.x-b.x)**2+(a.y-b.y)**2;},0)/keys.length);}
console.log('Side-fit drift from front edit:',drift(loose.pose).toFixed(2),'→',drift(held.pose).toFixed(2),'px; target residual',held.error.toFixed(2),'px');
assert(drift(held.pose)<drift(loose.pose)*.8);assert(held.error<20);
assert(Math.abs(held.referenceError-drift(held.pose))<1e-8);
assert.deepEqual(locked.reference.camera,sideCam);assert.deepEqual(locked.camera,frontCam);
assert.deepEqual(posedPoints(rig,held.pose)['l-wrist'],sidePoints['l-wrist']);
assert(held.pose.every((v,i)=>v>=rig.params[i].min&&v<=rig.params[i].max));
console.log('Independent-view pose editing with optional reference projection constraints passed.');

// Real skeleton, three independent world-space target axes.
for(const key of ['r-wrist','l-ankle']){
 const p=start.slice();
 if(key==='l-ankle'){
  p[rig.params.findIndex(p=>p.joint==='lowerleg01.L'&&p.label==='Flex')]=55;
  p[rig.params.findIndex(p=>p.joint==='upperleg01.L'&&p.label.startsWith('X'))]=20;
 }
 const points=posedPoints(rig,p),initial=points[key],other=key==='r-wrist'?'l-wrist':'r-ankle';
 for(let i=0;i<3;i++){
  const target=initial.slice();target[i]+=.4;
  const session=beginLandmarkPosition(rig,key,frame,p);
  const out=moveLandmarkPosition(session,target);
  console.log(key,'XYZ'[i],'requested 4 cm, achieved',((out.position[i]-initial[i])*10).toFixed(2),'cm; target residual',(out.distance*10).toFixed(2),'cm');
  assert(out.distance<.19);
  assert.deepEqual(posedPoints(rig,out.pose)[other],points[other]);
  assert(out.pose.every((v,j)=>v>=rig.params[j].min&&v<=rig.params[j].max));
 }
}
const xyzFree=beginLandmarkPosition(rig,'r-wrist',frame,start);
const xyzLocked=beginLandmarkPosition(rig,'r-wrist',frame,start,{reference:{which:'side',camera:sideCam,frame,keys}});
const target=sidePoints['r-wrist'].slice();target[2]+=.8;
const xyzLoose=moveLandmarkPosition(xyzFree,target),xyzHeld=moveLandmarkPosition(xyzLocked,target);
assert(drift(xyzHeld.pose)<drift(xyzLoose.pose));
assert(xyzHeld.distance>xyzLoose.distance);
console.log('World-space XYZ movement and optional photo lock passed.');

 // Translating a hip must not rotate the figure or change any segment length.
 const hipStart=zeroPose(rig),hipTarget=neutral['r-hip'].map((v,i)=>v+[.8,-.4,.6][i]);
 const hipSession=beginLandmarkPosition(rig,'r-hip',frame,hipStart),hipOut=moveLandmarkPosition(hipSession,hipTarget);
 assert(hipOut.distance<.04);
 assert(hipSession.indices.every(i=>rig.params[i].kind==='translation'));
 const moved=posedPoints(rig,hipOut.pose),shift=moved['r-hip'].map((v,i)=>v-neutral['r-hip'][i]);
 for(const k of Object.keys(neutral))assert(Math.hypot(...moved[k].map((v,i)=>v-neutral[k][i]-shift[i]))<1e-6,k);
 applyPose(rig,hipOut.pose);mesh.updateMatrixWorld(true);
 for(const [key,{bone}] of Object.entries(landmarks)){if(key==='crown'||key==='nose')continue;assert(point(bone).distanceTo(new THREE.Vector3(...moved[key]))<1e-6,key);}
 resetPose(rig);mesh.updateMatrixWorld(true);
 assert.deepEqual(bones.map(b=>b.position.length()),neutralLengths);
 console.log('Pelvis translation preserves orientation and matches rendered skeleton.');

 // Reproduce an oblique, off-center, close perspective with crossed legs.
 const cross=zeroPose(rig);
 for(const [joint,label,value] of [['upperleg01.L','Z',-25],['upperleg01.R','Z',-20],['upperleg01.L','X',18],['lowerleg01.R','Flex',26],['spine04','Z',-12],['spine02','Y',22]]){const i=rig.params.findIndex(p=>p.joint===joint&&p.label.startsWith(label));cross[i]=value;}
 const crossPts=posedPoints(rig,cross),lens={...defaultCamera(),projection:'perspective',physical:true,yaw:24,pitch:28,roll:-9,distance:21,zoom:.91,dx:35,dy:-27,shiftX:3.2,shiftY:-4.1};
 const pairs=Object.entries(crossPts).map(([key,point])=>({key,point,photo:projectPoint(point,'back',lens,frame)}));
 const physical=fitCamera(pairs,'back',frame,{...lens,yaw:20,pitch:20,roll:0,shiftX:0,shiftY:0,distance:25},true);
 console.log('Off-center physical perspective:',physical.rms.toFixed(2),'px');
 assert(physical.rms<1.5);
 const solvedShift=fitCameraOffset(pairs,'back',{...lens,shiftX:0,shiftY:0},frame);
 assert(Math.abs(solvedShift.shiftX-lens.shiftX)<1e-8);assert(Math.abs(solvedShift.shiftY-lens.shiftY)<1e-8);
 const {right,up,direction}=basis('back',lens),aim=new THREE.Vector3().addScaledVector(new THREE.Vector3(...right),-lens.shiftX).addScaledVector(new THREE.Vector3(...up),-lens.shiftY);
 const actual=new THREE.PerspectiveCamera(),W=540,H=680,f=frame.ppm*lens.zoom*lens.distance,px=frame.cx+lens.dx,py=frame.cy+lens.dy,near=.1,far=300;
 actual.projectionMatrix.set(2*f/W,0,(W-2*px)/W,0,0,2*f/H,(2*py-H)/H,0,0,0,-(far+near)/(far-near),-2*far*near/(far-near),0,0,-1,0);
 actual.up.set(...up);actual.position.copy(aim).addScaledVector(new THREE.Vector3(...direction),lens.distance);actual.lookAt(aim);actual.updateMatrixWorld(true);
 for(const p of pairs){const v=new THREE.Vector3(...p.point).project(actual);assert(Math.hypot((v.x+1)*W/2-p.photo.x,(1-v.y)*H/2-p.photo.y)<.001);}
 const lockedFit=fitCameraAndPose(rig,pairs,'back',frame,lens,cross,true,{lockCamera:true});
 assert.deepEqual(lockedFit.state,lens);assert(lockedFit.rms<.1);
 console.log('Physical camera, renderer agreement, and locked pose fit passed.');

 const footLandmarks={...landmarks,'l-toe':{bone:'foot.L',point:point('foot.L').add(new THREE.Vector3(0,-.2,1.1)).toArray()}};
 const footRig=createPoseRig(mesh,0,footLandmarks),footStart=zeroPose(footRig),footGoal=footStart.slice();
 footGoal[footRig.params.findIndex(p=>p.joint==='foot.L')]=20;
 const footTarget=posedPoints(footRig,footGoal)['l-toe'],footSession=beginLandmarkPosition(footRig,'l-toe',frame,footStart);
 const footResult=moveLandmarkPosition(footSession,footTarget);
 assert(footResult.distance<.04);
 assert.deepEqual(posedPoints(footRig,footResult.pose)['r-ankle'],posedPoints(footRig,footStart)['r-ankle']);
 console.log('Independent forefoot articulation passed.');


// Whole-character placement is rigid, separate from local pose and cameras.
const {defaultPlacement,normalizePlacement,objectPlacement,placePoints}=await import('./character-placement.mjs');
const {landmarkAxes}=await import('./pose-fit.js');
const placement={yaw:52,pitch:13,roll:-9,x:22,y:11,z:-18},floor=-8;
const posedWorld=posedPoints(rig,pose,placement,floor);
const worldNeutral=posedPoints(rig,zeroPose(rig),placement,floor);
const local=posedPoints(rig,pose);
assert.deepEqual(posedPoints(rig,pose,defaultPlacement(),floor),local);
assert.deepEqual(normalizePlacement(undefined),defaultPlacement());
assert.equal(normalizePlacement({yaw:999,y:NaN}).yaw,180);
assert.equal(normalizePlacement({yaw:999,y:NaN}).y,0);
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
assert(Math.abs(distance(local['l-elbow'],local['l-wrist'])-distance(posedWorld['l-elbow'],posedWorld['l-wrist']))<1e-9);
const parent=new THREE.Object3D(),mid=3,basePos=new THREE.Vector3(2,9,-4);
const object=objectPlacement(placement,floor,mid,basePos);
parent.position.copy(object.position);parent.quaternion.copy(object.q);parent.updateMatrixWorld(true);
for(const [k,p] of Object.entries(local)){
 const rendered=new THREE.Vector3(p[0],p[1]+mid,p[2]).applyMatrix4(parent.matrixWorld).sub(basePos).sub(new THREE.Vector3(0,mid,0));
 assert(distance(rendered.toArray(),posedWorld[k])<1e-5,k);
}
// Move a joint after rotating/tilting/translating the entire character.
const indexPlaced=rig.params.findIndex(p=>p.joint==='lowerarm01.L'&&p.label==='Flex'),placedTargetPose=zeroPose(rig);placedTargetPose[indexPlaced]=40;
const goalPlaced=posedPoints(rig,placedTargetPose,placement,floor)['l-wrist'];
const placedSession=beginLandmarkPosition(rig,'l-wrist',frame,zeroPose(rig),{placement,neutralFloor:floor});
const placedResult=moveLandmarkPosition(placedSession,goalPlaced);
assert(placedResult.distance<.12);assert.deepEqual(placedSession.placement,placement);
assert.deepEqual(posedPoints(rig,placedResult.pose,placement,floor)['r-shoulder'],worldNeutral['r-shoulder']);
const axesPlaced=landmarkAxes(rig,placedResult.pose,'l-wrist',placement);
for(const a of axesPlaced)assert(Math.abs(Math.hypot(...a)-1)<1e-8);
assert(Math.abs(axesPlaced[0].reduce((sum,a,i)=>sum+a*axesPlaced[1][i],0))<1e-8);
console.log('Rigid scene placement, renderer coordinate equivalence, rotated-world IK and local basis passed.');

// Both hinges must reach straight from the real, already bent rest mesh.
for(const side of ['L','R']){
 const key=side.toLowerCase()+'-';
 for(const [j,a,b,c] of [['lowerarm01','shoulder','elbow','wrist'],['lowerleg01','hip','knee','ankle']]){
  const start=zeroPose(rig),idx=rig.params.findIndex(p=>p.joint===j+'.'+side);
  const angle=pts=>new THREE.Vector3(...pts[key+b]).sub(new THREE.Vector3(...pts[key+a])).angleTo(new THREE.Vector3(...pts[key+c]).sub(new THREE.Vector3(...pts[key+b])))*180/Math.PI;
  const bend=angle(posedPoints(rig,start));start[idx]=-bend;
  assert(start[idx]>=rig.params[idx].min && start[idx]<=rig.params[idx].max);
  assert(angle(posedPoints(rig,start))<.001,j+' full extension');
 }
}
const relaxed=relaxedStandingPose(rig),standing=posedPoints(rig,relaxed);
assert(relaxed.every((v,i)=>v>=rig.params[i].min&&v<=rig.params[i].max));
for(const s of ['l','r']){
 const arm=new THREE.Vector3(...standing[s+'-elbow']).sub(new THREE.Vector3(...standing[s+'-shoulder'])).normalize();
 const fore=new THREE.Vector3(...standing[s+'-wrist']).sub(new THREE.Vector3(...standing[s+'-elbow'])).normalize();
 const thigh=new THREE.Vector3(...standing[s+'-knee']).sub(new THREE.Vector3(...standing[s+'-hip'])).normalize();
 const shin=new THREE.Vector3(...standing[s+'-ankle']).sub(new THREE.Vector3(...standing[s+'-knee'])).normalize();
 console.log('Relaxed '+s,arm.toArray(),fore.toArray(),thigh.toArray(),shin.toArray());
 assert(arm.y<-.98&&fore.y<-.96&&thigh.y<-.98&&shin.y<-.98);
 assert(arm.angleTo(fore)*180/Math.PI<20);
 assert(thigh.angleTo(shin)*180/Math.PI<15);
}
assert(Math.abs(Math.min(standing['l-ankle'][1],standing['r-ankle'][1])-Math.min(neutral['l-ankle'][1],neutral['r-ankle'][1]))<1e-8);
console.log('Standing preset and straight elbow/knee range passed.');

// Guarded pose controls are consistent in angle editing, mirrored IK and fit.
{
const {editPoseAngle,poseAnatomy,symmetricPose,constrainPoseChange}=await import('./pose-fit.js');
const standingPose=relaxedStandingPose(rig),leftArm=rig.params.findIndex(p=>p.joint==='upperarm01.L'&&p.label.startsWith('Z')),m=rig.mirrors[leftArm];
const mirrored=editPoseAngle(rig,standingPose,leftArm,standingPose[leftArm]+20,{symmetry:true,anatomical:true});
assert(Math.abs((mirrored[leftArm]-standingPose[leftArm])*m.sign-(mirrored[m.i]-standingPose[m.i]))<1e-9);
assert(Math.abs(mirrored[leftArm]-standingPose[leftArm])>5);
const exact=symmetricPose(rig,mirrored,'L');
for(const [i,p] of rig.params.entries())if(p.joint.endsWith('.L'))assert(Math.abs(exact[rig.mirrors[i].i]-exact[i]*rig.mirrors[i].sign)<1e-8);
const mirrorDrag=beginLandmarkDrag(rig,'l-wrist','front',frame,defaultCamera(),standingPose,[],{symmetry:true,anatomical:true});
const moved=dragLandmark(mirrorDrag,{x:mirrorDrag.origin.x+22,y:mirrorDrag.origin.y-12});
for(const [i,p] of rig.params.entries())if(p.joint.endsWith('.L'))assert(Math.abs((moved.pose[rig.mirrors[i].i]-standingPose[rig.mirrors[i].i])-(moved.pose[i]-standingPose[i])*rig.mirrors[i].sign)<1e-7);
assert(moved.error<15);
const neck=rig.params.findIndex(p=>p.joint==='neck01'&&p.label.startsWith('Y')),head=rig.params.findIndex(p=>p.joint==='head'&&p.label.startsWith('Y'));
const neckTurn=editPoseAngle(rig,zeroPose(rig),neck,40,{anatomical:true}),headTurn=editPoseAngle(rig,neckTurn,head,65,{anatomical:true});
assert(headTurn[head]<60,'combined neck rotation must cap head turn');
assert(editPoseAngle(rig,neckTurn,head,65,{anatomical:false})[head]===65);
// Find an unrestricted wrist-to-torso collision in the actual rig; guarded
// motion must prevent deep penetration and still permit leaving the pose.
const torso=rig.anatomy.torso[2].center,goal={x:torso.x,y:torso.y,z:torso.z};
const target=[goal.x,goal.y,goal.z];
const freeSession=beginLandmarkPosition(rig,'l-wrist',frame,standingPose);
const freePose=moveLandmarkPosition(freeSession,target).pose;
const maxCollision=p=>Math.max(...poseAnatomy(rig,p).collision);
const blockedPose=constrainPoseChange(rig,standingPose,freePose,true);
console.log('Collision penalty free / guarded:',maxCollision(freePose),maxCollision(blockedPose));
assert(maxCollision(freePose)>.2);
assert(maxCollision(blockedPose)<maxCollision(freePose)*.6);
assert(maxCollision(blockedPose)<=Math.max(.14*rig.anatomy.scale,maxCollision(standingPose))+.001);
const guardedSession=beginLandmarkPosition(rig,'l-wrist',frame,standingPose,{anatomical:true});
const guarded=moveLandmarkPosition(guardedSession,target);
assert(maxCollision(guarded.pose)<maxCollision(freePose)*.6);
// Repeat with actual body-weighted sections, not fallback dimensions.
const {getBodyIndices}=await import('../measurements.js');
const fullRig=createPoseRig(mesh,0,landmarks,getBodyIndices(mesh.geometry)),fullStanding=relaxedStandingPose(fullRig);
const fullTarget=fullRig.anatomy.torso[2].center.toArray();
const fullFree=moveLandmarkPosition(beginLandmarkPosition(fullRig,'l-wrist',frame,fullStanding),fullTarget).pose;
const fullGuard=constrainPoseChange(fullRig,fullStanding,fullFree);
const fullDepth=p=>Math.max(...poseAnatomy(fullRig,p).collision);
console.log('Body-fitted collision free / guarded:',fullDepth(fullFree),fullDepth(fullGuard));
assert(fullDepth(fullFree)>.2);assert(fullDepth(fullGuard)<fullDepth(fullFree)*.7);
console.log('Mirrored angles, IK, combined neck limits, and torso collision guard passed.');
}

{
 const {supportEstimate}=await import('./scene-fit.js');
 const points={...standing,'l-heel':[-1,0,-.4],'l-toe':[-1,0,1.4],'r-heel':[1,0,-.4],'r-toe':[1,0,1.4]};
 assert.equal(supportEstimate(points,{}),null);
 const okay=supportEstimate(points,{left:true,right:true});assert.ok(okay&&!okay.outside);
 const shifted=Object.fromEntries(Object.entries(points).map(([k,p])=>[k,/heel|toe/.test(k)?p:[p[0]+4,p[1],p[2]]]));
 assert.ok(supportEstimate(shifted,{left:true,right:true}).outside);
 console.log('Static support diagnostic passed.');
}
