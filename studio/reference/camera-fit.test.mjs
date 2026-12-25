import assert from 'node:assert/strict';
import {fitCamera,projectPoint,defaultCamera,rmsError,basis} from './camera-fit.js';
const frame={cx:270,cy:340,ppm:34},joints=[[-1.7,5,.1],[1.7,5,.1],[-1,-.3,0],[1,-.3,0],[-1.6,-3,.25],[1.6,-3,.25],[-2,-7,0],[2,-7,0],[0,7,1.6],[3,2,1.8]];
for(const [which,actual] of [['front',{yaw:23,pitch:-12,roll:7,dx:18,dy:-23,zoom:1}],['side',{yaw:-28,pitch:18,roll:-8,dx:-30,dy:17,zoom:1.13}],['back',{yaw:15,pitch:9,roll:4,dx:11,dy:-9,zoom:1}]]){
 const pairs=joints.map(point=>({point,photo:projectPoint(point,which,actual,frame)}));
 const out=fitCamera(pairs,which,frame,defaultCamera(),actual.zoom!==1);
 console.log(which,out.state,out.rms);
 for(const k of ['yaw','pitch','roll'])assert.ok(Math.abs(out.state[k]-actual[k])<.4,k);
 assert.ok(Math.abs(out.state.zoom-actual.zoom)<.01);
 assert.ok(out.rms<.5);
 assert.ok(out.before>out.rms);
}
const known={yaw:20,pitch:-13,roll:5,dx:9,dy:-14,zoom:1},pairs=joints.map(point=>({point,photo:projectPoint(point,'front',known,frame)}));pairs[9].photo.x+=95;const out=fitCamera(pairs,'front',frame);
assert.ok(out.rms<rmsError(pairs,'front',defaultCamera(),frame));
assert.throws(()=>fitCamera(pairs.slice(0,3),'front',frame),/four/);
const b=basis('side',{yaw:22,pitch:10,roll:-8});assert.ok(Math.abs(b.right.reduce((s,v,i)=>s+v*b.up[i],0))<1e-8);
console.log('Synthetic orthographic camera fits passed.');
// A cropped torso uses only visible landmarks, with no crown or floor.
const cropped=[[-1.7,5,.1],[1.7,5,.1],[-1,-.3,0],[1,-.3,0],[-3,3,1.5],[3,3,1.5]];
const cropState={yaw:18,pitch:-9,roll:4,dx:12,dy:190,zoom:2.65};
const croppedPairs=cropped.map(point=>({point,photo:projectPoint(point,'front',cropState,frame)}));
const cropResult=fitCamera(croppedPairs,'front',frame,defaultCamera(),true);
assert.ok(Math.abs(cropResult.state.zoom-cropState.zoom)<.02);
assert.ok(cropResult.rms<.8);
console.log('Cropped, uncalibrated landmark-only fit passed',cropResult.state.zoom.toFixed(2));
