import {limbKey,armEvidence,fitSharedPose,planarRegistration,sharedAxisDelta,armFrame,legEvidence} from './anatomy-fit.mjs';
import {captureProjectionMesh,correctionForMesh,decodeMeshValues} from '../projection-mesh.mjs';
import {smoothCorrections} from './smooth-correction.mjs';
import {pickSurface,neutralDelta,sculptOffsets} from './shared-sculpt.mjs';
import {partTypes,partMask,partOffsets} from './whole-part.mjs';
import {facialMarks,fitFaceLandmarks,checkFaceEdges} from './face-landmark-fit.mjs';
import {zipSync,unzipSync} from 'fflate';
import {pipelineStages,manualStages,isPipelineStage,restoreStage,nextStage} from './reconstruction-workflow.mjs';
import {PACK_FORMAT,PACK_NAMES,MAX_IMAGE,MAX_PACK,imageType,readReferenceSet,normalizedAnchor,generationBrief} from './reference-pack.mjs';
import {openTextureProjection,nativeFaces,posedVertices,posedVertexFrame,viewProjection} from './texture-projection.js';
import {foregroundMask,alphaMask,maskBounds,silhouetteEvidence,silhouetteLoss,conservativeStep,detailEvidence,detailLandmarks,detailLoss,detailCandidates,detailStep,snapshotVertices,meshDisplacement} from './shape-fit.mjs';
import {normalizeDirectFit} from '../../src/js/human/direct-fit.mjs';
import {directEvidence,contourMetric,sideRegistration,headContourErrors,headContourSafe} from './direct-fit-evidence.mjs';
import {buildMirrorMap} from './texture-bake.mjs';
let textureMirrorMap=null;
import * as THREE from 'three';
import {regions,edges,confidence,parseContourStage,normalizeContours,regionVertices,contourMatches,contourRms,refineContours,visiblePoint} from './contour-fit.mjs';
import {defaultPlacement,normalizePlacement,placementLimits,objectPlacement,placePoints} from './character-placement.mjs';
import {viewLockKeys,sharedLockKeys,lockOrder,normalizeLocks,isLocked,nextUnlocked,canReplacePhoto,undoUnlocked,solveHeightLock} from './workflow-locks.mjs';
import {Human} from '../../src/js/human/human.js';
import resources from 'makehuman-data/public/data/resources.json';
import {buildModifierCatalog,groupModifiers,categoryLabel} from '../modifier-catalog.js';
import {buildSymmetryPairs,applySymmetricModifier} from '../symmetry.js';
import {groups as measureGroups,getBodyIndices,measureMesh,metric,imperial} from '../measurements.js';
import {estimateProfile,profileDisplay,profileNote} from '../character-profile.js';
import {estimateClothing} from '../clothing-sizes.mjs';
import {renderClothingReadout,updateClothingReadouts} from '../clothing-readout.js';
import {estimateBraSize,sisterSizes} from '../bra-sizing.js';
import {ALIGNED_SKIN} from '../skin-alignment.mjs';
import {defaultBodyHair} from '../body-hair.js';
import {W,H,FLOOR,HEAD,pixelsPerDM,calibratedPhoto,toPhoto,toCanvas,validHeightPoints} from './calibration.js';
import {defaultCamera,baseYaw,basis,projectPoint,fitCamera,fitOverheadWrists,rmsError,residuals,cameraLimits,perspectiveDistance} from './camera-fit.js';
import {createPoseRig,zeroPose,relaxedStandingPose,editPoseAngle,symmetricPose,constrainPoseChange,posedPoints,landmarkAxes,applyPose,resetPose,fitCameraAndPose,beginLandmarkDrag,dragLandmark,beginLandmarkPosition,moveLandmarkPosition,isDraggable,twistParameter,fitGroundPose} from './pose-fit.js';
import {sceneKeys,defaultGround,normalizeGround,sceneEvidence,sceneCost,fitSceneCamera,contactState,supportEstimate} from './scene-fit.js';
import {FORMAT,openRecovery,readRecovery,writeRecovery,clearRecovery,parseProject,encodePose,decodePose,finite,normalizePoint,blobDataUrl,photoBlob,viewKeys,photoIdentity,newPhotoIdentity,writeJournal,readJournal,clearJournal,mergeRecovery,writeCharacterHandoff,writeProjectionHandoff,shapeDifferences} from './workspace-storage.js';
import {defaultViewport,viewportPoint,unviewportPoint,panViewport,zoomViewport,MIN_ZOOM,MAX_ZOOM} from './viewport-navigation.js';

const $=id=>document.getElementById(id);
const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;};
const titles={front:'Front',side:'Side (left-facing)',back:'Back',right:'Other side (right-facing)',top:'Top (overhead)',bottom:'Bottom (underside)'};
const cameraViews={front:[0,0,1],side:[1,0,0],back:[0,0,-1],right:[-1,0,0],top:[0,1,0],bottom:[0,-1,0]};
// Joint centers are sampled from the engine's own joint helper vertex mapping.
// L/R refer to the subject, not the viewer. Nose tip is a fixed surface vertex.
const marks=[
 ['crown','Crown','crown'],['nose','Nose tip',297],
 ['l-shoulder','Left shoulder','upperarm01.L____head'],['r-shoulder','Right shoulder','upperarm01.R____head'],
 ['l-elbow','Left elbow','lowerarm01.L____head'],['r-elbow','Right elbow','lowerarm01.R____head'],
 ['l-wrist','Left wrist','wrist.L____head'],['r-wrist','Right wrist','wrist.R____head'],
 ['l-palm','Left middle knuckle','finger3-1.L____head','wrist.L'],['r-palm','Right middle knuckle','finger3-1.R____head','wrist.R'],
 ['l-tip','Left middle fingertip','finger3-3.L____tail','finger3-3.L'],['r-tip','Right middle fingertip','finger3-3.R____tail','finger3-3.R'],
 ['l-hip','Left hip','upperleg01.L____head'],['r-hip','Right hip','upperleg01.R____head'],
 ['l-knee','Left knee','lowerleg01.L____head'],['r-knee','Right knee','lowerleg01.R____head'],
 ['l-ankle','Left ankle','foot.L____head'],['r-ankle','Right ankle','foot.R____head'],
 ['l-heel','Left heel',null,'foot.L'],['r-heel','Right heel',null,'foot.R'],['l-toe','Left forefoot',null,'foot.L'],['r-toe','Right forefoot',null,'foot.R'],
 ['l-ear','Left ear center',[12018,12040,12022,12044,12039],'head'],
 ['r-ear','Right ear center',[5419,5441,5423,5445,5440],'head'],
 ['l-eye','Left eye center','eye.L____tail','head'],['r-eye','Right eye center','eye.R____tail','head'],
 ['chin','Chin',5296,'head'],['mouth','Lip seam center',[474,493],'head'],
 ['l-nipple','Left nipple',[8450,8451,8452,8453,8454,8455,8456,8457,8458,8459,8460,8461,8462,8463,8464,8465],'spine02'],
 ['r-nipple','Right nipple',[1778,1779,1780,1781,1782,1783,1784,1785,1786,1787,1788,1789,1790,1791,1792,1793],'spine02'],
 ['navel','Navel',4121,'spine04'],['crotch','Crotch / inseam',4374,'root']
];
const sceneLabel=k=>({'ground-a1':'Floor line A · start','ground-a2':'Floor line A · end','ground-b1':'Floor line B · start','ground-b2':'Floor line B · end','vertical-a1':'Vertical A · start','vertical-a2':'Vertical A · end','vertical-b1':'Vertical B · start','vertical-b2':'Vertical B · end'})[k]||k;
const markLabel=k=>{const c=parseContourStage(k);return c?regions[c.region]+' · '+edges[c.edge].toLowerCase():marks.find(m=>m[0]===k)?.[1]||(k?.startsWith('scene:')?sceneLabel(k.slice(6)):k);};

const presets={Female:[0,ALIGNED_SKIN],Neutral:[.5,'default.json'],Male:[1,'young_caucasian_male/young_caucasian_male.json']};
const usual=[
 ['macrodetails/Gender','Base gender'],['macrodetails/Age','Adult age'],['macrodetails-universal/Weight','Weight'],['macrodetails-universal/Muscle','Muscle'],['macrodetails-height/Height','Height morph'],['macrodetails-proportions/BodyProportions','Proportions'],
 ['torso/torso-scale-horiz-decr|incr','Torso width'],['torso/torso-scale-depth-decr|incr','Torso depth'],['torso/torso-scale-vert-decr|incr','Torso length'],['hip/hip-scale-horiz-decr|incr','Hip width'],['hip/hip-scale-depth-decr|incr','Hip depth'],['hip/hip-scale-vert-decr|incr','Hip height'],['measure/measure-shoulder-decrease|increase','Shoulder length'],['measure/measure-waist-decrease|increase','Waist'],['measure/measure-underbust-decrease|increase','Underbust'],['breast/BreastSize','Breast fullness'],['breast/BreastFirmness','Breast firmness'],['buttocks/buttocks-volume-decr|incr','Buttocks volume'],['measure/measure-hips-decrease|increase','Hip circumference'],['legs/legs-upperlegheight-decr|incr','Upper leg length'],['legs/legs-lowerlegheight-decr|incr','Lower leg length'],['armslegs/r-upperarm-scale-vert-decr|incr','Upper arm length'],['armslegs/r-lowerarm-scale-vert-decr|incr','Forearm length'],['armslegs/r-upperleg-skinny|fat','Thigh fullness'],['armslegs/r-lowerleg-skinny|fat','Calf fullness']
];
let human,scene,renderer,camera,perspectiveCamera,body=[],bounds,measurements={},profile={},clothing={},catalog=[],pairs=new Map(),active='front',layout='all',display='overlay',tab='references',targetHeight=170,skin=ALIGNED_SKIN,linked=true,loaded=false,busy=false,pending=false,dirtyMesh=false,controlCache=[],fitMode='quick',filter='';
let recoveryDB=null,recoveryEnabled=true,restoring=true,recoveryTimer=null,recoveryWriting=null,recoveryDirty=false,recoveryFirst=0,recoveryRevision=0,recoveryPhotoKeys=null,recoveryJournalPending=false,contextLost=false,meshRevision=0,lastFrame=0,lastResidual=0;
let expanded=false,dockOpen=true,focusMode='split',dockFocus='split',previousLayout='all',markerDiameter=30,poseRig=null;
let sharedLocks=normalizeLocks(null,sharedLockKeys),lockedHeight=null,lastScaleShape=null;
const newReferenceState=key=>({key,roughAnatomyRegistration:false,topWristStep:false,locks:normalizeLocks(null,viewLockKeys),img:null,photo:null,photoId:null,name:'',head:null,floor:null,draftHead:null,dx:0,dy:0,zoom:1,angle:0,flip:false,marks:{},contours:[],showContours:true,contourSelection:null,sceneMarks:{},ground:defaultGround(),stage:null,camera:defaultCamera(),viewport:defaultViewport(),includeCrown:true,fitScale:true,showMarkers:true,fitResult:null,previousCamera:null,placement:defaultPlacement(),previousPlacement:null,pose:[],previousPose:null,poseSymmetry:false,anatomical:true,dragMode:false,drag:null,jointKey:''});
const refs=Object.fromEntries(Object.keys(titles).map(key=>[key,newReferenceState(key)]));
const locked=(r,key)=>isLocked(sharedLocks,r?.locks,key);
const replaceAllowed=r=>canReplacePhoto(r.locks);
function guard(r,key){if(!locked(r,key))return true;status('Unlock '+key+' first');return false;}
function status(s){$('status').textContent=s;const d=$('dock-message');if(d)d.textContent=s;}
function setBusy(v){busy=v;for(const id of ['open','open-expanded','save','save-expanded','new-workspace','new-expanded','match'])$(id).disabled=!loaded||v;document.querySelectorAll('#panel button,#panel input,#panel select').forEach(e=>e.disabled=v);if($('height'))$('height').disabled=!loaded||v||sharedLocks.scale;if($('match'))$('match').disabled=!loaded||v||sharedLocks.scale||sharedLocks.shape;if(!v&&loaded)renderPanel();for(const r of Object.values(refs))updateFineControls(r);updateDock();}
function download(name,content,type){const blob=content instanceof Blob?content:new Blob([content],{type});const url=URL.createObjectURL(blob);const a=make('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
function png(canvas,name){return new Promise((resolve,reject)=>canvas.toBlob(blob=>{if(!blob){reject(Error('PNG encoding failed'));return;}download(name,blob);resolve();},'image/png'));}
function heightValue(){const n=Number($('height').value);return Number.isFinite(n)&&n>=100&&n<=230?n:null;}
const verticalReference=key=>key==='top'||key==='bottom';
// Legacy calibrated profile sets use a shared horizontal origin in both height anchors; that origin is not an anatomical crown or foot point.
function profileHeightOnly(r){return ['side','right'].includes(r.key)&&locked(r,'camera')&&r.head&&r.floor&&Math.abs(r.head.x-r.floor.x)<.01;}
function transform(r){return calibratedPhoto(verticalReference(r.key)?{...r,head:null,floor:null}:r,targetHeight);}
function ctxText(ctx,text,x,y,color='#c2d5df'){ctx.fillStyle=color;ctx.font='12px system-ui';ctx.fillText(text,x,y);}
function guide(ctx,y,name,color='#779aa5'){ctx.strokeStyle=color;ctx.setLineDash([5,5]);ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();ctx.setLineDash([]);if(name)ctxText(ctx,name,8,y-4,color);}
function markPoint(ctx,p,label,color='#e2b976',screenScale=1,diameter=markerDiameter){
 // Screen-space diameter keeps rings and crosshairs legible at every
 // preview size and inspection zoom; the center is the actual landmark.
 const r=diameter/(2*screenScale),cross=Math.min(5,diameter/6)/screenScale;
 if(p.x<0||p.x>W||p.y<0||p.y>H)return;
 ctx.save();ctx.lineWidth=1.5/screenScale;ctx.strokeStyle=color;ctx.fillStyle=color;
 ctx.shadowColor='#111820';ctx.shadowBlur=2/screenScale;
 ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);
 ctx.moveTo(p.x-cross,p.y);ctx.lineTo(p.x+cross,p.y);ctx.moveTo(p.x,p.y-cross);ctx.lineTo(p.x,p.y+cross);ctx.stroke();
 if(label){
  ctx.font=(11/screenScale)+'px system-ui';const offset=r+4/screenScale,w=ctx.measureText(label).width;
  const x=p.x+offset+w<W?p.x+offset:Math.max(0,p.x-offset-w);
  const y=Math.max(12/screenScale,Math.min(H-3/screenScale,p.y-3/screenScale));
  ctx.fillText(label,x,y);
 }
 ctx.restore();
}
function imagePoint(e,cv){
 const rect=cv.getBoundingClientRect(),s=Math.min(rect.width/W,rect.height/H);
 return {x:(e.clientX-rect.left-(rect.width-W*s)/2)/s,y:(e.clientY-rect.top-(rect.height-H*s)/2)/s};
}
function updateNavigation(r){if(!r.zoomValue)return;r.zoomValue.textContent='View '+Math.round(r.viewport.zoom*100)+'%';r.zoomValue.title='Viewport zoom only — does not change alignment';r.zoomOut.disabled=r.viewport.zoom<=MIN_ZOOM+1e-6;r.zoomIn.disabled=r.viewport.zoom>=MAX_ZOOM-1e-6;}
function changeViewport(r,v){r.viewport=v;updateNavigation(r);queue();}
function setDragMode(r,on){
 if(on&&fineMode)setFineMode(false);
 if(on&&!guard(r,'pose'))return;
 if(r.drag)finishMeshDrag(r);
 if(active!==r.key)setActive(r.key);
 r.dragMode=on;
 if(on){cancelHeight(r);r.stage=null;r.showMarkers=true;if(display==='photo'){display='overlay';document.querySelectorAll('[data-display]').forEach(b=>b.classList.toggle('selected',b.dataset.display==='overlay'));}setTab('pose');}
 updateView(r);renderPanel();queue();
}
function hitMeshMarker(r,p){
 if(!loaded||!poseRig||locked(r,'pose')||!r.dragMode||r.stage||display==='photo')return null;
 const scale=Math.min(r.cv.clientWidth/W,r.cv.clientHeight/H),points=referencePoints(r),frame=cameraFrame();
 let best=null,dist=Math.max(15,markerDiameter*.6/2+5)/Math.max(.01,scale);
 for(const [key,point] of Object.entries(points)){
  if(!point||!isDraggable(key)||!visiblePoint(point,r.key,r.camera))continue;const q=viewportPoint(projectPoint(point,r.key,r.camera,frame),r.viewport);
  if(q.x<0||q.x>W||q.y<0||q.y>H)continue;const d=Math.hypot(p.x-q.x,p.y-q.y);
  if(d<dist){best=key;dist=d;}
 }
 return best;
}
function beginMeshDrag(r,p,id){
 const key=hitMeshMarker(r,p);if(!key)return false;
 const session=beginLandmarkDrag(poseRig,key,r.key,cameraFrame(),r.camera,r.pose,cameraPairs(r).map(x=>x.key),groundOptions(r));if(!session)return false;
 const q=unviewportPoint(p,r.viewport);
 r.jointKey=key;r.depthSession=null;
 r.drag={id,key,session,target:session.origin,pending:false,moved:false,offset:{x:session.origin.x-q.x,y:session.origin.y-q.y},previous:r.pose.slice()};
 queue();return true;
}
function moveMeshDrag(r,p){
 const d=r.drag;if(!d)return;const q=unviewportPoint(p,r.viewport);
 d.target={x:q.x+d.offset.x,y:q.y+d.offset.y};d.pending=true;
 if(!d.moved){d.moved=true;r.previousCamera={...r.camera};r.previousPose=d.previous.slice();}
 queue();
}
function applyMeshDrag(r){
 const d=r.drag;if(!d||!d.pending||locked(r,'pose'))return;d.pending=false;
 const out=dragLandmark(d.session,d.target,r.pose);r.pose=out.pose;r.fitResult=null;d.error=out.error;
 r.info.textContent=markLabel(d.key)+' · '+out.error.toFixed(1)+' px from drag target'+(out.blocked?' · anatomical guard':out.nearLimit.length?' · movement limit reached':'');
}
function finishMeshDrag(r){
 if(!r.drag)return;
 applyMeshDrag(r);const d=r.drag;r.drag=null;
 if(d.moved){r.fitResult=null;status('Pose adjusted');renderPanel();}
 updateView(r);renderArticulation();if(d.moved)r.info.textContent=markLabel(d.key)+' · '+(d.error??0).toFixed(1)+' px remaining';queue();
}
function undoReference(r){
 if(!r.previousCamera)return;
 if(locked(r,'camera')&&locked(r,'pose')){status('Unlock camera or pose to undo');return;}
 Object.assign(r,undoUnlocked(r.camera,r.pose,r.previousCamera,r.previousPose,r.locks));r.previousCamera=null;
 r.previousPose=null;r.fitResult=null;updateView(r);renderPanel();queue();
}
// Shared surface edit mode. The selected native vertex ID follows the
// character between views. A stroke commits once on release so the phone
// doesn't rebuild the skeleton on every pointer event.
let fineMode=false,fineRadius=.5,fineMirror=true,fineSelected=null,fineDrag=null,fineUndo=[],fineRedo=[];
let finePart='brush',finePartSide=null,fineBlend=1,partCache=null;
function getPartMask(side){
 const key=JSON.stringify([meshRevision,finePart,side,fineBlend]);
 if(!partCache||partCache.revision!==meshRevision)partCache={revision:meshRevision,masks:new Map()};
 if(!partCache.masks.has(key)){
  const mesh=human.mesh,g=mesh.geometry;
  partCache.masks.set(key,partMask({vertices:g.vertices,faces:nativeFaces(mesh),bones:mesh.skeleton.bones,skinIndices:g.skinIndices,skinWeights:g.skinWeights,jointGroups:human.metadata.joint_pos_idxs},finePart,side,fineBlend));
 }
 return partCache.masks.get(key);
}
function chooseFinePart(index){
 if(finePart==='brush'||finePart==='smooth')return null;
 const sides=partTypes[finePart].central?['C']:['L','R'];
 let best=null;for(const side of sides){const w=getPartMask(side).weights[index];if(!best||w>best.w)best={side,w};}
 if(!best||best.w<.95)throw Error('Tap the '+partTypes[finePart].label.toLowerCase()+' itself, not the surrounding area.');
 return best.side;
}
function finePartLabel(){return (finePartSide==='L'?'Left ':finePartSide==='R'?'Right ':'')+(partTypes[finePart]?.label||'').toLowerCase();}
function changeFinePart(value){finePart=value;finePartSide=null;fineSelected=null;fineDrag=null;partCache=null;for(const r of Object.values(refs))updateFineControls(r);queue(false,false);status(value==='brush'?'Tap a surface to edit locally.':value==='smooth'?'Select a distorted area, then tap Smooth selected.':'Tap the '+partTypes[value].label.toLowerCase()+' to move the entire part.');}

const fineEnabled=()=>loaded&&!busy&&!sharedLocks.shape&&!autoShapeProposal;
function fineSignature(){return JSON.stringify(shapeValues());}
function fineHistoryOK(entry,undo){return !!entry&&entry.signature===fineSignature()&&sameFaceFit(undo?entry.after:entry.before);}
function clearFineHistory(){fineUndo=[];fineRedo=[];fineSelected=null;fineDrag=null;finePartSide=null;partCache=null;}
function withFinePose(r,fn){
 const origin=human.position.clone(),rotation=human.quaternion.clone(),frame=cameraFrame();
 try{const t=objectPlacement(r.placement,neutralFloor(),frame.midY,origin);human.position.copy(t.position);human.quaternion.copy(t.q);applyPose(poseRig,r.pose);human.updateMatrixWorld(true);
  return fn(human.mesh,origin,frame);
 }finally{resetPose(poseRig);human.position.copy(origin);human.quaternion.copy(rotation);human.updateMatrixWorld(true);}
}
function fineFrame(r,id){
 const cacheKey=JSON.stringify([meshRevision,id,r.pose,r.placement]);
 if(r.fineFrame?.key===cacheKey)return r.fineFrame.value;
 const value=withFinePose(r,(mesh,origin,frame)=>posedVertexFrame(mesh,origin,frame.midY,id));r.fineFrame={key:cacheKey,value};return value;
}
function setFineMode(on){
 if(on&&!fineEnabled())return;
 fineDrag=null;fineMode=on;
 if(on){const preview=expanded&&focusMode==='preview';for(const r of Object.values(refs)){if(r.drag)finishMeshDrag(r);r.dragMode=false;r.stage=null;cancelHeight(r);}
  if(tab!=='reconstruct')setTab('reconstruct');if(preview)setFocusMode('preview');
  if(display==='photo'){display='overlay';document.querySelectorAll('[data-display]').forEach(b=>b.classList.toggle('selected',b.dataset.display==='overlay'));}
 }
 for(const r of Object.values(refs))updateFineControls(r);
 renderPanel();queue(false,false);status(on?'Fine geometry: tap a visible surface, then drag or nudge. Changes are shared across every view.':'Fine geometry editing off.');
}
function beginFineDrag(r,p,id){
 if(!fineMode||!fineEnabled()||display==='photo'||r.camera.projection==='perspective')return false;
 try{
  const q=unviewportPoint(p,r.viewport),b=basis(r.key,r.camera),frame=cameraFrame();
  // Dragging the existing handle preserves the same native selection when
  // switching views. Else pick the frontmost actual mesh triangle.
  let selected=null;
  if(fineSelected!==null){const f=fineFrame(r,fineSelected),s=viewportPoint(projectPoint(f.point,r.key,r.camera,frame),r.viewport);
   const screen=Math.max(.01,Math.min(r.cv.clientWidth/W,r.cv.clientHeight/H));if(Math.hypot(s.x-p.x,s.y-p.y)*screen<18)selected=fineSelected;}
  if(selected===null){
   const points=withFinePose(r,(mesh,origin,f)=>posedVertices(mesh,origin,f.midY).map(v=>({...projectPoint(v.toArray(),r.key,r.camera,f),z:v.x*b.direction[0]+v.y*b.direction[1]+v.z*b.direction[2]})));
   selected=pickSurface(points,nativeFaces(human.mesh),q)?.id??null;
  }
  if(selected===null)return false;
  const side=chooseFinePart(selected);fineSelected=selected;finePartSide=side;const f=fineFrame(r,selected);
  fineDrag={view:r.key,id,index:selected,start:q,target:q,axes:f.axes,origin:projectPoint(f.point,r.key,r.camera,frame),scale:frame.ppm*r.camera.zoom,basis:b};
  for(const v of Object.values(refs))updateFineControls(v);queue(false,false);return true;
 }catch(e){status('Fine selection stopped: '+e.message);return false;}
}
function moveFineDrag(r,p){if(fineDrag?.view!==r.key)return;fineDrag.target=unviewportPoint(p,r.viewport);queue(false,false);}
function applyFineEdit(r,index,dx,dy,axes=null,b=null,scale=null){
 if(!fineEnabled()||r.camera.projection==='perspective'||index===null)return;
 try{
  const frame=cameraFrame(),v=human.mesh.geometry.vertices,vertices=v.map(q=>[q.x,q.y,q.z]),previous=human.targets.experimentalDirectFit||null;
  const delta=neutralDelta(dx,dy,scale??frame.ppm*r.camera.zoom,b||basis(r.key,r.camera),axes||fineFrame(r,index).axes);
  const whole=finePart!=='brush'&&finePart!=='smooth'&&finePartSide!==null;
  const mask=whole?getPartMask(finePartSide).weights:null,opposite=whole&&fineMirror&&finePartSide!=='C'?getPartMask(finePartSide==='L'?'R':'L').weights:null;
  // Whole-part translations preserve every core vertex's relative position.
  let fit=whole?partOffsets(mask,opposite,delta):sculptOffsets(vertices,vertices[index],delta,fineRadius,fineMirror);
  const faces=nativeFaces(human.mesh);let edge=checkFaceEdges(vertices,faces,fit.offsets);
  const jointProtected=whole&&['foot','hand'].includes(finePart),safe=e=>e.ok&&(!jointProtected||(e.minRatio>=.76&&e.maxRatio<=1.32));
  if(whole&&!safe(edge)){for(let j=0;j<5&&!safe(edge);j++){fit=partOffsets(mask,opposite,fit.delta.map(x=>x*.5));fit.limited=true;edge=checkFaceEdges(vertices,faces,fit.offsets);}}
  if(Math.hypot(...fit.delta)<.002)return;
  if(!fit.offsets.some(a=>a.some(x=>Math.abs(x)>.0001))){status('No movement with this brush · try Mirror off.');return;}
  if(!safe(edge))throw Error(whole?'Joint transition would stretch too much. Use a smaller move or softer blend.':'Local geometry would stretch too much. Use a smaller movement or a larger brush.');
  commitFineOffsets(vertices,fit.offsets,previous);
  status((whole?finePartLabel()+' moved':'Shared geometry adjusted')+' '+(Math.hypot(...fit.delta)*10).toFixed(2)+' cm'+(fit.limited?' · safe stroke limit':'')+' · all views updated · rebake before transfer.');
 }catch(e){status('Fine edit stopped: '+e.message);}
}
function commitFineOffsets(vertices,offsets,previous){
  const target=vertices.map((p,i)=>({x:p[0]+offsets[i][0],y:p[1]+offsets[i][1],z:p[2]+offsets[i][2]}));
  if(sharedLocks.scale){let lo=Infinity,hi=-Infinity;for(const i of body){lo=Math.min(lo,target[i].y);hi=Math.max(hi,target[i].y);}if(Math.abs((hi-lo)-(bounds.maxY-bounds.minY))>.001)throw Error('Height is locked. Unlock Scale to edit the crown or soles vertically.');}
  const snapshot=captureProjectionMesh({faces:human.mesh.geometry.faces,vertices:target});
  const candidate=correctionForMesh(human.mesh.geometry,snapshot,previous),signature=fineSignature();
  setDirectFit(candidate);fineUndo.push({before:previous,after:human.targets.experimentalDirectFit,signature});if(fineUndo.length>25)fineUndo.shift();fineRedo=[];
  faceFitUndo=null;faceFitReport='';directFitReport='Shared fine geometry edited · rebake texture before transfer.';
  dirtyMesh=true;flush();renderPanel();for(const v of Object.values(refs))updateFineControls(v);scheduleRecovery();
}
function smoothFineSelection(){
 if(!fineEnabled()||fineSelected===null||finePart!=='smooth')return;
 try{
  const previous=human.targets.experimentalDirectFit;
  if(previous?.version!==2)throw Error('No direct correction to smooth. This tool preserves the underlying anatomy.');
  const g=human.mesh.geometry,vertices=g.vertices.map(v=>[v.x,v.y,v.z]),faces=nativeFaces(human.mesh),residual=decodeMeshValues(previous.offsets,previous.count);
  const fit=smoothCorrections(vertices,faces,residual,fineSelected,fineRadius,fineMirror);
  if(fit.max<.0005){status('No uneven correction found in this area.');return;}
  let offsets=fit.offsets,edge=checkFaceEdges(vertices,faces,offsets);
  for(let j=0;j<4&&!edge.ok;j++){offsets=offsets.map(a=>a.map(x=>x*.5));edge=checkFaceEdges(vertices,faces,offsets);}
  if(!edge.ok)throw Error('Repair would distort the surface. Try a larger radius.');
  commitFineOffsets(vertices,offsets,previous);
  status('Smoothed local correction · repeat if needed · rebake before transfer.');
 }catch(e){status('Smoothing stopped: '+e.message);}
}
function finishFineDrag(r,commit=true){
 const d=fineDrag;if(!d||d.view!==r.key)return;fineDrag=null;
 if(commit&&finePart!=='smooth'){const dx=d.target.x-d.start.x,dy=d.target.y-d.start.y;if(Math.hypot(dx,dy)*r.viewport.zoom>.35)applyFineEdit(r,d.index,dx,dy,d.axes,d.basis,d.scale);}
 queue(false,false);
}
function fineNudge(r,x,y){
 if(fineSelected===null)return;const scale=cameraFrame().ppm*r.camera.zoom;
 applyFineEdit(r,fineSelected,x*scale*.01,y*scale*.01);
}
function fineFocus(r){
 if(fineSelected===null||!fineEnabled()||r.camera.projection==='perspective')return;
 const q=projectPoint(fineFrame(r,fineSelected).point,r.key,r.camera,cameraFrame());
 const v=zoomViewport(r.viewport,Math.max(1,2.5/r.viewport.zoom),viewportPoint(q,r.viewport)),p=viewportPoint(q,v);
 changeViewport(r,panViewport(v,W/2-p.x,H/2-p.y));
}
function fineUndoRedo(undo){
 if(!fineEnabled())return;const from=undo?fineUndo:fineRedo,to=undo?fineRedo:fineUndo,entry=from.at(-1);
 if(!fineHistoryOK(entry,undo)){status('No fine edit to '+(undo?'undo':'redo')+' for this geometry.');return;}
 setDirectFit(undo?entry.before:entry.after);from.pop();to.push(entry);directFitReport='Shared fine geometry edited · rebake texture before transfer.';dirtyMesh=true;flush();renderPanel();for(const r of Object.values(refs))updateFineControls(r);scheduleRecovery();status((undo?'Undid':'Redid')+' shared geometry stroke · rebake before transfer.');
}
function globalFineRadius(value){fineRadius=value;for(const r of Object.values(refs))updateFineControls(r);queue(false,false);}
function updateFineControls(r){
 if(!r.fineBtn)return;
 r.fineBtn.hidden=!r.img||tab!=='reconstruct';r.fineBtn.disabled=!fineEnabled()||r.camera.projection==='perspective';
 r.fineBtn.classList.toggle('selected',fineMode);r.fineBtn.setAttribute('aria-pressed',String(fineMode));r.fineBtn.textContent=fineMode?'Done editing':'Fine edit';
 r.fineBar.hidden=!fineMode||tab!=='reconstruct'||active!==r.key;r.fineRadius.value=String(fineRadius);
 r.finePart.value=finePart;r.fineBlend.value=String(fineBlend);r.fineRadius.hidden=!['brush','smooth'].includes(finePart);r.fineBlend.hidden=['brush','smooth'].includes(finePart);r.finePart.disabled=r.fineBlend.disabled=!fineEnabled();r.fineSym.textContent=fineMirror?'Mirror on':'Mirror off';r.fineSym.classList.toggle('selected',fineMirror);
 const enabled=fineEnabled()&&fineSelected!==null&&r.camera.projection!=='perspective';
 for(const e of r.fineNudges){e.disabled=!enabled||finePart==='smooth';e.hidden=finePart==='smooth';}r.smoothFine.hidden=finePart!=='smooth';r.smoothFine.disabled=!enabled;r.fineFocus.disabled=!enabled;r.fineRadius.disabled=r.fineSym.disabled=!fineEnabled();if(finePart==='head')r.fineSym.disabled=true;
 r.fineUndo.disabled=!fineEnabled()||!fineHistoryOK(fineUndo.at(-1),true);r.fineRedo.disabled=!fineEnabled()||!fineHistoryOK(fineRedo.at(-1),false);
}
function drawFineSelection(r,ctx,screenScale){
 if(!fineMode||tab!=='reconstruct'||fineSelected===null||display==='photo'||r.camera.projection==='perspective')return;
 const frame=fineFrame(r,fineSelected),q=viewportPoint(projectPoint(frame.point,r.key,r.camera,cameraFrame()),r.viewport);
 const radius=fineRadius*cameraFrame().ppm*r.camera.zoom*r.viewport.zoom;
 if(['brush','smooth'].includes(finePart)){ctx.save();ctx.strokeStyle='#80d0bf';ctx.lineWidth=1.5/screenScale;ctx.setLineDash([4/screenScale,4/screenScale]);ctx.beginPath();ctx.arc(q.x,q.y,radius,0,Math.PI*2);ctx.stroke();ctx.restore();}
 markPoint(ctx,q,finePart==='brush'?'':finePart==='smooth'?'Smooth':finePartLabel(),'#80d0bf',screenScale,25);
 if(finePart!=='smooth'&&fineDrag?.view===r.key){const d=fineDrag,target=viewportPoint({x:d.origin.x+d.target.x-d.start.x,y:d.origin.y+d.target.y-d.start.y},r.viewport);ctx.save();ctx.strokeStyle='#fff';ctx.lineWidth=2/screenScale;ctx.beginPath();ctx.moveTo(q.x,q.y);ctx.lineTo(target.x,target.y);ctx.stroke();ctx.restore();markPoint(ctx,target,'','#fff',screenScale,18);}
}
function installNavigation(r){
 const cv=r.cv,pointers=new Map();let moved=false;const midpoint=a=>({x:(a[0].x+a[1].x)/2,y:(a[0].y+a[1].y)/2}),distance=a=>Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);
 cv.addEventListener('pointerdown',e=>{
  if(e.pointerType==='mouse'&&e.button!==0)return;e.preventDefault();
  if(active!==r.key)setActive(r.key);
  if(!pointers.size)moved=false;else{moved=true;finishMeshDrag(r);finishFineDrag(r,false);}
  const p=imagePoint(e,cv);pointers.set(e.pointerId,{...p,startX:p.x,startY:p.y});
  cv.setPointerCapture(e.pointerId);if(pointers.size===1&&(fineMode?beginFineDrag(r,p,e.pointerId):beginMeshDrag(r,p,e.pointerId)))moved=true;
 });
 cv.addEventListener('pointermove',e=>{
  if(!pointers.has(e.pointerId))return;e.preventDefault();
  const old=pointers.get(e.pointerId),before=[...pointers.values()],p=imagePoint(e,cv);pointers.set(e.pointerId,{...old,...p});const after=[...pointers.values()];
  if(fineDrag?.id===e.pointerId&&after.length===1){moveFineDrag(r,p);return;}
  if(r.drag?.id===e.pointerId&&after.length===1){moveMeshDrag(r,p);return;}
  if(after.length===1){
   if(!moved){const rect=cv.getBoundingClientRect(),scale=Math.min(rect.width/W,rect.height/H);if(Math.hypot(p.x-old.startX,p.y-old.startY)*scale<6)return;moved=true;changeViewport(r,panViewport(r.viewport,p.x-old.startX,p.y-old.startY));}
   else changeViewport(r,panViewport(r.viewport,p.x-old.x,p.y-old.y));
  }else if(after.length===2){moved=true;const a=midpoint(before),b=midpoint(after),factor=Math.max(1,distance(after))/Math.max(1,distance(before));changeViewport(r,zoomViewport(r.viewport,factor,a,b));}
 });
 cv.addEventListener('pointerup',e=>{
  if(!pointers.has(e.pointerId))return;e.preventDefault();
  const old=pointers.get(e.pointerId),p=imagePoint(e,cv),rect=cv.getBoundingClientRect(),s=Math.min(rect.width/W,rect.height/H);
  if(Math.hypot(p.x-old.startX,p.y-old.startY)*s>=6)moved=true;
  if(fineDrag?.id===e.pointerId){moveFineDrag(r,p);finishFineDrag(r,Math.hypot(p.x-old.startX,p.y-old.startY)*s>=2);moved=true;}
  if(r.drag?.id===e.pointerId){if(Math.hypot(p.x-old.startX,p.y-old.startY)*s>=2||r.drag.moved)moveMeshDrag(r,p);finishMeshDrag(r);moved=true;}
  const tap=!moved&&pointers.size===1;pointers.delete(e.pointerId);if(tap)clickCanvas(r,e);
  if(!pointers.size)moved=false;
 });
 for(const name of ['pointercancel','lostpointercapture'])cv.addEventListener(name,e=>{if(pointers.has(e.pointerId)){if(fineDrag?.id===e.pointerId)finishFineDrag(r,false);if(r.drag?.id===e.pointerId)finishMeshDrag(r);pointers.delete(e.pointerId);moved=!!pointers.size;}});
 cv.addEventListener('wheel',e=>{e.preventDefault();if(active!==r.key)setActive(r.key);const p=imagePoint(e,cv),delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?220:1);changeViewport(r,zoomViewport(r.viewport,Math.exp(-delta*.0018),p));},{passive:false});
}
function clearRef(r){if(!replaceAllowed(r)){status('Unlock photo, camera, position and pose before replacing the reference');return;}if(r.img)r.img.src='';Object.assign(r,{img:null,photo:null,photoId:null,name:'',head:null,floor:null,draftHead:null,dx:0,dy:0,zoom:1,angle:0,flip:false,marks:{},contours:[],showContours:true,contourSelection:null,sceneMarks:{},ground:defaultGround(),stage:null,camera:defaultCamera(),viewport:defaultViewport(),fitScale:true,includeCrown:true,fitResult:null,previousCamera:null,placement:defaultPlacement(),previousPlacement:null,pose:[],previousPose:null,poseSymmetry:false,anatomical:true,dragMode:false,drag:null,jointKey:''});updateView(r);renderPanel();queue();}
function setActive(key){active=key;for(const r of Object.values(refs))updateFineControls(r);for(const r of Object.values(refs))r.card.classList.toggle('active',r.key===key);renderPanel();updateExpanded();queue();}
function setLayout(value){if(expanded&&value==='all')value=active;layout=value;$('views').classList.toggle('single',value!=='all');for(const r of Object.values(refs))r.card.hidden=value!=='all'&&r.key!==value;document.querySelectorAll('[data-layout]').forEach(b=>b.classList.toggle('selected',b.dataset.layout===value));if(value!=='all')setActive(value);queue();}
// The same live settings panel moves into the expanded preview; no duplicate
// sliders, IDs, lock state or handlers. Collapsing preserves all input values.
function setFocusMode(mode){
 if(!['preview','split','controls'].includes(mode))mode='split';
 focusMode=mode;dockOpen=mode!=='preview';if(dockOpen)dockFocus=mode;
 const dock=$('expanded-dock'),workspace=$('workspace');if(!dock)return;
 dock.classList.toggle('collapsed',!dockOpen);
 workspace.dataset.focus=mode;
 for(const k of ['preview','split','controls']){const b=$('focus-'+k);if(b){b.classList.toggle('selected',k===mode);b.setAttribute('aria-pressed',String(k===mode));}}
 queue(false,false);
}
function setDockOpen(on){setFocusMode(on?dockFocus:'preview');}
const dockStages=[...pipelineStages,...manualStages];
function updateDock(){
 const select=$('dock-stage');if(!select)return;
 const r=refs[active],entry=dockStages.find(x=>x[0]===tab)||dockStages[0],key=entry[2],b=$('dock-lock');
 const options=isPipelineStage(tab)?pipelineStages:dockStages;
 const signature=options.map(([t,name,k])=>t+':'+(k&&locked(r,k))).join('|');
 if(select.dataset.signature!==signature){select.replaceChildren(...options.map(([t,name,k])=>new Option((isPipelineStage(t)?'':'Advanced · ')+name+(k&&locked(r,k)?' ✓':''),t)));select.dataset.signature=signature;}
 select.value=entry[0];select.disabled=!loaded||busy;
 b.hidden=!key;if(b.parentElement)b.parentElement.classList.toggle('no-lock',!key);b.disabled=!loaded||busy||!key||(key==='photo'&&!r.img);const on=!!key&&locked(r,key);b.textContent=on?'Unlock':'Lock';b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on));b.setAttribute('aria-label',(on?'Unlock ':'Lock ')+entry[1]);
 $('dock-next').disabled=!loaded||busy||!nextStage(tab);
}
function moveWorkflowPanel(){
 const panel=$('workflow-panel'),dock=$('expanded-dock'),joint=$('joint-controls'),workspace=$('workspace');
 workspace.classList.toggle('expanded',expanded);dock.hidden=!expanded;$('focus-bar').hidden=!expanded;
 document.querySelector('header').inert=expanded;panel.inert=false;
 if(expanded){
  $('dock-slot').append(panel);panel.insertBefore(joint,$('panel'));setFocusMode(focusMode);
 }else{
  document.querySelector('main').append(panel);workspace.insertBefore(joint,dock);
 }
}
function updateExpanded(){
 if(!$('expanded-mark'))return;
 renderArticulation();updateDock();const r=refs[active],select=$('expanded-landmark'),fit=$('expanded-fit'),cancel=$('expanded-cancel');
 // Marking stays available with the controls hidden, and during camera work.
 const marking=!!r.stage;
 $('expanded-mark').hidden=!expanded||!r.img||(!marking&&!(tab==='camera'&&cameraMode==='landmarks'&&!dockOpen));
 for(const v of Object.values(refs)){if(v.expandBtn){v.expandBtn.textContent=expanded?'Close view':'Expand';v.expandBtn.setAttribute('aria-expanded',String(expanded));}}
 if(!expanded||!r.img)return;
 const calibrating=r.stage==='head'||r.stage==='floor',sceneMark=r.stage?.startsWith('scene:')||r.stage?.startsWith('contour:');
 select.replaceChildren(new Option(calibrating?(r.stage==='head'?'Tap crown':'Tap floor'):sceneMark?'Tap '+markLabel(r.stage):'Choose landmark…',''));
 for(const [k,label] of marks)select.add(new Option((r.marks[k]?'✓ ':'')+label,k));
 select.value=!calibrating&&!sceneMark&&r.stage?r.stage:'';
 select.disabled=!!(calibrating||sceneMark);cancel.hidden=!r.stage;const insufficient=calibrating||!loaded||cameraPairs(r).length<4;
 fit.hidden=marking;fit.disabled=insufficient||locked(r,'camera');$('expanded-pose-fit').hidden=marking;$('expanded-pose-fit').disabled=insufficient||!poseRig||locked(r,'pose');$('expanded-pose-fit').textContent=locked(r,'camera')?'Fit pose only':'Fit camera & pose';
}
function toggleExpanded(r){
 if(!expanded){previousLayout=layout;expanded=true;focusMode=r.stage?'preview':'split';dockFocus='split';dockOpen=!r.stage;moveWorkflowPanel();setLayout(r.key);}
 else{expanded=false;moveWorkflowPanel();setLayout(previousLayout==='all'?'all':active);}
 updateExpanded();renderPanel();queue();
}
function collapseForMark(){if(expanded){setDockOpen(false);updateExpanded();}}
function startCal(r){if(!r.img||!guard(r,'photo')||!guard(r,'camera'))return;
 if(verticalReference(r.key)){active=r.key;setLayout(r.key);setTab('calibrate');r.topWristStep=true;r.stage='l-wrist';updateView(r);renderPanel();collapseForMark();queue();status('Tap the character’s left wrist first, then right wrist');return;}
 r.draftHead=null;r.stage='head';active=r.key;setLayout(r.key);setTab('calibrate');updateView(r);collapseForMark();queue();}
