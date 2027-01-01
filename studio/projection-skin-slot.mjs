import {checkedProjectionMesh} from './projection-mesh.mjs';
import {checkedDirectFit} from './projection-geometry.mjs';
// Generated reference skins keep a stable asset identity across rebakes.
// Other imported materials and unrelated skin names are never replaced.
const normalize=s=>String(s??'').trim().replace(/[_\s]+/g,' ').toLowerCase();
const leaf=p=>String(p??'').split('/').pop()?.toLowerCase();
export const skinSlug=name=>String(name||'Reference skin').trim().replace(/[^a-zA-Z0-9_-]+/g,'-').slice(0,64)||'reference-skin';
export function projectionReplacement(records,incoming,preferredId=null){
 const key=normalize(incoming.name),source=leaf(incoming.source);
 const matches=Array.from(records).filter(r=>r.kind==='skin'&&normalize(r.name)===key&&(r.hasReferenceShape||r.referenceShape||r.projectionSlot||leaf(r.source)===source));
 return matches.find(r=>r.id===preferredId)||matches.filter(r=>r.projectionSlot).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0)||a.id.localeCompare(b.id))[0]||matches.sort((a,b)=>a.id.localeCompare(b.id))[0]||null;
}
export function versionedSkinName(name,records){
 const slug=skinSlug(name),used=new Set(Array.from(records).filter(r=>r.kind==='skin').map(r=>normalize(r.name)));
 if(!used.has(normalize(slug)))return slug;
 for(let i=2;i<10000;i++){const suffix='-v'+i,candidate=slug.slice(0,64-suffix.length)+suffix;if(!used.has(normalize(candidate)))return candidate;}
 throw Error('Too many skin versions; choose a different name.');
}
const idPattern=/^[a-f0-9]{24}$/;
export function restoreProjectionManifest(record,manifest,stableId){
 if(record.kind!=='skin'||manifest?.format!=='character-studio-projection-1'||manifest.id!==stableId||!idPattern.test(stableId)||manifest.contentId!==record.id||typeof manifest.projectionSlot!=='string'||!manifest.projectionSlot||manifest.projectionSlot.length>100)return false;
 let directFit,mesh;try{directFit=checkedDirectFit(manifest.referenceDirectFit);mesh=checkedProjectionMesh(manifest.referenceMesh);}catch{return false;}
 if(directFit&&(!manifest.referenceShape||typeof manifest.referenceShape!=='object'||Array.isArray(manifest.referenceShape)||Object.keys(manifest.referenceShape).length>1500))return false;
 record.contentId=record.id;record.id=stableId;record.projectionSlot=manifest.projectionSlot;record.updatedAt=Number.isFinite(manifest.updatedAt)?manifest.updatedAt:0;
 if(typeof manifest.name==='string'&&manifest.name.trim())record.name=manifest.name.trim().slice(0,120);
 if(typeof manifest.originalName==='string'&&manifest.originalName.trim())record.originalName=manifest.originalName.trim().slice(0,120);
 if(manifest.referenceShape&&typeof manifest.referenceShape==='object'&&!Array.isArray(manifest.referenceShape)&&Object.keys(manifest.referenceShape).length<=1500)record.referenceShape=Object.fromEntries(Object.entries(manifest.referenceShape).filter(([k,v])=>k.length<200&&Number.isFinite(v)));
 if(directFit)record.referenceDirectFit=directFit;if(mesh)record.referenceMesh=mesh;
 return true;
}
