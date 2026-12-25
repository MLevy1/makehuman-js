import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PNG} from 'pngjs';
import {LANDMARKS,sourcePoint,resample} from './skin-alignment.mjs';
const source=PNG.sync.read(readFileSync(new URL('./node_modules/makehuman-data/public/data/skins/young_caucasian_female/textures/young_lightskinned_female_diffuse.png',import.meta.url)));
const corrected=resample(source);
assert.equal(corrected.width,2048);
assert.equal(corrected.height,2048);
assert.deepEqual(sourcePoint(100,100,512,512),[100,100]);
// Quantify local pigment position using chroma above surrounding skin.
function offset(image,{u,v}){
 const {width:w,height:h,data}=image,s=w/512,x=u*w-.5,y=(1-v)*h-.5;
 const samples=[],outside=[];
 for(let j=Math.floor(y-8*s);j<=Math.ceil(y+8*s);j++)for(let i=Math.floor(x-8*s);i<=Math.ceil(x+8*s);i++){
  const r=Math.hypot(i-x,j-y)/s,k=(j*w+i)*4,c=data[k]-data[k+1];
  if(r>=6)outside.push(c);
  if(r<=6)samples.push([i,j,c]);
 }
 outside.sort((a,b)=>a-b);
 const bg=outside[Math.floor(outside.length/2)];
 let a=0,b=0,total=0;
 for(const [i,j,c] of samples){const weight=Math.max(0,c-bg-3);total+=weight;a+=i*weight;b+=j*weight;}
 return Math.hypot(a/total-x,b/total-y)/s;
}
for(const mark of LANDMARKS){
 const before=offset(source,mark),after=offset(corrected,mark);
 assert.ok(before>1);
 assert.ok(after<.25);
 console.log('Landmark offset, original pixels:',before.toFixed(2),'→',after.toFixed(2));
}
// Every pixel well outside correction patches is unchanged relative to plain upsampling.
const plain=resample(source,2048,[]);
let changed=0;
for(let y=0;y<2048;y++)for(let x=0;x<2048;x++){
 const k=(y*2048+x)*4;
 if(plain.data[k]===corrected.data[k]&&plain.data[k+1]===corrected.data[k+1]&&plain.data[k+2]===corrected.data[k+2]&&plain.data[k+3]===corrected.data[k+3])continue;
 changed++;
 const px=(x+.5)/4-.5,py=(y+.5)/4-.5;
 assert.ok(LANDMARKS.some(({u,v})=>Math.hypot(px-(u*512-.5),py-((1-v)*512-.5))<8));
}
assert.ok(changed>0);
console.log('Local correction and unchanged UV surroundings passed.');
