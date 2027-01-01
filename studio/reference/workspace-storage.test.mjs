import assert from 'node:assert/strict';
import fs from 'node:fs';
import {FORMAT,parseProject,encodePose,decodePose,photoBlob,normalizePoint} from './workspace-storage.js';
import {packTargets,readTargetRuns,accumulateRuns} from '../../src/js/human/target-runs.mjs';
const model=JSON.parse(fs.readFileSync(new URL('../node_modules/makehuman-data/public/data/models/human_full_size.json',import.meta.url)));
const bytes=fs.readFileSync(new URL('../node_modules/makehuman-data/public/data/targets/targets.bin',import.meta.url));
const m=model.vertices.length,dense=new Int16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/2),n=dense.length/m;
const packed=packTargets(dense,m),runs=readTargetRuns(packed,m,n);
assert(packed.byteLength<bytes.byteLength*.3);
// Check every coefficient, including runs at array boundaries and negative values.
for(let t=0;t<n;t++){
 let p=runs.offsets[t],i=0;
 while(p<runs.offsets[t+1]){
  const start=runs.data[p++],length=runs.data[p++];while(i<start)assert.equal(dense[t*m+i++],0);
  for(let j=0;j<length;j++)assert.equal(runs.signed[p++],dense[t*m+i++]);
 }
 while(i<m)assert.equal(dense[t*m+i++],0);
}
for(const active of [1,25,200]){
 const weights=new Float32Array(n);
 for(let i=0;i<active;i++)weights[(i*89+17)%n]=((i*17)%21-10)/10;
 const expected=new Float32Array(m);
 for(let t=0;t<n;t++)if(weights[t])for(let i=0;i<m;i++)if(dense[t*m+i])expected[i]+=dense[t*m+i]*weights[t];
 assert.deepEqual(accumulateRuns(runs,weights,new Float32Array(m)),expected);
}
console.log('Every morph coefficient round-trips exactly; weighted mesh deltas are bit-identical.');
const old={format:'character-studio-1',symmetry:true,skin:'default.json',modifiers:{'macrodetails/Gender':0,'macrodetails-universal/Weight':.7},proxies:[],layers:[]};
const parsed=parseProject(old);assert.equal(parsed.workspace,false);
const rig={params:[{joint:'head',label:'X',min:-40,max:40},{joint:'leg',label:'Flex',min:0,max:140}]};
const pose=encodePose(rig,[21,45]);
const photo=new Blob([new Uint8Array([255,216,255,217])],{type:'image/jpeg'});
const workspace={format:FORMAT,character:old,views:{front:{pose,photo,marks:{nose:{x:44,y:30}},camera:{yaw:60},viewport:{zoom:2}},side:{pose:encodePose(rig,[1,90])}},settings:{targetHeight:177,active:'side'}};
const recovery=structuredClone(workspace);assert.equal(parseProject(recovery).workspace,true);assert.deepEqual(decodePose(rig,recovery.views.front.pose),[21,45]);assert.deepEqual(await recovery.views.front.photo.arrayBuffer(),await photo.arrayBuffer());
const file=JSON.parse(JSON.stringify({...workspace,views:{...workspace.views,front:{...workspace.views.front,photo:'data:image/jpeg;base64,/9j/2Q=='}}}));
assert.equal(parseProject(file).workspace,true);assert.deepEqual(await (await photoBlob(file.views.front.photo)).arrayBuffer(),await photo.arrayBuffer());
assert.deepEqual(decodePose({params:[...rig.params].reverse()},pose),[45,21]);assert.deepEqual(decodePose(rig,{'head|X':999,'leg|Flex':-9}),[40,0]);assert.equal(normalizePoint({x:1,y:NaN}),null);
assert.throws(()=>parseProject({format:'reference-studio-1',character:old}));assert.throws(()=>parseProject({format:'character-studio-1',modifiers:[]}));
await assert.rejects(photoBlob('https://example.com/photo.png'));
console.log('Legacy shape, full workspace, portable embedded photo, recovery clone and named pose restoration passed.');

// Existing 3-view local journals recover without losing their alignment;
// new workspaces retain the independently calibrated second side.
const {readJournal,writeJournal,mergeRecovery,JOURNAL_KEY,viewKeys}=await import('./workspace-storage.js');
const store={data:{},setItem(k,v){this.data[k]=v},getItem(k){return this.data[k]}};
const legacy={format:FORMAT,character:old,recoveryRevision:1,views:{front:{photo:null,photoId:''},side:{photo:null,photoId:''},back:{photo:null,photoId:''}}};
store.setItem(JOURNAL_KEY,JSON.stringify(legacy));assert.equal(readJournal(store).views.right.photo,null);assert(viewKeys.includes('right'));
const newer={...legacy,recoveryRevision:2,views:{...legacy.views,right:{photo,photoId:'right1',camera:{yaw:5}}}};writeJournal(store,newer);const journal=readJournal(store);assert.equal(journal.views.right.photoId,'right1');assert.equal(mergeRecovery(newer,journal).views.right.photo,photo);
console.log('Legacy journal migration and independent second-side recovery passed');
