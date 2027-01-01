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

import * as THREE from 'three';
import {materialRole,createMaterialOverrides} from './materials.js';
assert.equal(materialRole('sf-girl',['sf_girl_1_body']),'skin');
assert.equal(materialRole('Hair strands',['sf_Ponytail_2']),'hair');
assert.equal(materialRole('Scalp underlayer',['sf_Ponytail_1']),'hair');
assert.equal(materialRole('Gathered hair bundles',['sf_Ponytail_3']),'hair');
assert.equal(materialRole('Ponytail elastic',['sf_Ponytail_4']),'keep');
assert.equal(materialRole('brownlight',['High_Poly_Eyes']),'keep');
assert.equal(materialRole('short_tail_camo_tee',['Short_Tail_Camo_Tee']),'keep');
assert.equal(materialRole('unknown',[]),'keep');
for(const materialMode of ['original','corrected','enhanced']){const cfg=settings({materialMode});assert.equal(cfg.materialMode,materialMode);assert.deepEqual(timeline(5,cfg),timeline(5,defaults));}
assert.equal(settings({skinRoughness:5}).skinRoughness,.95);
assert.equal(settings({materialMode:'bad'}).materialMode,'original');
const scene=new THREE.Group(),original=new THREE.MeshStandardMaterial({name:'Skin',roughness:.3}),cloth=new THREE.MeshStandardMaterial({name:'T-shirt',roughness:.96}),body=new THREE.Mesh(new THREE.BoxGeometry(),original),shirt=new THREE.Mesh(new THREE.BoxGeometry(),cloth);
scene.add(body,shirt);const manager=createMaterialOverrides(scene,'fixture');manager.apply('corrected',defaults);assert.notEqual(body.material,original);assert.equal(body.material.roughness,.58);assert.equal(shirt.material,cloth);assert.equal(original.roughness,.3);manager.apply('enhanced',defaults);assert(body.material.normalMap);assert.equal(body.material.roughness,.58);manager.apply('original',defaults);assert.equal(body.material,original);manager.apply('enhanced',defaults);manager.dispose();assert.equal(body.material,original);assert.equal(shirt.material,cloth);
console.log('Material classification, preset validation, untouched source and reversible material assignment passed.');

import {photoCamera,photoPresets} from './benchmark.mjs';
for(const plate of ['beach','dock','custom']){const cfg=settings({...photoPresets[plate],plate});const c=photoCamera(cfg,true);assert.equal(cfg.plate,plate);assert(Math.abs(Math.hypot(c.x-c.targetX,c.z-c.targetZ)-cfg.photoDistance)<1e-9);assert(Math.abs(Math.atan((c.y-c.targetY)/cfg.photoDistance)-Math.atan((1-2*cfg.photoHorizon)*Math.tan(cfg.photoFov*Math.PI/360)))<1e-9);assert.deepEqual(timeline(5,cfg),timeline(5,defaults));}
assert.equal(settings({plate:'bad'}).plate,'none');assert.equal(settings({photoDistance:-1}).photoDistance,3);
console.log('Photo camera calibration and motion invariance passed.');
