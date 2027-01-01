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
// A frontmost arm occludes a torso pixel; the raw torso is not contaminated,
// and reconstruction receives a distinct arm-occlusion flag.
const occlusionFaces=[{ids:[0,1,2],uv:[[.05,.05],[.45,.05],[.05,.45]],part:1},{ids:[3,4,5],uv:[[.55,.05],[.95,.05],[.55,.45]],part:3}];
const ob=createBake(32,occlusionFaces,true);
const op={width:8,height:8,data:new Uint8ClampedArray(8*8*4)};for(let i=0;i<64;i++)op.data.set([120,80,60,255],i*4);
addView(ob,occlusionFaces,{photo:op,points:[{x:0,y:8,z:5},{x:8,y:8,z:5},{x:0,y:0,z:5},{x:0,y:8,z:3},{x:8,y:8,z:3},{x:0,y:0,z:3}],facing:[1,1]},{classify:()=>1});
assert(ob.occluded.some((v,i)=>(v&2)&&!ob.weights[i]),'arm-blocked torso tracked, not painted');
console.log('Arm-occlusion origin tracking passed');
// Neutral backdrop connected to the image border must not appear on a
// slightly misaligned silhouette, but interior light clothing is preserved.
const studioPhoto={width:64,height:64,data:new Uint8ClampedArray(64*64*4)};
for(let y=0;y<64;y++)for(let x=0;x<64;x++){
 const fg=x>=20&&x<44&&y>=8&&y<56,white=fg&&x>=28&&x<36&&y>=25&&y<35;
 studioPhoto.data.set(white?[185,185,185,255]:fg?[120,78,56,255]:[185,185,185,255],(y*64+x)*4);
}
const {studioBackdrop}=await import('./texture-bake.mjs'),bg=studioBackdrop(studioPhoto);
assert(bg(2,32));assert(!bg(32,30),'interior light material is not flood-connected to backdrop');
const reject=createBake(32,[{ids:[0,1,2],uv:[[0,0],[1,0],[0,1]]}],true);
addView(reject,[{ids:[0,1,2],uv:[[0,0],[1,0],[0,1]]}],{photo:studioPhoto,points:[{x:0,y:64,z:3},{x:64,y:64,z:3},{x:0,y:0,z:3}],facing:[1]},{classify:()=>1,rejectBackdrop:true});
assert(reject.occluded.some((v,i)=>(v&4)&&!reject.weights[i]));
assert(reject.weights.some(v=>v>0));
console.log('Border-connected backdrop rejected without deleting interior light material');
