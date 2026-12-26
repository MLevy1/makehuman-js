import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('./project-recovery.js',import.meta.url),'utf8');
const {projectName,projectFilename,readRecovery,writeRecovery,clearRecovery,RECOVERY_KEY}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
test('project filenames can be edited and have a single json suffix',()=>{
 assert.equal(projectFilename('  My Hero.json  '),'My Hero.json');
 assert.equal(projectName('a/b:c'),'a-b-c');
 assert.equal(projectFilename('   '),'character.json');
});
test('stores and restores one complete character without duplicate assets',()=>{
 const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 assert.equal(readRecovery(storage),null);
 const project={format:'character-studio-1',name:'Hero',modifiers:{foo:.5},proxies:['eyes/high'],layers:[],hairFit:{},bodyHair:{},symmetry:true};
 writeRecovery(storage,project);assert.deepEqual(readRecovery(storage),project);
 writeRecovery(storage,{...project,name:'Hero2'});assert.equal(data.size,1);
 assert.equal(readRecovery(storage).name,'Hero2');
 data.set(RECOVERY_KEY,'invalid');assert.throws(()=>readRecovery(storage));assert.equal(data.get(RECOVERY_KEY),'invalid');
 clearRecovery(storage);assert.equal(readRecovery(storage),null);
});
