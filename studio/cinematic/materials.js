import * as THREE from 'three';

// Only explicit body/skin and hairstyle hints are classified. Uncertain
// materials stay untouched until their role is chosen in the material list.
export function materialRole(name='',meshes=[]){
 const m=name.toLowerCase(),n=meshes.join(' ').toLowerCase(),all=m+' '+n;
 if(/eyelash|eyebrow|brow|\beye[s]?\b|_eyes|iris|cornea|teeth|tongue|elastic|hair.?tie|hair.?band|headband|accessor|shoe|sock|shirt|\btee\b|jeans|denim|shorts|pants|dress|jacket|cloth|garment/.test(all))return 'keep';
 if(/\bscalp\b|\bhair\b|hairstyle|ponytail|haircard|hairmesh|\bbraid\b|\bbun\b/.test(all))return 'hair';
 if(/\bskin\b|skintexture|body(?:\b|_)|_body|human(?:\b|_)/.test(all))return 'skin';
 return 'keep';
}
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
function physicalCopy(source){
 if(source.isMeshPhysicalMaterial)return source.clone();
 const m=new THREE.MeshPhysicalMaterial();
 THREE.MeshStandardMaterial.prototype.copy.call(m,source);
 m.defines={STANDARD:'',PHYSICAL:''};return m;
}
// Small tile of deterministic micro-relief. This is invented generic detail,
// not measured pores. Keep amplitude low so it does not look like sandpaper.
function microNormal(){
 const n=128,h=new Float32Array(n*n),data=new Uint8Array(n*n*4);let seed=4321;
 for(let i=0;i<h.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;h[i]=seed/4294967296;}
 const at=(x,y)=>h[((y+n)%n)*n+(x+n)%n];
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){const dx=(at(x+1,y)-at(x-1,y))*.17,dy=(at(x,y+1)-at(x,y-1))*.17,l=Math.hypot(dx,dy,1),i=(y*n+x)*4;data[i]=Math.round((dx/l*.5+.5)*255);data[i+1]=Math.round((dy/l*.5+.5)*255);data[i+2]=Math.round((.5/l+.5)*255);data[i+3]=255;}
 const t=new THREE.DataTexture(data,n,n,THREE.RGBAFormat);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(6,6);t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.needsUpdate=true;return t;
}
function skinShader(mat,bounds,uniforms){
 // Bind-pose coordinates follow animated geometry without swimming. The
 // regional approximation assumes an upright Y-axis character (as GLB studio
 // exports are). Do not alter the sampled albedo or add emissive light.
 mat.onBeforeCompile=shader=>{
  shader.uniforms.organicBounds={value:new THREE.Vector2(bounds.min.y,Math.max(.001,bounds.max.y-bounds.min.y))};
  shader.uniforms.organicScatter=uniforms.scatter;shader.uniforms.organicVariation=uniforms.variation;
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vOrganicPosition;').replace('#include <begin_vertex>','#include <begin_vertex>\nvOrganicPosition = position;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vOrganicPosition;\nuniform vec2 organicBounds;\nuniform float organicScatter;\nuniform float organicVariation;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
   float organicY = clamp((vOrganicPosition.y-organicBounds.x)/organicBounds.y,0.,1.);
   vec3 organicP = vOrganicPosition / organicBounds.y;
   float organicPatch = sin(organicP.x*73.0 + sin(organicP.y*61.0))*sin(organicP.z*92.0+organicP.y*43.0);
   float organicFace = smoothstep(.84,.94,organicY);
   roughnessFactor = clamp(roughnessFactor + organicVariation*(.055*organicPatch - .075*organicFace),.22,.98);
  `);
  // Small warm diffuse wrap at the light terminator, not real subsurface
  // transport. Three's existing shadow attenuation remains in directLight.
  const chunk=THREE.ShaderChunk.lights_physical_pars_fragment;
  const needle='reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );';
  shader.fragmentShader=shader.fragmentShader.replace('#include <lights_physical_pars_fragment>',chunk.replace(needle,`
   float organicNdotL = dot( geometryNormal, directLight.direction );
   float organicWrap = max(0.0, (organicNdotL + .24) / 1.24);
   vec3 organicExtra = max(0.0, organicWrap-dotNL) * directLight.color * vec3(1.0,.48,.32) * organicScatter;
   reflectedLight.directDiffuse += (irradiance + organicExtra) * BRDF_Lambert( material.diffuseColor );
  `));
 };
 mat.customProgramCacheKey=()=> 'cinematic-organic-skin-v1';
}
export function createMaterialOverrides(model,assetKey,overrides={}){
 const entries=[],byMaterial=new Map(),bindings=[],generated=new Set();
 model.traverse(o=>{
  if(!o.isMesh||!o.material)return;
  const list=Array.isArray(o.material)?o.material:[o.material];
  const items=list.map(m=>{
   if(!m)return null;
   let e=byMaterial.get(m);
   if(!e){e={original:m,meshes:[],geometry:o.geometry,name:m.name||'Material '+(entries.length+1),corrected:null,enhanced:null,uniforms:{scatter:{value:.55},variation:{value:1}}};entries.push(e);byMaterial.set(m,e);}
   if(o.name&&!e.meshes.includes(o.name))e.meshes.push(o.name);return e;
  });bindings.push({mesh:o,original:o.material,items});
 });
 for(const [index,e] of entries.entries()){
  e.key=assetKey+'|'+index+'|'+e.name+'|'+e.meshes.join(',');
  e.auto=e.original.isMeshStandardMaterial?materialRole(e.name,e.meshes):'keep';
  e.role=e.original.isMeshStandardMaterial&&['skin','hair','keep'].includes(overrides[e.key])?overrides[e.key]:e.auto;
 }
 let tile=null;
 function destroy(e){for(const key of ['corrected','enhanced'])if(e[key]){e[key].dispose();generated.delete(e[key]);e[key]=null;}}
 function create(e,mode){
  const m=physicalCopy(e.original);generated.add(m);
  const skin=e.role==='skin',enhanced=mode==='enhanced';
  // Existing alpha mode, color, maps, sidedness, and geometry stay intact.
  m.metalness=0;m.ior=skin?1.42:1.53;m.specularIntensity=skin?.78:.82;
  m.clearcoat=0;
  if(enhanced&&skin){
   if(e.geometry?.attributes?.uv&&!m.normalMap&&!m.bumpMap){tile??=microNormal();m.normalMap=tile;m.normalScale.set(.32,.32);}
   if(e.geometry?.attributes?.position){if(!e.geometry.boundingBox)e.geometry.computeBoundingBox();skinShader(m,e.geometry.boundingBox,e.uniforms);}
  }
  if(enhanced&&!skin&&e.geometry?.attributes?.uv){m.anisotropy=.5;}
  return m;
 }
 function apply(mode,settings){
  for(const e of entries){
   if(e.role==='keep'||mode==='original')continue;
   const skin=e.role==='skin',m=e[mode]??(e[mode]=create(e,mode));
   m.roughness=clamp(skin?settings.skinRoughness:settings.hairRoughness,.25,.95);
   // Preserve authored roughness/normal maps; no replacement of custom maps.
   if(mode==='enhanced'&&skin){e.uniforms.scatter.value=settings.skinScatter;e.uniforms.variation.value=settings.skinVariation;}
   if(mode==='enhanced'&&!skin&&e.geometry?.attributes?.uv){m.anisotropy=settings.hairAnisotropy;m.anisotropyRotation=settings.hairDirection*Math.PI/180;}
  }
  for(const b of bindings){
   const chosen=b.items.map(e=>!e?null:e.role==='keep'||mode==='original'?e.original:e[mode]);
   b.mesh.material=Array.isArray(b.original)?chosen:chosen[0];
  }
 }
 function setRole(entry,role){if(!entry.original.isMeshStandardMaterial||!['skin','hair','keep'].includes(role))return;destroy(entry);entry.role=role;}
 function dispose(){for(const b of bindings)b.mesh.material=b.original;for(const e of entries)destroy(e);tile?.dispose();tile=null;}
 return {entries,apply,setRole,dispose};
}
