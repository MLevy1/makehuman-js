import * as THREE from 'three';
import {basis,perspectiveDistance,projectPoint} from './camera-fit.js';
import {toPhoto} from './calibration.js';
import {createBake,addView,finishBake} from './texture-bake.mjs';
import {skinZip,installSkin} from './colors/skin-bridge.mjs';
import {zipSync,strToU8} from 'fflate';
import {MAT,EVIDENCE,MASK_COLORS,MATERIAL_COLORS,EVIDENCE_COLORS,maskClass,prepareClassification,reconstruct} from './texture-reconstruct.mjs';

const nextFrame=()=>new Promise(resolve=>setTimeout(resolve,30));
const el=(tag,text,attrs={})=>{const node=document.createElement(tag);if(text!=null)node.textContent=text;Object.assign(node,attrs);return node;};
const canvas=(w,h=w)=>el('canvas',null,{width:w,height:h});
const pixels=img=>{const c=canvas(img.naturalWidth||img.width,img.naturalHeight||img.height);const ctx=c.getContext('2d');ctx.drawImage(img,0,0);const d=ctx.getImageData(0,0,c.width,c.height);c.width=c.height=1;return d;};
const png=c=>new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('PNG encoding failed')),'image/png'));
const loadImage=file=>new Promise((resolve,reject)=>{const i=new Image(),u=URL.createObjectURL(file);i.onload=()=>{URL.revokeObjectURL(u);resolve(i);};i.onerror=()=>{URL.revokeObjectURL(u);reject(Error('Cannot read image'));};i.src=u;});
const dot=(v,q)=>v.x*q[0]+v.y*q[1]+v.z*q[2];
export function nativeFaces(mesh){
 const g=mesh.geometry,body=g.faces.filter(f=>(f.oldMaterialIndex??f.materialIndex)===0),ys=body.flatMap(f=>[g.vertices[f.a].y,g.vertices[f.b].y,g.vertices[f.c].y]);
 let lo=Infinity,hi=-Infinity;for(const y of ys){lo=Math.min(lo,y);hi=Math.max(hi,y);}
 const height=Math.max(.01,hi-lo);let zMin=Infinity,zMax=-Infinity;
 for(const v of g.vertices)if(v.y>lo+.89*height){zMin=Math.min(zMin,v.z);zMax=Math.max(zMax,v.z);}
 const zMid=Number.isFinite(zMin+zMax)?(zMin+zMax)/2:0;
 const partOf=n=>/finger|wrist|thumb|hand/i.test(n)?4:/upper.?arm|lower.?arm|forearm|shoulder|clavicle/i.test(n)?3:/foot|toe/i.test(n)?5:/upper.?leg|lower.?leg|thigh|shin|calf/i.test(n)?2:/neck/i.test(n)?7:/head|jaw|eye/i.test(n)?6:1;
 return g.faces.flatMap((f,i)=>{
  const uv=g.faceVertexUvs[0][i];if((f.oldMaterialIndex??f.materialIndex)!==0||uv?.length!==3)return [];
  const ids=[f.a,f.b,f.c],v=ids.map(j=>g.vertices[j]),h=(v.reduce((a,p)=>a+p.y,0)/3-lo)/height,z=v.reduce((a,p)=>a+p.z,0)/3,x=v.reduce((a,p)=>a+p.x,0)/3;
  const groups=new Float32Array(8);for(const id of ids){const a=g.skinIndices?.[id],b=g.skinWeights?.[id];if(a&&b)for(const k of ['x','y','z','w']){const bone=g.bones?.[a[k]]||mesh.skeleton?.bones?.[a[k]];groups[partOf(bone?.name||'')]+=b[k]||0;}}
  let part=1;for(let j=2;j<groups.length;j++)if(groups[j]>groups[part])part=j;
  if(h>.89&&part===1)part=6;
  // 2 = strong core prior, 1 = possible hairline / side scalp; front face and
  // ears are not automatically treated as scalp. All decisions remain editable.
  const rear=z<zMid,side=Math.abs(x)>height*.029;
  const scalp=h>.964||(rear&&h>.925)?2:(h>.938||(rear&&h>.884)||(side&&h>.900))?1:0;
  return [{ids,uv:uv.map(p=>[p.x,p.y]),part,scalp,positions:v.map(p=>[p.x/height,(p.y-lo)/height,(p.z-zMid)/height])}];
 });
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
export function viewProjection(vertices,faces,r,frame,t){
 const b=basis(r.key,r.camera),perspective=r.camera.projection==='perspective',dist=perspective?perspectiveDistance(r.camera):100;
 const eye=new THREE.Vector3(...b.direction).multiplyScalar(dist);
 if(perspective&&r.camera.physical){eye.addScaledVector(new THREE.Vector3(...b.right),-(r.camera.shiftX||0));eye.addScaledVector(new THREE.Vector3(...b.up),-(r.camera.shiftY||0));}
 const points=vertices.map(v=>{const p=toPhoto(projectPoint(v.toArray(),r.key,r.camera,frame),t);return {...p,z:dist-dot(v,b.direction)};});
 const direction=new THREE.Vector3(...b.direction),ab=new THREE.Vector3(),ac=new THREE.Vector3(),ray=new THREE.Vector3();
 const facing=faces.map(f=>{
  const [a,c,d]=f.ids.map(i=>vertices[i]);ab.copy(c).sub(a);ac.copy(d).sub(a);ab.cross(ac).normalize();
  if(perspective)ray.copy(eye).sub(a).normalize();else ray.copy(direction);
  return ab.dot(ray);
 });
 return {points,facing,perspective};
}

let dialog=null;
const maskCache=new Map();
const rgbCSS=c=>'rgb('+c.join(',')+')';
function storageGet(k){try{return localStorage.getItem(k);}catch{return null;}}
function storageSet(k,v){try{localStorage.setItem(k,v);return true;}catch{return false;}}
const maskKey=r=>'texture-mask-v2:'+r.photoId;
function getMask(r){
 const key=r.photoId||r.photo;let m=maskCache.get(key);
 if(!m){const s=Math.min(1,700/Math.max(r.img.width,r.img.height));m=canvas(Math.max(1,Math.round(r.img.width*s)),Math.max(1,Math.round(r.img.height*s)));const x=m.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,m.width,m.height);if(maskCache.size>=12)maskCache.delete(maskCache.keys().next().value);maskCache.set(key,m);}
 return m;
}
function restoreMask(r){
 const m=getMask(r),saved=r.photoId&&storageGet(maskKey(r));
 if(!saved)return Promise.resolve();
 return new Promise(resolve=>{const i=new Image();i.onload=()=>{m.getContext('2d').drawImage(i,0,0,m.width,m.height);resolve();};i.onerror=resolve;i.src=saved;});
}
function persistMask(r){return r.photoId?storageSet(maskKey(r),getMask(r).toDataURL('image/png')):false;}
function openProjectionDB(){return new Promise((resolve,reject)=>{const q=indexedDB.open('reference-projection-v2',1);q.onupgradeneeded=()=>q.result.createObjectStore('bakes');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});}
async function projectionDB(key,value){
 const db=await openProjectionDB();try{return await new Promise((resolve,reject)=>{const tx=db.transaction('bakes',value?'readwrite':'readonly'),store=tx.objectStore('bakes'),q=value?store.put(value,key):store.get(key);tx.oncomplete=()=>resolve(q.result);tx.onerror=tx.onabort=()=>reject(tx.error||q.error);});}finally{db.close();}
}
async function atlasBlob(data,size){const c=canvas(size);c.getContext('2d').putImageData(new ImageData(data,size,size),0,0);try{return await png(c);}finally{c.width=c.height=1;}}
async function basePixels(img,size){if(!img)return null;const c=canvas(size),ctx=c.getContext('2d');ctx.drawImage(img,0,0,size,size);const data=ctx.getImageData(0,0,size,size).data;c.width=c.height=1;return data;}
async function loadAtlasMasks(){
 const [j,b]=await Promise.all([fetch('./colors/skin-masks-v14.json'),fetch('./colors/skin-masks-v14.bin')]);if(!j.ok||!b.ok)throw Error('Anatomical masks unavailable');
 const {size,regions}=await j.json(),data=new Uint8Array(await b.arrayBuffer());if(regions.length!==13||data.length!==size*size*13)throw Error('Anatomical mask size mismatch');return {size,data};
}
async function loadNativeBase(path){
 const url=new URL('../data/skins/'+path,location.href),r=await fetch(url);if(!r.ok)throw Error('Selected skin not available');const m=await r.json();if(!m.mapDiffuse)throw Error('Selected skin has no diffuse map');
 const image=await fetch(new URL(m.mapDiffuse,url));if(!image.ok)throw Error('Selected skin texture not available');return loadImage(await image.blob());
}
const hex=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
const MAPS=[['combined','Combined reconstructed texture'],['raw','Raw photographic projection'],['skin','Underlying skin'],['fabric','Clothing layer'],['hair','Photographed hair layer'],['evidence','Combined evidence map'],['skinEvidence','Underlying skin evidence'],['material','Reconstructed material map'],['sourceMaterial','Photographic material classifications'],['confidence','Projection confidence'],['occlusion','Occlusion diagnostics'],['preview','3D combined preview']];
export function openTextureProjection(api){
 if(dialog?.isConnected){dialog.showModal();return;}
 const refs=api.references();if(!refs.length)throw Error('Add and align at least one reference photograph first.');
 const d=dialog=el('dialog');d.className='projection-dialog';
 const key=refs.map(r=>r.key+':'+(r.photoId||r.name)).join('|'),reviewKey='texture-review-v2:'+key;
 let savedReview={};try{savedReview=JSON.parse(storageGet(reviewKey)||'{}')||{};}catch{}
 const style=el('style',`
 .projection-dialog{background:#222831;color:#edf2f5;border:1px solid #536370;border-radius:13px;padding:0;width:min(1160px,96vw);max-height:92dvh;overflow:auto;box-shadow:0 18px 70px #0008}
 .projection-dialog::backdrop{background:#090e15dc}.projection-dialog *{box-sizing:border-box}.projection-header{position:sticky;top:0;background:#222831;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 16px;border-bottom:1px solid #43505c}.projection-header h2{margin:0;font-size:18px}.projection-content{padding:14px;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:16px}.projection-content h3{margin:0 0 8px}.projection-content p{font-size:12px;line-height:1.45;color:#b8c5d1;margin:6px 0 12px}.projection-block{min-width:0}.projection-row{display:flex;align-items:center;flex-wrap:wrap;gap:8px;margin:8px 0}.projection-row label{display:inline-flex;align-items:center;gap:5px}.projection-dialog input[type=range]{width:110px}.projection-dialog select,.projection-dialog input[type=text],.projection-dialog textarea{background:#161b22;color:#e6edf3;border:1px solid #52616f;border-radius:6px;padding:8px;min-width:0;max-width:100%}.projection-view{max-width:100%;max-height:48vh;object-fit:contain;display:block;margin:auto;background:#151a20;touch-action:none}.projection-atlas{width:100%;max-height:47vh;object-fit:contain;display:block;background:repeating-conic-gradient(#303a46 0% 25%,#1a2027 0% 50%) 50% / 20px 20px;border:1px solid #43505c}.projection-status{color:#a4e4d4;min-height:18px;font-size:13px}.projection-options{display:grid;gap:5px}.projection-options label{display:flex;align-items:center;gap:7px}.projection-footer{padding:0 14px 14px}.projection-dialog button{white-space:normal}.projection-dialog [hidden]{display:none!important}.projection-legend{display:flex;gap:8px;flex-wrap:wrap;font-size:11px;margin:7px 0}.projection-swatch{display:inline-block;width:11px;height:11px;border-radius:2px;margin-right:4px}.projection-review{border:1px solid #43505c;padding:10px;border-radius:8px;margin-top:10px}.projection-review textarea{width:100%;min-height:50px;resize:vertical}.projection-review summary{cursor:pointer}.projection-review output{font-size:12px;color:#afc9bb}.projection-dialog input[type=file]{max-width:100%;font-size:12px}.projection-dialog button.selected{outline:2px solid #a6d8cc;outline-offset:-2px}@media(max-width:650px){.projection-content{grid-template-columns:1fr}.projection-dialog{width:97vw;max-height:94dvh}.projection-view{max-height:40vh}.projection-atlas{max-height:42vh}}
 `);
 const header=el('div');header.className='projection-header';const close=el('button','Close');header.append(el('h2','Texture Projection · Material Reconstruction v4'),close);
 const content=el('div');content.className='projection-content';const left=el('section'),right=el('section');left.className=right.className='projection-block';content.append(left,right);
 const row=parent=>{const r=el('div');r.className='projection-row';parent.append(r);return r;};
 const btn=(parent,name,fn,primary=false)=>{const b=el('button',name,{onclick:fn});if(primary)b.className='primary';parent.append(b);return b;};
 const select=entries=>{const s=el('select');entries.forEach(([v,n])=>s.append(el('option',n,{value:v})));return s;};
 const label=(parent,name,control)=>{const l=el('label',name+' ');l.append(control);parent.append(l);return control;};
 const note=(p,s)=>p.append(el('p',s));
 const legend=(parent,labels,colors)=>{const node=el('div');node.className='projection-legend';labels.forEach((name,i)=>{const item=el('span'),sw=el('span');sw.className='projection-swatch';sw.style.background=rgbCSS(colors[i]);item.append(sw,name);node.append(item);});parent.append(node);return node;};
 const status=el('div','Preparing reconstruction…');status.className='projection-status';status.setAttribute('role','status');
 left.append(el('h3','Photographs & material masks'));note(left,'Align the photographs in Reference Studio first. Automatic classification is a starting guess based on color and anatomy; paint corrections when needed.');
 const choices=el('div');choices.className='projection-options';left.append(choices);
 const checked=refs.map(r=>{const c=el('input',null,{type:'checkbox',checked:true});label(choices,r.key[0].toUpperCase()+r.key.slice(1)+' · '+(r.name||'photo'),c);return c;});
 const rsel=select(refs.map((r,i)=>[i,r.key]));label(row(left),'Edit photograph',rsel);
 const picture=canvas(1);picture.className='projection-view';left.append(picture);
 let mode=0,drawing=false,last=null,running=false,ready=false;
 const mr=row(left),paintBtns=[];['Auto / erase','Skin','Fabric','Hair','Exclude'].forEach((name,i)=>{const b=btn(mr,name,()=>{mode=i;paintBtns.forEach((x,j)=>x.classList.toggle('selected',j===i));});b.style.borderBottom='3px solid '+rgbCSS(MASK_COLORS[i]);paintBtns.push(b);});paintBtns[0].classList.add('selected');
 const brush=el('input',null,{type:'range',min:5,max:100,value:26});label(mr,'Brush',brush);
 const masksRow=row(left);btn(masksRow,'Reset mask',()=>{const r=refs[+rsel.value],m=getMask(r),c=m.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,m.width,m.height);persistMask(r);drawMask();});
 btn(masksRow,'Export mask PNG',async()=>{try{api.download('projection-'+refs[+rsel.value].key+'-material-mask.png',await png(getMask(refs[+rsel.value])),'image/png');}catch(e){status.textContent=e.message;}});
 const maskInput=el('input',null,{type:'file',accept:'image/*'});label(masksRow,'Import mask',maskInput);
 maskInput.onchange=async()=>{try{if(!maskInput.files[0])return;const img=await loadImage(maskInput.files[0]),r=refs[+rsel.value],m=getMask(r),ctx=m.getContext('2d');ctx.fillStyle='#000';ctx.fillRect(0,0,m.width,m.height);ctx.drawImage(img,0,0,m.width,m.height);persistMask(r);drawMask();}catch(e){status.textContent=e.message;}finally{maskInput.value='';}};
 note(left,'White = automatic, orange = skin, blue = fabric, green = hair, black = exclude. Existing black-and-white masks still work. Hair is kept separate from skin and fabric; the combined texture can include projected hanging hair. Masks recover locally for saved reference photos.');
 function drawMask(){const r=refs[+rsel.value],m=getMask(r);if(picture.width!==m.width||picture.height!==m.height){picture.width=m.width;picture.height=m.height;}const ctx=picture.getContext('2d');ctx.drawImage(r.img,0,0,m.width,m.height);const image=ctx.getImageData(0,0,m.width,m.height),mask=m.getContext('2d').getImageData(0,0,m.width,m.height);
  for(let i=0;i<image.data.length;i+=4){const k=maskClass(mask.data[i],mask.data[i+1],mask.data[i+2]);if(!k)continue;const c=k===MAT.exclude?[255,50,50]:MASK_COLORS[k];for(let j=0;j<3;j++)image.data[i+j]=image.data[i+j]*.48+c[j]*.52;}ctx.putImageData(image,0,0);}
 function paint(e){const b=picture.getBoundingClientRect(),x=(e.clientX-b.left)*picture.width/b.width,y=(e.clientY-b.top)*picture.height/b.height,m=getMask(refs[+rsel.value]),c=m.getContext('2d');c.lineWidth=Number(brush.value)*2*picture.width/b.width;c.lineCap='round';c.strokeStyle=rgbCSS(MASK_COLORS[mode]);c.beginPath();c.moveTo(last?.x??x-.1,last?.y??y);c.lineTo(x,y);c.stroke();last={x,y};drawMask();}
 picture.onpointerdown=e=>{if(running||!ready)return;drawing=true;last=null;picture.setPointerCapture(e.pointerId);paint(e);};picture.onpointermove=e=>{if(drawing)paint(e);};picture.onpointerup=picture.onpointercancel=()=>{if(drawing&&!persistMask(refs[+rsel.value]))status.textContent='Mask retained in this tab; export it to preserve it.';drawing=false;last=null;};rsel.onchange=()=>{drawMask();if(display.value==='preview')refresh();};drawMask();
 right.append(el('h3','Reconstruct surface'));const opts=row(right),resolution=label(opts,'Size',select([['1024','1K'],['2048','2K'],['4096','4K raw only']]));const angle=label(opts,'Grazing angle rejection',select([['.05','Low'],['.12','Medium'],['.35','High']]));angle.value='.12';
 const lighting=label(row(right),'Lighting reduction',select([['0','Minimal'],['.35','Light'],['.65','Balanced'],['.9','Strong']]));lighting.value='.65';lighting.onchange=()=>{status.textContent='Lighting reduction changed · bake again to apply.';};
 const hairOverlay=label(row(right),'Hanging hair',select([['1','Preserve photographed hair'],['0','Remove for separate hair mesh']]));
 const backdrop=label(row(right),'Studio background',select([['1','Reject neutral backdrop'],['0','Keep all photo pixels']]));
 hairOverlay.onchange=backdrop.onchange=()=>{status.textContent='Projection options changed · bake again to apply.';};
 note(right,'Skin is synthesized continuously from the native base and photographed color/detail. Lighting reduction suppresses broad shading; it is not a true measured albedo. Use 1K initially; 4K is raw only.');
 
 const baseInput=el('input',null,{type:'file',accept:'image/*'});label(row(right),'Matching base UV',baseInput);
 const baseNote=el('p','Loading selected native skin…');right.append(baseNote);
 let base=null,baseName='',masks=null,blobs={},report=null,drawGeneration=0;
 async function selectedBase(){try{baseName=api.skin?.()||'young_caucasian_female/aligned-v1.json';base=await loadNativeBase(baseName);baseNote.textContent='Selected native skin loaded for underlying skin and missing regions.';}catch(e){base=null;baseName='';baseNote.textContent='No base skin loaded. Choose a matching UV PNG or use native skin.';}}
 btn(row(right),'Use selected native skin',async()=>{await selectedBase();baseInput.value='';status.textContent='Base updated · bake again to apply.';});
 btn(row(right),'Remove base',()=>{base=null;baseName='';baseInput.value='';baseNote.textContent='No underlying base; larger unknown areas may remain transparent.';});
 baseInput.onchange=async()=>{try{if(!baseInput.files[0])return;base=await loadImage(baseInput.files[0]);baseName=baseInput.files[0].name;baseNote.textContent='Custom UV base loaded: '+baseName+' · ensure it matches MakeHuman UVs.';}catch(e){status.textContent=e.message;}};
 const review=el('details');review.className='projection-review';review.open=true;review.append(el('summary','Review unresolved individual features'));right.append(review);
 note(review,'Unseen differentiated details retain the selected base. Optional color overrides apply to the skin layer, not to clothing. Eyes are separate geometry and are not altered here.');
 const featureControls={};
 for(const [id,title,def] of [['lips','Lip color','#a66e66'],['areolae','Nipple / areola pigment','#b47c71']]){const line=row(review),check=el('input',null,{type:'checkbox',checked:!!savedReview[id]?.enabled}),color=el('input',null,{type:'color',value:savedReview[id]?.color||def}),summary=el('output','Not assessed yet');color.disabled=!check.checked;label(line,title+' override',check);line.append(color,summary);featureControls[id]={check,color,summary};check.onchange=()=>{color.disabled=!check.checked;saveReview();};color.onchange=saveReview;}
 const eye=label(row(review),'Eye color / review',el('input',null,{type:'text',placeholder:'Unknown · use Character Studio',value:savedReview.eye||''}));eye.oninput=saveReview;
 const notes=el('textarea',null,{placeholder:'Unobserved details, uncertainty or design decisions',value:savedReview.notes||''});review.append(notes);notes.oninput=saveReview;
 function reviewData(){return {lips:{enabled:featureControls.lips.check.checked,color:featureControls.lips.color.value},areolae:{enabled:featureControls.areolae.check.checked,color:featureControls.areolae.color.value},eye:eye.value,notes:notes.value};}
 function saveReview(){storageSet(reviewKey,JSON.stringify(reviewData()));if(report)status.textContent='Review changed · rebake to apply texture color overrides.';}
 const bakeButton=btn(row(right),'Bake & reconstruct',run,true);
 const output=canvas(1);output.className='projection-atlas';right.append(output);
 const controls=row(right),display=select(MAPS);controls.append(display);
 const evidenceLegend=legend(right,['Unresolved','Observed','Reconstructed','Inferred / base','Manual override'],EVIDENCE_COLORS);
 const materialLegend=legend(right,['Unclassified','Skin','Fabric','Hair','Excluded'],MATERIAL_COLORS);
 const occlusionLegend=legend(right,['Not projected','Observed','Blocked by arm / hand','Other occlusion','Rejected backdrop'],[[100,106,115],[63,198,156],[248,150,73],[186,113,236],[90,160,240]]);
 const coverage=el('p','No bake yet.'),diagnosticText=el('p','');right.append(coverage,diagnosticText);
 const name=el('input',null,{type:'text',value:savedReview.name||'reference-reconstruction',placeholder:'Texture name'});label(row(right),'Name',name);
 const downloads=row(right),downloadBtn=btn(downloads,'Download displayed PNG',()=>savePNG(display.value)),bundleBtn=btn(downloads,'Export reconstruction ZIP',saveBundle);
 const installType=label(row(right),'Skin to install',select([['combined','Combined skin + clothing'],['skin','Underlying skin']]));
 const skinBtn=btn(downloads,'MakeHuman skin ZIP',async()=>{try{const b=blobs[installType.value];if(!b)return;api.download(filename()+'-'+installType.value+'.zip',skinZip(filename()+'-'+installType.value,new Uint8Array(await b.arrayBuffer())),'application/zip');}catch(e){status.textContent=e.message;}});
 const installBtn=btn(downloads,'Install selected skin',async()=>{try{const b=blobs[installType.value];if(!b)return;const record=await installSkin(filename()+'-'+installType.value,new Uint8Array(await b.arrayBuffer()));status.textContent='Installed '+record.name+' · select it in Character or Surface Studio.';}catch(e){status.textContent=e.message;}});
 note(right,'Material boundaries are inferred from nearby surface evidence and opposing views. Check the material and occlusion maps, correct masks, and rebake. Lighting reduction is approximate; garment UVs remain body UVs.');
 const footer=el('div');footer.className='projection-footer';footer.append(status);d.append(style,header,content,footer);document.body.append(d);
 function filename(){return name.value.trim().replace(/[^a-zA-Z0-9_-]+/g,'-')||'reference-reconstruction';}
 function buttons(){const has=Object.keys(blobs).length>0;downloadBtn.disabled=running||!blobs[display.value];bundleBtn.disabled=running||!has;skinBtn.disabled=installBtn.disabled=running||!blobs[installType.value];bakeButton.disabled=running||!ready;close.disabled=running;display.disabled=running||!has;featureControls.lips.color.disabled=running||!featureControls.lips.check.checked;featureControls.areolae.color.disabled=running||!featureControls.areolae.check.checked;}
 async function savePNG(type){if(blobs[type])api.download(filename()+'-'+type+'.png',blobs[type],'image/png');}
 async function saveBundle(){try{status.textContent='Preparing reconstruction package…';const entries={};for(const [id,b] of Object.entries(blobs))entries[id+'.png']=new Uint8Array(await b.arrayBuffer());for(const r of refs)entries['masks/'+r.key+'.png']=new Uint8Array(await (await png(getMask(r))).arrayBuffer());entries['evidence.json']=strToU8(JSON.stringify({...report,reviewCurrent:reviewData()},null,2));api.download(filename()+'.zip',new Blob([zipSync(entries,{level:0})],{type:'application/zip'}),'application/zip');status.textContent='Reconstruction package prepared.';}catch(e){status.textContent=e.message;}}
 function reportUI(){const total=report?.total||0,skinView=['skin','skinEvidence'].includes(display.value),counts=(skinView?report?.skinCounts:report?.counts)||[];coverage.textContent=total?(skinView?'Underlying skin · ':display.value==='occlusion'?'Occlusion diagnostic · ':'Combined surface · ')+(100*(skinView?(counts[1]||0):report.covered)/total).toFixed(1)+'% photographed · '+(counts.length?'Observed '+(100*counts[1]/total).toFixed(1)+'% · reconstructed '+(100*counts[2]/total).toFixed(1)+'% · inferred '+(100*counts[3]/total).toFixed(1)+'% · manual '+(100*counts[4]/total).toFixed(1)+'% · unresolved '+(100*counts[0]/total).toFixed(1)+'%':'raw bake'):'No bake yet.';
  const dg=report?.diagnostics;diagnosticText.textContent=dg&&total?'Blocked by arms in at least one view: '+(100*dg.armOccludedTexels/total).toFixed(1)+'% · garment completion '+(100*dg.garmentCompleted/total).toFixed(1)+'% · scalp completion '+(100*dg.hairCompleted/total).toFixed(1)+'% · hair reclassified '+(100*dg.reclassifiedHair/total).toFixed(1)+'% · hanging hair '+(100*(dg.hangingHairTexels||0)/total).toFixed(1)+'% · backdrop rejected '+(100*(dg.backgroundRejected||0)/total).toFixed(1)+'%':'';
  for(const id of Object.keys(featureControls)){const f=report?.featureStats?.[id];featureControls[id].summary.textContent=f?.total?(100*f.observed/f.total).toFixed(0)+'% photographed'+(f.manual?' · manual color applied':f.observed<f.total?' · remainder uses base if available':''):'Not assessed · use base or review';}
 }
 async function refresh(){const gen=++drawGeneration;const type=display.value;evidenceLegend.hidden=!['evidence','skinEvidence'].includes(type);materialLegend.hidden=!['material','sourceMaterial'].includes(type);occlusionLegend.hidden=type!=='occlusion';const blob=blobs[type==='preview'?'combined':type];if(!blob){output.width=output.height=1;buttons();return;}try{let img=await loadImage(blob);if(gen!==drawGeneration)return;if(type==='preview')img=api.preview(img,refs[+rsel.value]);if(gen!==drawGeneration)return;const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height,scale=Math.min(1,900/Math.max(w,h));output.width=Math.max(1,Math.round(w*scale));output.height=Math.max(1,Math.round(h*scale));output.getContext('2d').drawImage(img,0,0,output.width,output.height);if(type==='preview'){img.width=img.height=1;}}catch(e){status.textContent='Preview unavailable: '+e.message;}buttons();}
 display.onchange=()=>{reportUI();refresh();};installType.onchange=buttons;
 async function run(){
  const selected=refs.filter((r,i)=>checked[i].checked);if(!selected.length){status.textContent='Select at least one photograph.';return;}
  running=true;buttons();const formControls=[...d.querySelectorAll('input,select,button,textarea')].filter(x=>x!==bakeButton&&x!==close);formControls.forEach(x=>x.disabled=true);
  try{
   const size=Number(resolution.value),rawOnly=size===4096,faces=api.faces();if(!faces.length)throw Error('No native body UV triangles available.');
   status.textContent='Preparing native UV topology…';await nextFrame();const b=rawOnly?null:await basePixels(base,size),prep=rawOnly?null:prepareClassification(size,faces,b,masks),bake=createBake(size,faces,!rawOnly);
   for(const r of selected){status.textContent='Projecting '+r.key+' photograph…';await nextFrame();const m=getMask(r),view=api.capture(r,faces);view.photo=pixels(r.img);view.mask=m.getContext('2d').getImageData(0,0,m.width,m.height);addView(bake,faces,view,{minFacing:Number(angle.value),maskClass,classify:prep?.classify,rejectBackdrop:!rawOnly&&backdrop.value==='1'});}
   const reviewAtBake=reviewData(),manual={};for(const id of ['lips','areolae'])if(reviewAtBake[id].enabled)manual[id]=hex(reviewAtBake[id].color);
   let next={},info={format:'reference-reconstruction-4',hangingHair:hairOverlay.value==='1',rejectBackdrop:backdrop.value==='1',lightingReduction:Number(lighting.value),size,sources:selected.map(r=>({view:r.key,name:r.name,photoId:r.photoId})),base:baseName,reviewAtBake,rawOnly,created:new Date().toISOString()};
   if(!rawOnly){status.textContent='Reconstructing across UV seams and material boundaries…';await nextFrame();const out=reconstruct(bake,faces,b,masks,prep,manual,{lighting:Number(lighting.value),hangingHair:hairOverlay.value==='1'});info.counts=out.counts;info.skinCounts=out.skinCounts;info.featureStats=out.featureStats;info.diagnostics=out.diagnostics;
    for(const id of ['combined','skin','fabric','hair','material','sourceMaterial','evidence','skinEvidence']){status.textContent='Encoding '+id+'…';await nextFrame();next[id]=await atlasBlob(out[id],size);out[id]=null;}
   }
   status.textContent='Encoding photographic projection and confidence…';await nextFrame();
   if(bake.occluded){const img=new Uint8ClampedArray(size*size*4);for(let i=0;i<bake.domain.length;i++){if(!bake.domain[i])continue;const seen=bake.weights[i]&&bake.rgba[i*4+3]>=130,blocked=bake.occluded[i],c=seen?[63,198,156]:(blocked&2)?[248,150,73]:(blocked&4)?[90,160,240]:blocked?[186,113,236]:bake.weights[i]?[63,198,156]:[100,106,115];const o=i*4;img[o]=c[0];img[o+1]=c[1];img[o+2]=c[2];img[o+3]=255;}next.occlusion=await atlasBlob(img,size);}
   const raw=finishBake(bake,size/512);info.covered=raw.covered;info.total=raw.total;next.raw=await atlasBlob(raw.rgba,size);next.confidence=await atlasBlob(raw.confidence,size);
   blobs=next;report=info;display.value=rawOnly?'raw':'combined';reportUI();await refresh();
   try{await projectionDB(key,{blobs,report});status.textContent='Bake saved locally · export the ZIP for a portable copy.';}catch(e){status.textContent='Bake complete · local save failed; export a ZIP before closing.';}
  }catch(e){console.error(e);status.textContent='Bake failed: '+e.message;}finally{running=false;formControls.forEach(x=>x.disabled=false);buttons();}
 }
 close.onclick=()=>d.close();d.addEventListener('cancel',e=>{if(running)e.preventDefault();});d.addEventListener('close',()=>{drawGeneration++;picture.width=picture.height=output.width=output.height=1;d.remove();dialog=null;});buttons();d.showModal();
 (async()=>{try{await Promise.all(refs.map(restoreMask));drawMask();await selectedBase();try{masks=await loadAtlasMasks();}catch(e){console.warn(e);note(review,'Anatomical pigment masks unavailable; fine-feature review is disabled.');}try{const old=await projectionDB(key);if(old?.blobs&&old?.report&&d.isConnected){blobs=old.blobs;report=old.report;display.value=blobs.combined?'combined':'raw';reportUI();await refresh();status.textContent=old.report.format!=='reference-reconstruction-4'?'Recovered an older bake · press Bake & reconstruct to use v4.':'Recovered previous bake. Rebake if alignment, geometry or review choices changed.';}else status.textContent='Ready to bake and reconstruct.';}catch(e){status.textContent='Ready to bake; local recovery unavailable.';}}finally{ready=true;buttons();}})();
}
