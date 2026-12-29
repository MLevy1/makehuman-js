import {ENV,FAMILIES,linear,srgb,clamp,hex,center,robust,calibrate,correct,profiles,lum} from './core.mjs?v=14';
import {enrichProfiles,previewPixels} from './material-recipes.mjs?v=14';
import {solveLighting} from './joint-light.mjs?v=14';
import {REGIONS,LOCATIONS,skinPlan,synthesizeSkin} from './skin-synthesis.mjs?v=14';
import {skinZip,installSkin} from './skin-bridge.js?v=14';
let exemplars=[],joint=null,generated=null,skinRevision=0,skinBusy=false,maskCache=null;
const getJoint=()=>joint||(joint=solveLighting(state.photos));
const $=id=>document.getElementById(id),el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const option=(value,label=value)=>{const n=el('option',label);n.value=value;return n;};
const state={photos:[],active:null,prior:35,variation:100,linkSkin:true,skinBase:'@aligned',skinName:'Reference skin',skinStrength:100,skinRegional:100,skinOverrides:{}},cache=new Map();
let kind='subject',mode='sample',view='original',zoom=1,pan=[0,0],point=null,transform=null,drag=null,saveTimer,correctionCache=null;
const canvas=$('canvas'),ctx=canvas.getContext('2d'),stage=$('stage');
const current=()=>state.photos.find(p=>p.id===state.active);
const manual=()=>({strength:100,ev:0,temp:0,tint:0});
const id=()=>Math.random().toString(36).slice(2)+Date.now().toString(36);
const msg=t=>$('status').textContent=t;
Object.keys(ENV).forEach(k=>$('environment-type').append(option(k)));FAMILIES.forEach(k=>$('family').append(option(k)));$('environment-type').value='Concrete';
const defaultRegions=[...REGIONS.map(r=>r[1]),'Face','Forehead','Cheek','Neck','Chest','Back','Forearm','Hand','Thigh','Calf','Hair','Iris','Lips','Garment'];
LOCATIONS.forEach(([location])=>$('location').append(option(location)));
$('location').onchange=()=>{const v=$('location').value,found=LOCATIONS.find(r=>r[0]===v);if(found){$('family').value='Skin';$('region').value=found[1];$('subject-link').value=v;}showSampleTarget();};
$('family').onchange=()=>{if($('family').value!=='Skin'){$('location').value='';$('subject-link').value='';}$('location-field').hidden=$('family').value!=='Skin';};
function showSampleTarget(){const name=kind==='env'?$('environment-type').value:($('region').value.trim()||'Choose subject region below');const link=kind==='env'?$('pair').value.trim():$('subject-link').value.trim();$('sampling-target').textContent='Saving to: '+name+' · '+$('lighting').selectedOptions[0].textContent+(link?' · link: '+link:'');}
for(const id of ['region','subject-link','pair','lighting','environment-type','family','location'])$(id).addEventListener('input',showSampleTarget);
function setTab(k){kind=k;$('env-tab').classList.toggle('selected',k==='env');$('subject-tab').classList.toggle('selected',k!=='env');$('environment').hidden=k!=='env';$('subject').hidden=k==='env';showSampleTarget();}
$('env-tab').onclick=()=>setTab('env');$('subject-tab').onclick=()=>setTab('subject');$('known-enable').onchange=()=>$('known-field').hidden=!$('known-enable').checked;
function setMode(m){mode=m;$('sample-mode').classList.toggle('selected',m==='sample');$('pan-mode').classList.toggle('selected',m==='pan');}
$('sample-mode').onclick=()=>setMode('sample');$('pan-mode').onclick=()=>setMode('pan');
function setView(v){view=v;$('original').classList.toggle('selected',v==='original');$('corrected').classList.toggle('selected',v==='corrected');draw();}
$('original').onclick=()=>setView('original');$('corrected').onclick=()=>setView('corrected');
function loadImage(p){if(cache.has(p.id))return Promise.resolve(cache.get(p.id));return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>{const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;const cc=c.getContext('2d',{willReadFrequently:true});cc.drawImage(img,0,0);const entry={canvas:c,ctx:cc};cache.set(p.id,entry);resolve(entry)};img.onerror=reject;img.src=p.data;});}
async function decodeFile(file){const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file);});const temp=new Image();await new Promise((resolve,reject)=>{temp.onload=resolve;temp.onerror=reject;temp.src=data;});const c=document.createElement('canvas'),scale=Math.min(1,1800/Math.max(temp.naturalWidth,temp.naturalHeight));c.width=Math.max(1,Math.round(temp.naturalWidth*scale));c.height=Math.max(1,Math.round(temp.naturalHeight*scale));c.getContext('2d').drawImage(temp,0,0,c.width,c.height);return {id:id(),name:file.name,data:c.toDataURL('image/jpeg',.94),samples:[],manual:manual()};}
$('add').onclick=()=>$('files').click();
$('files').onchange=async e=>{let count=0;for(const f of e.target.files){try{msg('Loading '+f.name+'…');const p=await decodeFile(f);state.photos.push(p);await loadImage(p);state.active=p.id;count++}catch{msg('Could not read '+f.name+'; try a JPEG or PNG.')}}e.target.value='';if(count){activate(state.active);changed();msg(count+' photo'+(count===1?'':'s')+' added.');}};
function activate(pid){state.active=pid;zoom=1;pan=[0,0];point=null;correctionCache=null;loadImageIfNeeded();refresh();}
async function loadImageIfNeeded(){const p=current();if(p)try{await loadImage(p);draw()}catch{msg('Photo could not be decoded.');}}
$('remove-photo').onclick=()=>{const p=current();if(!p||!confirm('Remove this photo and its samples?'))return;state.photos=state.photos.filter(x=>x!==p);cache.delete(p.id);activate(state.photos[0]?.id||null);changed();};
function makeCorrection(p,src){const gain=getJoint().calibration(p,$('preview-light').value).gain;const key=p.id+'-'+gain.join(',');if(correctionCache?.key===key)return correctionCache.canvas;
 const c=document.createElement('canvas');c.width=src.canvas.width;c.height=src.canvas.height;const cc=c.getContext('2d'),data=src.ctx.getImageData(0,0,c.width,c.height),lut=gain.map(g=>Array.from({length:256},(_,i)=>Math.round(clamp(srgb(clamp(linear(i/255)*g)))*255)));for(let i=0;i<data.data.length;i+=4){for(let j=0;j<3;j++)data.data[i+j]=lut[j][data.data[i+j]];}cc.putImageData(data,0,0);correctionCache={key,canvas:c};return c;}
