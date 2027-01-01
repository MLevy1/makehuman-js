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
console.log('Reference preset: T/A angles correctly applied to all six real-rig views.');

{
 const {basis,projectPoint,fitOverheadWrists}=await import('./camera-fit.js');
 const b=basis('top');assert(Math.abs(b.direction[1]-1)<1e-9);assert(Math.abs(b.up[2]+1)<1e-9);assert(Math.abs(b.right[0]-1)<1e-9);
 const frame={cx:270,cy:340,ppm:34},points=[[4,5,.1],[-4,4,-.2]],expected={yaw:0,pitch:0,roll:12,zoom:.85,dx:19,dy:-22,projection:'orthographic'};
 const targets=points.map(p=>projectPoint(p,'top',expected,frame));
 const fitted=fitOverheadWrists(points,targets,frame);
 for(let k=0;k<2;k++){const q=projectPoint(points[k],'top',fitted,frame);assert(Math.hypot(q.x-targets[k].x,q.y-targets[k].y)<1e-6);}
 assert(Math.abs(fitted.roll-12)<1e-7);assert(Math.abs(fitted.zoom-.85)<1e-7);
 const front=projectPoint([0,0,1],'top',fitted,frame),back=projectPoint([0,0,-1],'top',fitted,frame);assert(front.y>back.y);
 console.log('Overhead camera direction and two-wrist registration passed.');
 const {readReferenceSet}=await import('./reference-pack.mjs');
 assert.equal(readReferenceSet({'top.png':new Uint8Array([1])}).views.top.file,'top.png');
 const {readJournal,viewKeys}=await import('./workspace-storage.js');
 const legacy={format:'reference-studio-1',recoveryRevision:1,character:{format:'character-studio-1',modifiers:{one:1}},views:Object.fromEntries(viewKeys.filter(k=>k!=='top'&&k!=='bottom').map(k=>[k,{photo:null,photoId:''}]))};
 assert.deepEqual(readJournal({getItem:()=>JSON.stringify(legacy)}).views.top,{photo:null,photoId:''});
}

{
 const {basis,projectPoint,fitOverheadWrists}=await import('./camera-fit.js');
 const b=basis('bottom');assert(Math.abs(b.direction[1]+1)<1e-9);assert(Math.abs(b.up[2]-1)<1e-9);assert(Math.abs(b.right[0]-1)<1e-9);
 const frame={cx:270,cy:340,ppm:34},points=[[4,5,.1],[-4,4,-.2]],expected={yaw:0,pitch:0,roll:-9,zoom:.8,dx:-13,dy:18,projection:'orthographic'};
 const targets=points.map(p=>projectPoint(p,'bottom',expected,frame));
 const fitted=fitOverheadWrists(points,targets,frame,'bottom');
 for(let k=0;k<2;k++){const q=projectPoint(points[k],'bottom',fitted,frame);assert(Math.hypot(q.x-targets[k].x,q.y-targets[k].y)<1e-6);}
 assert(Math.abs(fitted.roll+9)<1e-7);assert(Math.abs(fitted.zoom-.8)<1e-7);
 const front=projectPoint([0,0,1],'bottom',fitted,frame),back=projectPoint([0,0,-1],'bottom',fitted,frame);assert(front.y<back.y);
 const {readReferenceSet}=await import('./reference-pack.mjs');
 assert.equal(readReferenceSet({'bottom.png':new Uint8Array([1])}).views.bottom.file,'bottom.png');
 const {readJournal,viewKeys}=await import('./workspace-storage.js');
 const old={format:'reference-studio-1',recoveryRevision:1,character:{format:'character-studio-1',modifiers:{one:1}},views:Object.fromEntries(viewKeys.filter(k=>k!=='bottom').map(k=>[k,{photo:null,photoId:''}]))};
 assert.deepEqual(readJournal({getItem:()=>JSON.stringify(old)}).views.bottom,{photo:null,photoId:''});
 console.log('Underside camera direction, wrist registration and legacy workspace passed.');
}
