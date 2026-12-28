import * as THREE from 'three';
import {attachViewportGestures} from './viewport-gestures.js';
import {Human} from '../../src/js/human/human.js';
import resources from 'makehuman-data/public/data/resources.json';
import {ALIGNED_SKIN} from '../skin-alignment.mjs';
import {AssetLibrary,recordId,localSkinMaterial} from '../asset-library.js';
import {readRecovery} from '../project-recovery.js';
import {hairPreset,normalizeHairRecipe,createScalp,generateGuides,generateHairGeometry,createHairMesh,disposeHair,scalpCoords,paintCoverage,growthPaintLimit,hasExtendedGrowth,sideDefaults,REGIONS,HAIR_HANDOFF,HAIR_SOURCE} from '../parametric-hair.js';
const $=id=>document.getElementById(id),clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),status=t=>$('status').textContent=t;
let gestures,human,body,eye,scalp,mesh,guideLines,selectedLine,mask,scene,camera,renderer,project,recipe=hairPreset(),guides=[],ready=false,mode='orbit',region='Crown',editSide='Both',selected=null,paint=0,brushRadius=.095,undo=[],timer,saveTimer,theta=.4,phi=0,distance=8,target=new THREE.Vector3();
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
function guideControls(){const picked=guides.find(g=>g.id===selected),enabled=!!selected&&!picked?.tube;$('guide-name').textContent=picked?.tube?'Bundle · use Shape & part controls':enabled?'Guide '+selected+' · '+(picked?.region||'hidden'):'Pick a guide in the preview.';$('guide-reset').disabled=!enabled;const v=recipe.guides[selected]||{length:100,sweep:0,lift:0};controls('guide-controls',(recipe.style==='loose'||picked?.sideLock)?guideFields:guideFields.filter(f=>f[0]!=='length'),v,(k,n)=>{if(selected){recipe.guides[selected]={...(recipe.guides[selected]||{length:100,sweep:0,lift:0}),[k]:n};changed();}});$('guide-controls').querySelectorAll('input').forEach(e=>e.disabled=!enabled);}
function syncSides(){const sides=editSide==='Both'?['Left','Right']:[editSide];const values={};for(const f of sideFields)values[f[0]]=Math.round(sides.reduce((sum,k)=>sum+recipe.sides[k][f[0]],0)/sides.length);controls('side-controls',sideFields,values,(k,v)=>{for(const side of sides)recipe.sides[side][k]=v;changed();});}
function sync(){ $('preset').value=recipe.preset||'loose';$('name').value=recipe.name;$('color').value=recipe.color;$('highlight').value=recipe.highlight;const tied=recipe.style!=='loose',shape=tied?[
 ['tieHeight','Gathering height',0,100,1,'%'],
 ...(recipe.style==='doubleBraid'?[['tieSpacing','Braid spacing',25,100,1,'%']]:[['tieOffset','Gathering side',-75,75,1,'%']]),
 ...(recipe.style==='bun'?[['bunSize','Bun diameter',5,14,.5,' cm'],['bunTwist','Fold angle',0,100,1,'%'],['bunFullness','Bun fullness',0,100,1,'%']]:recipe.style==='ponytail'?[['ponyLength','Ponytail length',12,65,1,' cm'],['ponyWidth','Ponytail thickness',2,9,.5,' cm'],['ponyWave','Ponytail waves',0,100,1,'%']]:[['braidLength','Braid length',12,58,1,' cm'],['braidWidth','Braid width',2,8,.5,' cm'],['braidPitch','Weave spacing',3,10,.5,' cm']]),
 ...(['bun','ponytail'].includes(recipe.style)?[['sleekness','Sleekness',0,100,1,'%']]:[]),
 ...fields.filter(f=>['part','partLength','partExposure','sweep','volume'].includes(f[0]))]:fields;
 controls('shape-controls',shape,recipe,changed);controls('coverage-controls',[['hairline','Hairline height',-20,20,1,'°'],...(tied?[['edgeSoftness','Hairline softness',0,100,1,'%']]:[])],recipe,changed);$('side-panel').hidden=!tied;if(tied)syncSides();controls('strand-controls',[['density','Density',10,100,1,'%'],['cardWidth','Card width',5,30,1,' mm'],['highlights','Highlights',0,100,1,'%']],recipe,changed);controls('region-controls',tied?regionFields.filter(f=>['density','volume','sweep'].includes(f[0])):regionFields,recipe.regions[region],changed);guideControls();}