function cancelHeight(r){
 if(r.topWristStep){r.topWristStep=false;r.stage=null;updateView(r);}
 if(r.stage==='head'||r.stage==='floor'){
  // Keep a previously calibrated photo unchanged. For a cropped photo,
  // a marked crown is still a useful independent anatomical landmark.
  if(!r.floor&&r.draftHead&&!r.marks.crown)r.marks.crown=r.draftHead;
  r.draftHead=null;r.stage=null;r.fitResult=null;updateView(r);
 }
}
function useLandmarks(r){cancelHeight(r);if(!r.floor)r.fitScale=true;setCameraMode('landmarks');}
function decodeImage(source){return new Promise((resolve,reject)=>{const temporary=typeof source!=='string',url=temporary?URL.createObjectURL(source):source,img=new Image();img.onload=()=>{if(temporary)URL.revokeObjectURL(url);resolve(img);};img.onerror=()=>{if(temporary)URL.revokeObjectURL(url);reject(Error('Image could not be decoded'));};img.src=url;});}
function canvasPhoto(canvas){return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Photo conversion failed')),'image/jpeg',.9));}
async function loadPhoto(r,file){
 if(!file||busy)return;if(!replaceAllowed(r)){status('Unlock photo, camera, position and pose before replacing the reference');return;}setBusy(true);
 try{const image=await decodeImage(file);if(!image.naturalWidth)throw Error('Empty image');
 // Limit working image memory; saved coordinates belong to this exact bitmap.
 const dest=document.createElement('canvas'),scale=Math.min(1,2000/Math.max(image.naturalWidth,image.naturalHeight));dest.width=Math.max(1,Math.round(image.naturalWidth*scale));dest.height=Math.max(1,Math.round(image.naturalHeight*scale));dest.getContext('2d').fillStyle='#202630';dest.getContext('2d').fillRect(0,0,dest.width,dest.height);dest.getContext('2d').drawImage(image,0,0,dest.width,dest.height);image.src='';
 const photo=dest.toDataURL('image/jpeg',.9);dest.width=dest.height=1;const img=await decodeImage(photo);
 Object.assign(r,{img,photo,photoId:newPhotoIdentity(),name:file.name,head:null,floor:null,draftHead:null,dx:0,dy:0,zoom:1,angle:0,flip:false,marks:{},contours:[],showContours:true,contourSelection:null,sceneMarks:{},ground:defaultGround(),stage:null,camera:defaultCamera(),viewport:defaultViewport(),includeCrown:true,fitScale:true,fitResult:null,previousCamera:null,placement:defaultPlacement(),previousPlacement:null,pose:[],previousPose:null,poseSymmetry:false,anatomical:true,dragMode:false,drag:null,jointKey:''});
 if(verticalReference(r.key)){r.pose=refs.front.img?refs.front.pose.slice():relaxedStandingPose(poseRig,'t-pose');r.topWristStep=false;r.viewport={...defaultViewport(),zoom:.85};showReferenceOverlays();}
 active=r.key;setLayout(r.key);setTab('references');if(!expanded&&matchMedia('(max-width:600px) and (orientation:portrait)').matches)toggleExpanded(r);if(expanded)setDockOpen(true);updateView(r);status('Photo loaded locally');
 }catch(e){status('Image could not be opened: '+e.message);}finally{if(recoveryEnabled)recoveryStatus('Saving locally…');recoveryDirty=true;await saveRecovery(true);setBusy(false);queue(false,false);}
}
function clickCanvas(r,e){
 if(active!==r.key){setActive(r.key);if(!r.stage)return;}
 if(!r.img||!r.stage)return;if((r.stage==='head'||r.stage==='floor')&&(!guard(r,'photo')||!guard(r,'camera')))return;const p=unviewportPoint(imagePoint(e,r.cv),r.viewport),src=toPhoto(p,transform(r));if(src.x<0||src.y<0||src.x>r.img.width||src.y>r.img.height)return;
 if(r.stage==='head'){r.draftHead=src;r.stage='floor';}
 else if(r.stage==='floor'){if(!validHeightPoints(r.draftHead,src)){status('Floor must be below the crown');return;}r.head=r.draftHead;r.floor=src;r.draftHead=null;r.stage=null;
  // Landmark observations stay in original image coordinates; recalibration
  // changes their display positions, so reset the preview camera only.
  Object.assign(r,{dx:0,dy:0,zoom:1,angle:0,camera:defaultCamera(),viewport:defaultViewport(),fitScale:false,fitResult:null,previousCamera:null,previousPose:null,dragMode:false,drag:null});status('Reference calibrated');}
 else if(r.stage.startsWith('contour:')){const c=parseContourStage(r.stage);if(c&&r.contours.length<48)r.contours.push({...c,point:src});r.stage=null;status('Contour recorded');}
 else if(r.stage.startsWith('scene:')){const key=r.stage.slice(6);r.sceneMarks[key]=src;const n=sceneKeys.indexOf(key);r.stage=n>=0&&n%2===0?'scene:'+sceneKeys[n+1]:null;r.fitResult=null;status('Scene point recorded');}
 else if(verticalReference(r.key)&&r.topWristStep&&['l-wrist','r-wrist'].includes(r.stage)){
  if(!guard(r,'camera')||!guard(r,'photo'))return;
  const key=r.stage;r.marks[key]=src;r.fitResult=null;
  if(key==='l-wrist'){r.stage='r-wrist';status('Tap the character’s right wrist');}
  else{r.stage=null;r.topWristStep=false;fitTopReference(r);}
 }
 else{r.marks[r.stage]=src;r.stage=null;r.fitResult=null;status('Landmark recorded');}
 if(expanded&&!r.stage&&!(tab==='camera'&&cameraMode==='landmarks'))setDockOpen(true);updateView(r);renderPanel();queue();
}
function fitTopReference(r){
 if(!guard(r,'camera')||!r.marks['l-wrist']||!r.marks['r-wrist'])return;
 try{
  const t=transform(r),points=referencePoints(r),keys=['l-wrist','r-wrist'];
  const next=fitOverheadWrists(keys.map(k=>points[k]),keys.map(k=>toCanvas(r.marks[k],t)),cameraFrame(),r.key);
  saveJointUndo(r);r.camera=next;r.fitResult=null;r.meshCacheKey=null;status(titles[r.key]+' camera aligned to both wrists · pose and shape unchanged');
 }catch(e){status('Vertical view alignment failed: '+e.message);}
}
function updateView(r){
 updateNavigation(r);updateFineControls(r);
 r.info.textContent=!r.img?'No photo':r.stage==='head'?'Tap crown':r.stage==='floor'?'Tap floor':r.stage?'Tap '+markLabel(r.stage):r.fitResult?.poseFit?'Pose fitted · '+r.fitResult.rms.toFixed(1)+' px':r.fitResult?'Landmark fitted':r.dragMode?'Drag teal rings · background pans':r.floor?'Height calibrated':'Photo loaded';
 if(r.dragBtn){r.dragBtn.hidden=!r.img;r.dragBtn.disabled=!r.img||!loaded||!poseRig||locked(r,'pose');r.dragBtn.classList.toggle('selected',r.dragMode);r.dragBtn.setAttribute('aria-pressed',String(r.dragMode));r.undoBtn.hidden=!r.dragMode;r.undoBtn.disabled=!r.previousCamera||(locked(r,'camera')&&locked(r,'pose'));}
 if(r.importBtn)r.importBtn.disabled=!replaceAllowed(r);r.cal.disabled=!r.img||locked(r,'photo')||locked(r,'camera');r.cal.textContent=verticalReference(r.key)?'Align wrists':r.floor?'Recalibrate':'Height calibration';updateExpanded();
 $('calibration-summary').textContent=Object.values(refs).filter(x=>x.img).length+' of 6 reference views loaded';
}
function makeViews(){
 for(const r of Object.values(refs)){const card=make('article','view'),head=make('div','view-head'),title=make('strong','',titles[r.key]),importBtn=make('button','','Load photo'),input=make('input');input.type='file';input.accept='image/*';input.hidden=true;importBtn.setAttribute('aria-label','Load '+titles[r.key]+' photo');importBtn.onclick=()=>input.click();input.onchange=()=>{const f=input.files[0];input.value='';loadPhoto(r,f);};const actions=make('div','view-actions'),dragBtn=make('button','manual-shortcut','Drag mesh'),undoBtn=make('button','manual-shortcut','Undo');dragBtn.disabled=true;dragBtn.hidden=true;dragBtn.setAttribute('aria-pressed','false');dragBtn.onclick=()=>setDragMode(r,!r.dragMode);undoBtn.hidden=true;undoBtn.onclick=()=>undoReference(r);const fineBtn=make('button','','Fine edit');fineBtn.hidden=true;fineBtn.onclick=()=>setFineMode(!fineMode);actions.append(fineBtn,dragBtn,undoBtn,importBtn,input);head.append(title,actions);
 const wrap=make('div','view-canvas-wrap'),cv=make('canvas');cv.width=W;cv.height=H;cv.setAttribute('aria-label',titles[r.key]+' reference and mesh canvas');wrap.append(cv);
 const foot=make('div','view-foot'),info=make('span','','No photo'),cal=make('button','manual-shortcut','Calibrate');cal.disabled=true;cal.onclick=()=>startCal(r);foot.append(info,cal);
 const nav=make('div','view-zoom'),out=make('button','','−'),value=make('span','','100%'),plus=make('button','','+'),fit=make('button','','Fit');
 out.setAttribute('aria-label','Zoom out '+titles[r.key]);plus.setAttribute('aria-label','Zoom in '+titles[r.key]);fit.setAttribute('aria-label','Fit '+titles[r.key]+' preview');
 out.onclick=()=>{setActive(r.key);changeViewport(r,zoomViewport(r.viewport,1/1.3));};plus.onclick=()=>{setActive(r.key);changeViewport(r,zoomViewport(r.viewport,1.3));};fit.onclick=()=>{setActive(r.key);changeViewport(r,defaultViewport());};const expandBtn=make('button','expand-button','Expand');expandBtn.setAttribute('aria-label','Toggle expanded preview');expandBtn.setAttribute('aria-expanded','false');expandBtn.onclick=()=>toggleExpanded(r);nav.append(out,value,plus,fit,expandBtn);
 const fineBar=make('div','fine-toolbar');fineBar.hidden=true;
 const part=make('select');part.setAttribute('aria-label','Geometry editing mode');part.add(new Option('Local brush','brush'));part.add(new Option('Smooth corrections','smooth'));for(const [key,spec] of Object.entries(partTypes))part.add(new Option('Move '+spec.label.toLowerCase(),key));part.onchange=()=>changeFinePart(part.value);
 const blend=make('select');blend.setAttribute('aria-label','Joint transition softness');for(const [label,n] of [['Firm blend',.65],['Smooth blend',1],['Soft blend',1.6],['Wide blend',2.2]])blend.add(new Option(label,String(n)));blend.value='1';blend.hidden=true;blend.onchange=()=>{fineBlend=Number(blend.value);partCache=null;for(const v of Object.values(refs))updateFineControls(v);queue(false,false);};
 const fineRadius=make('select');fineRadius.setAttribute('aria-label','Brush radius');for(const n of [.5,1,2,3,5,8,12])fineRadius.add(new Option(n+' cm radius',String(n/10)));fineRadius.onchange=()=>{globalFineRadius(Number(fineRadius.value));};
 const fineSym=button(fineBar,'Mirror on',()=>{fineMirror=!fineMirror;for(const v of Object.values(refs))updateFineControls(v);queue(false,false);});
 fineBar.prepend(part,fineRadius,blend);
 const fineNudges=[['←',-1,0],['→',1,0],['↑',0,-1],['↓',0,1]].map(([label,x,y])=>{const b=button(fineBar,label,()=>fineNudge(r,x,y));b.setAttribute('aria-label','Move 1 mm '+(x<0?'left':x>0?'right':y<0?'up':'down'));return b;});
 const smoothFine=button(fineBar,'Smooth selected',smoothFineSelection);smoothFine.hidden=true;const focus=button(fineBar,'Focus point',()=>fineFocus(r));const fineUndo=button(fineBar,'Undo',()=>fineUndoRedo(true)),fineRedo=button(fineBar,'Redo',()=>fineUndoRedo(false));
 card.append(head,wrap,nav,fineBar,foot);$('views').append(card);Object.assign(r,{card,cv,info,cal,zoomValue:value,zoomIn:plus,zoomOut:out,expandBtn,dragBtn,undoBtn,importBtn,fineBtn,fineBar,finePart:part,fineBlend:blend,fineRadius,fineSym,fineNudges,smoothFine,fineFocus:focus,fineUndo,fineRedo});installNavigation(r);updateNavigation(r);}
 setActive('front');if(matchMedia('(max-width:600px) and (orientation:portrait)').matches)setLayout('front');
}
function calcBounds(measure=true){
 const v=human.mesh.geometry.vertices;
 let minY=Infinity,maxY=-Infinity,minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
 for(const i of body){const p=v[i];minY=Math.min(minY,p.y);maxY=Math.max(maxY,p.y);minX=Math.min(minX,p.x);maxX=Math.max(maxX,p.x);minZ=Math.min(minZ,p.z);maxZ=Math.max(maxZ,p.z);}
 bounds={minY,maxY,minX,maxX,minZ,maxZ};
 // Initial render builds the engine buffer geometry before the morph library arrives.
 if(!measure)return;
 measurements=measureMesh(v,body,human.mesh.geometry);
 profile=estimateProfile(human.factors,measurements,human.modifiers);
 clothing=estimateClothing(measurements,profile.age,human.factors.getGender());
 $('mesh-height').textContent=metric(measurements.height)+' / '+imperial(measurements.height);
 const delta=measurements.height-targetHeight;$('height-delta').textContent=(delta>=0?'+':'')+delta.toFixed(1)+' cm vs reference';
 updateMeasurementLabels();
}

// Keep all readouts based on the same unposed mesh, tape paths and profile
// estimator as Character Studio, regardless of preview camera or pose.
function updateMeasurementLabels(){
 for(const e of document.querySelectorAll('[data-measure]')){
  const n=measurements[e.dataset.measure];
  e.textContent=e.dataset.units==='decimal-in'?imperial(n):metric(n);
 }
 const femaleAdult=human?.factors?.getGender()<.5&&human.factors.getAgeYears()>=18;
 const bra=femaleAdult?estimateBraSize(measurements['bust-circ'],measurements['underbust-circ']):null;
 for(const e of document.querySelectorAll('[data-bra-size]')){e.textContent=bra||'—';e.closest('.ref-bra').hidden=!femaleAdult;}
 for(const e of document.querySelectorAll('[data-bra-sisters]')){const sizes=sisterSizes(bra,4).filter(size=>parseInt(size,10)>=28);e.textContent=sizes.length?'Nominal sister sizes: '+sizes.join(' · '):'No nearby sister size in chart';}
 for(const e of document.querySelectorAll('[data-profile]'))e.textContent=profileDisplay(e.dataset.profile,profile,e.dataset.alt==='true');
 for(const notice of document.querySelectorAll('[data-profile-note]'))notice.textContent=profileNote(profile);
 updateClothingReadouts(clothing,profile);
}
function measurementTable(parent,label,rows){
 parent.append(make('h3','ref-measure-heading',label));
 const list=make('div','ref-measure-list');
 for(const [key,name] of rows){
  const row=make('div','ref-measure-row'),cm=make('strong','ref-measure-cm'),inch=make('span','ref-measure-in');
  cm.dataset.measure=key;inch.dataset.measure=key;inch.dataset.units='decimal-in';
  row.append(make('span','ref-measure-name',name),cm,inch);list.append(row);
 }
 parent.append(list);
}
function renderMeasurementSheet(parent){
 const section=make('section','ref-measure-sheet');
 section.append(make('p','note','Live neutral-body measurements, identical to Character Studio. Camera orientation and skeletal posing do not change these dimensions.'));
 renderClothingReadout(section,make,'ref-measure-heading','note');
 measurementTable(section,'Stature',[['height','Height']]);
 for(const [label,rows] of measureGroups)measurementTable(section,label,rows);
 const bra=make('div','ref-bra card'),braValue=make('strong','');braValue.dataset.braSize='true';
 const braRow=make('div','row');braRow.append(make('span','','Est. bra size (US)'),braValue);const sisters=make('p','note');sisters.dataset.braSisters='true';bra.append(braRow,sisters,make('p','note','Direct-underbust US estimate; sister sizes have similar nominal cup volume, not equivalent band fit.'));section.append(bra);
 section.append(make('h3','ref-measure-heading','Projected character profile'));
 const grid=make('div','metric-grid ref-profile-grid');
 for(const [key,label] of [['age','Age'],['weight','Est. weight'],['bodyFat','Est. body fat']]){
  const cell=make('div','metric'),value=make('strong');value.dataset.profile=key;
  cell.append(make('span','',label),value);
  if(key==='weight'){const pounds=make('small');pounds.dataset.profile=key;pounds.dataset.alt='true';cell.append(pounds);}
  grid.append(cell);
 }
 const note=make('p','note');note.dataset.profileNote='true';section.append(grid,note);parent.append(section);
 updateMeasurementLabels();
}
function renderMeasurements(panel){
 panel.append(make('h2','','Live body measurements'));renderMeasurementSheet(panel);
}

function cameraFrame(){
 const ppm=pixelsPerDM(targetHeight);
 return {ppm,cx:W/2,cy:FLOOR-(bounds.maxY-bounds.minY)*ppm/2,midY:(bounds.minY+bounds.maxY)/2};
}
function landmarkPoint(id){
 const vertices=human.mesh.geometry.vertices,mid=cameraFrame().midY;
 if(id==='crown'){
  let sx=0,sz=0,n=0;for(const i of body){const v=vertices[i];if(v.y>=bounds.maxY-.015){sx+=v.x;sz+=v.z;n++;}}
  return [sx/Math.max(1,n),bounds.maxY-mid,sz/Math.max(1,n)];
 }
 if(typeof id==='number'){const v=vertices[id];return [v.x,v.y-mid,v.z];}
 const ids=Array.isArray(id)?id:human.metadata.joint_pos_idxs[id];if(!ids?.length)return null;
 const p=ids.reduce((a,i)=>{const v=vertices[i];return [a[0]+v.x,a[1]+v.y,a[2]+v.z];},[0,0,0]).map(x=>x/ids.length);
 p[1]-=mid;return p;
}
function rebuildPoseRig(){
 const landmarks=Object.fromEntries(marks.map(([key,label,id,bone])=>[key,{point:landmarkPoint(id),bone:bone||(typeof id==='string'&&id!=='crown'?id.replace('____head',''):'head'),vertices:bone?(Array.isArray(id)?id:typeof id==='number'?[id]:null):null}]));
 // Derive heel and forefoot anchors from low body vertices in each foot.
 const v=human.mesh.geometry.vertices,mid=cameraFrame().midY;
 for(const side of ['l','r']){
  const ankle=landmarks[side+'-ankle']?.point,other=landmarks[(side==='l'?'r':'l')+'-ankle']?.point;if(!ankle||!other)continue;
  let ids=body.filter(i=>v[i].y<=bounds.minY+.32&&Math.abs(v[i].x-ankle[0])<Math.abs(v[i].x-other[0]));
  if(ids.length<8)continue;
  ids.sort((a,b)=>v[a].z-v[b].z);
  const n=Math.max(3,Math.floor(ids.length*.18));
  for(const [part,group] of [['heel',ids.slice(0,n)],['toe',ids.slice(-n)]]){
   const point=group.reduce((a,i)=>{const p=v[i];return [a[0]+p.x,a[1]+p.y-mid,a[2]+p.z];},[0,0,0]).map(x=>x/group.length);
   landmarks[side+'-'+part]={point,bone:'foot.'+side.toUpperCase(),vertices:group};
  }
 }
 poseRig=createPoseRig(human.mesh,cameraFrame().midY,landmarks,body);contourLibrary=null;contourRigs.clear();for(const r of Object.values(refs))r.depthSession=null;
}
let contourLibrary=null;const contourRigs=new Map();
function contourRig(r){
 const keys=[...new Set(r.contours.map(c=>c.region))].sort(),cacheKey=keys.join(',');
 if(contourRigs.has(cacheKey))return contourRigs.get(cacheKey);
 if(!contourLibrary)contourLibrary=regionVertices(human.mesh,body,cameraFrame().midY,poseRig.points);
 const groups={},samples={},v=human.mesh.geometry.vertices,mid=cameraFrame().midY;
 for(const region of keys){groups[region]=(contourLibrary[region]||[]).map(i=>{const key='surface-'+i,p=v[i];samples[key]={point:[p.x,p.y-mid,p.z],bone:'head',vertices:[i]};return key;});}
 const rig=createPoseRig(human.mesh,mid,samples,body);Object.assign(rig.points,poseRig.points);
 const result={rig,groups};if(contourRigs.size>=6)contourRigs.clear();contourRigs.set(cacheKey,result);return result;
}
function contourObservations(r){const t=transform(r);return r.contours.map(c=>({...c,photo:toCanvas(c.point,t)}));}
function contourRows(r){
 if(!r.img||!poseRig||!r.contours.length)return [];
 const {rig,groups}=contourRig(r);return contourMatches(posedPoints(rig,r.pose,r.placement,neutralFloor()),groups,contourObservations(r),r.key,r.camera,cameraFrame());
}
function fitReferenceContours(r,mode){
 if(!guard(r,mode))return;
 try{flush();const {rig,groups}=contourRig(r),out=refineContours(rig,groups,contourObservations(r),cameraPairs(r),r.key,cameraFrame(),r.camera,r.pose,{...groundOptions(r),evidence:evidenceFor(r),fitPose:mode==='pose',fitCamera:mode==='camera',fitScale:r.fitScale});
 saveJointUndo(r);if(mode==='pose')r.pose=out.pose;else r.camera=out.camera;
 status('Contour error '+out.before.toFixed(1)+' → '+(out.after??out.before).toFixed(1)+' px · '+mode+' refinement');updateView(r);renderPanel();queue();
 }catch(e){status(e.message);console.error(e);}
}
function contourSummary(panel,r){
 if(!r.img)return;const row=make('div','row');const note=make('span','note');note.id='contour-summary';row.append(note);button(row,'Contour tools',()=>setCameraMode('contours'));panel.append(row);updateContourReadout();
}
function updateContourReadout(){
 const r=refs[active],el=$('contour-summary');if(!el||!loaded||!poseRig)return;
 const rows=contourRows(r),rms=contourRms(rows);el.textContent=rows.length+' contours'+(rms===null?'':' · '+rms.toFixed(1)+' px weighted error');
 for(const [i,m] of rows.entries()){const e=$('contour-error-'+i);if(e)e.textContent=!m.weight?'Ignored':Number.isFinite(m.error)?m.error.toFixed(1)+' px':'Not visible';}
}
function renderContours(panel,r){
 if(!r.img){panel.append(make('p','note','Load a reference photo first.'));return;}
 const card=make('div','card workflow-card');card.append(make('strong','','Mark visible outlines'),make('p','note','Pick the anatomical region, then the edge as seen on the screen. Use clear skin or fitted clothing; skip hidden edges.'));
 const selection=r.contourSelection||(r.contourSelection={region:'waist',edge:'left',quality:'clear'});
 for(const [key,label,options] of [['region','Body region',regions],['edge','Screen edge',edges],['quality','Confidence',Object.fromEntries(Object.entries(confidence).map(([k,v])=>[k,v[0]]))]]){
  const l=make('label','',label),select=make('select');select.setAttribute('aria-label',label);for(const [k,v] of Object.entries(options))select.add(new Option(v,k));select.value=selection[key];select.onchange=()=>selection[key]=select.value;l.append(select);card.append(l);
 }
 const mark=button(card,'Mark edge on photo',()=>{r.stage='contour:'+selection.region+':'+selection.edge+':'+selection.quality;r.showContours=true;setLayout(r.key);updateView(r);renderPanel();collapseForMark();queue();},'primary');mark.disabled=r.contours.length>=48;
 if(r.stage?.startsWith('contour:'))button(card,'Cancel marking',()=>{r.stage=null;updateView(r);renderPanel();queue();});
 panel.append(card);const summary=make('p','note');summary.id='contour-summary';panel.append(summary);
 check(panel,'Show contour markers and mismatch lines',r.showContours,v=>{r.showContours=v;queue();});
 const actions=make('div','workflow-actions'),enough=r.contours.filter(c=>confidence[c.quality][1]>0).length>=2;
 const pose=button(actions,'Refine pose · camera fixed',()=>fitReferenceContours(r,'pose'),'primary');pose.disabled=!enough||locked(r,'pose');
 const cam=button(actions,'Refine camera · pose fixed',()=>fitReferenceContours(r,'camera'));cam.disabled=!enough||locked(r,'camera');
 button(actions,'Undo last fit',()=>undoReference(r)).disabled=!r.previousCamera||(locked(r,'camera')&&locked(r,'pose'));
 button(actions,'Adjust shape →',()=>setTab('fit'));panel.append(actions,make('p','note','Refinement uses regional mesh envelopes, not exact silhouettes. Existing landmarks and planted feet also constrain the fit. Shape and whole-character position are unchanged.'));
 if(r.contours.length){const list=workflowGroup(panel,'Marked edges · edit confidence / remove');list.open=true;
 for(const [i,c] of r.contours.entries()){const row=make('div','contour-row'),label=make('span','',regions[c.region]+' · '+edges[c.edge]),error=make('strong');error.id='contour-error-'+i;const select=make('select');select.setAttribute('aria-label','Confidence for '+label.textContent);for(const [k,v] of Object.entries(confidence))select.add(new Option(v[0],k));select.value=c.quality;select.onchange=()=>{c.quality=select.value;renderPanel();queue();};row.append(label,error,select);button(row,'Remove',()=>{r.contours.splice(i,1);renderPanel();queue();});list.append(row);}
 button(list,'Clear all contours',()=>{if(confirm('Remove all contour marks in this view?')){r.contours=[];r.stage=null;renderPanel();queue();}});}
 updateContourReadout();
}
function referencePoints(r){return poseRig?posedPoints(poseRig,r.pose,r.placement,neutralFloor()):placePoints(Object.fromEntries(marks.map(([key,label,id])=>[key,landmarkPoint(id)])),r.placement,neutralFloor());}
function neutralFloor(){return bounds.minY-cameraFrame().midY;}
function groundOptions(r){return {ground:r.ground||defaultGround(),neutralFloor:neutralFloor(),placement:r.placement,symmetry:r.poseSymmetry,anatomical:r.anatomical};}
function evidenceFor(r){if(!r.img)return null;const t=transform(r),e=sceneEvidence(Object.fromEntries(Object.entries(r.sceneMarks||{}).map(([k,p])=>[k,toCanvas(p,t)])));return e.ground||e.vertical.length?e:null;}
function groundStatus(r){const points=referencePoints(r),g=contactState(points,r.ground,neutralFloor()),support=supportEstimate(points,r.ground);return g.keys.length?'Contact mismatch: '+(g.max*10).toFixed(1)+' cm (maximum)'+(support?' · static balance estimate: '+(support.outside?(support.offset*10).toFixed(1)+' cm outside support':'within support'):''):r.ground?.left||r.ground?.right?'Sole anchors unavailable for the selected foot.':'No planted feet selected.';}
function refitGround(r,inInspector=false){
 if(!poseRig||!guard(r,'pose'))return;try{
  if(inInspector)rememberInspector(r);else saveJointUndo(r);
  const ref=r.img&&(!inInspector||$('inspect-lock').checked)?{which:r.key,camera:r.camera,frame:cameraFrame(),keys:Object.keys(r.marks)}:null;
  const out=fitGroundPose(poseRig,r.pose,r.ground,neutralFloor(),ref,r.placement,{symmetry:r.poseSymmetry,anatomical:r.anatomical});r.pose=out.pose;r.fitResult=null;
  if(inInspector){setInspectorNote(groundStatus(r));updateInspectorControls();}else{status(groundStatus(r));renderPanel();}queue();
 }catch(e){if(inInspector)setInspectorNote(e.message);else status(e.message);}
}
function groundGrid(ctx,r,which,state,frame,viewport){
 if(!r.ground?.show||!poseRig)return;
 const pts=referencePoints(r),g=contactState(pts,r.ground,neutralFloor()),y=g.y;
 const project=p=>viewportPoint(projectPoint(p,which,state,frame),viewport);
 ctx.save();ctx.strokeStyle='#82cdbb75';ctx.lineWidth=1;const extent=7,step=1;
 function line(a,b){const p=project(a),q=project(b);if(!Number.isFinite(p.x+p.y+q.x+q.y))return;ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.stroke();}
 for(let i=-extent;i<=extent;i+=step){line([i,y,-extent],[i,y,extent]);line([-extent,y,i],[extent,y,i]);}
 ctx.strokeStyle='#f0be72';ctx.setLineDash([3,3]);for(const k of g.keys){const p=pts[k];line(p,[p[0],y,p[2]]);const q=project([p[0],y,p[2]]);ctx.beginPath();ctx.arc(q.x,q.y,4,0,Math.PI*2);ctx.stroke();}ctx.restore();
}
function cameraPairs(r){
 if(!r.img||!bounds)return [];
 const t=transform(r),points=[],posed=referencePoints(r);
 if(r.includeCrown&&!profileHeightOnly(r)&&r.head&&!r.marks.crown)points.push({key:'crown',point:posed.crown,photo:toCanvas(r.head,t),weight:.6});
 for(const [key,label,id] of marks){if(r.marks[key]){const point=posed[key];if(point)points.push({key,point,photo:toCanvas(r.marks[key],t),weight:isDraggable(key)?1:.55});}}
 return points;
}
function fitReferenceCamera(r){
 if(!guard(r,'camera'))return;
 try{flush();const pairs=cameraPairs(r),frame=cameraFrame(),evidence=evidenceFor(r);const result=fitCamera(pairs,r.key,frame,r.camera,r.fitScale,{sceneCost:state=>sceneCost(evidence,r.key,state,frame)});
 r.previousCamera={...r.camera};r.previousPose=r.pose.slice();r.camera=result.state;r.fitResult=result;status('Camera fitted');updateView(r);renderPanel();queue();
 }catch(e){status(e.message);}
}
function fitReferencePose(r,lockCamera=false){
 if(!guard(r,'pose'))return;lockCamera=lockCamera||locked(r,'camera');
 try{
  flush();if(!poseRig)throw Error('Skeleton is not ready');
  const result=fitCameraAndPose(poseRig,cameraPairs(r),r.key,cameraFrame(),r.camera,r.pose,r.fitScale,{...groundOptions(r),evidence:evidenceFor(r),lockCamera});
  r.previousCamera={...r.camera};r.previousPose=r.pose.slice();r.pose=result.pose;r.camera=result.state;r.fitResult=result;
  status(result.noImprovement?'No better pose found':(lockCamera?'Pose fitted · camera unchanged':'Camera and pose fitted')+(r.ground.left||r.ground.right?' · '+groundStatus(r):''));updateView(r);renderPanel();queue();
 }catch(e){status(e.message);console.error(e);}
}
function meshRender(which,ppm=pixelsPerDM(targetHeight),floor=FLOOR,state=null,viewport=null,pose=[],placement=null){
 const {minY,maxY,minZ,maxZ}=bounds,bottom=minY+human.position.y;
 const cx=human.position.x,cy=bottom+(floor-H/2)/ppm,cz=human.position.z;
 camera.left=-W/(2*ppm);camera.right=W/(2*ppm);camera.top=H/(2*ppm);camera.bottom=-H/(2*ppm);camera.updateProjectionMatrix();
 let renderCamera=camera;
 const dir=cameraViews[which];
 if(state){
  const frame=cameraFrame(),b=basis(which,state),v=viewport||defaultViewport(),s=frame.ppm*state.zoom*v.zoom,center=viewportPoint({x:frame.cx+state.dx,y:frame.cy+state.dy},v),px=center.x,py=center.y;
  camera.left=-px/s;camera.right=(W-px)/s;camera.top=py/s;camera.bottom=(py-H)/s;camera.updateProjectionMatrix();
  const pivot=new THREE.Vector3(cx,frame.midY+human.position.y,cz);
  if(state.projection==='perspective'){
   const d=perspectiveDistance(state),f=s*d,near=.1,far=300;
   renderCamera=perspectiveCamera;
   renderCamera.projectionMatrix.set(2*f/W,0,(W-2*px)/W,0,0,2*f/H,(2*py-H)/H,0,0,0,-(far+near)/(far-near),-2*far*near/(far-near),0,0,-1,0);
   renderCamera.up.set(...b.up);const aim=pivot.clone();if(state.physical){aim.addScaledVector(new THREE.Vector3(...b.right),-(state.shiftX||0));aim.addScaledVector(new THREE.Vector3(...b.up),-(state.shiftY||0));}
   renderCamera.position.copy(aim).addScaledVector(new THREE.Vector3(...b.direction),d);renderCamera.lookAt(aim);
  }else{camera.up.set(...b.up);camera.position.copy(pivot).addScaledVector(new THREE.Vector3(...b.direction),70);camera.lookAt(pivot);}
 }else if(which==='top'||which==='bottom'){
  const mid=(minY+maxY)/2+human.position.y,z=(minZ+maxZ)/2+cz;
  camera.up.set(0,0,which==='top'?-1:1);camera.position.set(cx,mid+dir[1]*70,z);camera.lookAt(new THREE.Vector3(cx,mid,z));
 }else{
  camera.up.set(0,1,0);camera.position.set(cx+dir[0]*70,cy,cz+dir[2]*70);camera.lookAt(new THREE.Vector3(cx,cy,cz));
 }
 // Every draw restores the neutral rig, so independent photo poses cannot
 // leak into another preview, shape rebake, measurements or exports.
 const originalPosition=human.position.clone(),originalRotation=human.quaternion.clone();
 try{
  if(placement){const t=objectPlacement(placement,neutralFloor(),cameraFrame().midY,originalPosition);human.position.copy(t.position);human.quaternion.copy(t.q);}
  applyPose(poseRig,pose);renderer.render(scene,renderCamera);human.onAfterRender();
 }finally{resetPose(poseRig);human.position.copy(originalPosition);human.quaternion.copy(originalRotation);human.updateMatrixWorld(true);}
 return renderer.domElement;
}
function meshImage(r){
 const key=JSON.stringify([meshRevision,targetHeight,r.camera,r.viewport,r.pose,r.placement]);
 if(r.meshCacheKey===key&&r.meshCache)return r.meshCache;
 if(contextLost)return r.meshCache||null;
 if(!r.meshCache){r.meshCache=make('canvas');r.meshCache.width=W;r.meshCache.height=H;}
 const ctx=r.meshCache.getContext('2d');const rendered=meshRender(r.key,pixelsPerDM(targetHeight),FLOOR,r.camera,r.viewport,r.pose,r.placement);ctx.clearRect(0,0,W,H);ctx.drawImage(rendered,0,0);r.meshCacheKey=key;return r.meshCache;
}
function drawRef(r){
 const ctx=r.cv.getContext('2d');ctx.fillStyle='#202630';ctx.fillRect(0,0,W,H);
 const isCal=!!r.stage&&['head','floor'].includes(r.stage),showPhoto=r.img&&(display!=='model'||isCal||r.stage);
 if(showPhoto){const t=transform(r),v=r.viewport,c=viewportPoint(t,v);ctx.save();ctx.translate(c.x,c.y);ctx.rotate(t.angle);ctx.scale(t.s*t.sign*v.zoom,t.s*v.zoom);ctx.drawImage(r.img,-t.anchorX,-t.anchorY);ctx.restore();}
 if(loaded&&bounds&&!isCal&&(display!=='photo'||!r.img)){
  const alpha=r.img&&display==='overlay'?Number($('opacity').value)/100:1;ctx.globalAlpha=alpha;const rendered=meshImage(r);if(rendered)ctx.drawImage(rendered,0,0);ctx.globalAlpha=1;
 }
 if(loaded&&bounds&&!isCal&&tab==='placement'&&r.key===active&&display!=='photo'&&!verticalReference(r.key))groundGrid(ctx,r,r.key,r.camera,cameraFrame(),r.viewport);
 const navPoint=p=>viewportPoint(p,r.viewport);
 const screenScale=Math.max(.01,Math.min(r.cv.clientWidth/W,r.cv.clientHeight/H)),diameter=r.key===active?markerDiameter:Math.min(14,markerDiameter);
 const photoMark=(p,label)=>markPoint(ctx,navPoint(p),label,'#e2b976',screenScale,diameter);
 const meshMark=(p,label,selected=false)=>markPoint(ctx,navPoint(p),label,selected?'#c4f8e9':'#80d0bf',screenScale,selected?diameter:r.dragMode?Math.min(24,diameter):Math.min(18,diameter*.6));
 if($('guides').checked&&!isCal){if(!verticalReference(r.key)&&(!r.img||r.floor)){guide(ctx,navPoint({x:0,y:HEAD}).y,'Crown target');guide(ctx,navPoint({x:0,y:FLOOR}).y,'Floor');}const center=navPoint({x:W/2,y:0}).x;ctx.strokeStyle='#80a69d55';ctx.beginPath();ctx.moveTo(center,0);ctx.lineTo(center,H);ctx.stroke();}
 if(showPhoto){const t=transform(r);if(r.draftHead)photoMark(toCanvas(r.draftHead,t),'Crown');else if(r.head&&!r.marks.crown&&!profileHeightOnly(r))photoMark(toCanvas(r.head,t),'Crown');if(r.floor&&!profileHeightOnly(r))photoMark(toCanvas(r.floor,t),'Floor');for(const [k,p] of Object.entries(r.marks))photoMark(toCanvas(p,t),tab==='camera'&&r.key===active?markLabel(k):'');}
 if(loaded&&bounds&&!isCal&&r.key===active&&(tab==='camera'||tab==='placement'||tab==='pose'||r.dragMode)&&r.showMarkers&&(display!=='photo'||r.stage)){
  const frame=cameraFrame(),pairs=cameraPairs(r),seen=new Set();
  for(const p of residuals(pairs,r.key,r.camera,frame)){
   if(!visiblePoint(p.point,r.key,r.camera))continue;seen.add(p.key);const a=navPoint(p.photo),b=navPoint(p.projected);if(showPhoto){ctx.strokeStyle='#9be1c999';ctx.setLineDash([3,3]);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();ctx.setLineDash([]);}
   meshMark(p.projected,r.drag?.key===p.key?markLabel(p.key):'',p.key===r.stage||r.drag?.key===p.key);
  }
  const posed=referencePoints(r);for(const [k,label,id] of marks){if(seen.has(k)||(!isDraggable(k)&&r.stage!==k))continue;const v=posed[k];if(v&&visiblePoint(v,r.key,r.camera))meshMark(projectPoint(v,r.key,r.camera,frame),r.stage===k||r.drag?.key===k||r.jointKey===k?label:'',r.stage===k||r.drag?.key===k||r.jointKey===k);}
 }
 if(showPhoto&&r.sceneMarks&&r.key===active&&(tab==='camera'||r.stage?.startsWith('scene:'))){const t=transform(r);ctx.save();ctx.strokeStyle='#b8b6ff';ctx.lineWidth=2;for(let i=0;i<sceneKeys.length;i+=2){const a=r.sceneMarks[sceneKeys[i]],b=r.sceneMarks[sceneKeys[i+1]];if(a&&b){const x=navPoint(toCanvas(a,t)),y=navPoint(toCanvas(b,t));ctx.beginPath();ctx.moveTo(x.x,x.y);ctx.lineTo(y.x,y.y);ctx.stroke();}for(const k of sceneKeys.slice(i,i+2))if(r.sceneMarks[k])markPoint(ctx,navPoint(toCanvas(r.sceneMarks[k],t)),sceneLabel(k),'#b8b6ff',screenScale,15);}ctx.restore();}
 if(r.img&&r.showContours&&!isCal&&r.contours.length&&(tab==='camera'||tab==='pose'||tab==='fit'||tab==='placement')){
  ctx.save();for(const m of contourRows(r)){const a=navPoint(m.photo),color=m.weight===0?'#89949c':'#ffc581';ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=1.5/screenScale;
   if(showPhoto){const d=4/screenScale;ctx.strokeRect(a.x-d,a.y-d,2*d,2*d);}
   if(m.q&&m.weight&&display!=='photo'){const b=navPoint(m.q);ctx.beginPath();ctx.arc(b.x,b.y,3/screenScale,0,Math.PI*2);ctx.fill();if(showPhoto){ctx.setLineDash([4/screenScale,3/screenScale]);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();ctx.setLineDash([]);}}
  }ctx.restore();
 }
 drawFineSelection(r,ctx,screenScale);
 if(r.drag?.moved)markPoint(ctx,navPoint(r.drag.target),'','#ffffff',screenScale,12);
 if(r.stage){ctx.fillStyle='#111a22df';ctx.fillRect(7,7,W-14,30);ctxText(ctx,r.stage==='head'?'Tap the top of the head':r.stage==='floor'?'Tap the ground under the feet':r.stage.startsWith('contour:')?'Tap '+markLabel(r.stage):'Tap the '+markLabel(r.stage)+' landmark',15,27,'#f4e1ba');}

}
function rawMeshHeight(){let lo=Infinity,hi=-Infinity;for(const i of body){const y=human.mesh.geometry.vertices[i].y;lo=Math.min(lo,y);hi=Math.max(hi,y);}return (hi-lo)*10;}
function bakeShape(){human.targets.lastBake=0;human.onBeforeRender();}
function enforceScaleLock(){
 if(!sharedLocks.scale||!Number.isFinite(lockedHeight))return;
 const m=human.modifiers.children['macrodetails-height/Height'];if(!m)return;
 const result=solveHeightLock({target:lockedHeight,min:m.min,max:m.max,value:m.getValue(),height:rawMeshHeight(),apply:v=>{m.setValue(v);bakeShape();return rawMeshHeight();}});
 if(!result.ok&&lastScaleShape){applyCharacter(lastScaleShape,false);bakeShape();status('Shape change exceeds locked height range · unlock Scale to continue');}
 else if(result.ok)lastScaleShape=characterData();
}
function flush(){
 if(!loaded&&!human?.targets?.targetData)return;
 if(dirtyMesh){meshRevision++;bakeShape();enforceScaleLock();dirtyMesh=false;calcBounds();rebuildPoseRig();syncControls();for(const r of Object.values(refs))r.fitResult=null;}
 if(contextLost)return;
 applyInspectorDrag();
 for(const r of Object.values(refs))if(!r.card.hidden){applyMeshDrag(r);if(!expanded||focusMode!=='controls')drawRef(r);}
 if(recoveryJournalPending&&recoveryEnabled&&!restoring&&!busy)checkpointJournal();
 if((tab==='camera'||tab==='placement'||tab==='pose')&&performance.now()-lastResidual>180){lastResidual=performance.now();updateMarkDeltas();const g=$('reference-ground-status');if(g)g.textContent=groundStatus(refs[active]);}updateContourReadout();updateCloseCameraWarning();if(!$('pose-inspector').hidden)drawInspector();
}
function queue(mesh=false,save=true){
 dirtyMesh=dirtyMesh||mesh;if(save)scheduleRecovery();
 if(pending||document.hidden||contextLost)return;pending=true;
 const delay=Math.max(0,(dirtyMesh?100:33)-(performance.now()-lastFrame));
 setTimeout(()=>requestAnimationFrame(()=>{pending=false;if(document.hidden||contextLost)return;try{flush();lastFrame=performance.now();}catch(e){console.error(e);status('Preview error — work is retained');}}),delay);
}
function syncControls(){for(const {m,input,out} of controlCache){input.value=m.getValue();out.textContent=m.getValue().toFixed(2);}}
function labeledRange(parent,label,min,max,step,value,onChange,format=v=>Number(v).toFixed(2)){
 const row=make('div','slider'),top=make('label','',label),out=make('output','',format(value)),input=make('input');input.type='range';input.min=min;input.max=max;input.step=step;input.value=value;input.setAttribute('aria-label',label);top.append(out);row.append(top,input);parent.append(row);input.oninput=()=>{const n=Number(input.value);out.textContent=format(n);onChange(n);};return row;
}
function button(parent,label,fn,cls=''){const b=make('button',cls,label);b.onclick=fn;parent.append(b);return b;}
// Edit the active reference pose from an independent virtual camera.
// The inspector never replaces the source reference camera or photo coordinates.
let inspectorAxis='world';
let inspectorCamera=defaultCamera(),inspectorViewport=defaultViewport(),inspectorMode='joints',inspectorKey=null,inspectorDrag=null,inspectorHistory=[],inspectorBase=null,inspectorLockPoints=null,inspectorPrior=null,inspectorChanged=false;
const inspectorRef=()=>refs[inspectorKey||active];
function inspectorState(){const frame=cameraFrame();return inspectorCamera.photoFrame?{...inspectorCamera}:{...inspectorCamera,dy:H/2-frame.cy};}
function inspectScreenPoint(point){return viewportPoint(projectPoint(point,'front',inspectorState(),cameraFrame()),inspectorViewport);}
function inspectorLock(r,state,world=false){
 if(!r.img||!$('inspect-lock').checked)return null;
 const a=basis('front',state).direction,b=basis(r.key,r.camera).direction;
 // Opposite views also share a projection plane: don't fight the user's
 // pointer if looking nearly along the original line of sight.
 if(!world&&Math.abs(a.reduce((s,x,i)=>s+x*b[i],0))>.94)return null;
 const key=r.jointKey,side=key.slice(0,2);
 const limb=key.endsWith('-shoulder')||key.endsWith('-elbow')||key.endsWith('-wrist')?['shoulder','elbow','wrist']:key.endsWith('-hip')||key.endsWith('-knee')||(key.endsWith('-ankle')||key.endsWith('-toe')||key.endsWith('-heel'))?['hip','knee','ankle','heel','toe']:[];
 const keys=limb.length?limb.map(k=>side+k):['crown','nose'];
 // Include observed surface/joint landmarks too: only the affected bones
 // can influence these constraints, so unrelated points stay unchanged.
 return {which:r.key,camera:r.camera,frame:cameraFrame(),keys:[key,...keys,...(key.endsWith('-shoulder')||key.endsWith('-hip')||key==='crown'||key==='nose'?Object.keys(r.marks):[])],targetPoints:inspectorLockPoints};
}
function drawInspectorPhoto(r){
 const panel=$('inspect-photo-panel');panel.hidden=!r.img||!$('inspect-photo').checked;
 if(panel.hidden)return;
 const cv=$('inspect-photo-canvas'),ctx=cv.getContext('2d'),t=transform(r),v=r.viewport,c=viewportPoint(t,v);
 ctx.fillStyle='#202630';ctx.fillRect(0,0,W,H);ctx.save();ctx.translate(c.x,c.y);ctx.rotate(t.angle);ctx.scale(t.s*t.sign*v.zoom,t.s*v.zoom);ctx.drawImage(r.img,-t.anchorX,-t.anchorY);ctx.restore();
 const mesh=meshImage(r);if(mesh){ctx.globalAlpha=.55;ctx.drawImage(mesh,0,0);ctx.globalAlpha=1;}
 const pt=referencePoints(r)[r.jointKey];if(pt){const p=viewportPoint(projectPoint(pt,r.key,r.camera,cameraFrame()),r.viewport);markPoint(ctx,p,'','#80d0bf',1,25);}
}
function drawInspector(){
 if(!loaded||!poseRig||contextLost||!inspectorKey)return;
 const r=inspectorRef(),cv=$('inspect-canvas'),ctx=cv.getContext('2d'),frame=cameraFrame(),state=inspectorState();
 ctx.fillStyle='#202630';ctx.fillRect(0,0,W,H);
 ctx.drawImage(meshRender('front',frame.ppm,FLOOR,state,inspectorViewport,r.pose,r.placement),0,0);groundGrid(ctx,r,'front',state,frame,inspectorViewport);const gs=$('inspect-ground-status');if(gs)gs.textContent=groundStatus(r);
 if(inspectorMode==='joints'){
  const points=referencePoints(r),scale=Math.max(.01,Math.min(cv.clientWidth/W,cv.clientHeight/H)),selected=r.jointKey;
  // Draw a subtle skeletal guide between actual projected joint centers.
  ctx.save();ctx.strokeStyle='#80d0bf70';ctx.lineWidth=1.2/scale;
  for(const side of ['l','r'])for(const [a,b] of [['shoulder','elbow'],['elbow','wrist'],['hip','knee'],['knee','ankle']]){
   const p=inspectScreenPoint(points[side+'-'+a]),q=inspectScreenPoint(points[side+'-'+b]);ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.stroke();
  }ctx.restore();
  for(const [key,point] of Object.entries(points))if(point&&isDraggable(key)&&key!==selected)markPoint(ctx,inspectScreenPoint(point),'','#80d0bf',scale,24);
  if(points[selected])markPoint(ctx,inspectScreenPoint(points[selected]),markLabel(selected),'#f1cc89',scale,32);
  if(inspectorDrag?.moved)markPoint(ctx,viewportPoint(inspectorDrag.target,inspectorViewport),'','#fff',scale,12);
 }
 drawInspectorPhoto(r);
 $('inspect-undo').disabled=!inspectorHistory.length;
 $('inspect-reset').disabled=!inspectorChanged;
}
function updateInspectorControls(){
 const r=inspectorRef(),select=$('inspect-joint');select.value=r.jointKey||'';
 $('inspect-lock').disabled=!r.img;$('inspect-photo').disabled=!r.img;$('inspect-photo-angle').disabled=!r.img;
 renderInspectorPosition(r);renderInspectorAngles(r);const controls=$('inspect-pose-options');controls.replaceChildren();poseOptions(controls,r,true);
}
function renderInspectorPosition(r){
 const box=$('inspect-position');box.replaceChildren();
 const hint=$('inspect-position-hint');hint.hidden=!r.jointKey||locked(r,'pose');if(locked(r,'pose')){box.append(make('p','note','Pose locked. You can orbit, pan and zoom without editing the skeleton.'));return;}
 const key=r.jointKey;
 if(!key){box.append(make('p','note','Select a joint to move or rotate it.'));return;}
 const base=referencePoints(r)[key];if(!base)return;
 if(key.endsWith('-hip'))box.append(make('p','note','Hip position moves the skeletal pelvis and linked bones. Use Position for rigid whole-character movement; pelvis and spine angles change the pose.'));
 const reach=Math.max(100,Math.ceil(targetHeight/10)*10);
 const selector=make('select');selector.setAttribute('aria-label','Joint position coordinate system');
 for(const [value,label] of [['world','World axes · ground aligned'],['camera','Camera axes · current 3D view'],['local','Joint local axes']])selector.add(new Option(label,value));
 selector.value=inspectorAxis;selector.onchange=()=>{inspectorAxis=selector.value;renderInspectorPosition(r);};box.append(selector);
 const b=basis('front',inspectorState()),axes=inspectorAxis==='camera'?[b.right,b.up,b.direction]:inspectorAxis==='local'?landmarkAxes(poseRig,r.pose,key,r.placement):[[1,0,0],[0,1,0],[0,0,1]];
 const labels=inspectorAxis==='camera'?['X · screen right','Y · screen up','Z · toward camera']:inspectorAxis==='local'?['Local X','Local Y','Local Z']:['World X · left/right','World Y · vertical','World Z · front/back'];
 const rows=[],format=v=>(v>.05?'+':'')+(Math.abs(v)<.05?0:v).toFixed(1)+' cm';
 const sync=(position,active=-1)=>{
  rows.forEach((row,i)=>{const v=axes[i].reduce((sum,a,j)=>sum+a*(position[j]-base[j])*10,0),input=row.querySelector('input');row.querySelector('output').textContent=format(v);if(i!==active)input.value=Math.max(Number(input.min),Math.min(Number(input.max),v));});
 };
 for(const [i,label] of labels.entries()){
  let session=null,initial=null,origin=0;
  const row=labeledRange(box,label,-reach,reach,.5,0,v=>{
   if(!session){session=beginLandmarkPosition(poseRig,key,cameraFrame(),r.pose,{reference:inspectorLock(r,inspectorState(),true),...groundOptions(r)});if(!session)return;initial=referencePoints(r)[key];origin=axes[i].reduce((sum,a,j)=>sum+a*(initial[j]-base[j])*10,0);rememberInspector(r);}
   const target=initial.map((x,j)=>x+axes[i][j]*(v-origin)/10);
   const out=moveLandmarkPosition(session,target,r.pose);r.pose=out.pose;r.fitResult=null;
   sync(out.position,i);setInspectorNote(markLabel(key)+' · '+(out.distance*10).toFixed(1)+' cm from target'+(out.referenceError!=null?' · photo lock on':'')+(out.blocked?' · anatomical guard':out.nearLimit.length?' · movement limit reached':''));
   queue();
  },format);
  row.querySelector('input').onchange=()=>{session=null;sync(referencePoints(r)[key]);renderInspectorAngles(r);queue();};
  rows.push(row);
 }
}
function renderInspectorAngles(r){
 const box=$('inspect-angles');box.replaceChildren();
 if(!r.jointKey||locked(r,'pose'))return;
 const key=r.jointKey,side=key[0]==='l'?'L':'R';
 let names=key.endsWith('-shoulder')?['clavicle.'+side,'shoulder01.'+side,'upperarm01.'+side]:key.endsWith('-elbow')?['upperarm01.'+side,'lowerarm01.'+side]:key.endsWith('-wrist')?['lowerarm01.'+side,'lowerarm02.'+side,'wrist.'+side]:key.endsWith('-hip')?['root','spine04','spine02','upperleg01.'+side]:key.endsWith('-knee')?['upperleg01.'+side,'lowerleg01.'+side]:(key.endsWith('-ankle')||key.endsWith('-toe')||key.endsWith('-heel'))?['upperleg01.'+side,'lowerleg01.'+side,'lowerleg02.'+side,'foot.'+side]:['neck01','head'];
 for(const joint of poseRig.joints.filter(j=>names.includes(j.name))){
  for(const i of joint.params){const p=poseRig.params[i];if(p.kind==='translation')continue;let started=false;
   const row=labeledRange(box,joint.label+' · '+p.label,p.min,p.max,.5,r.pose[i]||0,v=>{if(!started){rememberInspector(r);started=true;}const limited=angleEdit(r,i,v);inspectorChanged=true;setInspectorNote(limited?'Anatomical or mirrored movement limit reached':'Rotation adjusted · photo camera unchanged');queue();},v=>v.toFixed(1)+'°');
   row.dataset.poseIndex=i;row.querySelector('input').onchange=()=>{started=false;renderInspectorPosition(r);renderInspectorAngles(r);queue();};
  }
 }
}
function setInspectorNote(text){$('inspect-note').textContent=text;}
function inspectorHelp(){setInspectorNote(inspectorMode==='joints'?'Drag a joint ring to pose · drag background to orbit · pinch to zoom / pan':inspectorMode==='orbit'?'Drag to orbit · pinch to zoom / pan':'Drag to pan · pinch to zoom');}
function rememberInspector(r){
 inspectorHistory.push(r.pose.slice());if(inspectorHistory.length>35)inspectorHistory.shift();
 saveJointUndo(r);inspectorChanged=true;
}
function selectInspectorJoint(key){const r=inspectorRef();r.jointKey=key;updateInspectorControls();queue(false,false);}
function hitInspector(p){
 const r=inspectorRef(),cv=$('inspect-canvas'),scale=Math.max(.01,Math.min(cv.clientWidth/W,cv.clientHeight/H)),points=referencePoints(r),limit=19/scale;
 let best=null,dist=limit;
 for(const [key,point] of Object.entries(points)){if(!point||!isDraggable(key)||!visiblePoint(point,r.key,r.camera))continue;const q=inspectScreenPoint(point);if(q.x<0||q.x>W||q.y<0||q.y>H)continue;const d=Math.hypot(p.x-q.x,p.y-q.y);if(d<dist){best=key;dist=d;}}
 if(r.jointKey&&points[r.jointKey]){const q=inspectScreenPoint(points[r.jointKey]);if(Math.hypot(p.x-q.x,p.y-q.y)<=limit&&Math.hypot(p.x-q.x,p.y-q.y)<=dist+6/scale)return r.jointKey;}
 return best;
}
function beginInspectorDrag(p,id){
 const r=inspectorRef();if(locked(r,'pose'))return false;const key=hitInspector(p);if(!key)return false;
 selectInspectorJoint(key);const state=inspectorState(),reference=inspectorLock(r,state);
 const session=beginLandmarkDrag(poseRig,key,'front',cameraFrame(),state,r.pose,[],{reference,...groundOptions(r)});if(!session)return false;
 const q=unviewportPoint(p,inspectorViewport);
 inspectorDrag={id,key,session,target:session.origin,offset:{x:session.origin.x-q.x,y:session.origin.y-q.y},pending:false,moved:false};
 return true;
}
function moveInspectorDrag(p){const d=inspectorDrag;if(!d)return;const q=unviewportPoint(p,inspectorViewport);d.target={x:q.x+d.offset.x,y:q.y+d.offset.y};d.pending=true;if(!d.moved){rememberInspector(inspectorRef());d.moved=true;}queue();}
function applyInspectorDrag(){
 const d=inspectorDrag;if(!d?.pending)return;d.pending=false;const r=inspectorRef();if(locked(r,'pose'))return;const out=dragLandmark(d.session,d.target,r.pose);r.pose=out.pose;r.fitResult=null;
 const drift=out.referenceError==null?($('inspect-lock').checked&&r.img?' · same projection, lock paused':''): ' · photo fit drift '+(out.referenceError*10/(r.camera.zoom*cameraFrame().ppm)).toFixed(1)+' cm';
 setInspectorNote(markLabel(d.key)+' · '+out.error.toFixed(1)+' px remaining'+drift+(out.blocked?' · anatomical guard':out.nearLimit.length?' · movement limit reached':''));
}
function finishInspectorDrag(){if(!inspectorDrag)return;applyInspectorDrag();const moved=inspectorDrag.moved;inspectorDrag=null;if(moved){updateInspectorControls();queue();}else queue(false,false);}
function undoInspector(){
 if(locked(inspectorRef(),'pose'))return;finishInspectorDrag();const r=inspectorRef(),pose=inspectorHistory.pop();if(!pose)return;r.pose=pose;r.fitResult=null;
 r.previousPose=inspectorHistory.length?inspectorHistory.at(-1).slice():inspectorPrior.pose;r.previousCamera=inspectorHistory.length?{...r.camera}:inspectorPrior.camera;
 inspectorChanged=inspectorHistory.length>0;updateInspectorControls();setInspectorNote('Pose edit undone');queue();
}
function resetInspector(){
 if(locked(inspectorRef(),'pose'))return;finishInspectorDrag();const r=inspectorRef();if(!inspectorChanged)return;
 r.pose=inspectorBase.slice();inspectorLockPoints=referencePoints(r);r.previousPose=inspectorPrior.pose;r.previousCamera=inspectorPrior.camera;r.fitResult=null;inspectorHistory=[];inspectorChanged=false;updateInspectorControls();setInspectorNote('Restored pose from when you opened the editor');queue();
}
function showInspector(){
 if(!loaded||!poseRig||busy)return;
 inspectorKey=active;const r=inspectorRef();inspectorBase=r.pose.slice();inspectorLockPoints=referencePoints(r);inspectorPrior={pose:r.previousPose?.slice()||null,camera:r.previousCamera?{...r.previousCamera}:null};inspectorHistory=[];inspectorChanged=false;inspectorDrag=null;
 inspectorCamera={...defaultCamera(),yaw:0,zoom:.9};inspectorViewport=defaultViewport();inspectorMode=locked(r,'pose')||tab==='placement'?'orbit':'joints';
 $('pose-inspector').hidden=false;$('inspect-title').textContent=(locked(r,'pose')?'Inspect locked ':'Edit ')+titles[r.key].toLowerCase()+' reference pose';$('inspect-lock').checked=false;$('inspect-photo').checked=!!r.img;$('inspect-detail').open=false;$('inspect-placement').open=false;renderPlacementControls($('inspect-placement-body'),r,true);$('inspect-measure').open=false;$('inspect-measure-body').replaceChildren();renderMeasurementSheet($('inspect-measure-body'));$('inspect-ground').open=false;renderGroundControls($('inspect-ground-body'),r,true);if(tab==='placement')$('inspect-placement').open=true;
 $('workspace').inert=true;document.querySelector('header').inert=true;document.querySelector('aside').inert=true;
 document.querySelectorAll('[data-inspect-mode]').forEach(b=>{b.disabled=locked(r,'pose')&&b.dataset.inspectMode==='joints';b.classList.toggle('selected',b.dataset.inspectMode===inspectorMode);b.setAttribute('aria-pressed',String(b.dataset.inspectMode===inspectorMode));});
 updateInspectorControls();inspectorHelp();drawInspector();
}
function closeInspector(){
 finishInspectorDrag();$('pose-inspector').hidden=true;$('workspace').inert=false;document.querySelector('header').inert=expanded;document.querySelector('aside').inert=false;
 const r=inspectorRef();if(inspectorChanged)status('3D pose adjusted · reference camera retained');updateView(r);renderPanel();inspectorKey=null;queue();
}
function installInspector(){
 const details=['inspect-detail','inspect-measure','inspect-ground','inspect-placement'].map($);
 for(const d of details)d.addEventListener('toggle',()=>{if(d.open)for(const other of details)if(other!==d)other.open=false;});
 const cv=$('inspect-canvas'),pointers=new Map();const midpoint=a=>({x:(a[0].x+a[1].x)/2,y:(a[0].y+a[1].y)/2}),distance=a=>Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);
 const orbit=(dx,dy)=>{inspectorCamera.yaw=(inspectorCamera.yaw+dx*.38+540)%360-180;inspectorCamera.pitch=Math.max(-85,Math.min(85,inspectorCamera.pitch+dy*.38));};
 cv.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&e.button!==0)return;e.preventDefault();const p=imagePoint(e,cv);if(pointers.size)finishInspectorDrag();pointers.set(e.pointerId,p);cv.setPointerCapture(e.pointerId);if(pointers.size===1&&inspectorMode==='joints')beginInspectorDrag(p,e.pointerId);});
 cv.addEventListener('pointermove',e=>{
  if(!pointers.has(e.pointerId))return;e.preventDefault();const old=pointers.get(e.pointerId),before=[...pointers.values()],p=imagePoint(e,cv);pointers.set(e.pointerId,p);const after=[...pointers.values()];
  if(after.length===2){finishInspectorDrag();inspectorViewport=zoomViewport(inspectorViewport,Math.max(1,distance(after))/Math.max(1,distance(before)),midpoint(before),midpoint(after));queue(false,false);return;}
  if(after.length!==1)return;
  if(inspectorDrag?.id===e.pointerId){if(Math.hypot(p.x-old.x,p.y-old.y)>.05)moveInspectorDrag(p);return;}
  if(inspectorMode==='pan')inspectorViewport=panViewport(inspectorViewport,p.x-old.x,p.y-old.y);else orbit(p.x-old.x,p.y-old.y);queue(false,false);
 });
 cv.addEventListener('pointerup',e=>{if(!pointers.has(e.pointerId))return;e.preventDefault();if(inspectorDrag?.id===e.pointerId){if(inspectorDrag.moved)moveInspectorDrag(imagePoint(e,cv));finishInspectorDrag();}pointers.delete(e.pointerId);if(!pointers.size&&inspectorAxis==='camera')renderInspectorPosition(inspectorRef());});
 for(const name of ['pointercancel','lostpointercapture'])cv.addEventListener(name,e=>{if(pointers.has(e.pointerId)){if(inspectorDrag?.id===e.pointerId)finishInspectorDrag();pointers.delete(e.pointerId);}});
 cv.addEventListener('wheel',e=>{e.preventDefault();inspectorViewport=zoomViewport(inspectorViewport,Math.exp(-e.deltaY*.002),imagePoint(e,cv));queue(false,false);},{passive:false});
 $('inspect-open').onclick=showInspector;$('inspect-close').onclick=closeInspector;
 $('inspect-plus').onclick=()=>{inspectorViewport=zoomViewport(inspectorViewport,1.25);queue(false,false);};$('inspect-minus').onclick=()=>{inspectorViewport=zoomViewport(inspectorViewport,.8);queue(false,false);};
 $('inspect-fit').onclick=()=>{inspectorViewport=defaultViewport();queue(false,false);};
 $('inspect-undo').onclick=undoInspector;$('inspect-reset').onclick=resetInspector;
 document.querySelectorAll('[data-inspect-angle]').forEach(b=>b.onclick=()=>{finishInspectorDrag();inspectorCamera={...defaultCamera(),yaw:Number(b.dataset.inspectAngle),zoom:.9};inspectorViewport=defaultViewport();if(inspectorAxis==='camera')renderInspectorPosition(inspectorRef());queue(false,false);});
 $('inspect-photo-angle').onclick=()=>{finishInspectorDrag();const r=inspectorRef();inspectorCamera={...r.camera,yaw:((baseYaw[r.key]+r.camera.yaw+540)%360)-180,pitch:(r.key==='top'?90:r.key==='bottom'?-90:0)+r.camera.pitch,photoFrame:true};inspectorViewport={...r.viewport};setInspectorNote('Matched reference camera · orbit to inspect freely');if(inspectorAxis==='camera')renderInspectorPosition(r);queue(false,false);};
 document.querySelectorAll('[data-inspect-mode]').forEach(b=>b.onclick=()=>{finishInspectorDrag();if(locked(inspectorRef(),'pose')&&b.dataset.inspectMode==='joints')return;inspectorMode=b.dataset.inspectMode;document.querySelectorAll('[data-inspect-mode]').forEach(x=>{x.classList.toggle('selected',x===b);x.setAttribute('aria-pressed',String(x===b));});inspectorHelp();queue(false,false);});
 const select=$('inspect-joint');for(const [key,label] of marks)if(isDraggable(key))select.add(new Option(label,key));select.onchange=()=>{selectInspectorJoint(select.value);if(select.value)$('inspect-detail').open=true;};
 $('inspect-lock').onchange=()=>{finishInspectorDrag();if($('inspect-lock').checked)inspectorLockPoints=referencePoints(inspectorRef());inspectorHelp();queue(false,false);};$('inspect-photo').onchange=()=>queue(false,false);
 $('inspect-photo-size').onclick=()=>{const small=$('inspect-photo-panel').classList.toggle('compact'),b=$('inspect-photo-size');b.textContent=small?'+':'−';b.setAttribute('aria-label',small?'Enlarge reference overlay':'Reduce reference overlay');b.title=b.getAttribute('aria-label');};
}
function angleEdit(r,i,v){
 const old=r.pose;r.pose=editPoseAngle(poseRig,old,i,v,{symmetry:r.poseSymmetry,anatomical:r.anatomical});r.fitResult=null;
 const limited=Math.abs((r.pose[i]||0)-v)>.26;
 for(const row of document.querySelectorAll('[data-pose-index]')){const j=Number(row.dataset.poseIndex),p=poseRig.params[j];if(!p)continue;const x=r.pose[j]||0;row.querySelector('input').value=x;row.querySelector('output').textContent=x.toFixed(1)+(p.kind==='translation'?' cm':'°');}
 if(limited)status('Anatomical or mirrored movement limit reached');return limited;
}
function poseOptions(parent,r,inInspector=false){
 const row=make('div','row pose-options');
 const add=(name,key)=>{const label=make('label',''),input=make('input');input.type='checkbox';input.checked=!!r[key];input.disabled=locked(r,'pose');label.append(input,document.createTextNode(' '+name));row.append(label);input.onchange=()=>{r[key]=input.checked;if(inInspector){finishInspectorDrag();updateInspectorControls();inspectorHelp();}else{renderPanel();renderArticulation();}queue();};};
 add('Mirror joints','poseSymmetry');add('Anatomical guard','anatomical');parent.append(row);
}
function copyPoseSide(r,side){
 if(locked(r,'pose')||!poseRig)return;saveJointUndo(r);const next=symmetricPose(poseRig,r.pose,side);r.pose=constrainPoseChange(poseRig,r.pose,next,r.anatomical);status(r.pose===next?'Copied '+(side==='L'?'left':'right')+' pose to opposite side':'Anatomical guard limited the mirrored pose');renderPanel();renderArticulation();queue();
}
function saveJointUndo(r){r.previousCamera={...r.camera};r.previousPose=r.pose.slice();r.fitResult=null;}
function renderArticulation(){
 const box=$('joint-options');if(!box)return;
 const r=refs[active];$('joint-controls').hidden=!poseRig||locked(r,'pose')||(tab!=='pose'&&!r.dragMode);
 if(!poseRig)return;
 box.replaceChildren();if(locked(r,'pose')){box.append(make('p','note','Pose locked. Unlock Pose to move joints.'));return;}
 const select=make('select');select.setAttribute('aria-label','Joint to adjust');select.add(new Option('Choose a joint…',''));
 for(const [k,label] of marks)if(isDraggable(k))select.add(new Option(label,k));
 select.value=r.jointKey||'';box.append(select);
 select.onchange=()=>{r.jointKey=select.value;r.depthSession=null;renderArticulation();queue();};
 poseOptions(box,r);
 if(!r.jointKey)return;
 const session=()=>beginLandmarkDrag(poseRig,r.jointKey,r.key,cameraFrame(),r.camera,r.pose,cameraPairs(r).map(x=>x.key),groundOptions(r));
 let start=null;
 const reach=Math.max(100,Math.ceil(targetHeight/10)*10);
 const depth=labeledRange(box,'Depth · away / toward camera',-reach,reach,.5,0,v=>{
  if(!start){start=session();if(!start)return;saveJointUndo(r);}
  const out=dragLandmark(start,start.origin,r.pose,start.depth+v/10);
  r.pose=out.pose;r.fitResult=null;depth.querySelector('output').textContent=((out.depth-start.depth)*10).toFixed(1)+' cm';queue();
 },v=>v.toFixed(1)+' cm');
 depth.querySelector('input').onchange=()=>{updateView(r);status('Joint depth adjusted');renderArticulation();if(tab==='camera'||tab==='pose')renderPanel();queue();};
 const twist=twistParameter(poseRig,r.jointKey);
 if(twist>=0){
  const p=poseRig.params[twist];let started=false;
  const row=labeledRange(box,p.joint.startsWith('lowerarm')?'Forearm twist':'Axial rotation',p.min,p.max,.5,r.pose[twist]||0,v=>{if(!started){saveJointUndo(r);started=true;}angleEdit(r,twist,v);start=null;queue();},v=>v.toFixed(1)+'°');
  row.dataset.poseIndex=twist;row.querySelector('input').onchange=()=>{updateView(r);status('Rotation adjusted');renderArticulation();if(tab==='camera'||tab==='pose')renderPanel();queue();};
 }
}
function viewSelect(parent){const row=make('div','row');for(const [key,label] of Object.entries(titles))button(row,label,()=>layout==='all'?setActive(key):setLayout(key),active===key?'selected':'');parent.append(row);}
function renderScalePanel(panel){
 panel.append(make('h2','','Physical scale'),make('p','note','Enter a known or approximate standing height, match the mesh, then lock Scale. This applies to all reference views. Camera zoom and preview zoom do not change physical height.'));
 button(panel,'Continue to camera →',()=>setCameraMode('setup'),'primary');
}
function renderCalibration(panel){
 panel.append(make('h2','','Reference alignment'),make('p','note','Full-body or cropped photos are both supported. Photos stay on this device. Full workspace saves include them; character exports do not.'));
 button(panel,'Import / export reference set',()=>setTab('export'));
 if(!expanded)viewSelect(panel);const r=refs[active];
 if(r.img){panel.append(make('p','note',titles[active]+': '+(r.name||'Reference photo')+' · '+Object.values(refs).filter(v=>v.img).length+' views loaded'));button(panel,'Apply T-pose to all loaded overlays',()=>applyReferencePresetAll('t-pose'));}
 if(!r.img){panel.append(make('p','note','Load a '+titles[active].toLowerCase()+' photo. Use any visible, identifiable part of the body.'));button(panel,'Load '+titles[active].toLowerCase()+' photo',()=>r.importBtn.click(),'primary');return;}
 if(verticalReference(r.key)){
  const topCard=make('div','card');topCard.append(make('strong','',r.key==='top'?'Overhead registration':'Underside registration'),make('p','note',(r.key==='top'?'True overhead camera: nose points toward the bottom of the photo.':'True underside camera: toes and nose point toward the top of the photo, palms and sole surfaces face the camera.')+' Height calibration does not apply. Mark each wrist to align rotation, scale and position without changing the character.'));
  button(topCard,r.topWristStep?'Restart wrist alignment':'Align by two wrists',()=>startCal(r),'primary').disabled=locked(r,'photo')||locked(r,'camera');
  if(r.topWristStep)button(topCard,'Cancel wrist alignment',()=>{cancelHeight(r);renderPanel();queue();});
  button(topCard,'Mark additional depth points',()=>setCameraMode('landmarks'));
  button(topCard,'Manual camera & framing',()=>setCameraMode('setup'));
  button(topCard,'Remove photo',()=>{if(confirm('Remove '+titles[r.key]+' reference?'))clearRef(r);}).disabled=!replaceAllowed(r);panel.append(topCard);
  if(!locked(r,'photo')){
   const registration=workflowGroup(panel,'Photo registration · offset, rotation & scale');
   for(const [key,label,min,max,step] of [['dx','Horizontal offset',-200,200,1],['dy','Vertical offset',-150,150,1],['zoom','Photo scale',.1,4,.01],['angle','Photo rotation',-180,180,1]])labeledRange(registration,label,min,max,step,r[key],v=>{r[key]=v;r.fitResult=null;queue();});
  }
  return;
 }
 const card=make('div','card');card.append(make('strong','',r.stage==='head'?'Tap the crown':r.stage==='floor'?'Tap the floor beneath the feet':r.floor?'Height calibrated':'Choose how to calibrate this photo'));
 card.append(make('p','note',r.floor?'Known-height calibration is available. You can still fit the camera from landmarks.':'No crown or floor required. Visible landmarks can estimate camera scale and orientation from the current mesh. Use full-height calibration only when both endpoints are visible.'));
 const actions=make('div','export-actions');
 if(expanded)button(actions,'Replace photo',()=>r.importBtn.click()).disabled=!replaceAllowed(r);
 button(actions,'Set up camera',()=>setCameraMode('setup'),'primary');
 button(actions,'Use visible landmarks',()=>useLandmarks(r));
 if(r.stage==='head'||r.stage==='floor')button(actions,'Cancel height calibration',()=>{cancelHeight(r);renderPanel();queue();});
 else button(actions,r.floor?'Recalibrate full height':'Calibrate full height',()=>startCal(r)).disabled=locked(r,'photo')||locked(r,'camera');
 if(r.floor)button(actions,'Remove height calibration',()=>{if(!replaceAllowed(r))return;r.head=null;r.floor=null;r.draftHead=null;r.stage=null;Object.assign(r,{dx:0,dy:0,zoom:1,angle:0,camera:defaultCamera(),viewport:defaultViewport(),fitScale:true,fitResult:null,previousCamera:null,placement:defaultPlacement(),previousPlacement:null,pose:[],previousPose:null,poseSymmetry:false,anatomical:true,dragMode:false,drag:null,jointKey:''});updateView(r);renderPanel();queue();}).disabled=!replaceAllowed(r);
 button(actions,'Remove photo',()=>{if(confirm('Remove this photo and its landmarks, camera and pose?'))clearRef(r);}).disabled=!replaceAllowed(r);card.append(actions);panel.append(card);
 if(locked(r,'photo')){panel.append(make('p','note','Photo registration locked. You can still mark landmarks and navigate the preview.'));return;}
 const registration=workflowGroup(panel,'Photo registration · offset, rotation & scale');if(expanded){registration.open=true;panel.insertBefore(registration,card);}
 labeledRange(registration,'Photo horizontal offset',-200,200,1,r.dx,v=>{r.dx=v;r.fitResult=null;queue();},v=>Math.round(v)+' px');
 labeledRange(registration,'Photo vertical offset',-150,150,1,r.dy,v=>{r.dy=v;r.fitResult=null;queue();},v=>Math.round(v)+' px');
 labeledRange(registration,'Photo rotation',-25,25,.1,r.angle,v=>{r.angle=v;r.fitResult=null;queue();},v=>v.toFixed(1)+'°');
 labeledRange(registration,'Photo registration scale',.75,1.25,.005,r.zoom,v=>{r.zoom=v;r.fitResult=null;queue();},v=>Math.round(v*100)+'%');
 const tools=make('div','row');button(tools,r.flip?'Unmirror photo':'Mirror photo',()=>{r.flip=!r.flip;r.fitResult=null;renderPanel();queue();});button(tools,'Reset alignment',()=>{Object.assign(r,{dx:0,dy:0,angle:0,zoom:1,flip:false,fitResult:null});renderPanel();queue();});registration.append(tools);
 
}
function check(parent,label,value,onChange){
 const lab=make('label','camera-check'),input=make('input');input.type='checkbox';input.checked=value;input.onchange=()=>onChange(input.checked);lab.append(input,document.createTextNode(label));parent.append(lab);
}
function renderGroundControls(box,r,inInspector=false){
 box.replaceChildren();if(locked(r,'pose')){box.append(make('p','note','Pose locked. Unlock Pose to change ground contacts.'));return;}r.ground=r.ground||defaultGround();
 const refresh=()=>{renderGroundControls(box,r,inInspector);queue();};
 check(box,'Left foot planted',r.ground.left,v=>{r.ground.left=v;refresh();});
 check(box,'Right foot planted',r.ground.right,v=>{r.ground.right=v;refresh();});
 check(box,'Auto floor height from planted feet',r.ground.auto,v=>{r.ground.auto=v;refresh();});
 if(!r.ground.auto)labeledRange(box,'Floor height relative to neutral soles',-60,100,.5,r.ground.offset,v=>{r.ground.offset=v;queue();},v=>v.toFixed(1)+' cm');
 check(box,'Show ground grid in 3D pose editor',r.ground.show,v=>{r.ground.show=v;queue();});
 const statusLine=make('p','note',groundStatus(r));if(inInspector)statusLine.id='inspect-ground-status';else statusLine.id='reference-ground-status';box.append(statusLine);
 const fit=button(box,'Refit planted feet',()=>refitGround(r,inInspector),'primary');fit.disabled=!r.ground.left&&!r.ground.right||!contactState(referencePoints(r),r.ground,neutralFloor()).keys.length;
 box.append(make('p','note','Contacts favor a level heel and forefoot. Auto floor height follows the feet; turn it off for a fixed plane. Refit after manual angles; the photo fit may change. Static balance is an approximate standing-pose warning, not a constraint on dynamic movement.'));
}
function photoCenteredCamera(r){
 const old=r.camera,frame=cameraFrame(),t=r.img?transform(r):null,center=t?toCanvas({x:r.img.width/2,y:r.img.height/2},t):{x:frame.cx,y:frame.cy};
 const dx=center.x-frame.cx,dy=center.y-frame.cy,s=frame.ppm*old.zoom;
 return {...old,projection:'perspective',physical:true,distance:perspectiveDistance(old),dx,dy,shiftX:Math.max(-30,Math.min(30,(old.shiftX||0)+(old.dx-dx)/s)),shiftY:Math.max(-30,Math.min(30,(old.shiftY||0)-(old.dy-dy)/s))};
}
// Separate framing, observations and articulation so each operation has a
// small, predictable panel. No pose or camera parameters are discarded.
let cameraMode='setup',lastLandmark={};
function setCameraMode(mode){
 cameraMode=mode;const r=refs[active];if(r.stage&&((mode==='setup'&&!r.stage.startsWith('scene:'))||(mode==='landmarks'&&(r.stage.startsWith('scene:')||r.stage.startsWith('contour:')))||(mode==='contours'&&!r.stage.startsWith('contour:')))){r.stage=null;updateView(r);}setTab('camera');updateExpanded();$('panel').scrollTop=0;document.querySelector('aside').scrollTop=0;
}
function workflowGroup(parent,title){
 const d=make('details','group');d.append(make('summary','',title));parent.append(d);return d;
}
function renderSceneEvidence(parent,r){
 const box=workflowGroup(parent,'Scene lines · optional camera calibration');
 box.append(make('p','note','Mark two parallel floor edges or vertical wall edges. Each line needs two taps. These constrain pitch and roll, not a unique focal length.'));
 if(!r.img)return;
 const grid=make('div','marks');
 for(const [key,label] of [['ground-a1','Floor line A'],['ground-b1','Floor line B'],['vertical-a1','Vertical line A'],['vertical-b1','Vertical line B']]){
  const end=key.slice(0,-1)+'2',has=r.sceneMarks?.[key]&&r.sceneMarks?.[end];button(grid,(has?'✓ ':'')+label,()=>{r.stage='scene:'+key;setLayout(r.key);updateView(r);renderPanel();collapseForMark();queue();},r.stage?.startsWith('scene:'+key.slice(0,-1))?'selected':'');
 }
 box.append(grid);const actions=make('div','workflow-actions');
 const fit=button(actions,'Estimate camera tilt from scene',()=>{if(!guard(r,'camera'))return;try{saveJointUndo(r);r.camera=fitSceneCamera(evidenceFor(r)||{},r.key,r.camera,cameraFrame());r.fitResult=null;status('Scene tilt estimated');renderPanel();queue();}catch(e){status(e.message);}},'primary');fit.disabled=locked(r,'camera')||!evidenceFor(r);
 button(actions,'Clear scene lines',()=>{r.sceneMarks={};if(r.stage?.startsWith('scene:'))r.stage=null;renderPanel();queue();});
 if(r.stage?.startsWith('scene:'))button(actions,'Cancel marking',()=>{r.stage=null;updateView(r);renderPanel();queue();});
 box.append(actions);
}
function updateCloseCameraWarning(){const el=$('camera-close-warning');if(!el||!poseRig)return;const r=refs[active],pts=referencePoints(r),count=Object.values(pts).filter(p=>!visiblePoint(p,r.key,r.camera)).length;el.textContent=count?'⚠ '+count+' body landmarks are at or behind the lens plane. Increase distance or change framing.':'';el.hidden=!count;}
function renderCameraSetup(panel,r){
 const mode=r.camera.projection==='perspective'?(r.camera.physical?'Photo-centered perspective':'Legacy perspective'):'Orthographic';
 const card=make('div','card workflow-card');card.append(make('strong','',mode));
 if(locked(r,'camera')){card.append(make('p','note','Camera locked · '+(r.camera.projection==='perspective'?perspectiveDistance(r.camera)/10+' m distance · ':'')+r.camera.pitch.toFixed(1)+(verticalReference(r.key)?'° off vertical':'° elevation')+' · '+Math.round(r.camera.zoom*100)+'% zoom'));button(card,'Mark landmarks →',()=>setCameraMode('landmarks'),'primary');panel.append(card);renderSceneEvidence(panel,r);return;}
 const row=make('div','row workflow-choice');
 button(row,'Photo perspective',()=>{if(r.camera.physical&&r.camera.projection==='perspective')return;saveJointUndo(r);r.camera=photoCenteredCamera(r);r.fitResult=null;renderPanel();queue();},r.camera.physical&&r.camera.projection==='perspective'?'selected':'primary');
 button(row,'Orthographic',()=>{if(r.camera.projection!=='perspective')return;saveJointUndo(r);r.camera={...r.camera,projection:'orthographic',physical:false,shiftX:0,shiftY:0};r.fitResult=null;renderPanel();queue();},r.camera.projection!=='perspective'?'selected':'');
 card.append(row,make('p','note','Use photo perspective for ordinary photographs. Establish camera elevation and roll from scene lines first when available. Camera yaw and character heading can be ambiguous in one photo; use one as a fixed baseline.'));panel.append(card);if(expanded)renderSceneEvidence(panel,r);
 const set=(key,value)=>{r.camera[key]=value;r.fitResult=null;queue();};
 if(r.camera.projection==='perspective'){
  const distanceRow=labeledRange(panel,'Distance (m)',cameraLimits.distance[0]/10,cameraLimits.distance[1]/10,.05,perspectiveDistance(r.camera)/10,v=>set('distance',v*10),v=>v.toFixed(2)+' m');
  const exact=make('input');exact.type='number';exact.min=cameraLimits.distance[0]/10;exact.max=cameraLimits.distance[1]/10;exact.step=.05;exact.value=perspectiveDistance(r.camera)/10;exact.setAttribute('aria-label','Exact camera distance in meters');exact.onchange=()=>{const v=Number(exact.value);if(!Number.isFinite(v)||!exact.value)return;set('distance',Math.max(cameraLimits.distance[0],Math.min(cameraLimits.distance[1],v*10)));renderPanel();};distanceRow.append(exact);distanceRow.querySelector('input[type=range]').addEventListener('input',e=>exact.value=e.target.value);
  const warning=make('p','note');warning.id='camera-close-warning';panel.append(warning);updateCloseCameraWarning();
  panel.append(make('p','note','Distance is measured to the character’s center, not the nearest skin. Below 0.8 m, especially with a tilted camera, parts of the body may cross the lens plane and disappear. Use zoom independently.'));
 }
 for(const [key,label] of [['pitch',verticalReference(r.key)?'Tilt · away from vertical':'Elevation · up/down'],['yaw','Camera orbit · turn'],['roll','Camera tilt']])labeledRange(panel,label,...cameraLimits[key],.1,r.camera[key],v=>set(key,v),v=>v.toFixed(1)+'°');
 labeledRange(panel,'Camera zoom',...cameraLimits.zoom,.005,r.camera.zoom,v=>set('zoom',v),v=>Math.round(v*100)+'%');
 if(r.camera.physical){
  for(const [key,label] of [['shiftX','Horizontal framing (cm)'],['shiftY','Vertical framing (cm)']])labeledRange(panel,label,-300,300,1,(r.camera[key]||0)*10,v=>set(key,v/10),v=>v.toFixed(0)+' cm');
 }else{
  labeledRange(panel,'Horizontal framing (px)',Math.min(-W*2,r.camera.dx),Math.max(W*2,r.camera.dx),.5,r.camera.dx,v=>set('dx',v),v=>Math.round(v)+' px');
  labeledRange(panel,'Vertical framing (px)',Math.min(-H*2,r.camera.dy),Math.max(H*2,r.camera.dy),.5,r.camera.dy,v=>set('dy',v),v=>Math.round(v)+' px');
 }
 const actions=make('div','workflow-actions');
 button(actions,'Mark landmarks →',()=>setCameraMode('landmarks'),'primary');panel.append(actions);
 if(!expanded)renderSceneEvidence(panel,r);
 const advanced=workflowGroup(panel,'Advanced camera settings');
 if(r.camera.physical){
  button(advanced,'Recenter lens on photo',()=>{saveJointUndo(r);r.camera=photoCenteredCamera(r);r.fitResult=null;renderPanel();queue();});
  labeledRange(advanced,'Lens center X (px)',Math.min(-W*2,r.camera.dx),Math.max(W*2,r.camera.dx),.5,r.camera.dx,v=>set('dx',v),v=>Math.round(v)+' px');
  labeledRange(advanced,'Lens center Y (px)',Math.min(-H*2,r.camera.dy),Math.max(H*2,r.camera.dy),.5,r.camera.dy,v=>set('dy',v),v=>Math.round(v)+' px');
 }
 check(advanced,'Allow camera zoom during automatic fit',r.fitScale,v=>{r.fitScale=v;r.fitResult=null;queue();});
 const reset=make('div','workflow-actions');button(reset,'Reset camera',()=>{saveJointUndo(r);r.camera=defaultCamera();r.fitResult=null;renderPanel();queue();});const undo=button(reset,'Undo last fit / drag',()=>undoReference(r));undo.disabled=!r.previousCamera;advanced.append(reset);
}
function renderLandmarks(panel,r){
 if(!r.img){panel.append(make('p','note','Load a reference photo first.'));return;}
 const card=make('div','card workflow-card');card.append(make('strong','','Mark visible landmarks'));
 const count=make('p','note');count.id='fit-count';card.append(count);
 const select=make('select');select.setAttribute('aria-label','Landmark to mark');select.add(new Option('Choose landmark…',''));
 // Group landmarks by body region rather than showing dozens of buttons.
 const groups=[['Head & neck',k=>/crown|nose|chin|ear|eye|neck|mouth/.test(k)],['Shoulders & arms',k=>/shoulder|elbow|wrist|palm|tip/.test(k)],['Torso & pelvis',k=>/hip|navel|crotch|nipple|chest|waist|sternum/.test(k)],['Legs & feet',k=>/knee|ankle|heel|toe/.test(k)],['Other landmarks',()=>true]];
 const added=new Set();for(const [label,matches] of groups){const options=document.createElement('optgroup');options.label=label;for(const [key,name] of marks)if(!added.has(key)&&matches(key)){options.append(new Option((r.marks[key]?'✓ ':'')+name,key));added.add(key);}if(options.children.length)select.append(options);}
 const choose=key=>{if(!key)return;lastLandmark[r.key]=key;r.stage=key;setLayout(r.key);updateView(r);renderPanel();collapseForMark();queue();};
 const selected=marks.some(([k])=>k===r.stage)?r.stage:lastLandmark[r.key]||'';select.value=selected;
 select.onchange=()=>choose(select.value);card.append(select);
 const marking=marks.some(([k])=>k===r.stage);
 const actions=make('div','workflow-actions');
 if(marking){card.append(make('p','note workflow-instruction','Tap '+markLabel(r.stage)+' on the photo.'));button(actions,'Cancel marking',()=>{r.stage=null;updateView(r);renderPanel();queue();});}
 else {const mark=button(actions,'Mark selected point',()=>choose(select.value));mark.disabled=!selected;}
 card.append(actions,make('p','note','Use the subject’s left/right. Mark at least four visible, well-spread points; skip obscured joints.'));panel.append(card);
 const fitActions=make('div','workflow-actions');const fit=button(fitActions,'Fit camera from landmarks',()=>fitReferenceCamera(r),'primary');fit.id='fit-camera';fit.disabled=locked(r,'camera')||cameraPairs(r).length<4;button(fitActions,'Continue to position →',()=>setTab('placement'));panel.append(fitActions);
 const results=workflowGroup(panel,'Landmark errors & remove points');const delta=make('div','camera-residual');delta.id='mark-deltas';results.append(delta);
 const advanced=workflowGroup(panel,'Landmark options');
 if(r.head&&!r.marks.crown&&!profileHeightOnly(r))check(advanced,'Use calibrated crown as a landmark',r.includeCrown,v=>{r.includeCrown=v;r.fitResult=null;renderPanel();queue();});
 if(!locked(r,'camera'))check(advanced,'Fit camera zoom during automatic fit',r.fitScale,v=>{r.fitScale=v;r.fitResult=null;queue();});
 check(advanced,'Show projected mesh landmarks',r.showMarkers,v=>{r.showMarkers=v;queue();});
 labeledRange(advanced,'Landmark ring diameter',18,48,2,markerDiameter,v=>{markerDiameter=v;queue();},v=>Math.round(v)+' px');
 button(advanced,'Clear all landmarks',()=>{if(!confirm('Clear all marked landmarks for this photo?'))return;r.marks={};r.stage=null;r.fitResult=null;delete lastLandmark[r.key];updateView(r);renderPanel();queue();});
 updateMarkDeltas();
}
function renderCamera(panel){
 const r=refs[active];panel.append(make('h2','','Camera · '+titles[active]));
 const modes=make('div','segmented workflow-switch contour-switch');
 button(modes,'Perspective & framing',()=>setCameraMode('setup'),cameraMode==='setup'?'selected':'');
 button(modes,'Mark landmarks',()=>setCameraMode('landmarks'),cameraMode==='landmarks'?'selected':'');button(modes,'Contours',()=>setCameraMode('contours'),cameraMode==='contours'?'selected':'');panel.append(modes);
 if(cameraMode==='setup')renderCameraSetup(panel,r);else if(cameraMode==='contours')renderContours(panel,r);else renderLandmarks(panel,r);
}
function renderPlacementControls(panel,r,inInspector=false){
 const refresh=()=>{if(inInspector){inspectorLockPoints=referencePoints(r);renderInspectorPosition(r);renderPlacementControls(panel,r,true);setInspectorNote('Character position adjusted · camera and pose unchanged');}else renderPanel();queue();};
 if(inInspector)panel.replaceChildren();
 panel.append(make('p','note','Use the pelvis or torso for initial heading. Feet, shoulders and head can face different directions in Pose. Position rotates around the neutral floor and moves the whole figure without changing camera or joint angles.'));
 if(locked(r,'placement')){panel.append(make('p','note','Position locked. Unlock Position in the main workspace to move the whole character.'));return;}
 const update=(key,v)=>{if(locked(r,'placement'))return;r.placement[key]=v;r.fitResult=null;r.depthSession=null;queue();};
 const range=(parent,key,label,step,unit)=>{let started=false;const row=labeledRange(parent,label,...placementLimits[key],step,r.placement[key],v=>{if(!started){r.previousPlacement={...r.placement};started=true;}update(key,v);},v=>v.toFixed(1)+unit);row.querySelector('input').onchange=()=>{started=false;refresh();};};
 for(const [key,label] of [['yaw','Heading · turn left/right'],['pitch','Whole-body forward/back tilt'],['roll','Whole-body side tilt']])range(panel,key,label,.5,'°');
 for(const [key,label] of [['x','World X · left/right'],['y','World Y · up/down'],['z','World Z · forward/back']])range(panel,key,label,.5,' cm');
 const actions=make('div','workflow-actions');
 button(actions,'Reset position',()=>{if(locked(r,'placement'))return;r.previousPlacement={...r.placement};r.placement=defaultPlacement();r.fitResult=null;refresh();});
 const undo=button(actions,'Undo position change',()=>{if(locked(r,'placement')||!r.previousPlacement)return;const old=r.placement;r.placement=r.previousPlacement;r.previousPlacement=old;r.fitResult=null;refresh();});undo.disabled=!r.previousPlacement;
 panel.append(actions);
}
function renderPlacementPanel(panel){
 const r=refs[active];panel.append(make('h2','','Character position · '+titles[active]));
 renderPlacementControls(panel,r);
 const actions=make('div','workflow-actions');button(actions,'Inspect in 3D',showInspector);button(actions,'Continue to pose →',()=>setTab('pose'),'primary');panel.append(actions);
 const delta=make('div','camera-residual');delta.id='mark-deltas';const details=workflowGroup(panel,'Landmark fit errors');details.append(delta);updateMarkDeltas();
}
function renderPosePanel(panel){
 const r=refs[active];panel.append(make('h2','','Pose · '+titles[active]));contourSummary(panel,r);
 const actions=make('div','workflow-actions');
 const edit=button(actions,locked(r,'pose')?'Inspect locked pose in 3D':'Edit pose in 3D',showInspector,'primary');edit.disabled=!poseRig;
 if(locked(r,'pose')){actions.append(make('p','note','Pose locked. Camera, whole-character position and shape remain independently adjustable.'));panel.append(actions);button(panel,'View body measurements',()=>setTab('measure'));return;}
 if(r.img){
  const fit=button(actions,'Fit pose only · keep camera fixed',()=>fitReferencePose(r,true));fit.id='fit-pose';fit.disabled=!poseRig||cameraPairs(r).length<4;
  const both=button(actions,'Fit camera & pose together',()=>fitReferencePose(r));both.id='fit-both';both.disabled=fit.disabled||locked(r,'camera');
  if(cameraPairs(r).length<4)actions.append(make('p','note','Automatic pose fitting needs four marked landmarks.'));button(actions,r.dragMode?'Stop dragging mesh':'Drag joints over photo',()=>setDragMode(r,!r.dragMode),r.dragMode?'selected':'');
 }
 button(actions,'Relaxed standing pose',()=>{if(locked(r,'pose')||!poseRig)return;saveJointUndo(r);r.pose=relaxedStandingPose(poseRig);r.fitResult=null;status('Relaxed standing pose · camera and shape unchanged');renderPanel();queue();}).disabled=!poseRig;
 button(actions,'Apply T-pose to all loaded overlays',()=>applyReferencePresetAll('t-pose')).disabled=!poseRig||!Object.values(refs).some(v=>v.img);
 panel.append(actions);poseOptions(panel,r);
 const copy=make('div','workflow-actions');button(copy,'Copy left → right',()=>copyPoseSide(r,'L'));button(copy,'Copy right → left',()=>copyPoseSide(r,'R'));panel.append(copy);
 panel.append(make('p','note','Mirror joints links changes on both sides without erasing existing asymmetry. Copy a side to make angles symmetrical. The anatomical guard discourages extreme combined rotations and deep forearm / torso and leg intersections; turn it off only if it obstructs a deliberate pose.'));
 const delta=make('div','camera-residual');delta.id='mark-deltas';const results=workflowGroup(panel,'Landmark fit errors');results.append(delta);const count=make('span','sr-only');count.id='fit-count';panel.append(count);
 const ground=workflowGroup(panel,'Ground plane & planted feet');const groundBody=make('div');renderGroundControls(groundBody,r);ground.append(groundBody);
 const all=workflowGroup(panel,'Advanced · all joint angles');
 if(poseRig)for(const joint of poseRig.joints){const detail=workflowGroup(all,joint.label);for(const i of joint.params){const p=poseRig.params[i];let started=false;const row=labeledRange(detail,p.label,p.min,p.max,.5,r.pose[i]||0,v=>{if(!started){saveJointUndo(r);started=true;}angleEdit(r,i,v);queue();},v=>v.toFixed(1)+(p.kind==='translation'?' cm':'°'));row.dataset.poseIndex=i;row.querySelector('input').onchange=()=>{started=false;queue();};}}
 const tools=make('div','workflow-actions');button(tools,'Reset pose',()=>{saveJointUndo(r);r.pose=[];r.fitResult=null;updateView(r);renderPanel();queue();});const undo=button(tools,'Undo last fit / drag',()=>undoReference(r));undo.disabled=!r.previousCamera;all.append(tools);
 button(panel,'View body measurements',()=>setTab('measure'));updateMarkDeltas();
}
function updateMarkDeltas(){
 const box=$('mark-deltas');if(!box||!loaded||!bounds)return;
 const r=refs[active],pairs=cameraPairs(r),frame=cameraFrame();box.replaceChildren();if($('fit-count'))$('fit-count').textContent=pairs.length+' landmarks used'+(pairs.length?' · '+rmsError(pairs,r.key,r.camera,frame).toFixed(1)+' px fit error':'');if($('fit-camera'))$('fit-camera').disabled=pairs.length<4||locked(r,'camera');for(const id of ['fit-pose','fit-both'])if($(id))$(id).disabled=!poseRig||pairs.length<4||locked(r,'pose')||(id==='fit-both'&&locked(r,'camera'));
 if(!pairs.length){box.append(make('p','note','No landmarks recorded.'));return;}
 const rms=rmsError(pairs,r.key,r.camera,frame),cm=rms/(frame.ppm*r.camera.zoom)*10;
 box.append(make('strong','',(rms).toFixed(1)+' px RMS · ~'+cm.toFixed(1)+' cm projected mismatch'));
 if(r.fitResult){const result=r.fitResult;box.append(make('p','note','Before fit: '+result.before.toFixed(1)+' px. '+(result.ambiguous?'Several orientations fit similarly; camera angle is uncertain. ':'')+(result.nearLimit?'Fit reached an angle limit. ':'')+(result.noImprovement?'No better pose was found. ':result.poseFit?'Skeletal pose fitted; depth is estimated. ':'')+(result.scaleAtLimit?'Scale reached its fitting limit. ':'')+(rms>frame.ppm*.6?'Large residuals: check landmark placement and pose.':'Inspect the overlay before adjusting shape.')));}
 for(const p of residuals(pairs,r.key,r.camera,frame)){const row=make('div','residual-row');row.append(make('span','',p.key==='crown'?'Crown':markLabel(p.key)),make('span','',p.error.toFixed(1)+' px'));if(p.key!=='crown'||r.marks.crown){const del=button(row,'×',()=>{delete r.marks[p.key];r.fitResult=null;renderPanel();queue();});del.setAttribute('aria-label','Remove '+markLabel(p.key)+' landmark');}box.append(row);}
}
function modifierSlider(parent,{mod,label}){
 const m=human.modifiers.children[mod];if(!m)return;
 const row=make('div','slider'),top=make('label','',label),out=make('output','',m.getValue().toFixed(2)),reset=make('button','','Reset'),input=make('input');input.type='range';input.min=m.min;input.max=m.max;input.step=(m.max-m.min)/200;input.value=m.getValue();input.setAttribute('aria-label',label);row.dataset.mod=mod;top.append(out,reset);row.append(top,input);parent.append(row);controlCache.push({m,input,out});
 const protectedHeight=sharedLocks.scale&&mod==='macrodetails-height/Height';input.disabled=reset.disabled=protectedHeight||sharedLocks.shape||directFitActive();
 function apply(v,reset=false){if(sharedLocks.shape||protectedHeight||directFitActive())return;applySymmetricModifier(human.modifiers.children,pairs,mod,v,linked,reset);queue(true);}
 input.oninput=()=>{out.textContent=Number(input.value).toFixed(2);apply(Number(input.value));};reset.onclick=()=>{apply(m.defaultValue,true);};
}
// Geometry fit is a dry run until the user explicitly accepts the proposal.
let autoShapeProposal=null,autoShapeUndo=null,autoShapeReport='',directFitReport='',faceFitUndo=null,faceFitReport='';
let anatomyReport='',anatomyUndo=null,clothedFit=true;
const directFitActive=()=>!!human?.targets?.experimentalDirectFit;
function setDirectFit(fit){human.targets.experimentalDirectFit=normalizeDirectFit(fit);refreshFitMesh();}
function clearDirectFit(){if(busy||sharedLocks.shape)return;clearFineHistory();faceFitUndo=null;faceFitReport='';setDirectFit(null);directFitReport='Direct fit removed · original modifier shape restored.';dirtyMesh=true;flush();renderPanel();scheduleRecovery();status(directFitReport);}
function registerProfileCameras(entries,ctx){
 const estimate=sideRegistration(entries.filter(e=>['side','right'].includes(e.key)).map(e=>({...e,model:autoModelMask(refs[e.key],ctx,W,H),dx:refs[e.key].camera.dx,locked:locked(refs[e.key],'camera')})),W,H);
 const details=[];
 for(const [key,dx] of Object.entries(estimate.offsets)){const r=refs[key],delta=dx-(Number(r.camera.dx)||0);r.previousCamera={...r.camera};r.camera={...r.camera,dx};r.fitResult=null;r.meshCacheKey=null;details.push(titles[key]+' '+(delta>=0?'+':'')+delta.toFixed(1)+' px');}
 return estimate.reason+(Number.isFinite(estimate.disagreement)&&entries.filter(e=>['side','right'].includes(e.key)).length>1?' Profile origin difference '+(estimate.disagreement/pixelsPerDM(targetHeight)*10).toFixed(2)+' cm.':'')+(details.length?' '+details.join(' · ')+' · mesh geometry unchanged by registration.':'');
}
function levelReference(r){
 const side=r.key==='side'||r.key==='right';
 return r.img&&r.camera.projection!=='perspective'&&validHeightPoints(r.head,r.floor)&&Math.abs(r.camera.yaw||0)<2&&Math.abs(r.camera.pitch||0)<2&&Math.abs(r.camera.roll||0)<2&&Math.abs((r.camera.zoom||1)-1)<.04&&Math.abs(r.camera.dx||0)<(side?H*.15:12)&&Math.abs(r.camera.dy||0)<12&&Math.abs((r.zoom||1)-1)<.04&&Math.abs(r.angle||0)<2;
}
async function alignSideViews(){
 if(busy)return;flush();setBusy(true);status('Aligning profile camera origins…');await new Promise(r=>setTimeout(r,20));
 const c=make('canvas');c.width=W;c.height=H;
 try{const ctx=c.getContext('2d',{willReadFrequently:true}),entries=['side','right'].filter(k=>levelReference(refs[k])).map(key=>({key,photo:autoPhotoMask(refs[key],ctx,W,H,true)}));
  if(!entries.length)throw Error('Use a level, height-calibrated orthographic side view.');
  directFitReport=registerProfileCameras(entries,ctx);flush();status(directFitReport);
 }catch(e){directFitReport='Profile alignment: '+e.message;status(directFitReport);}
 finally{c.width=c.height=1;setBusy(false);scheduleRecovery();}
}
// Stage separate from broad fit: never clear existing direct deformation.
const anatomySignature=()=>JSON.stringify([fitShapeSignature(),human.targets.experimentalDirectFit||null]);
function anatomySnapshot(){return {fit:human.targets.experimentalDirectFit||null,views:Object.fromEntries(Object.values(refs).filter(r=>r.img).map(r=>[r.key,{camera:{...r.camera},pose:r.pose.slice(),rough:!!r.roughAnatomyRegistration}]))};}
function restoreAnatomy(snapshot){
 setDirectFit(snapshot.fit);
 for(const [key,v] of Object.entries(snapshot.views)){const r=refs[key];r.camera={...v.camera};r.pose=v.pose.slice();r.roughAnatomyRegistration=v.rough;r.fitResult=null;r.meshCacheKey=null;updateView(r);}
 dirtyMesh=true;flush();
}
function anatomyProject(v,pose){
 const r=refs[v.key],points=posedPoints(poseRig,pose,r.placement,neutralFloor()),frame=cameraFrame();
 return Object.fromEntries(Object.entries(points).filter(([,p])=>p).map(([key,p])=>[key,projectPoint(p,r.key,r.camera,frame)]));
}
const nominalAnatomy=r=>r.img&&r.camera.projection!=='perspective'&&Math.abs(r.camera.yaw||0)<3&&Math.abs(r.camera.pitch||0)<3&&Math.abs(r.camera.roll||0)<11;
function anatomyMarks(r){
 const points=fitPhotoMarks(r,W,H),profile=r.key==='side'||r.key==='right';
 return Object.entries(points).filter(([key])=>limbKey(key)&&(!profile||key.startsWith(r.key==='side'?'l-':'r-'))).map(([key,photo])=>({key,photo,weight:1,estimated:false}));
}
// Read unclipped reference silhouettes at working resolution, then map
// their span back into the shared canvas. This does not use mesh dimensions.
function photoArmFrame(r,ctx){
 if(!r.img||Math.abs(r.angle||0)>1||r.flip)return null;
 const scale=Math.min(W/r.img.width,H/r.img.height),x=(W-r.img.width*scale)/2,y=(H-r.img.height*scale)/2;
 ctx.clearRect(0,0,W,H);ctx.drawImage(r.img,x,y,r.img.width*scale,r.img.height*scale);
 const mask=foregroundMask(ctx.getImageData(0,0,W,H).data,W,H,{vertical:verticalReference(r.key)}),a=armFrame(mask,W,H);
 if(!a)return null;const t=transform(r),p=toCanvas({x:(a.x-x)/scale,y:(a.y-y)/scale},t);
 return {...p,span:a.span*t.s/scale};
}
async function registerVerticalViews(){
 if(busy)return;flush();const previous=anatomySnapshot(),c=make('canvas');c.width=W;c.height=H;
 setBusy(true);try{
  const ctx=c.getContext('2d',{willReadFrequently:true}),notes=[],frame=cameraFrame();
  const front=['front','back'].filter(k=>levelReference(refs[k])).map(k=>photoArmFrame(refs[k],ctx)).filter(Boolean);
  const span=front.length&&front.reduce((s,a)=>s+a.span,0)/front.length;
  for(const r of [refs.top,refs.bottom].filter(nominalAnatomy)){
   if(locked(r,'camera')){notes.push(titles[r.key]+': locked; unlock Camera in Advanced tools to re-register.');continue;}
   const marks=fitPhotoMarks(r,W,H),points=referencePoints(r);
   const pairs=Object.entries(marks).filter(([k])=>points[k]&&/wrist|heel|toe|nose/.test(k)).map(([key,photo])=>({key,photo,point:points[key]}));
   const exact=planarRegistration(pairs,frame,r.camera,(p,c)=>projectPoint(p,r.key,c,frame));
   if(exact){r.camera=exact.camera;r.roughAnatomyRegistration=false;notes.push(titles[r.key]+': landmark registration '+exact.rms.toFixed(1)+' px');}
   else{
    const a=photoArmFrame(r,ctx),lw=points['l-wrist'],rw=points['r-wrist'];
    if(!span||!a||!lw||!rw||front.some(f=>Math.abs(f.span-span)>span*.035)){notes.push(titles[r.key]+': no consistent uncropped arm span; mark wrists and nose/heel.');continue;}
    const zoom=a.span/span,cam={...r.camera,yaw:0,pitch:0,roll:0,zoom,dx:0,dy:0};
    if(zoom<.1||zoom>12){notes.push(titles[r.key]+': unsupported scale');continue;}
    const p=projectPoint(lw,r.key,cam,frame),q=projectPoint(rw,r.key,cam,frame);
    cam.dx=a.x-(p.x+q.x)/2;cam.dy=a.y-(p.y+q.y)/2;
    r.camera=cam;r.roughAnatomyRegistration=true;notes.push(titles[r.key]+': rough framing from calibrated arm span; depth origin estimated, verify with a third landmark.');
   }
   r.meshCacheKey=null;r.fitResult=null;updateView(r);
  }
  anatomyReport=notes.join(' · ')||'No vertical reference loaded.';dirtyMesh=true;flush();anatomyUndo={previous,signature:anatomySignature()};status(anatomyReport);
 }catch(e){restoreAnatomy(previous);anatomyReport=e.message;status(anatomyReport);}
 finally{c.width=c.height=1;setBusy(false);scheduleRecovery();renderPanel();}
}
async function runAnatomyFit(){
 if(busy||sharedLocks.shape||autoShapeProposal)return;
 flush();const previous=anatomySnapshot(),notes=[],views=[],frame=cameraFrame();
 setBusy(true);status('Checking calibration and shared limb evidence…');await new Promise(r=>setTimeout(r,30));
 const c=make('canvas');c.width=W;c.height=H;const ctx=c.getContext('2d',{willReadFrequently:true});
 try{
  const present=Object.values(refs).filter(nominalAnatomy);
  const anchor=present.find(r=>r.key==='front')||present.find(r=>r.key==='back');
  if(!anchor)throw Error('A level front or back T-pose reference is needed.');
  const pose0=zeroPose(poseRig).map((_,i)=>anchor.pose[i]||0);
  const samePose=(a,b)=>pose0.every((_,i)=>Math.abs((a[i]||0)-(b[i]||0))<.1);
  // Registration uses the same reference pose, not a separately fitted pose in each camera.
  for(const r of present.filter(r=>verticalReference(r.key)&&samePose(r.pose,pose0))){
   const marks=fitPhotoMarks(r,W,H),points=referencePoints(r);
   const pairs=Object.entries(marks).filter(([k])=>points[k]&&(/wrist|heel|toe|nose/.test(k))).map(([key,photo])=>({key,photo,point:points[key]}));
   if(locked(r,'camera')){notes.push(titles[r.key]+' camera locked (retained)');continue;}
   const fit=planarRegistration(pairs,frame,r.camera,(p,c)=>projectPoint(p,r.key,c,frame));
   if(fit){r.camera=fit.camera;r.roughAnatomyRegistration=false;r.meshCacheKey=null;notes.push(titles[r.key]+' registered · '+fit.rms.toFixed(1)+' px');}
   else notes.push(titles[r.key]+' registration unverified: mark both wrists and a visible nose, heel or forefoot.');
  }
  for(const r of present){
   if(!samePose(r.pose,pose0)){notes.push(titles[r.key]+' has a different pose; excluded (apply shared T-pose first)');continue;}
   const points=anatomyProject(r,pose0),manual=anatomyMarks(r);
   // Do not infer joints from the silhouette of a fore-shortened profile,
   // or from an unregistered vertical image.
   const vertical=verticalReference(r.key),registered=!vertical||locked(r,'camera')||r.roughAnatomyRegistration||notes.some(n=>n.startsWith(titles[r.key]+' registered'));
   if(!registered)continue;
   const photo=autoPhotoMask(r,ctx,W,H,true),model=photo&&autoModelMask(r,ctx,W,H);
   const auto=[...(['front','back','top','bottom'].includes(r.key)?armEvidence(photo,model,W,H,points):[]),...(!vertical?legEvidence(photo,model,W,H,points,r.key):[])];
   const observations=[...manual,...auto.filter(o=>!manual.some(m=>m.key===o.key))];
   if(observations.length)views.push({key:r.key,observations,rough:vertical&&r.roughAnatomyRegistration&&!locked(r,'camera')});
   else notes.push(titles[r.key]+' has no reliable limb evidence');
  }
  if(views.length<2)throw Error('Need usable limb evidence in at least two views; mark visible joints if the silhouette cannot be separated. '+notes.join(' · '));
  const projected=(v,pose)=>anatomyProject(v,pose);
  const poseBlocked=present.some(r=>locked(r,'pose')||!samePose(r.pose,pose0));
  let poseResult=null;
  if(!poseBlocked){
   status('Fitting one common arm, leg and foot pose…');await new Promise(r=>setTimeout(r,0));
   poseResult=fitSharedPose(pose0,poseRig.params,views,projected,{steps:[10,4,1.5],sweeps:2});
   if(poseResult.accepted){
    const safe=constrainPoseChange(poseRig,pose0,poseResult.pose,true);
    // Constraint helper returns the accepted pose; check actual result before committing.
    const candidate=Array.isArray(safe)?safe:safe?.pose;
    if(candidate&&candidate.length===pose0.length){
     const loss=p=>views.map(v=>{const pts=projected(v,p);return Math.sqrt(v.observations.reduce((sum,o)=>sum+(pts[o.key]?Math.hypot(o.yOnly?0:pts[o.key].x-o.photo.x,o.xOnly?0:pts[o.key].y-o.photo.y)**2:0),0)/v.observations.length);});
     const a=loss(pose0),b=loss(candidate);
     if(b.reduce((s,x)=>s+x,0)<a.reduce((s,x)=>s+x,0)*.95&&b.every((x,i)=>x<=a[i]+1.5)){
      for(const r of present){r.pose=candidate.slice();r.meshCacheKey=null;r.fitResult=null;}
      notes.push('Shared pose improved '+a.map((x,i)=>titles[views[i].key]+' '+x.toFixed(1)+' → '+b[i].toFixed(1)+' px').join(', '));
     }else notes.push('Pose correction withheld by anatomical or per-view validation.');
    }
   }else notes.push('No validated shared pose improvement.');
  }else notes.push('Pose locked or inconsistent; shared pose unchanged.');
  // Solve length/position residuals after pose. Move a complete descendant
  // chain in neutral space, blending the joint and preserving digits.
  const stages=[['shoulder','arm',null],['elbow','forearm','shoulder'],['wrist','hand','elbow'],['hip','leg',null],['knee','shin','hip'],['ankle','foot','knee']];
  const getErrors=()=>Object.fromEntries(views.map(v=>{const pts=fitScreenPoints(refs[v.key],W,H);return [v.key,Math.sqrt(v.observations.reduce((s,o)=>s+(pts[o.key]?Math.hypot(o.yOnly?0:pts[o.key].x-o.photo.x,o.xOnly?0:pts[o.key].y-o.photo.y)**2:0)*(o.weight||1),0)/v.observations.reduce((s,o)=>s+(o.weight||1),0))];}));
  let moved=0;
  status('Checking residual limb proportions and joint transitions…');await new Promise(r=>setTimeout(r,0));
  for(const [name,type,parent] of stages)for(const side of ['l','r']){
   const key=side+'-'+name,used=views.filter(v=>!v.rough&&v.observations.some(o=>o.key===key));
   const planes=new Set(used.map(v=>verticalReference(v.key)?'vertical':v.key==='front'||v.key==='back'?'frontal':'profile'));
   if(planes.size<2)continue;
   const observations=[];
   for(const v of used){
    const r=refs[v.key],o=v.observations.find(o=>o.key===key),p=fitScreenPoints(r,W,H)[key],b=basis(r.key,r.camera),scale=cameraFrame().ppm*r.camera.zoom;
    if(!p)continue;
    // Inverse the parent rotation so a rest-space translation follows the
    // limb's actual pose. Collect only sufficiently axis-aligned equations.
    const local=parent?landmarkAxes(poseRig,r.pose,side+'-'+parent,r.placement):[[1,0,0],[0,1,0],[0,0,1]];
    for(const [dir,d] of [...(o.yOnly?[]:[[b.right,(o.photo.x-p.x)/scale]]),...(o.xOnly?[]:[[b.up,-(o.photo.y-p.y)/scale]])]){
     const row=local.map(a=>a.reduce((s,x,i)=>s+x*dir[i],0)),axis=row.findIndex(x=>Math.abs(x)>.985);
     if(axis>=0)observations.push({axis,delta:d/row[axis]});
    }
   }
   const {delta,supported}=sharedAxisDelta(observations);
   if(supported.length<2||Math.hypot(...delta)<.035)continue;
   const mesh=human.mesh,g=mesh.geometry,vertices=g.vertices.map(v=>[v.x,v.y,v.z]),faces=nativeFaces(mesh),beforeFit=human.targets.experimentalDirectFit||null;
   const mask=partMask({vertices:g.vertices,faces,bones:mesh.skeleton.bones,skinIndices:g.skinIndices,skinWeights:g.skinWeights,jointGroups:human.metadata.joint_pos_idxs},type,side.toUpperCase(),1.5);
   const before=getErrors(),beforeSum=Object.values(before).reduce((s,x)=>s+x,0);
   for(const factor of [1,.5,.25]){
    const correction=partOffsets(mask.weights,null,delta.map(x=>x*factor)),edge=checkFaceEdges(vertices,faces,correction.offsets);
    if(!edge.ok||edge.minRatio<.76||edge.maxRatio>1.32)continue;
    const target=vertices.map((p,i)=>({x:p[0]+correction.offsets[i][0],y:p[1]+correction.offsets[i][1],z:p[2]+correction.offsets[i][2]}));
    const snapshot=captureProjectionMesh({faces:g.faces,vertices:target});
    setDirectFit(correctionForMesh(g,snapshot,beforeFit));
    const after=getErrors(),sum=Object.values(after).reduce((s,x)=>s+x,0);
    if(sum<beforeSum-.08&&Object.keys(before).every(k=>after[k]<=before[k]+.5)){
     if(sharedLocks.scale){const ys=body.map(i=>target[i].y);if(Math.abs(Math.max(...ys)-Math.min(...ys)-(Math.max(...body.map(i=>vertices[i][1]))-Math.min(...body.map(i=>vertices[i][1]))))>.001){setDirectFit(beforeFit);continue;}}
     moved++;break;
    }
    setDirectFit(beforeFit);
   }
   await new Promise(r=>setTimeout(r,0));
  }
  const still=getErrors();
  anatomyReport='Limb fit · '+views.length+' views · '+moved+' shared part corrections · '+Object.entries(still).map(([k,e])=>titles[k]+' '+e.toFixed(1)+' px').join(', ')+'. '+notes.join(' · ')+'. Estimated contour points are approximate; hands and shoe-covered feet are not individually reconstructed. Rebake before transfer.';
  dirtyMesh=true;flush();anatomyUndo={previous,signature:anatomySignature()};status(anatomyReport);
 }catch(e){restoreAnatomy(previous);anatomyReport='Limb fit stopped: '+e.message;status(anatomyReport);console.error(e);}
 finally{c.width=c.height=1;setBusy(false);scheduleRecovery();renderPanel();}
}
function renderAnatomyFit(part){
 const card=make('section','fit-workflow');
 card.append(make('h3','','Multi-view limb alignment'),make('p','note','Fits one shared pose from visible arm and lower-leg contours and marked shoulder, elbow, wrist, middle knuckle, fingertip, hip, knee, ankle, heel and forefoot points. It then checks remaining length / position errors and adjusts whole native parts only when views agree. For top and bottom registration, mark both wrists and a visible third depth point. Locked cameras are retained.'));
 const count=Object.values(refs).filter(r=>r.img).map(r=>titles[r.key]+': '+anatomyMarks(r).length+' limb marks');
 if(count.length)card.append(make('p','note',count.join(' · ')));
 button(card,'Register top / bottom views',registerVerticalViews).disabled=busy||![refs.top,refs.bottom].some(r=>r.img);
 button(card,'Align limbs across views',runAnatomyFit,'primary').disabled=busy||sharedLocks.shape||!!autoShapeProposal;
 button(card,'Mark a joint in current view',()=>setCameraMode('landmarks')).disabled=busy||!refs[active].img;
 if(anatomyReport)card.append(make('p','note',anatomyReport));
 if(anatomyUndo&&anatomyUndo.signature===anatomySignature())button(card,'Undo limb alignment',()=>{if(busy||sharedLocks.shape)return;restoreAnatomy(anatomyUndo.previous);anatomyUndo=null;anatomyReport='Limb alignment undone.';scheduleRecovery();renderPanel();status(anatomyReport);});
 part.append(card);
}
function renderDirectFit(panel){
 const part=make('section','fit-workflow');
 part.append(make('h3','','Experimental direct mesh fitting'),make('p','note','Calibrates height and fits broad body, neck and head widths and supported profile depths directly on the existing neutral mesh. No slider values change. Inspect the head and body overlays before optionally fitting marked facial geometry separately. The separate limb alignment pass handles supported arm and leg evidence; fingers, hair and hidden surfaces are not reconstructed.'));
 const edit=make('div','card');edit.append(make('h3','','Shared fine geometry'),make('p','note','Tap any visible mesh surface and drag the teal handle. Switch views and use Focus point to locate the same point; each edit changes the shared mesh, not the camera or pose. Arrow buttons nudge 1 mm. One stroke is applied on release. Choose Local brush for fine changes or Move hand, foot, limb or head to translate the entire part while blending into the connected joint. Use Smooth corrections to relax an uneven previous edit without smoothing away the underlying anatomy. Brush size, joint blend and mirror symmetry are adjustable in the preview.'));
 button(edit,fineMode?'Finish fine editing':'Fine edit shared mesh',()=>setFineMode(!fineMode),fineMode?'selected':'primary').disabled=!fineEnabled();
 part.append(edit);
 check(part,'Fitted shirt / shorts: treat clothing as an outer envelope',clothedFit,v=>{clothedFit=v;scheduleRecovery();});
 button(part,'Align side views',alignSideViews).disabled=busy||!['side','right'].some(k=>levelReference(refs[k])&&!locked(refs[k],'camera'));
 button(part,directFitActive()?'Recalculate direct fit':'Fit geometry directly',runDirectFit,'primary').disabled=busy||!!autoShapeProposal||sharedLocks.shape||sharedLocks.scale||!['front','back','side','right'].some(k=>refs[k].img);
 if(directFitActive()){
  part.append(make('p','note','Direct deformation is active. Bake the texture and transfer both geometry and skin to Character Studio, or remove direct fit to compare the original.'));
  button(part,'Remove direct fit / compare original',clearDirectFit).disabled=sharedLocks.shape;
 }
 if(directFitReport)part.append(make('p','note',directFitReport));
 renderAnatomyFit(part);
 const face=make('section','fit-workflow');
 face.append(make('h3','','Direct facial alignment'),make('p','note','After body fit and camera alignment, mark the eye centers, nose tip, lip seam center, chin and visible ears on front and side photos. The fit moves the native face and eye helpers directly, not the sliders. Unmarked features are interpolated; this is not automatic facial recognition.'));
 const levels=['front','side','right'].filter(k=>levelReference(refs[k]));
 const counts=levels.map(k=>titles[k]+': '+facialMarks.filter(m=>refs[k].marks[m]).length+' marked');
 if(counts.length)face.append(make('p','note',counts.join(' · ')));
 button(face,'Restore T-pose in current view',()=>{const r=refs[active];if(busy||locked(r,'pose')||locked(r,'position'))return;saveJointUndo(r);r.previousPlacement={...r.placement};r.pose=relaxedStandingPose(poseRig,'t-pose');r.placement=defaultPlacement();r.fitResult=null;r.meshCacheKey=null;updateView(r);renderPanel();queue();scheduleRecovery();status('T-pose restored; camera and photo marks unchanged.');}).disabled=busy||locked(refs[active],'pose')||locked(refs[active],'position');
 button(face,'Mark facial points',()=>setCameraMode('landmarks')).disabled=busy||!refs[active].img;
 button(face,'Fit marked facial geometry',runMarkedFaceFit,'primary').disabled=busy||sharedLocks.shape||!!autoShapeProposal||!levels.includes('front')||!levels.some(k=>k!=='front');
 if(faceFitReport)face.append(make('p','note',faceFitReport));
 if(faceFitUndo&&sameFaceFit(faceFitUndo.applied))button(face,'Undo facial fit',()=>{if(busy||sharedLocks.shape)return;setDirectFit(faceFitUndo.previous);faceFitUndo=null;faceFitReport='Facial correction undone.';dirtyMesh=true;flush();scheduleRecovery();renderPanel();status(faceFitReport);});
 part.append(face);
 if(sharedLocks.scale||sharedLocks.shape)part.append(make('p','note','Unlock Scale and Shape in Advanced tools to run the experiment.'));
 panel.append(part);
}
const sameFaceFit=fit=>JSON.stringify(human?.targets?.experimentalDirectFit||null)===JSON.stringify(fit);
function markedFaceViews(){
 const keys=['front','side','right'].filter(k=>levelReference(refs[k]));
 const frame=cameraFrame(),views=[],rejected=[];
 for(const key of keys){
  const r=refs[key],posed=referencePoints(r);
  if(facialMarks.filter(k=>r.marks[k]&&!(key==='side'&&/^r-(eye|ear)$/.test(k))&&!(key==='right'&&/^l-(eye|ear)$/.test(k))).length<3)continue;
  // A rigid placement translation is harmless. Reject a turned/tilted head:
  // screen-space deltas are then not neutral-space axis measurements.
  const neutral=posedPoints(poseRig,zeroPose(poseRig),null,neutralFloor());
  const n=neutral.nose,p=posed.nose;
  if(!n||!p){rejected.push(key+' head unavailable');continue;}
  const drift=facialMarks.filter(k=>posed[k]).map(k=>{
   const q=neutral[k],v=posed[k];
   return q?Math.hypot(...v.map((x,i)=>x-p[i]-(q[i]-n[i]))):Infinity;
  });
  if(drift.some(d=>d>.045)){rejected.push(key+' head pose is not neutral');continue;}
  const targets=fitPhotoMarks(r,W,H);
  const visible=facialMarks.filter(k=>targets[k]&&posed[k]&&!(key==='side'&&/^r-(eye|ear)$/.test(k))&&!(key==='right'&&/^l-(eye|ear)$/.test(k)));
  if(visible.length<3)continue;
  views.push({key,targets,visible,scale:frame.ppm*(r.camera.zoom||1),basis:basis(key,r.camera)});
 }
 return {views,rejected};
}
async function runMarkedFaceFit(){
 if(busy||sharedLocks.shape||autoShapeProposal)return;clearFineHistory();flush();
 const previous=human.targets.experimentalDirectFit||null;
 setBusy(true);status('Fitting marked face in native mesh…');await new Promise(r=>setTimeout(r,25));
 try{
  const {views,rejected}=markedFaceViews();
  if(rejected.length)throw Error('A marked view has incompatible head pose: '+rejected.join('; ')+'. Restore T-pose in that view before fitting.');
  if(!views.some(v=>v.key==='front')||!views.some(v=>v.key!=='front'))throw Error('Use the aligned front and at least one side with visible facial marks. '+rejected.join('; '));
  const geometry=human.mesh.geometry,vertices=geometry.vertices.map(v=>[v.x,v.y,v.z]),frame=cameraFrame();
  const anchors=Object.fromEntries(facialMarks.map(k=>{const mark=marks.find(m=>m[0]===k),p=landmarkPoint(mark[2]);return [k,p?[p[0],p[1]+frame.midY,p[2]]:null];}));
  const observations=[];
  for(const v of views){
   const points=fitScreenPoints(refs[v.key],W,H);
   for(const key of v.visible){
    const t=v.targets[key],p=points[key];if(!p)continue;
    for(const [dir,delta] of [[v.basis.right,(t.x-p.x)/v.scale],[v.basis.up,-(t.y-p.y)/v.scale]]){
     const axis=dir.findIndex(x=>Math.abs(x)>.995);if(axis>=0)observations.push({key,axis,delta:delta*dir[axis]});
    }
   }
  }
  const height=bounds.maxY-bounds.minY,fit=fitFaceLandmarks(vertices,anchors,observations,{fadeStart:bounds.minY+height*.817,fadeEnd:bounds.minY+height*.856,radius:height*.12});
  // Only accepted axes are evaluated, to avoid rewarding contradictory marks.
  const accepted=new Set(fit.accepted.map(a=>a.key+'/'+a.axis));
  const errors=()=>{
   const out={};for(const v of views){const points=fitScreenPoints(refs[v.key],W,H),values=[];
    for(const key of v.visible){const p=points[key],t=v.targets[key];if(!p)continue;
     const x=v.basis.right.findIndex(q=>Math.abs(q)>.995),y=v.basis.up.findIndex(q=>Math.abs(q)>.995);
     if(accepted.has(key+'/'+x))values.push((t.x-p.x)**2);
     if(accepted.has(key+'/'+y))values.push((t.y-p.y)**2);
    }if(values.length)out[v.key]={sum:values.reduce((a,b)=>a+b,0),count:values.length,rms:Math.sqrt(values.reduce((a,b)=>a+b,0)/values.length)};
   }return out;
  };
  const rms=e=>Math.sqrt(Object.values(e).reduce((s,v)=>s+v.sum,0)/Math.max(1,Object.values(e).reduce((s,v)=>s+v.count,0)));
  const before=errors(),beforeRms=rms(before),faces=nativeFaces(human.mesh);
  const c=make('canvas');c.width=W;c.height=H;
  const ctx=c.getContext('2d',{willReadFrequently:true});
  const masks=views.map(v=>({key:v.key,photo:autoPhotoMask(refs[v.key],ctx,W,H,true)}));
  const outline=()=>Object.fromEntries(masks.map(v=>[v.key,headContourErrors({...v,model:autoModelMask(refs[v.key],ctx,W,H)},W,H)]));
  const beforeOutline=outline();
  if(Object.values(beforeOutline).some(v=>!v))throw Error('Head outline could not be verified in every marked view. Use full-height references with a clear background.');
  let best=null,bestRms=beforeRms,bestStrength=0;
  for(const strength of [1,.75,.5]){
   const edge=checkFaceEdges(vertices,faces,fit.offsets,strength);if(!edge.ok)continue;
   setDirectFit(previous);
   const snapshot=captureProjectionMesh({faces:human.mesh.geometry.faces,vertices:vertices.map((v,i)=>({x:v[0]+fit.offsets[i][0]*strength,y:v[1]+fit.offsets[i][1]*strength,z:v[2]+fit.offsets[i][2]*strength}))});
   const candidate=correctionForMesh(human.mesh.geometry,snapshot,previous);setDirectFit(candidate);
   const after=errors(),score=rms(after),afterOutline=outline();
   if(Object.keys(beforeOutline).every(k=>headContourSafe(beforeOutline[k],afterOutline[k]))&&Number.isFinite(score)&&score<bestRms&&Object.keys(before).every(k=>after[k]&&after[k].rms<=before[k].rms+.5)){best=candidate;bestRms=score;bestStrength=strength;}
   await new Promise(r=>setTimeout(r,0));
  }
  c.width=c.height=1;
  if(!best||bestRms>=beforeRms*.95||beforeRms-bestRms<.15)throw Error('No facial correction improved landmarks without worsening the head outline. Previous geometry retained.');
  setDirectFit(best);faceFitUndo={previous,applied:human.targets.experimentalDirectFit};
  faceFitReport='Facial geometry applied using '+views.map(v=>titles[v.key]).join(', ')+' · '+fit.accepted.length+' supported landmark axes · head outline checked in every marked view · projected RMS '+beforeRms.toFixed(1)+' → '+bestRms.toFixed(1)+' px · up to '+(fit.max*10*bestStrength).toFixed(1)+' cm maximum movement. '+[...rejected,...fit.rejected].join('; ')+' Rebake the texture before transfer.';
  dirtyMesh=true;flush();status(faceFitReport);
 }catch(e){setDirectFit(previous);dirtyMesh=true;flush();faceFitReport='Facial fit stopped: '+e.message;status(faceFitReport);console.error(e);}
 finally{setBusy(false);scheduleRecovery();renderPanel();}
}
async function runDirectFit(){
 if(busy||sharedLocks.shape||sharedLocks.scale||autoShapeProposal)return;
 if(directFitActive()&&!confirm('Recalculate broad geometry from the base mesh? This replaces previous direct and fine geometry edits. Use Align limbs across views to retain them.'))return;clearFineHistory();
 flush();const previous=human.targets.experimentalDirectFit||null;
 const keys=['front','back','side','right'].filter(k=>refs[k].img&&refs[k].camera.projection!=='perspective');
 const heightKeys=keys.filter(k=>validHeightPoints(refs[k].head,refs[k].floor));
 if(!heightKeys.length){status('Direct fit needs at least one full-height calibrated orthographic reference.');return;}
 const eligible=heightKeys.filter(k=>levelReference(refs[k]));
 if(!eligible.length){status('Direct fit needs a level, height-calibrated orthographic overlay without large camera offsets. Use the imported calibration or reset the camera first.');return;}
 setBusy(true);status('Calibrating direct geometry…');await new Promise(r=>setTimeout(r,30));
 const c=make('canvas');c.width=W;c.height=H;const ctx=c.getContext('2d',{willReadFrequently:true});
 try{
  setDirectFit(null);const baseline=snapshotVertices(human.mesh.geometry.vertices,body),minY=bounds.minY,maxY=bounds.maxY,scale=targetHeight/((maxY-minY)*10);
  if(scale<.55||scale>1.8)throw Error('Reference height is outside the safe experimental range');
  const candidatesPhotos=eligible.map(key=>({key,photo:autoPhotoMask(refs[key],ctx,W,H,true)})),photos=candidatesPhotos.filter(e=>e.photo);
  if(!photos.length)throw Error('No reliable full-body foreground. Use a plain background and uncropped head and feet.');
  const sample=()=>photos.map(e=>({...e,dx:refs[e.key].camera.dx,model:autoModelMask(refs[e.key],ctx,W,H)}));
  const heightFit={version:1,minY,maxY,scale,width:[],depth:[]};
  setDirectFit(heightFit);
  // Register profile camera origin before any shape-dependent evidence.
  // Compare geometry at the same registered camera offsets.
  const registration=registerProfileCameras(candidatesPhotos,ctx);
  setDirectFit(null);
  const options={clothed:clothedFit,heightCm:targetHeight};
  const baseError=contourMetric(sample(),W,H,options);
  setDirectFit(heightFit);
  const aligned=sample(),alignedError=contourMetric(aligned,W,H,options),evidence=directEvidence(aligned,W,H,options);
  const perView=Object.fromEntries(aligned.map(v=>[v.key,contourMetric([v],W,H,options)]));
  const headBefore=Object.fromEntries(aligned.map(v=>[v.key,headContourErrors(v,W,H)]));
  if(!evidence.valid)throw Error('Height alone could not register the reference silhouettes. Check pose, camera and crown/floor calibration.');
  status('Fitting broad silhouette regions…');await new Promise(r=>setTimeout(r,0));
  const candidates=[1,.65,.35].flatMap(strength=>[true,false].map(head=>({...heightFit,
   width:evidence.width.map(([t,v])=>[t,1+(v-1)*strength*(head||t>.112?1:0)]),
   depth:evidence.depth.map(([t,v])=>[t,1+(v-1)*strength*(head||t>.112?1:0)]),
   depthOffset:evidence.depthOffset.map(([t,v])=>[t,v*strength*(head||t>.112?1:0)])})));
  let best=heightFit,bestError=alignedError;
  for(const fit of candidates){setDirectFit(fit);const measured=sample(),error=contourMetric(measured,W,H,options);if(error!==null&&(bestError===null||error<bestError-.0005)&&measured.every(v=>{const next=contourMetric([v],W,H,options);return (next===null||perView[v.key]===null||next<=perView[v.key]+.015)&&(!headBefore[v.key]||headContourSafe(headBefore[v.key],headContourErrors(v,W,H)));})){best=fit;bestError=error;}await new Promise(r=>setTimeout(r,0));}
  if(bestError===null||baseError===null||bestError>=baseError-.001)throw Error('No validated broad silhouette improvement; original geometry retained.');
  setDirectFit(best);faceFitUndo=null;faceFitReport='';
  const finalMasks=sample();const headMetrics=finalMasks.map(v=>{const a=headBefore[v.key],b=headContourErrors(v,W,H);return a&&b?titles[v.key]+' skull '+a.cranial.toFixed(1)+' → '+b.cranial.toFixed(1)+' px':'';}).filter(Boolean);
  const profileMetrics=finalMasks.filter(v=>['side','right'].includes(v.key)).map(v=>{const a=perView[v.key],b=contourMetric([v],W,H,options);return a===null||b===null?'':titles[v.key]+' '+(a*100).toFixed(1)+'% → '+(b*100).toFixed(1)+'%';}).filter(Boolean);
  const motion=meshDisplacement(baseline,human.mesh.geometry.vertices,body),supported=evidence.regions.filter(e=>e.verified),uncertain=evidence.regions.filter(e=>!e.verified).map(e=>e.region+' '+e.axis);
  if(!motion.moved)throw Error('No measurable direct vertex movement');
  directFitReport='Direct fit · '+(best===heightFit?'Height correction only · ':'Broad geometry correction · ')+motion.moved+' vertices moved · max '+motion.maxCm.toFixed(2)+' cm · silhouette mismatch '+(baseError*100).toFixed(1)+'% → '+(bestError*100).toFixed(1)+'% · '+supported.length+' supported region/axis estimates. Profile fit: '+supported.filter(r=>r.axis!=='width').map(r=>r.region).join(', ')+'. Not inferred: '+(uncertain.join(', ')||'none')+'. '+profileMetrics.join(' · ')+'. '+headMetrics.join(' · ')+'. '+evidence.rejected.join('; ')+' '+registration;
  dirtyMesh=true;flush();status(directFitReport);
 }catch(e){setDirectFit(previous);dirtyMesh=true;flush();directFitReport='Direct fit stopped: '+e.message+' Any validated side-camera alignment is retained.';status(directFitReport);console.error(e);}
 finally{c.width=c.height=1;setBusy(false);scheduleRecovery();}
 // Facial refinement is explicit until the user verifies the broad head/neck overlay.
}

