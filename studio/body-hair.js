import {normalizeReference,transferReferencePixels} from './reference-material.mjs';
/* Procedural body hair on the MakeHuman base UV layout. No geometry is added. */
import * as THREE from 'three';
import {createSkinMasks,defaultSkinTone,hasSkinTone,gradeSkinPixels} from './skin-tone.js';
import {validHairColor} from './hair-color.js';

export const hairRegions=[
 ['chest','Chest'],['abdomen','Abdomen'],['back','Back'],['underarms','Underarms'],['arms','Arms'],['legs','Legs']
];
const defaults={density:0,coverage:75,thickness:45,color:'#50382b'};
export function defaultBodyHair(){return Object.fromEntries(hairRegions.map(([key])=>[key,{...defaults}]));}
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export function normalizeBodyHair(value){
 const state=defaultBodyHair();
 for(const [key] of hairRegions){const src=value?.[key];if(!src||typeof src!=='object')continue;for(const k of ['density','coverage','thickness'])if(Number.isFinite(src[k]))state[key][k]=clamp(src[k],0,100);state[key].color=validHairColor(src.color)||defaults.color;}
 return state;
}
export const hasBodyHair=state=>hairRegions.some(([k])=>state[k].density>0&&state[k].coverage>0);
const SIZE=2048;
const density={chest:300,abdomen:220,back:240,underarms:1050,arms:500,legs:500};
const lengths={chest:.071,abdomen:.053,back:.042,underarms:.10,arms:.048,legs:.065}; // decimeters
const fade=(a,b,v)=>{const t=clamp((v-a)/(b-a));return t*t*(3-2*t);};
const band=(lo,hi,edge,v)=>fade(lo,lo+edge,v)*(1-fade(hi-edge,hi,v));
const ellipse=(x,y,z,cx,cy,cz,rx,ry,rz)=>1-fade(.20,1,Math.hypot((x-cx)/rx,(y-cy)/ry,(z-cz)/rz));
function random(seed){let n=seed>>>0;return ()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};}
function weightFor(geom,index,pattern){
 const ids=geom.skinIndices[index],w=geom.skinWeights[index];if(!ids||!w||!geom.bones)return 0;
 let t=0;for(const k of ['x','y','z','w'])if(pattern.test(geom.bones[ids[k]]?.name||''))t+=w[k];return clamp(t);
}
function regionWeights(p,n,arm,leg){
 const x=Math.abs(p.x),y=p.y,z=p.z;
 // Reference topology coordinates, NOT altered by the character's morphs.
 // The armpit crease is the inner upper-arm/torso junction, not the shoulder cap.
 const inner=clamp((-Math.sign(p.x)*n.x-n.y*.8+.2)/1.1);
 const under=ellipse(x,y,z,1.62,4.31,.48,.65,.69,.83)*fade(.08,.38,inner);
 const torso=(1-fade(1.35,1.90,x))*(1-fade(.10,.65,arm));
 const front=fade(.38,.90,z),rear=1-fade(-.12,.22,z);
 return {
  chest:torso*front*band(2.85,5.45,.55,y)*(1-fade(.72,1.45,x))*(1-under),
  abdomen:torso*front*band(.45,3.25,.48,y)*(1-fade(.28,1.20,x)),
  back:torso*rear*band(.85,5.55,.65,y)*(1-under),
  underarms:under,
  arms:fade(.28,.80,arm)*(1-under)*band(1.55,5.45,.3,y),
  legs:fade(.25,.85,leg)*band(-7.65,-.65,.55,y)
 };
}
function makeCanvas(size=SIZE){const c=document.createElement('canvas');c.width=c.height=size;return c;}
function textureImage(texture){
 if(!texture)return Promise.resolve(null);
 return new Promise((resolve,reject)=>{let attempts=0;function poll(){const img=texture.image;if(img&&(img.naturalWidth||img.width)&&(img.naturalHeight||img.height)&&img.complete!==false)resolve(img);else if(++attempts>=150)reject(Error('Skin texture did not finish loading'));else setTimeout(poll,80);}poll();});
}
function drawBase(canvas,img,color){const ctx=canvas.getContext('2d');ctx.clearRect(0,0,SIZE,SIZE);if(img){ctx.drawImage(img,0,0,SIZE,SIZE);if(color.getHex()!==0xffffff){const pixels=ctx.getImageData(0,0,SIZE,SIZE),d=pixels.data;for(let i=0;i<d.length;i+=4){d[i]*=color.r;d[i+1]*=color.g;d[i+2]*=color.b;}ctx.putImageData(pixels,0,0);}}else{ctx.fillStyle='#'+color.getHexString();ctx.fillRect(0,0,SIZE,SIZE);}}
export class BodyHairPainter {
 constructor(geometry){
  this.skinMasks=createSkinMasks(geometry);this.roots=Object.fromEntries(hairRegions.map(([key])=>[key,[]]));this.record=null;this.mask=makeCanvas();const mask=this.mask.getContext('2d');
  const rand=random(14789),v=geometry.vertices,uvs=geometry.faceVertexUvs[0];
  const arm=v.map((_,i)=>weightFor(geometry,i,/upperarm|lowerarm/i)),leg=v.map((_,i)=>weightFor(geometry,i,/upperleg|lowerleg/i));
  const body=geometry.faces.map((f,i)=>[f,i]).filter(([f])=>(f.oldMaterialIndex??f.materialIndex)===0);
  mask.fillStyle='#fff';mask.beginPath();
  for(const [f,i] of body){
   const uv=uvs[i];if(!uv||uv.length!==3)continue;
   // Skin island mask prevents strokes bleeding onto unrelated UV islands.
   mask.moveTo(uv[0].x*SIZE,(1-uv[0].y)*SIZE);mask.lineTo(uv[1].x*SIZE,(1-uv[1].y)*SIZE);mask.lineTo(uv[2].x*SIZE,(1-uv[2].y)*SIZE);mask.closePath();
   const a=v[f.a],b=v[f.b],c=v[f.c],e1=b.clone().sub(a),e2=c.clone().sub(a);
   const cross=e1.clone().cross(e2),area=cross.length()/2;if(area<1e-8)continue;
   const n=cross.normalize(),center=a.clone().add(b).add(c).divideScalar(3);
   const w=regionWeights(center,n,(arm[f.a]+arm[f.b]+arm[f.c])/3,(leg[f.a]+leg[f.b]+leg[f.c])/3);
   const d11=e1.dot(e1),d12=e1.dot(e2),d22=e2.dot(e2),det=d11*d22-d12*d12;if(det<1e-14)continue;
   for(const [key] of hairRegions){
    if(w[key]<.005)continue;
    const expected=area*density[key],count=Math.floor(expected+rand());
    for(let j=0;j<count;j++){
     let s=rand(),t=rand();if(s+t>1){s=1-s;t=1-t;}
     const p=a.clone().addScaledVector(e1,s).addScaledVector(e2,t);
     const aw=arm[f.a]*(1-s-t)+arm[f.b]*s+arm[f.c]*t,lw=leg[f.a]*(1-s-t)+leg[f.b]*s+leg[f.c]*t;
     const weight=regionWeights(p,n,aw,lw)[key];if(weight<.015)continue;
     const u=uv[0].x+(uv[1].x-uv[0].x)*s+(uv[2].x-uv[0].x)*t;
     const vv=uv[0].y+(uv[1].y-uv[0].y)*s+(uv[2].y-uv[0].y)*t;
     const side=Math.sign(p.x)||1,dir=new THREE.Vector3(side*(key==='arms'?.82:key==='chest'?.36:.10)+(rand()-.5)*.85,-1+(rand()-.5)*.4,key==='arms'?.43:(rand()-.5)*.5);
     dir.addScaledVector(n,-dir.dot(n));if(dir.lengthSq()<1e-5)continue;dir.normalize();
     const pe=dir.dot(e1),qe=dir.dot(e2),alpha=(pe*d22-qe*d12)/det,beta=(qe*d11-pe*d12)/det;
     const length=lengths[key]*(.40+rand()*1.10);
     let dx=(alpha*(uv[1].x-uv[0].x)+beta*(uv[2].x-uv[0].x))*length*SIZE,dy=-(alpha*(uv[1].y-uv[0].y)+beta*(uv[2].y-uv[0].y))*length*SIZE;
     const pixelLength=Math.hypot(dx,dy);if(pixelLength<.1)continue;const scale=clamp(pixelLength,1.15,13)/pixelLength;dx*=scale;dy*=scale;
     this.roots[key].push({x:u*SIZE,y:(1-vv)*SIZE,dx,dy,weight,chance:rand(),opacity:.3+rand()*.6,bend:(rand()-.5)*.55});
    }
   }
  }
  mask.fill();
 }
 restore(){
  const r=this.record;if(!r)return;
  // A skin is cached and reused by the engine, so always restore its original map.
  r.mat.map=r.originalMap;r.mat.color.copy(r.originalColor);r.mat.needsUpdate=true;
  if(r.texture)r.texture.dispose();this.record=null;
 }
 async apply(mat,state,exportOnly=false,skinTone=defaultSkinTone(),reference=null){
  if(!mat)throw Error('Skin material not available');
  if(this.record&&this.record.mat!==mat)this.restore();
  const active=hasBodyHair(state),toneActive=hasSkinTone(skinTone);
  const recipe=normalizeReference(reference),recipeActive=recipe?.family==='Skin'&&recipe.strength>0;
  if(!active&&!toneActive&&!recipeActive&&!exportOnly){this.restore();return null;}
  if(!this.record){
   const originalMap=mat.map,originalColor=mat.color.clone(),image=await textureImage(originalMap);
   const base=makeCanvas();drawBase(base,image,originalColor);
   this.record={mat,originalMap,originalColor,base,canvas:makeCanvas(),overlay:makeCanvas(),texture:null};
  }
  const r=this.record,ctx=r.canvas.getContext('2d'),hair=r.overlay.getContext('2d');
  ctx.clearRect(0,0,SIZE,SIZE);
  if(toneActive||recipeActive){
   const key=JSON.stringify([skinTone,recipeActive?recipe:null]);
   if(r.toneKey!==key){
    if(!r.basePixels)r.basePixels=r.base.getContext('2d').getImageData(0,0,SIZE,SIZE).data;
    if(!r.gradedPixels)r.gradedPixels=ctx.createImageData(SIZE,SIZE);
    let src=r.basePixels;
    if(recipeActive){
     const recipeKey=JSON.stringify(recipe);
     if(r.recipeKey!==recipeKey){
      const atlas=this.skinMasks, w=atlas.size, lip=atlas.masks[atlas.masks.length-2],areola=atlas.masks[atlas.masks.length-1];
      if(!this.referenceMask)this.referenceMask=this.mask.getContext('2d').getImageData(0,0,SIZE,SIZE).data;
      const pigment=(x,y)=>Math.max(lip[Math.min(w-1,Math.floor(y*w/SIZE))*w+Math.min(w-1,Math.floor(x*w/SIZE))],areola[Math.min(w-1,Math.floor(y*w/SIZE))*w+Math.min(w-1,Math.floor(x*w/SIZE))])/255;
      r.recipePixels=new Uint8ClampedArray(r.basePixels);
      transferReferencePixels(r.recipePixels,SIZE,SIZE,recipe,{sampleMask:(x,y)=>this.referenceMask[(y*SIZE+x)*4+3]/255*(1-pigment(x,y)),applyMask:(x,y)=>1-pigment(x,y)});
      r.recipeKey=recipeKey;
     }
     src=r.recipePixels;
    }
    if(toneActive)gradeSkinPixels(src,r.gradedPixels.data,SIZE,SIZE,skinTone,this.skinMasks);
    else r.gradedPixels.data.set(src);
    r.toneKey=key;
   }
   ctx.putImageData(r.gradedPixels,0,0);
  }else ctx.drawImage(r.base,0,0);

  hair.clearRect(0,0,SIZE,SIZE);hair.lineCap='round';hair.lineJoin='round';
  if(active){
   for(const [key] of hairRegions){
    const settings=state[key],coverage=settings.coverage/100,amount=settings.density/100;
    if(!amount||!coverage)continue;
    hair.strokeStyle=settings.color;
    const threshold=(1-coverage)*.93;
    for(const h of this.roots[key]){
     if(h.weight<threshold)continue;
     const edge=fade(threshold,Math.min(1,threshold+.20),h.weight);
     if(h.chance>amount*edge*Math.sqrt(h.weight))continue;
     hair.lineWidth=.38+settings.thickness/100*1.15;hair.globalAlpha=h.opacity*(.58+settings.thickness/100*.25);
     hair.beginPath();hair.moveTo(h.x,h.y);hair.quadraticCurveTo(h.x+h.dx*.52-h.dy*h.bend,h.y+h.dy*.52+h.dx*h.bend,h.x+h.dx,h.y+h.dy);hair.stroke();
    }
   }
   hair.globalAlpha=1;hair.globalCompositeOperation='destination-in';hair.drawImage(this.mask,0,0);hair.globalCompositeOperation='source-over';ctx.drawImage(r.overlay,0,0);
  }
  if(active||toneActive||recipeActive){
   if(!r.texture){r.texture=r.originalMap?r.originalMap.clone():new THREE.Texture(r.canvas);r.texture.image=r.canvas;r.texture.format=THREE.RGBAFormat;r.texture.anisotropy=4;}
   r.texture.needsUpdate=true;mat.map=r.texture;mat.color.set(0xffffff);mat.needsUpdate=true;
  }else{
   // Export alone must not change the rendered skin or allocate a GPU texture.
   const result=r.canvas;this.restore();return result;
  }
  return r.canvas;
 }
}


