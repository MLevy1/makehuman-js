import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateProfile,mixtureDensity,leanDensity,regionalComposition,profileNote} from './character-profile.js';
const factors=(age=35,gender=0,weight=.5,muscle=.5)=>({getAgeYears:()=>age,getGender:()=>gender,getWeight:()=>weight,getMuscle:()=>muscle});
const mesh={volumeLiters:80,height:170,'waist-circ':82};
const p=(w=.5,m=.5,mods={},age=35)=>estimateProfile(factors(age,0,w,m),mesh,mods);
const mod=(v,min=-1,max=1,defaultValue=0)=>({getValue:()=>v,min,max,defaultValue});
test('mass fraction density formula, endpoints, same volume consistency',()=>{
 assert.equal(mixtureDensity(0,1.1),1.1);
 assert.ok(Math.abs(mixtureDensity(1,1.1)-.9007)<1e-9);
 const a=p();assert.ok(Math.abs(a.weight/80-mixtureDensity(a.bodyFat/100,leanDensity(35,0)))<1e-10);
});
test('macros respond independently at constant volume',()=>{
 const a=p(),fat=p(.9,.5),muscle=p(.5,.9);
 assert.ok(fat.bodyFat>a.bodyFat&&fat.weight<a.weight);
 assert.ok(muscle.bodyFat<a.bodyFat&&muscle.weight>a.weight);
 const bigger=estimateProfile(factors(),{...mesh,volumeLiters:90});
 assert.ok(Math.abs(bigger.weight/a.weight-90/80)<1e-12);
});
test('regional fat and muscle change density in opposite directions; generic shape excluded',()=>{
 const fat={'armslegs/l-upperleg-skinny|fat':mod(1)},muscle={'armslegs/l-upperleg-muscle-decr|incr':mod(1)};
 assert.ok(p(.5,.5,fat).weight<p().weight);
 assert.ok(p(.5,.5,muscle).weight>p().weight);
 assert.equal(p(.5,.5,{'torso/torso-scale-depth-decr|incr':mod(1)}).density,p().density);
 assert.ok(regionalComposition({'back/lat-volume':mod(1)})<0);
 assert.equal(regionalComposition({'armslegs/l-upperleg-skinny|fat':mod(.5,0,1,.5)}),0);
 assert.ok(regionalComposition({'armslegs/l-upperleg-skinny|fat':mod(-1)})<0);
});
test('waist evidence affects adults; developmental density is continuous',()=>{
 const wide=estimateProfile(factors(),{...mesh,'waist-circ':110});
 assert.ok(wide.bodyFat>p().bodyFat&&wide.density<p().density);
 assert.ok(leanDensity(1,0)<leanDensity(10,0)&&leanDensity(10,0)<leanDensity(20,0));
 for(const age of [1,5,12,19,20,30,90]){
  const a=p(.5,.5,{},age);assert.ok(Number.isFinite(a.weight));assert.equal(Number.isFinite(a.bodyFat),age>=20);
 }
 assert.ok(Math.abs(p(.5,.5,{},19.999).density-p(.5,.5,{},20).density)<.0001);
});
test('invalid volume not reported; readouts explanatory; omitted waist has macro fallback',()=>{
 const a=estimateProfile(factors(),{volumeLiters:NaN});assert.ok(Number.isNaN(a.weight));assert.ok(Number.isNaN(a.bodyFat));
 const b=estimateProfile(factors(),{volumeLiters:80});assert.ok(Number.isFinite(b.weight));assert.match(profileNote(b),/modeled density/);
 assert.ok(Number.isFinite(p(1,0).weight));assert.ok(Number.isFinite(p(0,1).weight));
});
