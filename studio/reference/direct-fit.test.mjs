import assert from 'node:assert/strict';
import {normalizeDirectFit,applyDirectFit} from '../../src/js/human/direct-fit.mjs';
import {directEvidence,contourMetric,sideRegistration} from './direct-fit-evidence.mjs';
import {readReferenceSet} from './reference-pack.mjs';
const w=180,h=240;
const mask=(width,height=200,top=20)=>{
 const m=new Uint8Array(w*h);
 for(let y=top;y<top+height;y++)for(let x=Math.floor(w/2-width/2);x<Math.floor(w/2+width/2);x++)m[y*w+x]=1;
 return m;
};
const base=mask(40),photo=mask(50);
const ev=directEvidence([{key:'front',photo,model:base},{key:'back',photo,model:base}],w,h);
assert.equal(ev.valid,2);
assert.equal(ev.width.find(r=>r[0]===.365)[1],1.25);
assert.equal(ev.depth.find(r=>r[0]===.365)[1],1);
assert.equal(directEvidence([{key:'front',photo:mask(50,160),model:base}],w,h).valid,0);
const contradictory=directEvidence([{key:'front',photo,model:base},{key:'back',photo:mask(28),model:base}],w,h);
assert.equal(contradictory.width.find(r=>r[0]===.365)[1],1);
assert.ok(contourMetric([{photo,model:base}],w,h)>contourMetric([{photo,model:photo}],w,h));
const fit=normalizeDirectFit({version:1,minY:-8,maxY:8,scale:1.125,width:[[0,1],[.285,1.5],[1,1]],depth:[[0,1],[1,1]]});
const verts=[{x:1,y:8-.285*16,z:.4},{x:4,y:8-.285*16,z:.4},{x:0,y:-8,z:0},{x:0,y:8,z:0}];
const original=structuredClone(verts);
applyDirectFit(verts,fit);
assert.ok(Math.abs(verts[0].x-1.6875)<1e-9);
assert.ok(Math.abs(verts[1].x-4.5)<1e-9); // arm periphery, uniform scaling only
assert.equal(verts[2].y,-8);assert.equal(verts[3].y,10);
assert.equal(verts.length,original.length);
assert.deepEqual(applyDirectFit(structuredClone(original),null),original);
assert.equal(normalizeDirectFit({...fit,width:[[.5,1],[.4,1]]}),null);
const enc=o=>new TextEncoder().encode(JSON.stringify(o));
const files={'reference-set.json':enc({format:'reference-set-1',views:{front:{file:'front.png'}}}),'front.png':new Uint8Array([1]),'calibration.json':enc({orthographic:true,height_cm_crown_to_sole:162})};
assert.equal(readReferenceSet(files).heightCm,162);
assert.equal(readReferenceSet({...files,'reference-set.json':enc({format:'reference-set-1',heightCm:171,views:{front:{file:'front.png'}}})}).heightCm,171);
assert.throws(()=>readReferenceSet({...files,'reference-set.json':enc({format:'reference-set-1',heightCm:500,views:{front:{file:'front.png'}}})}));
// A mirrored pair has one shared physical origin and opposite image offsets.
function shiftMask(m,dx){const out=new Uint8Array(m.length);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const src=x-dx;if(src>=0&&src<w)out[y*w+x]=m[y*w+src];}return out;}
const leftPhoto=shiftMask(base,12),rightPhoto=shiftMask(base,-12);
const pair=[{key:'side',photo:leftPhoto,model:base,dx:0},{key:'right',photo:rightPhoto,model:base,dx:0}];
assert.deepEqual(sideRegistration(pair,w,h).offsets,{side:12,right:-12});
const smallMismatch=[pair[0],{...pair[1],photo:shiftMask(base,-10)}];
const independent=sideRegistration(smallMismatch,w,h);
assert.deepEqual(independent.offsets,{side:12,right:-10});
assert.equal(independent.disagreement,2);
assert.deepEqual(sideRegistration([{...smallMismatch[0],model:leftPhoto,dx:12},{...smallMismatch[1],model:smallMismatch[1].photo,dx:-10}],w,h).offsets,{});
assert.deepEqual(sideRegistration([pair[0],{...pair[1],photo:shiftMask(base,-4)}],w,h).offsets,{});
const aligned=[{...pair[0],model:leftPhoto,dx:12},{...pair[1],model:rightPhoto,dx:-12}];
assert.deepEqual(sideRegistration(aligned,w,h).offsets,{}); // no accumulated drift
assert.deepEqual(sideRegistration([{...pair[0],locked:true},pair[1]],w,h).offsets,{});
assert.deepEqual(sideRegistration([pair[0],{...pair[1],photo:leftPhoto}],w,h).offsets,{});
assert.deepEqual(sideRegistration([{...pair[0],photo:mask(40,140)}],w,h).offsets,{});
const pony=leftPhoto.slice();for(let y=30;y<100;y++)for(let x=130;x<145;x++)pony[y*w+x]=1;
assert.deepEqual(sideRegistration([{...pair[0],photo:pony}],w,h).offsets,{side:12});
console.log('Direct mesh fitting, evidence rejection, topology preservation, calibration and comparison tests passed');
