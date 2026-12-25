import * as THREE from 'three';
import { Human } from '../src/js/human/human.js';
import resources from 'makehuman-data/public/data/resources.json';
import modeling from 'makehuman-data/src/json/sliders/modeling_sliders.json';
import {groups as measureGroups,getBodyIndices,measureMesh,metric,imperial,heightImperial} from './measurements.js';
import {estimateProfile,profileDisplay} from './character-profile.js';
import {hairSwatches,validHairColor,recolorHair} from './hair-color.js';
import {estimateBraSize} from './bra-sizing.js';
import {modifierFor,fitMeasurements,fitTolerance} from './measurement-fit.js';

const $ = id => document.getElementById(id);
const make = (tag, cls, text) => { const e=document.createElement(tag); if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e; };
const title = s => String(s).replace(/\.json$/,'').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
const categories=[['Macro modelling','Body'],['Face','Face'],['Torso','Torso'],['Arms and Legs','Limbs'],['Gender','Details'],['appearance','Appearance'],['pose','Pose'],['measurements','Measure']];
let human, renderer, scene, camera, current='Macro modelling', loaded=false, busy=false, skin=resources.defaultSkin, pose='', focus='body', theta=0, phi=0, radius=40, cy=10, bodyHeight=16, centerY=10, activeControls=[];
const assets = resources.proxies.filter(p=>!p.startsWith('genitals/'));
const viewport=$('viewport');
const commonAssets=['eyes/Low-Poly/Low-Poly.json','eyebrows/eyebrow010/eyebrow010.json'];
const presets={
 female:{gender:0,skin:'young_caucasian_female/young_caucasian_female.json',assets:['clothes/female_casualsuit01/female_casualsuit01.json','hair/bob02/bob02.json',...commonAssets]},
 neutral:{gender:.5,skin:'default.json',assets:['clothes/male_casualsuit01/male_casualsuit01.json','hair/short01/short01.json',...commonAssets]},
 male:{gender:1,skin:'young_caucasian_male/young_caucasian_male.json',assets:['clothes/male_casualsuit01/male_casualsuit01.json','hair/short01/short01.json',...commonAssets]}
};
let bodyIndices=[], measurements={}, profile={}, lastMeasurementBake;
let hairColor=null, measureUnits='in';
const fitState={targets:{},baseline:{},last:{},notice:'',missed:[],advanced:false,allowBuild:true,keepFullness:false};
function clearFitState(){Object.assign(fitState,{targets:{},baseline:{},last:{},notice:'',missed:[],advanced:false,allowBuild:true,keepFullness:false});}
function restoreFitValues(values){for(const [k,v] of Object.entries(values)){const m=human.modifiers.children[k];if(m)m.setValue(Math.max(m.min,Math.min(m.max,v)));}flush();sync();if(Object.hasOwn(values,'macrodetails-height/Height'))fit(focus);}
function hasEntries(o){return Object.keys(o).length>0;}
function fitSettingsFromProject(data){
 clearFitState();if(!data||typeof data!=='object')return;
 const validTargets=new Set(['height',...measureGroups.flatMap(([,rows])=>rows.map(([k])=>k))]);
 for(const [k,v] of Object.entries(data.targets||{}))if(validTargets.has(k)&&Number.isFinite(v)&&v>0&&v<=25400)fitState.targets[k]=v;
 for(const [k,v] of Object.entries(data.baseline||{})){const m=human.modifiers.children[k];if(m&&Number.isFinite(v)&&v>=m.min&&v<=m.max)fitState.baseline[k]=v;}
 if(typeof data.allowBuild==='boolean')fitState.allowBuild=data.allowBuild;
 if(typeof data.keepFullness==='boolean')fitState.keepFullness=data.keepFullness;
}

