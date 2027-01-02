import {pngDimensions} from './skin-png.mjs';
import {skinSlug,versionedSkinName} from './projection-skin-slot.mjs';
import {checkedProjectionMesh,projectionMeshComparison,correctionForMesh,meshToleranceCm} from './projection-mesh.mjs';
import {checkedDirectFit,sameDirectFit,projectionGeometry,geometryFromSkin} from './projection-geometry.mjs';
import {snapshotVertices,meshDisplacement} from './reference/shape-fit.mjs';
import {STRESS_POSES,stressSnapshot,restoreStress,applyStress,stressClips} from './stress-poses.mjs';
import {captureStressGeometry,inspectStress} from './stress-check.js';
import {setupReferenceComparison} from './reference-comparison.js';
import {FORMAT as REFERENCE_FORMAT,openRecovery as openReferenceRecovery,readCharacterHandoff,clearCharacterHandoff,readProjectionHandoff,clearProjectionHandoff,shapeDifferences} from './reference/workspace-storage.js';
import {readReferenceProfiles} from './reference-material.mjs';
import faceData from './face-pose-units.json';
import {FaceExpressionRig,presets as expressionPresets,weights as faceWeights,scaledPreset,setWeight,expressionGroup,rotations as faceRotations} from './face-expressions.mjs';
const faceUnits=faceData.units;
import {normalizeMaterial,isNativeEye} from './material-core.mjs';
import {applyMaterials,restoreMaterials,materialInfo,setFinish} from './material-editor.js';
import {setupPhoneLayout} from './phone-layout.js';
import * as THREE from 'three';
import {exportAssembledGLB} from './assembled-glb.js';
import { Human } from '../src/js/human/human.js';
import resources from 'makehuman-data/public/data/resources.json';
import {buildModifierCatalog,groupModifiers,categoryLabel} from './modifier-catalog.js';
import {groups as measureGroups,getBodyIndices,measureMesh,metric,imperial,heightImperial} from './measurements.js';
import {estimateProfile,profileDisplay,profileNote} from './character-profile.js';
import {estimateClothing} from './clothing-sizes.mjs';
import {renderClothingReadout,updateClothingReadouts} from './clothing-readout.js';
import {hairSwatches,validHairColor,recolorHair} from './hair-color.js';
import {HairSelectionView} from './hair-selection-view.js';
import {topology,normalizeStructure} from './hair-selection.mjs';
import {HAIR_HANDOFF,HAIR_SOURCE,normalizeParametricHair,normalizeHairRecipe,createScalp,createHairMesh,disposeHair} from './parametric-hair.js';
import {HairFitter,hairDefaults,sanitizeHair,normalizeHairSettings,styleHairMaterials,newHairEdit,hairRegionVertex} from './hair-fit.js';
import {estimateBraSize,sisterSizes} from './bra-sizing.js';
import {chestMetrics,chestGeometry,chestStages,chestEntries,sampleSliderRange,rangeKeys} from './chest-workspace.mjs';
import {replaceSkinPNG,AssetLibrary,readAssetFiles,inspectFiles,inspectMaterialFiles,libraryKey,recordId,LocalProxy,localSkinMaterial} from './asset-library.js';
import {catalogName,sortedAssets,loadCatalogPrefs,CATALOG_PREFS} from './asset-catalog.js';
import {importedThumbnail} from './asset-thumbnails.js';
import {steps as buildSteps,stepEntries,stepFor,measurementDelta} from './build-workflow.js';
import {LayerFitter,normalizeLayerState,defaults as layerDefaults} from './layer-stack.js';
import {buildSymmetryPairs,applySymmetricModifier} from './symmetry.js';
import {panDelta} from './preview-navigation.js';
import {ORIGINAL_SKIN as originalFemaleSkin,ALIGNED_SKIN as alignedFemaleSkin} from './skin-alignment.mjs';
import {projectName as cleanProjectName,projectFilename,readRecovery,writeRecovery,clearRecovery} from './project-recovery.js';
import {skinRegions,toneControls,defaultGrade,defaultSkinTone,normalizeSkinTone,hasGrade} from './skin-tone.js';
import {BodyHairPainter,hairRegions,defaultBodyHair,normalizeBodyHair} from './body-hair.js';

const $ = id => document.getElementById(id);
const make = (tag, cls, text) => { const e=document.createElement(tag); if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e; };
const title = s => String(s).replace(/\.json$/,'').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
const categories=[['build','Build'],['all','All sliders'],['Macro modelling','Body'],['Face','Face'],['expressions','Expressions'],['Torso','Torso'],['chest','Chest & bust'],['Back','Back & shoulders'],['Arms and Legs','Limbs'],['Gender','Details'],['dimensions','Dimensions'],['appearance','Appearance'],['materials','Materials'],['library','Assets'],['layers','Layers'],['pose','Pose'],['stress','Stress tests'],['measurements','Measure']];
let modifierCatalog=[],symmetryPairs=new Map(),symmetryEnabled=true;
let navigationMode='orbit';
const skinChoices=[alignedFemaleSkin,...resources.skins.filter(p=>p!==alignedFemaleSkin)];
let human, renderer, scene, camera, current='build', loaded=false, busy=false, skin=alignedFemaleSkin, pose='', focus='body', theta=0, phi=0, radius=40, cx=0, cy=10, cz=0, bodyHeight=16, centerY=10, activeControls=[];
const assets = resources.proxies.filter(p=>!p.startsWith('genitals/'));
const library=new AssetLibrary();let libraryError='',importReport=null,libraryFilter='',libraryMode='installed';
let catalogPrefs={sort:'category',aliases:{}},libraryCategory='',thumbnailObserver=null,thumbnailQueue=[],thumbnailRunning=false;
const thumbnailCache=new Map();
try{catalogPrefs=loadCatalogPrefs(localStorage);}catch{}
function saveCatalogPrefs(){try{localStorage.setItem(CATALOG_PREFS,JSON.stringify(catalogPrefs));}catch(e){status('Catalog preferences could not be saved','error');}}
const essentials=new Set(assets.filter(k=>/^(eyes|eyebrows|eyelashes|teeth|tongue)\//.test(k)&&/Low-Poly|eyebrow010|eyelashes01|Teeth_Base|tongue01/.test(k)||/male_casualsuit01|female_casualsuit01|female_top_01|ShortJeans|Tightjeans|shoes01|shoes02|Tank_Top_01|short01|bob02|long01|ponytail01|afro01|glasses/.test(k)));
const assetRecord=k=>library.records.get(recordId(k));
const assetName=k=>assetRecord(k)?.name||(Object.hasOwn(catalogPrefs.aliases,k)?catalogPrefs.aliases[k]:'')||title(k.split('/')[1]);
function stopThumbnailObserver(){thumbnailObserver?.disconnect();thumbnailObserver=null;thumbnailQueue=[];}
async function workThumbnails(){
 if(thumbnailRunning)return;thumbnailRunning=true;
 try{while(thumbnailQueue.length){const {a,img}=thumbnailQueue.shift();if(!img.isConnected)continue;
  try{let src=thumbnailCache.get(a.key);if(!src){src=await importedThumbnail(await library.get(a.record.id));if(src){thumbnailCache.set(a.key,src);if(thumbnailCache.size>160)thumbnailCache.delete(thumbnailCache.keys().next().value);}}if(src&&img.isConnected)img.src=src;}catch{}
  await new Promise(r=>setTimeout(r,0));
 }}finally{thumbnailRunning=false;}
}
function assetThumbnail(a){
 const frame=make('div','asset-thumb'),img=make('img');img.alt='';img.decoding='async';img.loading='lazy';
 frame.append(make('span','asset-thumb-placeholder',a.category==='Skin'?'Skin':a.category),img);
 img.onload=()=>frame.classList.add('has-image');img.onerror=()=>frame.classList.remove('has-image');
 if(!a.record){const p=proxy(a.key);if(p)img.src='./data/proxies/'+p.thumbnail;}
 else if(thumbnailCache.has(a.key))img.src=thumbnailCache.get(a.key);
 else{if(!thumbnailObserver)thumbnailObserver=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){thumbnailObserver?.unobserve(e.target);const data=e.target._thumbnail;thumbnailQueue.push(data);}workThumbnails();},{root:document.getElementById('panel'),rootMargin:'140px'});frame._thumbnail={a,img};thumbnailObserver.observe(frame);}
 return frame;
}
function renameAsset(a){
 const dialog=$('asset-name-dialog'),input=$('asset-name-input'),form=$('asset-name-form');input.value=a.label;
 $('asset-name-original').textContent='Original name: '+a.original;
 $('asset-name-reset').onclick=()=>{input.value=a.original;input.focus();};
 $('asset-name-cancel').onclick=()=>dialog.close();
 form.onsubmit=e=>{e.preventDefault();const name=catalogName(input.value);if(!name)return;dialog.close();action(async()=>{if(a.record){await library.rename(a.record.id,name);const p=proxy(a.key);if(p)p.name=name;}else{if(name===a.original)delete catalogPrefs.aliases[a.key];else catalogPrefs.aliases[a.key]=name;saveCatalogPrefs();}},'Asset renamed');};
 dialog.showModal();input.focus();input.select();
}
const isHair=k=>k.startsWith('hair/')||assetRecord(k)?.category==='Hair';
const isClothing=k=>k.startsWith('clothes/')&&!/glasses|fedora|helmet|hat/i.test(k)||['Clothing / accessories','Footwear'].includes(assetRecord(k)?.category);
const validAsset=k=>assets.includes(k)||!!assetRecord(k)&&assetRecord(k).kind==='attachment';
const isImportedSkin=k=>assetRecord(k)?.kind==='skin';
const validSkin=k=>skinChoices.includes(k)||isImportedSkin(k);
let layerEntries=[],layerDirty=true,lastLayerBake,layerTimer=0,buildStep=0,lastImpact=null;
const layerFitter=new LayerFitter();
let parametricHair=null,generatedRecipe=null,generatedBake=null,generatedScalp=null;
const hairFitter=new HairFitter();let hairSettings=new Map(),hairFitTimer=0;
function refreshGeneratedHair(){
 if(!human?.mesh)return;
 if(!parametricHair?.visible){if(human.parametricHairMesh)human.parametricHairMesh.visible=false;return;}
 const bake=human.targets.lastmorphTargetInfluences;
 if(human.parametricHairMesh&&generatedRecipe===parametricHair.recipe&&generatedBake===bake){human.parametricHairMesh.visible=true;return;}
 try{
  if(generatedBake!==bake||!generatedScalp)generatedScalp=createScalp(human.mesh.geometry);
  const next=createHairMesh(generatedScalp,parametricHair.recipe,human).mesh;
  disposeHair(human.parametricHairMesh);human.add(next);human.parametricHairMesh=next;generatedRecipe=parametricHair.recipe;generatedBake=bake;human.updateMatrixWorld(true);
 }catch(e){console.error('Generated hair:',e);status('Generated hair: '+e.message,'error');}
}
function launchHairStudio(){
 if(!loaded||busy)return;
 try{sessionStorage.setItem(HAIR_SOURCE,JSON.stringify(projectSnapshot()));}catch(e){status('Could not transfer character to Hair Studio','error');return;}
 saveRecovery();location.href='./groom/?current=1';
}
function generatedHairControls(parent){
 const section=make('section','body-overview');section.append(make('h2','','Hair Studio'));
 const launch=make('button','primary',parametricHair?'Edit parametric hairstyle':'Open Hair Studio');launch.onclick=launchHairStudio;section.append(launch);
 if(parametricHair){
  section.append(make('p','preview-note',parametricHair.recipe.name+(parametricHair.visible?' · generated hair active':' · hidden')));
  const buttons=make('div','local-hair-actions'),toggleHair=make('button','subtle',parametricHair.visible?'Hide generated hair':'Show generated hair'),remove=make('button','subtle','Remove recipe');
  toggleHair.onclick=()=>action(async()=>{parametricHair.visible=!parametricHair.visible;if(parametricHair.visible)for(const p of activeHair())await toggle(p.key,false);layerDirty=true;},'Generated hair visibility updated');
  remove.onclick=()=>{if(confirm('Remove this generated hairstyle from the character?'))action(async()=>{parametricHair=null;disposeHair(human.parametricHairMesh);human.parametricHairMesh=null;generatedRecipe=null;layerDirty=true;},'Generated hairstyle removed');};
  buttons.append(toggleHair,remove);section.append(buttons);
 }
 section.append(make('p','preview-note','Create hair from scalp coverage, part, guide curves and strand parameters. No imported hairstyle required.'));
 const input=make('input');input.type='file';input.accept='.json,application/json';input.hidden=true;const open=make('button','subtle','Import hair recipe');open.onclick=()=>input.click();
 input.onchange=()=>{const f=input.files[0];if(!f)return;action(async()=>{const j=JSON.parse(await f.text());if(j.format!=='parametric-hair-1')throw Error('Not a Hair Studio recipe');for(const p of activeHair())await toggle(p.key,false);parametricHair={visible:true,recipe:normalizeHairRecipe(j)};layerDirty=true;},'Generated hairstyle imported');};section.append(open,input);parent.append(section);
}
function hairSetting(key){if(!hairSettings.has(key))hairSettings.set(key,hairDefaults());return hairSettings.get(key);}
function hairStat(key){const r=hairFitter.results.get(key);return !hairSetting(key).fit?'Automatic clearance off':r?r.adjusted.toLocaleString()+' vertices corrected · max '+r.maxMM.toFixed(1)+' mm'+(r.remaining?' · '+r.remaining+' sampled auto-fit contacts remain; inspect fit':''):'Not fitted';}
function updateHairStats(){for(const el of document.querySelectorAll('[data-hair-stat]'))el.textContent=hairStat(el.dataset.hairStat);}
const measureNames=Object.fromEntries([['height','Height'],...chestMetrics,...measureGroups.flatMap(g=>g[1])]);
let chestGuides=true,chestGuideGroup=null,chestData=null,activeChestImpact=null;
function syncLayers(){layerEntries=normalizeLayerState(layerEntries,human.proxies.children.filter(p=>p.visible).map(p=>p.key),validAsset);}
function updateLayerStats(){for(const el of document.querySelectorAll('[data-layer-stat]')){const e=layerEntries.find(x=>x.key===el.dataset.layerStat),r=layerFitter.results.get(el.dataset.layerStat);el.textContent=!proxy(e?.key)?.visible?'Hidden · not fitted':!e?.fit?'Auto fit off':r?r.adjusted.toLocaleString()+' vertices adjusted · max '+r.maxMM.toFixed(1)+' mm'+(r.remaining?' · '+r.remaining+' sampled contacts remain; inspect fit':''):'Not fitted';}}
function refreshLayers(force=false){
 clearTimeout(layerTimer);layerTimer=0;if(!human?.mesh)return;
 const bake=human.targets.lastmorphTargetInfluences;if(!force&&!layerDirty&&lastLayerBake===bake)return;
 syncLayers();scheduleRecovery();layerFitter.apply(human,layerEntries,isClothing);hairFitter.apply(human,isHair,hairSetting,layerFitter);refreshGeneratedHair();lastLayerBake=bake;layerDirty=false;updateLayerStats();updateHairStats();
}
function scheduleLayerFit(){if(layerDirty||lastLayerBake===human.targets.lastmorphTargetInfluences||layerTimer)return;layerTimer=setTimeout(()=>{layerTimer=0;refreshLayers();},160);}

