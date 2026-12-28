import {test} from 'node:test';
import assert from 'node:assert/strict';
import {workspacePhotos} from './reference-comparison.js';
const jpeg=new Blob([new Uint8Array([255,216,255,217])],{type:'image/jpeg'});
test('load local saved workspace photos without using the character or pose',async()=>{
 const data={format:'reference-studio-1',character:{modifiers:{bad:999}},views:{front:{photo:jpeg,name:'front.jpg',flip:true,angle:12},side:{photo:'data:image/jpeg;base64,/9j/2Q==',name:'side.jpg'},back:{}}};
 const pics=await workspacePhotos(data);
 assert.deepEqual(pics.map(p=>[p.key,p.name,p.flip,p.angle]),[['front','Front · front.jpg',true,12],['side','Side · side.jpg',false,0]]);
 assert.deepEqual(await pics[0].blob.arrayBuffer(),await pics[1].blob.arrayBuffer());
 assert.equal(data.character.modifiers.bad,999);
});
test('reject character-only JSON and missing or remote photographs',async()=>{
 await assert.rejects(workspacePhotos({format:'character-studio-1'}));
 await assert.rejects(workspacePhotos({format:'reference-studio-1',views:{}}));
 await assert.rejects(workspacePhotos({format:'reference-studio-1',views:{front:{photo:'https://example.com/image.jpg'}}}));
});
