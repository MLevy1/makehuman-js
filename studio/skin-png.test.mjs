import assert from 'node:assert/strict';
import {pngDimensions,replaceDiffuseFiles} from './skin-png.mjs';
const png=new Uint8Array(33);png.set([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82]);new DataView(png.buffer).setUint32(16,2048);new DataView(png.buffer).setUint32(20,2048);
assert.deepEqual(pngDimensions(png),{width:2048,height:2048});
const material=new TextEncoder().encode('name old\ndiffuseTexture old.jpg\nshininess 0.5\n');
const r={id:'original',kind:'skin',name:'old',texture:'skins/old.jpg',source:'skins/old.mhmat',material:{texture:'old.jpg',shininess:50},referenceMesh:{count:19158},referenceDirectFit:{test:true},referenceShape:{age:.5},files:[['skins/old.mhmat',material],['skins/old.jpg',new Uint8Array([0])]]};
const next=replaceDiffuseFiles(r,png);assert.equal(next.id,r.id);assert.equal(next.referenceMesh,r.referenceMesh);assert.equal(next.referenceDirectFit,r.referenceDirectFit);assert.equal(next.referenceShape,r.referenceShape);assert.equal(next.material.shininess,50);assert.equal(next.texture,'skins/old.png');assert(!new Map(next.files).has(r.texture));assert(new TextDecoder().decode(new Map(next.files).get(r.source)).includes('diffuseTexture old.png'));assert.equal(r.texture,'skins/old.jpg');assert.throws(()=>pngDimensions(new Uint8Array(33)));
console.log('PNG validation, texture-only replacement, stable identity and retained bake geometry passed');
