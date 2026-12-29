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

test('portable character photos retain order, view, image bytes, rotation and flip',async()=>{
 const {portablePhotos,exportPortablePhotos}=await import('./reference-comparison.js');
 // Browser FileReader equivalent for this Node test only.
 globalThis.FileReader=class {async readAsDataURL(blob){this.result='data:'+blob.type+';base64,'+Buffer.from(await blob.arrayBuffer()).toString('base64');this.onload();}};
 const items=[{name:'Front',key:'front',blob:jpeg,flip:true,angle:12},{name:'Back',key:'back',blob:jpeg,flip:false,angle:0}];
 const encoded=await exportPortablePhotos(items),decoded=await portablePhotos(encoded);
 assert.deepEqual(decoded.map(p=>[p.name,p.key,p.angle,p.flip]),[['Front','front',12,true],['Back','back',0,false]]);
 for(const pic of decoded)assert.deepEqual(await pic.blob.arrayBuffer(),await jpeg.arrayBuffer());
 assert.deepEqual(await portablePhotos([]),[]);
 await assert.rejects(portablePhotos([{name:'Bad',photo:'https://example.com/image.jpg'}]));
});

test('portable data URLs decode without fetch or object URLs; legacy Blob bytes retained',async()=>{
 const {blobDataUrl,photoBlob}=await import('./reference/workspace-storage.js');
 const originalFetch=globalThis.fetch;
 try{globalThis.fetch=()=>{throw Error('network fetch must not be used for embedded photos');};
  const src=await blobDataUrl(jpeg);assert.equal(src,'data:image/jpeg;base64,/9j/2Q==');
  assert.equal(await blobDataUrl(src),src);
  assert.deepEqual(await (await photoBlob(src)).arrayBuffer(),await jpeg.arrayBuffer());
  const data={format:'reference-studio-1',views:{front:{photo:src,name:'Front.png'},back:{photo:jpeg,name:'Back.png'}}};
  const photos=await workspacePhotos(data);assert.equal(photos[0].src,src);assert.equal(photos[1].src,src);
  await assert.rejects(blobDataUrl(new Blob([],{type:'image/jpeg'})));
 }finally{globalThis.fetch=originalFetch;}
});
