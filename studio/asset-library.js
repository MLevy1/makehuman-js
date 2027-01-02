import {replaceDiffuseFiles} from './skin-png.mjs';
import {restoreProjectionManifest} from './projection-skin-slot.mjs';
import {normalizeAssetAlpha} from './material-alpha.mjs';
/* Local MakeHuman attachment library. No asset files are uploaded. */
import {Zip,ZipPassThrough,strFromU8} from 'fflate';
import {zipEntries,looseEntry} from './archive-files.js';
import * as THREE from 'three';
import {catalogName,thumbnailPath} from './asset-catalog.js';
import {Proxy} from '../src/js/human/proxy.js';

const ext=p=>p.split('.').pop().toLowerCase();
const allowed=p=>!p.replace(/\\/g,'/').split('/').some(part=>part==='__MACOSX'||part.startsWith('._'))&&(['mhclo','obj','mhmat','png','jpg','jpeg','webp','thumb','proxy'].includes(ext(p))||['character-studio-name.json','character-studio-projection.json'].includes(p.split('/').pop()));
const clean=p=>{const a=[];for(const x of p.replace(/\\/g,'/').split('/')){if(x==='..'){if(!a.length)throw Error('Unsafe file path');a.pop();}else if(x&&x!=='.')a.push(x);}return a.join('/');};
const dir=p=>p.includes('/')?p.slice(0,p.lastIndexOf('/')+1):'';
const stem=p=>p.split('/').pop().replace(/\.[^.]+$/,'');
const lines=s=>s.split(/\r?\n/).map(s=>s.trim()).filter(s=>s&&!s.startsWith('#'));
const tokens=s=>s.split(/\s+/);
const numeric=(s)=>Number.isFinite(Number(s))&&s!==''; 
const integer=(s)=>numeric(s)&&Number.isInteger(Number(s));
const fail=s=>{throw Error(s);};
function resolve(files,base,ref,required=true){
 const path=clean(dir(base)+ref.replace(/^["']|["']$/g,''));
 if(files.has(path))return path;
 const matches=[...files.keys()].filter(p=>p.split('/').pop().toLowerCase()===ref.replace(/\\/g,'/').split('/').pop().replace(/^["']|["']$/g,'').toLowerCase());
 let scope=dir(base);while(scope){const local=matches.filter(p=>p.startsWith(scope));if(local.length===1)return local[0];if(local.length>1)break;scope=dir(scope.slice(0,-1));}
 if(matches.length===1)return matches[0];
 if(required)fail('Missing or ambiguous file '+ref);
 return null;
}
// Map of lazy source entries; resolve paths before loading their bytes.
export async function readAssetFiles(fileList){
 const files=new Map();
 function add(entry){if(!allowed(entry.name))return;const p=clean(entry.name);if(files.has(p))fail('Duplicate path: '+p);files.set(p,entry);}
 for(const f of fileList){
  if(ext(f.name)==='zip'){try{for(const e of await zipEntries(f))add(e);}catch(e){throw Error(f.name+': '+e.message);}}
  else if(allowed(f.name))add(await looseEntry(f));
 }
 return files;
}
export function parseMapping(text,baseCount){
 let section='',meta={name:'',uuid:'',tags:[],z_depth:5,basemesh:'',scales:[],refs:[],weights:[],offsets:[],deleteVerts:[]},removed=new Set();
 for(const line of lines(text)){
  const [key,...rest]=tokens(line),value=rest.join(' ');
  if(key==='verts'){section='verts';continue;}if(key==='delete_verts'){section='delete';continue;}
  if(key==='weights'){section='ignore';continue;}
  if(key==='name'||key==='uuid'||key==='basemesh'||key==='obj_file'||key==='material'||key==='tag'||key==='z_depth'||/^[xyz]_scale$/.test(key)){
   section='';if(key==='tag')meta.tags.push(value);else if(key==='z_depth')meta.z_depth=Number(value)||5;
   else if(/^[xyz]_scale$/.test(key)){const a=rest.map(Number);if(a.length!==3||!a.every(Number.isFinite)||!Number.isInteger(a[0])||!Number.isInteger(a[1])||a[0]<0||a[1]<0||a[0]>=baseCount||a[1]>=baseCount||a[2]<=0)fail('Invalid '+key);meta.scales.push([key[0],...a]);}
   else meta[key]=value;continue;
  }
  if(section==='verts'&&integer(key)){
   const a=[key,...rest].map(Number);if(!a.every(Number.isFinite)||![1,3,6,9].includes(a.length))fail('Unsupported mapping row: '+line.slice(0,100));
   // Standard mhclo uses one direct vertex or three references, weights and offsets.
   if(a.length!==1&&a.length!==9)fail('Unsupported mapping row (expected 1 or 9 values)');
   const refs=a.length===1?[a[0],a[0],a[0]]:a.slice(0,3),w=a.length===1?[1,0,0]:a.slice(3,6),o=a.length===1?[0,0,0]:a.slice(6,9);
   if(refs.some(i=>!Number.isInteger(i)||i<0||i>=baseCount)||Math.abs(w.reduce((s,v)=>s+v,0)-1)>.025||w.some(v=>Math.abs(v)>100)||o.some(v=>Math.abs(v)>50))fail('Mapping does not match this base mesh');
   meta.refs.push(refs);meta.weights.push(w);meta.offsets.push(o);
  }else if(section==='delete'&&/^[0-9]/.test(key)){
   const a=line.replace(/\s*-\s*/g,' - ').split(/\s+/);let last=null;
   for(let i=0;i<a.length;i++){if(a[i]==='-'){const n=Number(a[++i]);if(last===null||!Number.isInteger(n)||n<last||n>=baseCount)fail('Invalid delete range');for(let j=last;j<=n;j++)removed.add(j);last=n;}else{const n=Number(a[i]);if(!Number.isInteger(n)||n<0||n>=baseCount)fail('Invalid delete vertex');removed.add(n);last=n;}}
  }else if(section==='verts'||section==='delete')section='';
 }
 if(meta.basemesh&&meta.basemesh.toLowerCase()!=='hm08')fail('Unsupported base mesh '+meta.basemesh+' (expected hm08)');
 if(!meta.refs.length)fail('No MakeHuman vertex mapping');
 meta.deleteVerts=Array.from(removed);return meta;
}
export function parseObj(text){
 const vertices=[],uvs=[],faces=[];
 for(const line of lines(text)){const [k,...t]=tokens(line);if(k==='v'||k==='vt'){const n=k==='v'?3:2,a=t.slice(0,n).map(Number);if(a.length!==n||!a.every(Number.isFinite))fail('Invalid OBJ coordinate');(k==='v'?vertices:uvs).push(a);}
 else if(k==='f'){if(t.length<3)fail('Invalid OBJ face');const corners=t.map(s=>{const [v,uv]=s.split('/'),i=Number(v),j=uv?Number(uv):0;const vi=i<0?vertices.length+i:i-1,ui=j<0?uvs.length+j:j-1;if(!Number.isInteger(vi)||vi<0||vi>=vertices.length||(uv&&(!Number.isInteger(ui)||ui<0||ui>=uvs.length)))fail('Invalid OBJ face index');return [vi,ui];});for(let i=1;i<corners.length-1;i++)faces.push([corners[0],corners[i],corners[i+1]]);}
 }
 if(!vertices.length||!faces.length||vertices.length>150000||faces.length>300000)fail('Empty or oversized OBJ mesh');return {vertices,uvs,faces};
}
function parseMaterial(text){let m={color:[1,1,1],specular:[.08,.08,.08],opacity:1,transparent:false,shininess:20};
 for(const line of lines(text)){const [k,...t]=tokens(line),v=t.join(' ');
 if(k==='name')m.name=v;
 else if(k==='diffuseColor'||k==='specularColor'){let a=t.slice(0,3).map(Number);if(a.length===3&&a.every(Number.isFinite))m[k==='diffuseColor'?'color':'specular']=a.map(n=>Math.min(1,Math.max(0,n)));}
 else if(k==='diffuseTexture')m.texture=v;
 else if(k==='normalmapTexture'||k==='normalMapTexture')m.normalTexture=v;
 else if(k==='opacity'&&numeric(v))m.opacity=Math.max(0,Math.min(1,Number(v)));
 else if(k==='transparent')m.transparent=/^(true|1|yes)$/i.test(v);
 else if(k==='shininess'&&numeric(v))m.shininess=Math.max(0,Math.min(100,Number(v)*100));}
 return m;
}
function category(path,meta){const s=(path+' '+meta.tags.join(' ')).toLowerCase();if(/(^|[\/ _])hair([\/ _]|$)|hairstyle/.test(s))return 'Hair';if(/eyebrows|eyelashes|eye lashes|eyes|teeth|tongue/.test(s))return 'Facial assets';if(/shoes|boots|footwear/.test(s))return 'Footwear';return 'Clothing / accessories';}
async function digest(files){const chunks=[];let length=0;for(const [p,b] of [...files].sort(([a],[b])=>a.localeCompare(b))){const h=new TextEncoder().encode(p.split('/').pop()+'\0'+b.length+'\0');chunks.push(h,b);length+=h.length+b.length;}const bytes=new Uint8Array(length);let at=0;for(const b of chunks){bytes.set(b,at);at+=b.length;}return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(n=>n.toString(16).padStart(2,'0')).join('').slice(0,24);}
// Each asset is parsed and passed to storage before processing the next one.
// This keeps large archive imports bounded by one asset rather than pack size.
export async function inspectFiles(files,baseCount,{onRecord,onProgress}={}){
 const records=[],errors=[],usedMaterials=new Set();
 const mappings=[...files.keys()].filter(p=>ext(p)==='mhclo');
 const materials=[...files.keys()].filter(p=>ext(p)==='mhmat');
 const hasObj=[...files.keys()].some(k=>ext(k)==='obj');
 const standalone=materials.filter(p=>/(^|\/)materials\//i.test(p));
 const candidates=materials.filter(p=>!standalone.includes(p)&&(/(^|\/)skins?(\/|$)/i.test(p)||/skin/i.test(stem(p))||(!mappings.length&&!hasObj)));
 const previewPaths=new Map(),manifestPaths=new Map(),projectionManifests=new Map();
 for(const p of files.keys()){if(/\.thumb(?:\.(?:png|jpe?g|webp))?$/i.test(p)){const scope=dir(p);if(!previewPaths.has(scope))previewPaths.set(scope,[]);previewPaths.get(scope).push(p);}const m=p.match(/(?:^|\/)([a-f0-9]{24})\/character-studio-name\.json$/);if(m)manifestPaths.set(m[1],p);const projection=p.match(/(?:^|\/)([a-f0-9]{24})\/character-studio-projection\.json$/);if(projection)projectionManifests.set(projection[1],p);}
 const alternatives=[...new Set([...standalone,...(mappings.length?materials.filter(p=>!candidates.includes(p)):[])])];
 let index=0,total=mappings.length+candidates.length+alternatives.length;
 const get=async p=>{const e=files.get(p);return e instanceof Uint8Array?e:await e.read();};
 const text=async p=>strFromU8(await get(p));
 async function emit(record){
  const path=thumbnailPath(previewPaths.get(dir(record.source))||[],record.source,record.materialPath||'');
  if(path)try{const entry=files.get(path);if((entry.size??entry.length)<=2*1024*1024)record.preview={path,bytes:await get(path)};}catch{}
  const manifest=manifestPaths.get(record.id);
  if(manifest)try{const entry=files.get(manifest);if((entry.size??entry.length)<=4096){const alias=JSON.parse(await text(manifest));if(alias.id===record.id&&typeof alias.name==='string'&&catalogName(alias.name)){record.originalName=record.name;record.name=catalogName(alias.name);}}}catch{}
  const stableId=record.source.split('/').find(part=>projectionManifests.has(part));if(stableId&&record.kind==='skin')try{const path=projectionManifests.get(stableId),entry=files.get(path);if((entry.size??entry.length)<=1024*1024)restoreProjectionManifest(record,JSON.parse(await text(path)),stableId);}catch{}
  delete record.materialPath;
  if(onRecord)await onRecord(record);else records.push(record);
 }
 const progress=async p=>{if(onProgress){onProgress(++index,total,stem(p));await new Promise(r=>setTimeout(r,0));}};
 const metaFields=(meta,source)=>{for(const field of ['author','license','description']){const match=source.match(new RegExp('^#\\s*'+field+'\\s*:?\\s*(.+)$','im'));if(match)meta[field]=match[1].trim();}return meta;};
 for(const p of mappings){
  await progress(p);
  try{
   const mappingText=await text(p),meta=metaFields(parseMapping(mappingText,baseCount),mappingText),objPath=resolve(files,p,meta.obj_file||stem(p)+'.obj'),objBytes=await get(objPath),obj=parseObj(strFromU8(objBytes));
   if(obj.vertices.length!==meta.refs.length)fail('OBJ vertex count '+obj.vertices.length+' does not match mapping '+meta.refs.length);
   const used=new Map([[p,await get(p)],[objPath,objBytes]]),mp=resolve(files,p,meta.material||stem(p)+'.mhmat',!!meta.material);
   if(mp)usedMaterials.add(mp);
   const mb=mp?await get(mp):null,material=mb?parseMaterial(strFromU8(mb)):parseMaterial('');if(mp)used.set(mp,mb);let texture=null;
   if(material.texture){texture=resolve(files,mp,material.texture);if(!['png','jpg','jpeg','webp'].includes(ext(texture)))fail('Unsupported diffuse image');if(obj.faces.some(f=>f.some(c=>c[1]<0)))fail('Textured OBJ is missing UVs');used.set(texture,await get(texture));}
   const id=await digest(used);await emit({id,name:meta.name||stem(p),kind:'attachment',category:category(p,meta),vertices:obj.vertices.length,source:p,files:[...used],meta,obj,material,texture,materialPath:mp});
  }catch(e){errors.push(stem(p)+': '+(e.message||e.name));if(e.name==='QuotaExceededError')throw e;}
 }
 for(const p of candidates){
  await progress(p);if(usedMaterials.has(p))continue;
  try{
   const mb=await get(p),source=strFromU8(mb),material=parseMaterial(source);
   if(!material.texture)fail('Skin material has no diffuse texture');
   const texture=resolve(files,p,material.texture);
   if(!['png','jpg','jpeg','webp'].includes(ext(texture)))fail('Unsupported skin image');
   const used=new Map([[p,mb],[texture,await get(texture)]]);
   const id=await digest(used);await emit({id,name:(material.name||stem(p)).replace(/_/g,' '),kind:'skin',category:'Skin',source:p,files:[...used],meta:metaFields({},source),material,texture,materialPath:p});
  }catch(e){errors.push(stem(p)+': '+(e.message||e.name));if(e.name==='QuotaExceededError')throw e;}
 }
 for(const p of alternatives){
  await progress(p);if(usedMaterials.has(p))continue;
  try{await emit(await readMaterialRecord(files,p));}catch(e){errors.push(stem(p)+': '+e.message);if(e.name==='QuotaExceededError')throw e;}
 }
 const proxyCount=[...files.keys()].filter(p=>ext(p)==='proxy').length;
 if(proxyCount)errors.push(proxyCount+' body replacement .proxy file(s) skipped; separate topology not supported yet.');
 if(!mappings.length&&!candidates.length&&!standalone.length)errors.push('No supported attachments or skin materials found. Import the original ZIP, or select the .mhclo/OBJ/material files or skin .mhmat and its diffuse image together.');
 return {records,errors};
}
async function readMaterialRecord(files,p){
 const get=async p=>{const e=files.get(p);return e instanceof Uint8Array?e:await e.read();};
 const mb=await get(p),material=parseMaterial(strFromU8(mb)),used=new Map([[p,mb]]);
 async function image(ref){if(!ref)return null;const path=resolve(files,p,ref);if(!['png','jpg','jpeg','webp'].includes(ext(path)))fail('Unsupported material image');used.set(path,await get(path));return path;}
 const texture=await image(material.texture),normalTexture=await image(material.normalTexture);
 return {id:await digest(new Map([...used,['material-kind',new Uint8Array([1])]])),name:material.name||stem(p),kind:'material',category:'Material',source:p,files:[...used],meta:{},material,texture,normalTexture};
}
export async function inspectMaterialFiles(files,{onRecord}={}){
 const errors=[],records=[],paths=[...files.keys()].filter(p=>ext(p)==='mhmat');
 for(const p of paths)try{const r=await readMaterialRecord(files,p);if(onRecord)await onRecord(r);else records.push(r);}catch(e){errors.push(stem(p)+': '+e.message);if(e.name==='QuotaExceededError')throw e;}
 if(!paths.length)errors.push('No .mhmat files found. Select a material and its referenced images, or a ZIP.');
 return {records,errors};
}
function summary(r){return {id:r.id,name:r.name,originalName:r.originalName||r.name,kind:r.kind||'attachment',hasReferenceShape:!!r.referenceShape,hasReferenceDirectFit:!!r.referenceDirectFit,projectionSlot:r.projectionSlot,updatedAt:r.updatedAt,category:r.category,vertices:r.vertices,source:r.source,meta:{author:r.meta?.author,license:r.meta?.license}};}
// Keep asset identity and exact fitted-geometry metadata while updating the source image.
export async function replaceSkinPNG(record,bytes){
 const next=replaceDiffuseFiles(record,bytes);next.contentId=await digest(new Map(next.files));next.projectionSlot=record.projectionSlot||'skin-'+record.id;return next;
}
export class AssetLibrary{
 constructor(){this.records=new Map();this.db=null;}
 async open(){
  this.db=await new Promise((res,rej)=>{
   const q=indexedDB.open('character-studio-assets',2);
   q.onupgradeneeded=()=>{const db=q.result,t=q.transaction;const assets=db.objectStoreNames.contains('assets')?t.objectStore('assets'):db.createObjectStore('assets',{keyPath:'id'});const catalog=db.createObjectStore('catalog',{keyPath:'id'});const cursor=assets.openCursor();cursor.onsuccess=()=>{const c=cursor.result;if(c){catalog.put(summary(c.value));c.continue();}};};
   q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error);q.onblocked=()=>rej(Error('Storage is blocked by another tab. Close older Character Studio tabs and reload.'));
  });
  await this.refreshCatalog();
 }
 async refreshCatalog(){if(!this.db)return;const all=await new Promise((res,rej)=>{const q=this.db.transaction('catalog').objectStore('catalog').getAll();q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error);});this.records.clear();for(const r of all)this.records.set(r.id,r);}
 async get(id){if(!this.db)return this.records.get(id);return new Promise((res,rej)=>{const q=this.db.transaction('assets').objectStore('assets').get(id);q.onsuccess=()=>{const r=q.result,c=this.records.get(id);res(r&&c?{...r,name:c.name,originalName:c.originalName||r.originalName||r.name}:r);};q.onerror=()=>rej(q.error);});}
 async write(records){if(this.db)await new Promise((res,rej)=>{const t=this.db.transaction(['assets','catalog'],'readwrite');for(const r of records){t.objectStore('assets').put(r);t.objectStore('catalog').put(summary(r));}t.oncomplete=res;t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error);});for(const r of records)this.records.set(r.id,this.db?summary(r):r);}
 async rename(id,value){
  const old=this.records.get(id);if(!old)throw Error('Asset not installed');const name=catalogName(value);if(!name)throw Error('Enter an asset name');
  const updated={...old,originalName:old.originalName||old.name,name};
  if(this.db)await new Promise((res,rej)=>{const t=this.db.transaction('catalog','readwrite');t.objectStore('catalog').put(updated);t.oncomplete=res;t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error);});
  this.records.set(id,updated);
 }
 async remove(id){if(this.db)await new Promise((res,rej)=>{const t=this.db.transaction(['assets','catalog'],'readwrite');t.objectStore('assets').delete(id);t.objectStore('catalog').delete(id);t.oncomplete=res;t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error);});this.records.delete(id);}
 async backup(){
  const parts=[];let failure;const zip=new Zip((err,bytes)=>{if(err)failure=err;else if(bytes)parts.push(new Blob([bytes]));});
  for(const id of this.records.keys()){const r=await this.get(id);const prefix=id+'/'+(r.kind==='skin'?'skins/':r.kind==='material'?'materials/':'');for(const [p,b] of [...r.files,...(r.preview?[[r.preview.path,r.preview.bytes]]:[])]){const entry=new ZipPassThrough(prefix+p);zip.add(entry);entry.push(b,true);}if(r.kind==='skin'&&r.projectionSlot&&r.contentId){const entry=new ZipPassThrough(id+'/character-studio-projection.json');zip.add(entry);entry.push(new TextEncoder().encode(JSON.stringify({format:'character-studio-projection-1',id,contentId:r.contentId,name:r.name,originalName:r.originalName,projectionSlot:r.projectionSlot,updatedAt:r.updatedAt,referenceShape:r.referenceShape,referenceDirectFit:r.referenceDirectFit,referenceMesh:r.referenceMesh})),true);}if(r.name!==r.originalName){const entry=new ZipPassThrough(id+'/character-studio-name.json');zip.add(entry);entry.push(new TextEncoder().encode(JSON.stringify({id,name:r.name})),true);}if(failure)throw failure;}
  zip.end();if(failure)throw failure;return new Blob(parts,{type:'application/zip'});
 }
}
// Load the imported skin's diffuse texture using the existing base UV layout.
// Solid skin shader: don't make the entire human translucent from texture alpha.
export async function localSkinMaterial(r){
 const b=new Map(r.files).get(r.texture),url=URL.createObjectURL(new Blob([b],{type:'image/'+(ext(r.texture)==='jpg'?'jpeg':ext(r.texture))}));
 try{
  const map=await new Promise((res,rej)=>new THREE.TextureLoader().load(url,res,undefined,()=>rej(Error('Unable to decode imported skin texture'))));
  const m=new THREE.MeshPhongMaterial({map,color:0xffffff,specular:new THREE.Color(...r.material.specular),shininess:r.material.shininess,skinning:true});m.name=r.name;return m;
 }finally{URL.revokeObjectURL(url);}
}
export const libraryKey=r=>'imported/'+r.id+'/'+r.id+'.json';
export function recordId(key){return /^imported\/([a-f0-9]{24})\//.exec(key)?.[1];}
function weightTransfer(geom,refs,weights){
 const map=new Map();for(let j=0;j<3;j++){const i=refs[j],w=geom.skinWeights[i],ix=geom.skinIndices[i];if(!w||!ix)continue;for(const k of ['x','y','z','w'])map.set(ix[k],(map.get(ix[k])||0)+Math.max(0,weights[j]*w[k]));}
 const pairs=[...map].filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]).slice(0,4);const sum=pairs.reduce((s,p)=>s+p[1],0);if(!sum)return [new THREE.Vector4(0,0,0,0),new THREE.Vector4(1,0,0,0)];while(pairs.length<4)pairs.push([0,0]);return [new THREE.Vector4(...pairs.map(p=>p[0])),new THREE.Vector4(...pairs.map(p=>p[1]/sum))];
}
export class LocalProxy extends Proxy{
 constructor(record,human){super(libraryKey(record),human);this.record=record;this.name=record.name;this.metadata={z_depth:record.meta.z_depth,ref_vIdxs:record.meta.refs,weights:record.meta.weights,offsets:record.meta.offsets,deleteVerts:Array(human.mesh.geometry.vertices.length).fill(0)};for(const i of record.meta.deleteVerts)this.metadata.deleteVerts[i]=1;}
 async load(){
  if(this.mesh)return this.mesh;
  const r=this.record,g=new THREE.Geometry(),base=this.human.mesh.geometry;
  g.vertices=r.obj.vertices.map(a=>new THREE.Vector3(...a));g.faces=r.obj.faces.map(f=>new THREE.Face3(...f.map(c=>c[0])));g.faceVertexUvs[0]=r.obj.faces.map(f=>f.map(c=>new THREE.Vector2(...(r.obj.uvs[c[1]]||[0,0]))));
  for(let i=0;i<g.vertices.length;i++){const [ix,w]=weightTransfer(base,r.meta.refs[i],r.meta.weights[i]);g.skinIndices.push(ix);g.skinWeights.push(w);}
  const m=new THREE.MeshPhongMaterial({color:new THREE.Color(...r.material.color),specular:new THREE.Color(...r.material.specular),shininess:r.material.shininess,opacity:r.material.opacity,transparent:r.material.transparent||r.material.opacity<1,side:THREE.DoubleSide,skinning:true});
  if(r.texture){const b=new Map(r.files).get(r.texture),url=URL.createObjectURL(new Blob([b],{type:'image/'+(ext(r.texture)==='jpg'?'jpeg':ext(r.texture))}));try{m.map=await new Promise((resolve,reject)=>new THREE.TextureLoader().load(url,resolve,undefined,()=>reject(Error('Unable to decode texture'))));}finally{URL.revokeObjectURL(url);}m.transparent=r.material.transparent;}
  normalizeAssetAlpha(m,/Clothing|Footwear/i.test(r.category||category(r.source||r.name,{tags:r.meta?.tags||[]})));
  g.bones=[];g.computeFaceNormals();g.computeVertexNormals();const mesh=new THREE.SkinnedMesh(g,new THREE.MultiMaterial([m]));mesh.skeleton=this.human.skeleton;mesh.frustumCulled=false;mesh.renderOrder=r.meta.z_depth;this.mesh=mesh;this.add(mesh);this.updatePositions();return mesh;
 }
 updatePositions(){if(!this.visible||!this.mesh)return;const base=this.human.mesh.geometry.vertices,scale={x:1,y:1,z:1};for(const [axis,a,b,d] of this.record.meta.scales)scale[axis]=Math.abs(base[a][axis]-base[b][axis])/d;const o=this.record.meta.offsets;this.metadata.offsets=o.map(v=>[v[0]*scale.x,v[1]*scale.y,v[2]*scale.z]);return super.updatePositions();}
 dispose(){if(!this.mesh)return;this.mesh.geometry.dispose();for(const m of this.mesh.material.materials){m.map?.dispose();m.dispose();}}
}


