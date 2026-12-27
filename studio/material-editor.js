import * as THREE from 'three';
import {normalizeMaterial,eyeEdited,editEyePixels} from './material-core.mjs';
import {transferReferencePixels,irisMask} from './reference-material.mjs';
const records=new WeakMap();
const mats=mesh=>mesh.material.materials||[mesh.material];
export function materialInfo(mesh){
 const r=records.get(mesh),original=r?.original||mats(mesh);
 const indices=r?.indices||mesh.geometry.faces.map(f=>f.materialIndex??0);
 return {names:original.map((m,i)=>m.name||'Material '+(i+1)),single:new Set(indices).size===1,defaultIndex:indices[0]??0};
}
export function restoreMaterials(mesh){
 const r=records.get(mesh);if(!r)return;
 if(mesh.material.materials)mesh.material.materials=r.original;else mesh.material=r.original[0];
 if(r.indices)mesh.geometry.faces.forEach((f,i)=>f.materialIndex=r.indices[i]);
 mesh.geometry.groupsNeedUpdate=true;mesh.geometry.elementsNeedUpdate=true;
 for(const m of r.clones)m.dispose();for(const t of r.textures)t.dispose();records.delete(mesh);
}
async function ready(t){
 for(let i=0;i<150;i++){const im=t?.image;if(im&&(im.naturalWidth||im.width)&&(im.naturalHeight||im.height)&&im.complete!==false)return im;await new Promise(r=>setTimeout(r,80));}
 throw Error('Material texture did not load');
}
async function editedMap(map,s,eye=false,color=null){
 const im=await ready(map),c=document.createElement('canvas');c.width=im.naturalWidth||im.width;c.height=im.naturalHeight||im.height;
 const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0);const data=ctx.getImageData(0,0,c.width,c.height);
 if(s.reference?.strength){if(color&&color.getHex()!==0xffffff){for(let i=0;i<data.data.length;i+=4){data.data[i]*=color.r;data.data[i+1]*=color.g;data.data[i+2]*=color.b;}}const mask=eye?(x,y)=>irisMask(x,y,c.width,c.height):null;transferReferencePixels(data.data,c.width,c.height,s.reference,{sampleMask:mask,applyMask:mask});}
 if(eye&&eyeEdited(s))editEyePixels(data.data,c.width,c.height,s);ctx.putImageData(data,0,0);const t=map.clone();t.image=c;t.needsUpdate=true;return t;
}
async function loadMap(record,path){
 const b=new Map(record.files).get(path);if(!b)throw Error('Missing material texture');
 const u=URL.createObjectURL(new Blob([b]));try{return await new Promise((resolve,reject)=>new THREE.TextureLoader().load(u,resolve,undefined,()=>reject(Error('Cannot decode material image'))));}finally{URL.revokeObjectURL(u);}
}
export function setFinish(m,s){
 if(s.roughness!==null){m.shininess=Math.min(500,Math.max(0,2/Math.max(.065,s.roughness)**2-2));m.userData={...m.userData,studioRoughness:s.roughness};}
 if(s.metallic!==null){m.specular?.setRGB(.08+s.metallic*.72,.08+s.metallic*.72,.08+s.metallic*.72);m.userData={...m.userData,studioMetallic:s.metallic};}
 m.needsUpdate=true;
}
export async function applyMaterials(mesh,raw,{eye=false,imported=null}={}){
 restoreMaterials(mesh);if(!raw)return;
 const s=normalizeMaterial(raw),original=mats(mesh).slice(),indices=mesh.geometry.faces.map(f=>f.materialIndex??0),single=new Set(indices).size===1;
 const index=single&&s.variant!==null&&s.variant<original.length?s.variant:null;
 const active=index!==null?[index]:[...new Set(indices)];
 const r={original,indices,clones:[],textures:[]};const next=original.slice();
 try{
  for(const i of active){const m=original[i]?.clone();if(!m)continue;r.clones.push(m);next[i]=m;
   if(imported){const d=imported.material;m.color.setRGB(...d.color);m.specular?.setRGB(...d.specular);m.shininess=d.shininess;m.opacity=d.opacity;m.transparent=d.transparent||d.opacity<1;m.alphaTest=m.transparent?.01:0;m.depthWrite=!m.transparent;m.map=null;m.alphaMap=null;m.normalMap=null;
    if(imported.texture){m.map=await loadMap(imported,imported.texture);r.textures.push(m.map);}
    if(imported.normalTexture){m.normalMap=await loadMap(imported,imported.normalTexture);r.textures.push(m.normalMap);}
   }
   if(s.reference?.strength&&eye&&imported)throw Error('Iris recipes require the bundled eye UV texture');
   if(m.map&&(s.reference?.strength||(eye&&!imported&&eyeEdited(s)))){m.map=await editedMap(m.map,s,eye,m.color);r.textures.push(m.map);if(s.reference?.strength)m.color.set(0xffffff);}
   else if(s.reference?.strength){if(eye)throw Error('Iris recipe needs a compatible eye texture');m.color.lerp(new THREE.Color(s.reference.baseHex),s.reference.strength/100);}
   if(s.tint)m.color.set(s.tint);
   if(s.opacity!==null){m.opacity=s.opacity;if(s.opacity<1){m.transparent=true;m.depthWrite=false;m.alphaTest=0;}}
   setFinish(m,s);
  }
  if(mesh.material.materials)mesh.material.materials=next;else mesh.material=next[0];
  if(index!==null)mesh.geometry.faces.forEach(f=>f.materialIndex=index);
  mesh.geometry.groupsNeedUpdate=true;mesh.geometry.elementsNeedUpdate=true;records.set(mesh,r);
 }catch(e){for(const m of r.clones)m.dispose();for(const t of r.textures)t.dispose();throw e;}
}

