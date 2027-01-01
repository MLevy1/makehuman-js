import assert from 'node:assert/strict';import {foregroundMask,alphaMask,silhouetteEvidence,silhouetteLoss,conservativeStep} from './shape-fit.mjs';
const w=136,h=170;
function subject(extra=0){const a=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4;let fg=y>=10&&y<159&&(y<31?Math.abs(x-68)<9:y<85?Math.abs(x-68)<15+extra:Math.abs(x-57)<7||Math.abs(x-79)<7);a.set(fg?[65,50,44,255]:[177,177,177,255],i);}return a;}
const p=foregroundMask(subject(2),w,h),m=foregroundMask(subject(),w,h);assert(p&&m);const e=silhouetteEvidence(p,m,w,h,'front');assert(e.some(r=>r.region==='waist'));assert(silhouetteLoss(p,w,e)<silhouetteLoss(m,w,e));assert.equal(silhouetteLoss(p,w,e,'unsupported'),null);assert(!conservativeStep(1,1,0,1));assert(conservativeStep(.5,1,.1,1));assert.equal(foregroundMask(new Uint8ClampedArray(w*h*4),w,h),null);assert.equal(alphaMask(new Uint8ClampedArray([0,0,0,255,0,0,0,0]),2,1)[1],0);console.log('Conservative reference silhouette tests passed');

import {detailEvidence,detailLandmarks,detailLoss,detailCandidates} from './shape-fit.mjs';
const dw=260,dh=300;
function figure(thickness=5,reach=0,noseDepth=0){
 const m=new Uint8Array(dw*dh),rect=(x0,y0,x1,y1)=>{for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)m[y*dw+x]=1;};
 rect(111,20,149,59);rect(118,60,142,77);rect(111,78,149,159);rect(113,160,127,279);rect(133,160,147,279);
 rect(34-reach,84-thickness,110,84+thickness);rect(150,84-thickness,226+reach,84+thickness);
 if(noseDepth)rect(111-noseDepth,41,111,45);
 return m;
}
const pts={'l-shoulder':{x:150,y:84},'l-elbow':{x:185,y:84},'l-wrist':{x:215,y:84},'r-shoulder':{x:110,y:84},'r-elbow':{x:75,y:84},'r-wrist':{x:45,y:84},'l-eye':{x:140,y:32},'r-eye':{x:120,y:32},nose:{x:111,y:43},chin:{x:127,y:59}};
const model=figure(),photo=figure(7,4,4);
const arm=detailEvidence(photo,model,dw,dh,'front',pts,'arms');
assert(arm.some(r=>r.region==='upperarm'));assert(arm.some(r=>r.region==='forearm'));assert(arm.some(r=>r.region==='arm-span'));
assert(detailLoss(photo,dw,dh,arm,pts,'upperarm')<detailLoss(model,dw,dh,arm,pts,'upperarm'));
assert(!detailEvidence(photo,model,dw,dh,'side',pts,'arms').length);
const profile=detailEvidence(photo,model,dw,dh,'side',pts,'face');assert(profile.some(r=>r.region==='nose'));assert(detailLoss(photo,dw,dh,profile,pts,'nose')<detailLoss(model,dw,dh,profile,pts,'nose'));
const marks={'l-shoulder':pts['l-shoulder'],'l-elbow':{x:192,y:84},'l-wrist':{x:225,y:84}};
const measured=detailLandmarks(pts,marks,'front','arms');assert(measured.some(r=>r.region==='upperarm-length'));assert(measured.some(r=>r.region==='forearm-length'));assert(!detailLandmarks(pts,{'l-shoulder':pts['l-shoulder'],'l-elbow':{x:150,y:120}},'front','arms').length);
const keys=['armslegs/r-upperarm-skinny|fat','armslegs/r-lowerarm-scale-vert-decr|incr','nose/nose-scale-depth-decr|incr','macrodetails/Age'];
assert.deepEqual(detailCandidates(keys,new Set(['upperarm','forearm-length','nose']),true).map(x=>x[0]),keys.slice(0,3));assert.equal(detailCandidates(keys,new Set(['upperarm']),false).length,0);
console.log('Anatomy-anchored detail evidence tests passed');

import {shapeDifferences,writeProjectionHandoff,readProjectionHandoff,clearProjectionHandoff,writeCharacterHandoff,readCharacterHandoff} from './workspace-storage.js';
assert.deepEqual(shapeDifferences({nose:.1,arm:.2},{nose:.10000002,arm:.2}),[]);
assert.deepEqual(shapeDifferences({nose:.1,arm:.2},{nose:.3,arm:.2,unknown:.8}).map(x=>x.key),['nose']);
const slots=new Map();
const fakeDB={transaction(){const tx={objectStore(){const req=(op)=>{const r={};queueMicrotask(()=>{r.result=op();r.onsuccess?.();tx.oncomplete?.();});return r;};return {put:(v,k)=>req(()=>slots.set(k,v)),get:k=>req(()=>slots.get(k)),delete:k=>req(()=>slots.delete(k))};}};return tx;}};
const packet={format:'projection-handoff-1',kind:'skin-shape',skin:'imported/abc/abc.json'};
await writeCharacterHandoff(fakeDB,{format:'reference-studio-1'});await writeProjectionHandoff(fakeDB,packet);assert.deepEqual(await readProjectionHandoff(fakeDB),packet);await clearProjectionHandoff(fakeDB);assert.equal(await readProjectionHandoff(fakeDB),undefined);assert.equal((await readCharacterHandoff(fakeDB)).format,'reference-studio-1');
console.log('Exact projection handoff slots and slider-difference tests passed');

import {projectionReplacement,versionedSkinName,restoreProjectionManifest} from '../projection-skin-slot.mjs';
const slotA={id:'111111111111111111111111',kind:'skin',name:'sfgirl-combined',source:'skins/sfgirl-combined.mhmat',hasReferenceShape:true};
const slotB={...slotA,id:'222222222222222222222222',projectionSlot:'sfgirl-combined',updatedAt:2};
const separate={...slotA,id:'333333333333333333333333',name:'Other skin'};
const newBake={...slotA,id:'444444444444444444444444'};
assert.equal(projectionReplacement([slotA,slotB,separate],newBake,slotA.id).id,slotA.id);
assert.equal(projectionReplacement([slotA,slotB,separate],newBake).id,slotB.id);
assert.equal(projectionReplacement([separate],newBake),null);
assert.equal(versionedSkinName('sfgirl-combined',[slotA,{...slotA,name:'sfgirl-combined-v2'}]),'sfgirl-combined-v3');
const manifest={format:'character-studio-projection-1',id:slotA.id,contentId:newBake.id,projectionSlot:'sfgirl-combined',name:slotA.name,referenceShape:{nose:.2,invalid:'x'}};
assert.equal(restoreProjectionManifest(newBake,{...manifest,contentId:'wrong'},slotA.id),false);
assert(restoreProjectionManifest(newBake,manifest,slotA.id));assert.equal(newBake.id,slotA.id);assert.deepEqual(newBake.referenceShape,{nose:.2});
console.log('Stable projection replacement and backup manifest tests passed');
