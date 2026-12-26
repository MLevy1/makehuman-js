import * as THREE from 'three';
import {Human} from '../../src/js/human/human.js';
import resources from 'makehuman-data/public/data/resources.json';
import {ALIGNED_SKIN} from '../skin-alignment.mjs';
import {BodyHairPainter,defaultBodyHair} from '../body-hair.js';
import {normalizeSkinTone} from '../skin-tone.js';
import {readRecovery} from '../project-recovery.js';
import {AssetLibrary,recordId,localSkinMaterial,inspectFiles} from '../asset-library.js';
import {zipSync,strToU8} from 'fflate';
import {region,settings,SIZE,MAX_REGIONS,PREVIEW_CAP,BAKE_CAP,packRegion,unpackRegion,surfaceAtlas,stamp,growthStats,generateRoots,pointOnHair,uvEnd} from './groom.js';
const $=id=>document.getElementById(id),make=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;},clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const KEY='hair-studio-groom-v1',FORMAT='hair-studio-1',library=new AssetLibrary();
let human,renderer,scene,camera,mesh,atlas,baseCanvas,painter,previewCanvas,previewTexture,hairMesh,shape,regions=[region()],selected=0,mode='paint',ready=false,busy=false,undo=[],brush={radius:14,strength:100,softness:25},controls=[],saveTimer,previewTimer,maskFrame=0;
let target=new THREE.Vector3(),theta=0,phi=0,distance=30,modelHeight=17;
const status=t=>$('status').textContent=t;
const canvas=(n)=>{const c=document.createElement('canvas');c.width=c.height=n;return c;};
function currentShape(){try{const handoff=sessionStorage.getItem('hair-studio-handoff-v1');if(handoff){sessionStorage.removeItem('hair-studio-handoff-v1');return JSON.parse(handoff);}return readRecovery(localStorage);}catch{return null;}}
function defaultShape(){return {format:'character-studio-1',name:'Default character',skin:ALIGNED_SKIN,modifiers:{'macrodetails/Gender':0},proxies:[]};}
function validShape(s){return s?.format==='character-studio-1'&&s.modifiers&&typeof s.modifiers==='object';}
function serialize(){return {format:FORMAT,character:shape,regions:regions.map(packRegion),selected};}
function parseGroom(s){if(s?.format!==FORMAT||!validShape(s.character)||!Array.isArray(s.regions)||!s.regions.length||s.regions.length>MAX_REGIONS)throw Error('Invalid Hair Studio groom');return {shape:s.character,regions:s.regions.map(unpackRegion),selected:clamp(Number.isInteger(s.selected)?s.selected:0,0,s.regions.length-1)};}
function saveLocal(){if(!ready||busy)return;try{localStorage.setItem(KEY,JSON.stringify(serialize()));status('Groom autosaved locally');}catch(e){status('Autosave unavailable; save a groom file.');}}
function scheduleSave(){clearTimeout(saveTimer);saveTimer=setTimeout(saveLocal,600);}
function download(name,blob){const url=URL.createObjectURL(blob),a=make('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),15000);}
function fileName(){return String(shape?.name||'character').replace(/[^\w-]+/g,'-').slice(0,60)||'character';}
function setBusy(value){busy=value;document.querySelectorAll('aside button,aside input,aside select,header button,header input').forEach(e=>e.disabled=value||!ready);if(!value&&ready)syncControls();}
async function task(fn){if(busy||!ready)return;setBusy(true);try{await fn();}catch(e){console.error(e);status(e.message||'Operation failed');}finally{setBusy(false);scheduleSave();}}
function cameraUpdate(){const c=Math.cos(phi);camera.position.copy(target).add(new THREE.Vector3(Math.sin(theta)*c,Math.sin(phi),Math.cos(theta)*c).multiplyScalar(distance));camera.lookAt(target);camera.updateMatrixWorld();}
function resize(){const e=$('viewport');if(!e.clientWidth||!e.clientHeight)return;camera.aspect=e.clientWidth/e.clientHeight;camera.updateProjectionMatrix();renderer.setSize(e.clientWidth,e.clientHeight);cameraUpdate();}
function fit(){mesh.geometry.computeBoundingBox();const bb=mesh.geometry.boundingBox;modelHeight=bb.max.y-bb.min.y;target.copy(bb.getCenter());distance=modelHeight*.59/Math.tan(Math.PI*35/360)/Math.min(1,camera.aspect);phi=0;cameraUpdate();}
function zoom(v){distance=clamp(distance*v,.35,modelHeight*12);cameraUpdate();}
function setupScene(){
 scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(35,1,.025,500);scene.add(new THREE.HemisphereLight(0xffffff,0x8a8f99,.80));
 for(const [x,y,z,i] of [[6,10,10,.65],[-8,2,-8,.40]]){const l=new THREE.DirectionalLight(0xffffff,i);l.position.set(x,y,z);scene.add(l);}
 renderer=new THREE.WebGLRenderer({antialias:true});renderer.setClearColor(0x262d36);renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));$('viewport').append(renderer.domElement);new ResizeObserver(resize).observe($('viewport'));resize();
 const ray=new THREE.Raycaster(),ptr=new Map();let lastPaint=null,stroke=false;
 const pan=(dx,dy)=>{const s=2*distance*Math.tan(camera.fov*Math.PI/360)/$('viewport').clientHeight,right=new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion),up=new THREE.Vector3(0,1,0).applyQuaternion(camera.quaternion);target.addScaledVector(right,-dx*s).addScaledVector(up,dy*s);cameraUpdate();};
 function cursor(e){const rect=renderer.domElement.getBoundingClientRect(),size=brush.radius*.01*2/(2*distance*Math.tan(camera.fov*Math.PI/360))*rect.height;const el=$('cursor');el.hidden=!['paint','erase','soften'].includes(mode);el.style.left=e.clientX-rect.left+'px';el.style.top=e.clientY-rect.top+'px';el.style.width=el.style.height=Math.max(10,size)+'px';}
 function dab(x,y){const rect=renderer.domElement.getBoundingClientRect();ray.setFromCamera(new THREE.Vector2((x-rect.left)/rect.width*2-1,-(y-rect.top)/rect.height*2+1),camera);const hit=ray.intersectObject(mesh)[0];if(!hit)return;const c=hit.point.toArray(),n=hit.face.normal.toArray(),r=brush.radius*.01,m=regions[selected].mask;stamp(atlas,m,c,n,r,brush.strength/100,brush.softness/100,mode);if($('mirror').checked)stamp(atlas,m,[-c[0],c[1],c[2]],[-n[0],n[1],n[2]],r,brush.strength/100,brush.softness/100,mode);queueMask();}
 function beginStroke(e){undo.push({region:regions[selected],mask:regions[selected].mask.slice()});if(undo.length>10)undo.shift();stroke=true;lastPaint={x:e.clientX,y:e.clientY};dab(e.clientX,e.clientY);}
 function endStroke(){if(stroke){stroke=false;lastPaint=null;queuePreview();scheduleSave();syncControls();}}
 const cv=renderer.domElement;
 cv.onpointerdown=e=>{if(!ready||busy)return;cv.setPointerCapture(e.pointerId);ptr.set(e.pointerId,{x:e.clientX,y:e.clientY});cursor(e);if(ptr.size===1&&['paint','erase','soften'].includes(mode)&&!e.shiftKey&&e.button===0)beginStroke(e);else if(ptr.size>1)endStroke();};
 cv.onpointermove=e=>{if(!ready||busy)return;cursor(e);if(!ptr.has(e.pointerId))return;const previous=[...ptr.values()],old=ptr.get(e.pointerId);ptr.set(e.pointerId,{x:e.clientX,y:e.clientY});const next=[...ptr.values()];if(ptr.size===2){const d=a=>Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);zoom(Math.max(1,d(previous))/Math.max(1,d(next)));pan((next[0].x+next[1].x-previous[0].x-previous[1].x)/2,(next[0].y+next[1].y-previous[0].y-previous[1].y)/2);return;}
  const dx=e.clientX-old.x,dy=e.clientY-old.y;if(stroke&&lastPaint){const len=Math.hypot(e.clientX-lastPaint.x,e.clientY-lastPaint.y),spacing=Math.max(3,brush.radius*.01/(2*distance*Math.tan(camera.fov*Math.PI/360))*cv.clientHeight*.5),count=Math.min(24,Math.max(1,Math.ceil(len/spacing)));for(let i=1;i<=count;i++)dab(lastPaint.x+(e.clientX-lastPaint.x)*i/count,lastPaint.y+(e.clientY-lastPaint.y)*i/count);lastPaint={x:e.clientX,y:e.clientY};}
  else if(mode==='pan'||e.shiftKey)pan(dx,dy);else{theta-=dx*.008;phi=clamp(phi+dy*.008,-1.55,1.55);cameraUpdate();}
 };
 for(const k of ['pointerup','pointercancel','lostpointercapture'])cv.addEventListener(k,e=>{ptr.delete(e.pointerId);endStroke();if(!ptr.size)$('cursor').hidden=true;});cv.onpointerleave=()=>{$('cursor').hidden=true;};cv.oncontextmenu=e=>e.preventDefault();cv.addEventListener('wheel',e=>{e.preventDefault();if(ready)zoom(Math.exp(e.deltaY*.0015));},{passive:false});
 document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{theta={front:0,side:Math.PI/2,back:Math.PI,top:0}[b.dataset.view];phi=b.dataset.view==='top'?1.55:0;cameraUpdate();});
 $('fit').onclick=()=>ready&&fit();$('head-focus').onclick=()=>{if(!ready)return;mesh.geometry.computeBoundingBox();target.set(0,mesh.geometry.boundingBox.max.y-modelHeight*.085,0);distance=modelHeight*.16/Math.tan(Math.PI*35/360)/Math.min(1,camera.aspect);cameraUpdate();};$('zoom-in').onclick=()=>zoom(.75);$('zoom-out').onclick=()=>zoom(1.33);
 function frame(){requestAnimationFrame(frame);if(ready||human)renderer.render(scene,camera);}frame();
}
async function loadShape(s){
 if(!validShape(s))throw Error('Choose a Character Studio project (.json)');
 const children=human.modifiers.children;human.modifiers.reset();for(const [k,v] of Object.entries(s.modifiers)){const m=children[k];if(m&&Number.isFinite(v))m.setValue(clamp(v,m.min,m.max));}
 painter.restore();const id=recordId(s.skin),local=id&&await library.get(id);
 if(id&&!local)throw Error('The imported source skin is not installed on this device.');
 if(local)human.mesh.material.materials[0]=await localSkinMaterial(local);else await human.setSkin(resources.skins.includes(s.skin)||s.skin===ALIGNED_SKIN?s.skin:ALIGNED_SKIN);
 human.targets.lastBake=0;human.onBeforeRender();
 baseCanvas=await painter.apply(human.mesh.material.materials[0],defaultBodyHair(),true,normalizeSkinTone(s.skinTone));
 const g=new THREE.Geometry(),original=human.mesh.geometry;g.vertices=original.vertices.map(v=>v.clone());g.faces=[];g.faceVertexUvs=[[]];for(let i=0;i<original.faces.length;i++){const f=original.faces[i];if((f.oldMaterialIndex??f.materialIndex)!==0)continue;const nf=f.clone();nf.materialIndex=0;nf.oldMaterialIndex=0;g.faces.push(nf);g.faceVertexUvs[0].push(original.faceVertexUvs[0][i].map(v=>v.clone()));}g.computeFaceNormals();g.computeVertexNormals();
 if(mesh){scene.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();previewTexture.dispose();}
 if(hairMesh){scene.remove(hairMesh);hairMesh.geometry.dispose();hairMesh.material.dispose();hairMesh=null;}
 previewCanvas=canvas(2048);previewTexture=new THREE.Texture(previewCanvas);previewTexture.anisotropy=4;mesh=new THREE.Mesh(g,new THREE.MeshPhongMaterial({map:previewTexture,color:0xffffff,shininess:12}));scene.add(mesh);mesh.updateMatrixWorld();
 atlas=surfaceAtlas(g);shape=s;$('character-name').textContent=(s.name||'Character')+' · unposed skin';undo=[];fit();drawMask();updatePreview();syncControls();
}
function drawMask(){if(!atlas||!baseCanvas)return;const ctx=previewCanvas.getContext('2d');ctx.clearRect(0,0,2048,2048);ctx.drawImage(baseCanvas,0,0,2048,2048);
 if($('show-mask').checked){const c=maskCanvas,d=c.getContext('2d'),pixels=d.createImageData(SIZE,SIZE),r=regions[selected];for(const i of atlas.valid)if(r.mask[i]){pixels.data[i*4]=86;pixels.data[i*4+1]=223;pixels.data[i*4+2]=187;pixels.data[i*4+3]=Math.round(r.mask[i]*.52);}d.putImageData(pixels,0,0);ctx.drawImage(c,0,0,2048,2048);}
 previewTexture.needsUpdate=true;
}
const maskCanvas=canvas(SIZE);
function queueMask(){if(maskFrame)return;maskFrame=requestAnimationFrame(()=>{maskFrame=0;drawMask();});}
function updatePreview(){if(!atlas)return;const result=generateRoots(atlas,regions,PREVIEW_CAP);
 if(hairMesh){scene.remove(hairMesh);hairMesh.geometry.dispose();hairMesh.material.dispose();}
 const roots=result.roots,segments=3,positions=new Float32Array(roots.length*segments*18),colors=new Float32Array(positions.length);let offset=0;
 // Tapered two-sided ribbons with a small minimum preview width, to remain
 // visible at mobile screen resolution. Physical diameter is used in baking.
 for(const h of roots){const color=new THREE.Color(h.r.color).multiplyScalar(h.shade);const half=Math.max(.0015,h.r.diameter*.00001)*.5;
  for(let s=0;s<segments;s++){const t0=s/segments,t1=(s+1)/segments,a=pointOnHair(h,t0),b=pointOnHair(h,t1),w0=half*(1-.8*t0),w1=half*(1-.8*t1),side=h.side;
   const a0=a.map((v,i)=>v-side[i]*w0),a1=a.map((v,i)=>v+side[i]*w0),b0=b.map((v,i)=>v-side[i]*w1),b1=b.map((v,i)=>v+side[i]*w1);
   for(const v of [a0,a1,b1,a0,b1,b0]){positions.set(v,offset);colors.set([color.r,color.g,color.b],offset);offset+=3;}
  }
 }
 const g=new THREE.BufferGeometry();g.addAttribute('position',new THREE.BufferAttribute(positions,3));g.addAttribute('color',new THREE.BufferAttribute(colors,3));hairMesh=new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:THREE.VertexColors,side:THREE.DoubleSide}));hairMesh.visible=$('show-hair').checked;scene.add(hairMesh);
 const stat=result.stats[selected]||{area:0,count:0};$('stats').textContent=stat.area.toFixed(1)+' cm² · '+Math.round(stat.count).toLocaleString()+' estimated hairs • '+roots.length.toLocaleString()+' preview strands'+(result.ratio<1?' (sampled)':'');
}
function queuePreview(){clearTimeout(previewTimer);previewTimer=setTimeout(updatePreview,100);}
function slider(parent,key,label,min,max,step,unit,get,set){const row=make('div');row.className='control';const l=make('label',label),o=make('output'),input=make('input');input.type='range';input.min=min;input.max=max;input.step=step;input.setAttribute('aria-label',label);l.append(o);row.append(l,input);parent.append(row);const sync=()=>{input.value=get();o.textContent=Number(get()).toFixed(step<1?1:0)+' '+unit;};input.oninput=()=>{set(Number(input.value));sync();};return sync;}
function syncControls(){const r=regions[selected];$('region').replaceChildren();regions.forEach((r,i)=>{const o=make('option',r.name);o.value=i;$('region').append(o);});$('region').value=selected;$('name').value=r.name;$('color').value=r.color;controls.forEach(f=>f());$('add').disabled=busy||regions.length>=MAX_REGIONS;$('delete').disabled=busy||regions.length===1;$('undo').disabled=busy||!undo.length;}
function setupControls(){
 for(const [k,l,min,max,step,unit] of [['radius','Brush radius',2,80,1,'mm'],['strength','Brush strength',5,100,1,'%'],['softness','Edge softness',0,100,1,'%']])controls.push(slider($('brush-controls'),k,l,min,max,step,unit,()=>brush[k],v=>brush[k]=v));
 for(const [k,l,min,max,step,unit] of settings)controls.push(slider($('settings'),k,l,min,max,step,unit,()=>regions[selected][k],v=>{regions[selected][k]=v;queuePreview();scheduleSave();}));
 function changed(){syncControls();drawMask();updatePreview();scheduleSave();}
 $('region').onchange=()=>{selected=Number($('region').value);changed();};$('name').onchange=()=>{regions[selected].name=$('name').value.trim()||'Growth '+(selected+1);changed();};$('color').oninput=()=>{regions[selected].color=$('color').value;queuePreview();scheduleSave();};
 $('add').onclick=()=>{if(regions.length>=MAX_REGIONS)return;regions.push(region('Growth '+(regions.length+1)));selected=regions.length-1;changed();};$('delete').onclick=()=>{if(regions.length===1||!confirm('Delete this growth region?'))return;const removed=regions.splice(selected,1)[0];undo=undo.filter(u=>u.region!==removed);selected=Math.min(selected,regions.length-1);changed();};
 $('clear').onclick=()=>{undo.push({region:regions[selected],mask:regions[selected].mask.slice()});regions[selected].mask.fill(0);changed();};$('undo').onclick=()=>{const u=undo.pop();if(u&&regions.includes(u.region)){u.region.mask=u.mask;selected=regions.indexOf(u.region);changed();}};
 $('show-mask').onchange=drawMask;$('show-hair').onchange=()=>{if(hairMesh)hairMesh.visible=$('show-hair').checked;};document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{mode=b.dataset.mode;document.querySelectorAll('[data-mode]').forEach(x=>x.classList.toggle('active',x===b));});
 $('save').onclick=()=>{download(fileName()+'-groom.json',new Blob([JSON.stringify(serialize())],{type:'application/json'}));status('Editable groom saved');};
 $('open').onchange=()=>{const f=$('open').files[0];$('open').value='';if(!f)return;task(async()=>{const s=JSON.parse(await f.text());if(s.format===FORMAT){const g=parseGroom(s);await loadShape(g.shape);regions=g.regions;selected=g.selected;}else{await loadShape(s);}changed();status('Character / groom opened');});};
 $('png').onclick=()=>task(async()=>{download(fileName()+'-hair.png',await bake());status('Skin PNG exported');});
 $('zip').onclick=()=>task(async()=>{const files=await skinFiles();download(fileName()+'-hair-skin.zip',new Blob([zipSync(Object.fromEntries(files),{level:0})],{type:'application/zip'}));status('Importable skin ZIP exported');});
 $('install').onclick=()=>task(async()=>{if(!library.db)throw Error('Local asset library unavailable. Export the skin ZIP instead.');const files=await skinFiles(),r=await inspectFiles(files,human.mesh.geometry.vertices.length);if(!r.records.length)throw Error(r.errors.join('; '));await library.write(r.records);status('Installed '+r.records[0].name+' · select it in Character Studio → Appearance → Skin');alert('Baked skin installed. Return to Character Studio, open Appearance → Skin, select '+r.records[0].name+'. Reset complexion and old body-hair overlays to avoid applying them twice.');});
}
async function bake(){status('Baking projected strands into skin…');await new Promise(r=>setTimeout(r,25));const c=canvas(2048),ctx=c.getContext('2d');ctx.drawImage(baseCanvas,0,0,2048,2048);const {roots,ratio}=generateRoots(atlas,regions,BAKE_CAP);const scale=2048/atlas.size;ctx.lineCap='round';
 for(const h of roots){const color=new THREE.Color(h.r.color).multiplyScalar(h.shade);ctx.strokeStyle='#'+color.getHexString();ctx.globalAlpha=Math.min(.90,.56/Math.sqrt(ratio));const [dx,dy]=uvEnd(h),x=h.u*2048,y=h.v*2048;const width= Math.max(.20, h.r.diameter*.00001* Math.sqrt(h.f.area?Math.abs(h.f.den)/2/h.f.area:1)*scale);ctx.lineWidth=Math.min(2.5,width);
  // Trace short projected segments only while the UV pixels remain near the
  // originating surface; stop at seams rather than paint unrelated islands.
  const steps=Math.max(1,Math.min(24,Math.ceil(Math.hypot(dx,dy))));ctx.beginPath();ctx.moveTo(x,y);let moved=false;for(let i=1;i<=steps;i++){const t=i/steps,px=x+dx*scale*t-dy*scale*Math.sin(t*Math.PI)*h.bend,py=y+dy*scale*t+dx*scale*Math.sin(t*Math.PI)*h.bend;const ax=Math.floor(px/scale),ay=Math.floor(py/scale);if(ax<0||ay<0||ax>=atlas.size||ay>=atlas.size)break;const idx=ay*atlas.size+ax;if(atlas.ids[idx]<0||Math.hypot(atlas.xyz[idx*3]-h.p[0],atlas.xyz[idx*3+1]-h.p[1],atlas.xyz[idx*3+2]-h.p[2])>h.len*1.8+.035)break;ctx.lineTo(px,py);moved=true;}if(!moved)ctx.lineTo(x+.12,y+.12);ctx.stroke();
 }ctx.globalAlpha=1;return new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('PNG export failed')),'image/png'));}
