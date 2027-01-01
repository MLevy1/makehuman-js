// Reuse the same asset importer/catalog as Character Studio and Surface Studio.
import {AssetLibrary,inspectFiles,libraryKey} from '../../asset-library.js';
import {zipSync,strToU8} from 'fflate';
export function skinFiles(name,bytes){
 const slug=String(name||'Reference skin').trim().replace(/[^a-zA-Z0-9_-]+/g,'-').slice(0,64)||'reference-skin';
 const root='skins/'+slug;
 return new Map([[root+'.mhmat',strToU8('name '+slug+'\ndiffuseColor 1 1 1\ndiffuseTexture '+slug+'.png\n')],[root+'.png',bytes]]);
}
export function skinZip(name,bytes){return new Blob([zipSync(Object.fromEntries(skinFiles(name,bytes)),{level:0})],{type:'application/zip'});}
export async function installSkin(name,bytes,referenceShape=null){
 const library=new AssetLibrary();await library.open();try{const result=await inspectFiles(skinFiles(name,bytes),0);if(!result.records.length)throw Error(result.errors.join('; ')||'Skin installation failed');if(referenceShape&&typeof referenceShape==='object')result.records[0].referenceShape=Object.fromEntries(Object.entries(referenceShape).filter(([,v])=>Number.isFinite(v)));await library.write(result.records);return {skin:libraryKey(result.records[0]),name:result.records[0].name};}finally{library.db?.close();}
}
