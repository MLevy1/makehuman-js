/* Local MakeHuman attachment library. No asset files are uploaded. */
import {unzipSync,zipSync,strFromU8} from 'fflate';
import * as THREE from 'three';
import {Proxy} from '../src/js/human/proxy.js';

const MAX=180*1024*1024, MAX_ENTRY=32*1024*1024;
const ext=p=>p.split('.').pop().toLowerCase();
const allowed=p=>!p.replace(/\\/g,'/').split('/').some(part=>part==='__MACOSX'||part.startsWith('._'))&&['mhclo','obj','mhmat','png','jpg','jpeg','webp','thumb','proxy'].includes(ext(p));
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
// Some Files providers expose FileReader even when Blob.arrayBuffer is unavailable.
async function readBytes(file){
 if(typeof file.arrayBuffer==='function')try{return new Uint8Array(await file.arrayBuffer());}catch(e){if(typeof FileReader==='undefined')throw e;}
 return new Uint8Array(await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Could not read '+file.name+' from Files. Download it to this device and try again.'));reader.onabort=()=>reject(Error('File reading cancelled'));reader.readAsArrayBuffer(file);}));
}
export async function readAssetFiles(fileList){
 const files=new Map();let total=0;
 function add(p,b){if(!allowed(p))return;p=clean(p);if(b.length>MAX_ENTRY)fail('File too large: '+p);total+=b.length;if(total>MAX)fail('Import exceeds 180 MB unpacked; choose a smaller pack');if(files.has(p))fail('Duplicate path: '+p);files.set(p,b);}
 for(const f of fileList){
  if(f.size>MAX)fail('Archive exceeds 180 MB; choose a smaller pack');
  if(ext(f.name)!=='zip'&&!allowed(f.name))continue;
  const b=await readBytes(f);
  if(ext(f.name)==='zip'){
   let size=0;let unpacked;try{unpacked=unzipSync(b,{filter:info=>{if(!allowed(info.name))return false;if(info.originalSize>MAX_ENTRY)fail('Large archive entry: '+info.name);size+=info.originalSize;if(total+size>MAX)fail('Archive exceeds 180 MB unpacked');return true;}});}catch(e){throw Error(f.name+': '+(e.message||'Unable to unpack ZIP')+'. Choose a valid, unencrypted ZIP archive.');}
   for(const [p,v] of Object.entries(unpacked))add(p,v);
  }else add(f.webkitRelativePath||f.name,b);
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
 if(k==='diffuseColor'||k==='specularColor'){let a=t.slice(0,3).map(Number);if(a.length===3&&a.every(Number.isFinite))m[k==='diffuseColor'?'color':'specular']=a.map(n=>Math.min(1,Math.max(0,n)));}
 else if(k==='diffuseTexture')m.texture=v;
 else if(k==='opacity'&&numeric(v))m.opacity=Math.max(0,Math.min(1,Number(v)));
 else if(k==='transparent')m.transparent=/^(true|1|yes)$/i.test(v);
 else if(k==='shininess'&&numeric(v))m.shininess=Math.max(0,Math.min(100,Number(v)*100));}
 return m;
}
function category(path,meta){const s=(path+' '+meta.tags.join(' ')).toLowerCase();if(/(^|[\/ _])hair([\/ _]|$)|hairstyle/.test(s))return 'Hair';if(/eyebrows|eyelashes|eye lashes|eyes|teeth|tongue/.test(s))return 'Facial assets';if(/shoes|boots|footwear/.test(s))return 'Footwear';return 'Clothing / accessories';}
async function digest(files){const chunks=[];let length=0;for(const [p,b] of [...files].sort(([a],[b])=>a.localeCompare(b))){const h=new TextEncoder().encode(p.split('/').pop()+'\0'+b.length+'\0');chunks.push(h,b);length+=h.length+b.length;}const bytes=new Uint8Array(length);let at=0;for(const b of chunks){bytes.set(b,at);at+=b.length;}return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(n=>n.toString(16).padStart(2,'0')).join('').slice(0,24);}
export async function inspectFiles(files,baseCount){
 const records=[],errors=[];const mappings=[...files.keys()].filter(p=>ext(p)==='mhclo');
 for(const p of mappings){try{
  const mappingText=strFromU8(files.get(p)),meta=parseMapping(mappingText,baseCount);for(const field of ['author','license','description']){const match=mappingText.match(new RegExp('^#\\s*'+field+'\\s*:?\\s*(.+)$','im'));if(match)meta[field]=match[1].trim();}const objPath=resolve(files,p,meta.obj_file||stem(p)+'.obj'),obj=parseObj(strFromU8(files.get(objPath)));
  if(obj.vertices.length!==meta.refs.length)fail('OBJ vertex count '+obj.vertices.length+' does not match mapping '+meta.refs.length);
  const used=new Map([[p,files.get(p)],[objPath,files.get(objPath)]]);const mp=resolve(files,p,meta.material||stem(p)+'.mhmat',!!meta.material);
  const material=mp?parseMaterial(strFromU8(files.get(mp))):parseMaterial('');if(mp)used.set(mp,files.get(mp));let texture=null;
  if(material.texture){texture=resolve(files,mp,material.texture);if(!['png','jpg','jpeg','webp'].includes(ext(texture)))fail('Unsupported diffuse image');if(obj.faces.some(f=>f.some(c=>c[1]<0)))fail('Textured OBJ is missing UVs');used.set(texture,files.get(texture));}
  const id=await digest(used);records.push({id,name:meta.name||stem(p),category:category(p,meta),vertices:obj.vertices.length,source:p,files:[...used],meta,obj,material,texture});
 }catch(e){errors.push(stem(p)+': '+e.message);}}
 const proxyCount=[...files.keys()].filter(p=>ext(p)==='proxy').length;
 if(proxyCount)errors.push(proxyCount+' body replacement .proxy file(s) skipped; separate topology not supported yet.');
 if(!mappings.length)errors.push('No .mhclo attachment files found. Include the mapping, OBJ and referenced material/texture.');
 return {records,errors};
}
export class AssetLibrary{
 constructor(){this.records=new Map();this.db=null;}
 async open(){this.db=await new Promise((res,rej)=>{const q=indexedDB.open('character-studio-assets',1);q.onupgradeneeded=()=>q.result.createObjectStore('assets',{keyPath:'id'});q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error);q.onblocked=()=>rej(Error('Storage is blocked by another tab'));});const all=await new Promise((res,rej)=>{const q=this.db.transaction('assets').objectStore('assets').getAll();q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error);});for(const r of all)this.records.set(r.id,r);}
 async write(records){if(this.db)await new Promise((res,rej)=>{const t=this.db.transaction('assets','readwrite'),s=t.objectStore('assets');for(const r of records)s.put(r);t.oncomplete=res;t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error);});for(const r of records)this.records.set(r.id,r);}
 async remove(id){if(this.db)await new Promise((res,rej)=>{const t=this.db.transaction('assets','readwrite');t.objectStore('assets').delete(id);t.oncomplete=res;t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error);});this.records.delete(id);}
 backup(){const files={};for(const r of this.records.values())for(const [p,b] of r.files)files[r.id+'/'+p]=b;return zipSync(files,{level:0});}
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
  if(r.texture){const b=new Map(r.files).get(r.texture),url=URL.createObjectURL(new Blob([b],{type:'image/'+(ext(r.texture)==='jpg'?'jpeg':ext(r.texture))}));try{m.map=await new Promise((resolve,reject)=>new THREE.TextureLoader().load(url,resolve,undefined,()=>reject(Error('Unable to decode texture'))));}finally{URL.revokeObjectURL(url);}m.transparent=true;}
  g.bones=[];g.computeFaceNormals();g.computeVertexNormals();const mesh=new THREE.SkinnedMesh(g,new THREE.MultiMaterial([m]));mesh.skeleton=this.human.skeleton;mesh.frustumCulled=false;mesh.renderOrder=r.meta.z_depth;this.mesh=mesh;this.add(mesh);this.updatePositions();return mesh;
 }
 updatePositions(){if(!this.visible||!this.mesh)return;const base=this.human.mesh.geometry.vertices,scale={x:1,y:1,z:1};for(const [axis,a,b,d] of this.record.meta.scales)scale[axis]=Math.abs(base[a][axis]-base[b][axis])/d;const o=this.record.meta.offsets;this.metadata.offsets=o.map(v=>[v[0]*scale.x,v[1]*scale.y,v[2]*scale.z]);return super.updatePositions();}
 dispose(){if(!this.mesh)return;this.mesh.geometry.dispose();for(const m of this.mesh.material.materials){m.map?.dispose();m.dispose();}}
}