let referenceComparison=null;
let currentProjectName='character',recoveryReady=false,recoveryBlocked=false,recoveryTimer=0,lastRecoveredJSON='';
const viewport=$('viewport');
let hairPick=null,hairAreaFocus=null,phoneLayout=null;
const hairAreaSelection=new Map();
const hairSelectionView=new HairSelectionView();
function stopHairPick(){
 hairSelectionView.stop();
 if(hairPick?.button)hairPick.button.textContent='Pick hair area';hairPick=null;
 viewport.classList.remove('hair-picking');if(renderer){renderer.domElement.style.cursor=navigationMode==='pan'?'move':'grab';$('viewhint').textContent=navigationMode==='pan'?'Drag to pan · Pinch or scroll to zoom':'Drag to orbit · Two-finger pan / pinch';}
}
function frameHair(p){
 const g=p.mesh.geometry;g.computeBoundingBox();scene.updateMatrixWorld(true);
 const box=g.boundingBox.clone();box.applyMatrix4(p.mesh.matrixWorld);const mid=box.getCenter(),size=box.getSize();
 cx=mid.x;cy=mid.y;cz=mid.z;
 const span=Math.max(size.y,Math.max(size.x,size.z)/Math.max(.3,camera.aspect));
 // Leave room for the preview toolbar and touch targets.
 radius=Math.max(2,span*1.65/(2*Math.tan(camera.fov*Math.PI/360)));
 cameraUpdate();
}
function pickHairArea(e){
 const pick=hairPick;if(!pick)return false;
 const p=proxy(pick.key);if(!p?.visible||!p.mesh||!pick.owner.isConnected){stopHairPick();return false;}
 const cv=renderer.domElement,r=cv.getBoundingClientRect(),ray=new THREE.Raycaster();
 const ndc=new THREE.Vector2((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);
 scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);ray.setFromCamera(ndc,camera);
 const g=p.mesh.geometry;let vertex=-1;
 try{
  const hit=ray.intersectObject(p.mesh,false)[0];
  if(hit?.face){
   const v=p.mesh.worldToLocal(hit.point.clone()),ids=[hit.face.a,hit.face.b,hit.face.c];
   vertex=ids.reduce((a,b)=>g.vertices[a].distanceToSquared(v)<=g.vertices[b].distanceToSquared(v)?a:b);
  }
 }catch(err){console.warn('Hair ray pick:',err);}
 // Hair cards can be thin, back-facing, or have holes. Snap near misses
 // to the closest projected hair vertex, preferring the visible depth.
 if(vertex<0){
  const tolerance=e.pointerType==='touch'?48:32,pt=new THREE.Vector3();let best=tolerance*tolerance,bestDepth=Infinity;
  for(let i=0;i<g.vertices.length;i++){
   pt.copy(g.vertices[i]).applyMatrix4(p.mesh.matrixWorld).project(camera);
   if(pt.z< -1||pt.z>1)continue;
   const dx=r.left+(pt.x*.5+.5)*r.width-e.clientX,dy=r.top+(.5-pt.y*.5)*r.height-e.clientY,d=dx*dx+dy*dy;
   if(d<best-.25||(Math.abs(d-best)<=.25&&pt.z<bestDepth)){best=d;bestDepth=pt.z;vertex=i;}
  }
 }
 if(vertex<0){$('viewhint').textContent='No hair nearby — tap closer or use a preset area';return true;}
 stopHairPick();pick.onPick(vertex);return true;
}
function updateHairAreaMarker(){
 const marker=$('hair-area-marker'),a=hairAreaFocus;
 if(!a||!a.owner.isConnected||!a.owner.open||!a.owner.closest('.hair-fit-section')?.open||pose){marker.hidden=true;return;}
 const p=proxy(a.key),edit=hairSetting(a.key).localEdits[a.index],v=p?.mesh?.geometry?.vertices?.[edit?.vertex];
 if(!p?.visible||!v){marker.hidden=true;return;}
 const world=p.mesh.localToWorld(v.clone()),n=world.clone().project(camera);
 if(n.z< -1||n.z>1||Math.abs(n.x)>1||Math.abs(n.y)>1){marker.hidden=true;return;}
 const dist=world.distanceTo(camera.position),px=edit.radius/100*p.mesh.getWorldScale(new THREE.Vector3()).x*viewport.clientHeight/(2*Math.max(.1,dist)*Math.tan(camera.fov*Math.PI/360));
 marker.style.left=(n.x*.5+.5)*100+'%';marker.style.top=(.5-n.y*.5)*100+'%';
 marker.style.width=marker.style.height=Math.max(24,Math.min(280,px*2))+'px';marker.hidden=false;
}
const presets={
 female:{gender:0,skin:alignedFemaleSkin,assets:[]},
 neutral:{gender:.5,skin:'default.json',assets:[]},
 male:{gender:1,skin:'young_caucasian_male/young_caucasian_male.json',assets:[]}
};
let bodyIndices=[], measurements={}, profile={},clothing={}, lastMeasurementBake;
let hairColor=null;
let bodyHair=defaultBodyHair(),bodyHairPainter,bodyHairTimer=0,bodyHairQueue=Promise.resolve(),bodyHairRevision=0;
const bodyHairExpanded=new Set();
let skinTone=defaultSkinTone(),toneRegion='lips';
const skinMaterial=()=>human?.mesh?.material?.materials?.[0];
let loadedProjectionGeometry=null,loadedProjectionRevision=null,projectionUpdatePending=false,inspectProjection=false,inspectionMaterial=null,inspectGeometry=false,geometryInspectionMaterial=null;
function renderCharacterPreview(){
 const original=skinMaterial();
 if((!inspectProjection&&!inspectGeometry)||!original){renderer.render(scene,camera);return;}
 if(inspectGeometry){if(!geometryInspectionMaterial)geometryInspectionMaterial=new THREE.MeshPhongMaterial({color:0xb0b9bd,specular:0x111111,shininess:8,skinning:true});try{human.mesh.material.materials[0]=geometryInspectionMaterial;renderer.render(scene,camera);}finally{human.mesh.material.materials[0]=original;}return;}
 if(!inspectionMaterial)inspectionMaterial=new THREE.MeshBasicMaterial({color:0xffffff,skinning:true,side:THREE.DoubleSide});
 const source=bodyHairPainter?.record?.mat===original?bodyHairPainter.record.originalMap:original.map;
 if(inspectionMaterial.map!==source){inspectionMaterial.map=source;inspectionMaterial.needsUpdate=true;}
 try{human.mesh.material.materials[0]=inspectionMaterial;renderer.render(scene,camera);}
 finally{human.mesh.material.materials[0]=original;}
}
function projectionGeometryMatches(bake){
 if(!bake)return false;
 if(bake.mesh){try{return projectionMeshComparison(human.mesh.geometry,bake.mesh).maxCm<=meshToleranceCm;}catch{return false;}}
 return !shapeDifferences(human.modifiers.exportConfig(),bake.modifiers).length&&sameDirectFit(human.targets.experimentalDirectFit,bake.experimentalDirectFit);
}
function queueBodyHair(immediate=false,message='Body hair updated'){
 scheduleRecovery();
 clearTimeout(bodyHairTimer);const revision=++bodyHairRevision;
 const run=()=>{bodyHairTimer=0;bodyHairQueue=bodyHairQueue.catch(()=>{}).then(async()=>{if(revision!==bodyHairRevision)return;await bodyHairPainter.apply(skinMaterial(),normalizeBodyHair(bodyHair),false,normalizeSkinTone(skinTone),bodyReference());if(revision===bodyHairRevision)status(message);}).catch(e=>{console.error(e);status('Skin appearance: '+e.message,'error');});};
 if(immediate)run();else bodyHairTimer=setTimeout(run,100);
}
async function stopBodyHair(){
 clearTimeout(bodyHairTimer);bodyHairTimer=0;bodyHairRevision++;
 await bodyHairQueue.catch(()=>{});bodyHairPainter.restore();
}
async function changeSkin(value){
 const previous=skinMaterial(),wasLocal=isImportedSkin(skin);
 const record=isImportedSkin(value)?await library.get(recordId(value)):null;
 const bake=record?.referenceShape?geometryFromSkin(record):null;
 const next=record?await localSkinMaterial(record):null;
 await stopBodyHair();
 if(next)human.mesh.material.materials[0]=next;else await human.setSkin(value);
 skin=value;
 if(wasLocal&&previous!==skinMaterial()){previous.map?.dispose();previous.dispose();}
 await bodyHairPainter.apply(skinMaterial(),bodyHair,false,skinTone,bodyReference());applySkinFinish();
 loadedProjectionGeometry=bake;loadedProjectionRevision=record?.updatedAt||null;projectionUpdatePending=false;inspectProjection=false;inspectGeometry=false;
}
// Export the ungraded diffuse map, not the displayed lighting or baked-on edits.
async function exportOriginalSkinPNG(){
 const record=isImportedSkin(skin)?await library.get(recordId(skin)):null;
 const name=skinSlug(record?.name||assetName(skin)||'character-skin');
 if(record&&/\.png$/i.test(record.texture)){const bytes=new Map(record.files).get(record.texture);if(bytes){download(name+'.png',bytes,'image/png');return;}}
 await bodyHairQueue.catch(()=>{});
 const mat=skinMaterial(),map=bodyHairPainter?.record?.mat===mat?bodyHairPainter.record.originalMap:mat?.map,img=map?.image;
 if(!img)throw Error('The selected texture is not loaded.');
 const c=document.createElement('canvas');c.width=img.naturalWidth||img.width;c.height=img.naturalHeight||img.height;c.getContext('2d').drawImage(img,0,0);const blob=await new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(Error('PNG encoding failed')),'image/png'));download(name+'.png',blob,'image/png');c.width=c.height=1;
}
async function importSkinPNG(file,replace){
 const bytes=new Uint8Array(await file.arrayBuffer()),dim=pngDimensions(bytes);
 // Verify actual decoding before making any storage change.
 const url=URL.createObjectURL(new Blob([bytes],{type:'image/png'}));try{const img=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=()=>rej(Error('PNG could not be decoded'));i.src=url;});if(img.naturalWidth!==dim.width||img.naturalHeight!==dim.height)throw Error('PNG dimensions do not match its header.');}finally{URL.revokeObjectURL(url);}
 const original=isImportedSkin(skin)?await library.get(recordId(skin)):null;
 if(replace&&!original)throw Error('Built-in skins cannot be overwritten; import a new skin instead.');
 if(replace&&!confirm('Replace '+original.name+' with this PNG? Saved projects using this skin will see the new texture. Mesh, UVs, pose and attachments are retained.'))return 'Skin replacement cancelled';
 let record;
 if(replace)record=await replaceSkinPNG(original,bytes);
 else{
  const name=versionedSkinName(file.name.replace(/\.png$/i,''),library.records.values()),root='skins/'+name;
  const result=await inspectFiles(new Map([[root+'.mhmat',new TextEncoder().encode('name '+name+'\ndiffuseColor 1 1 1\ndiffuseTexture '+name+'.png\n')],[root+'.png',bytes]]),0);
  record=result.records[0];if(!record)throw Error(result.errors.join('; ')||'Skin import failed.');
  if(original?.referenceShape){for(const k of ['referenceShape','referenceDirectFit','referenceMesh'])if(original[k])record[k]=original[k];record.projectionSlot=name;record.contentId=record.id;record.updatedAt=Date.now();}
  if(library.records.has(record.id))throw Error('An identical skin is already installed; use Replace or choose another name.');
 }
 // Decode material before the transaction. If applying fails, roll back the replacement.
 const test=await localSkinMaterial(record);test.map?.dispose();test.dispose();
 await library.write([record]);try{await changeSkin(libraryKey(record));}catch(e){if(replace)await library.write([original]);else await library.remove(record.id);throw e;}
 thumbnailCache.delete(libraryKey(record));
 return (replace?'Replaced ':'Imported ')+record.name+' · geometry unchanged';
}
async function exportBodyHairSkin(){
 clearTimeout(bodyHairTimer);bodyHairTimer=0;bodyHairRevision++;await bodyHairQueue.catch(()=>{});
 const canvas=await bodyHairPainter.apply(skinMaterial(),bodyHair,true,skinTone,bodyReference());
 const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('PNG encoding failed')),'image/png'));
 download('character-skin.png',blob,'image/png');
}

function refreshMeasurements(force=false){
 if(!human?.mesh||!bodyIndices.length)return;
 const bake=human.targets.lastmorphTargetInfluences;
 if(!force&&lastMeasurementBake===bake)return;
 lastMeasurementBake=bake;
 measurements=measureMesh(human.mesh.geometry.vertices,bodyIndices,human.mesh.geometry);
 if(current==='chest'){
  chestData=chestGeometry(human.mesh.geometry.vertices,human.mesh.geometry);
  for(const [k,v] of Object.entries(chestData.values))if(Number.isFinite(v)||!Object.hasOwn(measurements,k))measurements[k]=v;
  measurements['bust-difference']=measurements['bust-circ']-measurements['underbust-circ'];
  // A range is conditional on the whole shape; invalidate on any fresh bake.
  for(const e of document.querySelectorAll('[data-chest-range]')){if(!e.hidden)e.textContent='Shape changed; measure range again.';}
  updateChestGuides();activeChestImpact?.();
 }
 profile=estimateProfile(human.factors,measurements,human.modifiers);
 clothing=estimateClothing(measurements,profile.age,human.factors.getGender());
 const height=$('height-readout');height.hidden=false;height.textContent=metric(measurements.height)+' · '+heightImperial(measurements.height);
 updateMeasurementLabels();
}
function updateMeasurementLabels(){
 document.querySelectorAll('[data-measure]').forEach(e=>{
  const key=e.dataset.measure,n=measurements[key];
  e.textContent=e.dataset.units==='decimal-in'?imperial(n):e.dataset.units==='imperial'?(key==='height'?heightImperial(n):imperial(n)):metric(n);
 });
 const femaleAdult=human?.factors?.getGender()<.5&&human.factors.getAgeYears()>=18;
 const bra=femaleAdult?estimateBraSize(measurements['bust-circ'],measurements['underbust-circ']):null;
 document.querySelectorAll('[data-bra-size]').forEach(e=>{e.textContent=bra||'—';e.closest('.bra-sizing').hidden=!femaleAdult;});
 for(const e of document.querySelectorAll('[data-chest-bra]')){e.textContent=bra||'—';e.parentElement.hidden=!femaleAdult;}
 for(const e of document.querySelectorAll('[data-bra-sisters]')){const sizes=sisterSizes(bra,4).filter(size=>parseInt(size,10)>=28);e.textContent=sizes.length?'Nominal sister sizes: '+sizes.join(' · '):'No nearby sister size in chart';}
 document.querySelectorAll('[data-profile]').forEach(e=>{e.textContent=profileDisplay(e.dataset.profile,profile,e.dataset.alt==='true');});
 for(const notice of document.querySelectorAll('[data-profile-note]'))notice.textContent=profileNote(profile);
 for(const model of document.querySelectorAll('[data-profile-model]'))model.textContent=Number.isFinite(profile.density)&&Number.isFinite(profile.volume)?'Volume '+profile.volume.toFixed(1)+' L · modeled density '+profile.density.toFixed(3)+' kg/L':'';
 updateClothingReadouts(clothing,profile);
}
function braReadout(parent){
 const row=make('div','bra-sizing');
 const label=make('span','metric-label','Est. bra size (US)');const val=make('strong','bra-value');val.dataset.braSize='true';
 const inline=make('div','bra-size-line');inline.append(label,val);const sisters=make('small','metric-alt');sisters.dataset.braSisters='true';row.append(inline,sisters,make('small','metric-alt','Approximate direct-underbust US size. Sister sizes have similar nominal cup volume, not equivalent band fit.'));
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
 if(full){const note=make('p','preview-note');note.dataset.profileNote='true';parent.append(note);}
 else{const model=make('p','preview-note');model.dataset.profileModel='true';parent.append(model);}
}
function renderSummary(){
 const section=make('section','body-overview');
 const heading=make('div','section-heading');heading.append(make('h2','','Starting preset'));
 const buttons=make('div','preset-buttons');
 for(const key of ['female','neutral','male']){const b=make('button','',title(key));b.onclick=()=>{if(confirm('Start a new '+key+' character? This replaces the current autosaved character. Save your project first if needed. Installed assets and Reference Studio work are kept.'))startFreshCharacter(key);};buttons.append(b);}
 section.append(heading,buttons);
 $('panel').append(section);
}
function measurementTable(parent,label,rows){
 if(label)parent.append(make('h3','measure-heading',label));
 const list=make('div','measure-list');
 for(const [key,name] of rows){
  const row=make('div','measure-row');
  const cm=make('strong','measure-cm'),inch=make('span','measure-inch');
  cm.dataset.measure=key;inch.dataset.measure=key;inch.dataset.units='decimal-in';
  row.append(make('span','measure-name',name),cm,inch);list.append(row);
 }
 parent.append(list);
}
function allReadouts(parent){
 renderClothingReadout(parent,make);
 parent.append(make('h3','measure-heading','Projected character profile'));
 profileCards(parent,true);
 measurementTable(parent,'Stature',[['height','Height']]);
 for(const [label,rows] of measureGroups)measurementTable(parent,label,rows);
 braReadout(parent);
}
function renderMeasurements(){
 const section=make('section','measurement-sheet');
 section.append(make('h2','','Live body measurements'));
 allReadouts(section);
 section.append(make('p','preview-note','Dimensions follow the unposed body mesh. Sliders adjust geometry; measurements are read-only.'));
 $('panel').append(section);
}
function setupLiveDock(){
 const dock=$('live-dock');dock.hidden=false;
 const overview=$('live-overview');
 for(const [key,label] of [['height','Height'],['bust-circ','Chest / bust'],['underbust-circ','Underbust'],['waist-circ','Waist'],['hips-circ','Hips']]){
  const cell=make('div','dock-metric');cell.append(make('span','metric-label',label));
  const value=make('strong','dock-value');value.dataset.measure=key;value.dataset.units='decimal-in';cell.append(value);overview.append(cell);
 }
 const sizing=make('div','dock-clothing-summary');sizing.dataset.clothingSummary='true';overview.append(sizing);
 allReadouts($('live-all'));
 $('live-details').addEventListener('toggle',()=>{dock.classList.toggle('expanded',$('live-details').open);});
 const hide=$('live-toggle');hide.onclick=()=>{const hidden=overview.hidden;overview.hidden=!hidden;$('live-details').hidden=!hidden;hide.textContent=hidden?'Hide':'Show';hide.setAttribute('aria-expanded',String(hidden));};
 updateMeasurementLabels();
}

