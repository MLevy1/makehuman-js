import {checkedProjectionMesh} from '../../projection-mesh.mjs';
import {checkedDirectFit} from '../../projection-geometry.mjs';
// Reuse the same asset importer/catalog as Character Studio and Surface Studio.
import {AssetLibrary,inspectFiles,libraryKey} from '../../asset-library.js';
import {skinSlug,projectionReplacement,versionedSkinName} from '../../projection-skin-slot.mjs';
import {readRecovery} from '../../project-recovery.js';
import {zipSync,strToU8} from 'fflate';
export function skinFiles(name,bytes){
 const slug=skinSlug(name);
 const root='skins/'+slug;
 return new Map([[root+'.mhmat',strToU8('name '+slug+'\ndiffuseColor 1 1 1\ndiffuseTexture '+slug+'.png\n')],[root+'.png',bytes]]);
}
export function skinZip(name,bytes){return new Blob([zipSync(Object.fromEntries(skinFiles(name,bytes)),{level:0})],{type:'application/zip'});}
export async function installSkin(name,bytes,referenceShape=null,{replaceExisting=true,referenceDirectFit=null,referenceMesh=null}={}){
 const directFit=checkedDirectFit(referenceDirectFit),mesh=checkedProjectionMesh(referenceMesh);if(directFit&&!referenceShape)throw Error('Direct geometry requires bake-time modifiers.');
 const library=new AssetLibrary();await library.open();
 try{
  const generated=referenceShape&&typeof referenceShape==='object'&&!Array.isArray(referenceShape),records=[...library.records.values()];
  const requested=generated&&!replaceExisting?versionedSkinName(name,records):name;
  const result=await inspectFiles(skinFiles(requested,bytes),0);if(!result.records.length)throw Error(result.errors.join('; ')||'Skin installation failed');
  const record=result.records[0];let replaced=false;
  if(generated){
   record.referenceShape=Object.fromEntries(Object.entries(referenceShape).filter(([,v])=>Number.isFinite(v)));
   if(directFit)record.referenceDirectFit=directFit;if(mesh)record.referenceMesh=mesh;
   record.projectionSlot=skinSlug(requested);record.contentId=record.id;record.updatedAt=Date.now();
   if(replaceExisting){
    let preferred=null;try{preferred=readRecovery(localStorage)?.skin?.match(/^imported\/([a-f0-9]{24})\//)?.[1];}catch{}
    const old=projectionReplacement(records,record,preferred);if(old){record.id=old.id;record.name=old.name;record.originalName=old.originalName||old.name;replaced=true;}
   }
   if(!replaced&&library.records.has(record.id)){do{record.id=Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('');}while(library.records.has(record.id));}
  }
  await library.write([record]);return {skin:libraryKey(record),name:record.name,replaced,revision:record.updatedAt||null};
 }finally{library.db?.close();}
}

