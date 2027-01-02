import assert from 'node:assert/strict';
import {createBake,addView,finishBake} from './texture-bake.mjs';
import {estimateSkinPalette,classifyColor,initMaterialBake,materialSample,repairMaterials} from './material-projection.mjs';
const skin=[190,141,111,255],shirt=[29,31,33,255],hair=[91,60,40,255],palette=estimateSkinPalette(Array.from({length:20},()=>skin));
assert(palette);assert.equal(classifyColor(...skin.slice(0,3),'arm',palette),1);assert.equal(classifyColor(...shirt.slice(0,3),'torso',palette),2);assert.equal(classifyColor(...hair.slice(0,3),'torso',palette),3);
const f={ids:[0,1,2],uv:[[0,0],[1,0],[0,1]],region:'torso'},p=[{x:0,y:16,z:3},{x:16,y:16,z:3},{x:0,y:0,z:3}];
const solid=rgb=>({width:16,height:16,data:new Uint8ClampedArray(Array.from({length:256},()=>rgb).flat())});
const view=(rgb,n)=>({photo:solid(rgb),points:p,facing:[n]});
let b=initMaterialBake(createBake(16,[f]),palette);
addView(b,[f],view(shirt,.85),{viewKey:'front'});addView(b,[f],view(skin,1),{viewKey:'top'});addView(b,[f],view(hair,1),{viewKey:'side'});
let out=finishBake(b,0),i=12*16+2;assert.deepEqual([...out.rgba.slice(i*4,i*4+4)],shirt);assert(out.materialConflicts>0);assert(out.materialReview);
b=initMaterialBake(createBake(16,[{...f,region:'hand'}]),palette);addView(b,[{...f,region:'hand'}],view(skin,1),{viewKey:'top'});assert(finishBake(b,0).covered>0);
// Tiny disputed spot: another photographic sample with the surrounding
// class corrects it without touching the rest of the texture.
b=initMaterialBake({size:16,domain:new Uint8Array(256).fill(1),rgba:new Uint8ClampedArray(1024),weights:new Uint16Array(256)},palette);
for(let j=0;j<256;j++)materialSample(b,j,shirt,2500,1,'torso','front');
i=8*16+8;materialSample(b,i,skin,4500,1,'torso','front');assert.equal(b.material.label[i],1);assert.equal(repairMaterials(b),1);assert.equal(b.material.label[i],2);assert.deepEqual([...b.rgba.slice(i*4,i*4+3)],shirt.slice(0,3));assert.equal(b.material.review[i],2);
// A real multi-pixel boundary must survive.
b=initMaterialBake({size:16,domain:new Uint8Array(256).fill(1),rgba:new Uint8ClampedArray(1024),weights:new Uint16Array(256)},palette);
for(let j=0;j<256;j++){const skinSide=j%16<8;materialSample(b,j,skinSide?skin:shirt,3500,1,'torso','front');materialSample(b,j,skinSide?shirt:skin,2000,1,'torso','front');}
assert.equal(repairMaterials(b),0);
// New view cannot overwrite confident direct observation via a mirror.
b.mirrored=new Uint8Array(256);i=8*16+2;materialSample(b,i,shirt,10000,1,'torso','side',true);assert.equal(b.material.label[i],1);
console.log('Material-aware source priority, no mixed-material blending, photographic repair, boundary preservation and mirror safety passed');
