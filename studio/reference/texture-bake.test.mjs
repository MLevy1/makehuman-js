import assert from 'node:assert/strict';
import {createBake,addView,finishBake} from './texture-bake.mjs';
const faces=[{ids:[0,1,2],uv:[[0,0],[.5,0],[0,1]]},{ids:[3,4,5],uv:[[.5,0],[1,0],[1,1]]}];
const photo={width:16,height:16,data:new Uint8ClampedArray(16*16*4)};
for(let y=0;y<16;y++)for(let x=0;x<16;x++)photo.data.set([x*16,y*16,22,255],(y*16+x)*4);
const front=[{x:0,y:16,z:3},{x:16,y:16,z:3},{x:0,y:0,z:3}];
const back=front.map(p=>({...p,z:5}));
let bake=createBake(32,faces);
addView(bake,faces,{photo,points:[...front,...back],facing:[1,1]});
let out=finishBake(bake,0);
assert(out.covered>0);assert(out.covered<out.total);assert.equal(out.rgba[(24*32+24)*4+3],0);
const flipped=front.map(p=>({...p,x:16-p.x}));
bake=createBake(32,faces);addView(bake,faces,{photo,points:[...front,...flipped],facing:[1,0]});out=finishBake(bake,0);
assert.equal(out.rgba[(24*32+2)*4+3],255);
assert(out.rgba[(24*32+2)*4]<100);
const mask={width:1,height:1,data:new Uint8ClampedArray([0,0,0,255])};
bake=createBake(32,faces);addView(bake,faces,{photo,points:[...front,...back],facing:[1,1],mask});assert.equal(finishBake(bake,0).covered,0);
// Perspective projection of a planar triangle: each screen vertex is weighted
// by its camera depth when interpolating in UV space.
bake=createBake(32,[faces[0]]);addView(bake,[faces[0]],{photo,points:[{x:0,y:16,z:3},{x:16,y:16,z:6},{x:0,y:0,z:3}],perspective:true,facing:[1]});out=finishBake(bake,0);assert(out.covered>0);
console.log('UV orientation, visible surface, occlusion, masks and perspective passed');
