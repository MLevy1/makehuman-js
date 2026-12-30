import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {DURATION,FPS,defaults,settings,dimensions,chooseClips,timeline,cameraJitter,codecCandidates,clamp,validateGLB} from './benchmark.mjs';

const $=id=>document.getElementById(id),out=$('output'),ctx=out.getContext('2d',{alpha:false}),loader=new GLTFLoader();
const KEY='cinematic-benchmark-settings-v1',DB='cinematic-benchmark-v1';
let s=settings(), model=null,mixer=null,clips=[],actions={},assetName='',size=1,baseY=0,time=0,playing=false,epoch=0,recording=null,downloadURL=null,loadToken=0,busy=false,frameNeeded=true;
try{s=settings(JSON.parse(localStorage.getItem(KEY)||'{}'));}catch{}
let renderer;
try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});}
catch(e){$('status').textContent='WebGL 2 is unavailable in this browser. Try a device with WebGL 2 enabled.';throw e;}
renderer.setPixelRatio(1);renderer.setSize(1280,960,false);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
const scene=new THREE.Scene();scene.background=new THREE.Color(0xb5c6ce);scene.fog=new THREE.FogExp2(0xb5c6ce,.018);
const cam=new THREE.PerspectiveCamera(38,4/3,.05,100),root=new THREE.Group();scene.add(root);
const lighting=new THREE.HemisphereLight(0xeaf3ff,0x6d705e,2.1);scene.add(lighting);
const sun=new THREE.DirectionalLight(0xffe6ca,2.8);sun.position.set(-4,8,5);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);sun.shadow.camera.left=-8;sun.shadow.camera.right=8;sun.shadow.camera.top=8;sun.shadow.camera.bottom=-8;sun.shadow.camera.near=.5;sun.shadow.camera.far=30;sun.shadow.normalBias=.025;sun.shadow.bias=-.0001;sun.shadow.radius=3;scene.add(sun,sun.target);
const pmrem=new THREE.PMREMGenerator(renderer),room=new RoomEnvironment();const env=pmrem.fromScene(room,.07);scene.environment=env.texture;scene.environmentIntensity=.35;room.dispose();pmrem.dispose();
function random(seed=7){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
function texture(kind){
 const c=document.createElement('canvas');c.width=c.height=512;const g=c.getContext('2d'),r=random(kind==='path'?19:23),im=g.createImageData(512,512);
 for(let i=0;i<512*512;i++){const x=i%512,y=Math.floor(i/512),grain=(r()-.5)*35,low=8*Math.sin(x*.035)*Math.cos(y*.029)+7*Math.sin((x+y)*.012),v=grain+low,base=kind==='path'?[151,148,137]:[76,91,54];for(let k=0;k<3;k++)im.data[i*4+k]=clamp(base[k]+v,0,255);im.data[i*4+3]=255;}
 g.putImageData(im,0,0);
 for(let i=0;i<3000;i++){const x=r()*512,y=r()*512,n=r();g.fillStyle=kind==='path'?(n>.6?'#c3c0b280':'#575b5570'):(n>.5?'#a3a46d55':'#37442c65');g.fillRect(x,y,1+r()*2,1+r()*2);}
 const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());return t;
}
const groundTex=texture('grass');groundTex.repeat.set(30,30);
const lawn=new THREE.Mesh(new THREE.PlaneGeometry(100,100),new THREE.MeshStandardMaterial({map:groundTex,roughness:1}));lawn.rotation.x=-Math.PI/2;lawn.position.y=-.018;lawn.receiveShadow=true;scene.add(lawn);
const pathTex=texture('path');pathTex.repeat.set(3,22);
const path=new THREE.Mesh(new THREE.PlaneGeometry(11,65),new THREE.MeshStandardMaterial({map:pathTex,roughness:.92,metalness:0}));path.rotation.x=-Math.PI/2;path.position.set(0,0,4);path.receiveShadow=true;scene.add(path);
// A restrained park backdrop, an original procedural environment. Sparse trees
// stay well behind the performance area; keep lighting/shadows the focus.
const rng=random(143),dummy=new THREE.Object3D(),trunkGeo=new THREE.CylinderGeometry(.075,.15,1,7),leafGeo=new THREE.IcosahedronGeometry(1,2);
const trunkMaterial=new THREE.MeshStandardMaterial({color:0x6a6250,roughness:1});
const leavesMaterial=new THREE.MeshStandardMaterial({color:0xffffff,roughness:1});
const trunks=new THREE.InstancedMesh(trunkGeo,trunkMaterial,38),leaves=new THREE.InstancedMesh(leafGeo,leavesMaterial,38*9);
let ti=0,li=0;for(const side of [-1,1])for(let i=0;i<19;i++){
 const x=side*(7+rng()*7),z=-20+i*2.7+rng()*2,h=2.3+rng()*2.6;
 dummy.position.set(x,h/2,z);dummy.rotation.set((rng()-.5)*.05,0,(rng()-.5)*.08);dummy.scale.set(1,h,1);dummy.updateMatrix();trunks.setMatrixAt(ti++,dummy.matrix);
 for(let j=0;j<9;j++){const a=rng()*Math.PI*2,r=rng()*1.3;dummy.position.set(x+Math.cos(a)*r,h+(rng()-.3)*1.35,z+Math.sin(a)*r);dummy.rotation.set(rng(),rng(),rng());dummy.scale.set(.75+rng()*.9,.85+rng()*.85,.8+rng()*.8);dummy.updateMatrix();leaves.setMatrixAt(li,dummy.matrix);leaves.setColorAt(li++,new THREE.Color().setHSL(.20+rng()*.08,.22+rng()*.18,.22+rng()*.12));}
}
trunks.castShadow=true;trunks.receiveShadow=true;leaves.castShadow=true;leaves.receiveShadow=true;scene.add(trunks,leaves);
const curb=new THREE.Mesh(new THREE.BoxGeometry(.12,.12,65),new THREE.MeshStandardMaterial({color:0xa7a396,roughness:1}));curb.position.set(5.5,.035,4);curb.receiveShadow=true;scene.add(curb);const other=curb.clone();other.position.x=-5.5;scene.add(other);
const noise=document.createElement('canvas');noise.width=noise.height=128;const ng=noise.getContext('2d'),noisePattern=ng.createImageData(128,128);
function paintNoise(frame){
 const r=random(1234+frame*123);for(let i=0;i<noisePattern.data.length;i+=4){const v=r()<.5?0:255;noisePattern.data[i]=noisePattern.data[i+1]=noisePattern.data[i+2]=v;noisePattern.data[i+3]=4+r()*9;}ng.putImageData(noisePattern,0,0);
}
function status(msg){$('status').textContent=msg;}
function persist(){try{localStorage.setItem(KEY,JSON.stringify(s));}catch{}}
function db(){return new Promise((resolve,reject)=>{const req=indexedDB.open(DB,1);req.onupgradeneeded=()=>req.result.createObjectStore('assets');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
async function assetStore(mode,value){const d=await db();try{return await new Promise((resolve,reject)=>{const tx=d.transaction('assets',mode==='get'?'readonly':'readwrite'),st=tx.objectStore('assets');const q=mode==='get'?st.get('current'):mode==='put'?st.put(value,'current'):st.delete('current');let result;q.onsuccess=()=>result=q.result;tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}finally{d.close();}}
function updateSettings(){
 for(const k of ['height','heading','offset','speed','rate','shot','angle','light','shake','exposure','notes'])$(k).value=s[k];
 for(const [k,value] of [['heading',s.heading+'°'],['offset',s.offset+' cm'],['speed',s.speed.toFixed(2)+' m/s'],['rate',s.rate.toFixed(2)+'×'],['shake',s.shake+'%'],['exposure',s.exposure.toFixed(2)+'×']])$(k+'-out').textContent=value;
 document.querySelectorAll('[data-quality]').forEach(b=>{const on=b.dataset.quality===s.quality;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on));b.disabled=!!recording;});
 for(const c of document.querySelectorAll('[data-review]'))c.checked=!!s.review[c.dataset.review];
 const [w,h]=dimensions(s.quality);if(out.width!==w||out.height!==h){out.width=w;out.height=h;renderer.setSize(w,h,false);} $('format').textContent=w+' × '+h+' · 30 fps';
 renderer.toneMappingExposure=s.exposure;sun.intensity=s.light==='sun'?3.5:1.65;lighting.intensity=s.light==='sun'?1.15:2.35;scene.environmentIntensity=s.light==='sun'?.22:.4;
 if(model){root.scale.setScalar(s.height/100/size);model.position.y=baseY;root.position.y=s.offset/100;}
 frameNeeded=true;
}
function disposeModel(){if(!model)return;mixer?.stopAllAction();mixer?.uncacheRoot(model);root.remove(model);const disposed=new Set();model.traverse(o=>{for(const m of Array.isArray(o.material)?o.material:[o.material])if(m&&!disposed.has(m)){for(const v of Object.values(m))if(v?.isTexture&&!disposed.has(v)){v.dispose();disposed.add(v);}m.dispose();disposed.add(m);}if(o.geometry&&!disposed.has(o.geometry)){o.geometry.dispose();disposed.add(o.geometry);}});model=null;mixer=null;clips=[];actions={};}
function transport(){
 const on=!!model&&!busy;$('play').disabled=!on||!!recording;$('restart').disabled=!on||!!recording;$('time').disabled=!on||!!recording;$('record').disabled=!on;$('still').disabled=!on||!!recording;$('clear').disabled=!on||!!recording;$('idle').disabled=!model||!clips.length||!!recording;$('walk').disabled=!model||!clips.length||!!recording;$('play').textContent=playing?'Pause':'Play';$('record').textContent=recording?'Stop recording':'Record 10-second clip';document.body.classList.toggle('recording',!!recording);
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
 const follow=s.shot!=='fixed',portrait=s.shot==='portrait',mid=timeline(5,s,!!actions.walk),origin=follow?path:mid;
 const a=angle+(follow?path.yaw:mid.yaw),distance=portrait?2.55:s.shot==='fixed'?(actions.walk?8.2:3.7):3.8;
 const j=cameraJitter(t,s.shake);cam.position.set(origin.x+Math.sin(a)*distance+j.x,portrait?h*.87+j.y:h*.64+j.y,origin.z+Math.cos(a)*distance);cam.lookAt(origin.x,portrait?h*.78:h*.51,origin.z);cam.rotateZ(j.roll);
 sun.position.set(origin.x-5,8,origin.z+4);sun.target.position.set(origin.x,0,origin.z);sun.target.updateMatrixWorld();
}
function draw(t){
 poseAt(t);renderer.render(scene,cam);ctx.clearRect(0,0,out.width,out.height);ctx.imageSmoothingEnabled=true;
 if(s.quality==='sd'){
  // Deliberately mild, not a VHS filter: limited resolution, softened
  // contrast and a little deterministic high-frequency sensor texture.
  ctx.save();if('filter' in ctx)ctx.filter='blur(0.42px) saturate(0.90) contrast(0.96)';
  ctx.drawImage(renderer.domElement,0,0,out.width,out.height);ctx.restore();
  paintNoise(Math.round(t*FPS));ctx.save();ctx.globalAlpha=.38;ctx.fillStyle=ctx.createPattern(noise,'repeat');ctx.fillRect(0,0,out.width,out.height);ctx.restore();
 }else ctx.drawImage(renderer.domElement,0,0,out.width,out.height);
 $('time').value=t;$('clock').textContent=t.toFixed(2)+' / '+DURATION.toFixed(2);frameNeeded=false;
}
function startPlay(){if(!model||busy)return;if(time>=DURATION-.01)time=0;epoch=performance.now()-time*1000;playing=true;transport();}
function stopPlay(){playing=false;transport();}
function stopRecord(){
 if(!recording||recording.stopping)return;recording.stopping=true;playing=false;const rr=recording; if(rr.rec.state!=='inactive')rr.rec.stop();else finishRecord(rr);
}
function finishRecord(rr){
 const blob=new Blob(rr.chunks,{type:rr.rec.mimeType||rr.type});rr.stream.getTracks().forEach(t=>t.stop());recording=null;transport();updateSettings();
 if(!blob.size){status('The browser did not return video data. Try saving a frame instead.');return;}
 if(downloadURL)URL.revokeObjectURL(downloadURL);downloadURL=URL.createObjectURL(blob);const link=$('download');link.href=downloadURL;link.download='benchmark-'+rr.quality+'.'+(blob.type.includes('mp4')?'mp4':'webm');link.hidden=false;link.textContent='Download '+(blob.type.includes('mp4')?'MP4':'WebM')+' · '+(blob.size/1048576).toFixed(1)+' MB';status('Recording ready'+(rr.frames<270?' · fewer than 270 frames rendered; device may be too slow for 30 fps.':'.'));
}
function record(){
 if(recording){stopRecord();return;}if(!model||busy)return;if(!out.captureStream||typeof MediaRecorder==='undefined'){status('Video capture is unavailable in this browser. Save still frames or use a browser with MediaRecorder.');return;}
 try{stopPlay();time=0;draw(time);const stream=out.captureStream(FPS),type=codecCandidates().find(x=>MediaRecorder.isTypeSupported(x))||'',rec=new MediaRecorder(stream,{...(type?{mimeType:type}:{}),videoBitsPerSecond:s.quality==='sd'?2500000:8000000}),rr={rec,stream,type,quality:s.quality,chunks:[],frames:0,stopping:false};
 recording=rr;rec.ondataavailable=e=>{if(e.data.size)rr.chunks.push(e.data);};rec.onstop=()=>finishRecord(rr);rec.onerror=e=>{status('Recording failed: '+(e.error?.message||'encoder error'));stopRecord();};$('download').hidden=true;rec.start(250);startPlay();status('Recording · keep this screen open for 10 seconds.');transport();
 }catch(e){recording?.stream.getTracks().forEach(t=>t.stop());recording=null;transport();status('Could not record: '+e.message);}
}
let prevFrame=-1;function loop(now){
 requestAnimationFrame(loop);
 if(playing){time=Math.min(DURATION,(now-epoch)/1000);const frame=Math.floor(time*FPS);if(frame!==prevFrame||frameNeeded){prevFrame=frame;draw(frame/FPS);if(recording)recording.frames++;}if(time>=DURATION){if(recording)stopRecord();else stopPlay();}}
 else if(frameNeeded&&!recording)draw(time);
}
for(const id of ['height','heading','offset','speed','rate','shot','angle','light','shake','exposure','notes'])$(id).addEventListener('input',()=>{if(recording)return;const num=['height','heading','offset','speed','rate','shake','exposure'].includes(id);s=settings({...s,[id]:num?Number($(id).value):$(id).value});updateSettings();persist();});
for(const key of ['idle','walk'])$(key).onchange=()=>{s[key]=$(key).value;chooseActions();persist();};
document.querySelectorAll('[data-quality]').forEach(b=>b.onclick=()=>{if(recording)return;s.quality=b.dataset.quality;updateSettings();persist();});
for(const c of document.querySelectorAll('[data-review]'))c.onchange=()=>{s.review[c.dataset.review]=c.checked;persist();};
for(const id of ['file','empty-file'])$(id).onchange=()=>{loadFile($(id).files[0]);$(id).value='';};
$('play').onclick=()=>playing?stopPlay():startPlay();$('restart').onclick=()=>{time=0;epoch=performance.now();frameNeeded=true;};$('time').oninput=()=>{stopPlay();time=Number($('time').value);frameNeeded=true;};
$('record').onclick=record;$('still').onclick=()=>{draw(time);out.toBlob(blob=>{if(!blob)return;const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='benchmark-'+s.quality+'-'+time.toFixed(2)+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);},'image/png');};
$('clear').onclick=async()=>{if(recording)return;loadToken++;stopPlay();disposeModel();assetName='';$('empty').hidden=false;$('model-name').textContent='No model imported';time=0;try{await assetStore('delete');}catch{}transport();frameNeeded=true;status('Model removed.');};
$('remember').onchange=async()=>{if(!$('remember').checked){try{await assetStore('delete');status('Local import copy removed. Your open model is unchanged.');}catch{status('Could not remove local copy.');}}};
$('reset').onclick=()=>{if(recording)return;s=settings({...defaults,idle:s.idle,walk:s.walk});updateSettings();persist();time=0;stopPlay();};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing){if(recording){stopRecord();status('Recording stopped because the page was hidden.');}else stopPlay();}});
updateSettings();transport();requestAnimationFrame(loop);
(async()=>{try{const cached=await assetStore('get');if(cached?.blob&&!model&&loadToken===0){const file=new File([cached.blob],cached.name,{type:'model/gltf-binary'});await loadFile(file,false);}}catch{}})();
