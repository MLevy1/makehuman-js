import {checkedDirectFit} from '../projection-geometry.mjs';
import * as THREE from 'three';
import {basis,perspectiveDistance,projectPoint} from './camera-fit.js';
import {toPhoto} from './calibration.js';
import {createBake,addView,finishBake,singleSideReference} from './texture-bake.mjs';
import {initMaterialBake,estimateSkinPalette} from './material-projection.mjs';
import {skinZip,installSkin} from './colors/skin-bridge.mjs';

const nextFrame=()=>new Promise(resolve=>setTimeout(resolve,30));
const el=(tag,text,attrs={})=>{const node=document.createElement(tag);if(text!=null)node.textContent=text;Object.assign(node,attrs);return node;};
const canvas=(w,h=w)=>el('canvas',null,{width:w,height:h});
const pixels=img=>{const c=canvas(img.naturalWidth||img.width,img.naturalHeight||img.height);const ctx=c.getContext('2d');ctx.drawImage(img,0,0);const d=ctx.getImageData(0,0,c.width,c.height);c.width=c.height=1;return d;};
const png=c=>new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('PNG encoding failed')),'image/png'));
const loadImage=file=>new Promise((resolve,reject)=>{const i=new Image(),u=URL.createObjectURL(file);i.onload=()=>{URL.revokeObjectURL(u);resolve(i);};i.onerror=()=>{URL.revokeObjectURL(u);reject(Error('Cannot read image'));};i.src=u;});
const dot=(v,q)=>v.x*q[0]+v.y*q[1]+v.z*q[2];
export function nativeFaces(mesh){
 const g=mesh.geometry;const faces=g.faces.flatMap((f,i)=>{
  const uv=g.faceVertexUvs[0][i];return (f.oldMaterialIndex??f.materialIndex)===0&&uv?.length===3?[{ids:[f.a,f.b,f.c],uv:uv.map(v=>[v.x,v.y])}]:[];
 });
 // Determine the head region in neutral model coordinates, not atlas coordinates.
 let low=Infinity,high=-Infinity;for(const f of faces)for(const i of f.ids){const y=g.vertices[i].y;low=Math.min(low,y);high=Math.max(high,y);}
 
 const h=high-low;
 for(const f of faces){
  const v=f.ids.map(i=>g.vertices[i]),y=(v.reduce((sum,p)=>sum+p.y,0)/3-low)/h,x=Math.abs(v.reduce((sum,p)=>sum+p.x,0)/3)/h;f.head=y>=.86;
  // Neutral MakeHuman coordinates: arms extend outside the torso; lower
  // limbs remain below this band. Avoid rebuilding joint weights during sculpting.
  const limb=y>.48&&y<.85&&x>.15?(x>.285?'hand':'arm'):null;
  f.region=f.head?(y>.945?'scalp':'face'):limb||(y<.065?'foot':y<.44?'leg':y<.57?'hip':y>.815?'neck':'torso');
  f.faceSeed=f.region==='face'&&y>.895&&y<.94&&x>.012&&x<.037;
 }
 return faces;
}
// Actual CPU skinning follows the same matrices as the renderer. The caller
// applies the selected reference pose and character placement first.
export function posedVertices(mesh,origin,midY){
 const g=mesh.geometry,s=mesh.skeleton;
 const matrices=s.bones.map((bone,i)=>new THREE.Matrix4().multiplyMatrices(bone.matrixWorld,s.boneInverses[i]));
 const p=new THREE.Vector3(),tmp=new THREE.Vector3(),sum=new THREE.Vector3();
 return g.vertices.map((v,i)=>{
  const js=g.skinIndices[i],ws=g.skinWeights[i];let out;
  if(js&&ws){p.copy(v).applyMatrix4(mesh.bindMatrix);sum.set(0,0,0);let total=0;
   for(const k of ['x','y','z','w'])if(ws[k]>0&&matrices[js[k]]){sum.addScaledVector(tmp.copy(p).applyMatrix4(matrices[js[k]]),ws[k]);total+=ws[k];}
   out=total?sum.clone().applyMatrix4(mesh.bindMatrixInverse):v.clone();
  }else out=v.clone();
  return out.applyMatrix4(mesh.matrixWorld).sub(origin).sub(new THREE.Vector3(0,midY,0));
 });
}
// The linear response at one vertex maps a neutral-space displacement into
// the current reference pose/placement. Used only by the geometry brush.
export function posedVertexFrame(mesh,origin,midY,i){
 const g=mesh.geometry,s=mesh.skeleton,v=g.vertices[i],js=g.skinIndices[i],ws=g.skinWeights[i];
 const matrices=s.bones.map((bone,j)=>new THREE.Matrix4().multiplyMatrices(bone.matrixWorld,s.boneInverses[j]));
 const evaluate=offset=>{
  const p=v.clone().add(new THREE.Vector3(...offset));let out=p.clone();
  if(js&&ws){p.applyMatrix4(mesh.bindMatrix);const sum=new THREE.Vector3(),tmp=new THREE.Vector3();let total=0;
   for(const k of ['x','y','z','w'])if(ws[k]>0&&matrices[js[k]]){sum.addScaledVector(tmp.copy(p).applyMatrix4(matrices[js[k]]),ws[k]);total+=ws[k];}
   if(total)out=sum.applyMatrix4(mesh.bindMatrixInverse);
  }
  return out.applyMatrix4(mesh.matrixWorld).sub(origin).sub(new THREE.Vector3(0,midY,0)).toArray();
 };
 const point=evaluate([0,0,0]),axes=[[1,0,0],[0,1,0],[0,0,1]].map(offset=>evaluate(offset).map((x,j)=>x-point[j]));
 return {point,axes};
}
export function viewProjection(vertices,faces,r,frame,t,mirrorMap=null){
 const b=basis(r.key,r.camera),perspective=r.camera.projection==='perspective',dist=perspective?perspectiveDistance(r.camera):100;
 const eye=new THREE.Vector3(...b.direction).multiplyScalar(dist);
 if(perspective&&r.camera.physical){eye.addScaledVector(new THREE.Vector3(...b.right),-(r.camera.shiftX||0));eye.addScaledVector(new THREE.Vector3(...b.up),-(r.camera.shiftY||0));}
 const directPoints=vertices.map(v=>{const p=toPhoto(projectPoint(v.toArray(),r.key,r.camera,frame),t);return {...p,z:dist-dot(v,b.direction)};});
 const mapped=i=>mirrorMap?vertices[mirrorMap[i]]:vertices[i];
 const points=mirrorMap?Array.from(mirrorMap,i=>directPoints[i]||null):directPoints;
 const direction=new THREE.Vector3(...b.direction),ab=new THREE.Vector3(),ac=new THREE.Vector3(),ray=new THREE.Vector3();
 const facing=faces.map(f=>{
  const [a,c,d]=f.ids.map(mapped);if(!a||!c||!d)return -1;ab.copy(c).sub(a);ac.copy(d).sub(a);ab.cross(ac).normalize();
  if(perspective)ray.copy(eye).sub(a).normalize();else ray.copy(direction);
  return (mirrorMap?-1:1)*ab.dot(ray);
 });
 return {points,facing,perspective,...(mirrorMap?{depthPoints:directPoints}:{})};
}

