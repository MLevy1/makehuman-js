import assert from 'node:assert/strict';
import {normalizeLocks,viewLockKeys,sharedLockKeys,isLocked,nextUnlocked,canReplacePhoto,undoUnlocked,solveHeightLock} from './workflow-locks.mjs';
const shared=normalizeLocks(null,sharedLockKeys),front=normalizeLocks(null,viewLockKeys),back=normalizeLocks(null,viewLockKeys);
assert.equal(nextUnlocked(shared,front),'photo');
front.photo=true;assert.equal(nextUnlocked(shared,front),'scale');assert(!canReplacePhoto(front));assert(canReplacePhoto(back));
shared.scale=true;assert(isLocked(shared,front,'scale'));assert(isLocked(shared,back,'scale'));assert.equal(nextUnlocked(shared,front),'camera');assert.equal(nextUnlocked(shared,back),'photo');
front.camera=true;assert.equal(nextUnlocked(shared,front),'placement');front.placement=true;assert.equal(nextUnlocked(shared,front),'pose');front.pose=true;assert.equal(nextUnlocked(shared,front),'shape');shared.shape=true;assert.equal(nextUnlocked(shared,front),null);
const camera={x:1},pose=[1],prevCam={x:2},prevPose=[2];
assert.deepEqual(undoUnlocked(camera,pose,prevCam,prevPose,{camera:true}),{camera,pose:prevPose});
assert.deepEqual(undoUnlocked(camera,pose,prevCam,prevPose,{pose:true}),{camera:prevCam,pose});
assert.deepEqual(undoUnlocked(camera,pose,prevCam,prevPose,{camera:true,pose:true}),{camera,pose});
assert.deepEqual(normalizeLocks({photo:1,camera:true},viewLockKeys),{photo:false,camera:true,placement:false,pose:false});
const height=x=>135+55*x+5*x*x;
let last=0.2;let out=solveHeightLock({target:170,min:0,max:1,value:last,height:height(last),apply:x=>(last=x,height(x))});assert(out.ok);assert(Math.abs(height(last)-170)<=.12);
out=solveHeightLock({target:220,min:0,max:1,value:last,height:height(last),apply:x=>(last=x,height(x))});assert(!out.ok);assert.equal(last,1);
console.log('Per-view and shared locks, independent undo, compatibility and bounded height compensation passed.');

