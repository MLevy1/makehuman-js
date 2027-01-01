import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createMaterialOverrides} from './materials.js';
import {buildEnvironments} from './environment.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {DURATION,FPS,defaults,settings,dimensions,chooseClips,timeline,cameraJitter,codecCandidates,clamp,validateGLB,photoCamera,photoPresets} from './benchmark.mjs';

const $=id=>document.getElementById(id),out=$('output'),ctx=out.getContext('2d',{alpha:false}),loader=new GLTFLoader();
const KEY='cinematic-benchmark-settings-v1',DB='cinematic-benchmark-v1';
let materialOverrides=null;
let s=settings(), model=null,mixer=null,clips=[],actions={},assetName='',size=1,baseY=0,time=0,playing=false,epoch=0,recording=null,downloadURL=null,loadToken=0,busy=false,frameNeeded=true;
try{s=settings(JSON.parse(localStorage.getItem(KEY)||'{}'));}catch{}
let renderer;
try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,premultipliedAlpha:true,preserveDrawingBuffer:true,powerPreference:'high-performance'});}
catch(e){$('status').textContent='WebGL 2 is unavailable in this browser. Try a device with WebGL 2 enabled.';throw e;}
renderer.setClearColor(0x000000,0);renderer.setPixelRatio(1);renderer.setSize(1280,960,false);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
const scene=new THREE.Scene();scene.background=new THREE.Color(0xb5c6ce);scene.fog=new THREE.FogExp2(0xb5c6ce,.018);
const cam=new THREE.PerspectiveCamera(38,4/3,.05,100),root=new THREE.Group();scene.add(root);
const lighting=new THREE.HemisphereLight(0xeaf3ff,0x6d705e,2.1);scene.add(lighting);
const sun=new THREE.DirectionalLight(0xffe6ca,2.8);sun.position.set(-4,8,5);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);sun.shadow.camera.left=-8;sun.shadow.camera.right=8;sun.shadow.camera.top=8;sun.shadow.camera.bottom=-8;sun.shadow.camera.near=.5;sun.shadow.camera.far=30;sun.shadow.normalBias=.025;sun.shadow.bias=-.0001;sun.shadow.radius=3;scene.add(sun,sun.target);
const pmrem=new THREE.PMREMGenerator(renderer),room=new RoomEnvironment(),env=pmrem.fromScene(room,.07);
const environments=buildEnvironments(scene,renderer,pmrem,env.texture);room.dispose();pmrem.dispose();
const fill=new THREE.DirectionalLight(0xc4d5e7,.5);fill.position.set(5,3,-4);scene.add(fill);
const contactCanvas=document.createElement('canvas');contactCanvas.width=contactCanvas.height=128;const cg=contactCanvas.getContext('2d'),gradient=cg.createRadialGradient(64,64,0,64,64,60);gradient.addColorStop(0,'rgba(0,0,0,.48)');gradient.addColorStop(.35,'rgba(0,0,0,.26)');gradient.addColorStop(1,'rgba(0,0,0,0)');cg.fillStyle=gradient;cg.fillRect(0,0,128,128);
const contact=new THREE.Mesh(new THREE.PlaneGeometry(1.1,.78),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(contactCanvas),transparent:true,depthWrite:false,opacity:.6,polygonOffset:true,polygonOffsetFactor:-1}));contact.rotation.x=-Math.PI/2;contact.position.y=.005;contact.visible=false;scene.add(contact);
// Transparent 3D plane catches the moving character's real shadow. The
// plate is composited in the canvas, not projected onto a moving camera.
const shadowCatcher=new THREE.Mesh(new THREE.PlaneGeometry(40,40),new THREE.ShadowMaterial({color:0x24314a,opacity:.46,depthWrite:false}));shadowCatcher.rotation.x=-Math.PI/2;shadowCatcher.position.y=-.001;shadowCatcher.receiveShadow=true;shadowCatcher.visible=false;scene.add(shadowCatcher);
const composite=document.createElement('canvas'),compositeCtx=composite.getContext('2d',{alpha:false});
const plates=new Map();let plateLoading=false,plateToken=0,customPlateName='';
const photoControls=['photoDistance','photoHeight','photoHorizon','photoFov','photoAngle','photoShadow','photoLight'];
const plateActive=()=>s.plate!=='none'&&plates.has(s.plate);
function decodeImage(url){return new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(Error('Could not decode photo. Choose a JPEG, PNG or WebP image.'));im.src=url;});}
async function loadCustomPhoto(file,save=true){
 if(!file||recording)return;if(file.size>30*1024*1024){status('Photo exceeds the 30 MB limit.');return;}
 const url=URL.createObjectURL(file);try{const im=await decodeImage(url);if(recording)return;plates.set('custom',im);customPlateName=file.name;await choosePlate('custom',save);if(save)try{await assetStore('put',{name:file.name,blob:file},'photo');}catch{status('Photo loaded, but local recovery is unavailable.');}}catch(e){status(e.message);}finally{URL.revokeObjectURL(url);}
}
async function choosePlate(mode,reset=true){
 if(recording)return;const token=++plateToken;stopPlay();plateLoading=true;transport();
 try{
  if(mode!=='none'&&!plates.has(mode)){if(mode==='custom'){status('Choose a local photo first.');return;}
   const im=await decodeImage('./plates/'+mode+'.jpg');if(token!==plateToken)return;plates.set(mode,im);}
  if(token!==plateToken)return;
  s.plate=mode;if(mode!=='none'&&reset){Object.assign(s,photoPresets[mode]);s.light='sun';}
  updateSettings();persist();
  if(reset)status(mode==='none'?'3D environment restored.':(mode==='custom'?customPlateName:mode==='beach'?'Beach':'Dock')+' · fixed-camera photographic plate.');
 }catch(e){if(token===plateToken){status(e.message);s.plate='none';updateSettings();persist();}}
 finally{if(token===plateToken){plateLoading=false;updatePhotoUI();transport();frameNeeded=true;}}
}
function updatePhotoUI(){
 const active=plateActive();
 document.querySelectorAll('[data-plate]').forEach(b=>{const on=b.dataset.plate===s.plate;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on));b.disabled=!!recording||plateLoading;});
 $('photo-controls').hidden=!active;$('photo-mode-note').hidden=!active;
 $('photo-mode-note').textContent=active?(s.plate==='custom'?customPlateName+' · ':'')+'Fixed camera · static background. Adjust framing and light below.':'';
 for(const key of photoControls){$(key).value=s[key];$(key+'-out').textContent=key==='photoAngle'||key==='photoFov'?s[key]+'°':key==='photoHorizon'||key==='photoShadow'?Math.round(s[key]*100)+'%':key==='photoLight'?s[key].toFixed(2)+'×':s[key].toFixed(2)+' m';}
 for(const key of ['shot','angle','shake'])$(key).disabled=active||!!recording;
 $('photo-file').disabled=!!recording||plateLoading;
 $('photo-remove').hidden=!plates.has('custom');
}
function random(seed=7){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
const noise=document.createElement('canvas');noise.width=noise.height=128;const ng=noise.getContext('2d'),noisePattern=ng.createImageData(128,128);
function paintNoise(frame){
 const r=random(1234+frame*123);for(let i=0;i<noisePattern.data.length;i+=4){const v=r()<.5?0:255;noisePattern.data[i]=noisePattern.data[i+1]=noisePattern.data[i+2]=v;noisePattern.data[i+3]=4+r()*9;}ng.putImageData(noisePattern,0,0);
}
function status(msg){$('status').textContent=msg;}
function persist(){try{localStorage.setItem(KEY,JSON.stringify(s));}catch{}}
function db(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB,1);req.onupgradeneeded=()=>req.result.createObjectStore('assets');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
async function assetStore(mode,value,key='current'){const d=await db();try{return await new Promise((resolve,reject)=>{const tx=d.transaction('assets',mode==='get'?'readonly':'readwrite'),st=tx.objectStore('assets');const q=mode==='get'?st.get(key):mode==='put'?st.put(value,key):st.delete(key);let result;q.onsuccess=()=>result=q.result;tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}finally{d.close();}}
const materialControls=['skinRoughness','hairRoughness','skinScatter','skinVariation','hairAnisotropy','hairDirection'];
function updateSettings(){
 for(const k of ['height','heading','offset','speed','rate','shot','angle','shake','exposure','notes'])$(k).value=s[k];
 for(const [k,value] of [['heading',s.heading+'°'],['offset',s.offset+' cm'],['speed',s.speed.toFixed(2)+' m/s'],['rate',s.rate.toFixed(2)+'×'],['shake',s.shake+'%'],['exposure',s.exposure.toFixed(2)+'×']])$(k+'-out').textContent=value;
 document.querySelectorAll('[data-quality]').forEach(b=>{const on=b.dataset.quality===s.quality;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on));b.disabled=!!recording;});
 for(const c of document.querySelectorAll('[data-review]'))c.checked=!!s.review[c.dataset.review];
 const [w,h]=dimensions(s.quality);if(out.width!==w||out.height!==h){out.width=w;out.height=h;}if(renderer.domElement.width!==w||renderer.domElement.height!==h)renderer.setSize(w,h,false); $('format').textContent=w+' × '+h+' · 30 fps';
 renderer.toneMappingExposure=s.exposure;applyEnvironment(s.light);updatePhotoUI();
 document.querySelectorAll('[data-light]').forEach(b=>{const on=b.dataset.light===s.light;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on));b.disabled=!!recording;});
 for(const key of materialControls){$(key).value=s[key];$(key+'-out').textContent=key==='hairDirection'?s[key]+'°':s[key].toFixed(2);}
 for(const b of document.querySelectorAll('[data-material-mode]')){const on=b.dataset.materialMode===s.materialMode;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on));b.disabled=!!recording;}
 materialOverrides?.apply(s.materialMode,s);updateMaterialStatus();
 if(model){root.scale.setScalar(s.height/100/size);model.position.y=baseY;root.position.y=s.offset/100;}
 frameNeeded=true;
}
function applyEnvironment(mode){
 const photo=plateActive();environments.set(mode,photo);shadowCatcher.visible=photo;shadowCatcher.material.opacity=s.photoShadow*(mode==='sun'?1:mode==='soft'?.4:.55);const studio=mode==='studio',direct=mode==='sun';
 sun.color.set(direct?0xffe5bb:studio?0xffffff:0xe4ebf2);sun.intensity=direct?3.45:studio?1.25:.75;
 lighting.color.set(studio?0xf0f0f0:direct?0xbad7ff:0xdbe5ee);lighting.groundColor.set(studio?0x9d9d9d:0x85845e);
 lighting.intensity=direct?1.25:studio?1.45:1.9;fill.color.set(studio?0xffffff:0xd6e4ef);fill.intensity=studio?.65:direct?.16:.65;
 scene.environmentIntensity=studio?.5:direct?.45:.65;contact.material.opacity=studio?.53:direct?.4:.7;
 if(photo){
  // The image itself is not relit; a sandy or timber ground bounce helps the
  // model inherit the plate's light palette. Keep adjustable exposure separate.
  lighting.groundColor.set(s.plate==='beach'?0xb6a488:s.plate==='dock'?0x9c9286:0x9d9687);
  sun.intensity*=s.photoLight;lighting.intensity*=s.photoLight;fill.intensity*=s.photoLight;scene.environmentIntensity*=s.photoLight;
 }
 sun.shadow.normalBias=.018;sun.shadow.bias=-.00015;
}
function disposeModel(){if(!model)return;materialOverrides?.dispose();materialOverrides=null;renderMaterialList();mixer?.stopAllAction();mixer?.uncacheRoot(model);root.remove(model);const disposed=new Set();model.traverse(o=>{for(const m of Array.isArray(o.material)?o.material:[o.material])if(m&&!disposed.has(m)){for(const v of Object.values(m))if(v?.isTexture&&!disposed.has(v)){v.dispose();disposed.add(v);}m.dispose();disposed.add(m);}if(o.geometry&&!disposed.has(o.geometry)){o.geometry.dispose();disposed.add(o.geometry);}});model=null;mixer=null;clips=[];actions={};}
function transport(){
 const on=!!model&&!busy&&!plateLoading;$('play').disabled=!on||!!recording;$('restart').disabled=!on||!!recording;$('time').disabled=!on||!!recording;$('record').disabled=!on;$('still').disabled=!on||!!recording;$('clear').disabled=!on||!!recording;$('idle').disabled=!model||!clips.length||!!recording;$('walk').disabled=!model||!clips.length||!!recording;$('play').textContent=playing?'Pause':'Play';$('record').textContent=recording?'Stop recording':'Record 10-second clip';document.body.classList.toggle('recording',!!recording);$('compare').disabled=!on||!!recording;$('compare-materials').disabled=!on||!!recording;document.querySelectorAll('[data-material-mode]').forEach(b=>b.disabled=!!recording);document.querySelectorAll('[data-light]').forEach(b=>b.disabled=!!recording);updatePhotoUI();
}
function normalizeClip(clip,height){
 // Remove net horizontal root drift only, preserving hip sway and vertical motion.
 const result=clip.clone();for(const track of result.tracks){
  if(!/position$/.test(track.name)||!/(hips|pelvis|root|armature|mixamorigHips)/i.test(track.name)||track.getValueSize()!==3||track.times.length<2)continue;
  const v=track.values,n=v.length,dx=v[n-3]-v[0],dz=v[n-1]-v[2];if(Math.hypot(dx,dz)<height*.08)continue;
  const duration=track.times[track.times.length-1]-track.times[0];if(!duration)continue;
  for(let j=0;j<track.times.length;j++){const f=(track.times[j]-track.times[0])/duration;v[j*3]-=dx*f;v[j*3+2]-=dz*f;}
 }
 return result;
}
function chooseActions(){
 if(!mixer)return;mixer.stopAllAction();actions={};
 for(const key of ['idle','walk']){const found=clips.find(c=>c.name===s[key]);if(found){const a=mixer.clipAction(found);a.enabled=true;a.setLoop(THREE.LoopRepeat,Infinity);a.play();actions[key]=a;}}
 $('motion-note').textContent=actions.walk?'Walking clip selected. Adjust travel speed to reduce foot sliding. The 10-second shot eases from idle into walking, then stops.':clips.length?'Choose a walking clip to enable travel. Idle-only playback stays stationary.':'This GLB contains no animation. The scene is still usable for lighting comparisons; export an animated GLB from Animation Studio to test motion.';
 frameNeeded=true;
}
async function loadFile(file,save=true){
 if(!file||recording)return;if(file.size>200*1024*1024){status('GLB exceeds the 200 MB benchmark limit.');return;}const token=++loadToken;busy=true;playing=false;transport();status('Loading '+file.name+'…');
 try{
  const buffer=await file.arrayBuffer();if(token!==loadToken)return;validateGLB(buffer);
  const gltf=await loader.parseAsync(buffer,'');if(token!==loadToken)return;
  const next=gltf.scene;next.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(next);const h=box.max.y-box.min.y;if(!(h>1e-5)||!Number.isFinite(h))throw Error('The model has no usable geometry.');
  disposeModel();size=h;const center=box.getCenter(new THREE.Vector3());baseY=-box.min.y;model=new THREE.Group();next.position.x-=center.x;next.position.z-=center.z;model.add(next);root.add(model);model.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;if(o.isSkinnedMesh)o.frustumCulled=false;}});
  materialOverrides=createMaterialOverrides(model,file.name+'|'+file.size,s.materialRoles);renderMaterialList();
  mixer=new THREE.AnimationMixer(next);clips=gltf.animations.map((c,i)=>{const x=normalizeClip(c,size);x.name=c.name?c.name+' ['+(i+1)+']':'Animation '+(i+1);return x;});
  assetName=file.name;$('model-name').textContent=assetName+' · '+clips.length+' animation'+(clips.length===1?'':'s');
  for(const key of ['idle','walk']){const selected=s[key],el=$(key);el.replaceChildren(new Option(key==='idle'?'None (rest pose)':'None (no travel)',''));for(const c of clips)el.add(new Option(c.name,c.name));s[key]=clips.some(c=>c.name===selected)?selected:chooseClips(clips.map(c=>c.name))[key];el.value=s[key];}
  chooseActions();updateSettings();persist();time=0;$('empty').hidden=true;frameNeeded=true;
  status('Loaded '+assetName+'. '+(actions.walk?'Ready for benchmark.':'Select walking animation if available.'));
  if(save&&$('remember').checked){try{await assetStore('put',{name:file.name,blob:file});if(token===loadToken)status('Loaded '+assetName+' · saved locally.');}catch{status('Model loaded, but local recovery storage is unavailable.');}}
 }catch(e){if(token===loadToken)status('Import failed: '+e.message);}
 finally{if(token===loadToken){busy=false;transport();frameNeeded=true;}}
}
function poseAt(t){
 const path=timeline(t,s,!!actions.walk);
 if(model){
  root.rotation.y=path.yaw+THREE.MathUtils.degToRad(s.heading);root.position.set(path.x,s.offset/100,path.z);root.scale.setScalar(s.height/100/size);
  if(mixer){if(actions.idle&&actions.idle===actions.walk){actions.idle.time=(path.walkTime||path.idleTime)%Math.max(.001,actions.idle.getClip().duration);actions.idle.setEffectiveWeight(1);}else{
   if(actions.idle){actions.idle.time=path.idleTime%Math.max(.001,actions.idle.getClip().duration);actions.idle.enabled=true;actions.idle.setEffectiveWeight(actions.walk?1-path.walk:1);}
   if(actions.walk){actions.walk.time=path.walkTime%Math.max(.001,actions.walk.getClip().duration);actions.walk.enabled=true;actions.walk.setEffectiveWeight(actions.idle?path.walk:1);}
  }mixer.update(0);}
 }
 const h=s.height/100,angle=s.angle==='front'?Math.PI*.22:s.angle==='side'?Math.PI*.5:Math.PI*.8;
 const follow=s.shot!=='fixed',portrait=s.shot==='portrait',detail=s.shot==='detail',mid=timeline(5,s,!!actions.walk),origin=follow?path:mid;
 const a=angle+(follow?path.yaw:mid.yaw),distance=detail?1.12*h/1.62:portrait?2.55:s.shot==='fixed'?(actions.walk?8.2:3.7):3.8;
 cam.fov=38;const j=cameraJitter(t,s.shake);cam.position.set(origin.x+Math.sin(a)*distance+j.x,detail?h*.91+j.y:portrait?h*.87+j.y:h*.64+j.y,origin.z+Math.cos(a)*distance);cam.lookAt(origin.x,detail?h*.90:portrait?h*.78:h*.51,origin.z);cam.rotateZ(j.roll);
 if(plateActive()){const p=photoCamera(s,!!actions.walk);cam.fov=s.photoFov;cam.position.set(p.x,p.y,p.z);cam.lookAt(p.targetX,p.targetY,p.targetZ);}
 cam.updateProjectionMatrix();
 contact.visible=!!model;contact.position.set(path.x,.004,path.z);contact.rotation.z=path.yaw+THREE.MathUtils.degToRad(s.heading);contact.scale.setScalar(h/1.62);contact.material.opacity=(s.light==='studio'?.53:s.light==='sun'?.4:.7)*Math.max(0,1-Math.max(0,s.offset)/20);
 sun.position.set(origin.x-(s.light==='sun'?5:s.light==='studio'?3:2),s.light==='sun'?8:11,origin.z+(s.light==='sun'?4:2));sun.target.position.set(origin.x,0,origin.z);if(plateActive()){
  const p=photoCamera(s,!!actions.walk),a=p.a,k=s.light==='sun'?5:2;sun.target.position.set(p.mid.x,0,p.mid.z);
  sun.position.set(p.mid.x-Math.cos(a)*k+Math.sin(a)*3,s.light==='sun'?8:11,p.mid.z+Math.sin(a)*k+Math.cos(a)*3);
 }
 sun.target.updateMatrixWorld();
}
function draw(t){
 poseAt(t);renderer.render(scene,cam);ctx.clearRect(0,0,out.width,out.height);ctx.imageSmoothingEnabled=true;
 let source=renderer.domElement;
 if(plateActive()){
  if(composite.width!==out.width||composite.height!==out.height){composite.width=out.width;composite.height=out.height;}
  const im=plates.get(s.plate),scale=Math.max(out.width/im.naturalWidth,out.height/im.naturalHeight),w=im.naturalWidth*scale,h=im.naturalHeight*scale;
  compositeCtx.clearRect(0,0,out.width,out.height);compositeCtx.drawImage(im,(out.width-w)/2,(out.height-h)/2,w,h);compositeCtx.drawImage(renderer.domElement,0,0,out.width,out.height);source=composite;
 }
 if(s.quality==='sd'){
  // Deliberately mild, not a VHS filter: limited resolution, softened
  // contrast and a little deterministic high-frequency sensor texture.
  ctx.save();if('filter' in ctx)ctx.filter='blur(0.42px) saturate(0.90) contrast(0.96)';
  ctx.drawImage(source,0,0,out.width,out.height);ctx.restore();
  paintNoise(Math.round(t*FPS));ctx.save();ctx.globalAlpha=.38;ctx.fillStyle=ctx.createPattern(noise,'repeat');ctx.fillRect(0,0,out.width,out.height);ctx.restore();
 }else ctx.drawImage(source,0,0,out.width,out.height);
 $('time').value=t;$('clock').textContent=t.toFixed(2)+' / '+DURATION.toFixed(2);frameNeeded=false;
}
function startPlay(){if(!model||busy||plateLoading)return;if(time>=DURATION-.01)time=0;epoch=performance.now()-time*1000;playing=true;transport();}
function stopPlay(){playing=false;transport();}
function stopRecord(){
 if(!recording||recording.stopping)return;recording.stopping=true;playing=false;const rr=recording; if(rr.rec.state!=='inactive')rr.rec.stop();else finishRecord(rr);
}
function finishRecord(rr){
 const blob=new Blob(rr.chunks,{type:rr.rec.mimeType||rr.type});rr.stream.getTracks().forEach(t=>t.stop());recording=null;transport();updateSettings();
 if(!blob.size){status('The browser did not return video data. Try saving a frame instead.');return;}
 if(downloadURL)URL.revokeObjectURL(downloadURL);downloadURL=URL.createObjectURL(blob);const link=$('download');link.href=downloadURL;link.download='benchmark-'+(rr.plate==='none'?'':rr.plate+'-')+rr.light+'-'+rr.materialMode+'-'+rr.quality+'.'+(blob.type.includes('mp4')?'mp4':'webm');link.hidden=false;link.textContent='Download '+(blob.type.includes('mp4')?'MP4':'WebM')+' · '+(blob.size/1048576).toFixed(1)+' MB';status('Recording ready'+(rr.frames<270?' · fewer than 270 frames rendered; device may be too slow for 30 fps.':'.'));
}
function record(){
 if(recording){stopRecord();return;}if(!model||busy||plateLoading)return;if(!out.captureStream||typeof MediaRecorder==='undefined'){status('Video capture is unavailable in this browser. Save still frames or use a browser with MediaRecorder.');return;}
 try{stopPlay();time=0;draw(time);const stream=out.captureStream(FPS),type=codecCandidates().find(x=>MediaRecorder.isTypeSupported(x))||'',rec=new MediaRecorder(stream,{...(type?{mimeType:type}:{}),videoBitsPerSecond:s.quality==='sd'?2500000:8000000}),rr={rec,stream,type,quality:s.quality,light:s.light,plate:s.plate,materialMode:s.materialMode,chunks:[],frames:0,stopping:false};
 recording=rr;rec.ondataavailable=e=>{if(e.data.size)rr.chunks.push(e.data);};rec.onstop=()=>finishRecord(rr);rec.onerror=e=>{status('Recording failed: '+(e.error?.message||'encoder error'));stopRecord();};$('download').hidden=true;rec.start(250);startPlay();status('Recording · keep this screen open for 10 seconds.');transport();
 }catch(e){recording?.stream.getTracks().forEach(t=>t.stop());recording=null;transport();status('Could not record: '+e.message);}
}
let prevFrame=-1;function loop(now){
 requestAnimationFrame(loop);
 if(playing){time=Math.min(DURATION,(now-epoch)/1000);const frame=Math.floor(time*FPS);if(frame!==prevFrame||frameNeeded){prevFrame=frame;draw(frame/FPS);if(recording)recording.frames++;}if(time>=DURATION){if(recording)stopRecord();else stopPlay();}}
 else if(frameNeeded&&!recording)draw(time);
}
for(const id of ['height','heading','offset','speed','rate','shot','angle','shake','exposure','notes'])$(id).addEventListener('input',()=>{if(recording)return;const num=['height','heading','offset','speed','rate','shake','exposure'].includes(id);s=settings({...s,[id]:num?Number($(id).value):$(id).value});updateSettings();persist();});
for(const key of ['idle','walk'])$(key).onchange=()=>{s[key]=$(key).value;chooseActions();persist();};
document.querySelectorAll('[data-quality]').forEach(b=>b.onclick=()=>{if(recording)return;s.quality=b.dataset.quality;updateSettings();persist();});
document.querySelectorAll('[data-light]').forEach(b=>b.onclick=()=>{if(recording)return;s.light=b.dataset.light;updateSettings();persist();});
document.querySelectorAll('[data-plate]').forEach(b=>b.onclick=()=>{if(b.dataset.plate==='custom'&&!plates.has('custom'))$('photo-file').click();else choosePlate(b.dataset.plate);});
$('photo-file').onchange=()=>{const file=$('photo-file').files[0];$('photo-file').value='';loadCustomPhoto(file);};
$('photo-remove').onclick=async()=>{if(recording)return;if(s.plate==='custom')await choosePlate('none');plates.delete('custom');customPlateName='';try{await assetStore('delete',undefined,'photo');}catch{}updatePhotoUI();};
for(const key of photoControls)$(key).oninput=()=>{if(recording)return;s=settings({...s,[key]:Number($(key).value)});updateSettings();persist();};
$('photo-reset').onclick=()=>{if(recording||!plateActive())return;Object.assign(s,photoPresets[s.plate]);updateSettings();persist();};
function updateMaterialStatus(){
 const e=materialOverrides?.entries||[],skin=e.filter(x=>x.role==='skin').length,hair=e.filter(x=>x.role==='hair').length;
 $('material-status').textContent=!e.length?'Load a model to detect skin and hair.':skin+' skin · '+hair+' hair · '+(e.length-skin-hair)+' unchanged'+(!skin&&!hair?' — assign roles below.':'.');
 $('material-note').textContent=s.materialMode==='original'?'Imported materials, unmodified.':s.materialMode==='corrected'?'Adjusted roughness and dielectric highlights.': 'Corrected materials plus simulated skin scattering, surface variation and directional hair reflection.';
}
function renderMaterialList(){
 const list=$('material-list');list.replaceChildren();
 for(const e of materialOverrides?.entries||[]){
  const row=document.createElement('label');row.className='material-row';const title=document.createElement('span');title.textContent=e.name;const small=document.createElement('small');small.textContent=Number.isFinite(e.original.roughness)?'Original roughness '+e.original.roughness.toFixed(2):'Unsupported shader';title.append(small);
  const select=document.createElement('select');select.setAttribute('aria-label','Material role: '+e.name);for(const [v,l] of [['keep','Unchanged'],['skin','Skin'],['hair','Hair']])select.add(new Option(l,v));select.value=e.role;select.disabled=!e.original.isMeshStandardMaterial;
  select.onchange=()=>{if(recording)return;materialOverrides.setRole(e,select.value);s.materialRoles[e.key]=e.role;updateSettings();persist();};row.append(title,select);list.append(row);
 }
 updateMaterialStatus();
}
document.querySelectorAll('[data-material-mode]').forEach(b=>b.onclick=()=>{if(recording)return;s.materialMode=b.dataset.materialMode;updateSettings();persist();});
for(const key of materialControls)$(key).oninput=()=>{if(recording)return;s=settings({...s,[key]:Number($(key).value)});updateSettings();persist();};
$('reset-materials').onclick=()=>{if(recording)return;for(const key of materialControls)s[key]=defaults[key];for(const e of materialOverrides?.entries||[]){materialOverrides.setRole(e,e.auto);delete s.materialRoles[e.key];}renderMaterialList();updateSettings();persist();};
function compareFrames(type){
 if(!model||recording||plateLoading)return;stopPlay();
 const previousLight=s.light,previousMaterial=s.materialMode,t=time,materials=type==='materials',modes=materials?['original','corrected','enhanced']:['studio','soft','sun'],labels={studio:'Studio',soft:'Overcast',sun:'Sunlight',original:'Original',corrected:'Corrected',enhanced:'Organic'};
 const sheet=document.createElement('canvas');sheet.width=out.width*3;sheet.height=out.height+42;const g=sheet.getContext('2d');g.fillStyle='#171b21';g.fillRect(0,0,sheet.width,sheet.height);g.font='22px system-ui';g.fillStyle='#ffffff';
 try{for(const [i,mode] of modes.entries()){
  if(materials){s.materialMode=mode;materialOverrides?.apply(mode,s);}else{s.light=mode;applyEnvironment(mode);}
  draw(t);g.drawImage(out,i*out.width,42);g.fillText(labels[mode]+' · '+t.toFixed(2)+'s',i*out.width+14,28);
 }}
 finally{s.light=previousLight;s.materialMode=previousMaterial;updateSettings();draw(t);}
 $('comparison').hidden=false;$('comparison-image').src=sheet.toDataURL('image/png');$('comparison-image').alt=materials?'Original, corrected and organic materials at the same frame':'Studio, overcast and sunlight at the same frame';$('comparison-link').href=$('comparison-image').src;$('comparison-link').download='benchmark-'+type+'-'+t.toFixed(2)+'s.png';$('comparison-title').textContent=(materials?'Material comparison':'Lighting comparison')+' · '+t.toFixed(2)+' seconds';
}
$('compare').onclick=()=>compareFrames('lighting');$('compare-materials').onclick=()=>compareFrames('materials');
$('close-comparison').onclick=()=>$('comparison').hidden=true;
for(const c of document.querySelectorAll('[data-review]'))c.onchange=()=>{s.review[c.dataset.review]=c.checked;persist();};
for(const id of ['file','empty-file'])$(id).onchange=()=>{loadFile($(id).files[0]);$(id).value='';};
$('play').onclick=()=>playing?stopPlay():startPlay();$('restart').onclick=()=>{time=0;epoch=performance.now();frameNeeded=true;};$('time').oninput=()=>{stopPlay();time=Number($('time').value);frameNeeded=true;};
$('record').onclick=record;$('still').onclick=()=>{draw(time);out.toBlob(blob=>{if(!blob)return;const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='benchmark-'+(s.plate==='none'?'':s.plate+'-')+s.light+'-'+s.materialMode+'-'+s.quality+'-'+time.toFixed(2)+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);},'image/png');};
$('clear').onclick=async()=>{if(recording)return;loadToken++;stopPlay();disposeModel();assetName='';$('empty').hidden=false;$('model-name').textContent='No model imported';time=0;try{await assetStore('delete');}catch{}transport();frameNeeded=true;status('Model removed.');};
$('remember').onchange=async()=>{if(!$('remember').checked){try{await assetStore('delete');status('Local import copy removed. Your open model is unchanged.');}catch{status('Could not remove local copy.');}}};
$('reset').onclick=()=>{if(recording)return;plateToken++;plateLoading=false;s=settings({...defaults,idle:s.idle,walk:s.walk});for(const e of materialOverrides?.entries||[])materialOverrides.setRole(e,e.auto);renderMaterialList();updateSettings();persist();time=0;stopPlay();};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing){if(recording){stopRecord();status('Recording stopped because the page was hidden.');}else stopPlay();}});
updateSettings();transport();requestAnimationFrame(loop);
(async()=>{const wanted=s.plate;if(wanted==='custom'){try{const p=await assetStore('get',undefined,'photo');if(p?.blob&&s.plate===wanted){const url=URL.createObjectURL(p.blob);try{plates.set('custom',await decodeImage(url));customPlateName=p.name;}finally{URL.revokeObjectURL(url);}}}catch{}if(s.plate===wanted){if(plates.has('custom'))await choosePlate('custom',false);else{await choosePlate('none',false);status('Saved custom photo could not be restored.');}}}else if(wanted!=='none')await choosePlate(wanted,false);else{try{const p=await assetStore('get',undefined,'photo');if(p?.blob&&!plates.has('custom')){const url=URL.createObjectURL(p.blob);try{plates.set('custom',await decodeImage(url));customPlateName=p.name;updatePhotoUI();}finally{URL.revokeObjectURL(url);}}}catch{}}})();
(async()=>{try{const cached=await assetStore('get');if(cached?.blob&&!model&&loadToken===0){const file=new File([cached.blob],cached.name,{type:'model/gltf-binary'});await loadFile(file,false);}}catch{}})();
