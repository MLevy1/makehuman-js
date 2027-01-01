import {FORMAT,openRecovery,readRecovery,photoBlob,viewKeys,blobDataUrl,readJournal,mergeRecovery,writeComparison,readComparison,clearComparison,newPhotoIdentity} from './reference/workspace-storage.js';
const $=id=>document.getElementById(id);
const title=k=>k.charAt(0).toUpperCase()+k.slice(1);
const limit=12, maxImage=16*1024*1024, maxWorkspace=70*1024*1024;
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export async function workspacePhotos(data){
 if(data?.format!==FORMAT||!data.views||typeof data.views!=='object')throw Error('Choose a Reference Studio workspace JSON, not a character project.');
 const photos=[];
 for(const key of viewKeys){
  const v=data.views[key];if(!v?.photo)continue;
  const name=title(key)+(v.name?' · '+String(v.name).slice(0,100):'');try{const src=await blobDataUrl(v.photo);photos.push({name,key,src,blob:await photoBlob(src),flip:!!v.flip,angle:Number.isFinite(v.angle)?clamp(v.angle,-180,180):0});}catch(e){photos.push({name,key,error:e.message});}
 }
 if(!photos.length)throw Error('No reference photographs in that workspace.');if(photos.every(p=>p.error))throw Error('Could not read stored photo data. Reopen the workspace file or reload the original photos.');
 return photos;
}
export async function portablePhotos(items){
 if(!Array.isArray(items)||items.length>limit)throw Error('Invalid character reference photos');
 return Promise.all(items.map(async p=>{const src=await blobDataUrl(p.photo);return {name:String(p.name||'Reference').slice(0,120),key:viewKeys.includes(p.key)?p.key:null,src,blob:await photoBlob(src),flip:!!p.flip,angle:Number.isFinite(p.angle)?clamp(p.angle,-180,180):0};}));
}
export async function exportPortablePhotos(photos){
 return Promise.all(photos.map(async ({name,key,blob,src,flip,angle})=>({name,key,photo:src||await blobDataUrl(blob),flip,angle})));
}
export async function latestReferenceWorkspace(){
 const db=await openRecovery();try{const base=await readRecovery(db);let journal=null;try{journal=readJournal(localStorage);}catch{}const data=mergeRecovery(base,journal);if(data)for(const v of Object.values(data.views))if(v.photo)try{v.photo=await blobDataUrl(v.photo);}catch{}return data;}finally{db.close();}
}
export function setupReferenceComparison({onVisible,onView,onChange}){
 const toggle=$('compare-toggle'),stage=$('compare-stage'),pane=$('compare-pane'),actions=$('compare-actions'),picker=$('compare-files'),select=$('compare-photo'),area=$('compare-image-area'),image=$('compare-image'),info=$('compare-status');
 let photos=[],index=0,zoom=1,dx=0,dy=0,angle=0,request=0,working=false,visible=false,setId=null;
 const pointers=new Map();
 function message(s){info.textContent=s;}
 function buttons(){
  const has=photos.length>0;select.disabled=!has;
  for(const id of ['compare-prev','compare-next','compare-minus','compare-plus','compare-fit','compare-rotate'])$(id).disabled=!has;
  $('compare-prev').disabled=photos.length<2;$('compare-next').disabled=photos.length<2;
  $('compare-match').disabled=!photos[index]?.key;
  $('compare-clear').disabled=(!has&&!setId)||working;$('compare-last').disabled=working;picker.disabled=working;
 }
 function draw(){const flip=photos[index]?.flip?-1:1;image.style.transform='translate('+dx+'px,'+dy+'px) rotate('+angle+'deg) scale('+zoom*flip+','+zoom+')';}
 function reset(){zoom=1;dx=dy=0;angle=photos[index]?.angle||0;draw();}
 function selectPhoto(i){
  index=clamp(i,0,Math.max(0,photos.length-1));select.value=String(index);pointers.clear();
  image.hidden=!photos.length;$('compare-empty').hidden=!!photos.length;
  if(photos.length){image.src=photos[index].src;image.alt=photos[index].name;}else image.removeAttribute('src');
  reset();buttons();
 }
 function list(next){
  photos=next;select.replaceChildren();
  if(!photos.length){const option=document.createElement('option');option.textContent='No references';select.append(option);}
  else photos.forEach((p,i)=>{const option=document.createElement('option');option.value=String(i);option.textContent=p.name;select.append(option);});
  selectPhoto(0);
 }
 function show(v){
  visible=v;pane.hidden=!v;actions.hidden=!v;stage.classList.toggle('comparing',v);document.querySelector('main').classList.toggle('reference-comparison',v);
  toggle.setAttribute('aria-expanded',String(v));toggle.textContent=v?'Hide references':'Compare references';info.hidden=!v;onVisible?.(v);
 }
 async function loadTask(fn){
  if(working)return;working=true;const id=++request;buttons();message('Loading references…');
  try{const result=await fn();if(id!==request)return;await install(result.photos,result.label,{requestId:id});}
  catch(e){if(id===request)message(e.message||'Unable to open references');}
  finally{if(id===request){working=false;buttons();}}
 }
 async function validate(p){
  if(p.error)throw Error(p.error);
  const src=p.src||await blobDataUrl(p.photo||p.blob);
  await new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>im.naturalWidth?resolve():reject(Error('Empty image'));im.onerror=()=>reject(Error('Cannot decode '+p.name));im.src=src;});
  return {...p,src};
 }
 async function install(items,label='References loaded',{persist=true,id=null,open=true,requestId=null}={}){
  const valid=[],failed=[];for(const p of items){try{valid.push(await validate(p));}catch(e){failed.push(p.name);console.error(e);}}
  if(requestId!==null&&requestId!==request)return;
  if(items.length&&!valid.length){show(true);throw Error('Unable to decode '+failed.join(', ')+'. Try opening the original photos or resend from Reference Studio v0.27.');}
  list(valid);setId=valid.length?(id||newPhotoIdentity()):null;if(open&&valid.length)show(true);buttons();
  if(failed.length)label+=' · '+failed.length+' unreadable photo(s): '+failed.join(', ');
  message(label);
  if(persist){const installedSetId=setId;try{const portable=valid.length?await exportPortablePhotos(valid):[];const db=await openRecovery();try{if(requestId!==null&&requestId!==request)return;if(valid.length)await writeComparison(db,{id:installedSetId,photos:portable});else await clearComparison(db);}finally{db.close();}}catch(e){if(requestId===null||requestId===request)message(label+' · local photo save unavailable; save project for backup');}}
  onChange?.();
 }
 async function restoreProject(j){
  if(Array.isArray(j.referencePhotos)){try{await install(await portablePhotos(j.referencePhotos),'Project reference photos restored');}catch(e){list([]);setId=j.referenceSetId||null;buttons();show(true);message(e.message);}return;}
  if(j.referenceSetId){
   try{const db=await openRecovery();let record;try{record=await readComparison(db);if(record?.photos)for(const p of record.photos)try{p.src=await blobDataUrl(p.photo||p.blob);}catch(e){p.error=e.message;}}finally{db.close();}
    if(record?.id===j.referenceSetId&&Array.isArray(record.photos)){await install(record.photos,'Project reference photos restored',{persist:false,id:record.id});return;}
   }catch(e){console.error(e);}
   list([]);setId=j.referenceSetId;buttons();show(true);message('Project reference photos unavailable. Reopen the saved project or workspace, or clear references.');return;
  }
  list([]);setId=null;show(false);
 }
 toggle.onclick=()=>show(!visible);
 $('compare-last').onclick=()=>loadTask(async()=>{const data=await latestReferenceWorkspace();if(!data)throw Error('No locally saved Reference Studio workspace. Open a saved workspace or photos.');const loaded=await workspacePhotos(data);return {photos:loaded,label:'Loaded last Reference Studio workspace · '+loaded.length+' photos'};});
 picker.onchange=()=>{const files=Array.from(picker.files||[]);picker.value='';if(!files.length)return;
  loadTask(async()=>{
   const json=files.filter(f=>/\.json$/i.test(f.name)||f.type==='application/json');
   if(json.length){if(files.length!==1)throw Error('Open one workspace JSON at a time.');if(json[0].size>maxWorkspace)throw Error('Workspace exceeds 70 MB.');const data=JSON.parse(await json[0].text());const items=data.format==='character-studio-1'?await portablePhotos(data.referencePhotos||[]):await workspacePhotos(data);if(!items.length)throw Error('No reference photographs in that project.');return {photos:items,label:'Loaded saved workspace · '+items.length+' photos'};}
   if(files.length>limit)throw Error('Choose up to '+limit+' photos at a time.');
   const items=[];for(const f of files){if(f.size>maxImage)throw Error(f.name+' exceeds 16 MB.');items.push({name:f.name.slice(0,120),key:null,blob:f,flip:false,angle:0});}
   return {photos:items,label:'Opened '+items.length+' local photo'+(items.length===1?'':'s')+' · character unchanged'};
  });
 };
 $('compare-clear').onclick=()=>loadTask(async()=>({photos:[],label:'References cleared'}));
 $('compare-match').onclick=()=>{if(photos[index]?.key)onView?.(photos[index].key);};
 select.onchange=()=>selectPhoto(Number(select.value));
 $('compare-prev').onclick=()=>selectPhoto((index-1+photos.length)%photos.length);
 $('compare-next').onclick=()=>selectPhoto((index+1)%photos.length);
 function zoomBy(f,x=area.clientWidth/2,y=area.clientHeight/2){const next=clamp(zoom*f,1,12),ratio=next/zoom;dx=(dx-(x-area.clientWidth/2))*ratio+(x-area.clientWidth/2);dy=(dy-(y-area.clientHeight/2))*ratio+(y-area.clientHeight/2);zoom=next;draw();}
 $('compare-minus').onclick=()=>zoomBy(1/1.3);$('compare-plus').onclick=()=>zoomBy(1.3);$('compare-fit').onclick=reset;$('compare-rotate').onclick=()=>{angle=(angle+90)%360;draw();};
 area.onpointerdown=e=>{if(!photos.length)return;area.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});};
 area.onpointermove=e=>{if(!pointers.has(e.pointerId))return;const old=[...pointers.values()],p=pointers.get(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});const next=[...pointers.values()];
  if(old.length===1){dx+=e.clientX-p.x;dy+=e.clientY-p.y;draw();}
  else if(old.length===2){const distance=v=>Math.hypot(v[0].x-v[1].x,v[0].y-v[1].y),r=area.getBoundingClientRect(),cx=(old[0].x+old[1].x)/2,cy=(old[0].y+old[1].y)/2;zoomBy(distance(next)/Math.max(1,distance(old)),cx-r.left,cy-r.top);dx+=(next[0].x+next[1].x)/2-cx;dy+=(next[0].y+next[1].y)/2-cy;draw();}
 };
 for(const evt of ['pointerup','pointercancel','lostpointercapture'])area.addEventListener(evt,e=>pointers.delete(e.pointerId));
 area.addEventListener('wheel',e=>{if(!photos.length)return;e.preventDefault();const r=area.getBoundingClientRect();zoomBy(Math.exp(-e.deltaY*.002),e.clientX-r.left,e.clientY-r.top);},{passive:false});
 list([]);
 return {resetForNewCharacter:()=>{request++;working=false;setId=null;list([]);show(false);message('References cleared');onChange?.();},restoreProject,openWorkspace:async data=>{const has=viewKeys.some(k=>data?.views?.[k]?.photo);try{await install(has?await workspacePhotos(data):[],'Reference workspace imported');return true;}catch(e){show(true);message(e.message);return false;}},snapshotId:()=>setId,exportPhotos:()=>{if(setId&&!photos.length)throw Error('Reference photos are unavailable; reopen the original workspace or clear references first.');return exportPortablePhotos(photos);}};
}

