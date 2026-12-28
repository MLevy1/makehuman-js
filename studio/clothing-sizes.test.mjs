import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateClothing} from './clothing-sizes.mjs';
const m=(chest,waist,hip,height=64)=>({'bust-circ':chest*2.54,'waist-circ':waist*2.54,'hips-circ':hip*2.54,height:height*2.54});
test('women: area differences and largest dress fit',()=>{
 const a=estimateClothing(m(42,28,37),30,0);
 assert.equal(a.shirt,'L');assert.equal(a.pants,'XS');assert.equal(a.dress,'US 16 · L');assert.match(a.dressDetail,/Bust 16 · Waist 4 · Hips 4/);
 assert.equal(estimateClothing(m(46,40,48),40,0).shirt,'XXL');
});
test('men: separately sized top and bottom, no dress',()=>{
 const a=estimateClothing(m(44,34,40,72),30,1);assert.equal(a.shirt,'L');assert.equal(a.pants,'M');assert.equal(a.showDress,false);
});
test('young characters, above-chart measurements and missing data',()=>{
 assert.equal(estimateClothing(m(19,18,19,30),1,0).shirt,'12M');
 assert.match(estimateClothing(m(26,24,27,49),7,1).shirt,/^S/);
 assert.match(estimateClothing(m(37,29,38,72),16,1).family,/adult chart/);
 assert.equal(estimateClothing(m(85,80,90),35,0).dress,'>US 26W');
 assert.equal(estimateClothing({},30,1).shirt,'—');
});