const fitShapeSignature=()=>JSON.stringify([Object.fromEntries(Object.entries(characterData().modifiers).map(([k,v])=>[k,Number.isFinite(v)?Math.round(v*1e5)/1e5:v])),linked,targetHeight,sharedLocks,lockedHeight,Object.values(refs).map(r=>[r.photoId,r.name,r.head,r.floor,r.dx,r.dy,r.zoom,r.angle,r.flip,r.camera,r.pose,r.placement,r.marks])]);
const shapeValues=()=>Object.fromEntries(Object.entries(human.modifiers.children).map(([k,m])=>[k,m.getValue()]).filter(([,v])=>Number.isFinite(v)));
function setShapeValues(values){const children=human.modifiers.children;for(const [k,v] of Object.entries(values)){const m=children[k];if(m&&Number.isFinite(v)&&Math.abs(m.getValue()-v)>1e-7)m.setValue(v);}}
function refreshFitMesh(){bakeShape();calcBounds(false);rebuildPoseRig();}
function autoModelMask(r,ctx,w,h){if(contextLost)throw Error('Graphics context lost');ctx.clearRect(0,0,w,h);ctx.drawImage(meshRender(r.key,pixelsPerDM(targetHeight),FLOOR,r.camera,defaultViewport(),r.pose,r.placement),0,0,w,h);return alphaMask(ctx.getImageData(0,0,w,h).data,w,h);}
function autoPhotoMask(r,ctx,w,h,allowArmClip=false){const t=transform(r);ctx.clearRect(0,0,w,h);ctx.save();ctx.scale(w/W,h/H);ctx.translate(t.x,t.y);ctx.rotate(t.angle);ctx.scale(t.s*t.sign,t.s);ctx.drawImage(r.img,-t.anchorX,-t.anchorY);ctx.restore();return foregroundMask(ctx.getImageData(0,0,w,h).data,w,h,{allowArmClip,vertical:verticalReference(r.key)});}
const fitCandidates=[
 ['torso/torso-scale-horiz-decr|incr','chest','Torso width'],['torso/torso-scale-depth-decr|incr','chest','Torso depth'],
 ['measure/measure-waist-decrease|increase','waist','Waist'],['measure/measure-underbust-decrease|increase','waist','Underbust'],
 ['hip/hip-scale-horiz-decr|incr','hips','Hip width'],['hip/hip-scale-depth-decr|incr','hips','Hip depth'],
 ['armslegs/r-upperleg-skinny|fat','thigh','Thigh fullness'],['armslegs/r-lowerleg-skinny|fat','calf','Calf fullness']
];
function fitScreenPoints(r,w,h){
 const posed=referencePoints(r),frame=cameraFrame();
 return Object.fromEntries(Object.entries(posed).filter(([,p])=>p).map(([key,p])=>{const q=projectPoint(p,r.key,r.camera,frame);return [key,{x:q.x*w/W,y:q.y*h/H}];}));
}
function fitPhotoMarks(r,w,h){const t=transform(r);return Object.fromEntries(Object.entries(r.marks||{}).filter(([,p])=>p).map(([key,p])=>{const q=toCanvas(p,t);return [key,{x:q.x*w/W,y:q.y*h/H}];}));}
function shapeComparison(key,before,after,w,h,mode){
 const c=make('canvas');let minX=w,minY=h,maxX=-1,maxY=-1;for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;if(before[i]||after[i]){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}}
 if(maxX<0)return {label:titles[key],url:''};
 if(mode!=='body'){const full=maxY-minY;maxY=Math.min(maxY,minY+Math.ceil(full*(mode==='face'?.19:.50)));}
 minX=Math.max(0,minX-5);minY=Math.max(0,minY-5);maxX=Math.min(w-1,maxX+5);maxY=Math.min(h-1,maxY+5);
 c.width=maxX-minX+1;c.height=maxY-minY+1;const ctx=c.getContext('2d'),data=ctx.createImageData(c.width,c.height);
 for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){const i=(y+minY)*w+x+minX,a=before[i],b=after[i];data.data.set(a&&b?[115,125,135,255]:a?[251,164,83,255]:b?[86,210,190,255]:[31,38,48,255],(y*c.width+x)*4);}
 ctx.putImageData(data,0,0);return {label:titles[key]+' · original / proposed geometry',url:c.toDataURL('image/png')};
}
function renderAutoShape(panel,simple=false){
 const section=make('section',simple?'fit-workflow':'');if(simple){
  const chosen=['front','back','side','right'].filter(k=>refs[k].img);
  section.append(make('p','note','Fits the available body, face and limb contours together using the current MakeHuman slider solver. Top and bottom are used for texture projection, not yet for geometry fitting.'));
  const start=button(section,'Fit whole character',()=>runAutoShape(chosen,'whole'),'primary');start.disabled=!chosen.length||sharedLocks.shape||busy||directFitActive();
  if(sharedLocks.shape) section.append(make('p','note','Shape is locked in the existing workspace. Unlock it to fit.')),button(section,'Unlock shape',()=>toggleWorkflowLock('shape'));
  if(sharedLocks.scale)section.append(make('p','note','Height is locked; unlock Scale in advanced tools if the lock prevents fitting.'));
 }else{section.append(make('h3','','Fit from aligned photographs'),make('p','note','Estimates supported proportions from plain-background front, back and side silhouettes. Use Body for broad proportions, or Face & arms for high-resolution contour refinement. Align camera, scale and pose first. The detail pass uses visible facial contours and arm widths; marked joints and eyes give stronger evidence for lengths and spacing. Your shape is unchanged until you apply the proposal.'));
 const opts=make('div','row'),chosen=new Set();for(const key of ['front','back','side','right'])if(refs[key].img){const label=make('label'),input=make('input');input.type='checkbox';input.checked=true;chosen.add(key);input.onchange=()=>input.checked?chosen.add(key):chosen.delete(key);label.append(input,document.createTextNode(' '+titles[key]));opts.append(label);}section.append(opts);
 const mode=make('select');mode.setAttribute('aria-label','Shape fitting region');for(const [value,label] of [['detail','Face & arms'],['face','Face only'],['arms','Arms only'],['body','Body proportions']]){const opt=make('option','',label);opt.value=value;mode.append(opt);}section.append(mode);
 const start=button(section,'Estimate shape from photos',()=>runAutoShape([...chosen],mode.value),'primary');start.disabled=!chosen.size||directFitActive();
 section.append(make('p','note','For detailed facial shape use front and side views. For arm length use straight-arm front/back views or mark shoulders, elbows and wrists. Black fingertips or white strips in the baked texture are not geometry defects.'));
}
 if(autoShapeProposal){const p=autoShapeProposal;if(p.signature!==fitShapeSignature()){autoShapeProposal=null;autoShapeReport='Shape or reference changed since the estimate. Estimate again.';}else{section.append(make('p','note',p.report));if(p.previews?.length){section.append(make('p','note','Mesh silhouettes: gray = unchanged, orange = original only, teal = proposed only.'));for(const img of p.previews){const el=make('img');el.src=img.url;el.alt=img.label;el.style.cssText='max-width:100%;width:100%;height:auto;display:block;margin-bottom:6px';section.append(make('p','note',img.label),el);}}const changes=make('details','group');changes.append(make('summary','','Slider changes ('+Object.keys(p.changes).length+')'));for(const [key,v] of Object.entries(p.changes))changes.append(make('p','note',(catalog.find(d=>d.mod===key)?.label||key)+' · '+p.original[key].toFixed(3)+' → '+v.toFixed(3)));section.append(changes);const row=make('div','row');button(row,'Apply proposed shape',()=>{if(sharedLocks.shape||p.signature!==fitShapeSignature()){autoShapeProposal=null;renderPanel();status('Shape or reference changed · estimate again');return;}const before=snapshotVertices(human.mesh.geometry.vertices,body);setShapeValues(p.changes);dirtyMesh=true;flush();const applied=shapeDifferences(p.original,shapeValues()),motion=meshDisplacement(before,human.mesh.geometry.vertices,body);autoShapeReport=applied.length?'Applied '+applied.length+' slider changes · '+(motion.moved?motion.moved+' vertices moved, maximum '+motion.maxCm.toFixed(2)+' cm':'WARNING: no measurable vertex movement')+' · send shape only to inspect geometry, or rebake and send skin + shape. Largest: '+applied.slice(0,4).map(x=>(catalog.find(d=>d.mod===x.key)?.label||x.key)+' '+x.delta.toFixed(3)).join(', '):'No slider values actually changed. Original shape retained.';autoShapeUndo={original:Object.fromEntries(Object.keys(p.changes).map(k=>[k,p.original[k]])),signature:fitShapeSignature()};autoShapeProposal=null;scheduleRecovery();renderPanel();status(autoShapeReport);},'primary');button(row,'Discard proposal',()=>{autoShapeProposal=null;autoShapeReport='Proposal discarded · shape unchanged.';renderPanel();});section.append(row);}}
 if(!autoShapeProposal&&autoShapeReport)section.append(make('p','note',autoShapeReport));
 if(!simple)button(section,'Send current shape only to Character Studio',()=>{if(autoShapeProposal){status('Apply or discard the proposal first.');return;}if(confirm('Apply the current Reference Studio geometry to the locally saved Character Studio character? Existing skin, attachments and pose are retained. Rebake the texture afterwards.'))void sendProjectionToCharacter(null).catch(e=>status(e.message));});
 if(!directFitActive()&&autoShapeUndo&&autoShapeUndo.signature===fitShapeSignature())button(section,'Undo automatic shape fit',()=>{if(sharedLocks.shape)return;setShapeValues(autoShapeUndo.original);autoShapeUndo=null;dirtyMesh=true;flush();autoShapeReport='Automatic shape changes undone.';scheduleRecovery();renderPanel();status(autoShapeReport);});
 panel.append(section);
}
async function runAutoShape(keys,mode='body'){
 if(busy||sharedLocks.shape||!keys.length||directFitActive())return;flush();scheduleRecovery();autoShapeProposal=null;
 const originalMesh=snapshotVertices(human.mesh.geometry.vertices,body),signature=fitShapeSignature(),children=human.modifiers.children,original=shapeValues(),height=rawMeshHeight(),c=make('canvas');const ctx=c.getContext('2d',{willReadFrequently:true});
 const dialog=make('dialog');dialog.style.cssText='max-width:min(90vw,440px);padding:22px;background:#222832;color:#edf2f6;border:1px solid #586572;border-radius:12px';dialog.append(make('h2','','Estimating character shape'));const progress=make('p','','Preparing silhouette evidence…');dialog.append(progress);let stopped=false;button(dialog,'Cancel',()=>{stopped=true;progress.textContent='Restoring original shape…';});dialog.addEventListener('cancel',e=>{e.preventDefault();stopped=true;});document.body.append(dialog);setBusy(true);dialog.showModal();
 const tick=()=>new Promise(resolve=>setTimeout(resolve,0));let report='';
 try{
  const passes=mode==='whole'?['body','detail']:[mode],reports=[],previewKeys=keys.filter(k=>['front','side','right'].includes(k)).slice(0,3);
  c.width=W;c.height=H;const startingMasks=previewKeys.map(k=>[k,autoModelMask(refs[k],ctx,W,H)]);
  let trialCount=0,effectiveTrials=0,maxTrialCm=0,scaleRejected=0,candidateCount=0;
  for(const pass of passes){
   if(stopped)break;const detail=pass!=='body',w=detail?W:Math.round(W/3),h=detail?H:Math.round(H/3);c.width=w;c.height=h;
   const evidence=[];for(const key of keys){const r=refs[key];if(!r.img)continue;if(detail&&((pass==='face'&&key==='back')||(pass==='arms'&&(key==='side'||key==='right'))))continue;
   const photo=autoPhotoMask(r,ctx,w,h),points=detail?fitScreenPoints(r,w,h):null;let rows=[];
   if(photo){const model=autoModelMask(r,ctx,w,h);rows=detail?detailEvidence(photo,model,w,h,key,points,pass):silhouetteEvidence(photo,model,w,h,key);}
   if(detail)rows.push(...detailLandmarks(points,fitPhotoMarks(r,w,h),key,pass));if(rows.length)evidence.push({r,rows});
  }
  if(!evidence.length){reports.push((detail?'Face/limb':'Body')+': no reliable evidence.');continue;}
  const available=new Set(evidence.flatMap(e=>e.rows.map(r=>r.region)));
  const defs=detail?detailCandidates(Object.keys(children),available,linked).map(([k,region])=>[k,region,catalog.find(d=>d.mod===k)?.label||k]):fitCandidates.filter(([k,region])=>children[k]&&available.has(region)&&(!/\/r-/.test(k)||linked));
  if(!detail){const face=catalog.find(d=>/^(chin|cheek)\//.test(d.mod)&&/(width|scale-horiz)/.test(d.mod)&&!/[lr]-/.test(d.mod.split('/')[1]));if(face&&available.has('face'))defs.push([face.mod,'face',face.label]);}
  if(!defs.length){reports.push((detail?'Face/limb':'Body')+': no compatible enabled sliders for '+[...available].join(', ')+'.');continue;}candidateCount+=defs.length;
  const loss=()=>{const by={};for(const e of evidence){const m=autoModelMask(e.r,ctx,w,h),points=detail?fitScreenPoints(e.r,w,h):null;for(const region of available){const v=detail?detailLoss(m,w,h,e.rows,points,region):silhouetteLoss(m,w,e.rows,region);if(v!==null)(by[region]??=[]).push(v);}}return Object.fromEntries(Object.entries(by).map(([k,vs])=>[k,vs.reduce((a,b)=>a+b,0)/vs.length]));};
  const overall=l=>Object.values(l).reduce((a,b)=>a+b,0)/Object.keys(l).length;
  const baseline=loss();let best=baseline;
  for(const step of detail?[.22,.09,.035]:[.065,.03])for(const [key,region,label] of defs){
   if(stopped)break;const m=children[key],range=m.max-m.min,base=m.getValue(),partner=linked?pairs.get(key):null,companion=typeof partner==='string'&&children[partner]?partner:null,snapshot={[key]:base};if(companion)snapshot[companion]=children[companion].getValue();
   let win=null,winLoss=best;for(const sign of [-1,1]){
    if(stopped)break;const v=Math.max(m.min,Math.min(m.max,base+sign*range*step));if(Math.abs(v-base)<1e-6||Math.abs(v-original[key])>range*(detail?.42:.15))continue;
    progress.textContent=(detail?'Refining details':'Fitting body')+' · '+label+' · '+(++trialCount)+' trials';await tick();if(stopped)break;
    const before=snapshotVertices(human.mesh.geometry.vertices,body);applySymmetricModifier(children,pairs,key,v,linked,false);refreshFitMesh();const motion=meshDisplacement(before,human.mesh.geometry.vertices,body);maxTrialCm=Math.max(maxTrialCm,motion.maxCm);if(!motion.moved){setShapeValues(snapshot);refreshFitMesh();continue;}effectiveTrials++;
    if(sharedLocks.scale&&Math.abs(rawMeshHeight()-height)>.15){scaleRejected++;setShapeValues(snapshot);refreshFitMesh();continue;}
    const l=loss();
    if(detail?(detailStep(l,winLoss,region,v-original[key],range)):(conservativeStep(l[region],winLoss[region],v-original[key],range)&&overall(l)<overall(winLoss)-.02&&Object.keys(l).every(k=>l[k]<=best[k]+Math.max(.15,best[k]*.08)))){win=Object.fromEntries(Object.keys(snapshot).map(k=>[k,children[k].getValue()]));winLoss=l;}
    setShapeValues(snapshot);refreshFitMesh();
   }
   if(win){setShapeValues(win);refreshFitMesh();best=winLoss;}
  }
   const improvement=100*(1-overall(best)/Math.max(.00001,overall(baseline)));
   reports.push((detail?'Face/limb':'Body')+' contour error '+(improvement>=0?'reduced ':'increased ')+Math.abs(improvement).toFixed(0)+'% · evidence: '+[...available].join(', ')+'.');
  }
  if(!stopped){
   const final=shapeValues(),changes=Object.fromEntries(Object.entries(final).filter(([k,v])=>Math.abs(v-original[k])>1e-5)),motion=meshDisplacement(originalMesh,human.mesh.geometry.vertices,body);
   const diagnostics=candidateCount+' candidate sliders · '+effectiveTrials+'/'+trialCount+' trials moved geometry · maximum trial movement '+maxTrialCm.toFixed(2)+' cm'+(scaleRejected?' · '+scaleRejected+' rejected by scale lock':'')+'. '+reports.join(' ');
   if(Object.keys(changes).length&&motion.moved){
    report='Proposed '+Object.keys(changes).length+' slider changes · '+motion.moved+' mesh vertices moved >0.2 mm · maximum movement '+motion.maxCm.toFixed(2)+' cm. '+diagnostics;
    c.width=W;c.height=H;const previews=startingMasks.map(([key,mask])=>shapeComparison(key,mask,autoModelMask(refs[key],ctx,W,H),W,H,mode==='whole'?'body':mode));
    autoShapeProposal={signature,original,changes,report,previews};
   }else report='No supported geometry improvement found · original shape retained. '+diagnostics+' Review overlay alignment in advanced tools.';
  }
  else report='Automatic fit cancelled · original shape retained.';
 }catch(e){report='Shape estimate unavailable: '+e.message;console.error(e);}
 finally{setShapeValues(original);refreshFitMesh();if(autoShapeProposal)autoShapeProposal.signature=fitShapeSignature();autoShapeReport=report;meshRevision++;for(const r of Object.values(refs))r.meshCacheKey=null;dialog.close();dialog.remove();c.width=c.height=1;setBusy(false);flush();status(report);}
}

function renderManualTools(panel,activeManual=false){
 const det=make('details','group manual-tools');det.open=activeManual;det.append(make('summary','','Advanced tools'));
 if(activeManual)button(det,'Return to reconstruction workflow',()=>setTab('reconstruct'),'primary');
 const buttons=make('div','manual-grid');for(const [key,label] of manualStages){const b=button(buttons,label,()=>setTab(key),key===tab?'selected':'');b.disabled=busy;}det.append(buttons);panel.append(det);
}
function stageCard(panel,title,description){const card=make('section','pipeline-card');card.append(make('h2','',title));if(description)card.append(make('p','note',description));panel.append(card);return card;}
function renderPipeline(panel){
 const present=Object.values(refs).filter(r=>r.img),horizontal=present.filter(r=>!verticalReference(r.key));
 if(tab==='references'){
  const card=stageCard(panel,'Reference photographs','Use a consistent set of full-body orthographic images in the same pose. Import them together or replace individual views.');
  button(card,'Import reference set',()=>openReferenceSetPicker('t-pose'),'primary');
  const slots=make('div','reference-slots');for(const key of ['front','side','back','right','top','bottom']){const r=refs[key],cell=make('div','reference-slot'),label=make('strong','',titles[key]),state=make('span',r.img?'available':'missing',r.img?'Loaded':(key==='right'||verticalReference(key))?'Optional':'Missing');const row=make('div','slot-title');row.append(label,state);cell.append(row);button(cell,r.img?'Replace':'Load',()=>r.importBtn.click()).disabled=busy||!replaceAllowed(r);if(r.img)button(cell,'View',()=>setLayout(key));slots.append(cell);}card.append(slots);
  if(horizontal.length)button(card,'Continue to geometry fitting',()=>setTab('reconstruct'),'primary');
  else card.append(make('p','note','Load at least one horizontal view to begin geometry fitting.'));
  const gen=make('details','group');gen.append(make('summary','','Prepare images for generation'),make('p','note','Photorealistic image generation is not built into Reference Studio yet. Use the current model’s orthographic guide images and the generation brief with your source image, then import the resulting photographs.'));
  button(gen,'Download mesh guide ZIP',exportGuideSet);
  button(gen,'Download generation brief',()=>download('reference-set-generation-brief.txt',generationBrief,'text/plain'));
  button(gen,'Export current reference set ZIP',exportReferenceSet).disabled=!present.length;card.append(gen);
 }else if(tab==='reconstruct'){
  const card=stageCard(panel,'Reconstruct geometry','Fit broad geometry, register top and bottom, then align limbs and facial landmarks. Review the shared mesh before baking.');
  if(!horizontal.length){card.append(make('p','note','No horizontal reference photographs loaded.'));button(card,'Load reference images',()=>setTab('references'),'primary');}
  else{renderDirectFit(card);renderAutoShape(card,true);button(card,'Continue to texture',()=>setTab('surface'),'primary').disabled=!!autoShapeProposal;}
 }else if(tab==='surface'){
  const card=stageCard(panel,'Project texture','Bake the available reference photographs onto the fitted UV mesh. The projection dialog includes coverage, optional mirroring, gap filling, and review.');
  button(card,'Bake and review texture',launchTextureProjection,'primary').disabled=!present.length||!!autoShapeProposal;
  if(autoShapeProposal){card.append(make('p','note','Apply or discard the pending geometry proposal before baking.'));button(card,'Review proposed geometry',()=>setTab('reconstruct'));}
  card.append(make('p','note','Use Apply skin + shape in Character Studio inside the bake dialog to transfer the matched texture and geometry together, including direct deformation.'));
  button(card,'Back to reconstruction',()=>setTab('reconstruct'));
 }else{
  const card=stageCard(panel,'Open character','For the finished texture and mesh, transfer them directly from the texture bake. To inspect geometry without baking, transfer only the shape.');
  button(card,'Bake / transfer skin + shape',launchTextureProjection,'primary').disabled=!present.length||!!autoShapeProposal;
  button(card,'Send geometry only',()=>{if(confirm('Apply the current geometry to the locally saved Character Studio character? The existing skin, accessories and pose stay unchanged.'))void sendProjectionToCharacter(null).catch(e=>status(e.message));}).disabled=!!autoShapeProposal;
  button(card,'Send new character + reference photos',sendToCharacterStudio).disabled=!!autoShapeProposal;
  const save=stageCard(panel,'Save workspace');button(save,'Download workspace',saveWorkspace);button(save,'Export character project + photos',saveCharacterWithPhotos);
  button(save,'Export base mesh OBJ',()=>{flush();download('reference-base.obj',human.io.toObj(false),'text/plain');status('OBJ saved');});
 }
}
async function exportGuideSet(){
 if(!loaded||busy)return;setBusy(true);try{
  flush();const pack={},pose=relaxedStandingPose(poseRig,'t-pose'),scale=Math.min((H-70)/(bounds.maxY-bounds.minY),(W-34)/Math.max(bounds.maxX-bounds.minX,bounds.maxY-bounds.minY)*.88),canvas=make('canvas');canvas.width=W;canvas.height=H;const ctx=canvas.getContext('2d');
  for(const [key,name] of [['front','front'],['side','side-left-facing'],['back','back'],['right','side-right-facing'],['top','top'],['bottom','bottom']]){
   ctx.fillStyle='#a9a9a9';ctx.fillRect(0,0,W,H);ctx.drawImage(meshRender(key,scale,H-40,null,null,pose),0,0,W,H);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw Error('Unable to encode '+key);pack['guide-'+name+'.png']=new Uint8Array(await blob.arrayBuffer());
  }
  pack['generation-brief.txt']=new TextEncoder().encode(generationBrief+'\n\nThe guide images in this ZIP are orthographic renders of one mesh in a coherent T-pose. Use them as silhouette, landmark, camera and visibility constraints. Generate new photorealistic images with the specified output names, rather than importing these guides as photos.');
  download('orthographic-mesh-guides.zip',zipSync(pack),'application/zip');status('Saved six orthographic mesh guides and generation brief');
 }catch(e){status('Guide export failed: '+e.message);}finally{setBusy(false);queue();}
}
function renderFit(panel){
 panel.append(make('h2','','Shape adjustments'),make('p','note','Adjust the same mesh against every reference. Start with height and frame, then refine contours. Reference poses affect preview only; sliders change the shared neutral body.'));
 contourSummary(panel,refs[active]);
 if(sharedLocks.shape){panel.append(make('p','note','Body shape locked. Unlock Shape to change proportions.'));button(panel,'View all body measurements',()=>setTab('measure'));return;}
 renderAutoShape(panel);
 if(sharedLocks.scale)panel.append(make('p','note','Scale locked at '+Number(lockedHeight||measurements.height).toFixed(1)+' cm mesh height. Contour edits automatically compensate height where possible.'));
 const preset=make('div','row');for(const [name,[g,s]] of Object.entries(presets))button(preset,name,()=>{if(!confirm('Reset shape to the '+name.toLowerCase()+' preset? Photos are retained.'))return;human.modifiers.reset();human.modifiers.children['macrodetails/Gender'].setValue(g);skin=s;queue(true);renderPanel();});panel.append(preset);
 const m=make('div','metric-grid');for(const [key,label] of [['height','Height'],['bust-circ','Chest / bust'],['underbust-circ','Underbust'],['waist-circ','Waist'],['hips-circ','Hips'],['frontchest-dist','Chest width']]){const c=make('div','metric');const v=make('strong','',metric(measurements[key]));v.dataset.measure=key;c.append(make('span','',label),v);m.append(c);}panel.append(m);button(panel,'View all body measurements',()=>setTab('measure'));
 const controls=make('div','row');button(controls,'Symmetry: '+(linked?'On':'Off'),()=>{linked=!linked;renderPanel();scheduleRecovery();},linked?'selected':'');button(controls,fitMode==='quick'?'All sliders':'Quick sliders',()=>{fitMode=fitMode==='quick'?'all':'quick';filter='';renderPanel();scheduleRecovery();});panel.append(controls);
 const search=make('input');search.type='search';search.placeholder='Find any modifier…';search.value=filter;search.setAttribute('aria-label','Find modifier');panel.append(search);
 const list=make('div');panel.append(list);
 function listUpdate(){list.replaceChildren();controlCache=[];if(fitMode==='quick'&&!filter){usual.forEach(([mod,label])=>modifierSlider(list,{mod,label}));return;}
 const q=filter.toLowerCase().trim();const entries=catalog.filter(d=>!q||(d.label+' '+d.mod+' '+d.group).toLowerCase().includes(q));for(const g of groupModifiers(entries)){const det=make('details','group');det.open=!!q;det.append(make('summary','',categoryLabel(g.category)+' / '+g.label+' ('+g.entries.length+')'));g.entries.forEach(d=>modifierSlider(det,d));list.append(det);}if(!entries.length)list.append(make('p','note','No matching modifiers.'));}
 search.oninput=()=>{filter=search.value;listUpdate();};listUpdate();
}
// Reuse the exact alignment and bone transforms of the existing previews.
function launchTextureProjection(){
 if(!loaded||busy)return;if(autoShapeProposal){status('Apply or discard the pending shape proposal before baking.');setTab('reconstruct');return;}
 try{
  flush();
  openTextureProjection({
   experimentalGeometry:directFitActive(),simplified:isPipelineStage(tab),defaultAlignedBase:skin===ALIGNED_SKIN,
   references:()=>Object.values(refs).filter(r=>r.img),
   shape:()=>characterData().modifiers,
   directFit:()=>human.targets.experimentalDirectFit||null,
   meshSnapshot:()=>captureProjectionMesh(human.mesh.geometry),
   sendProjection:record=>sendProjectionToCharacter(record),
   faces:()=>nativeFaces(human.mesh),
   capture:(r,faces,mirror=false)=>{
    const origin=human.position.clone(),rotation=human.quaternion.clone(),frame=cameraFrame();
    try{
     const t=objectPlacement(r.placement,neutralFloor(),frame.midY,origin);
     human.position.copy(t.position);human.quaternion.copy(t.q);applyPose(poseRig,r.pose);human.updateMatrixWorld(true);
     return viewProjection(posedVertices(human.mesh,origin,frame.midY),faces,r,frame,transform(r),mirror?textureMirrorMap:null);
    }finally{resetPose(poseRig);human.position.copy(origin);human.quaternion.copy(rotation);human.updateMatrixWorld(true);}
   },
   preview:(atlas,r)=>{
    const tex=new THREE.Texture(atlas);tex.needsUpdate=true;tex.minFilter=THREE.LinearFilter;tex.magFilter=THREE.LinearFilter;tex.generateMipmaps=false;
    const old=human.mesh.material.materials[0],mat=new THREE.MeshBasicMaterial({map:tex,skinning:true,side:THREE.DoubleSide,transparent:true,alphaTest:.02});
    const copy=make('canvas');copy.width=W;copy.height=H;
    try{human.mesh.material.materials[0]=mat;const c=copy.getContext('2d');c.fillStyle='#202630';c.fillRect(0,0,W,H);c.drawImage(meshRender(r.key,pixelsPerDM(targetHeight),FLOOR,r.camera,defaultViewport(),r.pose,r.placement),0,0);}
    finally{human.mesh.material.materials[0]=old;mat.dispose();tex.dispose();}
    return copy;
   },
   download
  });
 }catch(e){status(e.message);console.error(e);}
}

async function referenceFileBytes(file){
 try{return new Uint8Array(await file.arrayBuffer());}
 catch(e){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(new Uint8Array(reader.result));reader.onerror=()=>reject(reader.error||e);reader.readAsArrayBuffer(file);});}
}
async function referenceSetEntries(files){
 const entries=Object.create(null);
 if(files.length===1&&/\.zip$/i.test(files[0].name)){
  if(files[0].size>MAX_PACK)throw Error('ZIP exceeds 64 MB');
  let total=0,count=0;
  const unpacked=unzipSync(await referenceFileBytes(files[0]),{filter:f=>{
   if(!imageType(f.name)&&!/(^|\/)(reference-set|calibration)\.json$/i.test(f.name))return false;
   if(f.originalSize>MAX_IMAGE||(total+=f.originalSize)>MAX_PACK||++count>24)throw Error('Reference package is too large');
   return true;
  }});
  Object.assign(entries,unpacked);
 }else{
  let total=0;
  if(files.length>7)throw Error('Select up to six photographs and an optional reference-set.json');
  for(const f of files){
   if(!imageType(f.name)&&f.name.toLowerCase()!=='reference-set.json')throw Error('Choose JPG, PNG, WebP or a reference ZIP');
   if(Object.hasOwn(entries,f.name))throw Error('Duplicate file name: '+f.name);
   if(f.size>MAX_IMAGE||(total+=f.size)>MAX_PACK)throw Error('Reference photographs are too large');
   entries[f.name]=await referenceFileBytes(f);
  }
 }
 return entries;
}
async function workingReferencePhoto(bytes,type,metadata){
 const blob=new Blob([bytes],{type}),img=await decodeImage(blob);
 const w=img.naturalWidth,h=img.naturalHeight;
 if(!w||!h)throw Error('Empty reference image');
 const scale=Math.min(1,2000/Math.max(w,h));
 // Preserve exact pixel-coordinate alignments when reimporting a saved set.
 const calibrated=metadata.head||metadata.floor||Object.keys(metadata.marks||{}).length||metadata.contours?.length||Object.keys(metadata.sceneMarks||{}).length;
 if(calibrated&&Math.max(w,h)>2400){img.src='';throw Error('An aligned image exceeds 2400 pixels; resize it before creating alignment metadata');}
 const c=make('canvas');c.width=calibrated?w:Math.max(1,Math.round(w*scale));c.height=calibrated?h:Math.max(1,Math.round(h*scale));
 const ctx=c.getContext('2d');ctx.fillStyle='#202630';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);img.src='';
 const head=metadata.head||normalizedAnchor(metadata.headNormalized,c.width,c.height),floor=metadata.floor||normalizedAnchor(metadata.floorNormalized,c.width,c.height);
 const marks={...metadata.marks};for(const [k,v] of Object.entries(metadata.marksNormalized||{})){const p=normalizedAnchor(v,c.width,c.height);if(p)marks[k]=p;}
 const photo=calibrated||scale===1?await blobDataUrl(blob):c.toDataURL('image/jpeg',.92);c.width=c.height=1;
 return {photo,head,floor,marks};
}
async function importReferenceSet(files,fallbackPreset){
 if(!loaded||busy||!files.length)return;
 setBusy(true);status('Preparing reference set locally…');
 try{
  flush();
  const entries=await referenceSetEntries(files),manifest=readReferenceSet(entries),hasManifest=Object.keys(entries).some(n=>/(^|\/)reference-set\.json$/i.test(n));
  const preset=hasManifest?(manifest.posePreset||'rest'):fallbackPreset;
  const keys=Object.keys(manifest.views);
  const lockedViews=Object.values(refs).filter(r=>!replaceAllowed(r));
  if((Object.values(refs).some(r=>r.photo)||lockedViews.length)&&!confirm('Replace all current reference photos and alignments with this '+keys.length+'-view set? Omitted views will be cleared. '+(lockedViews.length?'This also resets the reference locks on '+lockedViews.map(r=>titles[r.key]).join(', ')+'. ':'')+'Character shape and materials stay unchanged.')){status('Reference set import cancelled; existing views retained');return;}
  const pose=preset==='rest'?[]:relaxedStandingPose(poseRig,preset);
  const views={};
  for(const key of keys){
   const metadata=manifest.views[key],pic=await workingReferencePhoto(entries[metadata.file],imageType(metadata.file),metadata);
   const {file,name,headNormalized,floorNormalized,marksNormalized,...saved}=metadata;
   views[key]={...saved,...pic,name:typeof name==='string'?name:file.split('/').pop(),photoId:newPhotoIdentity(),locks:metadata.lockCameraOrigin===true?{camera:true}:null,previousPose:null,previousCamera:null,previousPlacement:null,dragMode:false,stage:null,draftHead:null,pose:saved.pose||encodePose(poseRig,pose)};
  }
  const prepared=await prepareViews({views});
  if(Number.isFinite(manifest.heightCm)&&!sharedLocks.scale){targetHeight=manifest.heightCm;$('height').value=targetHeight;calcBounds();}
  // Everything has been decoded and validated before replacing the live views.
  for(const key of viewKeys){
   const v=prepared[key],r=refs[key];if(r.img)r.img.src='';
   Object.assign(r,newReferenceState(key),v,{pose:decodePose(poseRig,v.pose),previousPose:null,depthSession:null,meshCacheKey:null,meshCache:null,topWristStep:false});
   if(verticalReference(key)&&r.img&&manifest.views[key]?.marksNormalized&&!manifest.views[key]?.camera)fitTopReference(r);
  }
  if(workspaceDownloadURL){URL.revokeObjectURL(workspaceDownloadURL);workspaceDownloadURL=null;workspaceDownloadName=null;}
  active=keys.includes('front')?'front':keys[0];showReferenceOverlays();setLayout(expanded?active:'all');setActive(active);setTab('references');
  for(const r of Object.values(refs))updateView(r);flush();
  recoveryDirty=true;await saveRecovery(true);
  status('Imported '+keys.length+' reference view(s) · '+preset+' · '+(Number.isFinite(manifest.heightCm)&&!sharedLocks.scale?targetHeight+' cm calibration applied · ':'')+'character unchanged. Check alignment before baking.');
 }catch(e){console.error(e);const message='Reference import failed: '+e.message;status(message);alert(message);}finally{setBusy(false);queue(false,false);scheduleRecovery();}
}
async function exportReferenceSet(){
 if(!loaded||busy||!Object.values(refs).some(r=>r.photo))return;
 setBusy(true);
 try{
  flush();const snapshot=snapshotWorkspace(),manifest={format:PACK_FORMAT,name:'Reference set',heightCm:targetHeight,views:{}},entries={};
  for(const k of viewKeys){
   if(!refs[k].photo)continue;
   const image=await livePhotoData(refs[k]),mime=image.slice(5,image.indexOf(';')),ext=mime==='image/png'?'png':mime==='image/webp'?'webp':'jpg';
   const file=PACK_NAMES[k]+'.'+ext;
   const {photo,photoId,locks,previousPose,previousCamera,previousPlacement,stage,draftHead,dragMode,...meta}=snapshot.views[k];
   // Original raster bytes keep calibrated landmarks pixel-exact.
   const raw=atob(image.slice(image.indexOf(',')+1)),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
   if(!['image/jpeg','image/png','image/webp'].includes(mime))throw Error('Unsupported stored image type; reload the photo as JPG, PNG or WebP');
   entries[file]=bytes;manifest.views[k]={file,...meta};
  }
  entries['reference-set.json']=new TextEncoder().encode(JSON.stringify(manifest,null,2));
  download('reference-set.zip',zipSync(entries,{level:0}),'application/zip');
  status('Reference set saved · photographs, poses and camera alignment');
 }catch(e){status('Reference export failed: '+e.message);}finally{setBusy(false);scheduleRecovery();}
}
function showReferenceOverlays(){
 display='overlay';document.querySelectorAll('[data-display]').forEach(b=>b.classList.toggle('selected',b.dataset.display==='overlay'));
 const opacity=$('opacity');if(Number(opacity.value)<10||Number(opacity.value)>90)opacity.value=55;
 if(expanded)setFocusMode('split');
}
function applyReferencePresetAll(preset){
 if(!loaded||busy||!poseRig)return;
 const selected=Object.values(refs).filter(r=>r.img);
 if(!selected.length){status('Load reference photographs first');return;}
 const lockedViews=selected.filter(r=>locked(r,'pose'));
 if(!confirm('Apply '+preset+' to the mesh overlays in all '+selected.length+' loaded reference views? '+(lockedViews.length?'Unlock Pose in '+lockedViews.map(r=>titles[r.key]).join(', ')+'. ':'')+'Photos, camera, placement and character shape remain unchanged.'))return;
 const pose=preset==='rest'?zeroPose(poseRig):relaxedStandingPose(poseRig,preset);
 for(const r of selected){saveJointUndo(r);r.locks.pose=false;r.pose=pose.slice();r.fitResult=null;r.drag=null;r.dragMode=false;r.stage=null;r.depthSession=null;r.meshCacheKey=null;r.meshCache=null;updateView(r);}
 showReferenceOverlays();renderPanel();queue();status('Applied '+preset+' to all '+selected.length+' mesh overlays');
}
let referenceSetPicker=null;
function openReferenceSetPicker(preset){
 if(busy||!loaded)return;
 // Keep the picker attached to the document even when the workflow panel rerenders.
 if(!referenceSetPicker){
  const input=make('input');input.type='file';input.accept='.zip,application/zip,.json,.jpg,.jpeg,.png,.webp';input.multiple=true;input.hidden=true;document.body.append(input);referenceSetPicker=input;
 }
 referenceSetPicker.onchange=()=>{const files=Array.from(referenceSetPicker.files||[]);void importReferenceSet(files,preset).finally(()=>{referenceSetPicker.value='';});};
 referenceSetPicker.click();
}
function renderReferenceSets(panel){
 const box=make('div','card');box.append(make('h3','','Reference sets'),make('p','note','Import one ZIP or select named photos together. A set replaces the reference views, not the character. No images are uploaded.'));
 const preset=make('select');for(const [value,label] of [['t-pose','T-pose (arms horizontal)'],['a-pose','A-pose (arms lowered 45°)'],['relaxed-standing','Relaxed standing'],['rest','Base mesh rest pose']]){const o=make('option','',label);o.value=value;preset.append(o);}
 const label=make('label','','Initial pose for files without a manifest');label.append(preset);box.append(label);
 button(box,'Import reference set',()=>openReferenceSetPicker(preset.value),'primary');
 button(box,'Apply selected pose to all loaded overlays',()=>applyReferencePresetAll(preset.value)).disabled=!Object.values(refs).some(r=>r.img);
 button(box,'Export reference set ZIP',exportReferenceSet).disabled=!Object.values(refs).some(r=>r.photo);
 button(box,'Download generation brief',()=>download('reference-set-generation-brief.txt',generationBrief,'text/plain'));
 box.append(make('p','note','Name the photos front, back, side-left-facing, side-right-facing and optional top / bottom (JPG, PNG or WebP). One side is sufficient for symmetric projection. A manifest can supply exact view alignment, or normalized crown/floor anchors. Check the overlays before projection.'));
 panel.append(box);
}

