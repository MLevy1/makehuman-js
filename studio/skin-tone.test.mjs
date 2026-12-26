import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import THREE from 'three';
import {defaultSkinTone,normalizeSkinTone,hasSkinTone,skinRegions,pigmentWeights,createSkinMasks,gradePixel,gradeSkinPixels} from './skin-tone.js';
const j=JSON.parse(readFileSync(new URL('./node_modules/makehuman-data/public/data/models/human_full_size.json',import.meta.url),'utf8'));j.materials=[];
const geom=new THREE.JSONLoader().parse(j).geometry;
const atlas=createSkinMasks(geom);
test('default or legacy project has no grading; values are finite and bounded',()=>{
 assert.equal(hasSkinTone(defaultSkinTone()),false);
 assert.deepEqual(normalizeSkinTone(),defaultSkinTone());
 assert.equal(normalizeSkinTone({global:{depth:900,warmth:-150,tint:NaN}}).global.depth,100);
 assert.equal(normalizeSkinTone({global:{depth:900,warmth:-150,tint:NaN}}).global.warmth,-100);
 assert.equal(normalizeSkinTone({global:{depth:900,warmth:-150,tint:NaN}}).global.tint,0);
});
test('all regions contain actual skin texels; lips and areolae are kept local',()=>{
 for(let i=0;i<atlas.masks.length;i++){const count=atlas.masks[i].reduce((s,v)=>s+(v>100),0);assert(count>8,skinRegions[i][0]+' empty');}
 const at=(u,v)=>Math.floor(v*atlas.size)*atlas.size+Math.floor(u*atlas.size);
 assert(atlas.masks[11][at(462/512,264.4/512)]>180);
 assert(atlas.masks[12][at(.3250975,1-.69782)]>180);
 assert.equal(atlas.masks[11][at(.3250975,1-.69782)],0);
 assert.equal(atlas.masks[12][at(462/512,264.4/512)],0);
 assert.deepEqual(pigmentWeights(.1,.1),[0,0]);
});
test('grading is non-destructive and preserves alpha and unaffected regions',()=>{
 const size=atlas.size,n=size*size,src=new Uint8ClampedArray(n*4);for(let i=0;i<n;i++)src.set([194,131,113,222],i*4);
 const dst=new Uint8ClampedArray(src.length),state=defaultSkinTone();
 gradeSkinPixels(src,dst,size,size,state,atlas);assert.deepEqual(dst,src);
 state.regions.lips.depth=65;gradeSkinPixels(src,dst,size,size,state,atlas);
 const at=(u,v)=>4*(Math.floor(v*size)*size+Math.floor(u*size));
 const lip=at(462/512,264.4/512),areola=at(.3250975,1-.69782);
 assert(dst[lip]<src[lip]);assert.deepEqual(dst.slice(areola,areola+4),src.slice(areola,areola+4));assert.equal(dst[lip+3],222);
 const light=gradePixel(194,131,113,.5,0,0,0),dark=gradePixel(194,131,113,2,0,0,0);
 assert(light[0]>194&&dark[0]<194);
});