async function applyPreset(key){
 const p=presets[key];if(!p)throw Error('Unknown starting preset');
 stopHairPick();hairAreaSelection.clear();hairAreaFocus=null;
 referenceComparison?.resetForNewCharacter();
 projectionReceipt='';previousProjectionShape=null;currentProjectName='character';
 expressionLinked=true;materialTarget='';materialImportReport='';bodyHairExpanded.clear();toneRegion='lips';
 stressKey='squat';stressAmount=1;stressLayer='body';
 clearMaterialSettings();hairSettings.clear();parametricHair=null;disposeHair(human.parametricHairMesh);human.parametricHairMesh=null;generatedRecipe=null;symmetryEnabled=true;syncSymmetryUI();layerEntries=[];layerDirty=true;lastImpact=null;bodyHair=defaultBodyHair();skinTone=defaultSkinTone();await setHairColor(null);human.targets.experimentalDirectFit=null;human.modifiers.reset();human.modifiers.children['macrodetails/Gender'].setValue(p.gender);
 resetExpression();setPreviewPose('');pose='';
 await changeSkin(p.skin);
 for(const item of human.proxies.children)if(item.visible&&!p.assets.includes(item.key))await toggle(item.key,false);
 for(const item of p.assets)if(!proxy(item)?.visible)await toggle(item,true);
 flush();showTab('build');document.querySelector('[data-view=front]').click();document.querySelector('[data-nav-mode=orbit]').click();fit('body');refreshMeasurements(true);
 // A new character must supersede a blocked or stale local recovery, including a pending transfer URL.
 const url=new URL(location.href),hairTransfer=url.searchParams.has('hair');
 for(const key of ['projection','reference','hair'])url.searchParams.delete(key);
 if(url.href!==location.href)history.replaceState(history.state,'',url.pathname+url.search+url.hash);
 if(hairTransfer)try{sessionStorage.removeItem(HAIR_HANDOFF);sessionStorage.removeItem(HAIR_SOURCE);}catch{}
 clearTimeout(recoveryTimer);recoveryTimer=0;recoveryBlocked=false;lastRecoveredJSON='';
 const state=projectSnapshot();
 try{writeRecovery(localStorage,state);lastRecoveredJSON=JSON.stringify(state);updateRecoveryUI('Autosaved locally · '+currentProjectName);}
 catch(e){updateRecoveryUI('Local autosave unavailable',e.message);throw Error('New character created, but local autosave failed. Save project before reloading.');}
}
function startFreshCharacter(key){return action(()=>applyPreset(key),'New '+key+' character · all character changes reset');}
function status(message,kind='ready'){ $('status').textContent=message; $('status-dot').className=kind; if(kind==='ready')scheduleRecovery(); }
function stage(t,m){ $('loading-title').textContent=t;$('loading-message').textContent=m;status(t,'');}
function fail(e){ console.error(e);$('loading').hidden=false;stage('Unable to start',String(e?.message||e));$('loading').querySelector('.spinner').hidden=true;$('retry').hidden=false;status('Loading failed','error'); }
function cameraUpdate(){
 const c=Math.cos(phi);camera.position.set(cx+Math.sin(theta)*c*radius,cy+Math.sin(phi)*radius,cz+Math.cos(theta)*c*radius);camera.lookAt(new THREE.Vector3(cx,cy,cz));
}
function dimensions(){
 const geom=human.mesh.geometry;geom.computeBoundingBox();
 const bb=geom.boundingBox;bodyHeight=(bb.max.y-bb.min.y)*human.scale.y;
 centerY=(bb.min.y+bb.max.y)*0.5*human.scale.y+human.position.y;
}
function fit(which=focus){
 focus=which;if(!human?.mesh)return;dimensions();
 cx=cz=0;cy=focus==='head'?centerY+bodyHeight*.34:focus==='back'?centerY+bodyHeight*.20:centerY;
 if(focus==='chest'){human.updateMatrixWorld(true);const v=human.mesh.geometry.vertices[8471].clone();human.mesh.localToWorld(v);cy=v.y;cz=0;}
 const h=focus==='chest'?bodyHeight*.43:focus==='head'?bodyHeight*.42:focus==='back'?bodyHeight*Math.max(.50,.27/camera.aspect):bodyHeight*(viewport.clientHeight<450?1.42:1.23);
 radius=h/(2*Math.tan(camera.fov*Math.PI/360))/(focus==='back'?1:Math.min(1,camera.aspect));
 phi=0;cameraUpdate();
 document.querySelectorAll('[data-focus]').forEach(b=>b.classList.toggle('selected',b.dataset.focus===focus));
}
function resize(){if(!renderer)return;const {clientWidth:w,clientHeight:h}=viewport;if(!w||!h)return;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);}
function setupCamera(){
 scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(35,1,.1,500);
 scene.add(new THREE.HemisphereLight(0xffffff,0x7b8491,.68));
 for(const [x,y,z,int] of [[12,18,25,.55],[-18,8,10,.25],[0,20,-18,.40]]){ const l=new THREE.DirectionalLight(0xffffff,int);l.position.set(x,y,z);scene.add(l); }
 renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});renderer.setClearColor(0x272d36);renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.75));viewport.appendChild(renderer.domElement);
 resize();new ResizeObserver(resize).observe(viewport);
 const cv=renderer.domElement;const pointers=new Map();
 const snap=()=>Array.from(pointers.values());
 const pan=(dx,dy)=>{const [x,y,z]=panDelta(dx,dy,theta,phi,radius,camera.fov,viewport.clientHeight);cx+=x;cy+=y;cz+=z;};
 const setNav=mode=>{stopHairPick();navigationMode=mode;cv.style.cursor=mode==='pan'?'move':'grab';document.querySelectorAll('[data-nav-mode]').forEach(b=>{const selected=b.dataset.navMode===mode;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',String(selected));});$('viewhint').textContent=mode==='pan'?'Drag to pan · Pinch or scroll to zoom':'Drag to orbit · Two-finger pan / pinch';};
 document.querySelectorAll('[data-nav-mode]').forEach(b=>b.onclick=()=>setNav(b.dataset.navMode));setNav(navigationMode);
 cv.addEventListener('contextmenu',e=>e.preventDefault());
 cv.addEventListener('pointerdown',e=>{if(!loaded||busy)return;if(hairSelectionView.active&&hairSelectionView.down(e,cv)){e.preventDefault();return;}if(hairPick&&(e.pointerType==='touch'||e.button===0)&&pickHairArea(e)){e.preventDefault();return;}cv.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,pan:e.shiftKey||e.button===1||e.button===2});});
 cv.addEventListener('click',e=>{if(hairPick&&loaded&&!busy){e.preventDefault();pickHairArea(e);}});
 cv.addEventListener('pointermove',e=>{
 if(hairSelectionView.move(e,cv)){e.preventDefault();return;}
 if(!pointers.has(e.pointerId))return;
 const before=snap(),old=pointers.get(e.pointerId);pointers.set(e.pointerId,{...old,x:e.clientX,y:e.clientY});const after=snap();
 if(before.length===1){
  const dx=e.clientX-old.x,dy=e.clientY-old.y;
  if(navigationMode==='pan'||old.pan||e.shiftKey)pan(dx,dy);
  else{theta-=dx*.008;phi=Math.max(-1.2,Math.min(1.2,phi+dy*.008));document.querySelectorAll('[data-view]').forEach(b=>b.classList.remove('selected'));}
 }else if(before.length===2){
  const dist=a=>Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);
  radius=Math.max(1,Math.min(bodyHeight*10,radius*Math.max(1,dist(before))/Math.max(1,dist(after))));
  pan((after[0].x+after[1].x-before[0].x-before[1].x)/2,(after[0].y+after[1].y-before[0].y-before[1].y)/2);
 }
 cameraUpdate();
 });
 for(const evt of ['pointerup','pointercancel','lostpointercapture'])cv.addEventListener(evt,e=>{hairSelectionView.up(e,cv,camera,evt!=='pointerup');pointers.delete(e.pointerId);});
 cv.addEventListener('wheel',e=>{if(!loaded)return;e.preventDefault();radius=Math.max(1,Math.min(bodyHeight*10,radius*Math.exp(e.deltaY*.0015)));cameraUpdate();},{passive:false});
 document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{theta={front:0,side:Math.PI/2,back:Math.PI,three:Math.PI/4}[b.dataset.view];phi=0;cameraUpdate();document.querySelectorAll('[data-view]').forEach(el=>el.classList.toggle('selected',el===b));});
 document.querySelectorAll('[data-focus]').forEach(b=>b.onclick=()=>fit(b.dataset.focus));$('fit').onclick=()=>fit();
 document.querySelectorAll('[data-phone-zoom]').forEach(b=>b.onclick=()=>{if(!loaded)return;radius=Math.max(1,Math.min(bodyHeight*10,radius*(b.dataset.phoneZoom==='in'?.8:1.25)));cameraUpdate();});
}
function setBusy(v){busy=v;phoneLayout?.setEnabled(loaded&&!v);for(const id of ['reset','load','save','export','symmetry','compare-toggle'])$(id).disabled=!loaded||v; $('search').disabled=!loaded||v;document.querySelectorAll('#panel input,#panel select,#panel button,#tabs button').forEach(e=>e.disabled=v);}
function syncSymmetryUI(){const b=$('symmetry');b.textContent='Symmetry: '+(symmetryEnabled?'On':'Off');b.setAttribute('aria-pressed',String(symmetryEnabled));document.querySelector('.editor').classList.toggle('symmetry-enabled',symmetryEnabled);}
function sync(){for(const {m,input,out} of activeControls){const val=m.getValue();if(Number.isFinite(val)){if(Math.abs(Number(input.value)-val)>0.00001)input.value=val;const display=val.toFixed(3);if(out.textContent!==display)out.textContent=display;}}}
function details(label,open=true){const d=make('details','group');d.open=open;d.append(make('summary','',title(label)));const r=make('div','rows');d.append(r);$('panel').append(d);return r;}
function slider(parent,def){
 const m=human.modifiers.children[def.mod];if(!m||!Number.isFinite(m.min)||!Number.isFinite(m.max)||m.min===m.max)return;
 const row=make('div','slider'),top=make('div','slider-top'), label=make('label','',def.label||title(def.mod.split('/').pop().split('|')[0])),out=make('output'),reset=make('button','','Reset'),input=make('input');
 reset.type='button';input.type='range';input.min=m.min;input.max=m.max;input.step=(m.max-m.min)/200;input.id='modifier-'+activeControls.length;label.htmlFor=input.id;input.setAttribute('aria-label',label.textContent);
 row.dataset.mod=def.mod;row.title=def.mod;
 if(symmetryPairs.has(def.mod)){row.dataset.symmetryPartner=symmetryPairs.get(def.mod);label.append(make('span','symmetry-linked','Linked'));}
 top.append(label,out,reset);row.append(top,input);
 if(def.endpoints){const ends=make('div','slider-ends');ends.append(make('span','',def.endpoints[0]),make('span','',def.endpoints[1]));row.append(ends);}
 let impact=null,baseline=null;
 if(current==='build'||current==='chest'){
  impact=make('p','slider-impact');impact.hidden=true;row.append(impact);
  if(lastImpact?.mod===def.mod)showImpact(lastImpact.changes);
 }
 function showImpact(changes){if(!impact)return;impact.hidden=false;const chest=current==='chest';if(chest)changes=changes.filter(d=>rangeKeys.includes(d.key));impact.textContent=changes.length?(chest?'Chest change: ':'Last adjustment: ')+changes.slice(0,chest?5:3).map(d=>(measureNames[d.key]||d.key)+' '+(d.delta>0?'+':'')+d.delta.toFixed(1)+' cm').join(' · '):'Last adjustment: no measured change ≥ 0.05 cm';}
 function measureImpact(){if(!impact||!baseline)return;const changes=measurementDelta(baseline,measurements);activeChestImpact=null;lastImpact={mod:def.mod,changes};document.querySelectorAll('.slider-impact').forEach(e=>e.hidden=true);showImpact(changes);baseline=null;}
 if(current==='chest'){const probe=make('button','subtle chest-range-button','Measure range'),range=make('div','chest-range-result');range.dataset.chestRange='true';range.hidden=true;probe.onclick=()=>probeChestRange(def,m,range);row.append(probe,range);}
 parent.append(row);activeControls.push({m,input,out});
 // Commit the selected modifier and its optional peer per frame.
 let raf=0;function apply(v,reset=false){applySymmetricModifier(human.modifiers.children,symmetryPairs,def.mod,v,symmetryEnabled,reset);sync();status('Shape modified');}
 input.oninput=()=>{if(impact&&!baseline)baseline={...measurements};if(current==='chest')activeChestImpact=()=>{if(baseline)showImpact(measurementDelta(baseline,measurements));};out.textContent=Number(input.value).toFixed(3);if(!raf)raf=requestAnimationFrame(()=>{raf=0;apply(Number(input.value));});};
 input.onchange=()=>{if(impact&&!baseline)baseline={...measurements};if(raf){cancelAnimationFrame(raf);raf=0;}apply(Number(input.value));flush();measureImpact();};
 reset.onclick=()=>{if(impact)baseline={...measurements};if(raf)cancelAnimationFrame(raf);raf=0;apply(m.defaultValue,true);flush();measureImpact();};
}
function select(parent,label,options,value,onChange){const field=make('label','field');field.append(make('span','',label));const s=make('select');for(const [v,l] of options){const o=make('option','',l);o.value=v;s.append(o);}s.value=value;field.append(s);parent.append(field);s.onchange=()=>onChange(s.value);return s;}
const proxy = key => human.proxies.children.find(p=>p.key===key);
async function toggle(key,val,keepLayer=false){try{if(recordId(key)&&!proxy(key)){const r=await library.get(recordId(key));if(!r||r.kind!=='attachment')throw Error('Imported attachment is not installed: '+key);human.proxies.add(new LocalProxy(r,human));}if(key==='eyes/HighPolyEyes/HighPolyEyes.json'){const p=proxy(key);if(p&&!p.url.includes('?'))p.url+='?uv=2';}await human.proxies.toggleProxy(key,val);}catch(e){const p=proxy(key);if(p)p.visible=false;throw e;}if(proxy(key)?.mesh)restoreMaterials(proxy(key).mesh);if(val&&isHair(key)){if(parametricHair)parametricHair.visible=false;await recolorHair(proxy(key),hairColor);styleHairMaterials(proxy(key).mesh,hairSetting(key));}if(val)await applyAttachmentMaterial(key);if(!val&&!keepLayer)materialSettings.delete(key);if(val&&!layerEntries.some(e=>e.key===key))layerEntries.push({key,...layerDefaults()});if(!val&&!keepLayer)layerEntries=layerEntries.filter(e=>e.key!==key);layerDirty=true;}
async function setHairColor(color){
 const next=validHairColor(color);
 for(const p of human.proxies.children)if(p.visible&&isHair(p.key)){restoreMaterials(p.mesh);await recolorHair(p,next);await applyAttachmentMaterial(p.key);}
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
 const profile=make('button','subtle','Import reference hair recipe');profile.disabled=!hasHair;profile.onclick=()=>{materialTarget=activeHair()[0]?.key||'';showTab('materials');};area.append(profile);
 if(!hasHair)area.append(make('p','preview-note','Select a hairstyle to change its color.'));
 parent.append(area);
}
function activeHair(){return human.proxies.children.filter(p=>p.visible&&p.mesh&&isHair(p.key));}
function renderHairStructure(parent,p,s){
 const group=make('details','local-hair-editor');group.open=true;group.append(make('summary','','Select & edit hair geometry'));parent.append(group);
 const content=make('div','local-hair-content');group.append(content);
 let mode='tap',combine='replace',cards=true,through=false,brush=24;
 let kind='move',axis='x',amount=10;
 const update=()=>{if(!hairFitter.applyLocal(p,s))refreshLayers(true);scheduleRecovery();status('Hair geometry updated');};
 const draw=()=>{
  content.replaceChildren();const st=s.structure||(s.structure=normalizeStructure()),g=p.mesh.geometry,t=topology(g);
  const target={key:p.key,owner:group,mesh:p.mesh,state:st,mode,combine,cards,through,brush,changed:()=>{scheduleRecovery();draw();}};
  const picking=hairSelectionView.active?.owner===group;
  if(picking)hairSelectionView.active=target;
  if(picking||st.selected.length)hairSelectionView.focus(target);
  const count=make('p','layer-stat',st.selected.length.toLocaleString()+' selected · '+st.hidden.length.toLocaleString()+' hidden faces · '+new Set(t.islands).size+' connected pieces');content.append(count);
  select(content,'Selection tool',[['tap','Tap'],['lasso','Freehand lasso'],['paint','Paint']],mode,v=>{mode=v;draw();});
  select(content,'Select by',[['cards','Whole connected pieces'],['faces','Individual faces']],cards?'cards':'faces',v=>{cards=v==='cards';draw();});
  select(content,'Selection action',[['replace','Replace'],['add','Add'],['subtract','Subtract']],combine,v=>{combine=v;draw();});
  select(content,'Depth',[['visible','Visible surface'],['through','Through all hair layers']],through?'through':'visible',v=>{through=v==='through';draw();});
  if(mode==='paint')select(content,'Brush width',[['12','Small'],['24','Medium'],['45','Large']],String(brush),v=>{brush=Number(v);draw();});
  const sym=make('label','layer-check'),symCheck=make('input');symCheck.type='checkbox';symCheck.checked=st.mirror;symCheck.onchange=()=>{st.mirror=symCheck.checked;scheduleRecovery();draw();};sym.append(symCheck,make('span','','Mirror selection on opposite side'));content.append(sym);
  const row=make('div','local-hair-actions'),pick=make('button','primary',picking?'Finish selecting':'Select in preview'),clear=make('button','subtle','Clear selection');
  target.button=pick;pick.onclick=()=>{if(hairSelectionView.active?.owner===group){stopHairPick();draw();return;}stopHairPick();hairAreaFocus=null;if(pose){setPreviewPose('');pose='';}phoneLayout?.revealPreview();frameHair(p);hairSelectionView.start(target,$('hair-selection-stroke'));viewport.classList.add('hair-picking');renderer.domElement.style.cursor='crosshair';$('viewhint').textContent='Draw or tap to select · Orbit/Pan exits selection';draw();};
  clear.disabled=!st.selected.length;clear.onclick=()=>{st.selected=[];scheduleRecovery();draw();};row.append(pick,clear);content.append(row);
  const reg=select(content,'Quick region',[['ends','Lower ends'],['front','Front / fringe'],['back','Back'],['left','Left'],['right','Right'],['crown','Crown']], 'ends',()=>{});
  const region=make('button','subtle','Select region');region.onclick=()=>{
   const ref=hairFitter.localBases.get(p.key)?.reference||g.vertices,b=new THREE.Box3().setFromPoints(ref),mid=b.getCenter(),size=b.getSize(),selected=[];
   t.faces.forEach((f,i)=>{const q=ref[f.a].clone().add(ref[f.b]).add(ref[f.c]).multiplyScalar(1/3);const hit={ends:q.y<b.min.y+size.y*.25,front:q.z>mid.z,back:q.z<mid.z,left:q.x<mid.x,right:q.x>mid.x,crown:q.y>b.max.y-size.y*.25}[reg.value];if(hit)selected.push(i);});
   hairSelectionView.focus(target);hairSelectionView.select({...target,cards:false},selected);
  };content.append(region);
  const masks=make('div','local-hair-actions'),hide=make('button','subtle','Hide selected'),restore=make('button','subtle','Restore selected'),restoreAll=make('button','subtle','Restore all hidden');
  const hiddenSet=new Set(st.hidden);hide.disabled=!st.selected.some(i=>!hiddenSet.has(i));hide.onclick=()=>{st.hidden=[...new Set([...st.hidden,...st.selected])];update();draw();};
  restore.disabled=!st.selected.some(i=>hiddenSet.has(i));restore.onclick=()=>{const selected=new Set(st.selected);st.hidden=st.hidden.filter(i=>!selected.has(i));update();draw();};
  restoreAll.disabled=!st.hidden.length;restoreAll.onclick=()=>{st.hidden=[];update();draw();};const selectHidden=make('button','subtle','Select hidden faces');selectHidden.disabled=!st.hidden.length;selectHidden.onclick=()=>{st.selected=[...st.hidden];scheduleRecovery();draw();};masks.append(hide,restore,restoreAll,selectHidden);content.append(masks);
  select(content,'Operation',[['move','Move (mm)'],['rotate','Rotate (°)'],['scale','Scale (%)'],['shorten','Shorten toward upper end (%)']],kind,v=>{kind=v;amount=10;draw();});
  if(kind==='move'||kind==='rotate')select(content,'Axis',[['x','X · left/right'],['y','Y · up/down'],['z','Z · back/front']],axis,v=>{axis=v;draw();});
  const field=make('label','field'),input=make('input');field.append(make('span','','Amount'),input);input.type='number';input.min=kind==='shorten'?0:-150;input.max=kind==='shorten'?95:150;input.step=1;input.value=amount;input.onchange=()=>{amount=Number(input.value);};content.append(field);
  const ops=make('div','local-hair-actions'),apply=make('button','primary','Apply to selection'),undo=make('button','subtle','Undo last transform'),reset=make('button','subtle','Reset geometry edits');
  apply.disabled=!st.selected.length||st.operations.length>=100;apply.onclick=()=>{const n=Number(input.value);if(!Number.isFinite(n))return;st.operations.push({kind,axis,amount:Math.max(kind==='shorten'?0:-150,Math.min(kind==='shorten'?95:150,n)),faces:[...st.selected]});update();draw();};
  undo.disabled=!st.operations.length;undo.onclick=()=>{st.operations.pop();update();draw();};
  reset.disabled=!st.operations.length&&!st.hidden.length;reset.onclick=()=>{st.operations=[];st.hidden=[];update();draw();};ops.append(apply,undo,reset);content.append(ops);
  content.append(make('p','preview-note','Teal highlights selected geometry; hidden selected faces appear as a ghost. Whole pieces follow mesh connectivity, not individual textured strands; switch to faces for fine trimming. Depth selection approximates front hair surfaces. Crown protection below also applies to transforms. Hide is reversible; hidden faces are omitted from GLB export.'));
 };
 group.ontoggle=()=>{if(!group.open&&hairSelectionView.active?.owner===group)stopHairPick();if(group.open)draw();};draw();return draw;
}

