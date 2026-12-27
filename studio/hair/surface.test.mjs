import {test} from 'node:test';
import assert from 'node:assert/strict';
import {decal,normalizeSurface,projectedPixels,anchorFrame,pigment} from './surface.mjs';
// Synthetic atlas: neighboring UV islands map to one planar surface, plus
// an opposite-facing patch and an offset patch. All lengths are decimeters.
const size=16,ids=new Int32Array(size*size).fill(-1),xyz=new Float32Array(size*size*3),valid=[],faces=[{n:[0,0,1]},{n:[0,0,-1]}];
function pixel(x,y,p,face=0){const i=y*size+x;ids[i]=face;xyz.set(p,i*3);valid.push(i);return i;}
const center=pixel(3,3,[0,0,0]),east=pixel(13,13,[.2,0,0]),north=pixel(3,4,[0,.2,0]),back=pixel(12,0,[.05,.05,0],1),deep=pixel(0,14,[0,0,.5]),outside=pixel(1,15,[.8,0,0]);
const atlas={size,ids,xyz,valid,faces};
const makeLayer=()=>({...decal(),width:80,aspect:1,anchor:[3.5/size,3.5/size]});
function collect(layer){const m=new Map();projectedPixels(atlas,layer,(i,u,v)=>m.set(i,[u,v]));return m;}
test('width and orientation follow physical coordinates across UV islands',()=>{const l=makeLayer(),m=collect(l);assert.deepEqual(m.get(center),[.5,.5]);assert(Math.abs(m.get(east)[0]-.75)<1e-6);assert(Math.abs(m.get(north)[1]-.25)<1e-6);assert(!m.has(outside));});
test('projection excludes opposite-facing and deep surfaces',()=>{const m=collect(makeLayer());assert(!m.has(back));assert(!m.has(deep));});
test('rotation and aspect are independent; missing anchors draw nothing',()=>{const l=makeLayer();l.rotation=90;const m=collect(l);assert(Math.abs(m.get(east)[0]-.5)<1e-6);assert(Math.abs(m.get(east)[1]-.75)<1e-6);l.aspect=4;assert(!collect(l).has(east));l.anchor=null;assert.equal(collect(l).size,0);});
test('anchor handles invalid texels and project properties are bounded',()=>{assert(anchorFrame(atlas,[3.1/size,2.9/size]));const l=normalizeSurface({...decal(),width:999,opacity:-1,rotation:200,anchor:[2,1],image:'https://example.com/p.png',visible:false});assert.equal(l.width,500);assert.equal(l.opacity,0);assert.equal(l.rotation,180);assert.equal(l.image,'');assert.equal(l.anchor,null);assert.equal(l.visible,false);assert.equal(normalizeSurface({...pigment(),color:'#ff1122',blend:'screen'}).color,'#ff1122');});