function renderExport(panel){
 panel.append(make('h2','','Save and export'));
 button(panel,'Texture Projection · photo to UV',launchTextureProjection,'primary');
 renderReferenceSets(panel);
 const workspace=make('div','card');workspace.append(make('h3','','Continue later'),make('p','note','A workspace file contains the character, photos, landmarks, contours, camera alignment, poses and view settings. Keep it private if your photos are private.'));
 button(workspace,'Download workspace JSON',saveWorkspace,'primary');
 if(workspaceDownloadURL){const a=make('a','button-link','Download prepared file: '+workspaceDownloadName);a.href=workspaceDownloadURL;a.download=workspaceDownloadName;workspace.append(a);}
 workspace.append(make('p','note','On iPhone/iPad, look in Files → Downloads (iCloud Drive or On My iPhone/iPad, depending on browser settings). Automatic recovery is stored inside the browser, not as a file.'));
 button(workspace,'New workspace',newWorkspace);panel.append(workspace);
 const local=make('div','card');local.append(make('h3','','Local recovery'),make('p','note','Autosave is on by default. Edits are journaled immediately and reference photos are stored locally. Refreshing or reopening this tab restores your latest workspace. Browser data can still be cleared by the OS or browser; download a copy for a durable backup.'));
 check(local,'Automatically recover this workspace after reload',recoveryEnabled,setRecoveryEnabled);
 button(local,'Forget saved local workspace',forgetRecovery);panel.append(local);
 panel.append(make('h3','','Export character'),make('p','note','Shape-only exports intentionally exclude photographs, reference poses and camera alignment.'));
 const row=make('div','export-actions');button(row,'Send to Character Studio',sendToCharacterStudio,'primary');button(row,'Save Character Studio project + photos',saveCharacterWithPhotos);button(row,'Save shape only (no photos)',saveProject);button(row,'Export base mesh OBJ',()=>{flush();download('reference-base.obj',human.io.toObj(false),'text/plain');status('OBJ saved');});button(row,'Export six-view orthographic sheet',exportSheet);panel.append(row);
 panel.append(make('p','note','Send transfers the character and photos directly. The project + photos JSON opens in Character Studio using Open. Reference pose and camera fitting stay in Reference Studio; save the full workspace to preserve them.'));
 
}
function setTab(t){if(t!=='reconstruct'&&fineMode){fineMode=false;fineDrag=null;}if(t!==tab&&expanded)setDockOpen(true);if(t!=='calibrate')cancelHeight(refs[active]);if(t!=='camera'&&refs[active].stage&&!(t==='calibrate'&&['head','floor'].includes(refs[active].stage))){refs[active].stage=null;updateView(refs[active]);}if(t!=='pose'&&refs[active].dragMode){finishMeshDrag(refs[active]);refs[active].dragMode=false;updateView(refs[active]);}tab=t;for(const r of Object.values(refs))updateFineControls(r);updateDock();document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('selected',b.dataset.tab===t));renderPanel();updateExpanded();queue();}
let renderedTab=null;
const lockLabels={photo:'Photo',scale:'Scale',camera:'Camera',placement:'Position',pose:'Pose',shape:'Shape'};
const lockHints={photo:'Register the photo (and optionally mark known full height) before locking. Preview pan and zoom stay free.',scale:'Set a known or approximate reference height and match the mesh before locking.',camera:'Match perspective, distance and framing before locking the camera.',placement:'Set the whole character heading from the pelvis or torso. Position the figure relative to the ground; feet and head can turn separately in Pose.',pose:'Fit joints with the camera fixed, then lock the pose.',shape:'Refine body proportions, then lock the shared shape.'};
const lockTabs={photo:'calibrate',scale:'scale',camera:'camera',placement:'placement',pose:'pose',shape:'fit'};
function toggleWorkflowLock(key){
 if(!loaded||busy)return;const r=refs[active],obj=sharedLockKeys.includes(key)?sharedLocks:r.locks;const on=!obj[key];
 if(on&&key==='scale'){flush();lockedHeight=measurements.height;lastScaleShape=characterData();if(!Number.isFinite(lockedHeight))return;}
 if(!on&&key==='scale'){lockedHeight=null;lastScaleShape=null;}
 if(on&&(key==='photo'||key==='camera'))cancelHeight(r);
 if(on&&key==='shape'){fineMode=false;fineDrag=null;}
 if(on&&key==='pose'){finishMeshDrag(r);r.dragMode=false;}
 obj[key]=on;status(lockLabels[key]+(on?' locked':' unlocked'));for(const v of Object.values(refs))updateView(v);renderPanel();queue();
}
function renderWorkflowLocks(){
 const box=$('workflow-locks');if(!box)return;box.replaceChildren();const r=refs[active];box.setAttribute('aria-label','Calibration locks · '+titles[active]+' view');
 for(const key of lockOrder){const on=locked(r,key),b=button(box,lockLabels[key],()=>toggleWorkflowLock(key),on?'locked':'');b.append(make('span','lock-state',on?'Locked':'Unlocked'));b.setAttribute('aria-pressed',String(on));b.setAttribute('aria-label',(on?'Unlock ':'Lock ')+lockLabels[key]+(sharedLockKeys.includes(key)?' for all views':' for '+titles[active]+' view'));b.disabled=!loaded||busy||(key==='photo'&&!r.img);}
 $('height').disabled=!loaded||busy||sharedLocks.scale;$('match').disabled=!loaded||busy||sharedLocks.scale||sharedLocks.shape;updateDock();
}
function renderWorkflowGuide(panel){
 if(!['calibrate','scale','camera','placement','pose','fit'].includes(tab))return;if(expanded)return;const r=refs[active],next=nextUnlocked(sharedLocks,r.locks),box=make('div','workflow-guide');
 if(!r.img){box.append(make('span','','Load a reference photo to start the calibration workflow.'));}
 else if(!next){box.append(make('span','','All six stages locked. Unlock any stage above to revise it.'));}
 else {box.append(make('strong','','Next: '+lockLabels[next]+(sharedLockKeys.includes(next)?' · all views':' · '+titles[active])),make('span','',lockHints[next]));if(lockTabs[next]!==tab)button(box,'Go to '+lockLabels[next],()=>next==='camera'?setCameraMode('setup'):setTab(lockTabs[next]));else button(box,'Lock '+lockLabels[next]+' when ready',()=>toggleWorkflowLock(next));}
 panel.append(box);
}
function renderPanel(){const p=$('panel'),aside=document.querySelector('aside'),ay=renderedTab===tab?aside.scrollTop:0,y=renderedTab===tab?p.scrollTop:0,opened=renderedTab===tab?new Set([...p.querySelectorAll('details[open] summary')].map(x=>x.textContent)):new Set();renderedTab=tab;aside.dataset.section=tab;document.body.classList.toggle('manual-workflow',!isPipelineStage(tab));document.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('selected',b.dataset.tab===tab);b.setAttribute('aria-current',b.dataset.tab===tab?'step':'false');});p.replaceChildren();controlCache=[];renderWorkflowLocks();if(!loaded){p.append(make('p','note','Loading shared mesh…'));return;}if(autoShapeProposal&&autoShapeProposal.signature!==fitShapeSignature()){autoShapeProposal=null;autoShapeReport='Shape or references changed; estimate again.';}if(isPipelineStage(tab)){renderPipeline(p);renderManualTools(p);for(const d of p.querySelectorAll('details'))if(opened.has(d.querySelector('summary')?.textContent))d.open=true;p.scrollTop=y;aside.scrollTop=ay;return;}renderManualTools(p,true);renderWorkflowGuide(p);if(tab==='calibrate')renderCalibration(p);else if(tab==='scale')renderScalePanel(p);else if(tab==='camera')renderCamera(p);else if(tab==='placement')renderPlacementPanel(p);else if(tab==='pose')renderPosePanel(p);else if(tab==='fit')renderFit(p);else if(tab==='measure')renderMeasurements(p);else renderExport(p);for(const d of p.querySelectorAll('details'))if(opened.has(d.querySelector('summary')?.textContent))d.open=true;p.scrollTop=y;aside.scrollTop=ay;}
function characterData(){return {format:'character-studio-1',symmetry:linked,skin,pose:'',hairColor:null,bodyHair:defaultBodyHair(),proxies:[],layers:[],modifiers:human.modifiers.exportConfig(),...(directFitActive()?{experimentalDirectFit:human.targets.experimentalDirectFit}:{})};}
function saveProject(){if(!loaded||busy)return;try{flush();download('reference-character.json',JSON.stringify(characterData(),null,2),'application/json');status('Character shape saved · reference poses and photos excluded');}catch(e){status('Save failed: '+e.message);}}
async function livePhotoData(r){
 if(typeof r.photo==='string')return r.photo;
 // The live decoded image is the best fallback for a legacy Blob from WebKit.
 try{r.photo=await blobDataUrl(r.photo);return r.photo;}catch(e){if(!r.img?.naturalWidth)throw e;const c=make('canvas');c.width=r.img.naturalWidth;c.height=r.img.naturalHeight;c.getContext('2d').drawImage(r.img,0,0);const data=c.toDataURL('image/jpeg',.93);c.width=c.height=1;r.photo=data;return data;}
}
async function saveCharacterWithPhotos(){
 if(!loaded||busy)return;setBusy(true);
 try{flush();const data=characterData();data.referencePhotos=[];for(const r of Object.values(refs))if(r.photo)data.referencePhotos.push({name:titles[r.key]+(r.name?' · '+r.name:''),key:r.key,photo:await livePhotoData(r),angle:r.angle,flip:r.flip});
 download('reference-character-with-photos.json',JSON.stringify(data),'application/json');status('Character and reference photos saved');}
 catch(e){status('Save failed: '+e.message);}finally{setBusy(false);scheduleRecovery();}
}
async function sendProjectionToCharacter(record){
 if(!loaded||busy)throw Error('Reference Studio is busy.');
 if(autoShapeProposal)throw Error('Apply or discard the pending shape proposal first.');
 setBusy(true);status('Preparing character update…');
 try{flush();const data={format:'projection-handoff-1',savedAt:new Date().toISOString(),kind:record?'skin-shape':'shape',skin:record?.skin||null,revision:record?.revision||null,modifiers:record?null:characterData().modifiers,experimentalDirectFit:record?null:(human.targets.experimentalDirectFit||null),mesh:record?null:captureProjectionMesh(human.mesh.geometry)};const db=await openRecovery();try{await writeProjectionHandoff(db,data);}finally{db.close();}
  recoveryDirty=true;await saveRecovery(true);location.href='../?projection=1';
 }catch(e){setBusy(false);status('Transfer unavailable: '+e.message);throw e;}
}
async function sendToCharacterStudio(){
 if(!loaded||busy)return;if(autoShapeProposal){status('Apply or discard the pending shape proposal before transferring.');setTab('reconstruct');return;}
 setBusy(true);status('Transferring character and reference photos…');
 try{flush();const data=snapshotWorkspace();for(const key of viewKeys)if(data.views[key].photo)data.views[key].photo=await livePhotoData(refs[key]);const db=await openRecovery();try{await writeCharacterHandoff(db,data);}finally{db.close();}
  // Save the reference workspace too, without depending on autosave for transfer.
  recoveryDirty=true;await saveRecovery(true);location.href='../?reference=1';
 }catch(e){status('Transfer unavailable: '+e.message+' · use Export → Save Character Studio project + photos');setBusy(false);}
}
function snapshotWorkspace(){
 const views=Object.fromEntries(Object.values(refs).map(r=>[r.key,{
  photo:r.photo,roughAnatomyRegistration:!!r.roughAnatomyRegistration,photoId:photoIdentity(r),locks:{...r.locks},name:r.name,head:r.head,floor:r.floor,draftHead:r.draftHead,stage:r.stage,dx:r.dx,dy:r.dy,zoom:r.zoom,angle:r.angle,flip:r.flip,marks:{...r.marks},contours:r.contours,showContours:r.showContours,contourSelection:r.contourSelection,sceneMarks:{...r.sceneMarks},ground:normalizeGround(r.ground),camera:{...r.camera},placement:{...r.placement},previousPlacement:r.previousPlacement,viewport:{...r.viewport},pose:encodePose(poseRig,r.pose),previousPose:r.previousPose?encodePose(poseRig,r.previousPose):null,previousCamera:r.previousCamera,includeCrown:r.includeCrown,fitScale:r.fitScale,showMarkers:r.showMarkers,dragMode:r.dragMode,jointKey:r.jointKey,poseSymmetry:r.poseSymmetry,anatomical:r.anatomical
 }]));
 return {format:FORMAT,savedAt:new Date().toISOString(),character:characterData(),views,settings:{targetHeight,clothedFit,sharedLocks:{...sharedLocks},lockedHeight,active,layout,tab,workflowUI:1,cameraMode,display,expanded,dockOpen,focusMode,dockFocus,previousLayout,markerDiameter,opacity:Number($('opacity').value),guides:$('guides').checked,fitMode,filter,jointControls:$('joint-controls').open}};
}
function recoveryStatus(message){const e=$('recovery-state');if(e.textContent!==message)e.textContent=message;}
function currentRecovery(){
 const data=snapshotWorkspace();recoveryRevision=Math.max(Date.now(),recoveryRevision+1);data.recoveryRevision=recoveryRevision;return data;
}
const photoKeys=data=>JSON.stringify(viewKeys.map(k=>photoIdentity(data.views[k])));
function checkpointJournal(){
 if(!loaded||restoring||!recoveryEnabled||busy)return false;
 // The last drag target is solved at the animation frame or on page exit.
 if(inspectorDrag?.pending||Object.values(refs).some(r=>r.drag?.pending)||(dirtyMesh&&sharedLocks.scale)){recoveryJournalPending=true;return false;}
 recoveryJournalPending=false;
 try{const data=currentRecovery();writeJournal(localStorage,data);return photoKeys(data)===recoveryPhotoKeys||!Object.values(data.views).some(v=>v.photo);}
 catch(e){return false;}
}
function scheduleRecovery(){
 if(!loaded||restoring||!recoveryEnabled||busy)return;
 recoveryDirty=true;const now=Date.now();if(!recoveryFirst)recoveryFirst=now;clearTimeout(recoveryTimer);
 const journalSaved=checkpointJournal();
 recoveryStatus(journalSaved?'Saved on device':'Saving locally…');
 if(!recoveryDB){if(!journalSaved)recoveryStatus('Local save unavailable · save workspace');return;}
 // Photo changes need an immediate durable commit, not a debounced write.
 const changedPhotos=JSON.stringify(viewKeys.map(k=>photoIdentity(refs[k])))!==recoveryPhotoKeys;
 if(changedPhotos&&!recoveryWriting){void saveRecovery();return;}
 recoveryTimer=setTimeout(saveRecovery,Math.max(0,Math.min(250,1000-(now-recoveryFirst))));
}
async function saveRecovery(allowBusy=false){
 clearTimeout(recoveryTimer);
 if(!loaded||restoring||!recoveryEnabled||(busy&&!allowBusy))return;
 if(recoveryWriting){await recoveryWriting;if(recoveryDirty&&recoveryEnabled&&!restoring&&(!busy||allowBusy))return saveRecovery(allowBusy);return;}
 if(!recoveryDirty)return;
 recoveryDirty=false;recoveryFirst=0;
 const task=(async()=>{
  let journalSaved=false;
  try{
   if(dirtyMesh&&sharedLocks.scale&&!contextLost)flush();applyInspectorDrag();for(const r of Object.values(refs))applyMeshDrag(r);
   const data=currentRecovery();try{writeJournal(localStorage,data);journalSaved=photoKeys(data)===recoveryPhotoKeys||!Object.values(data.views).some(v=>v.photo);}catch{}
   if(recoveryDB){await writeRecovery(recoveryDB,data);recoveryPhotoKeys=photoKeys(data);if(recoveryEnabled&&!recoveryDirty)recoveryStatus(contextLost?'Graphics paused · saved on device':'Saved on device');}
   else if(recoveryEnabled)recoveryStatus(journalSaved?'Saved on device':'Local save unavailable · save workspace');
  }catch(e){console.error(e);if(recoveryEnabled)recoveryStatus(journalSaved?'Saved on device · backup unavailable':'Autosave unavailable · save workspace');}
 })();
 recoveryWriting=task;
 try{await task;}finally{if(recoveryWriting===task)recoveryWriting=null;if(recoveryDirty&&recoveryEnabled&&!restoring&&!busy)scheduleRecovery();}
}
function checkpointOnExit(){
 if(!loaded||restoring||!recoveryEnabled||busy||(!recoveryDirty&&!recoveryJournalPending&&!inspectorDrag?.pending&&!Object.values(refs).some(r=>r.drag?.pending)))return;
 // No async transaction is required to persist the most recent edits.
 // Existing photos were committed separately before the user could edit.
 try{if(dirtyMesh&&sharedLocks.scale&&!contextLost)flush();applyInspectorDrag();for(const r of Object.values(refs))applyMeshDrag(r);checkpointJournal();}catch(e){console.error(e);}
 void saveRecovery();
}
async function setRecoveryEnabled(v){
 recoveryEnabled=!!v;try{localStorage.setItem('reference-studio-autosave-v2',v?'on':'off');}catch{}
 if(!v){
  clearTimeout(recoveryTimer);recoveryDirty=false;
  try{clearJournal(localStorage);}catch{}
  if(recoveryWriting)await recoveryWriting;
  if(recoveryDB){try{await clearRecovery(recoveryDB);recoveryPhotoKeys=null;}catch(e){recoveryStatus('Could not clear local recovery');return;}}
  recoveryStatus('Autosave off');
 }else {try{if(!recoveryDB)recoveryDB=await openRecovery();}catch(e){console.error(e);}scheduleRecovery();await saveRecovery();}
 if(tab==='export')renderPanel();
}
async function forgetRecovery(){if(!confirm('Delete the automatic recovery copy from this device and turn autosave off? The open workspace and downloaded files will not be changed.'))return;await setRecoveryEnabled(false);status('Automatic recovery disabled');}
async function newWorkspace(){
 if(!loaded||busy)return;
 if(!confirm('Start a new workspace? This clears all reference photos, landmarks, camera alignment, poses, body shape and locks, and replaces the local recovery copy. Cancel and save first if you want to keep this workspace. Downloaded files are not affected.'))return;
 setBusy(true);restoring=true;clearTimeout(recoveryTimer);recoveryDirty=false;recoveryFirst=0;
 try{
  if(recoveryWriting)await recoveryWriting;
  if(recoveryDB)await clearRecovery(recoveryDB);
  try{clearJournal(localStorage);}catch{}recoveryPhotoKeys=null;
  if(workspaceDownloadURL){URL.revokeObjectURL(workspaceDownloadURL);workspaceDownloadURL=null;workspaceDownloadName=null;}
  for(const r of Object.values(refs)){if(r.img)r.img.src='';Object.assign(r,newReferenceState(r.key),{depthSession:null,meshCacheKey:null,meshCache:null});}
  sharedLocks=normalizeLocks(null,sharedLockKeys);lockedHeight=null;lastScaleShape=null;
  targetHeight=170;$('height').value=targetHeight;skin=ALIGNED_SKIN;linked=true;
  clearFineHistory();fineMode=false;anatomyUndo=null;anatomyReport='';clothedFit=true;human.targets.experimentalDirectFit=null;directFitReport='';faceFitUndo=null;faceFitReport='';human.modifiers.reset();human.modifiers.children['macrodetails/Gender'].setValue(0);dirtyMesh=true;
  autoShapeProposal=null;autoShapeUndo=null;autoShapeReport='';active='front';display='overlay';tab='references';cameraMode='setup';lastLandmark={};markerDiameter=30;fitMode='quick';filter='';
  inspectorKey=null;inspectorDrag=null;inspectorHistory=[];inspectorAxis='world';inspectorChanged=false;
  $('opacity').value=55;$('guides').checked=true;$('joint-controls').open=false;
  expanded=expanded||phoneWorkspace();dockFocus='split';focusMode='split';dockOpen=true;previousLayout='all';moveWorkflowPanel();
  document.querySelectorAll('[data-display]').forEach(b=>b.classList.toggle('selected',b.dataset.display===display));
  document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('selected',b.dataset.tab===tab));
  renderedTab=null;setLayout(expanded||phoneWorkspace()?'front':'all');setActive('front');flush();for(const r of Object.values(refs))updateView(r);
  $('panel').scrollTop=0;status('New workspace · load a photo');recoveryStatus(recoveryEnabled?'New workspace':'Autosave off');
 }catch(e){console.error(e);status('New workspace failed: '+e.message);}
 finally{restoring=false;setBusy(false);updateExpanded();queue();if(recoveryEnabled){recoveryDirty=true;await saveRecovery();}}
}
let workspaceDownloadURL=null,workspaceDownloadName=null;
function prepareWorkspaceDownload(data){
 if(workspaceDownloadURL)URL.revokeObjectURL(workspaceDownloadURL);
 workspaceDownloadName='reference-workspace-'+new Date().toISOString().replace(/[:.]/g,'-').slice(0,19)+'.json';
 workspaceDownloadURL=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
 const a=make('a');a.href=workspaceDownloadURL;a.download=workspaceDownloadName;document.body.append(a);a.click();a.remove();
 status('Workspace file prepared · check Files → Downloads, or Export → Download prepared file');
 recoveryStatus('Workspace file ready');
}
async function saveWorkspace(){
 if(!loaded||busy)return;setBusy(true);status('Preparing workspace file…');
 try{flush();const data=snapshotWorkspace();for(const key of viewKeys)if(data.views[key].photo&&typeof data.views[key].photo!=='string')data.views[key].photo=await livePhotoData(refs[key]);
 prepareWorkspaceDownload(data);
 }catch(e){status('Workspace export failed: '+e.message);}finally{setBusy(false);scheduleRecovery();}
}
function cameraState(v){const d=defaultCamera();return {yaw:finite(v?.yaw,d.yaw,...cameraLimits.yaw),pitch:finite(v?.pitch,d.pitch,...cameraLimits.pitch),roll:finite(v?.roll,d.roll,...cameraLimits.roll),zoom:finite(v?.zoom,1,...cameraLimits.zoom),dx:finite(v?.dx,0),dy:finite(v?.dy,0),projection:v?.projection==='perspective'?'perspective':'orthographic',distance:finite(v?.distance,35,...cameraLimits.distance),physical:v?.physical===true,shiftX:finite(v?.shiftX,0,...cameraLimits.shiftX),shiftY:finite(v?.shiftY,0,...cameraLimits.shiftY)};}
async function prepareViews(data){
 // Decode everything before mutating the currently open project.
 const result={};for(const key of viewKeys){
  const v=data.views[key]||{};let photo=null,img=null;if(v.photo){try{photo=await blobDataUrl(v.photo);img=await decodeImage(photo);}catch(e){if(typeof v.photo==='string')throw e;img=await decodeImage(v.photo);const c=make('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;c.getContext('2d').drawImage(img,0,0);photo=c.toDataURL('image/jpeg',.93);c.width=c.height=1;}}
  if(img&&(img.naturalWidth>2400||img.naturalHeight>2400))throw Error('Embedded photo is larger than the supported working image');
  const point=p=>{const q=normalizePoint(p);return img&&q&&q.x>=0&&q.y>=0&&q.x<=img.width&&q.y<=img.height?q:null;};
  const marksOut={};for(const [k] of marks){const q=point(v.marks?.[k]);if(q)marksOut[k]=q;}
  const sceneMarks={};for(const k of sceneKeys){const q=point(v.sceneMarks?.[k]);if(q)sceneMarks[k]=q;}
  const stage=img&&((parseContourStage(v.stage))||['head','floor',...marks.map(m=>m[0]),...sceneKeys.map(k=>'scene:'+k)].includes(v.stage))?v.stage:null;
  result[key]={photo,img,roughAnatomyRegistration:v.roughAnatomyRegistration===true,photoId:photo?photoIdentity(v):null,locks:normalizeLocks(v.locks,viewLockKeys),name:typeof v.name==='string'?v.name.slice(0,256):'',head:verticalReference(key)?null:point(v.head),floor:verticalReference(key)?null:point(v.floor),draftHead:verticalReference(key)?null:point(v.draftHead),stage,marks:marksOut,contours:normalizeContours(v.contours,point),showContours:v.showContours!==false,contourSelection:null,sceneMarks,ground:normalizeGround(v.ground),dx:finite(v.dx,0),dy:finite(v.dy,0),zoom:finite(v.zoom,1,.1,10),angle:finite(v.angle,0,-180,180),flip:!!v.flip,camera:cameraState(v.camera),placement:normalizePlacement(v.placement),previousPlacement:v.previousPlacement?normalizePlacement(v.previousPlacement):null,viewport:{zoom:finite(v.viewport?.zoom,1,MIN_ZOOM,MAX_ZOOM),dx:finite(v.viewport?.dx,0),dy:finite(v.viewport?.dy,0)},pose:v.pose,previousPose:v.previousPose,previousCamera:v.previousCamera?cameraState(v.previousCamera):null,includeCrown:v.includeCrown!==false,fitScale:v.fitScale!==false,showMarkers:v.showMarkers!==false,dragMode:!!v.dragMode,poseSymmetry:!!v.poseSymmetry,anatomical:v.anatomical!==false,jointKey:isDraggable(typeof v.jointKey==='string'?v.jointKey:'')?v.jointKey:'',drag:null,fitResult:null,meshCacheKey:null};
 }
 return result;
}
function applyCharacter(shape,flushNow=true){
 clearFineHistory();fineMode=false;
 human.targets.experimentalDirectFit=normalizeDirectFit(shape.experimentalDirectFit);
 const children=human.modifiers.children,entries=Object.entries(shape.modifiers).filter(([k,v])=>Object.hasOwn(children,k)&&Number.isFinite(v));
 if(!entries.length)throw Error('No compatible shape modifiers in this file');
 human.modifiers.reset();
 // Ethnicity is a coupled three-value factor. Restore all three together
 // rather than repeatedly renormalizing the other two as each is loaded.
 const ancestry=['macrodetails/African','macrodetails/Asian','macrodetails/Caucasian'];
 const allAncestry=ancestry.every(k=>Number.isFinite(shape.modifiers[k]));
 if(allAncestry){
  const values=ancestry.map(k=>finite(shape.modifiers[k],1/3,0,1)),sum=values.reduce((a,b)=>a+b,0);
  const f=human.factors,old=f.blockEthnicUpdates;f.blockEthnicUpdates=true;
  try{ancestry.forEach((k,i)=>children[k].setValue(sum>0?values[i]/sum:1/3));}finally{f.blockEthnicUpdates=old;}
 }
 for(const [k,v] of entries){if(allAncestry&&ancestry.includes(k))continue;const m=children[k];m.setValue(Math.max(m.min,Math.min(m.max,v)));}
 linked=shape.symmetry!==false;skin=(shape.skin===ALIGNED_SKIN||resources.skins.includes(shape.skin))?shape.skin:ALIGNED_SKIN;
 dirtyMesh=true;if(flushNow)flush();
 return entries.length;
}
async function restoreWorkspace(data,prepared){
 autoShapeProposal=null;autoShapeUndo=null;autoShapeReport='';directFitReport='';faceFitUndo=null;faceFitReport='';const settings=data.settings||{};clothedFit=settings.clothedFit!==false;anatomyReport='';anatomyUndo=null;sharedLocks=normalizeLocks(null,sharedLockKeys);lockedHeight=null;lastScaleShape=null;targetHeight=finite(settings.targetHeight,170,100,230);$('height').value=targetHeight;
 applyCharacter(data.character);
 sharedLocks=normalizeLocks(settings.sharedLocks,sharedLockKeys);if(sharedLocks.scale){lockedHeight=Number.isFinite(settings.lockedHeight)?settings.lockedHeight:measurements.height;lastScaleShape=characterData();}
 for(const key of viewKeys){const v=prepared[key];Object.assign(refs[key],v,{pose:decodePose(poseRig,v.pose),previousPose:v.previousPose?decodePose(poseRig,v.previousPose):null});if(refs[key].locks.pose)refs[key].dragMode=false;}
 active=viewKeys.includes(settings.active)?settings.active:'front';display=['overlay','model','photo'].includes(settings.display)?settings.display:'overlay';tab=restoreStage(settings);cameraMode=['landmarks','contours'].includes(settings.cameraMode)?settings.cameraMode:'setup';markerDiameter=finite(settings.markerDiameter,30,18,48);$('opacity').value=finite(settings.opacity,55,0,100);$('guides').checked=settings.guides!==false;fitMode=settings.fitMode==='all'?'all':'quick';filter=typeof settings.filter==='string'?settings.filter.slice(0,100):'';
 expanded=!!settings.expanded||phoneWorkspace();focusMode=['preview','split','controls'].includes(settings.focusMode)?settings.focusMode:settings.dockOpen===false?'preview':'split';dockFocus=settings.dockFocus==='controls'?'controls':'split';if(refs[active].stage&&focusMode==='controls')focusMode='preview';dockOpen=focusMode!=='preview';previousLayout=['all',...viewKeys].includes(settings.previousLayout)?settings.previousLayout:'all';
 moveWorkflowPanel();
 document.querySelectorAll('[data-display]').forEach(b=>b.classList.toggle('selected',b.dataset.display===display));document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('selected',b.dataset.tab===tab));
 setLayout(expanded?active:['all',...viewKeys].includes(settings.layout)?settings.layout:active);setActive(active);$('joint-controls').open=!!settings.jointControls;
 for(const r of Object.values(refs))updateView(r);renderPanel();queue(false,false);
}
async function openProject(file){
 if(!file||!loaded||busy)return;setBusy(true);status('Opening project…');restoring=true;
 try{const parsed=parseProject(JSON.parse(await file.text()));
  if(parsed.workspace){const prepared=await prepareViews(parsed.data);await restoreWorkspace(parsed.data,prepared);if(workspaceDownloadURL){URL.revokeObjectURL(workspaceDownloadURL);workspaceDownloadURL=null;workspaceDownloadName=null;}status('Workspace opened · photos, poses and alignment restored');}
  else{if(sharedLocks.shape||sharedLocks.scale){status('Unlock Shape and Scale before importing a replacement shape');return;}if(parsed.shape.proxies?.length&&!confirm('Only the body shape will be imported, not clothing or attachments. Continue?'))return;const count=applyCharacter(parsed.shape);status('Shape opened · '+count+' modifiers; existing reference views retained');setTab('fit');}
  recoveryStatus(parsed.workspace?'Workspace opened':'Shape opened');
 }catch(e){console.error(e);status('Open failed: '+e.message);recoveryStatus('Open failed: '+e.message);}
 finally{restoring=false;recoveryDirty=true;await saveRecovery(true);setBusy(false);renderPanel();queue(false,false);}
}
async function initRecovery(){
 // v0.25 opts into improved automatic recovery by default, including devices
 // where the older autosave had been disabled. Users can still opt out.
 try{recoveryEnabled=localStorage.getItem('reference-studio-autosave-v2')!=='off';}catch{}
 if(!recoveryEnabled){recoveryStatus('Autosave off');return;}
 let base=null,journal=null;
 try{recoveryDB=await openRecovery();base=await readRecovery(recoveryDB);if(base)recoveryPhotoKeys=photoKeys(base);}catch(e){console.error(e);}
 try{journal=readJournal(localStorage);}catch(e){console.error(e);}
 try{
  const data=mergeRecovery(base,journal);recoveryRevision=Math.max(base?.recoveryRevision||0,journal?.recoveryRevision||0);
  if(data){const parsed=parseProject(data);if(!parsed.workspace)throw Error('Invalid recovery copy');const prepared=await prepareViews(data);await restoreWorkspace(data,prepared);status('Recovered previous workspace');recoveryStatus('Recovered from device');}
  else recoveryStatus(recoveryDB?'Autosave ready':'Local photo recovery unavailable');
 }catch(e){console.error(e);recoveryStatus('Recovery unavailable · save workspace');}
}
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
 if(!loaded||busy||sharedLocks.scale||sharedLocks.shape||directFitActive()){status('Unlock Scale and Shape or remove direct fit to match height');return;}const value=heightValue();if(value===null){status('Enter 100–230 cm');return;}targetHeight=value;setBusy(true);status('Matching height…');await new Promise(r=>setTimeout(r,25));
 try{const m=human.modifiers.children['macrodetails-height/Height'];let lo=m.min,hi=m.max,best=m.getValue(),error=Infinity;
  for(let i=0;i<16;i++){const v=i===0?lo:i===1?hi:(lo+hi)/2;m.setValue(v);human.targets.lastBake=0;human.onBeforeRender();calcBounds();const diff=measurements.height-targetHeight;if(Math.abs(diff)<error){error=Math.abs(diff);best=v;}if(i>=2){if(diff<0)lo=v;else hi=v;if(error<.06)break;}await new Promise(r=>setTimeout(r,0));}
  m.setValue(best);dirtyMesh=true;flush();status(error<.15?'Height matched':'Closest available height');
 }catch(e){console.error(e);status('Height fitting failed');}finally{setBusy(false);queue();}}
const phoneWorkspace=()=>matchMedia('(max-width:600px) and (orientation:portrait)').matches;
function initUI(){
 makeViews();$('texture-projection').onclick=launchTextureProjection;$('send-character').onclick=e=>{e.preventDefault();sendToCharacterStudio();};
 $('dock-stage').onchange=()=>{const t=$('dock-stage').value;setDockOpen(true);if(t==='camera'&&tab!=='camera')setCameraMode('setup');else setTab(t);};
 $('dock-lock').onclick=()=>{const key=dockStages.find(x=>x[0]===tab)?.[2];if(key)toggleWorkflowLock(key);};
 $('dock-next').onclick=()=>{const next=nextStage(tab);if(next){setDockOpen(true);setTab(next);}};
 for(const k of ['preview','split','controls'])$('focus-'+k).onclick=()=>{setFocusMode(k);updateExpanded();scheduleRecovery();};
 $('focus-exit').onclick=()=>toggleExpanded(refs[active]);
 $('new-workspace').onclick=newWorkspace;$('new-expanded').onclick=newWorkspace;
 $('open-expanded').onclick=()=>$('project').click();
 $('expanded-landmark').onchange=e=>{const k=e.target.value;if(!k)return;const r=refs[active];setCameraMode('landmarks');lastLandmark[r.key]=k;r.stage=k;updateView(r);renderPanel();collapseForMark();queue();};
 $('expanded-cancel').onclick=()=>{const r=refs[active];if(r.stage==='head'||r.stage==='floor')cancelHeight(r);else r.stage=null;setDockOpen(true);updateView(r);renderPanel();queue();};
 $('expanded-pose-fit').onclick=()=>{const r=refs[active];setTab('pose');r.stage=null;fitReferencePose(r,locked(r,'camera'));updateView(r);};
 $('expanded-fit').onclick=()=>{const r=refs[active];setCameraMode('landmarks');r.stage=null;fitReferenceCamera(r);updateView(r);};
 installInspector();
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(!$('pose-inspector').hidden)closeInspector();else if(expanded)toggleExpanded(refs[active]);}});
 window.addEventListener('resize',()=>queue(false,false));
 document.addEventListener('visibilitychange',()=>{if(document.hidden)checkpointOnExit();else queue(false,false);});
 window.addEventListener('pagehide',checkpointOnExit);
 window.addEventListener('beforeunload',checkpointOnExit);
 document.addEventListener('change',()=>scheduleRecovery());
 $('joint-controls').addEventListener('toggle',()=>scheduleRecovery());
 document.querySelectorAll('[data-layout]').forEach(b=>b.onclick=()=>setLayout(b.dataset.layout));document.querySelectorAll('[data-display]').forEach(b=>b.onclick=()=>{display=b.dataset.display;document.querySelectorAll('[data-display]').forEach(x=>x.classList.toggle('selected',x===b));queue();});document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>setTab(b.dataset.tab));
 $('opacity').oninput=()=>queue();$('guides').onchange=()=>queue();$('height').onchange=()=>{if(!loaded||sharedLocks.scale){$('height').value=targetHeight;return;}const v=heightValue();if(v===null){$('height').value=targetHeight;status('Height must be 100–230 cm');return;}targetHeight=v;for(const r of Object.values(refs))r.fitResult=null;calcBounds();queue();};
 $('match').onclick=matchHeight;$('save').onclick=saveWorkspace;$('save-expanded').onclick=saveWorkspace;$('open').onclick=()=>$('project').click();$('project').onchange=()=>{const f=$('project').files[0];$('project').value='';openProject(f);};
 $('retry').onclick=()=>location.reload();renderPanel();
}
async function start(){
 initUI();scene=new THREE.Scene();camera=new THREE.OrthographicCamera(-5,5,6,-6,.1,200);perspectiveCamera=new THREE.PerspectiveCamera(45,W/H,.1,300);scene.add(new THREE.HemisphereLight(0xffffff,0x7b8491,.78));for(const [x,y,z,int] of [[12,18,25,.64],[-18,8,-10,.38],[0,20,-18,.42]]){const l=new THREE.DirectionalLight(0xffffff,int);l.position.set(x,y,z);scene.add(l);}
 renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});renderer.setSize(W,H,false);renderer.setClearColor(0x000000,0);
 renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();contextLost=true;recoveryStatus('Graphics paused · workspace retained');saveRecovery();});
 renderer.domElement.addEventListener('webglcontextrestored',()=>{contextLost=false;meshRevision++;for(const r of Object.values(refs))r.meshCacheKey=null;recoveryStatus('Graphics restored');queue(false,false);});
 human=new Human({...resources,baseUrl:'../data/'});scene.add(human);await human.loadModel();textureMirrorMap=buildMirrorMap(human.mesh.geometry.vertices,nativeFaces(human.mesh));const old=human.mesh.material.materials[0];human.mesh.material.materials[0]=new THREE.MeshPhongMaterial({color:0xb5c8ce,shininess:12,skinning:true,side:THREE.DoubleSide});human.mesh.material.materials[0].name=old.name;human.setPose();body=getBodyIndices(human.mesh.geometry);human.mesh.geometry.computeBoundingBox();calcBounds(false);meshRender('front');
 $('loading-title').textContent='Loading morph library';await human.loadTargets('../data/targets/targets.runs.bin');human.modifiers.reset();human.modifiers.children['macrodetails/Gender'].setValue(0);catalog=buildModifierCatalog(human.modifiers.children);pairs=buildSymmetryPairs(human.modifiers.children);loaded=true;dirtyMesh=true;setBusy(true);status('Ready');flush();$('loading-title').textContent='Checking local recovery';await initRecovery();if(phoneWorkspace()&&!expanded)toggleExpanded(refs[active]);restoring=false;$('loading').hidden=true;setBusy(false);for(const r of Object.values(refs))updateView(r);renderPanel();updateExpanded();queue(false,false);
}
start().catch(e=>{console.error(e);$('loading-title').textContent='Unable to start: '+e.message;$('loading').querySelector('.spinner').hidden=true;$('retry').hidden=false;status('Loading failed');});



