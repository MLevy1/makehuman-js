import * as THREE from 'three';
import {attachViewportGestures} from './viewport-gestures.js';
import {sampleProjectedGuides,selectProjected,combineSelection,selectSegments,combineSegments} from './groom-selection.js';
import {Human} from '../../src/js/human/human.js';
import resources from 'makehuman-data/public/data/resources.json';
import {ALIGNED_SKIN} from '../skin-alignment.mjs';
import {AssetLibrary,recordId,localSkinMaterial} from '../asset-library.js';
import {readRecovery} from '../project-recovery.js';
import {hairPreset,normalizeHairRecipe,createScalp,generateGuides,generateHairGeometry,createHairMesh,disposeHair,scalpCoords,paintCoverage,growthPaintLimit,hasExtendedGrowth,groomOperation,editSculpt,editSculptVolume,guideEditDefaults,sideDefaults,REGIONS,HAIR_HANDOFF,HAIR_SOURCE} from '../parametric-hair.js';
const $=id=>document.getElementById(id),clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),status=t=>$('status').textContent=t;
let gestures,human,body,eye,scalp,mesh,guideLines,selectedLine,mask,scene,camera,renderer,project,recipe=hairPreset(),guides=[],ready=false,mode='orbit',region='Crown',editSide='Both',selected=null,paint=0,brushRadius=.095,undo=[],timer,saveTimer,theta=.4,phi=0,distance=8,target=new THREE.Vector3();
let groomSelected=new Set(),groomUndo=[],groomShape='brush',selectionAction='replace',groomRadius=28,groomStrength=100,selectionStroke=null;
let sculptSelected=new Map(),sculptTool='brush',sculptAction='replace',sculptRadius=38,sculptSoftness=.65,sculptStroke=null,sculptPreview=null;
const library=new AssetLibrary(),DRAFT='hair-studio-draft-v1';
function source(){try{const raw=new URLSearchParams(location.search).has('current')&&sessionStorage.getItem(HAIR_SOURCE);if(raw){return JSON.parse(raw);}return readRecovery(localStorage);}catch{return null;}}
const fallback=()=>({format:'character-studio-1',name:'Default character',skin:ALIGNED_SKIN,modifiers:{'macrodetails/Gender':0},proxies:[]});
const valid=p=>p?.format==='character-studio-1'&&p.modifiers&&Array.isArray(p.proxies);
function draft(){try{localStorage.setItem(DRAFT,JSON.stringify({name:project?.name,recipe}));}catch{}}
function saveLater(){clearTimeout(saveTimer);saveTimer=setTimeout(draft,500);}
function download(){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(recipe,null,2)],{type:'application/json'}));a.href=url;a.download=(recipe.name.replace(/[^\w-]+/g,'-')||'hair')+'.hair.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);}
const fields=[
 ['length','Crown strand length',4,65,1,' cm'],['part','Part position',-75,75,1,'%'],['partLength','Part length',0,100,1,'%'],['partExposure','Scalp visible at part',0,100,1,'%'],['faceFrame','Face framing',0,100,1,'%'],['sweep','Sweep direction',-100,100,1,'%'],['volume','Volume',0,100,1,'%'],['wave','Waviness',0,100,1,'%'],['wavelength','Wave spacing',3,24,1,' cm'],['layering','Layering',0,100,1,'%'],['taper','End taper',0,100,1,'%']
];
const regionFields=[['length','Length',20,180,1,'%'],['volume','Volume',0,200,1,'%'],['wave','Waviness',0,200,1,'%'],['density','Density',0,150,1,'%'],['sweep','Direction',-90,90,1,'°']];
const sideFields=[['temple','Temple recession',0,100,1,'%'],['sideburn','Sideburn length',0,100,1,'%'],['ear','Ear clearance',0,100,1,'%'],['fullness','Side fullness',0,100,1,'%'],['loose','Loose face-framing strands',0,100,1,'%'],['length','Loose strand length',2,28,1,' cm'],['wave','Loose strand waviness',0,100,1,'%']];
const guideFields=[['length','Length',20,180,1,'%'],['sweep','Direction',-120,120,1,'°'],['lift','Lift',-50,100,1,'%']];
function controls(id,spec,obj,onchange){const el=$(id);el.replaceChildren();for(const [k,label,min,max,step,unit] of spec){const row=document.createElement('div'),lab=document.createElement('label'),out=document.createElement('output'),input=document.createElement('input');row.className='control';lab.append(label,out);input.type='range';input.min=min;input.max=max;input.step=step;input.value=obj[k];input.setAttribute('aria-label',label);out.textContent=obj[k]+unit;input.oninput=()=>{obj[k]=Number(input.value);out.textContent=obj[k]+unit;onchange(k,obj[k]);};row.append(lab,input);el.append(row);}}
function guideControls(){const picked=guides.find(g=>g.id===selected),enabled=!!selected&&!picked?.tube;$('guide-name').textContent=picked?.tube?'Bundle · use Shape & part controls':enabled?'Guide '+selected+' · '+(picked?.region||'hidden'):'Pick a guide in the preview.';$('guide-reset').disabled=!enabled;const v={...guideEditDefaults(),...recipe.guides[selected]};controls('guide-controls',(recipe.style==='loose'||picked?.sideLock)?guideFields:guideFields.filter(f=>f[0]!=='length'),v,(k,n)=>{if(selected){recipe.guides[selected]={...guideEditDefaults(),...recipe.guides[selected],[k]:n};changed();}});$('guide-controls').querySelectorAll('input').forEach(e=>e.disabled=!enabled);}
function syncSides(){const sides=editSide==='Both'?['Left','Right']:[editSide];const values={};for(const f of sideFields)values[f[0]]=Math.round(sides.reduce((sum,k)=>sum+recipe.sides[k][f[0]],0)/sides.length);controls('side-controls',sideFields,values,(k,v)=>{for(const side of sides)recipe.sides[side][k]=v;changed();});}
function sync(){ $('preset').value=recipe.preset||'loose';$('name').value=recipe.name;$('color').value=recipe.color;$('highlight').value=recipe.highlight;const tied=recipe.style!=='loose',shape=tied?[
 ['tieHeight','Gathering height',0,100,1,'%'],
 ...(recipe.style==='doubleBraid'?[['tieSpacing','Braid spacing',25,100,1,'%']]:[['tieOffset','Gathering side',-75,75,1,'%']]),
 ...(recipe.style==='bun'?[['bunSize','Bun diameter',5,14,.5,' cm'],['bunTwist','Fold angle',0,100,1,'%'],['bunFullness','Bun fullness',0,100,1,'%']]:recipe.style==='ponytail'?[['ponyLength','Ponytail length',12,65,1,' cm'],['ponyWidth','Ponytail thickness',2,9,.5,' cm'],['ponyWave','Ponytail waves',0,100,1,'%']]:[['braidLength','Braid length',12,58,1,' cm'],['braidWidth','Braid width',2,8,.5,' cm'],['braidPitch','Weave spacing',3,10,.5,' cm']]),
 ...(['bun','ponytail'].includes(recipe.style)?[['sleekness','Sleekness',0,100,1,'%']]:[]),
 ...fields.filter(f=>['part','partLength','partExposure','sweep','volume'].includes(f[0]))]:fields;
 controls('shape-controls',shape,recipe,changed);
 $('lock-panel').hidden=tied;
 if(!tied)controls('lock-controls',[['lockRoundness','Rounded lock profile',0,100,1,'%'],['lockDefinition','Lock separation & relief',0,100,1,'%'],['lockContrast','Lock color variation',0,100,1,'%'],['lockCoherence','Lock cohesion',0,100,1,'%'],['lockSize','Lock group size',2,8,1,' guides'],['rootVolume','Lift near roots',0,100,1,'%'],['midVolume','Body through midlength',0,100,1,'%'],['endVolume','Fullness at ends',0,100,1,'%']],recipe,changed);controls('coverage-controls',[['hairline','Hairline height',-20,20,1,'°'],...(tied?[['edgeSoftness','Hairline softness',0,100,1,'%']]:[['hairlineFeather','Hairline feathering',0,100,1,'%'],['edgeBlend','Root edge blending',0,100,1,'%']])],recipe,changed);$('side-panel').hidden=!tied;if(tied)syncSides();controls('strand-controls',[['density','Density',10,100,1,'%'],['cardWidth','Card width',5,30,1,' mm'],['highlights','Highlights',0,100,1,'%']],recipe,changed);controls('region-controls',tied?regionFields.filter(f=>['density','volume','sweep'].includes(f[0])):regionFields,recipe.regions[region],changed);guideControls();}
