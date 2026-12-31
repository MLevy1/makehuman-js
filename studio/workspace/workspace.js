/* Studio Workspace v1 — shared, local-only file library and launcher.
 * Standalone classic script: no renderer or bundler dependencies.
 */
(() => {
'use strict';
const script=document.currentScript, studio=script.dataset.studio;
const base='/makehuman-js/', studios={
 character:['Character Studio',base,'file','load'],
 reference:['Reference Studio',base+'reference/','project','open'],
 colors:['Color & Material',base+'reference/colors/','project'],
 surface:['Surface Studio',base+'hair/','open'],
 hair:['Hair Studio',base+'groom/','open'],
 animation:['Animation Studio','/mesh2motion-app/studio/','file'],
 cinematic:['Cinematic Studio',base+'cinematic/','file']
};
if(!studios[studio])return;
const DB='ml1-studio-workspace-v1', PROJECT='ml1-studio-workspace-project-v1';
let dbPromise, activeProject='My project', dialog, body, note, title, launcher, generation=0;
try{activeProject=localStorage.getItem(PROJECT)||activeProject;}catch{}
const nativeClick=HTMLAnchorElement.prototype.click;
const getDB=()=>dbPromise||(dbPromise=new Promise((resolve,reject)=>{
 const q=indexedDB.open(DB,1);q.onupgradeneeded=()=>{const db=q.result;db.createObjectStore('files',{keyPath:'id'});db.createObjectStore('versions',{keyPath:'id'}).createIndex('fileId','fileId');};
 q.onsuccess=()=>{q.result.onversionchange=()=>{q.result.close();dbPromise=null;};resolve(q.result);};q.onerror=()=>{dbPromise=null;reject(q.error);};q.onblocked=()=>{dbPromise=null;reject(Error('Close other studio tabs and retry.'));};
}));
async function read(store,key){const db=await getDB();return new Promise((resolve,reject)=>{const q=db.transaction(store).objectStore(store).get(key);q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});}
async function all(store='files'){const db=await getDB();return new Promise((resolve,reject)=>{const q=db.transaction(store).objectStore(store).getAll();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});}
function key(project,name){return JSON.stringify([project,name.toLowerCase()]);}
function tidy(s){return String(s||'').trim().replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,140);}
function selectProject(p){activeProject=tidy(p)||'My project';try{localStorage.setItem(PROJECT,activeProject);}catch{}}
function suffix(name){return (name.match(/\.(?:hair\.json|workspace\.json|[^.]+)$/i)||[''])[0];}
function normalizeName(value,original){const n=tidy(value),ext=suffix(original);if(!n)throw Error('Enter a filename.');return ext&&!n.toLowerCase().endsWith(ext.toLowerCase())?n+ext:n;}
async function put(record,replace=false,renameFrom=null){
 const db=await getDB();return new Promise((resolve,reject)=>{
  const tx=db.transaction(['files','versions'],'readwrite'),files=tx.objectStore('files'),versions=tx.objectStore('versions');let reason;
  tx.oncomplete=()=>resolve(record);tx.onabort=tx.onerror=()=>reject(reason||tx.error||Error('Unable to save file'));
  const q=files.get(record.id);q.onsuccess=()=>{const old=q.result;if(old&&!replace){reason=Error('A file with that name already exists.');tx.abort();return;}
   if(old)versions.put({...old,id:old.id+'@'+Date.now()+'-'+Math.random().toString(36).slice(2),fileId:old.id});
   if(renameFrom&&renameFrom!==record.id){files.delete(renameFrom);const c=versions.index('fileId').openCursor(IDBKeyRange.only(renameFrom));c.onsuccess=()=>{const cursor=c.result;if(cursor){cursor.update({...cursor.value,fileId:record.id});cursor.continue();}};}
   files.put(record);
  };
 });
}
function compatible(r,id){const ext=r.name.toLowerCase(),kind=r.kind;if(id==='animation'||id==='cinematic')return ext.endsWith('.glb');if(!ext.endsWith('.json'))return false;
 if(id==='character')return kind==='character'||kind==='reference'||kind==='reference-character';
 if(id==='reference')return kind==='reference'||kind==='character'||kind==='reference-character';
 return kind===id;
}
function classify(name,owner){const s=name.toLowerCase();if(s.endsWith('.glb'))return 'glb';if(!s.endsWith('.json'))return 'export';
 if(owner==='reference'&&/character/.test(s)&&!/workspace/.test(s))return 'reference-character';
 if(owner==='colors'&&!/workspace/.test(s))return 'export';
 return owner;
}
function el(tag,text,cls){const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x;}
function btn(text,fn,cls){const x=el('button',text,cls);x.type='button';x.onclick=fn;return x;}
function msg(s,err=false){note.textContent=s;note.className=err?'sw-note sw-error':'sw-note';}
function setup(){
 if(dialog)return;
 const style=el('style');style.textContent=`
 .sw-host-header{flex-wrap:wrap!important;height:auto!important;min-height:44px!important;padding-top:5px!important;padding-bottom:5px!important}.sw-launch{font:600 13px system-ui!important;min-width:0!important;flex:none!important;padding:7px 9px!important;border:1px solid #517771!important;border-radius:7px!important;background:#28413e!important;color:#c9eee6!important;line-height:1.1!important;cursor:pointer!important}
 .sw-dialog{position:fixed!important;inset:0!important;margin:auto!important;width:min(660px,calc(100vw - 20px))!important;max-height:calc(100dvh - 26px)!important;box-sizing:border-box!important;padding:0!important;border:1px solid #495863!important;border-radius:13px!important;background:#20282f!important;color:#e9f0f3!important;font:14px/1.4 system-ui,sans-serif!important;overflow:auto!important;z-index:2147483647!important}
 .sw-dialog::backdrop{background:#080e14c9}.sw-dialog *{box-sizing:border-box}.sw-head{display:flex!important;align-items:center;justify-content:space-between;gap:10px;padding:14px 16px;border-bottom:1px solid #47535b;position:sticky;top:0;background:#20282f;z-index:1}.sw-head strong{font-size:17px}.sw-body{padding:14px 16px;display:grid;gap:12px}.sw-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.sw-row>*{min-width:0}.sw-grow{flex:1}.sw-dialog button,.sw-dialog a.sw-button{display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:8px 11px;background:#303c45;color:#edf4f7;border:1px solid #52616b;border-radius:7px;font:600 13px system-ui;text-decoration:none;cursor:pointer;white-space:normal}.sw-dialog .sw-primary{background:#83cbba;color:#102622;border-color:#83cbba}.sw-dialog input,.sw-dialog select{width:100%;min-height:42px;padding:8px 10px;background:#151c22;border:1px solid #53626b;border-radius:7px;color:#edf4f7;font:16px system-ui}.sw-dialog input[type=file]{display:none}.sw-label{display:grid;gap:5px;font-weight:600}.sw-note{color:#b6c7d1;padding:0 16px 12px;white-space:pre-wrap;overflow-wrap:anywhere}.sw-error{color:#ffc0ac}.sw-list{display:grid;gap:7px}.sw-item{padding:10px;border:1px solid #47535b;border-radius:8px;display:grid;gap:7px}.sw-item strong{overflow-wrap:anywhere}.sw-muted{color:#a9bbc7;font-size:12px}.sw-nav{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}.sw-nav a{justify-content:flex-start!important}.sw-current{color:#99dbce!important;border-color:#78ad9f!important}.sw-dialog h3{margin:3px 0;font:600 14px system-ui}.sw-dialog [hidden]{display:none!important}@media(max-width:540px){.sw-launch{font-size:12px!important;padding:7px 6px!important}.sw-dialog{width:calc(100vw - 12px)!important}.sw-body{padding:12px}.sw-nav a{font-size:12px!important}}
 `;document.head.append(style);
 dialog=el('dialog',undefined,'sw-dialog');dialog.setAttribute('aria-label','Studio workspace');
 const head=el('div',undefined,'sw-head');title=el('strong','Studio workspace');head.append(title,btn('Close',()=>dialog.close()));body=el('div',undefined,'sw-body');note=el('div',undefined,'sw-note');note.setAttribute('role','status');dialog.append(head,body,note);document.body.append(dialog);
 launcher=btn('Studios ▾',showLibrary,'sw-launch');launcher.setAttribute('aria-label','Studios and project file library');
 const header=document.querySelector('header');if(header){header.append(launcher);header.classList.add('sw-host-header');if(studio==='reference'){const dock=document.querySelector('#save-expanded');if(dock)dock.insertAdjacentElement('afterend',btn('Studios ▾',showLibrary,'sw-launch'));}}else{launcher.style.cssText='position:fixed;top:6px;right:6px;z-index:1000';document.body.append(launcher);}
}
function show(label){setup();generation++;title.textContent=label;body.replaceChildren();msg('');if(!dialog.open)dialog.showModal();return generation;}
function field(label,control){const x=el('label',undefined,'sw-label');x.append(el('span',label),control);return x;}
function fileSize(n){return n>=1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB';}
async function exportBlob(blob,name){
 if(typeof window.showSaveFilePicker==='function'){
  try{const h=await window.showSaveFilePicker({suggestedName:name});const w=await h.createWritable();await w.write(blob);await w.close();return true;}catch(e){if(e.name==='AbortError')return false;/* fall back to standard download */}
 }
 const a=el('a'),u=URL.createObjectURL(blob);a.href=u;a.download=name;a.dataset.swBypass='1';document.body.append(a);nativeClick.call(a);a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);return true;
}
async function offer(name,blob){
 if(!(blob instanceof Blob))blob=new Blob([blob]);
 setup();const kind=classify(name,studio),suggestionKeyFor=p=>'ml1-studio-save-name:'+studio+':'+p+':'+name.replace(/reference-workspace-\d{4}-\d{2}-\d{2}T[\d-]+/,'reference-workspace');show('Save / export file');
 const project=el('input');project.value=activeProject;project.setAttribute('list','sw-projects');
 const projects=el('datalist');projects.id='sw-projects';all().then(rs=>{for(const p of new Set([activeProject,...rs.map(r=>r.project)])){const o=el('option');o.value=p;projects.append(o);}}).catch(()=>{});
 const filename=el('input');filename.value=name;try{filename.value=localStorage.getItem(suggestionKeyFor(activeProject))||name;}catch{}filename.autocomplete='off';filename.spellcheck=false;
 body.append(field('Project (type a new name to create one)',project),projects,field('Filename',filename),el('div',fileSize(blob.size)+' · '+studios[studio][0],'sw-muted'));
 const row=el('div',undefined,'sw-row'),save=btn('Save to project',()=>saveFile(false),'sw-primary'),both=btn('Save & export',()=>saveFile(true)),only=btn('Export to Files only',async()=>{try{const n=normalizeName(filename.value,name);await exportBlob(blob,n);msg('Export requested · your browser controls the destination.');}catch(e){msg(e.message,true);}});
 row.append(save,both,only);body.append(row,el('div','Save replaces only with your permission. The previous copy is retained in version history. Export uses your browser’s file picker or download location.','sw-muted'));
 let busy=false;async function saveFile(andExport){if(busy)return;busy=true;save.disabled=both.disabled=true;try{
  const p=tidy(project.value)||'My project',n=normalizeName(filename.value,name),id=key(p,n),old=await read('files',id);
  if(old&&!confirm('Replace "'+n+'" in '+p+'? The previous version will be kept.'))return;
  await put({id,project:p,name:n,kind,studio,blob,modified:Date.now()},!!old);selectProject(p);try{localStorage.setItem(suggestionKeyFor(p),n);}catch{}
  msg('Saved locally · '+p+' / '+n);if(andExport){await exportBlob(blob,n);msg('Saved locally and export requested.');}
 }catch(e){msg('Save failed: '+e.message+' — you can still export the file.',true);}finally{busy=false;save.disabled=both.disabled=false;}}
}
async function openInStudio(r){
 const info=studios[studio];if(!compatible(r,studio))throw Error('This file type is not supported by the current studio.');
 const input=document.getElementById(info[2]);if(!input||input.disabled||(info[3]&&document.getElementById(info[3])?.disabled)||typeof input.onchange!=='function')throw Error('The editor is still loading. Try again when ready.');
 if(!confirm('Open "'+r.name+'"? This may replace the current unsaved editor state.'))return;
 const dt=new DataTransfer();dt.items.add(new File([r.blob],r.name,{type:r.blob.type||'application/octet-stream',lastModified:r.modified}));input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));selectProject(r.project);dialog.close();
}
async function history(r){
 const g=show('Version history · '+r.name);body.append(btn('Back to library',showLibrary));try{const list=(await all('versions')).filter(v=>v.fileId===r.id).sort((a,b)=>b.modified-a.modified);if(g!==generation)return;if(!list.length)body.append(el('p','No previous saved versions.','sw-muted'));for(const v of list){const row=el('div',undefined,'sw-item');row.append(el('strong',new Date(v.modified).toLocaleString()),el('span',fileSize(v.blob.size),'sw-muted'));const ops=el('div',undefined,'sw-row');ops.append(btn('Export',()=>exportBlob(v.blob,v.name)),btn('Restore',async()=>{if(!confirm('Restore this version? The current file will be kept in history.'))return;try{await put({...r,blob:v.blob,kind:v.kind,studio:v.studio,modified:Date.now()},true);showLibrary();}catch(e){msg(e.message,true);}}));row.append(ops);body.append(row);}}catch(e){msg(e.message,true);}
}
async function showLibrary(){
 try{activeProject=localStorage.getItem(PROJECT)||activeProject;}catch{}const g=show('Studios & project files');const nav=el('div',undefined,'sw-nav');for(const [id,[label,path]] of Object.entries(studios)){const a=el('a',label+(id===studio?' · here':' ↗'),'sw-button'+(id===studio?' sw-current':''));a.href=path;if(id!==studio){a.target='_blank';a.rel='noopener';}else{a.onclick=e=>{e.preventDefault();dialog.close();};}nav.append(a);}body.append(nav,el('h3','Project library'));
 const picker=el('select'),filter=el('input');filter.placeholder='Find a file…';filter.setAttribute('aria-label','Find a file');const files=el('div',undefined,'sw-list');
 const importInput=el('input');importInput.type='file';importInput.multiple=true;
 const row=el('div',undefined,'sw-row');row.append(btn('New project',()=>{const p=prompt('Project name',activeProject);if(p&&tidy(p)){selectProject(p);showLibrary();}}),btn('Import files',()=>importInput.click()),btn('Backup project',async()=>{try{const records=(await all()).filter(r=>r.project===activeProject);if(!records.length)throw Error('No files to back up.');const zip=await zipProject(records);await exportBlob(zip,tidy(activeProject)+'.zip');msg('Project backup exported.');}catch(e){msg(e.message,true);}}),importInput);
 body.append(field('Current project',picker),row,filter,files,el('div','Local to this browser/device. Export important work or back up projects before clearing website data.','sw-muted'));
 try{const records=await all();if(g!==generation)return;for(const p of [...new Set([activeProject,...records.map(r=>r.project)])].sort((a,b)=>a.localeCompare(b))){const opt=el('option',p);opt.value=p;picker.append(opt);}picker.value=activeProject;picker.onchange=()=>{selectProject(picker.value);render();};filter.oninput=render;
 function render(){files.replaceChildren();const shown=records.filter(r=>r.project===activeProject&&r.name.toLowerCase().includes(filter.value.toLowerCase())).sort((a,b)=>a.name.localeCompare(b.name));if(!shown.length)files.append(el('p','No files in this project yet. Use your studio’s existing Save or Export button.','sw-muted'));
 for(const r of shown){const item=el('div',undefined,'sw-item');item.append(el('strong',r.name),el('div',(studios[r.studio]?.[0]||'Imported')+' · '+fileSize(r.blob.size)+' · '+new Date(r.modified).toLocaleString(),'sw-muted'));const actions=el('div',undefined,'sw-row');
 if(compatible(r,studio))actions.append(btn('Open here',()=>openInStudio(r).catch(e=>msg(e.message,true)),'sw-primary'));
 const destinations=Object.entries(studios).filter(([id])=>id!==studio&&compatible(r,id));for(const [id,[label,path]] of destinations){const url=new URL(path,location.origin);url.searchParams.set('workspaceFile',r.id);const a=el('a','Open in '+label+' ↗','sw-button');a.href=url.href;a.target='_blank';a.rel='noopener';actions.append(a);}
 actions.append(btn('Export',()=>exportBlob(r.blob,r.name).catch(e=>msg(e.message,true))),btn('Rename',async()=>{const n=prompt('New filename',r.name);if(n===null)return;try{const name=normalizeName(n,r.name),id=key(r.project,name);await put({...r,id,name,modified:Date.now()},id===r.id,r.id);showLibrary();}catch(e){msg(e.message,true);}}),btn('History',()=>history(r)));item.append(actions);files.append(item);}
 }render();
 importInput.onchange=async()=>{try{for(const f of importInput.files){const id=key(activeProject,f.name),old=await read('files',id);if(old&&!confirm('Replace '+f.name+'?'))continue;let kind=classify(f.name,studio);if(f.name.toLowerCase().endsWith('.json')){try{const j=JSON.parse(await f.text()),fmt=String(j.format||'');if(fmt==='character-studio-1')kind='character';else if(fmt==='parametric-hair-1')kind='hair';else if(fmt.includes('reference-colors-workspace'))kind='colors';else if(fmt.includes('reference-material'))kind='export';else if(fmt.includes('reference')&&fmt.includes('workspace'))kind='reference';else if(fmt.includes('surface')||fmt==='hair-studio-1')kind='surface';}catch{}}
 await put({id,project:activeProject,name:f.name,kind,studio,blob:f,modified:Date.now()},!!old);}showLibrary();}catch(e){msg(e.message,true);}};
 }catch(e){msg('Library unavailable: '+e.message,true);}
}
// Uncompressed ZIP for portable project backups. No dependencies; only current files.
const crcTable=Uint32Array.from({length:256},(_,n)=>{let c=n;for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
async function crc(blob){let c=0xffffffff;const reader=blob.stream().getReader();while(true){const {done,value}=await reader.read();if(done)break;for(const b of value)c=crcTable[(c^b)&255]^(c>>>8);}return(c^0xffffffff)>>>0;}
async function zipProject(records){const enc=new TextEncoder(),parts=[],central=[];let offset=0,cs=0;
 for(const r of records){const name=enc.encode(r.name),size=r.blob.size;if(size>0xffffffff||offset+size>0xffffffff||records.length>65535)throw Error('Project is too large for a single ZIP backup.');const sum=await crc(r.blob);
  const h=new Uint8Array(30+name.length),v=new DataView(h.buffer);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint32(14,sum,true);v.setUint32(18,size,true);v.setUint32(22,size,true);v.setUint16(26,name.length,true);h.set(name,30);
  const c=new Uint8Array(46+name.length),w=new DataView(c.buffer);w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint16(8,0x800,true);w.setUint32(16,sum,true);w.setUint32(20,size,true);w.setUint32(24,size,true);w.setUint16(28,name.length,true);w.setUint32(42,offset,true);c.set(name,46);parts.push(h,r.blob);central.push(c);offset+=h.length+size;cs+=c.length;
 }
 if(offset+cs+22>0xffffffff)throw Error('ZIP backup exceeds 4 GB.');const e=new Uint8Array(22),v=new DataView(e.buffer);v.setUint32(0,0x06054b50,true);v.setUint16(8,records.length,true);v.setUint16(10,records.length,true);v.setUint32(12,cs,true);v.setUint32(16,offset,true);return new Blob([...parts,...central,e],{type:'application/zip'});
}
// Adapt the existing download actions without changing serializers. Only local
// blob/data download URLs are intercepted; all external links are untouched.
function isArtifact(a){return a instanceof HTMLAnchorElement&&!a.dataset.swBypass&&a.download&&/^(blob:|data:)/.test(a.href);}
async function capture(a){try{const resp=await fetch(a.href);if(!resp.ok)throw Error('Export unavailable');await offer(a.download,await resp.blob());}catch(e){a.dataset.swBypass='1';nativeClick.call(a);delete a.dataset.swBypass;}}
HTMLAnchorElement.prototype.click=function(){if(isArtifact(this)){capture(this);return;}return nativeClick.apply(this,arguments);};
document.addEventListener('click',e=>{const a=e.target.closest?.('a[download]');if(isArtifact(a)){e.preventDefault();capture(a);}},true);
window.StudioWorkspace={offer,showLibrary};
async function start(){setup();const params=new URLSearchParams(location.search),id=params.get('workspaceFile');if(id){try{const r=await read('files',id);if(r){selectProject(r.project);await showLibrary();msg('Transferred '+r.name+' · select Open here when the editor is ready.');}}catch(e){console.warn(e);}params.delete('workspaceFile');window.history.replaceState(null,'',location.pathname+(params.toString()?'?'+params.toString():'')+location.hash);}}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