function refreshMeasurements(force=false){
 if(!human?.mesh||!bodyIndices.length)return;
 const bake=human.targets.lastmorphTargetInfluences;
 if(!force&&lastMeasurementBake===bake)return;
 lastMeasurementBake=bake;
 measurements=measureMesh(human.mesh.geometry.vertices,bodyIndices,human.mesh.geometry);
 profile=estimateProfile(human.factors,measurements);
 const height=$('height-readout');height.hidden=false;height.textContent=metric(measurements.height)+' · '+heightImperial(measurements.height);
 updateMeasurementLabels();
}
function updateMeasurementLabels(){
 document.querySelectorAll('[data-measure]').forEach(e=>{
  const key=e.dataset.measure,n=measurements[key];
  e.textContent=e.dataset.units==='fit-current'?(measureUnits==='in'?imperial(n):metric(n)):e.dataset.units==='decimal-in'?imperial(n):e.dataset.units==='imperial'?(key==='height'?heightImperial(n):imperial(n)):metric(n);
 });
 const femaleAdult=human?.factors?.getGender()<.5&&human.factors.getAgeYears()>=18;
 const bra=femaleAdult?estimateBraSize(measurements['bust-circ'],measurements['underbust-circ']):null;
 document.querySelectorAll('[data-bra-size]').forEach(e=>{e.textContent=bra||'—';e.closest('.bra-sizing').hidden=!femaleAdult;});
 document.querySelectorAll('[data-profile]').forEach(e=>{e.textContent=profileDisplay(e.dataset.profile,profile,e.dataset.alt==='true');});
 const notice=document.getElementById('profile-note');if(notice)notice.textContent=profile.adult===false?'Age comes from the age morph. Weight and body-fat estimates are unavailable below age 20.':'Age follows the age morph; weight projects MakeHuman’s weight factor at the measured height. Body fat is a rough adult height/waist estimate, not measured tissue composition.';
}
function braReadout(parent){
 const row=make('div','bra-sizing');
 const label=make('span','metric-label','Est. bra size (US)');const val=make('strong','bra-value');val.dataset.braSize='true';
 const inline=make('div','bra-size-line');inline.append(label,val);row.append(inline,make('small','metric-alt','Approximate garment size; varies by brand.'));
 parent.append(row);
}
function profileCards(parent,full=false){
 const grid=make('div','profile-grid'+(full?' profile-full':''));
 for(const [key,label] of [['age','Age'],['weight','Est. weight'],['bodyFat','Est. body fat']]){
  const card=make('div','profile-cell');card.append(make('span','metric-label',label));
  const val=make('strong','profile-value');val.dataset.profile=key;card.append(val);
  if(key==='weight'){const alt=make('small','metric-alt');alt.dataset.profile=key;alt.dataset.alt='true';card.append(alt);}
  grid.append(card);
 }
 parent.append(grid);
 if(full){const note=make('p','preview-note');note.id='profile-note';parent.append(note);}
}
function measurementCard(parent,key,label){
 const card=make('div','metric-cell');card.append(make('span','metric-label',label));
 const val=make('strong','metric-value');val.dataset.measure=key;const alt=make('small','metric-alt');alt.dataset.measure=key;alt.dataset.units='imperial';
 card.append(val,alt);parent.append(card);
}
function renderSummary(){
 const section=make('section','body-overview');
 const heading=make('div','section-heading');heading.append(make('h2','','Starting preset'));
 const buttons=make('div','preset-buttons');
 for(const key of ['female','neutral','male']){const b=make('button','',title(key));b.onclick=()=>{if(confirm('Start from '+title(key)+'? This replaces the current shape, skin, hair and clothing. Save your current project first if needed.'))action(()=>applyPreset(key),title(key)+' preset applied');};buttons.append(b);}
 section.append(heading,buttons);
 const mh=make('div','section-heading');mh.append(make('h2','','Measurements'));
 const all=make('button','subtle','View all');all.onclick=()=>showTab('measurements');mh.append(all);section.append(mh);
 const grid=make('div','metric-grid');
 for(const [key,label] of [['height','Height'],['bust-circ','Chest / bust'],['waist-circ','Waist'],['hips-circ','Hips']])measurementCard(grid,key,label);
 section.append(grid);profileCards(section);$('panel').append(section);
}
function renderMeasurements(){
 const section=make('section','measurement-sheet fit-workspace');
 const heading=make('div','section-heading');heading.append(make('h2','','Fit body measurements'));
 const units=make('div','measurement-units');
 for(const u of ['in','cm']){const btn=make('button','',u);btn.type='button';btn.setAttribute('aria-pressed',String(measureUnits===u));btn.onclick=()=>{if(measureUnits===u)return;measureUnits=u;renderPanel();};units.append(btn);}
 heading.append(units);section.append(heading,make('p','preview-note fit-intro','Enter only the dimensions you want to change. Blank targets leave that dimension unconstrained.'));
 const form=make('form','measurement-form');form.noValidate=true;
 const isFemale=human.factors.getGender()<.5&&human.factors.getAgeYears()>=18;
 const result=make('p','fit-result',fitState.notice);result.setAttribute('role','status');result.hidden=!fitState.notice;
 const makeRow=(list,key,label)=>{
  const row=make('div','measure-row editable-measure'),name=make('label','measure-name',label),actual=make('strong','measure-cm fit-current');actual.dataset.measure=key;actual.dataset.units='fit-current';
  row.append(name,actual);
  const mod=human.modifiers.children[modifierFor(key)];if(mod){
   const target=make('div','target-wrap'),input=make('input','target-input');input.type='number';input.placeholder='—';input.inputMode='decimal';input.min='0.01';input.max='10000';input.step='any';input.dataset.target=key;input.dataset.label=label;input.id='target-'+key;name.htmlFor=input.id;input.setAttribute('aria-label',label+' target ('+measureUnits+')');
   if(Object.hasOwn(fitState.targets,key))input.value=String(Number((fitState.targets[key]/(measureUnits==='in'?2.54:1)).toFixed(2)));
   input.classList.toggle('fit-missed',fitState.missed.includes(key));
   input.oninput=()=>{if(input.value==='')delete fitState.targets[key];else if(Number.isFinite(input.valueAsNumber)&&input.valueAsNumber>0&&input.valueAsNumber<=10000)fitState.targets[key]=input.valueAsNumber*(measureUnits==='in'?2.54:1);input.removeAttribute('aria-invalid');input.classList.remove('fit-missed');fitState.missed=fitState.missed.filter(k=>k!==key);fitState.notice='';result.hidden=true;};
   target.append(input);row.append(target);
  }else row.append(make('span','metric-alt','Read only'));
  list.append(row);
 };
 const makeList=(parent,label,rows)=>{
  if(label)parent.append(make('h3','measure-heading',label));const list=make('div','measure-list fit-table');
  const labels=make('div','measure-row editable-measure fit-column-head');labels.append(make('span','','Measurement'),make('span','','Current'),make('span','','Target ('+measureUnits+')'));list.append(labels);
  rows.forEach(([key,label])=>makeRow(list,key,label));parent.append(list);
 };
 const basic=[['height','Height'],['bust-circ',isFemale?'Bust':'Chest'],['underbust-circ','Underbust'],['waist-circ','Waist'],['hips-circ','Hips']];
 makeList(form,'',basic);braReadout(form);
 if(isFemale){const shape=make('div','fit-fullness');slider(shape,{mod:'breast/BreastSize',label:'Breast fullness'});form.append(shape);}
 const mode=make('label','fit-option fit-build'),allow=make('input');allow.type='checkbox';allow.checked=fitState.allowBuild;allow.onchange=()=>fitState.allowBuild=allow.checked;mode.append(allow,make('span','','Allow modest overall build adjustments for a more natural chest fit'));if(isFemale)form.append(mode);
 const actions=make('div','fit-actionbar'),primary=make('button','primary','Apply targets');primary.type='submit';
 const secondary=make('div','fit-secondary'),clear=make('button','subtle','Clear targets'),undo=make('button','subtle','Undo last fit'),reset=make('button','subtle','Reset fit');for(const b of [clear,undo,reset])b.type='button';secondary.append(clear,undo,reset);actions.append(primary,secondary);form.append(actions,result);
 const refreshButtons=()=>{undo.disabled=!hasEntries(fitState.last);reset.disabled=!hasEntries(fitState.baseline);};
 refreshButtons();
 clear.onclick=()=>{fitState.targets={};fitState.notice='Targets cleared. Your current shape is unchanged.';fitState.missed=[];renderPanel();status('Targets cleared');};
 undo.onclick=()=>{if(!hasEntries(fitState.last))return;restoreFitValues(fitState.last);fitState.last={};fitState.notice='Previous shape restored. Targets retained.';fitState.missed=[];renderPanel();status('Measurement fit undone');};
 reset.onclick=()=>{if(!hasEntries(fitState.baseline))return;restoreFitValues(fitState.baseline);fitState.baseline={};fitState.last={};fitState.targets={};fitState.notice='Measurement fit reset. Other character edits are retained.';fitState.missed=[];renderPanel();status('Measurement fit reset');};
 const advanced=make('details','group fit-advanced');advanced.open=fitState.advanced;advanced.ontoggle=()=>fitState.advanced=advanced.open;advanced.append(make('summary','','More measurements & shape controls'));const ar=make('div','rows');
 if(isFemale){
  const sub=make('h3','measure-heading','Breast shape');ar.append(sub);slider(ar,{mod:'breast/BreastFirmness',label:'Breast firmness'});slider(ar,{mod:'breast/breast-point-min|max',label:'Breast pointiness'});slider(ar,{mod:'breast/breast-volume-vert-up|down',label:'Vertical volume distribution'});
  const keepLabel=make('label','fit-option'),keep=make('input');keep.type='checkbox';keep.checked=fitState.keepFullness;keep.onchange=()=>fitState.keepFullness=keep.checked;keepLabel.append(keep,make('span','','Keep my chosen breast fullness when applying targets'));ar.append(keepLabel);
 }
 const basicKeys=new Set(basic.map(([k])=>k));for(const [label,rows] of measureGroups){const extra=rows.filter(([k])=>!basicKeys.has(k));if(extra.length)makeList(ar,label,extra);}
 const moreApply=make('button','primary fit-bottom','Apply targets');moreApply.type='submit';ar.append(moreApply);advanced.append(ar);form.append(advanced);
 form.onsubmit=async e=>{
  e.preventDefault();if(busy)return;const goals={},inputs=[...form.querySelectorAll('[data-target]')];
  for(const i of inputs){i.removeAttribute('aria-invalid');i.classList.remove('fit-missed');if(i.value===''&&!i.validity.badInput)continue;if(!Number.isFinite(i.valueAsNumber)||i.valueAsNumber<=0||i.valueAsNumber>10000){i.setAttribute('aria-invalid','true');i.closest('details')?.setAttribute('open','');i.focus();result.hidden=false;result.textContent='Enter a positive measurement or leave the target blank.';return;}goals[i.dataset.target]=i.valueAsNumber*(measureUnits==='in'?2.54:1);}
  fitState.targets=goals;fitState.missed=[];result.hidden=false;
  if(!hasEntries(goals)){fitState.notice='No targets set. Your current shape is unchanged.';result.textContent=fitState.notice;status('No active targets');return;}
  setBusy(true);status('Fitting measurements…','');result.textContent='Fitting measurements…';
  await new Promise(r=>setTimeout(r,32));
  try{
   flush();const fitResult=fitMeasurements(human,bodyIndices,goals,{allowTorso:true,allowBuild:fitState.allowBuild,keepFullness:fitState.keepFullness,buildAnchor:fitState.baseline['macrodetails-universal/Weight']});flush();sync();if(Object.hasOwn(goals,'height'))fit(focus);
   if(fitResult.changed.length){fitState.last=fitResult.previous;for(const [k,v] of Object.entries(fitResult.previous))if(!Object.hasOwn(fitState.baseline,k))fitState.baseline[k]=v;}
   const missed=inputs.filter(i=>Object.hasOwn(goals,i.dataset.target)&&Math.abs(measurements[i.dataset.target]-goals[i.dataset.target])>fitTolerance);
   fitState.missed=missed.map(i=>i.dataset.target);missed.forEach(i=>i.classList.add('fit-missed'));
   let notice=missed.length?'Best shape-aware fit. '+missed.map(i=>i.dataset.label).join(', ')+': requested measurements not reached. Compare the live values.':'Targets matched within '+fitTolerance+' cm.';
   if(fitResult.changed.includes('macrodetails-universal/Weight'))notice+=' Overall build was adjusted.';
   if(fitResult.shapeMiss)notice+=' Breast contour is approximate.';
   if(fitResult.frameExtreme)notice+=' Ribcage adjustment is near the available morph range; consider a different starting build.';
   if(fitResult.bandMiss)notice+=' Underbust could not be kept fixed.';
   fitState.notice=notice;result.textContent=notice;
   status(missed.length||fitResult.shapeMiss||fitResult.bandMiss?'Closest shape-aware fit':'Measurement targets applied');
  }catch(err){console.error(err);flush();fitState.notice='Measurement fitting failed: '+err.message;result.textContent=fitState.notice;status('Measurement fitting failed','error');}
  finally{setBusy(false);refreshButtons();}
 };
 section.append(form,make('h3','measure-heading','Projected character profile'));profileCards(section,true);$('panel').append(section);sync();refreshButtons();
}
async function applyPreset(key){
 const p=presets[key];clearFitState();await setHairColor(null);human.modifiers.reset();human.modifiers.children['macrodetails/Gender'].setValue(p.gender);
 human.setPose();pose='';
 await human.setSkin(p.skin);skin=p.skin;
 for(const item of human.proxies.children)if(item.visible&&!p.assets.includes(item.key))await toggle(item.key,false);
 for(const item of p.assets)if(!proxy(item)?.visible)await toggle(item,true);
 flush();fit('body');refreshMeasurements(true);
}
function status(message,kind='ready'){ $('status').textContent=message; $('status-dot').className=kind; }
function stage(t,m){ $('loading-title').textContent=t;$('loading-message').textContent=m;status(t,'');}
function fail(e){ console.error(e);$('loading').hidden=false;stage('Unable to start',String(e?.message||e));$('loading').querySelector('.spinner').hidden=true;$('retry').hidden=false;status('Loading failed','error'); }
function cameraUpdate(){
 const c=Math.cos(phi);camera.position.set(Math.sin(theta)*c*radius,cy+Math.sin(phi)*radius,Math.cos(theta)*c*radius);camera.lookAt(new THREE.Vector3(0,cy,0));
}
function dimensions(){
 const geom=human.mesh.geometry;geom.computeBoundingBox();
 const bb=geom.boundingBox;bodyHeight=(bb.max.y-bb.min.y)*human.scale.y;
 centerY=(bb.min.y+bb.max.y)*0.5*human.scale.y+human.position.y;
}
function fit(which=focus){
 focus=which;if(!human?.mesh)return;dimensions();
 cy=focus==='head'?centerY+bodyHeight*.34:centerY;
 const h=focus==='head'?bodyHeight*.42:bodyHeight*(viewport.clientHeight<450?1.42:1.23);
 radius=h/(2*Math.tan(camera.fov*Math.PI/360))/Math.min(1,camera.aspect);
 phi=0;cameraUpdate();
 document.querySelectorAll('[data-focus]').forEach(b=>b.classList.toggle('selected',b.dataset.focus===focus));
}
function resize(){if(!renderer)return;const {clientWidth:w,clientHeight:h}=viewport;if(!w||!h)return;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);if(loaded)fit();}
function setupCamera(){
 scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(35,1,.1,500);
 scene.add(new THREE.HemisphereLight(0xffffff,0x7b8491,.68));
 for(const [x,y,z,int] of [[12,18,25,.55],[-18,8,10,.25],[0,20,-18,.40]]){ const l=new THREE.DirectionalLight(0xffffff,int);l.position.set(x,y,z);scene.add(l); }
 renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});renderer.setClearColor(0x272d36);renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.75));viewport.appendChild(renderer.domElement);
 resize();new ResizeObserver(resize).observe(viewport);
 const cv=renderer.domElement;let pointers=new Map();
 const snap=()=>Array.from(pointers.values());
 cv.addEventListener('pointerdown',e=>{if(!loaded)return;cv.setPointerCapture(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY]);});
 cv.addEventListener('pointermove',e=>{
 if(!pointers.has(e.pointerId))return;const before=snap(),old=pointers.get(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY]);const after=snap();
 if(before.length===1){theta-=(e.clientX-old[0])*.008;phi=Math.max(-1.2,Math.min(1.2,phi+(e.clientY-old[1])*.008));document.querySelectorAll('[data-view]').forEach(b=>b.classList.remove('selected'));}
 else if(before.length===2){const d=a=>Math.hypot(a[0][0]-a[1][0],a[0][1]-a[1][1]);radius=Math.max(1,Math.min(bodyHeight*10,radius*d(before)/Math.max(1,d(after))));}
 cameraUpdate();
 });
 for(const evt of ['pointerup','pointercancel','lostpointercapture'])cv.addEventListener(evt,e=>pointers.delete(e.pointerId));
 cv.addEventListener('wheel',e=>{if(!loaded)return;e.preventDefault();radius=Math.max(1,Math.min(bodyHeight*10,radius*Math.exp(e.deltaY*.0015)));cameraUpdate();},{passive:false});
 document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{theta={front:0,side:Math.PI/2,back:Math.PI,three:Math.PI/4}[b.dataset.view];phi=0;cameraUpdate();document.querySelectorAll('[data-view]').forEach(el=>el.classList.toggle('selected',el===b));});
 document.querySelectorAll('[data-focus]').forEach(b=>b.onclick=()=>fit(b.dataset.focus));$('fit').onclick=()=>fit();
}
function setBusy(v){busy=v;for(const id of ['reset','load','save','export'])$(id).disabled=!loaded||v; $('search').disabled=!loaded||v;document.querySelectorAll('#panel input,#panel select,#panel button,#tabs button').forEach(e=>e.disabled=v);}
function sync(){for(const {m,input,out} of activeControls){const val=m.getValue();if(Number.isFinite(val)){input.value=val;out.textContent=val.toFixed(2);}}}
function details(label,open=true){const d=make('details','group');d.open=open;d.append(make('summary','',title(label)));const r=make('div','rows');d.append(r);$('panel').append(d);return r;}
function slider(parent,def){
 const m=human.modifiers.children[def.mod];if(!m||!Number.isFinite(m.min)||!Number.isFinite(m.max)||m.min===m.max)return;
 const row=make('div','slider'),top=make('div','slider-top'), label=make('label','',def.label||title(def.mod.split('/').pop().split('|')[0])),out=make('output'),reset=make('button','','Reset'),input=make('input');
 reset.type='button';input.type='range';input.min=m.min;input.max=m.max;input.step=(m.max-m.min)/100;input.id='modifier-'+activeControls.length;label.htmlFor=input.id;input.setAttribute('aria-label',label.textContent);
 top.append(label,out,reset);row.append(top,input);parent.append(row);activeControls.push({m,input,out});
 // Commit one modifier per animation frame; refresh dependent controls too.
 let raf=0;function apply(v){m.setValue(v);delete fitState.baseline[def.mod];delete fitState.last[def.mod];fitState.missed=[];fitState.notice='';sync();if(current==='measurements'){const r=document.querySelector('.fit-result');if(r)r.hidden=true;const buttons=document.querySelectorAll('.fit-secondary button');if(buttons.length===3){buttons[1].disabled=!hasEntries(fitState.last);buttons[2].disabled=!hasEntries(fitState.baseline);}}status('Shape modified');}
 input.oninput=()=>{out.textContent=Number(input.value).toFixed(2);if(!raf)raf=requestAnimationFrame(()=>{raf=0;apply(Number(input.value));});};
 input.onchange=()=>{if(raf){cancelAnimationFrame(raf);raf=0;}apply(Number(input.value));};
 reset.onclick=()=>{if(raf)cancelAnimationFrame(raf);raf=0;apply(m.defaultValue);};
}
function select(parent,label,options,value,onChange){const field=make('label','field');field.append(make('span','',label));const s=make('select');for(const [v,l] of options){const o=make('option','',l);o.value=v;s.append(o);}s.value=value;field.append(s);parent.append(field);s.onchange=()=>onChange(s.value);return s;}
const proxy = key => human.proxies.children.find(p=>p.key===key);
async function toggle(key,val){try{await human.proxies.toggleProxy(key,val);}catch(e){const p=proxy(key);if(p)p.visible=false;throw e;}if(val&&key.startsWith('hair/'))await recolorHair(proxy(key),hairColor);}
async function setHairColor(color){
 const next=validHairColor(color);
 for(const p of human.proxies.children)if(p.visible&&p.key.startsWith('hair/'))await recolorHair(p,next);
 hairColor=next;
}
function renderHairColor(parent,hasHair){
 const area=make('div','hair-color-controls');area.append(make('span','metric-label','Hair color'));
 const colors=make('div','hair-swatches');
 for(const [label,value] of hairSwatches){
  const b=make('button','hair-swatch');b.type='button';b.title=label;b.setAttribute('aria-label',label+' hair');b.setAttribute('aria-pressed',String(hairColor===value));b.style.setProperty('--swatch',value);b.disabled=!hasHair;
  b.onclick=()=>action(()=>setHairColor(value),'Hair color updated');colors.append(b);
 }
 area.append(colors);
 const row=make('div','hair-custom'),lab=make('label','','Custom color'),picker=make('input');
 picker.type='color';picker.value=hairColor||'#70482f';picker.setAttribute('aria-label','Custom hair color');picker.disabled=!hasHair;picker.onchange=()=>action(()=>setHairColor(picker.value),'Hair color updated');lab.append(picker);row.append(lab);
 const original=make('button','subtle','Original color');original.disabled=!hasHair||!hairColor;original.onclick=()=>action(()=>setHairColor(null),'Original hair color restored');row.append(original);area.append(row);
 if(!hasHair)area.append(make('p','preview-note','Select a hairstyle to change its color.'));
 parent.append(area);
}
async function action(fn,msg){if(busy)return;setBusy(true);try{await fn();status(msg);}catch(e){console.error(e);status('Could not complete: '+(e.message||'asset unavailable'),'error');}finally{setBusy(false);renderPanel();}}
function renderAppearance(){
 const r=details('Skin');select(r,'Skin texture',resources.skins.map(p=>[p,title(p.split('/').pop())]),skin,v=>action(async()=>{await human.setSkin(v);skin=v;},'Skin updated'));
 const groups={};for(const key of assets){const g=key.split('/')[0];(groups[g]??=[]).push(key);}
 for(const [g,keys] of Object.entries(groups).sort(([a],[b])=>a==='hair'?-1:b==='hair'?1:0)){
 const p=details(g,g==='hair'||g==='clothes');
 if(g==='clothes'){const checks=make('div','checks');for(const k of keys){const lab=make('label');const box=make('input');box.type='checkbox';box.checked=!!proxy(k)?.visible;box.onchange=()=>action(()=>toggle(k,box.checked),'Wardrobe updated');lab.append(box,make('span','',title(k.split('/')[1])));checks.append(lab);}p.append(checks);}
 else{const active=keys.find(k=>proxy(k)?.visible)||'';select(p,title(g),[['','None'],...keys.map(k=>[k,title(k.split('/')[1])])],active,v=>action(async()=>{for(const k of keys)if(k!==v&&proxy(k)?.visible)await toggle(k,false);if(v)await toggle(v,true);},'Appearance updated'));if(g==='hair')renderHairColor(p,!!active);}
 }
}
function renderPanel(){
 if(!loaded)return;const y=$('panel').scrollTop;$('panel').replaceChildren();activeControls=[];
 const q=$('search').value.trim().toLowerCase();
 if(!q&&current==='Macro modelling')renderSummary();
 if(q||modeling[current]){
 const source=q?Object.entries(modeling):[[current,modeling[current]]];
 for(const [g,data] of source){const entries=Object.entries(data.modifiers);if(g==='Torso'&&!q)entries.unshift(['Breast',modeling.Gender.modifiers.Breast]);for(const [group,defs] of entries){
 const matches=defs.filter(d=>human.modifiers.children[d.mod]&&(!q||[g,group,d.label,d.mod].join(' ').toLowerCase().includes(q)));
 if(matches.length){const r=details(q?g+' / '+group:group,q||group===Object.keys(data.modifiers)[0]||group==='Breast');if(group==='Breast'){braReadout(r);const shortcut=make('button','subtle','Set bust / underbust measurements');shortcut.onclick=()=>showTab('measurements');r.append(shortcut);}matches.forEach(d=>slider(r,d));}
 }}
 if(!activeControls.length)$('panel').append(make('p','empty','No matching modifiers.'));sync();
 }else if(current==='appearance')renderAppearance();
 else if(current==='measurements')renderMeasurements();
 else{const r=details('Pose');select(r,'Preview pose',[['','Rest pose'],...Object.keys(human.poses).map(k=>[k,title(k)])],pose,v=>{human.setPose(v||undefined);pose=v;status('Pose updated');});r.append(make('p','preview-note','Pose is for preview only. OBJ exports the unposed base mesh.'));}
 updateMeasurementLabels();$('panel').scrollTop=y;
}
function showTab(key){current=key;$('search').parentElement.hidden=key==='measurements';$('search').value='';$('search').placeholder='Find a modifier…';document.querySelectorAll('#tabs button').forEach(b=>b.classList.toggle('selected',b.dataset.key===key));$('panel').scrollTop=0;renderPanel();}
function download(name,content,type){const u=URL.createObjectURL(new Blob([content],{type}));const a=make('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),15000);}
function flush(){human.targets.lastBake=0;human.onBeforeRender();refreshMeasurements(true);}
function setupUI(){
 for(const [key,label] of categories){const b=make('button','',label);b.dataset.key=key;b.onclick=()=>showTab(key);$('tabs').append(b);}
 $('search').oninput=()=>{$('panel').scrollTop=0;renderPanel();};
 $('reset').onclick=()=>{if(confirm('Reset body and face shape to defaults while keeping the current base gender and wardrobe?')){const gender=human.factors.getGender();human.modifiers.reset();human.modifiers.children['macrodetails/Gender'].setValue(gender);clearFitState();flush();renderPanel();fit(focus);status('Shape reset');}};
 $('save').onclick=()=>{download('character.json',JSON.stringify({format:'character-studio-1',skin,pose,hairColor,proxies:human.proxies.children.filter(p=>p.visible).map(p=>p.key),modifiers:human.modifiers.exportConfig(),measurementFit:{targets:fitState.targets,baseline:fitState.baseline,allowBuild:fitState.allowBuild,keepFullness:fitState.keepFullness}},null,2),'application/json');status('Project saved');};
 $('load').onclick=()=>$('file').click();
 $('file').onchange=async()=>{const f=$('file').files[0];$('file').value='';if(!f)return;await action(async()=>{const j=JSON.parse(await f.text());if(j.format!=='character-studio-1'||!j.modifiers||!Array.isArray(j.proxies))throw Error('Not a Character Studio project');fitSettingsFromProject(j.measurementFit);human.modifiers.reset();for(const [k,v] of Object.entries(j.modifiers)){const m=human.modifiers.children[k];if(m&&typeof v==='number'&&Number.isFinite(v))m.setValue(Math.max(m.min,Math.min(m.max,v)));}if(resources.skins.includes(j.skin)){await human.setSkin(j.skin);skin=j.skin;}await setHairColor(null);for(const p of human.proxies.children)if(p.visible)await toggle(p.key,false);hairColor=validHairColor(j.hairColor);for(const k of j.proxies)if(assets.includes(k))await toggle(k,true);pose=Object.hasOwn(human.poses,j.pose)?j.pose:'';human.setPose(pose||undefined);flush();},'Project opened');};
 $('export').onclick=()=>{try{flush();download('character-base.obj',human.io.toObj(false),'text/plain');status('Base mesh exported (OBJ)');}catch(e){status('Export failed: '+e.message,'error');}};
 $('retry').onclick=()=>location.reload();
 showTab(current);
}
async function start(){
 setupCamera();setupUI();
 stage('Loading base mesh','Preparing the 3D model and materials.');
 human=new Human({...resources,baseUrl:'./data/'});scene.add(human);
 await human.loadModel();bodyIndices=getBodyIndices(human.mesh.geometry);human.setPose();stage('Loading wardrobe','Preparing the initial outfit.');
 for(const k of ['clothes/male_casualsuit01/male_casualsuit01.json','hair/short01/short01.json','eyes/Low-Poly/Low-Poly.json','eyebrows/eyebrow010/eyebrow010.json']){if(assets.includes(k))try{await toggle(k,true);}catch(e){console.warn(e);}}
 dimensions();fit('body');renderer.render(scene,camera);
 stage('Loading morph library','About 145 MB on the first visit. Please keep this tab open.');
 await human.loadTargets();human.modifiers.reset();flush();
 loaded=true;$('loading').hidden=true;setBusy(false);showTab(current);fit();status('Ready');
 function frame(){requestAnimationFrame(frame);human.onBeforeRender();refreshMeasurements();renderer.render(scene,camera);human.onAfterRender();}frame();
}
start().catch(fail);
