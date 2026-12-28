import test from 'node:test';
import assert from 'node:assert/strict';
import {bodyVolumeLiters} from './body-volume.mjs';
import {estimateProfile,profileDisplay} from './character-profile.js';
const points=[[0,0,0],[1,0,0],[1,1,0],[0,1,0],[0,0,1],[1,0,1],[1,1,1],[0,1,1]];
const tris=[[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]];
const verts=(scale=1)=>points.map(([x,y,z])=>({x:x*scale+30,y:y*scale-16,z:z*scale+4}));
const geom=()=>({faces:tris.map(([a,b,c])=>({a,b,c,materialIndex:0}))});
test('closed cube volume in liters; translation and cubic scale',()=>{
 assert.equal(bodyVolumeLiters(verts(),geom()),1);
 assert.equal(bodyVolumeLiters(verts(3),geom()),27);
});
test('masked faces included, helpers excluded',()=>{
 const g=geom();g.faces[0].oldMaterialIndex=0;g.faces[0].materialIndex=4;g.faces.push({a:0,b:2,c:4,materialIndex:5});
 assert.equal(bodyVolumeLiters(verts(),g),1);
});
test('open or inconsistently wound body fails safely',()=>{
 const g=geom();g.faces.pop();assert.ok(Number.isNaN(bodyVolumeLiters(verts(),g)));
 const h=geom();[h.faces[0].b,h.faces[0].c]=[h.faces[0].c,h.faces[0].b];assert.ok(Number.isNaN(bodyVolumeLiters(verts(),h)));
});
test('mass is available across ages, fat remains adult-only',()=>{
 for(const age of [1,5,12,19,20,45,90]){
  const p=estimateProfile({getGender:()=>0,getAgeYears:()=>age},{height:150,'waist-circ':70,volumeLiters:age===1?9:45});
  assert.ok(Number.isFinite(p.weight)&&p.weight>0);assert.equal(p.weight,p.volume*p.density);assert.equal(Number.isFinite(p.bodyFat),age>=20);assert.ok(profileDisplay('weight',p,true).endsWith(' lb'));
 }
});
