import assert from 'node:assert/strict';
import {createBake,addView} from './texture-bake.mjs';
import {MAT,EVIDENCE,maskClass,guessMaterial,buildSurfaceGraph,prepareClassification,reconstruct,EVIDENCE_COLORS} from './texture-reconstruct.mjs';
const size=64,n=size*size;
// Two UV-separated triangles share an actual mesh edge. Third island is
// disconnected and must not acquire the first island's fabric.
const faces=[
 {ids:[0,1,2],uv:[[.05,.05],[.4,.05],[.05,.45]]},
 {ids:[1,0,3],uv:[[.65,.05],[.98,.05],[.98,.45]]},
 {ids:[4,5,6],uv:[[.05,.55],[.4,.55],[.05,.95]]}
];
const graph=buildSurfaceGraph(faces,size);assert(graph.seam.size>0,'UV seam linked');
const base=new Uint8ClampedArray(n*4);for(let i=0;i<n;i++)base.set([190,151,120,255],i*4);
const bake=createBake(size,faces,true);
for(let i=0;i<n;i++)if(graph.owner[i]===0){bake.weights[i]=3000;bake.classes[i]=MAT.fabric;bake.rgba.set([34,38,44,255],i*4);}
const prep=prepareClassification(size,faces,base,null),out=reconstruct(bake,faces,base,null,prep);
let bridged=0;
for(let i=0;i<n;i++){if(graph.owner[i]===1&&out.fabric[i*4+3]){bridged++;assert.equal(out.combined[i*4],34);assert.deepEqual([...out.evidence.subarray(i*4,i*4+3)],EVIDENCE_COLORS[EVIDENCE.reconstructed]);}if(graph.owner[i]===2){assert.equal(out.fabric[i*4+3],0);assert.equal(out.combined[i*4],190);}if(graph.owner[i]===0){assert.equal(out.skin[i*4],190);assert.equal(out.combined[i*4],34);}}
assert(bridged>100,'fabric crosses real seam');
assert.equal(out.counts.reduce((a,b)=>a+b),bake.domain.reduce((a,b)=>a+b),'all texels have provenance');
assert.equal(guessMaterial([30,32,35],[190,151,120]),MAT.fabric);
assert.equal(guessMaterial([190,151,120],[190,151,120]),MAT.skin);
assert.equal(maskClass(55,135,255),MAT.fabric);
assert.equal(maskClass(0,0,0),MAT.exclude);
// Hair evidence away from scalp must not paint the body's combined texture.
const hairBake=createBake(size,faces,true),first=graph.owner.findIndex(i=>i===0);
hairBake.weights[first]=4000;hairBake.classes[first]=MAT.hair;hairBake.rgba.set([40,28,15,255],first*4);
const hairOut=reconstruct(hairBake,faces,base,null,prep);assert.equal(hairOut.combined[first*4],190);
assert.equal(hairOut.hair[first*4+3],0);
// Explicit mask wins over a heuristic.
const sheet=[{ids:[0,1,2],uv:[[0,0],[1,0],[0,1]]}];
const painted=createBake(16,sheet,true),photo={width:8,height:8,data:new Uint8ClampedArray(8*8*4)};
for(let i=0;i<64;i++)photo.data.set([190,151,120,255],i*4);
addView(painted,sheet,{photo,points:[{x:0,y:8,z:3},{x:8,y:8,z:3},{x:0,y:0,z:3}],facing:[1],mask:{width:1,height:1,data:new Uint8ClampedArray([55,135,255,255])}},{maskClass,classify:()=>MAT.skin});
assert(painted.classes.some(c=>c===MAT.fabric));assert(!painted.classes.some(c=>c===MAT.skin));
console.log('Surface seam linkage, isolated islands, fabric reconstruction, underlying skin, evidence, hair exclusion and manual classification passed');
// Underlying skin provenance remains inferred under observed clothes, even
// though combined evidence shows photographed fabric.
assert.deepEqual([...out.skinEvidence.subarray(first*4,first*4+3)],EVIDENCE_COLORS[EVIDENCE.inferred]);
const anatomical={size,data:new Uint8Array(n*13)};anatomical.data.fill(255,11*n,12*n);
const p2=prepareClassification(size,faces,base,anatomical);
const manualOut=reconstruct(bake,faces,base,anatomical,p2,{lips:[120,60,70]});
assert.equal(manualOut.skin[first*4],120);
assert.deepEqual([...manualOut.skinEvidence.subarray(first*4,first*4+3)],EVIDENCE_COLORS[EVIDENCE.manual]);
assert.equal(manualOut.combined[first*4],34,'manual skin override does not alter observed clothing');
console.log('Separate skin evidence and fine-feature overrides passed');
