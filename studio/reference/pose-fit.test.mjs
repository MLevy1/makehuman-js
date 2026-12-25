import assert from 'node:assert/strict';
import fs from 'node:fs';
import THREE from 'three';
import {createPoseRig,zeroPose,posedPoints,applyPose,resetPose,fitCameraAndPose,beginLandmarkDrag,dragLandmark} from './pose-fit.js';
import {projectPoint,fitCamera,defaultCamera} from './camera-fit.js';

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
