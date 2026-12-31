import assert from 'node:assert/strict';
import {settings,timeline,chooseClips,dimensions,defaults,DURATION,cameraJitter,validateGLB} from './benchmark.mjs';
assert.deepEqual(dimensions('sd'),[640,480]);assert.deepEqual(dimensions('clean'),[1280,960]);
assert.deepEqual(chooseClips(['Attack','walking','Idle 01']),{idle:'Idle 01',walk:'walking'});
assert.equal(timeline(0,defaults).distance,0);assert.equal(timeline(10,defaults).walk,0);assert.equal(timeline(4,defaults).walk,1);
assert.equal(timeline(7,defaults,false).distance,0);assert.equal(timeline(10,defaults).distance,timeline(9,defaults).distance);
for(let i=1;i<=300;i++){const a=timeline((i-1)/30,defaults),b=timeline(i/30,defaults);assert(b.distance>=a.distance);assert(b.distance-a.distance<=defaults.speed/30+.00001);}
assert.equal(settings({height:1000}).height,230);assert.equal(settings({quality:'x'}).quality,'sd');assert.equal(DURATION,10);
for(const light of ['studio','soft','sun']){assert.equal(settings({light}).light,light);assert.deepEqual(timeline(5,settings({light})),timeline(5,defaults));}
assert.equal(settings({light:'bad'}).light,'soft');
assert(Object.values(cameraJitter(2,0)).every(v=>v===0));
console.log('Benchmark duration, motion curve, clip selection, quality and settings passed.');

function glb(json){
 const bytes=new TextEncoder().encode(JSON.stringify(json));const n=Math.ceil(bytes.length/4)*4,b=new ArrayBuffer(20+n),v=new DataView(b);v.setUint32(0,0x46546c67,true);v.setUint32(4,2,true);v.setUint32(8,b.byteLength,true);v.setUint32(12,n,true);v.setUint32(16,0x4e4f534a,true);const data=new Uint8Array(b,20);data.fill(32);data.set(bytes);return b;
}
assert.equal(validateGLB(glb({asset:{version:'2.0'},images:[{uri:'data:image/png;base64,AAAA'}]})).asset.version,'2.0');
assert.throws(()=>validateGLB(glb({images:[{uri:'https://example.com/texture.png'}]})),/external resource/);
assert.throws(()=>validateGLB(new ArrayBuffer(4)),/valid binary/);
console.log('GLB validation and local-only embedded-resource checks passed.');
