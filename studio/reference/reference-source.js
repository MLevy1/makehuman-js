import * as THREE from 'three';
import {Human} from '../../src/js/human/human.js';
import resources from 'makehuman-data/public/data/resources.json';
import {buildModifierCatalog,groupModifiers,categoryLabel} from '../modifier-catalog.js';
import {buildSymmetryPairs,applySymmetricModifier} from '../symmetry.js';
import {getBodyIndices,measureMesh,metric,imperial} from '../measurements.js';
import {ALIGNED_SKIN} from '../skin-alignment.mjs';
import {defaultBodyHair} from '../body-hair.js';
import {W,H,FLOOR,HEAD,pixelsPerDM,containPhoto,calibratedPhoto,toPhoto,toCanvas,validHeightPoints,landmarkDeltaCm} from './calibration.js';

const $=id=>document.getElementById(id);
const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;};
const titles={front:'Front',side:'Side',back:'Back'};
const cameraViews={front:[0,0,1],side:[1,0,0],back:[0,0,-1],right:[-1,0,0],top:[0,1,0],bottom:[0,-1,0]};
const marks=[['shoulder','Shoulder',8274],['waist','Waist',4121],['hip','Hip',4341],['knee','Knee',11230],['ankle','Ankle',11460]];
const presets={Female:[0,ALIGNED_SKIN],Neutral:[.5,'default.json'],Male:[1,'young_caucasian_male/young_caucasian_male.json']};
const usual=[
 ['macrodetails/Gender','Base gender'],['macrodetails/Age','Adult age'],['macrodetails-universal/Weight','Weight'],['macrodetails-universal/Muscle','Muscle'],['macrodetails-height/Height','Height morph'],['macrodetails-proportions/BodyProportions','Proportions'],
 ['torso/torso-scale-horiz-decr|incr','Torso width'],['torso/torso-scale-depth-decr|incr','Torso depth'],['torso/torso-scale-vert-decr|incr','Torso length'],['hip/hip-scale-horiz-decr|incr','Hip width'],['hip/hip-scale-depth-decr|incr','Hip depth'],['hip/hip-scale-vert-decr|incr','Hip height'],['measure/measure-shoulder-decrease|increase','Shoulder length'],['measure/measure-waist-decrease|increase','Waist'],['measure/measure-underbust-decrease|increase','Underbust'],['breast/BreastSize','Breast fullness'],['breast/BreastFirmness','Breast firmness'],['buttocks/buttocks-volume-decr|incr','Buttocks volume'],['measure/measure-hips-decrease|increase','Hip circumference'],['legs/legs-upperlegheight-decr|incr','Upper leg length'],['legs/legs-lowerlegheight-decr|incr','Lower leg length'],['armslegs/r-upperarm-scale-vert-decr|incr','Upper arm length'],['armslegs/r-lowerarm-scale-vert-decr|incr','Forearm length'],['armslegs/r-upperleg-skinny|fat','Thigh fullness'],['armslegs/r-lowerleg-skinny|fat','Calf fullness']
];
let human,scene,renderer,camera,body=[],bounds,measurements={},catalog=[],pairs=new Map(),active='front',layout='all',display='overlay',tab='calibrate',targetHeight=170,skin=ALIGNED_SKIN,linked=true,loaded=false,busy=false,pending=false,dirtyMesh=false,controlCache=[],fitMode='quick',filter='';
const refs=Object.fromEntries(Object.keys(titles).map(key=>[key,{key,img:null,name:'',head:null,floor:null,dx:0,dy:0,zoom:1,angle:0,flip:false,marks:{},stage:null}]));
function status(s){$('status').textContent=s;}
function setBusy(v){busy=v;for(const id of ['open','save','match'])$(id).disabled=!loaded||v;document.querySelectorAll('#panel button,#panel input,#panel select').forEach(e=>e.disabled=v);}
function download(name,content,type){const blob=content instanceof Blob?content:new Blob([content],{type});const url=URL.createObjectURL(blob);const a=make('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),15000);}
function png(canvas,name){return new Promise((resolve,reject)=>canvas.toBlob(blob=>{if(!blob){reject(Error('PNG encoding failed'));return;}download(name,blob);resolve();},'image/png'));}
function heightValue(){const n=Number($('height').value);return Number.isFinite(n)&&n>=100&&n<=230?n:null;}
function transform(r){return r.head&&r.floor?calibratedPhoto(r,targetHeight):containPhoto(r.img.width,r.img.height);}
function ctxText(ctx,text,x,y,color='#c2d5df'){ctx.fillStyle=color;ctx.font='12px system-ui';ctx.fillText(text,x,y);}
function guide(ctx,y,name,color='#779aa5'){ctx.strokeStyle=color;ctx.setLineDash([5,5]);ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();ctx.setLineDash([]);if(name)ctxText(ctx,name,8,y-4,color);}
function markPoint(ctx,p,label,color='#e2b976'){ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(p.x,p.y,4,0,Math.PI*2);ctx.stroke();if(label)ctxText(ctx,label,p.x+8,p.y-6,color);}
function imagePoint(e,cv){
 const rect=cv.getBoundingClientRect(),s=Math.min(rect.width/W,rect.height/H);
 return {x:(e.clientX-rect.left-(rect.width-W*s)/2)/s,y:(e.clientY-rect.top-(rect.height-H*s)/2)/s};
}
function clearRef(r){Object.assign(r,{img:null,name:'',head:null,floor:null,dx:0,dy:0,zoom:1,angle:0,flip:false,marks:{},stage:null});updateView(r);renderPanel();queue();}
function setActive(key){active=key;for(const r of Object.values(refs))r.card.classList.toggle('active',r.key===key);if(tab==='calibrate')renderPanel();}
function setLayout(value){layout=value;$('views').classList.toggle('single',value!=='all');for(const r of Object.values(refs))r.card.hidden=value!=='all'&&r.key!==value;document.querySelectorAll('[data-layout]').forEach(b=>b.classList.toggle('selected',b.dataset.layout===value));if(value!=='all')setActive(value);queue();}
function startCal(r){if(!r.img)return;r.head=null;r.floor=null;r.stage='head';r.marks={};Object.assign(r,{dx:0,dy:0,zoom:1,angle:0,flip:false});active=r.key;tab='calibrate';setLayout(r.key);setTab('calibrate');updateView(r);queue();}
async function loadPhoto(r,file){
 if(!file)return;const url=URL.createObjectURL(file);
 try{const image=new Image();image.src=url;await image.decode();if(!image.naturalWidth)throw Error('Empty image');
 // Downsample very large photos locally to bound memory on mobile.
 const dest=document.createElement('canvas'),s=Math.min(1,2400/Math.max(image.naturalWidth,image.naturalHeight));dest.width=Math.max(1,Math.round(image.naturalWidth*s));dest.height=Math.max(1,Math.round(image.naturalHeight*s));dest.getContext('2d').drawImage(image,0,0,dest.width,dest.height);
 r.img=dest;r.name=file.name;startCal(r);status('Photo loaded locally');
 }catch(e){status('Image could not be opened: '+e.message);}finally{URL.revokeObjectURL(url);}
}
function clickCanvas(r,e){
 if(active!==r.key){setActive(r.key);if(!r.stage)return;}
 if(!r.img||!r.stage)return;const p=imagePoint(e,r.cv),src=toPhoto(p,transform(r));if(src.x<0||src.y<0||src.x>r.img.width||src.y>r.img.height)return;
 if(r.stage==='head'){r.head=src;r.stage='floor';}
 else if(r.stage==='floor'){if(!validHeightPoints(r.head,src)){status('Floor must be below the crown');return;}r.floor=src;r.stage=null;status('Reference calibrated');}
 else{r.marks[r.stage]=src;r.stage=null;status('Landmark recorded');}
 updateView(r);renderPanel();queue();
}
function updateView(r){
 r.info.textContent=!r.img?'No photo':r.stage==='head'?'Tap crown':r.stage==='floor'?'Tap floor':r.stage?'Tap '+r.stage:r.floor?'Calibrated':r.name;
 r.cal.disabled=!r.img;
 $('calibration-summary').textContent=Object.values(refs).filter(x=>x.floor).length+' / 3 calibrated · common scale';
}
function makeViews(){
 for(const r of Object.values(refs)){const card=make('article','view'),head=make('div','view-head'),title=make('strong','',titles[r.key]),importBtn=make('button','','Load photo'),input=make('input');input.type='file';input.accept='image/*';input.hidden=true;importBtn.setAttribute('aria-label','Load '+titles[r.key]+' photo');importBtn.onclick=()=>input.click();input.onchange=()=>{const f=input.files[0];input.value='';loadPhoto(r,f);};head.append(title,importBtn,input);
 const wrap=make('div','view-canvas-wrap'),cv=make('canvas');cv.width=W;cv.height=H;cv.setAttribute('aria-label',titles[r.key]+' reference and mesh canvas');cv.addEventListener('click',e=>clickCanvas(r,e));wrap.append(cv);
 const foot=make('div','view-foot'),info=make('span','','No photo'),cal=make('button','','Calibrate');cal.disabled=true;cal.onclick=()=>startCal(r);foot.append(info,cal);card.append(head,wrap,foot);$('views').append(card);Object.assign(r,{card,cv,info,cal});}
 setActive('front');
}
function calcBounds(){
 const v=human.mesh.geometry.vertices;
 let minY=Infinity,maxY=-Infinity,minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
 for(const i of body){const p=v[i];minY=Math.min(minY,p.y);maxY=Math.max(maxY,p.y);minX=Math.min(minX,p.x);maxX=Math.max(maxX,p.x);minZ=Math.min(minZ,p.z);maxZ=Math.max(maxZ,p.z);}
 bounds={minY,maxY,minX,maxX,minZ,maxZ};
 measurements=measureMesh(v,body,human.mesh.geometry);
 $('mesh-height').textContent=metric(measurements.height)+' / '+imperial(measurements.height);
 const delta=measurements.height-targetHeight;$('height-delta').textContent=(delta>=0?'+':'')+delta.toFixed(1)+' cm vs reference';
 for(const e of document.querySelectorAll('[data-measure]'))e.textContent=metric(measurements[e.dataset.measure]);
}
function meshY(id){return FLOOR-(human.mesh.geometry.vertices[id].y-bounds.minY)*pixelsPerDM(targetHeight);}
function meshRender(which,ppm=pixelsPerDM(targetHeight),floor=FLOOR){
 const {minY,maxY,minZ,maxZ}=bounds,bottom=minY+human.position.y;
 const cx=human.position.x,cy=bottom+(floor-H/2)/ppm,cz=human.position.z;
 camera.left=-W/(2*ppm);camera.right=W/(2*ppm);camera.top=H/(2*ppm);camera.bottom=-H/(2*ppm);camera.updateProjectionMatrix();
 const dir=cameraViews[which];
 if(which==='top'||which==='bottom'){
  const mid=(minY+maxY)/2+human.position.y,z=(minZ+maxZ)/2+cz;
  camera.up.set(0,0,which==='top'?-1:1);camera.position.set(cx,mid+dir[1]*70,z);camera.lookAt(new THREE.Vector3(cx,mid,z));
 }else{
  camera.up.set(0,1,0);camera.position.set(cx+dir[0]*70,cy,cz+dir[2]*70);camera.lookAt(new THREE.Vector3(cx,cy,cz));
 }
 renderer.render(scene,camera);
 human.onAfterRender();
 return renderer.domElement;
}
function drawRef(r){
 const ctx=r.cv.getContext('2d');ctx.fillStyle='#202630';ctx.fillRect(0,0,W,H);
 const isCal=!!r.stage&&['head','floor'].includes(r.stage),showPhoto=r.img&&(display!=='model'||isCal||r.stage);
 if(showPhoto){const t=transform(r);ctx.save();ctx.translate(t.x,t.y);ctx.rotate(t.angle);ctx.scale(t.s*t.sign,t.s);ctx.drawImage(r.img,-t.anchorX,-t.anchorY);ctx.restore();}
 if(loaded&&bounds&&!isCal&&(display!=='photo'||!r.img)){
  const alpha=r.img&&display==='overlay'?Number($('opacity').value)/100:1;ctx.globalAlpha=alpha;ctx.drawImage(meshRender(r.key),0,0);ctx.globalAlpha=1;
 }
 if($('guides').checked&&!isCal){guide(ctx,HEAD,'Crown target');guide(ctx,FLOOR,'Floor');ctx.strokeStyle='#80a69d55';ctx.beginPath();ctx.moveTo(W/2,0);ctx.lineTo(W/2,H);ctx.stroke();if(loaded&&bounds&&display!=='photo')for(const [key,label,id] of marks)guide(ctx,meshY(id),label,'#80d0bf99');}
 if(showPhoto){const t=transform(r);if(r.head)markPoint(ctx,toCanvas(r.head,t),'Crown');if(r.floor)markPoint(ctx,toCanvas(r.floor,t),'Floor');for(const [k,p] of Object.entries(r.marks))markPoint(ctx,toCanvas(p,t),marks.find(m=>m[0]===k)?.[1]);}
 if(r.stage){ctx.fillStyle='#111a22df';ctx.fillRect(7,7,W-14,30);ctxText(ctx,r.stage==='head'?'Tap the top of the head':r.stage==='floor'?'Tap the ground under the feet':'Tap the '+r.stage+' landmark',15,27,'#f4e1ba');}
}
function flush(){
 if(!loaded&&!human?.targets?.targetData)return;
 if(dirtyMesh){human.targets.lastBake=0;human.onBeforeRender();dirtyMesh=false;calcBounds();syncControls();}
 for(const r of Object.values(refs))if(!r.card.hidden)drawRef(r);
 if(tab==='calibrate')updateMarkDeltas();
}
function queue(mesh=false){dirtyMesh=dirtyMesh||mesh;if(!pending){pending=true;requestAnimationFrame(()=>{pending=false;try{flush();}catch(e){console.error(e);status('Preview error');}});}}
function syncControls(){for(const {m,input,out} of controlCache){input.value=m.getValue();out.textContent=m.getValue().toFixed(2);}}
function labeledRange(parent,label,min,max,step,value,onChange,format=v=>Number(v).toFixed(2)){
 const row=make('div','slider'),top=make('label','',label),out=make('output','',format(value)),input=make('input');input.type='range';input.min=min;input.max=max;input.step=step;input.value=value;input.setAttribute('aria-label',label);top.append(out);row.append(top,input);parent.append(row);input.oninput=()=>{const n=Number(input.value);out.textContent=format(n);onChange(n);};return row;
}
function button(parent,label,fn,cls=''){const b=make('button',cls,label);b.onclick=fn;parent.append(b);return b;}
function viewSelect(parent){const row=make('div','row');for(const [key,label] of Object.entries(titles))button(row,label,()=>setActive(key),active===key?'selected':'');parent.append(row);}
function renderCalibration(panel){
 panel.append(make('h2','','Reference alignment'),make('p','note','Choose a view, load a photo, then tap the crown and floor. Use actual height for scale. Photos stay in this browser session and are not included in exported files. Reloading clears them.'));
 viewSelect(panel);const r=refs[active];
 if(!r.img){panel.append(make('p','note','Load a '+titles[active].toLowerCase()+' photo to begin. Use similar poses and full-body images where possible.'));return;}
 const card=make('div','card');card.append(make('strong','',r.floor?'Calibrated reference':r.stage==='floor'?'Tap the floor beneath the feet':'Calibrate the crown and floor'));
 const row=make('div','row');button(row,'Calibrate again',()=>startCal(r));button(row,'Remove photo',()=>clearRef(r));card.append(row);panel.append(card);
 if(!r.floor)return;
 panel.append(make('h3','','Photo registration'));
 labeledRange(panel,'Horizontal offset',-200,200,1,r.dx,v=>{r.dx=v;queue();},v=>Math.round(v)+' px');
 labeledRange(panel,'Vertical offset',-150,150,1,r.dy,v=>{r.dy=v;queue();},v=>Math.round(v)+' px');
 labeledRange(panel,'Rotation',-25,25,.1,r.angle,v=>{r.angle=v;queue();},v=>v.toFixed(1)+'°');
 labeledRange(panel,'Scale trim',.75,1.25,.005,r.zoom,v=>{r.zoom=v;queue();},v=>Math.round(v*100)+'%');
 const tools=make('div','row');button(tools,r.flip?'Unmirror photo':'Mirror photo',()=>{r.flip=!r.flip;renderPanel();queue();});button(tools,'Reset alignment',()=>{Object.assign(r,{dx:0,dy:0,angle:0,zoom:1,flip:false});renderPanel();queue();});panel.append(tools);
 panel.append(make('h3','','Optional landmarks'),make('p','note','Record visible joint or contour heights. Differences are approximate vertical offsets, not automated fitting targets.'));
 const marksBox=make('div','marks');for(const [k,label] of marks){const b=button(marksBox,(r.marks[k]?'✓ ':'')+label,()=>{r.stage=k;setLayout(r.key);updateView(r);renderPanel();queue();},r.stage===k?'selected':'');b.dataset.mark=k;}panel.append(marksBox);
 const delta=make('div','card');delta.id='mark-deltas';panel.append(delta);button(panel,'Clear landmarks',()=>{r.marks={};r.stage=null;updateView(r);renderPanel();queue();});updateMarkDeltas();
}
function updateMarkDeltas(){const box=$('mark-deltas');if(!box||!loaded||!bounds)return;const r=refs[active];box.replaceChildren();for(const [k,label,id] of marks){if(!r.marks[k])continue;const p=toCanvas(r.marks[k],transform(r)),d=landmarkDeltaCm(p.y,meshY(id),targetHeight);box.append(make('div','note',label+': mesh '+Math.abs(d).toFixed(1)+' cm '+(d>0?'lower':'higher')));}if(!box.children.length)box.append(make('div','note','No landmarks recorded.'));}
function modifierSlider(parent,{mod,label}){
 const m=human.modifiers.children[mod];if(!m)return;
 const row=make('div','slider'),top=make('label','',label),out=make('output','',m.getValue().toFixed(2)),reset=make('button','','Reset'),input=make('input');input.type='range';input.min=m.min;input.max=m.max;input.step=(m.max-m.min)/200;input.value=m.getValue();input.setAttribute('aria-label',label);row.dataset.mod=mod;top.append(out,reset);row.append(top,input);parent.append(row);controlCache.push({m,input,out});
 function apply(v,reset=false){applySymmetricModifier(human.modifiers.children,pairs,mod,v,linked,reset);queue(true);}
 input.oninput=()=>{out.textContent=Number(input.value).toFixed(2);apply(Number(input.value));};reset.onclick=()=>{apply(m.defaultValue,true);};
}
function renderFit(panel){
 panel.append(make('h2','','Shape adjustments'),make('p','note','Adjust the same mesh against every reference. Start with height and frame, then refine contours. The photographic overlays do not change the mesh.'));
 const preset=make('div','row');for(const [name,[g,s]] of Object.entries(presets))button(preset,name,()=>{if(!confirm('Reset shape to the '+name.toLowerCase()+' preset? Photos are retained.'))return;human.modifiers.reset();human.modifiers.children['macrodetails/Gender'].setValue(g);skin=s;queue(true);renderPanel();});panel.append(preset);
 const m=make('div','metric-grid');for(const [key,label] of [['height','Height'],['bust-circ','Chest / bust'],['underbust-circ','Underbust'],['waist-circ','Waist'],['hips-circ','Hips'],['frontchest-dist','Chest width']]){const c=make('div','metric');const v=make('strong','',metric(measurements[key]));v.dataset.measure=key;c.append(make('span','',label),v);m.append(c);}panel.append(m);
 const controls=make('div','row');button(controls,'Symmetry: '+(linked?'On':'Off'),()=>{linked=!linked;renderPanel();},linked?'selected':'');button(controls,fitMode==='quick'?'All sliders':'Quick sliders',()=>{fitMode=fitMode==='quick'?'all':'quick';filter='';renderPanel();});panel.append(controls);
 const search=make('input');search.type='search';search.placeholder='Find any modifier…';search.value=filter;search.setAttribute('aria-label','Find modifier');panel.append(search);
 const list=make('div');panel.append(list);
 function listUpdate(){list.replaceChildren();controlCache=[];if(fitMode==='quick'&&!filter){usual.forEach(([mod,label])=>modifierSlider(list,{mod,label}));return;}
 const q=filter.toLowerCase().trim();const entries=catalog.filter(d=>!q||(d.label+' '+d.mod+' '+d.group).toLowerCase().includes(q));for(const g of groupModifiers(entries)){const det=make('details','group');det.open=!!q;det.append(make('summary','',categoryLabel(g.category)+' / '+g.label+' ('+g.entries.length+')'));g.entries.forEach(d=>modifierSlider(det,d));list.append(det);}if(!entries.length)list.append(make('p','note','No matching modifiers.'));}
 search.oninput=()=>{filter=search.value;listUpdate();};listUpdate();
}
function renderExport(panel){
 panel.append(make('h2','','Export fitted character'),make('p','note','All exported geometry and projections come from a single generic mesh. Imported photos, calibration marks and filenames are not included.'));
 const row=make('div','export-actions');button(row,'Save Character Studio project',saveProject,'primary');button(row,'Export base mesh OBJ',()=>{flush();download('reference-base.obj',human.io.toObj(false),'text/plain');status('OBJ saved');});button(row,'Export six-view orthographic sheet',exportSheet);panel.append(row);
 panel.append(make('p','note','Open the saved JSON in Character Studio to refine appearance, clothing and layers. The orthographic sheet uses the exact same scale in all six views, including top and bottom.'));
 const a=make('a','','Open Character Studio');a.href='../';panel.append(a);
}
function setTab(t){tab=t;document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('selected',b.dataset.tab===t));renderPanel();queue();}
function renderPanel(){const p=$('panel');p.replaceChildren();controlCache=[];if(!loaded){p.append(make('p','note','Loading shared mesh…'));return;}if(tab==='calibrate')renderCalibration(p);else if(tab==='fit')renderFit(p);else renderExport(p);}
function saveProject(){if(!loaded||busy)return;flush();download('reference-character.json',JSON.stringify({format:'character-studio-1',symmetry:linked,skin,pose:'',hairColor:null,bodyHair:defaultBodyHair(),proxies:[],layers:[],modifiers:human.modifiers.exportConfig()},null,2),'application/json');status('Character saved');}
async function exportSheet(){
 if(!loaded||busy)return;setBusy(true);try{flush();const sheet=make('canvas');sheet.width=W*3;sheet.height=(H+32)*2+44;const ctx=sheet.getContext('2d');ctx.fillStyle='#202630';ctx.fillRect(0,0,sheet.width,sheet.height);
 const scale=Math.min((H-86)/(bounds.maxY-bounds.minY),(W-42)/(bounds.maxX-bounds.minX),(W-42)/(bounds.maxZ-bounds.minZ));
 const views=[['front','FRONT'],['side','SIDE (left-facing)'],['back','BACK'],['right','OTHER SIDE'],['top','TOP'],['bottom','BOTTOM']];
 for(const [i,[key,label]] of views.entries()){const x=(i%3)*W,y=Math.floor(i/3)*(H+32);ctx.drawImage(meshRender(key,scale,H-46),x,y,W,H);ctx.fillStyle='#d5e9e5';ctx.font='18px system-ui';ctx.textAlign='center';ctx.fillText(label,x+W/2,y+H+23);}
 ctx.textAlign='left';ctx.font='17px system-ui';ctx.fillStyle='#b4c7ce';ctx.fillText('Model height '+metric(measurements.height)+'  ·  Orthographic  ·  Same scale across all views',18,sheet.height-14);
 ctx.strokeStyle='#80d0bf';ctx.lineWidth=2;const bar=scale*2;ctx.beginPath();ctx.moveTo(sheet.width-bar-30,sheet.height-20);ctx.lineTo(sheet.width-30,sheet.height-20);ctx.stroke();ctx.textAlign='right';ctx.fillText('20 cm',sheet.width-bar-40,sheet.height-14);
 await png(sheet,'orthographic-projections.png');status('Projection sheet saved');
 }catch(e){status('Export failed: '+e.message);}finally{setBusy(false);queue();}}
async function matchHeight(){
 if(!loaded||busy)return;const value=heightValue();if(value===null){status('Enter 100–230 cm');return;}targetHeight=value;setBusy(true);status('Matching height…');await new Promise(r=>setTimeout(r,25));
 try{const m=human.modifiers.children['macrodetails-height/Height'];let lo=m.min,hi=m.max,best=m.getValue(),error=Infinity;
  for(let i=0;i<16;i++){const v=i===0?lo:i===1?hi:(lo+hi)/2;m.setValue(v);human.targets.lastBake=0;human.onBeforeRender();calcBounds();const diff=measurements.height-targetHeight;if(Math.abs(diff)<error){error=Math.abs(diff);best=v;}if(i>=2){if(diff<0)lo=v;else hi=v;if(error<.06)break;}await new Promise(r=>setTimeout(r,0));}
  m.setValue(best);dirtyMesh=true;flush();status(error<.15?'Height matched':'Closest available height');
 }catch(e){console.error(e);status('Height fitting failed');}finally{setBusy(false);}}
function initUI(){
 makeViews();document.querySelectorAll('[data-layout]').forEach(b=>b.onclick=()=>setLayout(b.dataset.layout));document.querySelectorAll('[data-display]').forEach(b=>b.onclick=()=>{display=b.dataset.display;document.querySelectorAll('[data-display]').forEach(x=>x.classList.toggle('selected',x===b));queue();});document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>setTab(b.dataset.tab));
 $('opacity').oninput=()=>queue();$('guides').onchange=()=>queue();$('height').onchange=()=>{const v=heightValue();if(v===null){$('height').value=targetHeight;status('Height must be 100–230 cm');return;}targetHeight=v;calcBounds();queue();};
 $('match').onclick=matchHeight;$('save').onclick=saveProject;$('open').onclick=()=>$('project').click();$('project').onchange=async()=>{const f=$('project').files[0];$('project').value='';if(!f||busy)return;try{const j=JSON.parse(await f.text());if(j.format!=='character-studio-1'||!j.modifiers||typeof j.modifiers!=='object')throw Error('Not a Character Studio project');if(j.proxies?.length&&!confirm('Only the shape and skin selection will be imported; attachments are not included in Reference Studio. Continue?'))return;human.modifiers.reset();for(const [k,v] of Object.entries(j.modifiers)){const m=human.modifiers.children[k];if(m&&Number.isFinite(v))m.setValue(Math.max(m.min,Math.min(m.max,v)));}linked=j.symmetry!==false;skin=(j.skin===ALIGNED_SKIN||resources.skins.includes(j.skin))?j.skin:ALIGNED_SKIN;dirtyMesh=true;flush();status('Shape opened');renderPanel();}catch(e){status('Open failed: '+e.message);}};
 $('retry').onclick=()=>location.reload();renderPanel();
}
async function start(){
 initUI();scene=new THREE.Scene();camera=new THREE.OrthographicCamera(-5,5,6,-6,.1,200);scene.add(new THREE.HemisphereLight(0xffffff,0x7b8491,.78));for(const [x,y,z,int] of [[12,18,25,.64],[-18,8,-10,.38],[0,20,-18,.42]]){const l=new THREE.DirectionalLight(0xffffff,int);l.position.set(x,y,z);scene.add(l);}
 renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});renderer.setSize(W,H,false);renderer.setClearColor(0x000000,0);
 human=new Human({...resources,baseUrl:'../data/'});scene.add(human);await human.loadModel();const old=human.mesh.material.materials[0];human.mesh.material.materials[0]=new THREE.MeshPhongMaterial({color:0xb5c8ce,shininess:12,skinning:true,side:THREE.DoubleSide});human.mesh.material.materials[0].name=old.name;human.setPose();body=getBodyIndices(human.mesh.geometry);human.mesh.geometry.computeBoundingBox();calcBounds();meshRender('front');
 $('loading-title').textContent='Loading morph library';await human.loadTargets();human.modifiers.reset();human.modifiers.children['macrodetails/Gender'].setValue(0);catalog=buildModifierCatalog(human.modifiers.children);pairs=buildSymmetryPairs(human.modifiers.children);loaded=true;dirtyMesh=true;$('loading').hidden=true;setBusy(false);renderPanel();status('Ready');flush();
}
start().catch(e=>{console.error(e);$('loading-title').textContent='Unable to start: '+e.message;$('loading').querySelector('.spinner').hidden=true;$('retry').hidden=false;status('Loading failed');});