function frontalPalette(faces,view){
 const {photo,points,mask}=view,samples=[];
 for(let id=0;id<faces.length;id++){
  const f=faces[id];if(!f.faceSeed||(view.facing[id]||0)<.65)continue;
  const p=f.ids.map(i=>points[i]);if(p.some(q=>!q))continue;
  const x=Math.floor((p[0].x+p[1].x+p[2].x)/3),y=Math.floor((p[0].y+p[1].y+p[2].y)/3);if(x<0||y<0||x>=photo.width||y>=photo.height)continue;
  if(mask&&mask.data[(Math.floor(y/photo.height*mask.height)*mask.width+Math.floor(x/photo.width*mask.width))*4]<128)continue;
  const i=(y*photo.width+x)*4;if(photo.data[i+3]>=240)samples.push(Array.from(photo.data.subarray(i,i+3)));
 }
 return estimateSkinPalette(samples);
}

let dialog=null;
const maskCache=new Map();
function getMask(r){
 const key=r.photoId||r.photo;let m=maskCache.get(key);
 if(!m){const s=Math.min(1,700/Math.max(r.img.width,r.img.height));m=canvas(Math.max(1,Math.round(r.img.width*s)),Math.max(1,Math.round(r.img.height*s)));const x=m.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,m.width,m.height);if(maskCache.size>=6)maskCache.delete(maskCache.keys().next().value);maskCache.set(key,m);}
 return m;
}
export function openTextureProjection(api){
 if(dialog?.isConnected){dialog.showModal();return;}
 const refs=api.references();if(!refs.length)throw Error('Add and align at least one reference photograph first.');
 const d=dialog=el('dialog');d.className='projection-dialog';
 const style=el('style',`
 .projection-dialog{background:#222831;color:#edf2f5;border:1px solid #536370;border-radius:13px;padding:0;width:min(1100px,96vw);max-height:92dvh;overflow:auto;box-shadow:0 18px 70px #0008}
 .projection-dialog::backdrop{background:#090e15dc}.projection-dialog *{box-sizing:border-box}.projection-header{position:sticky;top:0;background:#222831;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 16px;border-bottom:1px solid #43505c}.projection-header h2{margin:0;font-size:18px}.projection-content{padding:14px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px}.projection-content h3{margin:0 0 8px}.projection-content p{font-size:12px;line-height:1.45;color:#b8c5d1;margin:6px 0 12px}.projection-block{min-width:0}.projection-row{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:8px 0}.projection-row label{display:inline-flex;align-items:center;gap:5px}.projection-dialog input[type=range]{width:110px}.projection-dialog select,.projection-dialog input[type=text]{background:#161b22;color:#e6edf3;border:1px solid #52616f;border-radius:6px;padding:8px;min-width:0}.projection-view{max-width:100%;max-height:48vh;object-fit:contain;display:block;margin:auto;background:#151a20;touch-action:none}.projection-atlas{width:100%;max-height:47vh;object-fit:contain;display:block;background:repeating-conic-gradient(#303a46 0% 25%,#1a2027 0% 50%) 50% / 20px 20px;border:1px solid #43505c}.projection-status{color:#a4e4d4;min-height:18px;font-size:13px}.projection-options{display:grid;gap:5px}.projection-options label{display:flex;align-items:center;gap:7px}.projection-footer{padding:0 14px 14px}.projection-dialog button{white-space:normal}.projection-3d{display:block;width:100%;max-height:48vh;object-fit:contain;background:#151a20}.projection-simple{width:min(760px,96vw)}.projection-simple-content{grid-template-columns:1fr}.projection-detail{align-self:start;border:1px solid #43505c;border-radius:9px;padding:10px;margin:8px 0}.projection-detail summary{cursor:pointer;font-weight:650;color:#c3e9df;line-height:1.4}.projection-dialog [hidden]{display:none!important}@media(max-width:650px){.projection-content{grid-template-columns:1fr}.projection-dialog{width:97vw;max-height:94dvh}.projection-view{max-height:40vh}.projection-atlas{max-height:42vh}}
 `);
 const header=el('div');header.className='projection-header';const close=el('button','Close');header.append(el('h2','Texture Projection'),close);
 const content=el('div');content.className='projection-content';const simple=!!api.simplified;if(simple){d.classList.add('projection-simple');content.classList.add('projection-simple-content');}const left=el(simple?'details':'section'),right=el('section');left.className=right.className='projection-block';if(simple){left.classList.add('projection-detail');left.append(el('summary','Source photographs & masks'));content.append(right,left);}else content.append(left,right);
 const row=parent=>{const r=el('div');r.className='projection-row';parent.append(r);return r;};
 const btn=(parent,name,fn,primary=false)=>{const b=el('button',name,{onclick:fn});if(primary)b.className='primary';parent.append(b);return b;};
 const select=(entries)=>{const s=el('select');entries.forEach(([v,n])=>s.append(el('option',n,{value:v})));return s;};
 const label=(parent,name,control)=>{const l=el('label',name+' ');l.append(control);parent.append(l);return control;};
 const note=(p,s)=>p.append(el('p',s));
 const status=el('div','Ready to bake.');status.className='projection-status';status.setAttribute('role','status');
 left.append(el('h3','Source photographs'));note(left,'Uses the current shape, camera, photo position and pose from Reference Studio. Align them before baking; inspection zoom does not affect projection.');
 const choices=el('div');choices.className='projection-options';left.append(choices);
 const viewLabel=k=>k==='side'?'Side · left-facing':k==='right'?'Other side · right-facing':k[0].toUpperCase()+k.slice(1);
 const checked=refs.map(r=>{const c=el('input',null,{type:'checkbox',checked:true});label(choices,viewLabel(r.key)+' · '+(r.name||'photo'),c);return c;});
 const rsel=select(refs.map((r,i)=>[i,viewLabel(r.key)]));label(row(left),'Edit mask',rsel);
 const picture=canvas(1);picture.className='projection-view';left.append(picture);
 let mode='exclude',drawing=false,last=null;
 const mr=row(left);const remove=btn(mr,'Exclude',()=>{mode='exclude';remove.classList.add('selected');restore.classList.remove('selected');});remove.classList.add('selected');
 const restore=btn(mr,'Restore',()=>{mode='restore';restore.classList.add('selected');remove.classList.remove('selected');});
 btn(mr,'Reset mask',()=>{const m=getMask(refs[+rsel.value]),c=m.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,m.width,m.height);drawMask();});
 const brush=el('input',null,{type:'range',min:5,max:100,value:30});label(mr,'Brush',brush);
 const maskTools=row(left);btn(maskTools,'Export mask PNG',async()=>{try{api.download('projection-'+refs[+rsel.value].key+'-mask.png',await png(getMask(refs[+rsel.value])),'image/png');}catch(e){status.textContent=e.message;}});
 const maskInput=el('input',null,{type:'file',accept:'image/*'});label(maskTools,'Import mask',maskInput);maskInput.onchange=async()=>{try{if(!maskInput.files[0])return;const img=await loadImage(maskInput.files[0]),m=getMask(refs[+rsel.value]),ctx=m.getContext('2d');ctx.fillStyle='#000';ctx.fillRect(0,0,m.width,m.height);ctx.drawImage(img,0,0,m.width,m.height);drawMask();}catch(e){status.textContent=e.message;}finally{maskInput.value='';}};
 note(left,'Paint red over hair, garments, background or anything you do not want projected. Restore removes red. Masks are retained while this page stays open. Export masks to preserve them across reloads (white = include, black = exclude).');
 function drawMask(){const r=refs[+rsel.value],m=getMask(r);if(picture.width!==m.width||picture.height!==m.height){picture.width=m.width;picture.height=m.height;}
  const ctx=picture.getContext('2d');ctx.drawImage(r.img,0,0,m.width,m.height);
  const image=ctx.getImageData(0,0,m.width,m.height),mask=m.getContext('2d').getImageData(0,0,m.width,m.height);
  for(let i=0;i<image.data.length;i+=4){const w=.55*(1-mask.data[i]/255);image.data[i]=image.data[i]*(1-w)+255*w;image.data[i+1]*=1-w;image.data[i+2]*=1-w;}ctx.putImageData(image,0,0);
 }
 function paint(e){const b=picture.getBoundingClientRect(),x=(e.clientX-b.left)*picture.width/b.width,y=(e.clientY-b.top)*picture.height/b.height,m=getMask(refs[+rsel.value]),c=m.getContext('2d');c.lineWidth=Number(brush.value)*2*picture.width/b.width;c.lineCap='round';c.strokeStyle=mode==='exclude'?'#000':'#fff';c.beginPath();c.moveTo(last?.x??x-.1,last?.y??y);c.lineTo(x,y);c.stroke();last={x,y};drawMask();}
 picture.onpointerdown=e=>{if(running)return;drawing=true;last=null;picture.setPointerCapture(e.pointerId);paint(e);};picture.onpointermove=e=>{if(drawing)paint(e);};picture.onpointerup=picture.onpointercancel=()=>{drawing=false;last=null;};rsel.onchange=drawMask;drawMask();
 right.append(el('h3','UV bake'));
 const method=label(row(right),'Baking method',select([['material','Material-aware (experimental)'],['classic','Classic weighted projection']]));
 note(right,'Material-aware selects the strongest coherent source, protects clothing boundaries and flags uncertain color classes. Classic uses the previous weighted blend.');
 const advanced=simple?el('details'):right;if(simple){advanced.className='projection-detail';advanced.append(el('summary','Advanced bake options'));right.append(advanced);}const options=row(advanced);
 const resolution=label(options,'Size',select([['1024','1K'],['2048','2K'],['4096','4K']]));
 const angle=label(options,'Reject grazing angles',select([['.08','Low'],['.18','Medium'],['.35','High']]));angle.value='.18';
 const facePriority=label(options,'Face source',select([['1','Prefer frontal facial detail'],['0','Blend all views equally']]));
 const bg=label(options,'Studio background',select([['1','Reject neutral backdrop'],['0','Keep all pixels']]));
 const gap=label(options,'Fill gaps',select([['0','Off'],['.015','Narrow'],['.03','Standard'],['.06','Wide']]));gap.value='.03';
 const sym=label(options,'Side symmetry',select([['1','Automatic · mirror single side'],['0','Off']]));
 const symNote=el('p','');advanced.append(symNote);
 function updateSym(){const count=refs.filter(r=>r.key==='side'||r.key==='right').length,s=singleSideReference(refs,refs.filter((r,i)=>checked[i].checked),sym.value==='1');symNote.textContent=count===2?'Both sides supplied: no mirroring.':s?'The selected side photo will also cover the opposite side; strong direct observations take priority.':'No mirrored side will be baked.';}checked.forEach(c=>c.addEventListener('change',updateSym));sym.onchange=updateSym;updateSym();
 const kind=label(options,'Layer',select([['skin','Skin'],['clothing','Clothing on body UV'],['combined','Combined']]));kind.value='combined';
 note(advanced,'Frontal facial detail protects well-observed eyes, nose, lips and forehead from conflicting side/top/bottom samples; those views still fill uncovered areas. Gap filling extends nearby photographic colors only into missing areas of the combined map. Gap filling is only enabled for the combined texture. Neutral backdrop rejection can be disabled for nonstudio photos.');
 const baseInput=el('input',null,{type:'file',accept:'image/*'});label(row(advanced),'Matching base UV',baseInput);
 const baseNote=el('p',simple&&api.defaultAlignedBase?'The current aligned stock skin will fill any remaining gaps automatically.':'A matching base UV is needed to install the combined texture; without it, missing areas stay transparent.');right.append(baseNote);
 let autoBase=simple&&api.defaultAlignedBase;async function alignedBase(){const resp=await fetch('../data/skins/young_caucasian_female/textures/aligned-v1-2048.png');if(!resp.ok)throw Error('Built-in texture unavailable');base=await loadImage(await resp.blob());baseInput.value='';baseNote.textContent='Aligned stock female skin loaded as gap fill.';}
 btn(row(advanced),'Use aligned stock female skin',async()=>{try{await alignedBase();composite();}catch(e){status.textContent=e.message;}});
 btn(row(advanced),'Remove base',()=>{autoBase=false;base=null;baseInput.value='';baseNote.textContent='Unobserved areas stay transparent without a base texture.';composite();});
 let base=null;let result=null,confidence=null,materialReview=null,combined=null,preview=null,running=false,bakedShape=null,bakedDirectFit=null,bakedMesh=null;
 const bakeButton=btn(row(right),'Bake selected photographs',run,true);
 const output=canvas(1);output.className='projection-atlas';right.append(output);
 const controls=row(right);const display=select([['raw','Projected texture'],['confidence','Coverage / confidence'],['material','Materials / review'],['combined','With base'],['preview','3D preview']]);controls.append(display);
 let lastName='reference-projection';try{lastName=localStorage.getItem('reference-projection-last-name')||lastName;}catch{}const name=el('input',null,{type:'text',value:lastName,placeholder:'Texture name'});label(row(right),'Name',name);
 const replaceExisting=el('input',null,{type:'checkbox',checked:true});label(row(right),'Replace existing skin with the same name',replaceExisting);note(right,'Uncheck to keep a separate numbered version. Replacing a skin retains its existing asset ID, including in saved projects.');
 const fileDetails=simple?el('details'):right;if(simple){fileDetails.className='projection-detail';fileDetails.append(el('summary','Texture files & separate installation'));right.append(fileDetails);}const downloads=row(fileDetails);
 const rawBtn=btn(downloads,'Projection PNG',()=>save(result,'projection'));
 const confBtn=btn(downloads,'Confidence PNG',()=>save(confidence,'confidence'));const reviewBtn=btn(downloads,'Material review PNG',()=>save(materialReview,'material-review'));
 const combinedBtn=btn(downloads,'With base PNG',()=>save(combined,'with-base'));
 const skinBtn=btn(downloads,'MakeHuman skin ZIP',async()=>{try{const bytes=new Uint8Array(await (await png(combined)).arrayBuffer());api.download(filename()+'.zip',skinZip(filename(),bytes),'application/zip');}catch(e){status.textContent=e.message;}});
 const installBtn=btn(downloads,'Install as skin',async()=>{if(!combined||running)return;running=true;buttons();try{const record=await installCurrentSkin();status.textContent=(record.replaced?'Replaced ':'Installed ')+record.name+' · use Apply skin + shape to select this exact bake automatically.';}catch(e){status.textContent=e.message;}finally{running=false;buttons();}});
 const applyBtn=btn(simple?row(right):downloads,'Apply skin + shape in Character Studio',async()=>{if(!combined||!bakedShape||running)return;if(!confirm('Install this exact bake and apply its recorded geometry to your locally saved Character Studio character? Its existing attachments and pose will be retained. '+(replaceExisting.checked?'An existing skin with the same name will be overwritten.':'A separate skin version will be kept.')))return;running=true;buttons();try{status.textContent='Installing the exact bake…';const record=await installCurrentSkin();await api.sendProjection(record);}catch(e){status.textContent='Transfer failed: '+e.message;running=false;buttons();}},true);
 note(right,api.experimentalGeometry?'The actual neutral mesh vertices are included with the installed skin and verified in Character Studio. The ordinary MakeHuman skin ZIP does not carry this geometry; use the Character Studio asset backup for portability.':'Apply skin + shape selects this exact installed texture and its bake-time geometry. It does not replace attachments or the pose.');
 note(advanced,'Confidence: red = unobserved UV surface; green = stronger projection; purple = mirrored side; blue = gap filled from a nearby photographed surface. Outside UV islands is transparent. Material review: peach = skin-like; blue = fabric-like; green = hair-like; purple = footwear-like; gray = unknown; pink = conflicting sources; teal = repaired from another observation. These are approximate color classes, not semantic segmentation. Reference photos are limited to 2000 pixels on their longest side; higher bake resolution does not create detail.');
 const footer=el('div');footer.className='projection-footer';footer.append(status);d.append(style,header,content,footer);document.body.append(d);
 let installed=null;async function installCurrentSkin(){const key=filename()+'|'+replaceExisting.checked;if(installed?.canvas===combined&&installed.key===key)return installed.record;const record=await installSkin(filename(),new Uint8Array(await (await png(combined)).arrayBuffer()),bakedShape,{replaceExisting:replaceExisting.checked,referenceDirectFit:bakedDirectFit,referenceMesh:bakedMesh});installed={canvas:combined,key,record};try{localStorage.setItem('reference-projection-last-name',name.value.trim()||'reference-projection');}catch{}return record;}
 function filename(){return (name.value.trim().replace(/[^a-zA-Z0-9_-]+/g,'-')||'reference-projection')+'-'+kind.value;}
 async function save(c,suffix){try{if(c)api.download(filename()+'-'+suffix+'.png',await png(c),'image/png');}catch(e){status.textContent=e.message;}}
 function refresh(){const c={raw:result,confidence,material:materialReview,combined,preview}[display.value]||result;const w=c?.width||1,h=c?.height||1;
  // A downscaled display copy keeps 4K canvas allocations under control.
  const scale=Math.min(1,900/Math.max(w,h));output.width=Math.max(1,Math.round(w*scale));output.height=Math.max(1,Math.round(h*scale));const ctx=output.getContext('2d');if(c)ctx.drawImage(c,0,0,output.width,output.height);
 }
 function buttons(){reviewBtn.disabled=!materialReview||running;display.querySelector('option[value=material]').disabled=!materialReview;rawBtn.disabled=confBtn.disabled=!result||running;combinedBtn.disabled=!combined||running;skinBtn.disabled=!!bakedDirectFit||!combined||running||kind.value==='clothing';installBtn.disabled=!combined||!bakedShape||running||kind.value==='clothing';applyBtn.disabled=!combined||!bakedShape||!api.sendProjection||running||kind.value==='clothing';replaceExisting.disabled=running;bakeButton.disabled=running;close.disabled=running;display.disabled=!result||running;}
 function composite(){if(combined){combined.width=combined.height=1;combined=null;}if(result&&base){combined=canvas(result.width);const c=combined.getContext('2d');c.drawImage(base,0,0,result.width,result.height);c.drawImage(result,0,0);}if(result){if(preview)preview.width=preview.height=1;try{preview=api.preview(combined||result,refs[+rsel.value]);}catch(e){preview=null;console.warn('Projection preview unavailable',e);}}buttons();refresh();}
 baseInput.onchange=async()=>{try{autoBase=false;base=baseInput.files[0]?await loadImage(baseInput.files[0]):null;baseNote.textContent=base?'Base texture loaded. Ensure it matches this MakeHuman UV exactly.':'Unobserved areas stay transparent without a base texture.';composite();}catch(e){status.textContent=e.message;}};
 display.onchange=refresh;kind.onchange=buttons;const changeMaskView=rsel.onchange;rsel.onchange=()=>{changeMaskView();if(result)composite();};
 async function run(){
  const selected=refs.filter((r,i)=>checked[i].checked);if(!selected.length){status.textContent='Select at least one photograph.';return;}
  running=true;buttons();const formControls=[...d.querySelectorAll('input,select,button')].filter(x=>x!==bakeButton&&x!==close);formControls.forEach(x=>x.disabled=true);
  try{
   if(result)result.width=result.height=1;if(confidence)confidence.width=confidence.height=1;if(materialReview)materialReview.width=materialReview.height=1;if(combined)combined.width=combined.height=1;if(preview)preview.width=preview.height=1;result=confidence=materialReview=combined=preview=null;bakedShape=null;bakedDirectFit=null;bakedMesh=null;
   if(autoBase&&!base){status.textContent='Loading matching stock skin…';try{await alignedBase();}catch(e){autoBase=false;baseNote.textContent='Automatic base load failed. Select a matching base UV in Advanced bake options.';}}
   bakedShape=api.shape?.()||null;bakedDirectFit=checkedDirectFit(api.directFit?.());bakedMesh=api.meshSnapshot?.()||null;if(api.experimentalGeometry&&!bakedDirectFit)throw Error('Direct geometry is missing; close and reopen projection.');
   const preferFront=facePriority.value==='1'&&selected.some(r=>r.key==='front');
   if(preferFront)selected.sort((a,b)=>Number(b.key==='front')-Number(a.key==='front'));
   const materialMode=method.value==='material',size=Number(resolution.value),faces=api.faces();if(materialMode&&size>2048)throw Error('Material-aware mode currently supports 1K and 2K to limit mobile memory. Select 2K or switch to Classic for 4K.');if(!faces.length)throw Error('No native body UV triangles available.');
   status.textContent='Preparing UV atlas…';await nextFrame();const bake=createBake(size,faces);
   let palette=null;if(materialMode){
    const front=selected.find(r=>r.key==='front');if(front){const m=getMask(front),v=api.capture(front,faces);v.photo=pixels(front.img);v.mask=m.getContext('2d').getImageData(0,0,m.width,m.height);palette=frontalPalette(faces,v);}
    initMaterialBake(bake,palette);
   }
   for(const r of selected){status.textContent='Projecting '+r.key+' photograph…';await nextFrame();const m=getMask(r),view=api.capture(r,faces);view.photo=pixels(r.img);view.mask=m.getContext('2d').getImageData(0,0,m.width,m.height);addView(bake,faces,view,{minFacing:Number(angle.value),rejectBackdrop:bg.value==='1',anchorFace:preferFront&&r.key==='front',viewKey:r.key});}
   const side=singleSideReference(refs,selected,sym.value==='1');
   if(side){status.textContent='Projecting the opposite side by symmetry…';await nextFrame();const m=getMask(side),view=api.capture(side,faces,true);view.photo=pixels(side.img);view.mask=m.getContext('2d').getImageData(0,0,m.width,m.height);addView(bake,faces,view,{minFacing:Number(angle.value),rejectBackdrop:bg.value==='1',mirrored:true,viewKey:side.key});}
   status.textContent='Filling narrow gaps and padding UV edges…';await nextFrame();const out=finishBake(bake,size/512,{gapRadius:kind.value==='combined'?size*Number(gap.value):0});
   result=canvas(size);result.getContext('2d').putImageData(new ImageData(out.rgba,size,size),0,0);confidence=canvas(size);confidence.getContext('2d').putImageData(new ImageData(out.confidence,size,size),0,0);
   if(out.materialReview){materialReview=canvas(size);materialReview.getContext('2d').putImageData(new ImageData(out.materialReview,size,size),0,0);}
   display.value=simple?'preview':'raw';composite();status.textContent=(out.total?100*out.covered/out.total:0).toFixed(1)+'% photographed · '+(out.total?100*out.mirrored/out.total:0).toFixed(1)+'% mirrored · '+(out.total?100*out.filled/out.total:0).toFixed(1)+'% locally filled · '+out.backgroundRejected.toLocaleString()+' background samples rejected · '+selected.length+' photo(s) · '+size+' × '+size+' pixels.'+(materialMode?' · '+out.materialRepaired.toLocaleString()+' disputed texels repaired · '+out.materialConflicts.toLocaleString()+' conflicting texels to review.'+(palette?'':' No reliable frontal skin sample; using source selection only.'):'');
  }catch(e){console.error(e);status.textContent='Bake failed: '+e.message;}finally{running=false;formControls.forEach(x=>x.disabled=false);buttons();refresh();}
 }
 close.onclick=()=>d.close();d.addEventListener('cancel',e=>{if(running)e.preventDefault();});d.addEventListener('close',()=>{for(const c of [result,confidence,materialReview,combined,preview,picture,output])if(c)c.width=c.height=1;d.remove();dialog=null;});buttons();d.showModal();
}
