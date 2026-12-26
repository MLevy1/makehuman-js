import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import THREE from 'three';
import {backControls,buildBackMorphs,applyBackMorphs,registerBackMorphs} from '../src/js/human/back-anatomy.mjs';
const j=JSON.parse(readFileSync(new URL('./node_modules/makehuman-data/public/data/models/human_full_size.json',import.meta.url),'utf8'));j.materials=[];
const g=new THREE.JSONLoader().parse(j).geometry, maps=buildBackMorphs(g);
const skin=new Set(g.faces.filter(f=>f.materialIndex===0).flatMap(f=>[f.a,f.b,f.c]));
const helpers=new Set(g.faces.filter(f=>f.materialIndex===1||f.materialIndex===2).flatMap(f=>[f.a,f.b,f.c]));
const joints=new Set(g.faces.filter(f=>f.materialIndex>=14).flatMap(f=>[f.a,f.b,f.c]));
const clone=()=>g.vertices.map(v=>v.clone());
const d=(v,i)=>v[i].distanceTo(g.vertices[i]);
test('every slider changes the actual back surface, including garment mapping helpers',()=>{
 for(const [k,m] of maps.entries()){
  const name=backControls[k][0],v=clone(),values=new Float32Array(maps.length);values[k]=1;applyBackMorphs(v,maps,values);
  const changed=[...skin].filter(i=>d(v,i)>.01);
  const max=Math.max(...changed.map(i=>d(v,i)));
  console.log(name,changed.length,'body vertices',max.toFixed(3),'dm');
  assert(changed.length>15,name);assert(max>.045,name);assert([...helpers].some(i=>d(v,i)>.005),name+' helpers');
  assert([...joints].every(i=>d(v,i)===0),name+' joints');
  assert([...skin].filter(i=>g.vertices[i].z>1.18||g.vertices[i].y<.65||g.vertices[i].y>6.6||Math.abs(g.vertices[i].x)>2.15).every(i=>d(v,i)===0),name+' locality');
 }
});
test('all zero is an exact no-op, results reversible and combined changes bounded',()=>{
 const v=clone();applyBackMorphs(v,maps,new Float32Array(maps.length));assert.deepEqual(v,g.vertices);
 const plus=clone(),minus=clone();const values=new Float32Array(maps.length).fill(1);applyBackMorphs(plus,maps,values);applyBackMorphs(minus,maps,values.fill(-1));
 for(let i=0;i<plus.length;i++){
  assert(d(plus,i)<=.450001);assert(Number.isFinite(d(plus,i)));
  assert(plus[i].clone().add(minus[i]).distanceTo(g.vertices[i].clone().multiplyScalar(2))<1e-8);
 }
});
test('controls use distinct masks, bilateral displacement, stable project keys and reset',()=>{
 const samples=maps.map(m=>Array.from(m.indices).map((i,n)=>[i,...m.deltas.slice(n*3,n*3+3)]));
 assert.equal(new Set(samples.map(x=>JSON.stringify(x))).size,backControls.length);
 const human={mesh:{geometry:g},modifiers:{children:{}}},b=registerBackMorphs(human);
 for(const [i,[k]] of backControls.entries()){
  const m=human.modifiers.children['back/'+k];m.setValue(2);assert.equal(m.getValue(),1);assert.equal(b.values[i],1);m.setValue(NaN);assert.equal(m.getValue(),1);m.resetValue();assert.equal(m.getValue(),0);
 }
 for(const [key] of backControls){assert(Object.hasOwn(human.modifiers.children,'back/'+key));}
 const v=clone();applyBackMorphs(v,maps,new Float32Array(maps.length).fill(.75));
 const pos=[...skin].filter(i=>g.vertices[i].x>.1).reduce((s,i)=>s+d(v,i),0),neg=[...skin].filter(i=>g.vertices[i].x<-.1).reduce((s,i)=>s+d(v,i),0);
 assert(Math.abs(pos-neg)/Math.max(pos,neg)<.05);
});