async function skinFiles(){const png=new Uint8Array(await (await bake()).arrayBuffer()),name=fileName()+'-groomed-skin';return new Map([['skins/'+name+'.mhmat',strToU8('name '+name+'\ndiffuseColor 1 1 1\ndiffuseTexture '+name+'.png\n')],['skins/'+name+'.png',png]]);}
async function start(){
 setupScene();setupControls();setBusy(true);let saved;try{saved=parseGroom(JSON.parse(localStorage.getItem(KEY)||'null'));}catch{}
 const current=currentShape();if(saved){regions=saved.regions;selected=saved.selected;}const initial=(new URLSearchParams(location.search).has('current')?current:null)||saved?.shape||current||defaultShape();
 try{await library.open();}catch{}
 human=new Human({...resources,defaultSkin:ALIGNED_SKIN,baseUrl:'../data/'});await human.loadModel();painter=new BodyHairPainter(human.mesh.geometry);scene.add(human);camera.position.set(0,10,40);camera.lookAt(new THREE.Vector3(0,10,0));renderer.render(scene,camera);await human.loadTargets('../data/targets/targets.runs.bin');
 // Render once to initialize the engine's geometry buffer, then remove its
 // scene object; the editor uses a static, unposed body-only surface.
 scene.remove(human);await loadShape(initial);ready=true;$('loading').hidden=true;setBusy(false);status('Ready · paint a growth area');scheduleSave();
}
window.addEventListener('pagehide',()=>{clearTimeout(saveTimer);saveLocal();});document.addEventListener('visibilitychange',()=>{if(document.hidden){clearTimeout(saveTimer);saveLocal();}});
start().catch(e=>{console.error(e);$('loading').textContent='Unable to load: '+e.message;status('Loading failed');});