function cameraUpdate(){const c=Math.cos(phi);camera.position.copy(target).add(new THREE.Vector3(Math.sin(theta)*c,Math.sin(phi),Math.cos(theta)*c).multiplyScalar(distance));camera.lookAt(target);camera.updateMatrixWorld(true);}
function resize(){const v=$('viewport');if(!renderer||!v.clientWidth||!v.clientHeight)return;camera.aspect=v.clientWidth/v.clientHeight;camera.updateProjectionMatrix();renderer.setSize(v.clientWidth,v.clientHeight);cameraUpdate();}
function fit(){gestures?.reset();if(!scalp)return;let extent=Math.min(4.8,Math.max(2.9,recipe.length/10+1.25));target.copy(scalp.center);
 if(recipe.style!=='loose'&&mesh?.geometry.boundingBox){const b=mesh.geometry.boundingBox;extent=Math.max(3.0,b.max.y-b.min.y+1.0,b.max.x-b.min.x+.6,b.max.z-b.min.z+.6);target.y=Math.min(b.max.y-extent*.36,(b.max.y+b.min.y)*.5-.10);target.z=(b.max.z+b.min.z)*.5;}else target.y-=extent*.32;distance=extent/(2*Math.tan(camera.fov*Math.PI/360))/Math.min(1,camera.aspect)*1.26;cameraUpdate();}
