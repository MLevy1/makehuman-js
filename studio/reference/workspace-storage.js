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
