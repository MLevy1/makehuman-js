import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeMaterial,eyeEdited,editEyePixels,isNativeEye} from './material-core.mjs';
test('old projects and malformed settings default safely',()=>{
 const d=normalizeMaterial();assert.equal(eyeEdited(d),false);assert.equal(d.roughness,null);assert.equal(normalizeMaterial({roughness:2,opacity:-5,variant:-1,tint:'red'}).roughness,1);assert.equal(normalizeMaterial({opacity:-5}).opacity,0);
 assert.equal(normalizeMaterial({irisLeft:'#Ff00Aa'}).irisLeft,'#ff00aa');assert.equal(isNativeEye('eyes/Low-Poly/Low-Poly.json#brown'),true);assert.equal(isNativeEye('hair/Low-Poly/foo.json'),false);
});
test('native atlas edits preserve pupil, alpha, other eye and background',()=>{
 const w=512,h=512,d=new Uint8ClampedArray(w*h*4);for(let i=0;i<d.length;i+=4)d.set([90,110,130,199],i);
 const original=d.slice(),sample=(x,y)=>Array.from(d.slice((y*w+x)*4,(y*w+x)*4+4));
 editEyePixels(d,w,h,{irisLeft:'#a25221'});
 assert.deepEqual(sample(361,152),[90,110,130,199]);assert.deepEqual(sample(150,390),[90,110,130,199]);assert.deepEqual(sample(10,10),[90,110,130,199]);
 assert.notDeepEqual(sample(390,152),[90,110,130,199]);assert.equal(sample(390,152)[3],199);
 assert.ok(d.some((v,i)=>v!==original[i]));
});
test('default edit is identity and color settings round-trip JSON',()=>{
 const d=new Uint8ClampedArray(128*128*4).fill(117),orig=d.slice();editEyePixels(d,128,128,{});assert.deepEqual(d,orig);
 const s=normalizeMaterial({irisLeft:'#123456',irisRight:'#abcdef',variant:2,roughness:.35,metallic:.72,materialId:'0123456789abcdef01234567'});assert.deepEqual(normalizeMaterial(JSON.parse(JSON.stringify(s))),s);
});