function cameraUpdate(){const c=Math.cos(phi);camera.position.copy(target).add(new THREE.Vector3(Math.sin(theta)*c,Math.sin(phi),Math.cos(theta)*c).multiplyScalar(distance));camera.lookAt(target);camera.updateMatrixWorld(true);}
function resize(){const v=$('viewport');if(!renderer||!v.clientWidth||!v.clientHeight)return;camera.aspect=v.clientWidth/v.clientHeight;camera.updateProjectionMatrix();renderer.setSize(v.clientWidth,v.clientHeight);cameraUpdate();}
function fit(){gestures?.reset();if(!scalp)return;let extent=Math.min(4.8,Math.max(2.9,recipe.length/10+1.25));target.copy(scalp.center);
 if(recipe.style!=='loose'&&mesh?.geometry.boundingBox){const b=mesh.geometry.boundingBox;extent=Math.max(3.0,b.max.y-b.min.y+1.0,b.max.x-b.min.x+.6,b.max.z-b.min.z+.6);target.y=Math.min(b.max.y-extent*.36,(b.max.y+b.min.y)*.5-.10);target.z=(b.max.z+b.min.z)*.5;}else target.y-=extent*.32;distance=extent/(2*Math.tan(camera.fov*Math.PI/360))/Math.min(1,camera.aspect)*1.26;cameraUpdate();}
function removeLine(line){if(line){scene.remove(line);line.geometry.dispose();line.material.dispose();}}
function lines(){removeLine(guideLines);removeLine(selectedLine);guideLines=selectedLine=null;const g=new THREE.Geometry();for(const guide of guides)for(let j=1;j<guide.points.length;j++)g.vertices.push(guide.points[j-1],guide.points[j]);guideLines=new THREE.LineSegments(g,new THREE.LineBasicMaterial({color:0x82d8c4,transparent:true,opacity:.46,depthTest:false}));scene.add(guideLines);
 const sel=guides.find(g=>g.id===selected);if(sel){const gg=new THREE.Geometry();gg.vertices=sel.points;selectedLine=new THREE.Line(gg,new THREE.LineBasicMaterial({color:0xffdc83,depthTest:false,linewidth:3}));selectedLine.renderOrder=10;scene.add(selectedLine);}visibility();}
function visibility(){if(mesh)mesh.visible=mode!=='paint'&&$('show-hair').checked;if(mask)mask.visible=mode==='paint';if(guideLines)guideLines.visible=mode!=='paint'&&($('show-guides').checked||mode==='guide');if(selectedLine)selectedLine.visible=mode!=='paint';}
function rebuild(){if(!scalp)return;clearTimeout(timer);timer=null;const r=createHairMesh(scalp,recipe);disposeHair(mesh);mesh=r.mesh;guides=r.guides;scene.add(mesh);
 if(mask){scene.remove(mask);mask.geometry.dispose();mask.material.dispose();}const g=generateHairGeometry(scalp,recipe,[]);for(const f of g.faces)f.materialIndex=0;mask=new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:0x63d5bf,transparent:true,opacity:.46,side:THREE.DoubleSide,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}));scene.add(mask);lines();$('stats').textContent=guides.length+' guides · '+mesh.geometry.faces.length.toLocaleString()+' faces · '+Math.round(recipe.coverage.reduce((a,b)=>a+b,0)/recipe.coverage.length)+'% preset coverage'+(hasExtendedGrowth(recipe)?' + custom growth':'')+' · v0.21.6';status('Hair regenerated');}