function renderLocalHair(parent,p,s){
 const key=p.key,group=make('details','local-hair-editor');group.open=true;group.append(make('summary','','Local hair shaping'));
 const content=make('div','local-hair-content');group.append(content);parent.append(group);
 let index=Math.min(hairAreaSelection.get(key)??0,s.localEdits.length-1);if(index<0)index=-1;
 function update(announce=false){
  if(!hairFitter.applyLocal(p,s))refreshLayers(true);
  scheduleRecovery();if(announce)status('Local hair shape updated');
 }
 function draw(){
  index=Math.min(index,s.localEdits.length-1);if(index<0&&s.localEdits.length)index=0;
  content.replaceChildren();
  content.append(make('p','preview-note','Add a preset area or tap the hair in the preview. Then adjust its radius and movement.'));
  const createArea=vertex=>{if(vertex<0||s.localEdits.length>=20)return;stopHairPick();s.localEdits.push(newHairEdit(vertex));index=s.localEdits.length-1;hairAreaSelection.set(key,index);update(true);draw();};
  const presets=[['ends','Lower ends'],['back','Back / middle'],['front','Front / middle'],['left','Left side'],['right','Right side'],['crown','Crown / hairline']];
  const region=select(content,'Quick select area',presets,'ends',()=>{});
  const addPreset=make('button','primary','Add selected region');addPreset.disabled=s.localEdits.length>=20;addPreset.onclick=()=>{const ref=hairFitter.localBases.get(key)?.reference||p.mesh.geometry.vertices;createArea(hairRegionVertex(ref,region.value));};content.append(addPreset);
  const actions=make('div','local-hair-actions'),add=make('button','primary','Pick hair area'),remove=make('button','subtle','Remove area');
  add.disabled=s.localEdits.length>=20;remove.disabled=index<0;
  add.onclick=()=>{if(hairPick?.owner===group){stopHairPick();add.textContent='Pick hair area';return;}
   stopHairPick();if(pose){setPreviewPose('');pose='';status('Rest pose for hair selection');}phoneLayout?.revealPreview();frameHair(p);hairPick={key,owner:group,button:add,onPick:createArea};viewport.classList.add('hair-picking');
   renderer.domElement.style.cursor='crosshair';$('viewhint').textContent='Tap hair to select an area · Orbit or Pan to cancel';
   add.textContent='Cancel pick';
  };
  remove.onclick=()=>{stopHairPick();s.localEdits.splice(index,1);index=Math.min(index,s.localEdits.length-1);hairAreaSelection.set(key,index);update(true);draw();};
  actions.append(add,remove);content.append(actions);
  if(pose)content.append(make('p','preview-note','Picking on the mesh switches to rest pose. Quick select works without changing the pose.'));
  if(s.localEdits.length){
   select(content,'Selected area',s.localEdits.map((e,i)=>[String(i),'Area '+(i+1)]),String(index),v=>{index=Number(v);hairAreaSelection.set(key,index);draw();});
   const edit=s.localEdits[index];if(edit){
    hairAreaFocus={key,index,owner:group};
    const ref=hairFitter.localBases.get(key)?.reference;if(s.protectRoots&&ref?.[edit.vertex]&&ref.reduce((m,v)=>Math.max(m,v.y),-Infinity)-ref[edit.vertex].y<.7)content.append(make('p','preview-note','This point is in the protected crown. Turn off crown protection to move it.'));
    for(const [field,label,min,max,step] of [['radius','Area radius',20,250,5],['x','X · left / right',-150,150,1],['y','Y · down / up',-150,150,1],['z','Z · back / forward',-150,150,1]]){
     const row=make('div','slider'),top=make('div','slider-top'),lab=make('label','',label),out=make('output','',edit[field]+' mm'),input=make('input');
     input.type='range';input.min=min;input.max=max;input.step=step;input.value=edit[field];input.setAttribute('aria-label',label);
     top.append(lab,out);row.append(top,input);content.append(row);
     input.oninput=()=>{edit[field]=Number(input.value);out.textContent=edit[field]+' mm';update();};input.onchange=()=>update(true);
    }
    const zero=make('button','subtle','Reset selected area');zero.onclick=()=>{Object.assign(edit,newHairEdit(edit.vertex));update(true);draw();};content.append(zero);
   }
  }else if(hairAreaFocus?.key===key)hairAreaFocus=null;
  const label=make('label','layer-check'),check=make('input');check.type='checkbox';check.checked=s.protectRoots;check.setAttribute('aria-label','Protect upper hair');
  check.onchange=()=>{s.protectRoots=check.checked;update(true);draw();};label.append(check,make('span','','Protect upper hair / crown'));content.append(label);
  const reset=make('button','subtle','Clear all local edits');reset.disabled=!s.localEdits.length;reset.onclick=()=>{stopHairPick();s.localEdits=[];index=-1;hairAreaSelection.delete(key);update(true);draw();};content.append(reset);
  content.append(make('p','preview-note','Local edits happen after automatic clearance. They may introduce new intersections. Crown protection locks the upper 70 mm and gradually releases the next 80 mm; turn it off if you need to edit the hairline.'));
 }
 group.ontoggle=()=>{if(!group.open&&hairPick?.owner===group)stopHairPick();if(group.open&&index>=0)hairAreaFocus={key,index,owner:group};};
 draw();
 return draw;
}
function renderHairFit(parent,p){
 const key=p.key,s=hairSetting(key),name=assetName(key),area=make('div','hair-fit-controls');
 area.append(make('h3','',name));
 function apply(immediate=false){
  scheduleRecovery();clearTimeout(hairFitTimer);const run=()=>{hairFitTimer=0;refreshLayers(true);status('Hair fit updated');};
  if(immediate)run();else hairFitTimer=setTimeout(run,90);
 }
 const controls=[];
 for(const [field,label,min,max,step,unit] of [['volume','Volume',75,140,1,'%'],['length','Length',65,150,1,'%'],['width','Width',75,140,1,'%'],['clearance','Clearance gap',0,25,.5,' mm'],['cutoff','Alpha cutoff',5,80,1,'%']]){
  const row=make('div','slider'),top=make('div','slider-top'),lab=make('label','',label),out=make('output','',s[field]+unit),input=make('input');
  input.type='range';input.min=min;input.max=max;input.step=step;input.value=s[field];input.setAttribute('aria-label',label);row.append(top,input);top.append(lab,out);area.append(row);
  input.oninput=()=>{s[field]=Number(input.value);out.textContent=s[field]+unit;apply(false);};
  input.onchange=()=>apply(true);
  controls.push(()=>{input.value=s[field];out.textContent=s[field]+unit;input.disabled=field==='clearance'&&!s.fit||field==='cutoff'&&s.mode==='soft';});
 }
 const check=make('label','layer-check'),box=make('input');box.type='checkbox';box.checked=s.fit;box.setAttribute('aria-label','Prevent hair clipping');box.onchange=()=>{s.fit=box.checked;controls.forEach(f=>f());apply(true);};check.append(box,make('span','','Automatic clearance'));area.append(check);
 const clothCheck=make('label','layer-check'),clothBox=make('input');clothBox.type='checkbox';clothBox.checked=s.clothing;clothBox.setAttribute('aria-label','Fit hair over clothing');clothBox.onchange=()=>{s.clothing=clothBox.checked;apply(true);};clothCheck.append(clothBox,make('span','','Fit hair over clothing'));area.append(clothCheck);controls.push(()=>{clothBox.checked=s.clothing;clothBox.disabled=!s.fit;});
 const mode=select(area,'Hair rendering',[['cutout','Alpha cutout (recommended)'],['soft','Soft transparency']],s.mode,v=>{s.mode=v;controls.forEach(f=>f());apply(true);});
 const redrawStructure=renderHairStructure(area,p,s);
 const redrawLocal=renderLocalHair(area,p,s);
 const stat=make('small','layer-stat',hairStat(key));stat.dataset.hairStat=key;area.append(stat);
 const reset=make('button','subtle','Reset hair adjustments');reset.onclick=()=>{Object.assign(s,hairDefaults());box.checked=s.fit;mode.value=s.mode;controls.forEach(f=>f());hairAreaSelection.delete(key);apply(true);redrawStructure();redrawLocal();};area.append(reset);
 area.append(make('p','preview-note','Cutout uses depth-correct hair cards. Clearance fits hair against the resting body and, by default, all visible fitted garments. Turn off clothing clearance for deliberately tucked hair. This is not hair physics. Soft mode restores blended edges, which can still have sorting artifacts.'));
 controls.forEach(f=>f());parent.append(area);updateHairStats();
}
function hairFitSection(parent,expanded=false){
 const hair=activeHair();if(!hair.length)return;
 const group=make('details','group hair-fit-section');group.open=expanded;group.append(make('summary','','Hair fit & rendering'));const rows=make('div','rows');for(const p of hair)renderHairFit(rows,p);group.append(rows);parent.append(group);updateHairStats();
}