function draw(){const w=stage.clientWidth,h=stage.clientHeight,d=Math.min(devicePixelRatio||1,2);if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);}ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h);const p=current(),src=p&&cache.get(p.id);$('empty').hidden=!!p;if(!src){transform=null;return}
 const image=src.canvas,scale=Math.min(w/image.width,h/image.height)*zoom,iw=image.width*scale,ih=image.height*scale,x=(w-iw)/2+pan[0],y=(h-ih)/2+pan[1];transform={x,y,iw,ih};ctx.drawImage(view==='corrected'?makeCorrection(p,src):image,x,y,iw,ih);
 function ring(s,active=false){const cx=x+s.x*iw,cy=y+s.y*ih,r=s.radius*Math.min(iw,ih);ctx.lineWidth=active?3:2;ctx.strokeStyle=active?'#fff':s.kind==='env'?'#80d0bf':'#ffcb80';ctx.beginPath();ctx.arc(cx,cy,r,0,Math.PI*2);ctx.stroke();ctx.beginPath();ctx.moveTo(cx-5,cy);ctx.lineTo(cx+5,cy);ctx.moveTo(cx,cy-5);ctx.lineTo(cx,cy+5);ctx.stroke();}
 p.samples.forEach(s=>ring(s));if(point)ring({...point,radius:+$('radius').value/100},true);
}
new ResizeObserver(draw).observe(stage);
function changeZoom(f){zoom=clamp(zoom*f,1,12);if(zoom===1)pan=[0,0];draw();}
$('plus').onclick=()=>changeZoom(1.35);$('minus').onclick=()=>changeZoom(1/1.35);$('fit').onclick=()=>{zoom=1;pan=[0,0];draw();};canvas.addEventListener('wheel',e=>{e.preventDefault();changeZoom(Math.exp(-e.deltaY*.001));},{passive:false});
const pointers=new Map();let pinch=null;
function coord(e){const r=canvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];}
function place(pos){if(!transform)return;const x=(pos[0]-transform.x)/transform.iw,y=(pos[1]-transform.y)/transform.ih;if(x<0||x>1||y<0||y>1)return;point={x,y};previewSample();draw();}
canvas.onpointerdown=e=>{if(!current())return;canvas.setPointerCapture(e.pointerId);const pos=coord(e);pointers.set(e.pointerId,pos);if(pointers.size===2){const [a,b]=[...pointers.values()];pinch={dist:Math.hypot(a[0]-b[0],a[1]-b[1]),zoom,pan:[...pan],mid:[(a[0]+b[0])/2,(a[1]+b[1])/2]};drag=null;return;}drag={pos,pan:[...pan],m:mode};if(mode==='sample')place(pos);};
canvas.onpointermove=e=>{if(!pointers.has(e.pointerId))return;const pos=coord(e);pointers.set(e.pointerId,pos);if(pinch&&pointers.size>=2){const [a,b]=[...pointers.values()];zoom=clamp(pinch.zoom*Math.hypot(a[0]-b[0],a[1]-b[1])/Math.max(1,pinch.dist),1,12);pan=[pinch.pan[0]+(a[0]+b[0])/2-pinch.mid[0],pinch.pan[1]+(a[1]+b[1])/2-pinch.mid[1]];draw();return;}if(!drag)return;if(drag.m==='pan'){pan=[drag.pan[0]+pos[0]-drag.pos[0],drag.pan[1]+pos[1]-drag.pos[1]];draw();}else place(pos);};
canvas.onpointerup=canvas.onpointercancel=e=>{pointers.delete(e.pointerId);if(pointers.size<2)pinch=null;drag=null;};
function readPixels(){const src=cache.get(current()?.id);if(!point||!src)return [];const c=src.canvas,w=c.width,h=c.height,r=Math.max(2,+$('radius').value/100*Math.min(w,h)),cx=point.x*w,cy=point.y*h,x=Math.max(0,Math.floor(cx-r)),y=Math.max(0,Math.floor(cy-r)),sw=Math.min(w-x,Math.ceil(cx+r)-x),sh=Math.min(h-y,Math.ceil(cy+r)-y);if(sw<=0||sh<=0)return [];const data=src.ctx.getImageData(x,y,sw,sh).data,step=Math.max(1,Math.ceil(Math.sqrt(sw*sh/450))),out=[];for(let j=0;j<sh;j+=step)for(let i=0;i<sw;i+=step){if((x+i-cx)**2+(y+j-cy)**2>r*r)continue;const k=(j*sw+i)*4;out.push([linear(data[k]/255),linear(data[k+1]/255),linear(data[k+2]/255)]);}return out;}
function swatch(color){const n=el('span',null,'swatch');n.style.background=hex(color);return n;}
function previewSample(){showSampleTarget();const pixels=readPixels(),n=$('sample-preview');n.replaceChildren();if(pixels.length){const c=center(robust(pixels));n.append(swatch(c),el('span',hex(c)+' · '+pixels.length+' sampled pixels · raw median'));}else n.textContent='Tap a region to sample its colors.';$('commit-sample').disabled=!pixels.length;}
$('radius').oninput=()=>{$('radius-out').textContent=$('radius').value+'%';previewSample();draw();};
$('commit-sample').onclick=()=>{const p=current(),pixels=readPixels();if(!p||!pixels.length)return;const region=$('region').value.trim();if(kind==='subject'&&!region){$('region').focus();msg('Name the subject region first.');return;}const s={id:id(),kind,...point,radius:+$('radius').value/100,pixels,lighting:$('lighting').value,weight:+$('reliability').value};if(kind==='env')Object.assign(s,{type:$('environment-type').value,pair:$('pair').value.trim().toLowerCase(),known:$('known-enable').checked?$('known').value:null});else Object.assign(s,{family:$('family').value,region,anchor:$('subject-link').value.trim().slice(0,80)});p.samples.push(s);point=null;changed();};
function refreshPhotos(){const strip=$('photos');strip.replaceChildren();for(const p of state.photos){const b=el('button',null,'photo'+(p.id===state.active?' selected':''));const im=new Image();im.src=p.data;im.alt='';b.append(im,el('span',p.name));b.onclick=()=>{activate(p.id);changed(false)};strip.append(b);}$('remove-photo').disabled=!current();}
function showSamples(){const p=current(),list=$('samples');list.replaceChildren();$('sample-count').textContent=p?'('+p.samples.length+')':'';if(!p?.samples.length){list.append(el('p','No samples yet.','note'));return;}for(const s of p.samples){const c=center(robust(s.pixels)),row=el('div',null,'sample'),info=el('div'),label=el('div',s.kind==='env'?s.type:s.region+' · '+s.family);info.append(label,el('small',s.lighting+' · '+hex(c)+(s.pair||s.anchor?' · linked: '+(s.pair||s.anchor):'')));const del=el('button','Remove');del.onclick=()=>{p.samples=p.samples.filter(x=>x.id!==s.id);changed();};row.append(swatch(c),info,del);list.append(row);}}
function showCalibration(){const p=current();for(const k of ['strength','ev','temp','tint']){$(k).disabled=!p;$(k).value=p?.manual[k]??manual()[k];$(k+'-val').textContent=$(k).value+(k==='strength'?'%':k==='ev'?' EV':'');}const box=$('calibration-result');if(!p){$('joint-info').textContent='Add photos and linked samples to compare illumination.';box.textContent='Add environmental samples to estimate lighting.';return;}const j=getJoint(),c=j.calibration(p,$('preview-light').value);$('joint-info').textContent=j.anchors+' linked patch group(s) · '+(c.absolute?'reference-based exposure estimate (approximate)':c.linked?'relative lighting only; absolute tone unknown':'no shared lighting constraint for this group');box.textContent=(c.absoluteWeight>=1?'Stronger calibration':c.absoluteWeight>=.3?'Approximate calibration':c.weight>0&&!c.absoluteWeight?'Weak color clues only · exposure not estimated':c.weight>0?'Weak environmental clue':'No calibration for this lighting group')+' · RGB linear gains '+c.gain.map(g=>g.toFixed(2)).join(' / ');const pairs=$('pairs');pairs.replaceChildren();const seen=new Set();for(const s of p.samples.filter(s=>s.kind==='env'&&s.pair))for(const t of p.samples.filter(t=>t.kind==='env'&&t.pair===s.pair&&t.lighting!==s.lighting)){const key=[s.id,t.id].sort().join();if(seen.has(key))continue;seen.add(key);const a=center(robust(s.pixels)),b=center(robust(t.pixels)),r=lum(a)/Math.max(.001,lum(b));pairs.append(el('p',s.pair+': '+s.lighting+' / '+t.lighting+' brightness '+r.toFixed(2)+'×; RGB ratios '+a.map((x,i)=>(x/Math.max(.001,b[i])).toFixed(2)).join(' / ')));}if(!seen.size)pairs.textContent='Pair the same material in different light groups to compare relative illumination.';}
for(const k of ['strength','ev','temp','tint']){$(k).oninput=()=>{if(current()){current().manual[k]=+$(k).value;correctionCache=null;showCalibration();draw();scheduleProfiles();scheduleSave();}};}
$('reset-cal').onclick=()=>{if(current()){current().manual=manual();changed();}};$('preview-light').onchange=()=>{showCalibration();draw();};
function colorBar(palette){const bar=el('div',null,'bar');for(const s of palette){const n=el('span');n.style.flex=s.fraction;n.style.background=hex(s.color);n.title=hex(s.color)+' · '+Math.round(s.fraction*100)+'%';bar.append(n);}return bar;}
let latest=[],profileTimer;
const materialProfiles=()=>enrichProfiles(profiles(state.photos,state.prior,(p,g)=>getJoint().calibration(p,g)),state.variation,exemplars,state.linkSkin);
function showProfiles(updateSkin=true){
 latest=materialProfiles();if(updateSkin)showSkinPlan();const div=$('profiles');div.replaceChildren();$('export').disabled=!latest.length;$('prior-val').textContent=state.prior+'%';$('variation-val').textContent=state.variation+'%';
 if(!$('advanced-profiles').open)return;
 if(!latest.length){div.append(el('p','Add material samples to see a profile.','note'));return;}
 for(const p of latest){
  const block=el('div',null,'profile'),head=el('div',null,'row spread');head.append(el('h3',p.region+' · '+p.family),el('small',p.confidence));block.append(head,el('p',p.photos+' photo(s) · '+p.samples+' sample(s)','note'));
  const anchor=el('div',null,'base-anchor');anchor.append(swatch(p.baseColor),el('div','Estimated base tone · '+hex(p.baseColor)));block.append(anchor);
  const observed=el('details');observed.append(el('summary','Normalized photo observations'),colorBar(p.observed),el('p','Photo-derived colors; remaining lighting variation may be present.','note'));block.append(observed);
  block.append(el('h3','Material color recipe'),colorBar(p.fitted));
  for(const c of p.fitted){const r=el('div',null,'role-row'),label=el('div',c.role),value=el('small',hex(c.color)+' · '+Math.round(c.fraction*100)+'%');r.append(swatch(c.color),label,value);block.append(r);}
  block.append(el('p','Design coverage weights, not measured tissue or dye fractions.','note'));
  if(p.template){const d=el('details');d.append(el('summary','Matched stock texture: '+p.template.name),el('p','Actual stock diffuse-map chest patch, adapted to the estimated base tone.','note'),colorBar(p.template.adaptedPalette));block.append(d);}
  const texture=el('canvas',null,'material-preview');texture.width=250;texture.height=112;texture.setAttribute('aria-label','Procedural color field preview');const cx=texture.getContext('2d'),im=cx.createImageData(texture.width,texture.height);im.data.set(previewPixels(p,texture.width,texture.height));cx.putImageData(im,0,0);block.append(el('h3','Synthetic albedo preview'),texture);
  div.append(block);
 }
}
async function loadExemplars(){try{const r=await fetch('./skin-exemplars.json');if(!r.ok)throw Error('Unavailable');const data=await r.json();exemplars=Array.isArray(data.exemplars)?data.exemplars.filter(e=>Array.isArray(e.base)&&e.base.length===3&&Number.isFinite(e.spread)&&Array.isArray(e.palette)):[];$('template-status').textContent=exemplars.length?exemplars.length+' stock MakeHuman skin texture examples available.':'No stock texture examples; using procedural recipes.';}catch{$('template-status').textContent='Stock texture examples unavailable; using procedural recipes.';}populateSkinBases();showProfiles();}
$('advanced-profiles').ontoggle=()=>{if($('advanced-profiles').open)showProfiles(false);};
function scheduleProfiles(){clearTimeout(profileTimer);profileTimer=setTimeout(showProfiles,110);}
$('variation').oninput=()=>{state.variation=+$('variation').value;$('variation-val').textContent=state.variation+'%';scheduleProfiles();scheduleSave();};$('link-skin').onchange=()=>{state.linkSkin=$('link-skin').checked;scheduleProfiles();scheduleSave();};
$('prior').oninput=()=>{state.prior=+$('prior').value;$('prior-val').textContent=state.prior+'%';scheduleProfiles();scheduleSave();};
function refresh(){refreshPhotos();showSamples();showCalibration();previewSample();draw();showProfiles();const dl=$('regions');dl.replaceChildren();[...new Set([...defaultRegions,...state.photos.flatMap(p=>p.samples.filter(s=>s.kind==='subject').map(s=>s.region))])].forEach(v=>dl.append(option(v)));$('prior').value=state.prior;$('variation').value=state.variation;$('link-skin').checked=state.linkSkin;}
function changed(render=true){joint=null;correctionCache=null;if(render)refresh();scheduleSave();}
function download(name,obj){const url=URL.createObjectURL(new Blob([JSON.stringify(obj)],{type:'application/json'})),a=el('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$('save').onclick=()=>download('reference-colors.workspace.json',{format:'reference-colors-workspace',version:1,...state});
$('export').onclick=()=>{const data=materialProfiles();download('reference-material-profiles.json',{format:'reference-material-profiles',version:3,lightingMethod:'joint log-RGB fit of linked physical patches and environmental priors',colorSpace:'sRGB hex and linear RGB',priorStrength:state.prior,variation:state.variation,linkedSkin:state.linkSkin,method:'heuristic base-tone estimate; texture-informed procedural albedo color components',profiles:data.map(p=>({...p,baseHex:hex(p.baseColor),observed:p.observed.map(s=>({...s,hex:hex(s.color)})),fitted:p.fitted.map(s=>({...s,hex:hex(s.color)}))}))});};
$('open').onclick=()=>$('project').click();
function validate(o){return o?.format==='reference-colors-workspace'&&o.version===1&&Array.isArray(o.photos)&&o.photos.every(p=>typeof p.id==='string'&&typeof p.name==='string'&&typeof p.data==='string'&&/^data:image\/(jpeg|png|webp);base64,/.test(p.data)&&p.manual&&['strength','ev','temp','tint'].every(k=>Number.isFinite(p.manual[k]))&&Array.isArray(p.samples)&&p.samples.every(s=>['env','subject'].includes(s.kind)&&Number.isFinite(s.x)&&Number.isFinite(s.y)&&Number.isFinite(s.radius)&&Number.isFinite(s.weight)&&s.weight>0&&['sun','shade','diffuse'].includes(s.lighting)&&Array.isArray(s.pixels)&&s.pixels.length>0&&s.pixels.every(c=>Array.isArray(c)&&c.length===3&&c.every(v=>Number.isFinite(v)&&v>=0&&v<=1))&&(s.kind==='env'?Object.hasOwn(ENV,s.type)&&(!s.known||/^#[\da-f]{6}$/i.test(s.known)):FAMILIES.includes(s.family)&&typeof s.region==='string'&&s.region.trim())));}
async function restore(o){if(!validate(o))throw Error('Invalid color workspace');cache.clear();state.photos=o.photos;state.prior=clamp(Number(o.prior)||0,0,100);state.variation=Number.isFinite(o.variation)?clamp(o.variation,0,180):100;state.linkSkin=o.linkSkin!==false;state.skinBase=typeof o.skinBase==='string'?o.skinBase:'@aligned';state.skinName=typeof o.skinName==='string'?o.skinName.slice(0,64):'Reference skin';state.skinStrength=Number.isFinite(o.skinStrength)?clamp(o.skinStrength,0,100):100;state.skinRegional=Number.isFinite(o.skinRegional)?clamp(o.skinRegional,0,130):100;state.skinOverrides=o.skinOverrides&&typeof o.skinOverrides==='object'?o.skinOverrides:{};syncSkinFields();activate(state.photos.some(p=>p.id===o.active)?o.active:state.photos[0]?.id||null);changed();}
$('project').onchange=async e=>{try{const f=e.target.files[0];if(f){const o=JSON.parse(await f.text());if(!validate(o))throw Error('Invalid color workspace');if(!state.photos.length||confirm('Replace current color workspace?')){await restore(o);msg('Color workspace restored.');}}}catch(err){msg(err.message||'Could not open workspace.');}e.target.value='';};
function database(){return new Promise((res,rej)=>{const r=indexedDB.open('reference-color-workspace',1);r.onupgradeneeded=()=>r.result.createObjectStore('workspace');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});}
function scheduleSave(){clearTimeout(saveTimer);saveTimer=setTimeout(async()=>{try{const db=await database(),tx=db.transaction('workspace','readwrite');tx.objectStore('workspace').put({format:'reference-colors-workspace',version:1,...state},'active');tx.oncomplete=()=>db.close();tx.onerror=()=>{db.close();msg('Local recovery unavailable; save a workspace file.');};}catch{msg('Local recovery unavailable; save a workspace file.');}},400);}
async function recover(){try{const db=await database(),r=db.transaction('workspace').objectStore('workspace').get('active');const saved=await new Promise((res,rej)=>{r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});db.close();if(saved&&state.photos.length===0){await restore(saved);msg('Recovered local color workspace.');}}catch{msg('Local recovery unavailable; save a workspace file.');}}
function populateSkinBases(){
 const select=$('skin-base');select.replaceChildren(option('@aligned','Aligned default female skin'));
 for(const e of exemplars)if(typeof e.source==='string')select.append(option(e.source,e.name));
 if([...select.options].some(o=>o.value===state.skinBase))select.value=state.skinBase;
}
function syncSkinFields(){populateSkinBases();$('skin-name').value=state.skinName;$('skin-strength').value=state.skinStrength;$('skin-strength-val').textContent=state.skinStrength+'%';$('skin-regional').value=state.skinRegional;$('skin-regional-val').textContent=state.skinRegional+'%';}
function skinButtons(){for(const id of ['skin-png','skin-zip','skin-install','skin-surface'])$(id).disabled=skinBusy||!generated; $('generate-skin').disabled=skinBusy||!skinPlan(latest,state.skinOverrides,state.skinRegional);}
function invalidateSkin(){skinRevision++;generated=null;$('skin-preview').hidden=true;$('skin-status').textContent='Generate after reviewing the regional estimates.';skinButtons();}
function showSkinPlan(){
 const p=skinPlan(latest,state.skinOverrides,state.skinRegional);invalidateSkin();const box=$('skin-targets');box.replaceChildren();
 if(!p){$('skin-summary').textContent='Add skin samples to estimate a complexion.';$('skin-status').textContent='';return;}
 const observed=p.rows.filter(r=>r.measured).length;
 $('skin-summary').textContent=observed+' of '+REGIONS.length+' regional targets sampled. '+(p.shadeOnly?'All skin samples are in uncalibrated shade; complexion is uncertain.':p.unanchored?'No absolute color anchor; use estimates as a starting point.':'Lighting calibrated approximately.');
 if(p.unknown.length)$('skin-summary').textContent+=' Unmapped regions: '+p.unknown.join(', ')+'.';
 const global=el('div',null,'skin-global');global.append(swatch(p.global),el('div','Shared complexion · '+hex(p.global)));box.append(global);
 const d=el('details');d.open=true;d.append(el('summary','Regional estimates and edits'));
 for(const r of p.rows){const row=el('div',null,'target-row'),picker=el('input'),desc=el('div'),reset=el('button','Reset');picker.type='color';picker.value=hex(r.color||p.global);picker.setAttribute('aria-label',r.label+' target color');picker.title='Edit '+r.label;desc.append(el('div',r.label),el('small',r.color?r.status:'Native pigment preserved'));reset.disabled=!Object.hasOwn(state.skinOverrides,r.key);picker.onchange=()=>{const v=picker.value.match(/[0-9a-f]{2}/gi).map(x=>linear(parseInt(x,16)/255));state.skinOverrides[r.key]=v;showSkinPlan();scheduleSave();};reset.onclick=()=>{delete state.skinOverrides[r.key];showSkinPlan();scheduleSave();};row.append(picker,desc,reset);d.append(row);}
 box.append(d);
}
$('skin-name').oninput=()=>{state.skinName=$('skin-name').value;scheduleSave();};
$('skin-base').onchange=()=>{state.skinBase=$('skin-base').value;invalidateSkin();scheduleSave();};
$('skin-strength').oninput=()=>{state.skinStrength=+$('skin-strength').value;$('skin-strength-val').textContent=state.skinStrength+'%';invalidateSkin();scheduleSave();};
$('skin-regional').oninput=()=>{state.skinRegional=+$('skin-regional').value;$('skin-regional-val').textContent=state.skinRegional+'%';showSkinPlan();scheduleSave();};
$('reset-targets').onclick=()=>{state.skinOverrides={};showSkinPlan();scheduleSave();};
async function fetchMasks(){
 if(maskCache)return maskCache;
 const [meta,bin]=await Promise.all([fetch('./skin-masks-v14.json').then(r=>{if(!r.ok)throw Error('Skin masks unavailable');return r.json();}),fetch('./skin-masks-v14.bin').then(r=>{if(!r.ok)throw Error('Skin masks unavailable');return r.arrayBuffer();})]);
 const size=meta.size,n=size*size;if(!Number.isInteger(size)||size<64||size>1024||meta.regions.join('|')!==REGIONS.map(r=>r[0]).join('|')||bin.byteLength!==n*REGIONS.length)throw Error('Unexpected skin mask layout');
 return maskCache={size,masks:REGIONS.map((_,i)=>new Uint8Array(bin,n*i,n))};
}
const stockRoot=new URL('../../data/skins/',location.href);
async function sourceImage(base){
 let url;
 if(base==='@aligned'){
  const material=new URL('young_caucasian_female/aligned-v1.json',stockRoot),r=await fetch(material);if(!r.ok)throw Error('Aligned base texture unavailable');const data=await r.json();url=new URL(data.mapDiffuse,material);
 }else{if(!exemplars.some(e=>e.source===base))throw Error('Choose an available stock texture');url=new URL(base.split('/').map(encodeURIComponent).join('/'),stockRoot);}
 if(url.origin!==location.origin||!url.pathname.startsWith(stockRoot.pathname))throw Error('Invalid base texture path');
 return new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(Error('Could not load base skin'));im.src=url.href;});
}
const pause=()=>new Promise(r=>setTimeout(r,30));
$('generate-skin').onclick=async()=>{
 const p=skinPlan(latest,state.skinOverrides,state.skinRegional);if(!p||skinBusy)return;
 const revision=skinRevision,base=state.skinBase,strength=state.skinStrength/100;skinBusy=true;generated=null;skinButtons();$('skin-status').textContent='Loading anatomical masks and stock skin…';
 try{
  const [atlas,image]=await Promise.all([fetchMasks(),sourceImage(base)]);$('skin-status').textContent='Adapting skin colors while retaining texture detail…';await pause();
  const c=document.createElement('canvas');c.width=c.height=2048;const cx=c.getContext('2d',{willReadFrequently:true});cx.drawImage(image,0,0,2048,2048);const data=cx.getImageData(0,0,2048,2048);data.data.set(synthesizeSkin(data.data,2048,2048,atlas.masks,atlas.size,p,strength));cx.putImageData(data,0,0);
  const blob=await new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('PNG creation failed')),'image/png'));
  if(revision!==skinRevision){$('skin-status').textContent='Samples or settings changed. Generate again.';return;}
  const preview=$('skin-preview');preview.width=preview.height=512;preview.getContext('2d').drawImage(c,0,0,512,512);preview.hidden=false;generated={blob,bytes:new Uint8Array(await blob.arrayBuffer())};$('skin-status').textContent='2048 × 2048 skin ready. Open Surface Studio for a 3D preview.';
 }catch(e){$('skin-status').textContent=e.message||'Skin generation failed';}finally{skinBusy=false;skinButtons();}
};
function downloadBlob(name,blob){const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),15000);}
const skinName=()=>state.skinName.trim()||'Reference skin',skinFileName=()=>skinName().replace(/[^a-zA-Z0-9_-]+/g,'-')||'reference-skin';
$('skin-png').onclick=()=>{if(generated)downloadBlob(skinFileName()+'.png',generated.blob);};
$('skin-zip').onclick=()=>{if(generated)downloadBlob(skinFileName()+'.zip',skinZip(skinName(),generated.bytes));};
async function installGenerated(open){if(!generated||skinBusy)return;skinBusy=true;skinButtons();try{const installed=await installSkin(skinName(),generated.bytes);$('skin-status').textContent='Installed '+installed.name+' · Character Studio → Appearance → Skin. Reset existing skin grade and body-hair overlay to avoid double application.';if(open){sessionStorage.setItem('reference-skin-handoff-v1',JSON.stringify(installed));location.href='../../hair/?referenceSkin=1';}}catch(e){$('skin-status').textContent=e.message||'Installation failed; export ZIP instead.';}finally{skinBusy=false;skinButtons();}}
$('skin-install').onclick=()=>installGenerated(false);$('skin-surface').onclick=()=>installGenerated(true);
setTab('subject');syncSkinFields();refresh();recover();loadExemplars();