function changed(){if(!ready)return;clearTimeout(timer);timer=setTimeout(rebuild,100);saveLater();}
function setMode(v){gestures?.reset();mode=v;document.querySelectorAll('[data-mode]').forEach(b=>{b.classList.toggle('active',b.dataset.mode===v);b.setAttribute('aria-pressed',String(b.dataset.mode===v));});$('brush').hidden=true;if(v==='paint'){$('coverage-panel').open=true;document.querySelectorAll('[data-paint]').forEach(b=>b.classList.toggle('active',Number(b.dataset.paint)===paint));}if(v==='guide')$('guide-panel').open=true;visibility();status(v==='paint'?'Drag on scalp to '+(paint?'add':'erase')+' coverage':v==='guide'?'Tap a guide to adjust a lock':v==='pan'?'Drag to pan · pinch to zoom':'Drag to orbit · two-finger pan / pinch');}
function hit(e){const rect=renderer.domElement.getBoundingClientRect(),x=(e.clientX-rect.left)/rect.width*2-1,y=1-(e.clientY-rect.top)/rect.height*2,ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2(x,y),camera);return ray.intersectObject(body,false)[0]?.point;}
function stamp(e){const p=hit(e);if(!p)return;const c=scalpCoords(scalp,p,recipe);if(c.v>growthPaintLimit(c.a,recipe)+.015||c.v<0){status('Paint within the scalp or upper nape');return;}paintCoverage(recipe,c.u,c.v,brushRadius,paint);changed();const b=$('brush'),r=renderer.domElement.getBoundingClientRect();b.style.left=e.clientX-r.left+'px';b.style.top=e.clientY-r.top+'px';b.style.width=b.style.height=Math.max(24,brushRadius*r.height*.75)+'px';b.hidden=false;}
function pick(e){const r=renderer.domElement.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;let best=24*24,id=null;for(const g of guides)for(const p of g.points){const n=p.clone().project(camera),d=((n.x*.5+.5)*r.width-x)**2+((.5-n.y*.5)*r.height-y)**2+Math.max(0,(n.z-.9))*35;if(d<best){best=d;id=g.id;}}selected=id;guideControls();lines();if(id)status('Selected '+id);}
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
  paintMove:stamp,paintEnd:()=>{if(timer)rebuild();},pick,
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
 for(const r of REGIONS){const o=document.createElement('option');o.textContent=o.value=r;$('region').append(o);}$('region').onchange=()=>{region=$('region').value;sync();};
 controls('brush-control',[['radius','Brush size',3,20,1,'%']],{radius:10},(_,v)=>brushRadius=v/100);
 $('side-select').onchange=()=>{editSide=$('side-select').value;syncSides();};$('side-reset').onclick=()=>{for(const side of editSide==='Both'?['Left','Right']:[editSide])recipe.sides[side]=sideDefaults();syncSides();changed();};
 const applyPreset=()=>{recipe=hairPreset($('preset').value);selected=null;undo=[];sync();rebuild();saveLater();fit();};$('reset').onclick=applyPreset;$('preset').onchange=applyPreset;
 $('coverage-reset').onclick=()=>{undo.push({coverage:recipe.coverage.slice(),growth:recipe.growth.slice()});recipe.coverage.fill(100);recipe.growth=recipe.growth.map(()=>0);changed();};$('undo-paint').onclick=()=>{if(undo.length){const previous=undo.pop();recipe.coverage=previous.coverage;recipe.growth=previous.growth;changed();}};
 $('region-reset').onclick=()=>{recipe.regions[region]=hairPreset().regions[region];sync();changed();};$('guide-reset').onclick=()=>{if(selected){delete recipe.guides[selected];guideControls();changed();}};
 $('name').oninput=()=>{recipe.name=$('name').value;saveLater();};for(const id of ['color','highlight'])$(id).oninput=()=>{recipe[id]=$(id).value;changed();};
 $('save').onclick=download;$('apply').onclick=()=>{if(!ready)return;try{sessionStorage.setItem(HAIR_HANDOFF,JSON.stringify({project,recipe}));draft();location.href='../?hair=1';}catch(e){status('Could not transfer. Save recipe instead.');}};
 $('open').onchange=async()=>{const f=$('open').files[0];$('open').value='';if(!f)return;try{const j=JSON.parse(await f.text());if(j.format==='parametric-hair-1'){recipe=normalizeHairRecipe(j);selected=null;undo=[];sync();rebuild();saveLater();fit();}else if(valid(j)){await loadShape(j);recipe=normalizeHairRecipe(j.parametricHair?.recipe||recipe);selected=null;undo=[];sync();rebuild();fit();}else throw Error('Choose a hairstyle recipe or Character Studio project');}catch(e){status(e.message);}};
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
