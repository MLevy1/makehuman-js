// A portable reference set, independent of the image generation provider.
export const PACK_FORMAT='reference-set-1';
export const PACK_VIEWS=['front','side','back','right','top','bottom'];
export const PACK_NAMES={front:'front',side:'side-left-facing',back:'back',right:'side-right-facing',top:'top',bottom:'bottom'};
export const MAX_IMAGE=16*1024*1024, MAX_PACK=64*1024*1024;
export const MIME={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp'};
export const imageType=name=>MIME[String(name).split('.').pop().toLowerCase()]||null;
const leaf=name=>String(name).split('/').pop();
const safe=name=>typeof name==='string'&&name.length<256&&!name.includes('\\')&&!name.startsWith('/')&&!name.split('/').some(x=>x==='..'||x==='.'||!x);
export function viewFromName(name){
 const s=leaf(name).replace(/\.[^.]+$/,'').toLowerCase().replace(/[ _]+/g,'-');
 if(s==='front'||s==='back')return s;
 if(['top','overhead','top-view'].includes(s))return 'top';
 if(['bottom','underside','bottom-view','underneath'].includes(s))return 'bottom';
 if(['side','left','left-facing','side-left','side-left-facing'].includes(s))return 'side';
 if(['right','right-facing','side-right','side-right-facing'].includes(s))return 'right';
 return null;
}
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x);
export function readReferenceSet(entries){
 const manifestNames=Object.keys(entries).filter(n=>leaf(n).toLowerCase()==='reference-set.json');
 if(manifestNames.length>1)throw Error('More than one reference-set.json');
 let m;
 if(manifestNames.length){
  const path=manifestNames[0],prefix=path.slice(0,path.length-leaf(path).length);
  if(entries[path].length>1024*1024)throw Error('Reference manifest is too large');
  m=JSON.parse(new TextDecoder().decode(entries[path]));
  if(!obj(m)||m.format!==PACK_FORMAT||!obj(m.views))throw Error('Unsupported reference-set manifest');
  const used=new Set(),views={};
  for(const k of Object.keys(m.views)){
   if(!PACK_VIEWS.includes(k))throw Error('Unknown view: '+k);
   const v=m.views[k];if(!obj(v)||!safe(v.file)||!imageType(v.file))throw Error('Invalid image file for '+k);
   const path=prefix+v.file;
   if(!Object.hasOwn(entries,path)||!entries[path].length||used.has(path))throw Error('Missing or duplicate image for '+k);
   used.add(path);views[k]={...v,file:path};
  }
  // Older calibrated packs carried metric information in a sidecar.
  let heightCm=m.heightCm;
  if(heightCm===undefined&&entries[prefix+'calibration.json']?.length<100000){
   try{const c=JSON.parse(new TextDecoder().decode(entries[prefix+'calibration.json']));if(c.orthographic===true)heightCm=c.height_cm_crown_to_sole;}catch{}
  }
  if(heightCm!==undefined&&(!Number.isFinite(heightCm)||heightCm<100||heightCm>230))throw Error('Invalid reference height');
  m={...m,views,...(heightCm!==undefined?{heightCm}:{})};
 }else{
  const views={};
  for(const name of Object.keys(entries)){
   if(!safe(name)||!imageType(name)||name.includes('__MACOSX/'))continue;
   const k=viewFromName(name);if(!k)continue;if(views[k])throw Error('Multiple images for '+k+'; use a manifest or rename them');
   views[k]={file:name};
  }
  m={format:PACK_FORMAT,name:'Reference set',posePreset:'rest',views};
 }
 if(!Object.keys(m.views).length)throw Error('No recognized reference images. Name files front, back, side-left-facing, side-right-facing, top and bottom.');
 if(m.posePreset!==undefined&&!['rest','a-pose','t-pose','relaxed-standing'].includes(m.posePreset))throw Error('Unsupported pose preset');
 return m;
}
export function normalizedAnchor(p,w,h){
 if(!obj(p)||!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.x>1||p.y<0||p.y>1)return null;
 return {x:p.x*w,y:p.y*h};
}
export const generationBrief=`Generate a coherent set of full-body photorealistic orthographic reference photographs of one fictional character, based on the supplied references. Preserve the same body proportions, face, clothing, hair, shoes and colors across all views. Arms extended horizontally in a T-pose in EVERY view, including the profiles; neutral expression, feet flat, facing straight ahead. Use level orthographic cameras for front/back/side, plus optional true vertical cameras: directly above the head (nose toward the bottom of the image) and directly underneath the feet (toes/nose toward the top of the image, palms and shoe soles visible). Arms remain extended laterally and palms down. Maintain consistent character scale, neutral matte background, even diffuse lighting, no perspective distortion, no labels or cropping. Supply separate images, not a contact sheet. File names: front.png, back.png, side-left-facing.png, side-right-facing.png (optional; one profile is mirrored by the texture baker), top.png and bottom.png (optional). Left-facing means nose points towards the left edge of the image. Package the images in a ZIP with reference-set.json at its root, using this schema (remove any view that is not supplied):
${JSON.stringify({format:'reference-set-1',name:'Generic character',posePreset:'t-pose',views:{front:{file:'front.png'},back:{file:'back.png'},side:{file:'side-left-facing.png'},right:{file:'side-right-facing.png'},top:{file:'top.png'},bottom:{file:'bottom.png'}}},null,2)}
Optional per-view headNormalized and floorNormalized are {x,y} fractions of the image width and height, marking the crown and floor beneath the feet. Only supply these when known; omit height anchors for top and bottom. Vertical views may provide marksNormalized with l-wrist and r-wrist fractions; L/R refer to the character. Camera defaults are orthographic. Images and inferred appearance are not evidence of hidden individual features.`;

