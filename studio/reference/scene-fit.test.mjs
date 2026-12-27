import assert from 'node:assert/strict';
import * as THREE from 'three';
import {projectPoint,fitCamera,basis,perspectiveDistance,defaultCamera} from './camera-fit.js';
import {sceneEvidence,sceneResiduals,fitSceneCamera,contactState} from './scene-fit.js';
import {fitGroundPose,posedPoints,fitCameraAndPose,zeroPose,beginLandmarkDrag,dragLandmark} from './pose-fit.js';
const frame={cx:270,cy:340,ppm:34};
const actual={yaw:17,pitch:14,roll:-7,dx:16,dy:12,zoom:1.1,projection:'perspective',distance:28};
const points=[[-1.7,5,.1],[1.7,5,.1],[-1,-.3,0],[1,-.3,0],[-1.6,-3,.25],[1.6,-3,.25],[-2,-7,0],[2,-7,0],[0,7,1.6],[3,2,1.8],[-3,3,-2]];
const pairs=points.map(point=>({point,photo:projectPoint(point,'front',actual,frame)}));
const result=fitCamera(pairs,'front',frame,{...defaultCamera(),projection:'perspective',distance:35},true);
console.log('Perspective recovery',result.rms,result.state);assert(result.rms<2);
const labels={'ground-a1':[-3,-8,1],'ground-a2':[-3,-8,-6],'ground-b1':[3,-8,1],'ground-b2':[3,-8,-6],'vertical-a1':[4,-8,0],'vertical-a2':[4,7,0],'vertical-b1':[-4,-8,-2],'vertical-b2':[-4,7,-2]};
const evidence=sceneEvidence(Object.fromEntries(Object.entries(labels).map(([k,p])=>[k,projectPoint(p,'front',actual,frame)])));
assert(sceneResiduals(evidence,'front',actual,frame).every(x=>Math.abs(x)<1e-8));
const fitted=fitSceneCamera(evidence,'front',{...actual,pitch:0,roll:0},frame);console.log('Scene orientation',fitted.pitch,fitted.roll);assert(Math.abs(fitted.pitch-actual.pitch)<1);assert(Math.abs(fitted.roll-actual.roll)<1);
// Reference projection is exactly the perspective frustum projection used by renderer.
const b=basis('front',actual),cam=new THREE.PerspectiveCamera(),d=perspectiveDistance(actual),f=frame.ppm*actual.zoom*d,n=.1,F=300,px=frame.cx+actual.dx,py=frame.cy+actual.dy;
cam.position.set(...b.direction).multiplyScalar(d);cam.up.set(...b.up);cam.lookAt(0,0,0);cam.updateMatrixWorld(true);cam.projectionMatrix.set(2*f/540,0,(540-2*px)/540,0,0,2*f/680,(2*py-680)/680,0,0,0,-(F+n)/(F-n),-2*F*n/(F-n),0,0,-1,0);
for(const point of points){const v=new THREE.Vector3(...point).project(cam),p=projectPoint(point,'front',actual,frame);assert(Math.hypot((v.x+1)*270-p.x,(1-v.y)*340-p.y)<1e-7);}
const rig={joints:[],params:[],points:{}};
for(const [side,x] of [['L',1],['R',-1]]){
 let parent=-1;
 for(const [joint,y] of [['upperleg01',0],['lowerleg01',-4],['foot',-8]]){
  const name=joint+'.'+side,index=rig.joints.length,params=[rig.params.length,rig.params.length+1];
  rig.joints.push({name,p:new THREE.Vector3(x,y,0),parent,params});
  rig.params.push({joint:name,axis:new THREE.Vector3(0,0,1),min:-70,max:70},{joint:name,axis:new THREE.Vector3(1,0,0),min:-60,max:60});parent=index;
  if(joint==='upperleg01')rig.points[side.toLowerCase()+'-hip']={point:new THREE.Vector3(x,y,0),joint:index,samples:[]};
  if(joint==='lowerleg01')rig.points[side.toLowerCase()+'-knee']={point:new THREE.Vector3(x,y,0),joint:index,samples:[]};
  if(joint==='foot')for(const [part,z] of [['ankle',0],['heel',-.4],['toe',1.3]])rig.points[side.toLowerCase()+'-'+part]={point:new THREE.Vector3(x,y-(part==='ankle'?0:.5),z),joint:index,samples:[]};
 }
}
const start=zeroPose(rig);start[6]=-42;const ground={left:true,right:true,auto:true,offset:0};
const before=contactState(posedPoints(rig,start),ground,-8.5);
const out=fitGroundPose(rig,start,ground,-8.5);
console.log('Ground mismatch cm',before.max*10,'→',out.contact.max*10);assert(out.contact.max<.15);assert(out.contact.max<before.max*.1);
const fixed=fitGroundPose(rig,start,{...ground,auto:false},-8.5);assert(fixed.contact.max<.2);
const obs=['l-hip','r-hip','l-knee','r-knee','l-ankle','r-ankle'].map(key=>({key,photo:projectPoint(posedPoints(rig,zeroPose(rig))[key],'front',actual,frame)}));
const fit=fitCameraAndPose(rig,obs,'front',frame,actual,start,true,{ground,neutralFloor:-8.5});console.log('Joint fit',fit.rms,fit.contact.max);assert(fit.contact.max<.15);
console.log('Perspective, frustum, scene orientation and ground-contact tests passed.');