function removeLine(line){if(line){scene.remove(line);line.geometry.dispose();line.material.dispose();}}
function lines(){
 removeLine(guideLines);removeLine(selectedLine);guideLines=selectedLine=null;
 const base=new THREE.Geometry(),highlight=new THREE.Geometry(),groom=mode==='groom',sculpt=mode==='sculpt';
 for(const guide of guides){
  const chosen=groom?groomSelected.has(guide.id):guide.id===selected;
  if(guide.hidden&&(sculpt||!chosen&&!(groom&&$('groom-hidden').checked)))continue;
  if((groom||sculpt)&&guide.tube)continue;
  if(sculpt){
   const w=sculptSelected.get(guide.id),pts=guide.points;
   const point=i=>sculptPreview&&w?.[i]?pts[i].clone().addScaledVector(sculptPreview,w[i]):pts[i];
   for(let j=1;j<pts.length;j++){
    base.vertices.push(pts[j-1],pts[j]);
    if(w&&Math.max(w[j-1],w[j])>.01){
     highlight.vertices.push(point(j-1),point(j));
     for(const k of [j-1,j])highlight.colors.push(new THREE.Color(0x786949).lerp(new THREE.Color(0xffdf78),Math.min(1,w[k]||0)));
    }
   }
   continue;
  }
  const dst=chosen?highlight:base;
  for(let j=1;j<guide.points.length;j++)dst.vertices.push(guide.points[j-1],guide.points[j]);
 }
 guideLines=new THREE.LineSegments(base,new THREE.LineBasicMaterial({color:groom||sculpt?0x91a7ac:0x82d8c4,transparent:true,opacity:sculpt?.10:groom?.18:.46,depthTest:false}));scene.add(guideLines);
 selectedLine=new THREE.LineSegments(highlight,new THREE.LineBasicMaterial({color:sculpt?0xffffff:0xffdc83,vertexColors:sculpt?THREE.VertexColors:THREE.NoColors,depthTest:false,transparent:true,opacity:.98,linewidth:3}));selectedLine.renderOrder=10;scene.add(selectedLine);
 visibility();
}
function visibility(){if(mesh)mesh.visible=mode!=='paint'&&$('show-hair').checked;if(mask)mask.visible=mode==='paint';if(guideLines)guideLines.visible=mode!=='paint'&&($('show-guides').checked||mode==='guide'||mode==='groom'||mode==='sculpt');if(selectedLine)selectedLine.visible=mode!=='paint'&&(mode==='groom'||mode==='guide'||mode==='sculpt');}
function sculptControls(){
 const valid=guides.filter(g=>!g.tube&&!g.gather&&!g.hidden&&sculptSelected.has(g.id)),count=valid.reduce((n,g)=>n+sculptSelected.get(g.id).filter(w=>w>.025).length,0);
 $('sculpt-count').textContent=count?count+' selected curve points · '+valid.length+' guides':'No segments selected';
 for(const id of ['sculpt-clear','sculpt-smooth','sculpt-forward','sculpt-back','sculpt-reset','sculpt-lift','sculpt-settle','sculpt-expand','sculpt-compress'])$(id).disabled=!count;
 $('sculpt-undo').disabled=!groomUndo.length;
}
function setSculptSelection(next){sculptSelected=next;sculptControls();lines();}
function sculptStart(e){
 if(sculptTool==='move'){
  if(!sculptSelected.size){status('Select a section first');return;}
  const r=renderer.domElement.getBoundingClientRect();let depth=0,total=0;
  for(const g of guides){const w=sculptSelected.get(g.id);if(!w||g.hidden||g.gather||g.tube)continue;for(let i=1;i<g.points.length;i++)if(w[i]){depth-=g.points[i].clone().applyMatrix4(camera.matrixWorldInverse).z*w[i];total+=w[i];}}
  if(!total)return;
  sculptStroke={type:'move',start:screenPoint(e),scale:2*depth/total*Math.tan(camera.fov*Math.PI/360)/r.height,right:new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion),up:new THREE.Vector3(0,1,0).applyQuaternion(camera.quaternion)};
  sculptPreview=new THREE.Vector3();return;
 }
 const r=renderer.domElement.getBoundingClientRect(),samples=sampleProjectedGuides(guides.filter(g=>!g.hidden&&!g.gather&&!g.tube),p=>{const n=p.clone().project(camera),v=p.clone().applyMatrix4(camera.matrixWorldInverse);return {x:(n.x*.5+.5)*r.width,y:(.5-n.y*.5)*r.height,depth:-v.z};});
 sculptStroke={type:'select',samples,path:[],before:new Map(sculptSelected),found:new Map()};
 sculptMove(e);
}
function sculptMove(e){
 if(!sculptStroke)return;const p=screenPoint(e),st=sculptStroke;
 if(st.type==='move'){
  sculptPreview=st.right.clone().multiplyScalar((p.x-st.start.x)*st.scale).addScaledVector(st.up,-(p.y-st.start.y)*st.scale);
  if(sculptPreview.length()>4)sculptPreview.setLength(4);lines();return;
 }
 const last=st.path.at(-1);if(last&&Math.hypot(p.x-last.x,p.y-last.y)<3)return;st.path.push(p);
 if(sculptTool==='lasso'){$('groom-lasso').hidden=false;$('groom-outline').setAttribute('points',st.path.map(v=>v.x+','+v.y).join(' '));return;}
 const b=$('brush');b.hidden=false;b.style.left=p.x+'px';b.style.top=p.y+'px';b.style.width=b.style.height=sculptRadius*2+'px';
 const found=selectSegments(st.samples,last?[last,p]:[p],{radius:sculptRadius,softness:sculptSoftness,through:$('sculpt-through').checked});
 st.found=combineSegments(st.found,found,'add');setSculptSelection(combineSegments(st.before,st.found,sculptAction));
}
function applySculpt(delta,operation='move'){
 const changes=new Map(),ids=[];
 for(const g of guides){
  const w=sculptSelected.get(g.id);if(!w||g.tube||g.gather||g.hidden)continue;
  const points=g.points;ids.push(g.id);
  changes.set(g.id,points.map((p,i)=>{
   const strength=w[i]||0;if(!i||!strength)return [0,0,0];
   if(operation==='reset')return [strength,0,0];
   if(operation==='lift'||operation==='settle'){const radial=p.clone().sub(scalp.center);radial.y*=1-.9*Math.min(1,i/10);return radial.normalize().multiplyScalar(strength*(operation==='lift'?.075:-.075)).toArray();}
   if(operation==='smooth'){if(i===points.length-1)return [0,0,0];return points[i-1].clone().add(points[i+1]).multiplyScalar(.5).sub(p).multiplyScalar(strength*.65).toArray();}
   return delta.clone().multiplyScalar(strength).toArray();
  }));
 }
 if(!ids.length)return;snapshotGroom();editSculpt(recipe,ids,changes,$('sculpt-length').checked,operation==='reset');if(operation==='reset')editSculptVolume(recipe,new Map(ids.map(id=>[id,sculptSelected.get(id)])),0,true);rebuild();saveLater();status('Sculpted '+ids.length+' guides · roots anchored');
}
function adjustSectionVolume(amount){
 const selection=new Map(guides.filter(g=>!g.tube&&!g.gather&&!g.hidden&&sculptSelected.has(g.id)).map(g=>[g.id,sculptSelected.get(g.id)]));
 if(!selection.size)return;snapshotGroom();editSculptVolume(recipe,selection,amount);rebuild();saveLater();status(amount>0?'Expanded selected lock sections':'Compressed selected lock sections');
}
function sculptEnd(){
 if(!sculptStroke)return;const st=sculptStroke;sculptStroke=null;
 if(st.type==='move'){const delta=sculptPreview;sculptPreview=null;if(delta&&delta.length()>.002)applySculpt(delta);else lines();}
 else if(sculptTool==='lasso'){const found=selectSegments(st.samples,st.path,{shape:'lasso',radius:sculptRadius,softness:sculptSoftness,through:$('sculpt-through').checked});setSculptSelection(combineSegments(st.before,found,sculptAction));}
 $('groom-lasso').hidden=true;$('brush').hidden=true;
}
function sculptCancel(){const st=sculptStroke;sculptStroke=null;sculptPreview=null;if(st?.type==='select')setSculptSelection(st.before);else if(st)lines();$('groom-lasso').hidden=true;$('brush').hidden=true;}
function groomControls(){
 const chosen=guides.filter(g=>!g.tube&&groomSelected.has(g.id)),free=chosen.filter(g=>!g.gather);
 $('groom-count').textContent=chosen.length+' guides · '+new Set(chosen.filter(g=>g.lockId).map(g=>g.lockId)).size+' groups · '+chosen.filter(g=>g.hidden).length+' hidden'+(chosen.length&&!free.length?' · tied roots':'');
 document.querySelectorAll('[data-groom]').forEach(b=>{b.disabled=!chosen.length||(['tuck','untuck','overEar','frontShoulder','backShoulder','clearRoute','cut'].includes(b.dataset.groom)&&!free.length);});
 $('groom-clear').disabled=!groomSelected.size;$('groom-undo').disabled=!groomUndo.length;
 $('groom-restore-all').disabled=!Object.values(recipe.guides).some(g=>g.hidden);
}
function resetGroom(){groomSelected.clear();groomUndo=[];selectionStroke=null;sculptSelected.clear();sculptStroke=null;sculptPreview=null;}
function snapshotGroom(){groomUndo.push(JSON.parse(JSON.stringify(recipe.guides)));if(groomUndo.length>30)groomUndo.shift();}
function expandGroups(ids){
 if(!$('groom-groups').checked)return ids;
 const groupIds=new Set(guides.filter(g=>ids.has(g.id)&&g.lockId).map(g=>g.lockId));
 return new Set([...ids,...guides.filter(g=>g.lockId&&groupIds.has(g.lockId)&&(!g.hidden||$('groom-hidden').checked)).map(g=>g.id)]);
}
function setSelection(ids){if(ids.size===groomSelected.size&&[...ids].every(id=>groomSelected.has(id)))return;groomSelected=ids;groomControls();lines();}
function applyGroom(operation){
 const chosen=guides.filter(g=>!g.tube&&groomSelected.has(g.id)&&(!['tuck','untuck','overEar','frontShoulder','backShoulder','clearRoute','cut'].includes(operation)||!g.gather));
 if(!chosen.length)return;
 snapshotGroom();
 const routes=['overEar','frontShoulder','backShoulder','clearRoute'];
 const value=routes.includes(operation)?(operation==='clearRoute'?'':operation):operation==='untuck'?0:operation==='tuck'?100:operation==='comb-left'?-groomStrength*.30:operation==='comb-right'?groomStrength*.30:operation==='cut'?100-groomStrength*.4:groomStrength;
 groomOperation(recipe,chosen.map(g=>g.id),routes.includes(operation)?'route':operation==='untuck'?'tuck':operation.startsWith('comb-')?'comb':operation,value);
 rebuild();saveLater();groomControls();status('Styled '+chosen.length+' locks · roots preserved');
}
function screenPoint(e){const r=renderer.domElement.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};}
function selectionStart(e){
 const r=renderer.domElement.getBoundingClientRect(),samples=sampleProjectedGuides(guides.filter(g=>!g.hidden||$('groom-hidden').checked||groomSelected.has(g.id)),p=>{const n=p.clone().project(camera),view=p.clone().applyMatrix4(camera.matrixWorldInverse);return {x:(n.x*.5+.5)*r.width,y:(.5-n.y*.5)*r.height,depth:-view.z};});
 selectionStroke={samples,path:[],before:new Set(groomSelected)};
 selectionMove(e);
}
function selectionMove(e){
 if(!selectionStroke)return;
 const p=screenPoint(e),path=selectionStroke.path,last=path.at(-1);
 if(last&&Math.hypot(p.x-last.x,p.y-last.y)<3)return;
 path.push(p);
 if(groomShape==='lasso'){
  $('groom-lasso').hidden=false;$('groom-outline').setAttribute('points',path.map(v=>v.x+','+v.y).join(' '));
 }else{
  const b=$('brush');b.hidden=false;b.style.left=p.x+'px';b.style.top=p.y+'px';b.style.width=b.style.height=groomRadius*2+'px';
  const found=selectProjected(selectionStroke.samples,[p],{radius:groomRadius,through:$('groom-through').checked});
  if(path.length===1)selectionStroke.found=new Set();
  // Sweep between samples to avoid gaps on rapid finger motion.
  if(last)for(const id of selectProjected(selectionStroke.samples,[last,p],{radius:groomRadius,through:$('groom-through').checked}))found.add(id);
  for(const id of found)selectionStroke.found.add(id);
  setSelection(combineSelection(selectionStroke.before,expandGroups(selectionStroke.found),selectionAction));
 }
}
function selectionEnd(){
 if(!selectionStroke)return;
 if(groomShape==='lasso'){
  const found=selectProjected(selectionStroke.samples,selectionStroke.path,{shape:'lasso',radius:groomRadius,through:$('groom-through').checked});
  setSelection(combineSelection(selectionStroke.before,expandGroups(found),selectionAction));
 }
 selectionStroke=null;$('groom-lasso').hidden=true;$('brush').hidden=true;
}
function selectionCancel(){if(selectionStroke){const before=selectionStroke.before;selectionStroke=null;setSelection(before);}$('groom-lasso').hidden=true;$('brush').hidden=true;}
function rebuild(){if(!scalp)return;clearTimeout(timer);timer=null;const r=createHairMesh(scalp,recipe);disposeHair(mesh);mesh=r.mesh;guides=r.guides;scene.add(mesh);
 if(mask){scene.remove(mask);mask.geometry.dispose();mask.material.dispose();}const g=generateHairGeometry(scalp,recipe,[]);for(const f of g.faces)f.materialIndex=0;mask=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:0x63d5bf,transparent:true,opacity:.46,side:THREE.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));scene.add(mask);lines();groomControls();sculptControls();$('stats').textContent=guides.filter(g=>!g.hidden).length+' guides · '+mesh.geometry.faces.length.toLocaleString()+' faces · '+Math.round(recipe.coverage.reduce((a,b)=>a+b,0)/recipe.coverage.length)+'% preset coverage'+(hasExtendedGrowth(recipe)?' + custom growth':'')+' · v0.25.0';status('Hair regenerated');}
