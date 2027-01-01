import assert from 'node:assert/strict';
import fs from 'node:fs';
import THREE from 'three';
import {createPoseRig,zeroPose,relaxedStandingPose,posedPoints,applyPose,resetPose,fitCameraAndPose,beginLandmarkDrag,dragLandmark,beginLandmarkPosition,moveLandmarkPosition} from './pose-fit.js';
import {encodePose,decodePose,viewKeys} from './workspace-storage.js';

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

for(const [preset,down] of [['t-pose',0],['a-pose',Math.PI/4]]){
 const p=relaxedStandingPose(rig,preset),saved=encodePose(rig,p);
 for(const view of viewKeys){
  const decoded=decodePose(rig,saved);
  assert.deepEqual(decoded,p,view+' preserved pose angles');
  const points=posedPoints(rig,decoded);
  for(const s of ['l','r']){
   const expected=new THREE.Vector3(Math.sign(landmarks[s+'-shoulder'].point[0])*Math.cos(down),-Math.sin(down),0);
   const arm=new THREE.Vector3(...points[s+'-elbow']).sub(new THREE.Vector3(...points[s+'-shoulder'])).normalize();
   const fore=new THREE.Vector3(...points[s+'-wrist']).sub(new THREE.Vector3(...points[s+'-elbow'])).normalize();
   console.log(preset,view,s,arm.toArray(),fore.toArray());
   assert(arm.dot(expected)>.97,preset+' '+s+' upper arm direction');
   assert(fore.dot(expected)>.97,preset+' '+s+' forearm direction');
  }
  applyPose(rig,decoded);mesh.updateMatrixWorld(true);
  for(const [key,{bone}] of Object.entries(landmarks))if(key!=='crown'&&key!=='nose')assert(point(bone).distanceTo(new THREE.Vector3(...points[key]))<1e-6,view+' '+key+' rendered pose');
  resetPose(rig);mesh.updateMatrixWorld(true);
 }
}
console.log('Reference preset: T/A angles correctly applied to all four real-rig views.');
