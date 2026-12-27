import {normalizeReference} from "./reference-material.mjs";
// Keep appearance settings independent of shape, fitting and geometry.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const num=(v,a,b,f)=>typeof v==='number'&&Number.isFinite(v)?clamp(v,a,b):f;
const color=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)?v.toLowerCase():null;
export function normalizeMaterial(v={}){
 v=v&&typeof v==='object'?v:{};
 return {reference:normalizeReference(v.reference),variant:Number.isInteger(v.variant)&&v.variant>=0&&v.variant<1000?v.variant:null, materialId:typeof v.materialId==='string'&&/^[a-f0-9]{24}$/.test(v.materialId)?v.materialId:null,tint:color(v.tint),roughness:num(v.roughness,0,1,null),metallic:num(v.metallic,0,1,null),opacity:num(v.opacity,0,1,null),irisLeft:color(v.irisLeft),irisRight:color(v.irisRight),brightness:num(v.brightness,50,150,100),saturation:num(v.saturation,0,200,100),ring:num(v.ring,0,100,0),sclera:color(v.sclera)};
}
export const eyeEdited=s=>!!(s.irisLeft||s.irisRight||s.brightness!==100||s.saturation!==100||s.ring||s.sclera);
export const isNativeEye=k=>/^eyes\/(Low-Poly|HighPolyEyes)\//i.test(k);
const rgb=c=>c&&[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
export function editEyePixels(data,w,h,raw){
 const s=normalizeMaterial(raw),whites=rgb(s.sclera);
 const eyes=[[.706,.296,rgb(s.irisLeft)],[.294,.702,rgb(s.irisRight)]];
 for(const [cx,cy,iris] of eyes){
  for(let y=Math.max(0,Math.floor((cy-.25)*h));y<Math.min(h,Math.ceil((cy+.25)*h));y++)for(let x=Math.max(0,Math.floor((cx-.25)*w));x<Math.min(w,Math.ceil((cx+.25)*w));x++){
   const r=Math.hypot((x+.5)/w-cx,(y+.5)/h-cy)/.115,i=(y*w+x)*4;
   const a=smooth(.24,.36,r)*(1-smooth(.91,1.04,r));
   const b=whites?smooth(1.01,1.18,r)*(1-smooth(1.85,2.12,r))*.38:0;
   if(!a&&!b)continue;
   const original=[data[i],data[i+1],data[i+2]],l=.2126*original[0]+.7152*original[1]+.0722*original[2];
   const ring=1-s.ring/100*.72*smooth(.72,.92,r);
   for(let k=0;k<3;k++){
    let v=iris?iris[k]*clamp((l+12)/105,.24,1.65):original[k];
    const lum=iris?(.2126*iris[0]+.7152*iris[1]+.0722*iris[2])*clamp((l+12)/105,.24,1.65):l;
    v=(lum+(v-lum)*s.saturation/100)*s.brightness/100*ring;
    data[i+k]=clamp(original[k]*(1-a-b)+v*a+(whites?original[k]*whites[k]/255*b:0),0,255);
   }
  }
 }
 return data;
}