function changed(){if(!ready)return;clearTimeout(timer);timer=setTimeout(rebuild,100);saveLater();}
function setMode(v){gestures?.reset();mode=v;document.querySelectorAll('[data-mode]').forEach(b=>{b.classList.toggle('active',b.dataset.mode===v);b.setAttribute('aria-pressed',String(b.dataset.mode===v));});$('brush').hidden=true;if(v==='paint'){$('coverage-panel').open=true;document.querySelectorAll('[data-paint]').forEach(b=>b.classList.toggle('active',Number(b.dataset.paint)===paint));}if(v==='guide')$('guide-panel').open=true;if(v==='sculpt'){$('sculpt-panel').hidden=false;$('sculpt-panel').open=true;$('sculpt-panel').scrollIntoView({block:'nearest'});sculptControls();}if(v==='groom'){$('groom-panel').hidden=false;$('groom-panel').open=true;$('groom-panel').scrollIntoView({block:'nearest'});groomControls();}lines();visibility();status(v==='paint'?'Drag on scalp to '+(paint?'add':'erase')+' coverage':v==='guide'?'Tap a guide to adjust a lock':v==='groom'?'Select locks · two fingers to navigate':v==='sculpt'?'Sculpt curve sections · two fingers to navigate':v==='pan'?'Drag to pan · pinch to zoom':'Drag to orbit · two-finger pan / pinch');}
function hit(e){const rect=renderer.domElement.getBoundingClientRect(),x=(e.clientX-rect.left)/rect.width*2-1,y=1-(e.clientY-rect.top)/rect.height*2,ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2(x,y),camera);return ray.intersectObject(body,false)[0]?.point;}
function stamp(e){const p=hit(e);if(!p)return;const c=scalpCoords(scalp,p,recipe);if(c.v>growthPaintLimit(c.a,recipe)+.015||c.v<0){status('Paint within the scalp or upper nape');return;}paintCoverage(recipe,c.u,c.v,brushRadius,paint);changed();const b=$('brush'),r=renderer.domElement.getBoundingClientRect();b.style.left=e.clientX-r.left+'px';b.style.top=e.clientY-r.top+'px';b.style.width=b.style.height=Math.max(24,brushRadius*r.height*.75)+'px';b.hidden=false;}
function pick(e){const r=renderer.domElement.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;let best=24*24,id=null;for(const g of guides.filter(g=>!g.hidden))for(const p of g.points){const n=p.clone().project(camera),d=((n.x*.5+.5)*r.width-x)**2+((.5-n.y*.5)*r.height-y)**2+Math.max(0,(n.z-.9))*35;if(d<best){best=d;id=g.id;}}selected=id;guideControls();lines();if(id)status('Selected '+id);}
function setup(){
 scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(35,1,.1,100);scene.add(new THREE.HemisphereLight(0xffffff,0x7b8491,.65));for(const [x,y,z,i] of [[4,14,9,.48],[-8,10,7,.22],[5,14,-10,.36]]){const l=new THREE.DirectionalLight(0xffffff,i);l.position.set(x,y,z);scene.add(l);}
 renderer=new THREE.WebGLRenderer({antialias:true});renderer.setClearColor(0x272d36);renderer.setPixelRatio(Math.min(1.75,window.devicePixelRatio||1));$('viewport').appendChild(renderer.domElement);new ResizeObserver(resize).observe($('viewport'));resize();
 const cv=renderer.domElement;
 const cameraZoom=factor=>{distance=clamp(distance*factor,1,40);cameraUpdate();};
 const cameraPan=(dx,dy)=>{
  const scale=2*distance*Math.tan(camera.fov*Math.PI/360)/Math.max(1,cv.clientHeight);
  const right=new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion);
  const up=new THREE.Vector3(0,1,0).applyQuaternion(camera.quaternion);
  target.addScaledVector(right,-dx*scale).addScaledVector(up,dy*scale);cameraUpdate();
 };
 gestures=attachViewportGestures(cv,{
  getMode:()=>mode,isReady:()=>ready,
  orbit:(dx,dy)=>{theta-=dx*.009;phi=clamp(phi+dy*.009,-1.45,1.45);cameraUpdate();},
  pan:cameraPan,zoom:cameraZoom,
  paintStart:e=>{undo.push({coverage:recipe.coverage.slice(),growth:recipe.growth.slice()});if(undo.length>20)undo.shift();stamp(e);},
  paintMove:stamp,paintEnd:()=>{if(timer)rebuild();},pick,selectStart:e=>mode==='sculpt'?sculptStart(e):selectionStart(e),selectMove:e=>mode==='sculpt'?sculptMove(e):selectionMove(e),selectEnd:()=>mode==='sculpt'?sculptEnd():selectionEnd(),selectCancel:()=>mode==='sculpt'?sculptCancel():selectionCancel(),
  end:()=>{$('brush').hidden=true;}
 });
 cv.addEventListener('wheel',e=>{e.preventDefault();cameraZoom(Math.exp(e.deltaY*.0015));},{passive:false});
 cv.addEventListener('webglcontextlost',e=>{e.preventDefault();gestures.reset();status('Graphics interrupted · waiting for recovery');});
 cv.addEventListener('webglcontextrestored',()=>{gestures.reset();cameraUpdate();status('Graphics restored · drag to navigate');});
 document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{gestures.reset();theta=Number(b.dataset.view);phi=0;cameraUpdate();});
 $('top').onclick=()=>{gestures.reset();phi=1.43;cameraUpdate();};$('fit').onclick=fit;
 $('zoomin').onclick=()=>{gestures.reset();cameraZoom(.8);};$('zoomout').onclick=()=>{gestures.reset();cameraZoom(1.25);};
 document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>setMode(b.dataset.mode));document.querySelectorAll('[data-paint]').forEach(b=>b.onclick=()=>{paint=Number(b.dataset.paint);document.querySelectorAll('[data-paint]').forEach(x=>x.classList.toggle('active',x===b));setMode('paint');});
 $('show-hair').onchange=$('show-guides').onchange=visibility;
 document.querySelectorAll('[data-sculpt-tool]').forEach(b=>b.onclick=()=>{sculptTool=b.dataset.sculptTool;document.querySelectorAll('[data-sculpt-tool]').forEach(x=>x.classList.toggle('active',x===b));setMode('sculpt');status(sculptTool==='move'?'Drag to move selected sections':'Select hair sections');});
 document.querySelectorAll('[data-sculpt-selection]').forEach(b=>b.onclick=()=>{sculptAction=b.dataset.sculptSelection;document.querySelectorAll('[data-sculpt-selection]').forEach(x=>x.classList.toggle('active',x===b));});
 controls('sculpt-controls',[['radius','Brush / lasso falloff radius',8,100,1,' px'],['softness','Selection softness',0,100,5,'%']],{radius:sculptRadius,softness:sculptSoftness*100},(k,v)=>{if(k==='radius')sculptRadius=v;else sculptSoftness=v/100;});
 $('sculpt-clear').onclick=()=>setSculptSelection(new Map());
 $('sculpt-forward').onclick=()=>applySculpt(new THREE.Vector3(0,0,.1));
 $('sculpt-back').onclick=()=>applySculpt(new THREE.Vector3(0,0,-.1));
 $('sculpt-lift').onclick=()=>applySculpt(null,'lift');$('sculpt-settle').onclick=()=>applySculpt(null,'settle');
 $('sculpt-expand').onclick=()=>adjustSectionVolume(.15);$('sculpt-compress').onclick=()=>adjustSectionVolume(-.15);
 $('sculpt-smooth').onclick=()=>applySculpt(null,'smooth');$('sculpt-reset').onclick=()=>applySculpt(null,'reset');
 $('sculpt-undo').onclick=()=>{if(groomUndo.length){recipe.guides=groomUndo.pop();rebuild();saveLater();}};
 
 $('groom-brush').onclick=()=>{groomShape='brush';$('groom-brush').classList.add('active');$('groom-lasso-mode').classList.remove('active');setMode('groom');};
 $('groom-lasso-mode').onclick=()=>{groomShape='lasso';$('groom-lasso-mode').classList.add('active');$('groom-brush').classList.remove('active');setMode('groom');};
 document.querySelectorAll('[data-selection]').forEach(b=>b.onclick=()=>{selectionAction=b.dataset.selection;document.querySelectorAll('[data-selection]').forEach(x=>x.classList.toggle('active',x===b));});
 controls('groom-brush-control',[['radius','Selection brush radius',8,85,1,' px']],{radius:groomRadius},(_,v)=>groomRadius=v);
 controls('groom-amount-control',[['strength','Comb / cut / smooth strength',10,100,5,'%']],{strength:groomStrength},(_,v)=>groomStrength=v);
 $('groom-hidden').onchange=lines;
 $('lock-detail').onclick=()=>{Object.assign(recipe,{lockRoundness:65,lockDefinition:48,lockContrast:40,edgeBlend:55});sync();changed();};
 $('natural-locks').onclick=()=>{Object.assign(recipe,{lockCoherence:62,lockSize:4,rootVolume:28,midVolume:22,endVolume:5,hairlineFeather:22,lockRoundness:65,lockDefinition:48,lockContrast:40,edgeBlend:55});sync();changed();};
 $('flat-locks').onclick=()=>{Object.assign(recipe,{lockCoherence:0,rootVolume:0,midVolume:0,endVolume:0,hairlineFeather:0,lockRoundness:0,lockDefinition:0,lockContrast:0,edgeBlend:0});sync();changed();};$('groom-clear').onclick=()=>setSelection(new Set());
 $('groom-select-region').onclick=()=>{const region=$('groom-region').value;setMode('groom');setSelection(combineSelection(groomSelected,new Set(guides.filter(g=>!g.tube&&(region==='all'||g.region===region)&&(!g.hidden||$('groom-hidden').checked)).map(g=>g.id)),selectionAction));};
 document.querySelectorAll('[data-groom]').forEach(b=>b.onclick=()=>applyGroom(b.dataset.groom));
 $('groom-restore-all').onclick=()=>{snapshotGroom();groomOperation(recipe,Object.keys(recipe.guides).filter(id=>recipe.guides[id].hidden),'restore');rebuild();saveLater();};
 $('groom-undo').onclick=()=>{if(groomUndo.length){recipe.guides=groomUndo.pop();rebuild();saveLater();}};
 
 for(const r of REGIONS){const o=document.createElement('option');o.textContent=o.value=r;$('region').append(o);}$('region').onchange=()=>{region=$('region').value;sync();};
 controls('brush-control',[['radius','Brush size',3,20,1,'%']],{radius:10},(_,v)=>brushRadius=v/100);
 $('side-select').onchange=()=>{editSide=$('side-select').value;syncSides();};$('side-reset').onclick=()=>{for(const side of editSide==='Both'?['Left','Right']:[editSide])recipe.sides[side]=sideDefaults();syncSides();changed();};
 const applyPreset=()=>{recipe=hairPreset($('preset').value);selected=null;undo=[];resetGroom();sync();rebuild();saveLater();fit();};$('reset').onclick=applyPreset;$('preset').onchange=applyPreset;
 $('coverage-reset').onclick=()=>{undo.push({coverage:recipe.coverage.slice(),growth:recipe.growth.slice()});recipe.coverage.fill(100);recipe.growth=recipe.growth.map(()=>0);changed();};$('undo-paint').onclick=()=>{if(undo.length){const previous=undo.pop();recipe.coverage=previous.coverage;recipe.growth=previous.growth;changed();}};
 $('region-reset').onclick=()=>{recipe.regions[region]=hairPreset().regions[region];sync();changed();};$('guide-reset').onclick=()=>{if(selected){delete recipe.guides[selected];guideControls();changed();}};
 $('name').oninput=()=>{recipe.name=$('name').value;saveLater();};for(const id of ['color','highlight'])$(id).oninput=()=>{recipe[id]=$(id).value;changed();};
 $('save').onclick=download;$('apply').onclick=()=>{if(!ready)return;try{sessionStorage.setItem(HAIR_HANDOFF,JSON.stringify({project,recipe}));draft();location.href='../?hair=1';}catch(e){status('Could not transfer. Save recipe instead.');}};
 $('open').onchange=async()=>{const f=$('open').files[0];$('open').value='';if(!f)return;try{const j=JSON.parse(await f.text());if(j.format==='parametric-hair-1'){recipe=normalizeHairRecipe(j);selected=null;undo=[];resetGroom();sync();rebuild();saveLater();fit();}else if(valid(j)){await loadShape(j);recipe=normalizeHairRecipe(j.parametricHair?.recipe||recipe);selected=null;undo=[];resetGroom();sync();rebuild();fit();}else throw Error('Choose a hairstyle recipe or Character Studio project');}catch(e){status(e.message);}};
 function frame(){requestAnimationFrame(frame);renderer.render(scene,camera);}frame();
}
async function loadShape(p){
 project=p;human.modifiers.reset();for(const [k,v] of Object.entries(p.modifiers)){const m=human.modifiers.children[k];if(m&&Number.isFinite(v))m.setValue(clamp(v,m.min,m.max));}human.targets.lastBake=0;human.onBeforeRender();human.setPose();
 const id=recordId(p.skin),record=id&&await library.get(id).catch(()=>null);if(record)human.mesh.material.materials[0]=await localSkinMaterial(record);else await human.setSkin(resources.skins.includes(p.skin)||p.skin===ALIGNED_SKIN?p.skin:ALIGNED_SKIN);
 const original=human.mesh.geometry;scalp=createScalp(original);const g=new THREE.Geometry();g.vertices=original.vertices.map(v=>v.clone());g.faceVertexUvs[0]=[];
 for(let i=0;i<original.faces.length;i++){const f=original.faces[i];if((f.oldMaterialIndex??f.materialIndex)!==0||Math.max(...[f.a,f.b,f.c].map(i=>g.vertices[i].y))<scalp.top-5.5)continue;const nf=f.clone();nf.materialIndex=0;g.faces.push(nf);g.faceVertexUvs[0].push(original.faceVertexUvs[0][i].map(v=>v.clone()));}g.computeFaceNormals();g.computeVertexNormals();if(body){scene.remove(body);body.geometry.dispose();body.material.dispose();}const mat=human.mesh.material.materials[0].clone();mat.skinning=false;mat.morphTargets=false;body=new THREE.Mesh(g,mat);scene.add(body);
 // Include fitted native eyes when available, keeping head preview in rest coordinates.
 if(eye){scene.remove(eye);eye.geometry.dispose();eye=null;}
 try{const key=p.proxies.find(k=>k.startsWith('eyes/'))||resources.proxies.find(k=>/eyes\/HighPolyEyes/.test(k));if(key){await human.proxies.toggleProxy(key,true);const proxy=human.proxies.children.find(x=>x.key===key);if(proxy?.mesh){eye=new THREE.Mesh(proxy.mesh.geometry.clone(),new THREE.MultiMaterial(proxy.mesh.material.materials.map(m=>{const n=m.clone();n.skinning=false;return n;})));scene.add(eye);}}}catch{}
 $('character').textContent=(p.name||'Character')+' · fitted scalp';
}
async function start(){setup();try{await library.open();}catch{}const p=source();project=valid(p)?p:fallback();let saved;try{saved=JSON.parse(localStorage.getItem(DRAFT)||'null');}catch{}recipe=normalizeHairRecipe(project.parametricHair?.recipe||(saved?.name===project.name?saved.recipe:null)||hairPreset());human=new Human({...resources,defaultSkin:ALIGNED_SKIN,baseUrl:'../data/'});await human.loadModel();await human.loadTargets('../data/targets/targets.runs.bin');await loadShape(project);ready=true;sync();rebuild();fit();$('loading').hidden=true;status('Ready · adjust or paint a hairstyle');}
window.addEventListener('pagehide',draft);start().catch(e=>{console.error(e);$('loading').textContent='Unable to load Hair Studio: '+e.message;status('Loading failed');});
