// One local recovery slot; no photo or workspace data leaves this browser.
const DB='makehuman-reference-workspace',STORE='recovery',KEY='current';
export const FORMAT='reference-studio-1';
export function openRecovery(indexedDB=globalThis.indexedDB){
 return new Promise((resolve,reject)=>{
  if(!indexedDB){reject(Error('Local storage unavailable'));return;}
  const req=indexedDB.open(DB,1);
  req.onupgradeneeded=()=>req.result.createObjectStore(STORE);
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('Local recovery storage blocked'));
 });
}
function transaction(db,mode,op){
 return new Promise((resolve,reject)=>{
  try{const tx=db.transaction(STORE,mode),req=op(tx.objectStore(STORE));let result;
   req.onsuccess=()=>{result=req.result;};tx.oncomplete=()=>resolve(result);tx.onabort=tx.onerror=()=>reject(tx.error||req.error||Error('Local storage operation failed'));
  }catch(e){reject(e);}
 });
}
export const readRecovery=db=>transaction(db,'readonly',s=>s.get(KEY));
export const writeRecovery=(db,data)=>transaction(db,'readwrite',s=>s.put(data,KEY));
export const clearRecovery=db=>transaction(db,'readwrite',s=>s.delete(KEY));
export const viewKeys=['front','side','back'];
export const finite=(n,fallback,min=-1e6,max=1e6)=>typeof n==='number'&&Number.isFinite(n)?Math.max(min,Math.min(max,n)):fallback;
export function normalizePoint(p){return p&&Number.isFinite(p.x)&&Number.isFinite(p.y)?{x:p.x,y:p.y}:null;}
const poseKey=p=>p.joint+'|'+p.label;
export function encodePose(rig,pose=[]){return Object.fromEntries((rig?.params||[]).map((p,i)=>[poseKey(p),finite(pose[i],0,p.min,p.max)]));}
export function decodePose(rig,saved){return (rig?.params||[]).map(p=>finite(saved?.[poseKey(p)],0,p.min,p.max));}
export function parseProject(data){
 if(!data||typeof data!=='object')throw Error('Invalid project');
 const workspace=data.format===FORMAT,shape=workspace?data.character:data;
 if(shape?.format!=='character-studio-1'||!shape.modifiers||typeof shape.modifiers!=='object'||Array.isArray(shape.modifiers)||!Object.values(shape.modifiers).some(Number.isFinite))throw Error('Choose a Reference Studio workspace or Character Studio JSON, not an OBJ or projection image.');
 if(workspace&&(!data.views||typeof data.views!=='object'))throw Error('Workspace is missing its reference views');
 return {workspace,shape,data};
}
export function blobDataUrl(blob){return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.readAsDataURL(blob);});}
export async function photoBlob(value){
 if(value instanceof Blob){if(!value.type.startsWith('image/')||value.size>16*1024*1024)throw Error('Unsupported reference image');return value;}
 if(typeof value==='string'&&/^data:image\/(jpeg|png|webp);base64,/.test(value)&&value.length<23*1024*1024)return (await fetch(value)).blob();
 throw Error('Invalid embedded reference photo');
}


// A synchronous, photo-free journal protects edits made just before a reload.
// Photos remain in IndexedDB; only join the journal to matching photo identities.
export const JOURNAL_KEY='makehuman-reference-journal-v1';
export const photoIdentity=v=>!v?.photo?'':typeof v.photoId==='string'&&v.photoId?v.photoId:'legacy:'+JSON.stringify([v.name||'',v.photo.size??v.photo.length,v.photo.type||'']);
export const newPhotoIdentity=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
export function writeJournal(storage,data){
 const views=Object.fromEntries(viewKeys.map(k=>{const v=data.views[k]||{};return [k,{...v,photo:null,photoId:photoIdentity(v)}];}));
 storage.setItem(JOURNAL_KEY,JSON.stringify({...data,views}));
}
export function readJournal(storage){
 const raw=storage.getItem(JOURNAL_KEY);if(!raw)return null;
 const data=JSON.parse(raw);if(!parseProject(data).workspace||!Number.isFinite(data.recoveryRevision)||!viewKeys.every(k=>data.views[k]&&typeof data.views[k].photoId==='string'&&data.views[k].photo===null))throw Error('Invalid recovery journal');
 return data;
}
export function clearJournal(storage){storage.removeItem(JOURNAL_KEY);}
export function mergeRecovery(base,journal){
 if(!journal||journal.recoveryRevision<(base?.recoveryRevision||0))return base;
 const views={};
 for(const k of viewKeys){
  const v=journal.views[k]||{},saved=base?.views?.[k];
  // Never attach an old photograph to a new image's landmarks. If a photo
  // import did not finish persisting, keep the last complete workspace.
  if(v.photoId&&(!saved?.photo||v.photoId!==photoIdentity(saved)))return base;
  views[k]={...v,photo:v.photoId?saved.photo:null};
 }
 return {...journal,views};
}

// Independent slots: passing a character must not overwrite reference recovery.
const HANDOFF='character-handoff',COMPARISON='character-comparison';
export const writeCharacterHandoff=(db,data)=>transaction(db,'readwrite',s=>s.put(data,HANDOFF));
export const readCharacterHandoff=db=>transaction(db,'readonly',s=>s.get(HANDOFF));
export const clearCharacterHandoff=db=>transaction(db,'readwrite',s=>s.delete(HANDOFF));
export const writeComparison=(db,data)=>transaction(db,'readwrite',s=>s.put(data,COMPARISON));
export const readComparison=db=>transaction(db,'readonly',s=>s.get(COMPARISON));
export const clearComparison=db=>transaction(db,'readwrite',s=>s.delete(COMPARISON));
