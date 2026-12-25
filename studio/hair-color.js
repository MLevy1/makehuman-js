/* Recolor an existing hair diffuse texture. Shape, UVs, transparency and other maps remain unchanged. */
import * as THREE from 'three';
const records=new WeakMap();
export const hairSwatches=[
 ['Black','#262321'],['Dark brown','#493027'],['Brown','#70482f'],
 ['Chestnut','#995e3c'],['Auburn','#9a4932'],['Blonde','#d6b173'],
 ['Gray','#969696'],['White','#e7e4db']
];
export const validHairColor=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v.toLowerCase():null;
async function imageReady(texture){
 for(let i=0;i<100;i++){
  const img=texture.image;
  if(img&&(img.naturalWidth||img.width)&&(img.naturalHeight||img.height)&&img.complete!==false)return img;
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 throw Error('Hair texture did not finish loading');
}
function record(mat){
 let r=records.get(mat);
 if(!r){r={map:mat.map,color:mat.color.clone(),tinted:null,source:null};records.set(mat,r);}
 return r;
}
async function sourceImage(r){
 if(r.source)return r.source;
 const img=await imageReady(r.map),w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)throw Error('Canvas unavailable');
 ctx.drawImage(img,0,0,w,h);
 const data=ctx.getImageData(0,0,w,h),pixels=data.data;
 let sum=0,weight=0;
 for(let i=0;i<pixels.length;i+=4){
  const a=pixels[i+3]/255;if(a<.03)continue;
  sum+=(.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2])*a;weight+=a;
 }
 r.source={data,average:weight?sum/weight:100};return r.source;
}
async function tintMaterial(mat,color){
 if(!mat.color)return;
 const r=record(mat);
 if(!color){
  mat.map=r.map;mat.color.copy(r.color);mat.needsUpdate=true;
  if(r.tinted){r.tinted.dispose();r.tinted=null;}
  return;
 }
 if(!r.map){mat.color.set(color);mat.needsUpdate=true;return;}
 const {data,average}=await sourceImage(r);
 const canvas=document.createElement('canvas');canvas.width=data.width;canvas.height=data.height;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('Canvas unavailable');
 const out=ctx.createImageData(data.width,data.height),src=data.data,dst=out.data;
 const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
 for(let i=0;i<src.length;i+=4){
  const lum=.2126*src[i]+.7152*src[i+1]+.0722*src[i+2];
  const light=Math.max(.25,Math.min(1.75,Math.pow((lum+8)/(average+8),.65)));
  dst[i]=rgb[0]*light;dst[i+1]=rgb[1]*light;dst[i+2]=rgb[2]*light;dst[i+3]=src[i+3];
 }
 ctx.putImageData(out,0,0);
 const next=r.map.clone();next.image=canvas;next.format=THREE.RGBAFormat;next.needsUpdate=true;
 mat.map=next;mat.color.set(0xffffff);mat.needsUpdate=true;
 if(r.tinted)r.tinted.dispose();r.tinted=next;
}
export async function recolorHair(proxy,color){
 if(!proxy?.mesh)return;
 const mat=proxy.mesh.material;
 for(const m of mat.materials||[mat])await tintMaterial(m,validHairColor(color));
}