function renderBodyHair(){
 const r=details('Body hair',true);r.classList.add('body-hair-controls');
 r.append(make('p','preview-note','Painted hair follows the body UVs. Clothing can conceal it.'));
 const setters=[];
 for(const [key,label] of hairRegions){
  const group=make('details','body-hair-region');group.open=bodyHairExpanded.has(key);
  group.ontoggle=()=>{if(group.open)bodyHairExpanded.add(key);else bodyHairExpanded.delete(key);};
  const summary=make('summary',''),value=make('span','hair-region-value');summary.append(make('span','',label),value);group.append(summary);
  const rows=make('div','body-hair-region-controls');
  const controls={};
  for(const [name,caption] of [['density','Density'],['coverage','Coverage'],['thickness','Thickness']]){
   const row=make('div','slider'),top=make('div','slider-top'),lab=make('label','',caption),out=make('output'),input=make('input');input.type='range';input.min=0;input.max=100;input.step=1;input.id='body-hair-'+key+'-'+name;lab.htmlFor=input.id;input.setAttribute('aria-label',label+' '+caption.toLowerCase());top.append(lab,out);row.append(top,input);rows.append(row);controls[name]={input,out};
   input.oninput=()=>{bodyHair[key][name]=Number(input.value);sync();queueBodyHair();};input.onchange=()=>{bodyHair[key][name]=Number(input.value);sync();queueBodyHair(true);};
  }
  const colorRow=make('div','body-hair-color-row'),lab=make('label','','Color'),color=make('input');color.type='color';color.id='body-hair-'+key+'-color';lab.htmlFor=color.id;color.setAttribute('aria-label',label+' hair color');
  color.oninput=()=>{bodyHair[key].color=color.value;queueBodyHair();};color.onchange=()=>{bodyHair[key].color=color.value;queueBodyHair(true);};
  const reset=make('button','subtle','Reset region');reset.onclick=()=>{bodyHair[key]=defaultBodyHair()[key];sync();queueBodyHair(true);};colorRow.append(lab,color,reset);rows.append(colorRow);group.append(rows);r.append(group);
  function sync(){const state=bodyHair[key];value.textContent=state.density+'%';for(const [name,{input,out}] of Object.entries(controls)){input.value=state[name];out.textContent=state[name]+'%';}color.value=state.color;}
  setters.push(sync);sync();
 }
 const actions=make('div','body-hair-actions'),reset=make('button','subtle','Remove all body hair'),save=make('button','primary','Export skin PNG');reset.onclick=()=>{bodyHair=defaultBodyHair();setters.forEach(s=>s());queueBodyHair(true);};save.onclick=()=>action(exportBodyHairSkin,'Skin PNG exported');actions.append(reset,save);r.append(actions);
 r.append(make('p','preview-note','Exports the complete 2048 × 2048 diffuse skin texture with complexion and body hair adjustments, separately from OBJ. Hair already painted into the original skin remains in the texture.'));
}
async function action(fn,msg){if(busy)return;exitStress();setBusy(true);try{await fn();refreshLayers();status(typeof msg==='function'?msg():msg);}catch(e){console.error(e);status('Could not complete: '+(e.message||'asset unavailable'),'error');}finally{setBusy(false);renderPanel();scheduleRecovery();}}
function renderSkinTone(){
 const overall=details('Complexion',true);
 overall.append(make('p','preview-note','Adjust pigmentation independently of ancestry, body shape and the selected skin. Original texture detail stays in place.'));
 const redraw=()=>queueBodyHair(true,'Skin tone updated');
 function gradeSliders(parent,getGrade,label){
  const sync=[];
  for(const [k,name,lo,hi] of toneControls){
   const row=make('div','slider'),top=make('div','slider-top'),lab=make('label','',name),out=make('output'),reset=make('button','','Reset'),input=make('input');
   input.type='range';input.min=-100;input.max=100;input.step=1;input.setAttribute('aria-label',label+' '+name);input.id='skin-tone-'+label.toLowerCase().replace(/[^a-z]+/g,'-')+'-'+k;lab.htmlFor=input.id;
   const update=()=>{const v=getGrade()[k];input.value=v;out.textContent=(v>0?'+':'')+v;};
   input.oninput=()=>{getGrade()[k]=Number(input.value);update();queueBodyHair(false,'Skin tone updated');};input.onchange=redraw;
   reset.onclick=()=>{getGrade()[k]=0;update();redraw();if(label!=='Overall')updateOptions();};top.append(lab,out,reset);row.append(top,input);
   const ends=make('div','slider-ends');ends.append(make('span','',lo),make('span','',hi));row.append(ends);parent.append(row);sync.push(update);update();
  }
  return ()=>sync.forEach(f=>f());
 }
 const syncOverall=gradeSliders(overall,()=>skinTone.global,'Overall');
 const resetOverall=make('button','subtle','Reset complexion');resetOverall.onclick=()=>{skinTone.global=defaultGrade();syncOverall();redraw();};overall.append(resetOverall);
 const regional=details('Regional skin tones',true);regional.append(make('p','preview-note','Each area adds its own adjustment to the overall complexion. Changes blend gradually into surrounding skin.'));
 const controls=make('div','regional-tone-controls');
 const options=()=>skinRegions.map(([key,name])=>[key,name+(hasGrade(skinTone.regions[key])?' · adjusted':'')]);
 const picker=select(regional,'Skin region',options(),toneRegion,v=>{toneRegion=v;drawRegion();});
 regional.append(controls);
 function updateOptions(){[...picker.options].forEach(o=>{const label=skinRegions.find(([k])=>k===o.value)?.[1];o.textContent=label+(hasGrade(skinTone.regions[o.value])?' · adjusted':'');});}
 function drawRegion(){
  controls.replaceChildren();const text=skinRegions.find(([k])=>k===toneRegion)[1];
  const sync=gradeSliders(controls,()=>skinTone.regions[toneRegion],text);
  controls.oninput=updateOptions;
  const reset=make('button','subtle','Reset this region');reset.onclick=()=>{skinTone.regions[toneRegion]=defaultGrade();sync();updateOptions();redraw();};controls.append(reset);
 }
 drawRegion();
 const resetAll=make('button','subtle','Reset all skin tones');resetAll.onclick=()=>{skinTone=defaultSkinTone();syncOverall();drawRegion();updateOptions();redraw();};
 const save=make('button','primary','Export adjusted skin PNG');save.onclick=()=>action(exportBodyHairSkin,'Skin PNG exported');
 const actions=make('div','body-hair-actions');actions.append(resetAll,save);regional.append(actions);
}
let materialSettings=new Map(),materialTarget='',materialImportReport='';
let referenceProfiles=[],referenceImportNote='';
try{referenceProfiles=readReferenceProfiles(JSON.parse(sessionStorage.getItem('reference-material-recipes-v2')||'null'));referenceImportNote=referenceProfiles.length+' material recipe(s) loaded';}catch{}
const bodyReference=()=>materialSettings.get('body')?.reference||null;
async function refreshBodyReference(){clearTimeout(bodyHairTimer);bodyHairTimer=0;bodyHairRevision++;await bodyHairQueue.catch(()=>{});await bodyHairPainter.apply(skinMaterial(),bodyHair,false,skinTone,bodyReference());}
const skinFinishBase=new WeakMap();
function applySkinFinish(){
 const m=skinMaterial();if(!m)return;
 if(!skinFinishBase.has(m))skinFinishBase.set(m,{shininess:m.shininess,specular:m.specular?.clone(),userData:{...m.userData}});
 const b=skinFinishBase.get(m);m.shininess=b.shininess;if(b.specular)m.specular.copy(b.specular);m.userData={...b.userData};
 const s=materialSettings.get('body');if(s)setFinish(m,s);else m.needsUpdate=true;
}
async function applyAttachmentMaterial(key){
 const p=proxy(key);if(!p?.mesh)return;
 const s=materialSettings.get(key),r=s?.materialId?await library.get(s.materialId):null;
 if(s?.materialId&&r?.kind!=='material')throw Error('Alternative material is not installed');
 await applyMaterials(p.mesh,s,{eye:isNativeEye(key),imported:r});
 if(isHair(key))styleHairMaterials(p.mesh,hairSetting(key));
}
async function updateMaterial(key,patch){
 const old=materialSettings.get(key);
 if(patch===null)materialSettings.delete(key);else materialSettings.set(key,normalizeMaterial({...old,...patch}));
 try{if(key==='body'){await refreshBodyReference();applySkinFinish();}else await applyAttachmentMaterial(key);}
 catch(e){if(old)materialSettings.set(key,old);else materialSettings.delete(key);if(key!=='body')await applyAttachmentMaterial(key);else await refreshBodyReference();throw e;}
}
function clearMaterialSettings(){
 for(const p of human.proxies.children)if(p.mesh)restoreMaterials(p.mesh);
 materialSettings.clear();applySkinFinish();
}
function renderReferenceMaterial(r,target,s,nativeEye,body){
 const group=make('div','reference-material-controls');group.append(make('h3','','Reference color recipe'));
 const picker=make('label','asset-picker primary'),input=make('input');input.type='file';input.setAttribute('aria-label','Import Reference Studio material profiles JSON');picker.append(make('span','','Import Reference Material'),input);group.append(picker);
 input.onchange=async()=>{const file=input.files?.[0];input.value='';if(!file)return;
  try{if(file.size>5*1024*1024)throw Error('Material profile JSON exceeds 5 MB');referenceProfiles=readReferenceProfiles(JSON.parse(await file.text()));referenceImportNote=referenceProfiles.length+' material recipe(s) loaded';try{sessionStorage.setItem('reference-material-recipes-v2',JSON.stringify({format:'reference-material-profiles',version:2,profiles:referenceProfiles}));}catch{}}
  catch(e){referenceImportNote='Import failed: '+e.message;}renderPanel();
 };
 if(referenceImportNote)group.append(make('p','preview-note',referenceImportNote));
 const compatible=referenceProfiles.filter(p=>body?p.family==='Skin':nativeEye?p.family==='Eyes':isHair(target)?['Hair','Other material'].includes(p.family):['Fabric','Other material','Hair','Tattoo / pigment'].includes(p.family));
 const items=compatible.map((p,i)=>[String(i),p.region+' · '+p.family+' · '+p.baseHex]);
 if(items.length){
  const selected=select(group,'Recipe',[['','Choose recipe…'],...items],'0',()=>{});
  const apply=make('button','primary','Apply to selected surface');apply.onclick=()=>{const p=compatible[Number(selected.value)];if(selected.value===''||!p){status('Choose a material recipe first','error');return;}const patch={reference:p,tint:null};if(nativeEye)Object.assign(patch,{materialId:null,irisLeft:null,irisRight:null});action(()=>updateMaterial(target,patch),'Reference recipe applied');};group.append(apply);
 }else if(referenceProfiles.length)group.append(make('p','preview-note','No compatible recipe in this file for the selected surface.'));
 if(s.reference){
  const p=s.reference;group.append(make('strong','',p.region+' · '+p.family+' · '+p.baseHex));
  const bar=make('div','');bar.style.cssText='display:flex;height:24px;border-radius:5px;overflow:hidden;margin:8px 0';
  for(const c of p.fitted){const sw=make('span','');sw.style.flex=String(c.fraction);sw.style.background=c.hex;sw.title=c.role+' '+c.hex;bar.append(sw);}group.append(bar);
  const label=make('label','material-range','Recipe strength'),out=make('output','',p.strength+'%'),slider=make('input');slider.type='range';slider.min=0;slider.max=100;slider.step=5;slider.value=p.strength;slider.setAttribute('aria-label','Recipe strength');slider.oninput=()=>out.textContent=slider.value+'%';slider.onchange=()=>action(()=>updateMaterial(target,{reference:{...p,strength:Number(slider.value)}}),'Recipe strength updated');label.append(out,slider);group.append(label);
  const remove=make('button','subtle','Remove reference recipe');remove.onclick=()=>action(()=>updateMaterial(target,{reference:null}),'Reference recipe removed');group.append(remove);
 }
 group.append(make('p','preview-note',body?'The selected skin recipe is applied across the skin atlas; existing lip and areola pigments are protected approximately. Skin grading and body hair remain adjustable.':nativeEye?'Applies the recipe only to the iris on the bundled eye texture, preserving the pupil and sclera.':'Transfers the palette onto the existing diffuse map, keeping UVs, original texture detail and alpha. A surface without a texture uses the base color only.'));
 r.append(group);
}
function renderMaterials(){
 const panel=$('panel'),head=make('section','asset-library');head.append(make('h2','','Materials'));panel.append(head);
 const worn=human.proxies.children.filter(p=>p.visible&&p.mesh),eyes=worn.find(p=>p.key.startsWith('eyes/'));
 const selectables=[['body','Skin / body'],...worn.map(p=>[p.key,assetName(p.key)])];
 if(!selectables.some(([k])=>k===materialTarget))materialTarget=eyes?.key||'body';
 const eyeButton=make('button','subtle',eyes?'Edit eyes':'Add eyes');
 eyeButton.onclick=()=>{if(eyes){materialTarget=eyes.key;renderPanel();return;}const k=assets.find(k=>/^eyes\/Low-Poly\/[^#]+$/i.test(k))||assets.find(k=>/^eyes\/Low-Poly\//i.test(k));if(k)action(async()=>{await toggle(k,true);materialTarget=k;flush();phoneLayout?.revealPreview();fit('head');},'Eyes added');};
 const tools=make('div','asset-toolbar');tools.append(eyeButton);const lib=make('button','subtle','Add attachments');lib.onclick=()=>showTab('library');tools.append(lib);head.append(tools);
 select(head,'Surface',selectables,materialTarget,v=>{materialTarget=v;renderPanel();});
 const target=materialTarget,s=normalizeMaterial(materialSettings.get(target)),p=proxy(target),nativeEye=isNativeEye(target),body=target==='body';
 const r=details(body?'Skin finish':assetName(target));
 const patch=v=>action(()=>updateMaterial(target,v),'Material updated');
 function range(label,field,min,max,step,initial,unit='',scale=1){
  const row=make('div','material-range'),top=make('div','material-range-label'),lab=make('label','',label),out=make('span','',s[field]===null?'Original':Math.round(s[field]*scale)+unit),input=make('input');
  input.type='range';input.min=min;input.max=max;input.step=step;input.value=s[field]??initial;input.setAttribute('aria-label',label);input.oninput=()=>out.textContent=Math.round(Number(input.value)*scale)+unit;input.onchange=()=>patch({[field]:Number(input.value)});
  const reset=make('button','subtle','Reset');reset.onclick=()=>patch({[field]:['brightness','saturation','ring'].includes(field)?initial:null});top.append(lab,out,reset);row.append(top,input);r.append(row);
 }
 function color(label,field,initial){
  const row=make('div','material-color'),lab=make('label','',label),input=make('input');input.type='color';const both=field==='bothIrises';const value=both?(s.irisLeft===s.irisRight?s.irisLeft:null):s[field];input.value=value||initial;input.setAttribute('aria-label',label);input.onchange=()=>patch(both?{irisLeft:input.value,irisRight:input.value}:{[field]:input.value});lab.append(input);
  const reset=make('button','subtle',value?'Original':'Original ✓');reset.disabled=both?!s.irisLeft&&!s.irisRight:!value;reset.onclick=()=>patch(both?{irisLeft:null,irisRight:null}:{[field]:null});row.append(lab,reset);r.append(row);
 }
 if(body){
  const b=make('button','subtle','Skin colors and textures');b.onclick=()=>showTab('appearance');r.append(b);
 }else{
  const info=materialInfo(p.mesh),imported=[...library.records.values()].filter(x=>x.kind==='material').sort((a,b)=>a.name.localeCompare(b.name));
  if(info.single&&info.names.length>1)select(r,nativeEye?'Iris preset':'Bundled material',[['','Original'],...info.names.map((n,i)=>[String(i),title(n)])],s.variant===null?'':String(s.variant),v=>patch({variant:v===''?null:Number(v),materialId:null,irisLeft:null,irisRight:null}));
  select(r,'Alternative material',[['','Use bundled / original'],...imported.map(x=>[x.id,x.name])],s.materialId||'',v=>patch({materialId:v||null,...(nativeEye&&v?{reference:null}:{})}));
  if(nativeEye&&!s.materialId){
   const inspect=make('button','subtle','Inspect face');inspect.onclick=()=>{phoneLayout?.revealPreview();document.querySelector('[data-view=front]').click();fit('head');};r.append(inspect);
   r.append(make('p','preview-note','Iris controls preserve the pupil and surrounding texture. Left and right refer to the character’s own sides.'));
   color('Both irises','bothIrises','#77664a');color('Left iris','irisLeft','#77664a');color('Right iris','irisRight','#77664a');
   color('Sclera tint','sclera','#fff4ed');
   range('Iris brightness','brightness',50,150,1,100,'%');range('Iris saturation','saturation',0,200,1,100,'%');range('Limbal ring darkness','ring',0,100,1,0,'%');
  }else if(!nativeEye){color('Surface tint','tint','#ffffff');if(isHair(target)){const b=make('button','subtle','Hair color controls');b.onclick=()=>showTab('appearance');r.append(b);}}
  range('Opacity','opacity',0,1,.01,1,'%',100);
 }
 range('Roughness','roughness',0,1,.01,.4,'%',100);
 range('Metallic','metallic',0,1,.01,0,'%',100);
 renderReferenceMaterial(r,target,s,nativeEye,body);
 const reset=make('button','subtle','Restore original material');reset.disabled=!materialSettings.has(target);reset.onclick=()=>action(()=>updateMaterial(target,null),'Original material restored');r.append(reset);
 const section=details('Material library');section.append(make('p','preview-note','Import .mhmat and referenced images together, or a ZIP. Choose a compatible UV layout; material imports do not add geometry. Preview gloss and metallic are approximate; GLB stores PBR values.'));
 const picker=make('label','asset-picker primary'),input=make('input');input.type='file';input.multiple=true;input.setAttribute('aria-label','Import material files or ZIP');picker.append(make('span','','Import materials'),input);section.append(picker);
 input.onchange=()=>{const files=Array.from(input.files||[]);input.value='';if(!files.length)return;action(async()=>{let n=0,duplicates=0;const result=await inspectMaterialFiles(await readAssetFiles(files),{onRecord:async r=>{if(library.records.has(r.id)){duplicates++;return;}await library.write([r]);n++;}});materialImportReport=n+' imported · '+duplicates+' already present'+(result.errors.length?' · '+result.errors.join('; '):'');},'Material import finished');};
 if(materialImportReport)section.append(make('p','asset-report',materialImportReport));
 const saved=[...library.records.values()].filter(x=>x.kind==='material').sort((a,b)=>a.name.localeCompare(b.name));
 for(const item of saved){const row=make('div','material-color'),name=make('span','',item.name),del=make('button','subtle','Delete');del.onclick=()=>{if(!confirm('Delete this material? Projects using it will need a library backup.'))return;action(async()=>{for(const [k,v] of materialSettings)if(v.materialId===item.id)await updateMaterial(k,{materialId:null});await library.remove(item.id);},'Material deleted');};row.append(name,del);section.append(row);}
 const backup=make('button','subtle','Backup asset and material library');backup.disabled=!library.records.size;backup.onclick=()=>action(async()=>download('character-studio-assets.zip',await library.backup(),'application/zip'),'Library backup downloaded');section.append(backup);
}

let previousProjectionShape=null,projectionReceipt='';
function currentProjectionGeometry(){return projectionGeometry(human.modifiers.exportConfig(),human.targets.experimentalDirectFit);}
function assignProjectionShape(values,directFit=null){
 const validated=checkedDirectFit(directFit);
 const children=human.modifiers.children,ancestry=['macrodetails/African','macrodetails/Asian','macrodetails/Caucasian'];
 const all=ancestry.every(k=>Number.isFinite(values[k])&&children[k]);
 if(all){const f=human.factors,old=f.blockEthnicUpdates;f.blockEthnicUpdates=true;try{for(const k of ancestry)children[k].setValue(Math.max(0,Math.min(1,values[k])));}finally{f.blockEthnicUpdates=old;}}
 for(const [k,v] of Object.entries(values)){const m=children[k];if(m&&Number.isFinite(v)&&!(all&&ancestry.includes(k)))m.setValue(Math.max(m.min,Math.min(m.max,v)));}
 human.targets.experimentalDirectFit=validated;
}
function applyProjectionShape(values,directFit=null,mesh=null){
 const before=currentProjectionGeometry(),verts=human.mesh.geometry.vertices,vertices=snapshotVertices(verts,bodyIndices);
 let lo=Infinity,hi=-Infinity;for(const i of bodyIndices){lo=Math.min(lo,verts[i].y);hi=Math.max(hi,verts[i].y);}
 const headIds=Array.from(bodyIndices).filter(i=>verts[i].y>=lo+(hi-lo)*.86),headBefore=snapshotVertices(verts,headIds);
 const source=checkedProjectionMesh(mesh);let verified=null,initial=null,corrected=false;
 try{
  assignProjectionShape(values,directFit);flush();sync();
  let after=currentProjectionGeometry(),remaining=shapeDifferences(after.modifiers,values);
  if(directFit&&remaining.length&&!source)throw Error('Not all bake-time modifier values were applied.');
  if(source){
   initial=projectionMeshComparison(human.mesh.geometry,source);
   if(initial.maxCm>meshToleranceCm){
    const correction=correctionForMesh(human.mesh.geometry,source,after.experimentalDirectFit);
    human.targets.experimentalDirectFit=checkedDirectFit(correction);flush();sync();corrected=true;
   }
   verified=projectionMeshComparison(human.mesh.geometry,source);
   if(verified.maxCm>meshToleranceCm)throw Error('Actual fitted mesh did not match the bake ('+verified.maxCm.toFixed(3)+' cm maximum difference).');
  }
  after=currentProjectionGeometry();
  return {changed:shapeDifferences(before.modifiers,after.modifiers),remaining,directChanged:!sameDirectFit(before.experimentalDirectFit,after.experimentalDirectFit),directActive:!!after.experimentalDirectFit,motion:meshDisplacement(vertices,human.mesh.geometry.vertices,bodyIndices),headMotion:meshDisplacement(headBefore,human.mesh.geometry.vertices,headIds),verified,initial,corrected};
 }catch(e){assignProjectionShape(before.modifiers,before.experimentalDirectFit);flush();sync();throw Error(e.message+' Previous geometry restored.');}
}
function projectionResult(result,prefix){
 const n=result.changed.length,extra=result.remaining.length?' · '+result.remaining.length+' requested values still differ':'',largest=result.changed.slice(0,4).map(x=>(modifierCatalog.find(d=>d.mod===x.key)?.label||x.key)+' '+(x.delta>0?'+':'')+x.delta.toFixed(3));
 const exact=result.verified?' · '+result.verified.count+' actual vertices verified, max difference '+result.verified.maxCm.toFixed(3)+' cm'+(result.corrected?' (corrected '+result.initial.maxCm.toFixed(2)+' cm mismatch)':''):' · legacy bake: actual vertex positions not available';
 const direct=result.directActive?' · direct geometry applied':result.directChanged?' · direct geometry cleared':'';
 return prefix+' · '+(n?n+' sliders changed'+(largest.length?' ('+largest.join(', ')+')':''):'0 sliders changed')+direct+((n||result.directChanged)?' · '+(result.motion.moved?result.motion.moved+' vertices moved, maximum '+result.motion.maxCm.toFixed(2)+' cm':'No measurable vertex movement'):' · fitting parameters unchanged')+extra+' · head region: '+result.headMotion.moved+'/'+result.headMotion.total+' vertices moved, max '+result.headMotion.maxCm.toFixed(2)+' cm'+exact;
}
function renderAppearance(){
 if(assetRecord(skin)?.hasReferenceShape){
  const inspect=make('button','primary',inspectProjection?'Return to lit preview':'Inspect baked face (unlit)');
  inspect.onclick=()=>{inspectProjection=!inspectProjection;inspectGeometry=false;if(inspectProjection){phoneLayout?.revealPreview();document.querySelector('[data-view=front]').click();fit('head');}renderPanel();};
  $('panel').append(inspect,make('p','preview-note',inspectProjection?'Showing the original diffuse texture without scene lighting or complexion edits. Export is unchanged.':'Compare the original photographed texture without lighting or complexion edits.'));
  const geometry=make('button','',inspectGeometry?'Return to textured preview':'Inspect geometry without texture');
  geometry.onclick=()=>{inspectGeometry=!inspectGeometry;inspectProjection=false;if(inspectGeometry){phoneLayout?.revealPreview();document.querySelector('[data-view=front]').click();fit('head');}renderPanel();};$('panel').append(geometry);
  let verification='Legacy bake · fitting parameters only. Rebake to transfer and verify actual vertex coordinates.';
  if(loadedProjectionGeometry?.mesh){try{const v=projectionMeshComparison(human.mesh.geometry,loadedProjectionGeometry.mesh);verification=v.maxCm<=meshToleranceCm?'Verified '+v.count+' actual vertices against the baked mesh (maximum difference '+v.maxCm.toFixed(3)+' cm).':'Geometry differs from the baked mesh by up to '+v.maxCm.toFixed(2)+' cm. Match shape below.';}catch(e){verification=e.message;}}
  $('panel').append(make('p','preview-note',projectionUpdatePending?'A newer bake is available. Apply its skin and geometry together below.':verification));
 }
 if(projectionReceipt)$('panel').append(make('p','preview-note','Last projection transfer: '+projectionReceipt));
 generatedHairControls($('panel'));
 const materialLink=make('button','primary','Edit eyes and materials');materialLink.onclick=()=>{materialTarget='';showTab('materials');};$('panel').append(materialLink);
 const r=details('Skin');select(r,'Skin texture',[...skinChoices.map(p=>[p,p===alignedFemaleSkin?'Young Caucasian Female · Aligned (2048 px)':p===originalFemaleSkin?'Young Caucasian Female · Original (512 px)':title(p.split('/').pop())]),...[...library.records.values()].filter(r=>r.kind==='skin').map(r=>[libraryKey(r),r.name+' · imported'])],skin,v=>action(()=>changeSkin(v),'Skin updated'));
 const pngTools=make('div','rows'),exportPNG=make('button','','Export original skin PNG');exportPNG.onclick=()=>action(exportOriginalSkinPNG,'Original diffuse PNG exported');pngTools.append(exportPNG);
 for(const replace of [true,false]){
  const b=make('button',replace?'primary':'',replace?'Replace skin from PNG':'Import PNG as new skin'),input=make('input');input.type='file';input.accept='.png,image/png';input.hidden=true;b.disabled=replace&&!isImportedSkin(skin);b.onclick=()=>input.click();
  input.onchange=()=>{const file=input.files?.[0];input.value='';if(file){let message='';action(async()=>{message=await importSkinPNG(file,replace);},()=>message);}};pngTools.append(b,input);
 }
 pngTools.append(make('p','preview-note','Use a square PNG with the existing MakeHuman UV layout. Replacement retains the installed skin ID and bake geometry. Original PNG excludes complexion and body-hair edits.'));r.append(pngTools);
 r.append(make('p','preview-note','Aligned skin corrects the original female texture landmarks. Existing projects keep their selected skin; switch here to compare.'));
 if(human.targets.experimentalDirectFit)r.append(make('p','preview-note','Direct reference geometry is active. Shape sliders edit this fitted character; Reset shape removes the direct deformation.'));
 if(assetRecord(skin)?.hasReferenceShape){
  r.append(make('p','preview-note','This projected skin includes the exact neutral shape used at bake time. Apply it to align the mesh with the texture without replacing existing assets or pose.'));
  const match=make('button','primary',projectionUpdatePending?'Apply updated skin + shape':'Match shape to projected skin');match.onclick=()=>{let message='Shape match cancelled';return action(async()=>{const rec=await library.get(recordId(skin)),bake=geometryFromSkin(rec),pending=shapeDifferences(human.modifiers.exportConfig(),bake.modifiers),directChanged=!sameDirectFit(human.targets.experimentalDirectFit,bake.experimentalDirectFit);if(projectionGeometryMatches(bake)&&!projectionUpdatePending){message=projectionReceipt=bake.mesh?'Actual vertices already match '+rec.name:'Fitting parameters already match; rebake to verify actual vertices.';return;}if(!confirm('Apply the exact bake geometry ('+pending.length+' differing sliders'+(directChanged?' and direct deformation':'')+')? Skin, attachments and pose are retained.'))return;const previous=currentProjectionGeometry();const result=applyProjectionShape(bake.modifiers,bake.experimentalDirectFit,bake.mesh);try{await changeSkin(skin);}catch(e){applyProjectionShape(previous.modifiers,previous.experimentalDirectFit);throw e;}previousProjectionShape=previous;message=projectionReceipt=projectionResult(result,rec.name);},()=>message);};r.append(match);
 }
 if(previousProjectionShape){const undo=make('button','','Undo shape match');undo.onclick=()=>action(async()=>{if(!confirm('Restore the shape from before the match? This also replaces any subsequent shape slider edits.'))return;applyProjectionShape(previousProjectionShape.modifiers,previousProjectionShape.experimentalDirectFit);previousProjectionShape=null;projectionReceipt='Previous shape restored · current texture may need rebaking.';},'Previous shape restored');r.append(undo);}
 renderSkinTone();
 const groom=make('section','body-overview');groom.append(make('h2','','Surface Studio'));const launch=make('button','primary','Open Surface Studio');launch.onclick=()=>{try{sessionStorage.setItem('hair-studio-handoff-v1',JSON.stringify(projectSnapshot()));}catch{}saveRecovery();location.href='./hair/?current=1';};groom.append(launch,make('p','preview-note','Edit layered hair growth, tattoos and pigmentation on the 3D skin, then bake a reusable skin texture.'));$('panel').append(groom);
 hairFitSection($('panel'),true);renderBodyHair();
 const link=make('button','primary','Open asset library');link.onclick=()=>showTab('library');r.append(link);
 const imported=human.proxies.children.filter(p=>p.visible&&recordId(p.key));
 if(imported.length){const section=details('Installed attachments');for(const p of imported){const row=make('div','asset-row');row.append(make('span','',assetName(p.key)));const b=make('button','subtle','Remove');b.onclick=()=>action(()=>toggle(p.key,false),'Attachment removed');row.append(b);section.append(row);}if(imported.some(p=>isHair(p.key)))renderHairColor(section,true);}
 const groups={};for(const key of assets.filter(k=>essentials.has(k)||proxy(k)?.visible)){const g=key.split('/')[0];(groups[g]??=[]).push(key);}
 for(const [g,keys] of Object.entries(groups).sort(([a],[b])=>a==='hair'?-1:b==='hair'?1:0)){
 const p=details(g,g==='hair'||g==='clothes');
 if(g==='clothes'){const checks=make('div','checks');for(const k of keys){const lab=make('label');const box=make('input');box.type='checkbox';box.checked=!!proxy(k)?.visible;box.onchange=()=>action(()=>toggle(k,box.checked),'Wardrobe updated');lab.append(box,make('span','',assetName(k)));checks.append(lab);}p.append(checks);}
 else{const active=keys.find(k=>proxy(k)?.visible)||'';select(p,title(g),[['','None'],...keys.map(k=>[k,assetName(k)])],active,v=>action(async()=>{for(const p of human.proxies.children)if(p.visible&&p.key!==v&&(g==='hair'?isHair(p.key):keys.includes(p.key)))await toggle(p.key,false);if(v)await toggle(v,true);},'Appearance updated'));if(g==='hair')renderHairColor(p,!!active);}
 }
}
function renderLibrary(){
 const panel=$('panel'),section=make('section','asset-library');
 section.append(make('h2','','Asset library'));
 const tools=make('div','asset-toolbar asset-import-toolbar');
 // Use actual, touchable native file controls. iOS Files providers can
 // reject synthetic clicks on hidden inputs or extension-only accept lists.
 const importFiles=async files=>{
  if(!files.length||busy)return;
  setBusy(true);importReport=null;let added=0,duplicates=0;
  const progress=make('p','asset-import-progress');progress.setAttribute('role','status');tools.after(progress);
  const update=message=>{progress.textContent=message;status(message,'busy');};
  try{
   update('Reading '+files.map(f=>f.name).join(', ')+'…');
   await new Promise(resolve=>setTimeout(resolve,20));
   const incoming=await readAssetFiles(files);
   update('Checking MakeHuman assets…');
   const result=await inspectFiles(incoming,human.mesh.geometry.vertices.length,{
    onProgress:(i,n,name)=>update('Importing '+i+' of '+n+' · '+name),
    onRecord:async r=>{if(library.records.has(r.id)){duplicates++;return;}await library.write([r]);added++;}
   });
   importReport={added,duplicates,errors:result.errors};
   libraryMode='installed';libraryFilter='';libraryCategory='';
   status(added||duplicates?'Asset import finished':'No compatible assets installed',added||duplicates?'ready':'error');
  }catch(e){console.error(e);importReport={added,duplicates,errors:[(e.name==='QuotaExceededError'?'Device storage is full. The assets already installed were kept. ': '')+(e.message||String(e))]};status('Asset import failed','error');libraryMode='installed';libraryFilter='';libraryCategory='';}
  finally{setBusy(false);renderPanel();}
 };
 function filePicker(label,accessible,multiple,primary=false){
  const control=make('label','asset-picker'+(primary?' primary':'')),picker=make('input');
  picker.type='file';picker.multiple=multiple;picker.setAttribute('aria-label',accessible);
  // No accept filter: ZIP MIME types vary between iOS Files providers.
  // Validate the actual extension and contents after selection instead.
  picker.onchange=()=>{const files=Array.from(picker.files||[]);picker.value='';importFiles(files);};
  control.append(make('span','',label),picker);return control;
 }
 const zipPicker=filePicker('Import ZIP','Import ZIP archive',false,true),filesPicker=filePicker('Import files','Import asset files',true);
 const backup=make('button','subtle','Backup library');backup.disabled=!library.records.size;backup.onclick=()=>action(async()=>download('character-studio-assets.zip',await library.backup(),'application/zip'),'Library backup downloaded');
 const external=make('a','asset-link','Browse MakeHuman asset packs');external.href='https://download.makehumancommunity.org/assets/assetpacks/index.html';external.target='_blank';external.rel='noopener noreferrer';
 const layersButton=make('button','subtle','Manage layers');layersButton.onclick=()=>showTab('layers');tools.append(zipPicker,filesPicker,backup,layersButton);section.append(tools,external,make('p','preview-note','Import a ZIP or extracted asset files. Installed assets stay on this device.'));
 if(libraryError)section.append(make('p','asset-warning',libraryError));
 if(importReport){const report=make('details','asset-report');report.open=false;report.append(make('summary','',importReport.added+' installed · '+importReport.duplicates+' already present · '+importReport.errors.length+' skipped'));for(const e of importReport.errors.slice(0,80))report.append(make('p','',e));if(importReport.errors.length>80)report.append(make('p','','More skipped entries not shown.'));section.append(report);}
 const tabs=make('div','asset-modes');for(const [key,label] of [['installed','Installed ('+[...library.records.values()].filter(r=>r.kind!=='material').length+')'],['built-in','Built-in'],['active','On character']]){const b=make('button',libraryMode===key?'selected':'',label);b.onclick=()=>{libraryMode=key;libraryFilter='';libraryCategory='';renderPanel();};tabs.append(b);}section.append(tabs);
 hairFitSection(section,false);
 const search=make('input','asset-search');search.type='search';search.placeholder='Filter by name or category';search.value=libraryFilter;search.setAttribute('aria-label','Search assets');section.append(search);
 const filters=make('div','asset-filters'),categoryLabel=make('label','','Category'),categorySelect=make('select'),sortLabel=make('label','','Sort by'),sortSelect=make('select');
 categorySelect.setAttribute('aria-label','Asset category');sortSelect.setAttribute('aria-label','Sort assets');
 categoryLabel.append(categorySelect);sortLabel.append(sortSelect);filters.append(categoryLabel,sortLabel);section.append(filters);
 const local=[...library.records.values()].filter(r=>r.kind!=='material').map(r=>({key:libraryKey(r),label:r.name,original:r.originalName||r.name,category:r.category,record:r}));
 const built=assets.map(k=>({key:k,label:assetName(k),original:title(k.split('/')[1]),category:title(k.split('/')[0])}));
 const source=libraryMode==='installed'?local:libraryMode==='built-in'?built:[...local,...built].filter(a=>a.record?.kind==='skin'?skin===a.key:proxy(a.key)?.visible);
 for(const [value,label] of [['','All categories'],...[...new Set(source.map(a=>a.category))].sort().map(c=>[c,c])]){const o=make('option','',label);o.value=value;categorySelect.append(o);}
 if(![...categorySelect.options].some(o=>o.value===libraryCategory))libraryCategory='';
 categorySelect.value=libraryCategory;categorySelect.onchange=()=>{libraryCategory=categorySelect.value;updateList();};
 for(const [value,label] of [['category','Category · A–Z'],['az','Name · A–Z'],['za','Name · Z–A']]){const o=make('option','',label);o.value=value;sortSelect.append(o);}
 sortSelect.value=catalogPrefs.sort;sortSelect.onchange=()=>{catalogPrefs.sort=sortSelect.value;saveCatalogPrefs();updateList();};
 const list=make('div','asset-list');section.append(list);panel.append(section);
 function updateList(){
  stopThumbnailObserver();list.replaceChildren();const entries=sortedAssets(source,libraryFilter,libraryCategory,catalogPrefs.sort);
  if(!entries.length){list.append(make('p','empty',libraryMode==='installed'?'No matching installed assets. Import a ZIP to get started.':'No matching assets.'));return;}
  let group='';for(const a of entries){
   if(catalogPrefs.sort==='category'&&a.category!==group){group=a.category;list.append(make('h3','asset-category-heading',group));}
   const row=make('div','asset-row catalog-row'),info=make('div','asset-info'),buttons=make('div','asset-row-actions');info.append(make('strong','',a.label),make('small','',a.category+(a.record?.kind==='skin'?' · diffuse texture':a.record?' · '+a.record.vertices.toLocaleString()+' vertices':' · bundled')));if(a.record?.meta.author||a.record?.meta.license)info.append(make('small','',[a.record.meta.author,a.record.meta.license].filter(Boolean).join(' · ')));row.append(assetThumbnail(a),info,buttons);
   if(a.record?.kind==='skin'){
    const on=skin===a.key,b=make('button',on?'subtle':'',on?'Applied':'Apply');b.disabled=on;b.setAttribute('aria-label',(on?'Applied ':'Apply ')+a.label);b.onclick=()=>action(()=>changeSkin(a.key),'Skin updated');buttons.append(b);
   }else{
   const on=!!proxy(a.key)?.visible,b=make('button',on?'subtle':'',on?'Remove':'Wear');b.setAttribute('aria-label',(on?'Remove ':'Wear ')+a.label);b.onclick=()=>action(async()=>{if(!on){const group=a.key.split('/')[0],single=['eyes','eyebrows','eyelashes','teeth','tongue'].includes(group);for(const p of human.proxies.children)if(p.visible&&p.key!==a.key&&(isHair(a.key)?isHair(p.key):single&&p.key.startsWith(group+'/')))await toggle(p.key,false);}await toggle(a.key,!on);flush();},on?'Attachment removed':'Attachment added');buttons.append(b);
   }
   const rename=make('button','subtle','Rename');rename.setAttribute('aria-label','Rename '+a.label);rename.onclick=()=>renameAsset(a);buttons.append(rename);
   if(a.record){const del=make('button','subtle','Delete');del.setAttribute('aria-label','Delete '+a.label);del.onclick=()=>{if(!confirm('Delete '+a.label+' from this device? Saved projects using it will require a library backup.'))return;action(async()=>{if(skin===a.key)await changeSkin(alignedFemaleSkin);const p=proxy(a.key);if(p){await toggle(a.key,false);human.proxies.remove(p);p.dispose();}layerEntries=layerEntries.filter(e=>e.key!==a.key);layerDirty=true;hairSettings.delete(a.key);materialSettings.delete(a.key);await library.remove(a.record.id);thumbnailCache.delete(a.key);},'Asset deleted');};buttons.append(del);}list.append(row);
  }
 }
 search.oninput=()=>{libraryFilter=search.value;updateList();};updateList();
}
function clearChestGuides(){
 if(!chestGuideGroup)return;
 for(const line of chestGuideGroup.children){line.geometry.dispose();line.material.dispose();}
 scene.remove(chestGuideGroup);chestGuideGroup=null;
}
function updateChestGuides(){
 clearChestGuides();
 if(current!=='chest'||!chestGuides||pose||!chestData||!human?.mesh)return;
 human.updateMatrixWorld(true);
 const group=new THREE.Group();
 for(const path of chestData.lines){
  const geom=new THREE.Geometry();
  geom.vertices=path.points.map(p=>human.mesh.localToWorld(new THREE.Vector3(...p)));
  const line=new THREE.Line(geom,new THREE.LineBasicMaterial({color:path.color,depthTest:false,transparent:true,opacity:.88}));
  line.renderOrder=200;group.add(line);
 }
 chestGuideGroup=group;scene.add(group);
}
function probeChestRange(def,m,out){
 if(busy)return;
 const mods=human.modifiers.children,peer=symmetryEnabled?mods[symmetryPairs.get(def.mod)]:null;
 const starting=m.getValue(),peerStart=peer?.getValue();
 if(!Number.isFinite(starting)||(peer&&!Number.isFinite(peerStart))){out.hidden=false;out.textContent='Current slider value unavailable; range not measured.';return;}
 // Entire probe runs synchronously: no intermediate frame, project save,
 // layer fit, or user event can see a temporary sample.
 out.hidden=false;out.textContent='Measuring…';
 const rebake=()=>{human.targets.lastBake=0;human.onBeforeRender();};
 try{
  const bounds=sampleSliderRange({min:m.min,max:m.max,current:starting,
   apply:v=>{applySymmetricModifier(mods,symmetryPairs,def.mod,v,symmetryEnabled);rebake();},
   read:()=>chestGeometry(human.mesh.geometry.vertices,human.mesh.geometry).values,
   restore:()=>{m.setValue(starting);if(peer&&Number.isFinite(peerStart))peer.setValue(peerStart);rebake();}
  });
  flush();sync();const parts=rangeKeys.filter(k=>bounds[k]&&Math.abs(bounds[k][1]-bounds[k][0])>=.05).map(k=>{const [lo,hi]=bounds[k];return (measureNames[k]||k)+': '+imperial(lo)+' – '+imperial(hi);});
  out.replaceChildren(make('strong','','Sampled range · current shape'));
  if(parts.length)for(const part of parts)out.append(make('span','',part));else out.append(make('span','','No measured chest change ≥ 0.05 cm.'));
 }catch(e){console.error(e);out.textContent='Could not measure range; original slider value restored.';flush();sync();}
}
function renderChest(){
 const panel=$('panel'),head=make('section','build-heading chest-head');
 head.append(make('h2','','Chest & bust'),make('p','preview-note','Adjust frame, composition, fullness and shape together. All controls edit the same underlying morphs; no size constraints are imposed.'));
 const tools=make('div','chest-tools');
 for(const [view,label] of [['front','Front close-up'],['side','Side close-up']]){
  const b=make('button','subtle',label);b.onclick=()=>{phoneLayout?.revealPreview();document.querySelector('[data-view='+view+']').click();fit('chest');};tools.append(b);
 }
 const check=make('input');check.type='checkbox';check.checked=chestGuides;check.onchange=()=>{chestGuides=check.checked;updateChestGuides();};
 const guide=make('label','layer-check');guide.append(check,make('span','','Measurement guides'));tools.append(guide);
 if(pose){const rest=make('button','subtle','Return preview to rest pose');rest.onclick=()=>{setPreviewPose('');pose='';updateChestGuides();renderPanel();};tools.append(rest);}
 head.append(tools);
 if(pose)head.append(make('p','preview-note','Guides are hidden in posed previews. Measurements remain neutral-body values.'));
 const watch=make('div','build-watch chest-watch');
 for(const [key,label] of chestMetrics){
  const cell=make('div','build-measure'),value=make('strong'),alt=make('small');value.dataset.measure=key;value.dataset.units='decimal-in';alt.dataset.measure=key;cell.append(make('small','',label),value,alt);watch.append(cell);
 }
 head.append(watch);braReadout(head);
 head.append(make('p','preview-note','Teal: bust tape. Amber: underbust tape. Blue: landmark separation and height. Violet: forward projection relative to the underbust contour, not true breast thickness. Apex-to-underbust height is not total breast height.'));
 head.append(make('p','preview-note','Drag a slider for live measurement changes. “Measure range” samples five positions plus the current value with the other morphs held fixed, then restores your shape. Results are invalidated when the shape changes.'));
 const summary=make('div','chest-sticky');
 for(const [key,label] of [['bust-circ','Bust'],['underbust-circ','Underbust'],['bust-difference','Difference']]){const item=make('div',''),v=make('strong');v.dataset.measure=key;v.dataset.units='decimal-in';item.append(make('small','',label),v);summary.append(item);}
 const braItem=make('div',''),braVal=make('strong');braVal.dataset.chestBra='true';braItem.append(make('small','','US bra'),braVal);summary.append(braItem);
 panel.append(summary,head);
 for(const stage of chestStages){
  const entries=chestEntries(modifierCatalog,stage);if(!entries.length)continue;
  const rows=details(stage.name,true);rows.append(make('p','preview-note',stage.description));
  entries.forEach(d=>slider(rows,d));
 }
 sync();
}
function renderBuild(){
 const panel=$('panel'),nav=make('section','build-guide'),header=make('div','section-heading');if(projectionReceipt)panel.append(make('p','preview-note','Last projection transfer: '+projectionReceipt));
 header.append(make('h2','','Build sequence'),make('span','step-count',(buildStep+1)+' / '+buildSteps.length));nav.append(header);
 const stepList=make('div','build-steps');
 buildSteps.forEach((s,i)=>{const b=make('button',i===buildStep?'selected':'');b.setAttribute('aria-label','Step '+(i+1)+' '+s.name);b.setAttribute('aria-current',i===buildStep?'step':'false');b.append(make('span','step-num',String(i+1)),make('span','',s.name));b.onclick=()=>{buildStep=i;panel.scrollTop=0;renderPanel();};stepList.append(b);});
 nav.append(stepList,make('p','preview-note','Suggested order, not a lock. Jump to any step or use All sliders.'));const refLink=make('a','asset-link','Fit a character from reference photos');refLink.href='./reference/';nav.append(refLink);panel.append(nav);
 const step=buildSteps[buildStep],heading=make('section','build-heading');heading.append(make('h2','',step.name),make('p','preview-note',step.description));panel.append(heading);
 if(buildStep===0)renderSummary();
 if(step.watch.length){
  const watch=make('div','build-watch');for(const k of step.watch){const cell=make('div','build-measure');const val=make('strong','');val.dataset.measure=k;val.dataset.units='imperial';cell.append(make('small','',measureNames[k]||k),val);watch.append(cell);}heading.append(watch);
  if(buildStep===3){braReadout(heading);renderClothingReadout(heading,make);const chest=make('button','subtle','Open Chest & bust workspace');chest.onclick=()=>showTab('chest');heading.append(chest);}if(buildStep===2)profileCards(heading);
 }
 if(buildStep<5){
  const defs=stepEntries(modifierCatalog,buildStep),groups=groupModifiers(defs);for(const [i,g] of groups.entries()){const rows=details(g.label,i<2);if(buildStep===1&&g.label==='Rib cage & torso')rows.append(make('p','preview-note','Adjust torso width and depth first, then fine-check underbust and front chest width. These morphs can affect other dimensions.'));if(buildStep===3&&g.label==='Breast fullness & shape')rows.append(make('p','preview-note','Set fullness before shape and position; if the underbust is off, return to Body frame.'));g.entries.forEach(d=>slider(rows,d));}sync();
 }else if(buildStep===5)renderAppearance();
 else if(buildStep===6)renderLayers();
 else{
  const area=make('section','asset-library');const save=make('button','primary','Save editable project');save.onclick=()=>$('save').click();const assetsBtn=make('button','', 'Open asset library / backup');assetsBtn.onclick=()=>showTab('library');const obj=make('button','subtle','Export base mesh OBJ');obj.onclick=exportBaseOBJ;const glb=make('button','primary','Export fitted character GLB');glb.onclick=()=>$('export').click();area.append(glb,save,assetsBtn,obj,make('p','preview-note','GLB includes the body, visible fitted layers and textures. Optionally include the native MakeHuman skeleton; animation retargeting may need joint mapping. Save JSON to retain editability.'));panel.append(area);
 }
 const paging=make('div','build-page');const prev=make('button','subtle','← Previous'),next=make('button','primary','Next →');prev.disabled=buildStep===0;next.disabled=buildStep===buildSteps.length-1;prev.onclick=()=>{buildStep--;panel.scrollTop=0;renderPanel();};next.onclick=()=>{buildStep++;panel.scrollTop=0;renderPanel();};paging.append(prev,next);panel.append(paging);
}
function renderLayers(){
 generatedHairControls($('panel'));
 syncLayers();const panel=$('panel'),section=make('section','layer-stack'),head=make('div','section-heading');head.append(make('h2','','Layer stack'));section.append(head);
 const tools=make('div','asset-toolbar');const add=make('button','primary','Add from assets');add.onclick=()=>showTab('library');const fitAll=make('button','subtle','Fit all layers');fitAll.onclick=()=>action(async()=>{for(const e of layerEntries)if(isClothing(e.key)&&proxy(e.key)?.visible)e.fit=true;for(const p of activeHair()){const s=hairSetting(p.key);s.fit=s.clothing=true;}layerDirty=true;},'Clothing and hair fitted');tools.append(add,fitAll);section.append(tools);
 section.append(make('p','preview-note','Inner → outer. Fit all layers checks faces, edges and vertices against the body and earlier clothing, then fits hair over the finished stack. Reorder garments to tuck a shirt into pants or place it over them.'));
 const clothing=layerEntries.filter(e=>isClothing(e.key)),other=layerEntries.filter(e=>!isClothing(e.key));
 const reset=make('button','subtle','Reset clothing fitting');reset.onclick=()=>action(async()=>{for(const e of layerEntries)Object.assign(e,layerDefaults());layerDirty=true;},'Layer fitting reset');section.append(reset);
 const body=make('div','layer-body');body.append(make('strong','','Base body'),make('small','','Inner surface · fixed'));section.append(body);
 function row(e,i,clothes){
  const card=make('div','layer-card'),line=make('div','layer-top'),info=make('div','asset-info'),name=assetName(e.key),visible=!!proxy(e.key)?.visible;
  info.append(make('strong','',name),make('small','',clothes?'Layer '+(i+1)+(visible?' · visible':' · hidden'):(visible?'Attached':'Hidden')));line.append(info);
  const hide=make('button','subtle',visible?'Hide':'Show');hide.setAttribute('aria-label',(visible?'Hide ':'Show ')+name);hide.onclick=()=>action(()=>toggle(e.key,!visible,true),visible?'Layer hidden':'Layer shown');line.append(hide);
  const remove=make('button','subtle','Remove');remove.setAttribute('aria-label','Remove layer '+name);remove.onclick=()=>action(()=>toggle(e.key,false),'Layer removed');line.append(remove);card.append(line);
  if(clothes){
   const controls=make('div','layer-order'),inner=make('button','subtle','↑ Inward'),outer=make('button','subtle','↓ Outward');inner.disabled=i===0;outer.disabled=i===clothing.length-1;inner.setAttribute('aria-label','Move '+name+' inward');outer.setAttribute('aria-label','Move '+name+' outward');
   function move(delta){const a=layerEntries.indexOf(e),b=layerEntries.indexOf(clothing[i+delta]);if(b<0)return;[layerEntries[a],layerEntries[b]]=[layerEntries[b],layerEntries[a]];layerDirty=true;refreshLayers();renderPanel();status('Layer order changed');}
   inner.onclick=()=>move(-1);outer.onclick=()=>move(1);controls.append(inner,outer);card.append(controls);
   const options=make('details','layer-options');options.open=e.fit||e.offset!==0;options.append(make('summary','','Fitting controls'));const contents=make('div','layer-fit');
   for(const [key,label,max] of [['offset','Surface offset',25],['clearance','Clearance gap',10]]){const r=make('div','slider'),top=make('div','slider-top'),lab=make('label','',label),out=make('output','',e[key].toFixed(1)+' mm'),input=make('input');input.type='range';input.min=0;input.max=max;input.step=.5;input.value=e[key];input.setAttribute('aria-label',name+' '+label.toLowerCase());top.append(lab,out);r.append(top,input);input.oninput=()=>{out.textContent=Number(input.value).toFixed(1)+' mm';};input.onchange=()=>action(async()=>{e[key]=Number(input.value);layerDirty=true;},'Layer fitting updated');contents.append(r);}
   const check=make('label','layer-check'),box=make('input');box.type='checkbox';box.checked=e.fit;box.setAttribute('aria-label','Fit '+name+' to inner surfaces');box.onchange=()=>action(async()=>{e.fit=box.checked;layerDirty=true;},'Layer fitting updated');check.append(box,make('span','','Fit to inner surfaces'));contents.append(check);const stat=make('small','layer-stat');stat.dataset.layerStat=e.key;contents.append(stat);options.append(contents);card.append(options);
  }
  section.append(card);
 }
 clothing.forEach((e,i)=>row(e,i,true));
 if(!clothing.length)section.append(make('p','empty','No clothing layers. Add garments from Assets.'));
 if(other.length){section.append(make('h3','measure-heading','Other attachments'));other.forEach((e,i)=>row(e,i,false));}
 section.append(make('p','preview-note','Fitting remains a bounded rest-mesh approximation. Complex intersections, very coarse meshes and posed garments may still need adjustment. GLB export bakes the fitted visible layers; original assets and body sliders remain unchanged.'));panel.append(section);hairFitSection(panel,true);updateLayerStats();
}
let expressionState={},expressionRig=null,expressionLinked=true,expressionPreset='Neutral',expressionStrength=1;
function applyExpression(){expressionRig?.apply(expressionState,faceUnits);scene?.updateMatrixWorld(true);}
function resetExpression(){expressionState={};expressionPreset='Neutral';expressionStrength=1;applyExpression();}
function setPreviewPose(value){expressionRig?.clear();human.setPose();if(value)human.setPose(value);applyExpression();}
function expressionLabel(k){return k.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/Eyeturn/g,'Eye turn').replace(/\b\w/g,c=>c.toUpperCase());}
function renderExpressions(){
 const panel=$('panel'),head=make('section','asset-library');head.append(make('h2','','Facial expressions'));panel.append(head);
 const tools=make('div','asset-toolbar'),inspect=make('button','subtle','Inspect face'),neutral=make('button','subtle','Neutral face');
 inspect.onclick=()=>{phoneLayout?.revealPreview();document.querySelector('[data-view=front]').click();fit('head');};neutral.onclick=()=>{resetExpression();status('Expression reset');renderPanel();};tools.append(inspect,neutral);head.append(tools);
 head.append(make('p','preview-note','Pose the face without changing its underlying shape. Use a preset, then refine any individual movement.'));
 const choose=select(head,'Expression',[['Custom','Custom'],...Object.keys(expressionPresets).map(n=>[n,n])],expressionPreset,n=>{if(n==='Custom'){expressionPreset=n;renderPanel();return;}expressionPreset=n;expressionStrength=1;expressionState=scaledPreset(n,1,faceUnits);applyExpression();status('Expression updated');renderPanel();});
 const intensity=make('div','material-range'),top=make('div','material-range-label'),label=make('label','','Preset intensity'),out=make('span','',Math.round(expressionStrength*100)+'%'),range=make('input');range.type='range';range.min=0;range.max=1;range.step=.01;range.value=expressionStrength;range.disabled=expressionPreset==='Custom';range.setAttribute('aria-label','Preset intensity');top.append(label,out);intensity.append(top,range);head.append(intensity);
 const controls=new Map();
 function syncFaceControls(){for(const [k,{input,out}] of controls){const v=expressionState[k]||0;input.value=v;out.textContent=Math.round(v*100)+'%';}}
 range.oninput=()=>{expressionStrength=Number(range.value);expressionState=scaledPreset(expressionPreset,expressionStrength,faceUnits);out.textContent=Math.round(expressionStrength*100)+'%';applyExpression();syncFaceControls();scheduleRecovery();};
 range.onchange=()=>status('Expression updated');
 const symmetry=make('label','layer-check'),check=make('input');check.type='checkbox';check.checked=expressionLinked;check.onchange=()=>{expressionLinked=check.checked;scheduleRecovery();};symmetry.append(check,make('span','','Link left and right facial controls'));head.append(symmetry);
 const defaults=[['eyes','eyes/Low-Poly/Low-Poly.json'],['eyebrows','eyebrows/eyebrow010/eyebrow010.json'],['eyelashes','eyelashes/Eyelashes01/Eyelashes01.json'],['teeth','teeth/Teeth_Base/Teeth_Base.json'],['tongue','tongue/tongue01/tongue01.json']];
 const missing=defaults.filter(([group,key])=>validAsset(key)&&!human.proxies.children.some(p=>p.visible&&p.key.startsWith(group+'/')));
 if(missing.length){const add=make('button','subtle','Add missing facial assets');add.onclick=()=>action(async()=>{for(const [,key] of missing)await toggle(key,true);flush();},'Facial assets added');head.append(add,make('p','preview-note','Optional eyes, brows, lashes, teeth and tongue help you evaluate the expression. Existing attachments are kept.'));}
 for(const group of ['Brows','Eyes & eyelids','Cheeks & nose','Mouth & lips','Jaw & chin','Tongue']){
  const rows=details(group,group==='Eyes & eyelids'||group==='Mouth & lips');
  for(const k of Object.keys(faceUnits).filter(n=>expressionGroup(n)===group)){
   const row=make('div','material-range'),top=make('div','material-range-label'),lab=make('label','',expressionLabel(k)),out=make('span','',Math.round((expressionState[k]||0)*100)+'%'),reset=make('button','subtle','Reset'),input=make('input');input.type='range';input.min=0;input.max=1;input.step=.01;input.value=expressionState[k]||0;input.setAttribute('aria-label',expressionLabel(k));top.append(lab,out,reset);row.append(top,input);rows.append(row);controls.set(k,{input,out});
   const adjust=v=>{expressionState=setWeight(expressionState,k,v,expressionLinked,faceUnits);expressionPreset='Custom';choose.value='Custom';range.disabled=true;applyExpression();syncFaceControls();scheduleRecovery();};
   input.oninput=()=>adjust(Number(input.value));input.onchange=()=>status('Expression updated');reset.onclick=()=>{adjust(0);status('Facial movement reset');};
  }
 }
}

let stressSession=null,stressKey='squat',stressAmount=1,stressLayer='body';
function exitStress(){
 if(!stressSession)return;const s=stressSession;stressSession=null;
 restoreStress(s.snap);for(const [mesh,visible] of s.visibility)mesh.visible=visible;
 human.mesh.geometry.faces.forEach((f,i)=>f.materialIndex=s.faceMaterials[i]);human.mesh.geometry.groupsNeedUpdate=true;
 setPreviewPose(pose);
}
function startStress(){
 if(stressSession)return stressSession;
 flush();expressionRig?.clear();human.setPose();scene.updateMatrixWorld(true);
 const garments=human.proxies.children.filter(p=>p.visible&&p.mesh&&isClothing(p.key));
 const items=[{mesh:human.mesh,name:'Body',body:true},...garments.map(p=>({mesh:p.mesh,name:assetName(p.key),body:false,key:p.key}))];
 const others=human.proxies.children.filter(p=>p.visible&&p.mesh).map(p=>p.mesh);if(human.parametricHairMesh)others.push(human.parametricHairMesh);
 const faceMaterials=human.mesh.geometry.faces.map(f=>f.materialIndex);
 stressSession={items,visibility:others.map(m=>[m,m.visible]),faceMaterials,snap:stressSnapshot(human.skeleton.bones),records:captureStressGeometry(items)};
 return stressSession;
}
function stressVisibility(s){
 const show=new Set(s.items.filter(i=>!i.body&&(stressLayer==='all'||stressLayer===i.key)).map(i=>i.mesh));
 for(const [mesh,original] of s.visibility)mesh.visible=show.has(mesh)&&original;
 // Always show the complete anatomical body in this diagnostic, regardless
 // of the current clothing deletion mask. Other editor tabs restore it.
 human.mesh.geometry.faces.forEach(f=>{if((f.oldMaterialIndex??f.materialIndex)===0)f.materialIndex=0});human.mesh.geometry.groupsNeedUpdate=true;
 return show;
}
function renderStress(){
 const panel=$('panel'),head=make('section','asset-library');head.append(make('h2','','Anatomical stress tests'),make('p','preview-note','Compare the native skeleton with the complete body, one garment, or every clothing layer. Nothing is saved to the character.'));panel.append(head)
 let s;try{s=startStress()}catch(e){head.append(make('p','preview-note',e.message));return}
 if(!['body','all',...s.items.map(i=>i.key)].includes(stressLayer))stressLayer='body';
 const result=make('div','stress-results'),amountLabel=make('output','',Math.round(stressAmount*100)+'%');
 const statusText=make('p','preview-note',''),run=()=>{
  try{applyStress(THREE,human,human.skeleton.bones,stressKey,stressAmount,true,s.snap);scene.updateMatrixWorld(true);const visible=stressVisibility(s);const rows=inspectStress(s.records,visible);result.replaceChildren();
   for(const r of rows){const card=make('div','stress-result');card.append(make('strong','',r.name),make('p','',r.flagged+' / '+r.edges+' distorted edges · '+r.splits+' / '+r.seams+' seam splits'));if(r.samples)card.append(make('p','',r.overlap+' / '+r.samples+' possible body intersections'));result.append(card)}
   statusText.textContent='Native rig · '+STRESS_POSES.find(p=>p.id===stressKey).label;status('Stress pose · temporary preview');
  }catch(e){statusText.textContent=e.message}
 };
 select(head,'Test pose',STRESS_POSES.map(p=>[p.id,p.label]),stressKey,v=>{stressKey=v;run()});
 select(head,'Layers to inspect',[['body','Body only'],...s.items.filter(i=>!i.body).map(i=>[i.key,i.name]),['all','All clothing layers']],stressLayer,v=>{stressLayer=v;run()});
 const field=make('label','field'),range=make('input');range.type='range';range.min=0;range.max=1;range.step=.05;range.value=stressAmount;range.setAttribute('aria-label','Pose intensity');field.append(make('span','','Pose intensity'),amountLabel,range);head.append(field);
 range.oninput=()=>{stressAmount=Number(range.value);amountLabel.textContent=Math.round(stressAmount*100)+'%';};range.onchange=run;
 const actions=make('div','asset-toolbar'),reset=make('button','subtle','Neutral'),full=make('button','subtle','View character'),exp=make('button','primary','Export benchmark GLB');
 reset.onclick=()=>{stressAmount=0;range.value=0;amountLabel.textContent='0%';run()};full.onclick=()=>{phoneLayout?.revealPreview();fit('body')};
 exp.onclick=async()=>{if(busy)return;setBusy(true);try{await exportCharacter(currentProjectName+'-stress',true,true,false,true)}catch(e){status(e.message,'error')}finally{setBusy(false);renderPanel()}};
 actions.append(reset,full,exp);head.append(actions,statusText,result,make('p','preview-note','Edge distortion flags edges longer than 1.5× or shorter than 0.5× rest length. Intersections are sampled surface candidates, not a complete collision test. Benchmark export includes six native pose clips and the full body, ready to compare with retargeted equivalents in Animation Studio.'));run();
}
function renderPanel(){activeChestImpact=null;stopHairPick();hairSelectionView.clearTarget();hairAreaFocus=null;stopThumbnailObserver();
 if(!loaded)return;const y=$('panel').scrollTop;$('panel').replaceChildren();activeControls=[];
 const q=$('search').value.trim().toLowerCase();
 if(!q&&current==='Macro modelling')renderSummary();
 if(!q&&current==='Face'){const link=make('button','primary','Edit facial expressions');link.onclick=()=>showTab('expressions');$('panel').append(link);}
 if(!q&&current==='Back'){const head=make('section','build-heading');head.append(make('p','preview-note','Set muscle volume and shoulder shape first, then refine definition. These are symmetric surface morphs independent of overall muscle mass.'));const inspect=make('button','subtle','Inspect back');inspect.onclick=()=>{phoneLayout?.revealPreview();document.querySelector('[data-view=back]').click();fit('back');};const reset=make('button','subtle','Reset back');reset.onclick=()=>{for(const d of modifierCatalog.filter(d=>d.category==='Back'))human.modifiers.children[d.mod].resetValue();flush();sync();status('Back adjustments reset');};const tools=make('div','body-hair-actions');tools.append(inspect,reset);head.append(tools);$('panel').append(head);}
 if(!q&&['Torso','Gender','dimensions'].includes(current)){const chest=make('button','subtle','Open Chest & bust workspace');chest.onclick=()=>showTab('chest');$('panel').append(chest);}
 const modelTab=!['build','chest','layers','appearance','materials','library','expressions','pose','stress','measurements'].includes(current);
 if(modelTab||q){
  const words=q.split(/\s+/).filter(Boolean);
  const matches=modifierCatalog.filter(d=>{
   if(!q&&current!=='all'&&d.category!==current)return false;
   const text=[categoryLabel(d.category),d.group,d.label,d.mod,...d.endpoints].join(' ').toLowerCase();
   return words.every(w=>text.includes(w));
  });
  const count=make('p','modifier-count',q?matches.length+' of '+modifierCatalog.length+' matching sliders':matches.length+' sliders'+(current==='all'?' · every registered modifier':''));
  $('panel').append(count);
  const groups=groupModifiers(matches);
  for(const [i,g] of groups.entries()){
   const label=q||current==='all'?categoryLabel(g.category)+' / '+title(g.label):title(g.label);
   const r=details(label,!!q||current==='Back'||(current!=='all'&&i===0));
   r.parentElement.querySelector('summary').append(make('span','group-count',String(g.entries.length)));
   g.entries.forEach(d=>slider(r,d));
  }
  if(!matches.length)$('panel').append(make('p','empty','No matching modifiers.'));sync();
 }else if(current==='build')renderBuild();
 else if(current==='chest')renderChest();
 else if(current==='layers')renderLayers();
 else if(current==='appearance')renderAppearance();
 else if(current==='materials')renderMaterials();
 else if(current==='expressions')renderExpressions();
 else if(current==='library')renderLibrary();
 else if(current==='measurements')renderMeasurements();
 else if(current==='stress')renderStress();
 else{const r=details('Pose');select(r,'Preview pose',[['','Rest pose'],...Object.keys(human.poses).map(k=>[k,title(k)])],pose,v=>{setPreviewPose(v);pose=v;status('Pose updated');});r.append(make('p','preview-note','Pose is for preview only. GLB and base OBJ export the neutral rest pose.'));}
 updateMeasurementLabels();$('panel').scrollTop=y;
}
function showTab(key){const previous=current;if(key!=='stress')exitStress();current=key;$('search').parentElement.hidden=['build','chest','layers','appearance','materials','library','expressions','pose','stress','measurements'].includes(key);$('search').value='';$('search').placeholder='Search all sliders…';document.querySelectorAll('#tabs button').forEach(b=>b.classList.toggle('selected',b.dataset.key===key));phoneLayout?.syncCategory(key);$('panel').scrollTop=0;renderPanel();if(loaded&&key==='chest'){refreshMeasurements(true);if(previous!==key){phoneLayout?.revealPreview();fit('chest');}}else clearChestGuides();if(loaded&&key==='expressions'&&previous!==key){phoneLayout?.revealPreview();document.querySelector('[data-view=front]').click();fit('head');}}
function download(name,content,type){const u=URL.createObjectURL(new Blob([content],{type}));const a=make('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),15000);}
function flush(){human.targets.lastBake=0;human.onBeforeRender();refreshMeasurements(true);refreshLayers(true);}
function exportBaseOBJ(){try{exitStress();flush();download('character-base.obj',human.io.toObj(false),'text/plain');status('Base mesh exported (OBJ)');}catch(e){status('Export failed: '+e.message,'error');}}
async function exportCharacter(name,rigged,keepCovered,includeExpressions,includeStress=false){
 exitStress();const savedPose=pose;
 try{
  clearTimeout(bodyHairTimer);bodyHairTimer=0;bodyHairRevision++;await bodyHairQueue.catch(()=>{});await bodyHairPainter.apply(skinMaterial(),normalizeBodyHair(bodyHair),false,normalizeSkinTone(skinTone),bodyReference());
  flush();expressionRig?.clear();human.setPose();scene.updateMatrixWorld(true);
  const faceClips=rigged&&includeExpressions?[...Object.entries(expressionPresets).filter(([k])=>k!=='Neutral').map(([name,state])=>({name:'Face · '+name,rotations:faceRotations(state,faceUnits)})),...(Object.keys(expressionState).length?[{name:'Face · Custom',rotations:faceRotations(expressionState,faceUnits)}]:[])]:[];
  const benchmark=rigged&&includeStress?stressClips(THREE,human,human.skeleton.bones,true):[];
  const result=await exportAssembledGLB(human,{name,rigged,keepCovered,faceClips,stressClips:benchmark,assetName:p=>assetName(p.key),isClothing,onProgress:t=>status(t,'')});
  download(name+'.glb',result.blob,'model/gltf-binary');
  status('GLB exported · '+result.meshCount+' meshes'+(result.jointCount?' · '+result.jointCount+' joints':'')+(result.expressionCount?' · '+result.expressionCount+' face clips':'')+(result.stressCount?' · '+result.stressCount+' stress clips':''));
 }finally{setPreviewPose(savedPose);scene.updateMatrixWorld(true);}
}
function projectSnapshot(){return {format:'character-studio-1',name:currentProjectName,referenceSetId:referenceComparison?.snapshotId()||null,projectionReceipt,symmetry:symmetryEnabled,skin,pose,expressions:expressionState,expressionLinked,hairColor,bodyHair,skinTone,projectionRevision:loadedProjectionRevision,materials:Object.fromEntries(materialSettings),hairFit:Object.fromEntries(hairSettings),parametricHair,proxies:human.proxies.children.filter(p=>p.visible).map(p=>p.key),layers:layerEntries.map(e=>({...e})),modifiers:human.modifiers.exportConfig(),experimentalDirectFit:checkedDirectFit(human.targets.experimentalDirectFit)};}
async function restoreProject(j){if(!j||j.format!=='character-studio-1'||!j.modifiers||!Array.isArray(j.proxies))throw Error('Not a Character Studio project');checkedDirectFit(j.experimentalDirectFit);const missing=[...new Set([...j.proxies,...(Array.isArray(j.layers)?j.layers.map(e=>e?.key):[])])].filter(k=>typeof k==='string'&&recordId(k)&&!assetRecord(k));if(recordId(j.skin)&&!isImportedSkin(j.skin))missing.push(j.skin);const incomingMaterials=new Map(Object.entries(j.materials||{}).filter(([k])=>k==='body'||validAsset(k)).map(([k,v])=>[k,normalizeMaterial(v)]));for(const v of incomingMaterials.values())if(v.materialId&&library.records.get(v.materialId)?.kind!=='material')missing.push(v.materialId);if(missing.length)throw Error(missing.length+' installed asset(s) missing. Restore the asset library backup before opening this project.');clearMaterialSettings();parametricHair=null;disposeHair(human.parametricHairMesh);human.parametricHairMesh=null;generatedRecipe=null;symmetryEnabled=j.symmetry!==false;syncSymmetryUI();human.modifiers.reset();assignProjectionShape(j.modifiers,j.experimentalDirectFit);projectionReceipt=typeof j.projectionReceipt==='string'?j.projectionReceipt.slice(0,1000):'';previousProjectionShape=null;bodyHair=normalizeBodyHair(j.bodyHair);skinTone=normalizeSkinTone(j.skinTone);await changeSkin(validSkin(j.skin)?j.skin:skin);await setHairColor(null);for(const p of human.proxies.children)if(p.visible)await toggle(p.key,false);hairColor=validHairColor(j.hairColor);hairSettings=normalizeHairSettings(j.hairFit,k=>validAsset(k)&&isHair(k));layerEntries=[];materialSettings=incomingMaterials;await refreshBodyReference();applySkinFinish();for(const k of j.proxies)if(validAsset(k))await toggle(k,true);const legacyOrder=j.proxies.slice().sort((a,b)=>(proxy(a)?.metadata?.z_depth||0)-(proxy(b)?.metadata?.z_depth||0));layerEntries=normalizeLayerState(j.layers,Array.isArray(j.layers)?j.proxies:legacyOrder,validAsset);layerDirty=true;lastImpact=null;pose=Object.hasOwn(human.poses,j.pose)?j.pose:'';expressionState=faceWeights(j.expressions,faceUnits);expressionLinked=j.expressionLinked!==false;expressionPreset=Object.keys(expressionState).length?'Custom':'Neutral';expressionStrength=1;parametricHair=normalizeParametricHair(j.parametricHair);setPreviewPose(pose);flush();if(loadedProjectionGeometry&&j.projectionRevision&&j.projectionRevision!==loadedProjectionRevision){projectionReceipt=projectionGeometryMatches(loadedProjectionGeometry)?'The installed projection was updated; geometry still matches.':'The installed skin was overwritten after this project was saved. Match shape to projected skin to align the new bake.';}await referenceComparison?.restoreProject(j);}
async function openAnyProject(j){if(j?.format===REFERENCE_FORMAT){await restoreProject(j.character);return await referenceComparison.openWorkspace(j);}await restoreProject(j);}
function updateRecoveryUI(message,detail=''){$('recovery-status').textContent=message;$('recovery-status').title=detail;$('retry-recovery').hidden=$('replace-recovery').hidden=!recoveryBlocked;}
function saveRecovery(){
 clearTimeout(recoveryTimer);recoveryTimer=0;if(!recoveryReady||!loaded||recoveryBlocked||busy)return;
 try{const state=projectSnapshot(),raw=JSON.stringify(state);if(raw===lastRecoveredJSON)return true;writeRecovery(localStorage,state);lastRecoveredJSON=raw;updateRecoveryUI('Autosaved locally · '+currentProjectName);return true;}
 catch(e){updateRecoveryUI('Local autosave unavailable',e.message);}
}
function scheduleRecovery(){if(recoveryReady&&!recoveryBlocked&&!recoveryTimer)recoveryTimer=setTimeout(saveRecovery,350);}
async function recoverPrevious(){
 try{const j=readRecovery(localStorage);if(!j){updateRecoveryUI('Local autosave enabled');return false;}stage('Restoring previous character','Loading your locally saved shape and attachments.');await restoreProject(j);currentProjectName=cleanProjectName(j.name);lastRecoveredJSON=JSON.stringify(projectSnapshot());updateRecoveryUI('Previous character restored · '+currentProjectName);return true;}
 catch(e){console.error(e);recoveryBlocked=true;updateRecoveryUI('Recovery paused · retry or replace',e.message);return false;}
}
let catalogRefreshPending=false;
async function refreshExternalSkin(){
 if(!loaded||busy||catalogRefreshPending||!library.db)return;catalogRefreshPending=true;
 const key=skin,old=assetRecord(key)?.updatedAt;
 try{await library.refreshCatalog();if(!loaded||busy)return;const updated=assetRecord(key);if(key===skin&&updated?.kind==='skin'&&updated.updatedAt&&updated.updatedAt!==old){if(updated.hasReferenceShape){projectionUpdatePending=true;projectionReceipt='New bake available · apply updated skin + shape together in Appearance.';showTab('appearance');status(projectionReceipt);}else await action(()=>changeSkin(key),'Updated skin refreshed');}
 else if(current==='appearance'||current==='library')renderPanel();
 }catch(e){console.warn('Unable to refresh installed assets',e);}finally{catalogRefreshPending=false;}
}
function setupUI(){
 for(const [key,label] of categories){const b=make('button','',label);b.dataset.key=key;b.onclick=()=>showTab(key);$('tabs').append(b);}
 phoneLayout=setupPhoneLayout({showCategory:showTab,searchAll:()=>showTab('all'),onResize:resize});
 referenceComparison=setupReferenceComparison({onChange:scheduleRecovery,onVisible:open=>{if(open)phoneLayout?.revealPreview();requestAnimationFrame(()=>{resize();if(open&&loaded)fit(focus);});},onView:key=>{document.querySelector('[data-view='+key+']')?.click();}});
 syncSymmetryUI();$('symmetry').onclick=()=>{symmetryEnabled=!symmetryEnabled;syncSymmetryUI();for(const e of document.querySelectorAll('[data-chest-range]'))if(!e.hidden)e.textContent='Symmetry changed; measure range again.';status(symmetryEnabled?'Symmetric adjustments enabled':'Independent adjustments enabled');};
 $('search').oninput=()=>{$('panel').scrollTop=0;renderPanel();};
 $('reset').onclick=()=>$('reset-dialog').showModal();
 $('reset-cancel').onclick=()=>$('reset-dialog').close();
 $('reset-shape-only').onclick=()=>{$('reset-dialog').close();return action(async()=>{const gender=human.factors.getGender();human.targets.experimentalDirectFit=null;human.modifiers.reset();human.modifiers.children['macrodetails/Gender'].setValue(gender);projectionReceipt='';previousProjectionShape=null;flush();fit(focus);},'Shape reset · skin and attachments retained');};
 for(const button of $('reset-dialog').querySelectorAll('[data-new-character]'))button.onclick=()=>{$('reset-dialog').close();return startFreshCharacter(button.dataset.newCharacter);};
 $('save').onclick=()=>{ if(window.StudioWorkspace){return action(async()=>{const data=projectSnapshot();data.referencePhotos=await referenceComparison.exportPhotos();download(projectFilename(currentProjectName),JSON.stringify(data),'application/json');},'Project ready to save');} $('project-name').value=currentProjectName;$('save-dialog').showModal();$('project-name').focus();$('project-name').select(); };
 $('cancel-save').onclick=()=>$('save-dialog').close();
 $('save-form').onsubmit=async e=>{e.preventDefault();if(busy)return;currentProjectName=cleanProjectName($('project-name').value);$('save-dialog').close();await action(async()=>{const data=projectSnapshot();data.referencePhotos=await referenceComparison.exportPhotos();download(projectFilename(currentProjectName),JSON.stringify(data),'application/json');},'Project saved · reference photos included');};
 $('load').onclick=()=>$('file').click();
 $('file').onchange=async()=>{const f=$('file').files[0];$('file').value='';if(!f)return;await action(async()=>{const j=JSON.parse(await f.text());await openAnyProject(j);currentProjectName=cleanProjectName(f.name);recoveryBlocked=false;updateRecoveryUI('Project opened · saving locally');},'Project opened');};
 $('retry-recovery').onclick=()=>action(async()=>{const j=readRecovery(localStorage);if(!j)throw Error('No local character found');await restoreProject(j);currentProjectName=cleanProjectName(j.name);recoveryBlocked=false;lastRecoveredJSON='';updateRecoveryUI('Previous character restored');},'Previous character restored');
 $('replace-recovery').onclick=()=>{if(confirm('Replace the previous local recovery copy with this character?')){try{clearRecovery(localStorage);recoveryBlocked=false;lastRecoveredJSON='';saveRecovery();}catch(e){updateRecoveryUI('Local storage unavailable',e.message);}}};
 window.addEventListener('pagehide',saveRecovery);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')saveRecovery();else void refreshExternalSkin();});
 $('glb-rig').onchange=()=>{$('glb-expressions').disabled=!$('glb-rig').checked;};
 $('export').onclick=()=>{$('glb-expressions').disabled=!$('glb-rig').checked;$('glb-name').value=currentProjectName;$('glb-dialog').showModal();};
 $('glb-cancel').onclick=()=>$('glb-dialog').close();
 $('glb-obj').onclick=()=>{$('glb-dialog').close();exportBaseOBJ();};
 $('glb-form').onsubmit=async e=>{e.preventDefault();if(busy)return;const name=cleanProjectName($('glb-name').value.replace(/\.glb$/i,'')),rigged=$('glb-rig').checked,keepCovered=$('glb-covered').checked;$('glb-dialog').close();setBusy(true);try{await exportCharacter(name,rigged,keepCovered,$('glb-expressions').checked);}catch(err){console.error(err);status('GLB export failed: '+err.message,'error');}finally{setBusy(false);renderPanel();}};
 $('retry').onclick=()=>location.reload();
 showTab(current);
}
async function start(){
 setupCamera();setupUI();
 stage('Loading base mesh','Preparing the 3D model and materials.');
 human=new Human({...resources,defaultSkin:skin,baseUrl:'./data/'});scene.add(human);
 await human.loadModel();expressionRig=new FaceExpressionRig(human.skeleton);const nativeUpdate=human.updateJointPositions.bind(human);human.updateJointPositions=()=>{expressionRig.clear();try{return nativeUpdate();}finally{applyExpression();}};try{await library.open();}catch(e){libraryError='Persistent asset storage unavailable. Imports will last only for this session; download a library backup before closing. '+(e.message||'');library.db?.close();library.db=null;}bodyHairPainter=new BodyHairPainter(human.mesh.geometry);bodyIndices=getBodyIndices(human.mesh.geometry);human.setPose();
 dimensions();fit('body');renderer.render(scene,camera);
 stage('Loading morph library','About 145 MB on the first visit. Please keep this tab open.');
 await human.loadTargets();human.modifiers.reset();modifierCatalog=buildModifierCatalog(human.modifiers.children);symmetryPairs=buildSymmetryPairs(human.modifiers.children);if(modifierCatalog.some(d=>d.category==='other')){const button=make('button','','Other');button.dataset.key='other';button.onclick=()=>showTab('other');$('tabs').insertBefore(button,$('tabs').querySelector('[data-key=appearance]'));}flush();setupLiveDock();
 let recovered=await recoverPrevious(),referenceTransferred=false,projectionTransferred=false,projectionMessage='';
 if(new URLSearchParams(location.search).has('projection')){
  try{if(recoveryBlocked)throw Error('Resolve the saved Character Studio project recovery before applying a projection.');const db=await openReferenceRecovery();let incoming;try{incoming=await readProjectionHandoff(db);}finally{db.close();}if(incoming?.format!=='projection-handoff-1')throw Error('No pending projection transfer. Return to Reference Studio and send again.');
   const oldShape=currentProjectionGeometry(),oldSkin=skin;let values=incoming.modifiers,directFit=incoming.experimentalDirectFit,mesh=incoming.mesh,prefix='Reference shape only (existing skin retained; rebake needed)';
   if(incoming.kind==='skin-shape'){if(!isImportedSkin(incoming.skin))throw Error('The exact installed projection is missing from the asset library.');const rec=await library.get(recordId(incoming.skin));if(incoming.revision&&rec.updatedAt!==incoming.revision)throw Error('The installed bake was replaced before transfer. Return to Reference Studio and send the newest bake.');const bake=geometryFromSkin(rec);values=bake.modifiers;directFit=bake.experimentalDirectFit;mesh=bake.mesh;prefix='Applied '+rec.name;}
   else if(incoming.kind!=='shape')throw Error('Unknown transfer type');
   if(!values||typeof values!=='object'||!Object.entries(values).some(([k,v])=>human.modifiers.children[k]&&Number.isFinite(v)))throw Error('No compatible shape values to apply.');
   checkedDirectFit(directFit);
   try{const result=applyProjectionShape(values,directFit,mesh);if(incoming.kind==='skin-shape')await changeSkin(incoming.skin);previousProjectionShape=(result.changed.length||result.directChanged)?oldShape:null;projectionMessage=projectionReceipt=projectionResult(result,prefix);projectionTransferred=true;recovered=true;current='appearance';}catch(e){try{assignProjectionShape(oldShape.modifiers,oldShape.experimentalDirectFit);if(skin!==oldSkin)await changeSkin(oldSkin);flush();}catch(rollback){console.error('Projection rollback',rollback);}throw e;}
  }catch(e){console.error(e);projectionMessage='Projection transfer failed: '+e.message;updateRecoveryUI(projectionMessage);}
 }
 if(new URLSearchParams(location.search).has('reference')){
  try{const db=await openReferenceRecovery();try{const incoming=await readCharacterHandoff(db);if(!incoming)throw Error('No pending Reference Studio transfer. Return to Reference Studio and choose Send to Character Studio.');
   const photosOK=await openAnyProject(incoming);currentProjectName='reference-character';recoveryBlocked=false;recovered=true;current='build';
   referenceTransferred=photosOK!==false;if(!referenceTransferred){history.replaceState(null,'',location.pathname);updateRecoveryUI('Character transferred · photos could not open','Return to Reference Studio and resend, or open original photos.');}
  }finally{db.close();}}catch(e){console.error(e);updateRecoveryUI('Reference transfer failed',e.message);recoveryBlocked=true;}
 }

 if(new URLSearchParams(location.search).has('hair')){
  try{
   const raw=sessionStorage.getItem(HAIR_HANDOFF);if(raw){const {project,recipe}=JSON.parse(raw);
    if(recipe?.format!=='parametric-hair-1'||project?.format!=='character-studio-1')throw Error('Invalid Hair Studio transfer');
    const incoming={...project,proxies:project.proxies.filter(k=>!isHair(k)),layers:(project.layers||[]).filter(e=>!isHair(e.key)),parametricHair:{visible:true,recipe:normalizeHairRecipe(recipe)}};
    await restoreProject(incoming);currentProjectName=cleanProjectName(incoming.name);recoveryBlocked=false;recovered=true;current='appearance';
    sessionStorage.removeItem(HAIR_HANDOFF);sessionStorage.removeItem(HAIR_SOURCE);history.replaceState(null,'',location.pathname);
   }
  }catch(e){console.error(e);status('Hair Studio transfer failed: '+e.message,'error');recoveryBlocked=true;}
 }
 loaded=true;$('loading').hidden=true;setBusy(false);showTab(current);fit();status(recoveryBlocked?'Recovery or transfer needs attention':projectionMessage|| (recovered?'Character restored':'Ready'),recoveryBlocked||projectionMessage.startsWith('Projection transfer failed')?'error':'ready');recoveryReady=true;
 if(projectionTransferred){if(saveRecovery()){try{const db=await openReferenceRecovery();try{await clearProjectionHandoff(db);}finally{db.close();}history.replaceState(null,'',location.pathname);}catch(e){console.error(e);}}else updateRecoveryUI('Projection applied · save project to retain it');}
 else if(referenceTransferred){
  if(saveRecovery()){try{const db=await openReferenceRecovery();try{await clearCharacterHandoff(db);}finally{db.close();}history.replaceState(null,'',location.pathname);}catch(e){console.error(e);}}
  else updateRecoveryUI('Reference transfer loaded · save project to retain it');
 }else {saveRecovery();scheduleRecovery();}
 function frame(){requestAnimationFrame(frame);human.onBeforeRender();refreshMeasurements();scheduleLayerFit();if(viewport.clientWidth&&viewport.clientHeight){hairSelectionView.frame(pose);renderCharacterPreview();updateHairAreaMarker();}human.onAfterRender();}frame();
}
start().catch(fail);









