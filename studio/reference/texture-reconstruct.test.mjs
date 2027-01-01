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

// Front and back shirt evidence spans an arm-occluded side. Even a spuriously
// projected low-confidence skin strip should be reconstructed, unless painted.
const rect=[{ids:[0,1,2],uv:[[0,0],[1,0],[0,1]],part:1},{ids:[1,3,2],uv:[[1,0],[1,1],[0,1]],part:1}];
const testSize=64,testN=testSize**2;const testBase=new Uint8ClampedArray(testN*4),bodyBake=createBake(testSize,rect,true),p3=prepareClassification(testSize,rect,null,null);
for(let i=0;i<testN;i++){
 const x=i%testSize,y=(i/testSize)|0;p3.part[i]=1;p3.height[i]=.45+y/testSize*.2;p3.normalZ[i]=x<20?1:x>44?-1:0;p3.position[i*3]=x/testSize*.2;p3.position[i*3+1]=p3.height[i];testBase.set([185,145,115,255],i*4);
 if(x<20||x>44){bodyBake.weights[i]=3500;bodyBake.classes[i]=MAT.fabric;bodyBake.rgba.set([35,36,40,255],i*4);}
 else {bodyBake.occluded[i]=3;if(x===32){bodyBake.weights[i]=600;bodyBake.classes[i]=MAT.skin;bodyBake.rgba.set([185,145,115,85],i*4);}}
}
const mid=30*testSize+32,manualPoint=31*testSize+32;bodyBake.manual[manualPoint]=1;
const bodyOut=reconstruct(bodyBake,rect,testBase,null,p3);
assert(bodyOut.fabric[mid*4+3]>0,'arm-occluded misleading skin should be completed as fabric');
assert(bodyOut.fabric[manualPoint*4+3]===0,'explicit skin classification preserved');
assert(bodyOut.diagnostics.garmentCompleted>0);assert(bodyOut.diagnostics.armOccludedTexels>0);
// Warm hair should not be accepted as skin on scalp when learned hair colors agree.
const headFaces=rect.map(f=>({...f,part:6,scalp:2})),headBake=createBake(testSize,headFaces,true),headPrep=prepareClassification(testSize,headFaces,testBase,null);
for(let i=0;i<testN;i++){const x=i%testSize;if(x<20){headBake.weights[i]=3200;headBake.classes[i]=MAT.hair;headBake.rgba.set([110,69,44,220],i*4);}else if(x<25){headBake.weights[i]=2800;headBake.classes[i]=MAT.skin;headBake.rgba.set([115,71,46,210],i*4);}}
const headOut=reconstruct(headBake,headFaces,testBase,null,headPrep),hairPoint=20*testSize+22,gap=20*testSize+28;
assert(headOut.hair[hairPoint*4+3]>0);assert(headOut.hair[gap*4+3]>0,'missing scalp filled from hair evidence');assert(headOut.diagnostics.reclassifiedHair>0);
assert.equal(headOut.skin[hairPoint*4],185,'hair does not stain underlying skin');
assert.equal(guessMaterial([116,75,46],[190,150,120],2),MAT.hair);
// Skin tone must stay continuous across photographed and unphotographed
// boundaries while retaining the base texture. A broad light patch is reduced.
const skinBake=createBake(testSize,rect,true),skinPrep=prepareClassification(testSize,rect,testBase,null);
for(let i=0;i<testN;i++){const x=i%testSize;if(x<32){skinBake.weights[i]=3300;skinBake.classes[i]=MAT.skin;skinBake.rgba.set([x<16?220:200,170,140,220],i*4);}}
const toneOut=reconstruct(skinBake,rect,testBase,null,skinPrep,{}, {lighting:.9});
assert(Math.abs(toneOut.skin[(30*testSize+31)*4]-toneOut.skin[(30*testSize+32)*4])<12,'no hard skin paste boundary');
assert(toneOut.skin[(30*testSize+50)*4]>185,'inferred skin inherits observed complexion');
assert(toneOut.skin[(30*testSize+5)*4]<220,'bright photo shading moderated');
console.log('Garment cross-section, occlusion-aware repair, warm scalp hair completion and continuous skin synthesis passed');
// A high-confidence but inconsistent side strip is still faulty evidence
// when both opposing views overwhelmingly indicate a continuous garment.
bodyBake.weights[mid]=3950;bodyBake.rgba[mid*4+3]=250;
const strongOut=reconstruct(bodyBake,rect,testBase,null,p3);
assert(strongOut.fabric[mid*4+3]>0,'strong opposing front/back consensus overrides false side skin');
assert(!strongOut.fabric[manualPoint*4+3],'manual side skin still wins');
// Photographed ponytail color is preserved as a distinct overlay and does
// not become a skin donor; disabling the overlay recovers the shirt beneath.
const longBake=createBake(testSize,rect,true),longPrep=prepareClassification(testSize,rect,testBase,null);
for(let i=0;i<testN;i++){
 const x=i%testSize,y=(i/testSize)|0;longPrep.height[i]=.62+(1-y/testSize)*.37;longPrep.part[i]=y<10?6:1;longPrep.scalp[i]=y<10?2:0;longPrep.normalZ[i]=-1;longPrep.position[i*3]=(x-32)*.006;
 longBake.weights[i]=3500;longBake.rgba[i*4+3]=240;
 if(y<10||(x>=28&&x<=36)){longBake.classes[i]=y<10?MAT.hair:MAT.skin;longBake.rgba.set([114,76,52,240],i*4);}
 else{longBake.classes[i]=MAT.fabric;longBake.rgba.set([34,35,38,240],i*4);}
}
const tail=25*testSize+32,tailOn=reconstruct(longBake,rect,testBase,null,longPrep,{}, {hangingHair:true}),tailOff=reconstruct(longBake,rect,testBase,null,longPrep,{}, {hangingHair:false});
assert.deepEqual([...tailOn.combined.subarray(tail*4,tail*4+3)],[114,76,52]);
assert.equal(tailOn.skin[tail*4],185,'tail excluded from skin evidence');
assert.equal(tailOff.combined[tail*4],34,'tail removed for hair geometry');
assert(tailOn.hair[tail*4+3]);assert(tailOn.diagnostics.hangingHairTexels>0);
console.log('High-confidence side contamination repaired and hanging hair overlay preserved separately');
