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

// Studio background rejection retains isolated pale foreground pixels.
const {studioBackdrop}=await import('./texture-bake.mjs');
const studio={width:64,height:64,data:new Uint8ClampedArray(64*64*4)};
for(let y=0;y<64;y++)for(let x=0;x<64;x++){const fg=x>=20&&x<44&&y>=8&&y<56,white=fg&&x>=28&&x<36&&y>=25&&y<35;studio.data.set(white?[180,180,180,255]:fg?[120,78,56,255]:[180,180,180,255],(y*64+x)*4);}
const bg=studioBackdrop(studio);assert(bg(2,32));assert(!bg(32,30));
const full=[{ids:[0,1,2],uv:[[0,0],[1,0],[0,1]]}];
const filtered=createBake(32,full);addView(filtered,full,{photo:studio,points:[{x:0,y:64,z:3},{x:64,y:64,z:3},{x:0,y:0,z:3}],facing:[1]},{rejectBackdrop:true});assert(filtered.backgroundRejected>0);assert(filtered.weights.some(v=>v>0));
// Fill a narrow crack on one island, but do not touch observed color or
// copy into a disconnected, uncovered island.
const g={size:8,domain:new Uint8Array(64),rgba:new Uint8ClampedArray(256),weights:new Uint16Array(64)};
for(let y=1;y<7;y++)for(let x=1;x<=4;x++){const i=y*8+x;g.domain[i]=1;if(x!==3){g.weights[i]=1000;g.rgba.set([38,32,28,200],i*4);}}
for(let y=1;y<7;y++)g.domain[y*8+6]=1;
const repaired=finishBake(g,0,{gapRadius:2});assert.equal(repaired.filled,6);assert.equal(repaired.covered,18);assert.deepEqual([...repaired.rgba.subarray((3*8+3)*4,(3*8+3)*4+4)],[38,32,28,255]);assert.equal(repaired.rgba[(3*8+6)*4+3],0);assert.equal(repaired.rgba[(3*8+5)*4+3],0);assert.deepEqual([...repaired.confidence.subarray((3*8+3)*4,(3*8+3)*4+3)],[70,150,250]);
console.log('Neutral backdrop rejection and bounded, within-island gap fill passed');

// Geometry correspondence, not UV-coordinate reflection: left/right triangles
// occupy unrelated islands, and the direct photo supplies the mirrored side.
const {buildMirrorMap,singleSideReference}=await import('./texture-bake.mjs');
const verts=[{x:1,y:0,z:0},{x:1,y:1,z:0},{x:1,y:0,z:1},{x:-1,y:0,z:0},{x:-1,y:1,z:0},{x:-1,y:0,z:1}];
const pairFaces=[{ids:[0,1,2],uv:[[.02,.02],[.36,.02],[.02,.36]]},{ids:[3,5,4],uv:[[.55,.55],[.98,.55],[.98,.98]]}];
const map=buildMirrorMap(verts,pairFaces);assert.deepEqual([...map],[3,4,5,0,1,2]);
const side={key:'side'},right={key:'right'},f={key:'front'};
assert.equal(singleSideReference([side,f],[side,f]),side);
assert.equal(singleSideReference([right,f],[right]),right);
assert.equal(singleSideReference([side,right,f],[side]),null);
assert.equal(singleSideReference([side,f],[f]),null);
assert.equal(singleSideReference([side],[side],false),null);
const sidePhoto={width:16,height:16,data:new Uint8ClampedArray(16*16*4)};for(let i=0;i<256;i++)sidePhoto.data.set([110,60,35,255],i*4);
const direct=[{x:0,y:16,z:2},{x:16,y:16,z:2},{x:0,y:0,z:2},{x:0,y:16,z:4},{x:16,y:16,z:4},{x:0,y:0,z:4}];
const mirrored=createBake(64,pairFaces,true);
addView(mirrored,pairFaces,{photo:sidePhoto,points:direct,facing:[1,0]});
const target=createBake(64,[pairFaces[1]]);const targets=[...target.domain.keys()].filter(i=>target.domain[i]);const strong=targets[10],weak=targets[20];mirrored.weights[strong]=4000;mirrored.rgba.set([33,34,35,240],strong*4);mirrored.weights[weak]=30;mirrored.rgba.set([190,190,190,25],weak*4);
addView(mirrored,pairFaces,{photo:sidePhoto,points:Array.from(map,i=>direct[i]),depthPoints:direct,facing:[0,1]},{mirrored:true});
const mirrorOut=finishBake(mirrored,0);assert(mirrorOut.mirrored>100);assert.equal(mirrorOut.rgba[strong*4],33);assert.equal(mirrorOut.rgba[weak*4],110);assert.deepEqual([...mirrorOut.confidence.subarray(weak*4,weak*4+3)],[180,100,235]);assert.equal(mirrored.mirrored[strong],0);
console.log('Single-side symmetry, separate left/right override, and real photo priority passed');


// The strongest front-facing head samples survive conflicting side/top colors;
// with no front pixel or on the body the usual weighted blend still applies.
{
 const head={ids:[0,1,2],uv:[[0,0],[1,0],[0,1]],head:true};
 const p=[{x:0,y:16,z:3},{x:16,y:16,z:3},{x:0,y:0,z:3}];
 const solid=(r,g,b)=>({width:16,height:16,data:new Uint8ClampedArray(Array.from({length:256},()=>[r,g,b,255]).flat())});
 const front=solid(180,100,70),side=solid(100,120,180);
 for(const isHead of [true,false]){
  const f={...head,head:isHead},b=createBake(16,[f]);
  addView(b,[f],{photo:front,points:p,facing:[1]},{anchorFace:true});
  addView(b,[f],{photo:side,points:p,facing:[1]});
  const result=finishBake(b,0),i=(12*16+2)*4;
  assert.deepEqual(Array.from(result.rgba.slice(i,i+4)),isHead?[180,100,70,255]:[140,110,125,255]);
 }
 const b=createBake(16,[head]);addView(b,[head],{photo:side,points:p,facing:[1]});
 assert(finishBake(b,0).covered>0);
}
console.log('Frontal face anchoring, fallback to profile, and unchanged body blending passed');
