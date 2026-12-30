import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateBraSize,sisterSizes} from './bra-sizing.js';
import {chestGeometry,anteriorAtX,chestStages,chestEntries,sampleSliderRange} from './chest-workspace.mjs';
import {tapeContour,tapeLength,chestSection,contourLength} from './chest-section.js';
test('primary size unchanged; neighboring sizes trade one cup per two inches',()=>{
 assert.equal(estimateBraSize(33*2.54,26*2.54),'26G');
 assert.deepEqual(sisterSizes('26G',4).filter(s=>parseInt(s)>=28),['28DDD','30DD','32D','34C']);
 assert.ok(sisterSizes('30DDD',2).includes('34D'));assert.deepEqual(sisterSizes(null),[]);
 assert.ok(!sisterSizes('28AA',2).some(s=>parseInt(s)>28));
});
function box(){
 const vertices=new Array(10725);
 const v=(x,y,z)=>({x,y,z});
 const coords=[[-1,0,-1],[1,0,-1],[1,0,1],[-1,0,1],[-1,2,-1],[1,2,-1],[1,2,1],[-1,2,1]];
 coords.forEach((p,i)=>vertices[i]=v(...p));
 for(const [i,p] of [[8471,[.5,1.4,1.2]],[1799,[-.5,1.4,1.2]],[10724,[.5,.8,1]],[4072,[-.5,.8,1]],[4088,[0,.8,1]],[8125,[1,1.8,.5]],[1437,[-1,1.8,.5]]])vertices[i]=v(...p);
 const faces=[[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]].map(([a,b,c])=>({a,b,c,materialIndex:0}));
 return {vertices,faces};
}
test('tape contour guides and reported circumference share the exact geometry',()=>{
 const g=box(),coord=(i,a)=>g.vertices[i][['x','y','z'][a]];
 const sec=chestSection(g),c=tapeContour(sec,'bust-circ',coord);
 assert.equal(contourLength(c),8);assert.equal(tapeLength(sec,'bust-circ',coord),8);
 const p=chestGeometry(g.vertices,g);assert.equal(p.values['bust-circ'],80);assert.equal(p.values['underbust-circ'],80);assert.equal(p.values['apex-separation'],10);
 assert.ok(Math.abs(p.values['projection-left']-2)<1e-9);assert.ok(Math.abs(p.values['apex-height-left']-6)<.001);
 assert.equal(p.lines[0].points.length,c.points.length+1);assert.ok(Number.isNaN(anteriorAtX(c,2)));
});
test('range sampling includes current value and restores shape even on failure',()=>{
 let value=.28;let calls=0;
 const args={min:0,max:1,current:value,apply:v=>{value=v;calls++;},read:()=>({x:10+value*5}),restore:()=>{value=.28;},keys:['x']};
 assert.deepEqual(sampleSliderRange(args),{x:[10,15]});assert.equal(calls,6);assert.equal(value,.28);
 assert.throws(()=>sampleSliderRange({...args,read:()=>{throw Error('bad geometry');}}));assert.equal(value,.28);
});
test('workspace references existing modifiers only and keeps registry key',()=>{
 const c=[{mod:'breast/BreastSize',label:'original',group:'Breast'}];
 assert.deepEqual(chestEntries(c,chestStages[2]).map(d=>[d.mod,d.label]),[['breast/BreastSize','Breast size']]);
});
