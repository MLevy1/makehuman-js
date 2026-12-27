import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readReferenceProfiles,normalizeReference,transferReferencePixels,irisMask} from './reference-material.mjs';
import {normalizeMaterial} from './material-core.mjs';
const raw={region:'Scalp',family:'Hair',baseHex:'#65432e',fitted:[
 {role:'Deeper strands',hex:'#2c2420',fraction:.2},{role:'Base',hex:'#65432e',fraction:.5},{role:'Warm strands',hex:'#c38b60',fraction:.3}]};
function gradient(w,h){const d=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const j=(y*w+x)*4,l=20+x/w*200;d.set([l,l,l,y===0?0:200],j);}return d;}
test('import and normalized project round trip',()=>{
 const profiles=readReferenceProfiles({format:'reference-material-profiles',version:2,profiles:[raw]});
 assert.equal(profiles.length,1);assert.equal(profiles[0].family,'Hair');
 assert.equal(normalizeReference({family:'Hair',baseHex:'#123456',fitted:[{hex:'red',fraction:1}]}),null);
 assert.throws(()=>readReferenceProfiles({format:'character-studio-1'}));
 const m=normalizeMaterial({reference:profiles[0]});assert.deepEqual(normalizeMaterial(JSON.parse(JSON.stringify(m))),m);
 assert.equal(normalizeMaterial({}).reference,null);
});
test('source alpha, strands and UV pixels preserved; color ranges change and zero strength is identity',()=>{
 const w=128,h=32,d=gradient(w,h),src=d.slice();transferReferencePixels(d,w,h,raw);
 const at=(x,y)=>Array.from(d.slice((y*w+x)*4,(y*w+x)*4+4));
 assert.deepEqual(d.slice(0,w*4),src.slice(0,w*4));
 for(let i=3;i<d.length;i+=4)assert.equal(d[i],src[i]);
 assert.ok(at(110,5)[0]>at(15,5)[0]+40);assert.ok(at(60,5)[0]>at(60,5)[2]);
 assert.ok(new Set(Array.from({length:w},(_,x)=>at(x,3).join(','))).size>20);
 const none=src.slice();transferReferencePixels(none,w,h,{...raw,strength:0});assert.deepEqual(none,src);
 const copy=src.slice();transferReferencePixels(copy,w,h,raw);assert.deepEqual(copy,d);
});
test('iris changes only pigment annulus, not pupil or sclera',()=>{
 const w=512,h=512,d=gradient(w,h),orig=d.slice(),mask=(x,y)=>irisMask(x,y,w,h);
 transferReferencePixels(d,w,h,{...raw,family:'Eyes'},{sampleMask:mask,applyMask:mask});
 const at=(p,x,y)=>Array.from(p.slice((y*w+x)*4,(y*w+x)*4+4));
 assert.deepEqual(at(d,361,152),at(orig,361,152));assert.deepEqual(at(d,20,20),at(orig,20,20));
 assert.notDeepEqual(at(d,390,152),at(orig,390,152));assert.equal(at(d,390,152)[3],at(orig,390,152)[3]);
});
test('skin mask protects selected pigment and alpha',()=>{
 const w=64,h=16,d=gradient(w,h),orig=d.slice();
 transferReferencePixels(d,w,h,{...raw,family:'Skin'},{sampleMask:(x,y)=>x>10?1:0,applyMask:(x,y)=>x>10?1:0});
 for(let y=0;y<h;y++)for(let x=0;x<=10;x++){const i=(y*w+x)*4;assert.deepEqual(d.slice(i,i+4),orig.slice(i,i+4));}
 assert.notDeepEqual(d,orig);
});
