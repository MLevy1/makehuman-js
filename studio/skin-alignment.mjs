// Local inverse UV warp of the bundled MakeHuman diffuse map.
// Coordinates use source-pixel centers (512px atlas), not mesh positions.
// Centers are the mean UVs of the 16-vertex nipple-point rings:
// 1778–1793 and 8450–8465 of human_full_size.json.
// Offsets are the measured stock texture chroma-center displacement.
export const ORIGINAL_SKIN='young_caucasian_female/young_caucasian_female.json';
export const ALIGNED_SKIN='young_caucasian_female/aligned-v1.json';
export const LANDMARKS=[
 {u:.3250975,v:.69782,dx:-.01,dy:-1.43},
 {u:.43596313,v:.69782,dx:1.10,dy:-1.15}
];
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const smooth=t=>t*t*(3-2*t);
export function sourcePoint(x,y,width,height,landmarks=LANDMARKS){
 let sx=x,sy=y;
 for(const {u,v,dx,dy} of landmarks){
  const cx=u*width-.5,cy=(1-v)*height-.5;
  const r=Math.hypot((x-cx)*512/width,(y-cy)*512/height);
  // Translate the landmark and nearby pigmentation as a unit. Feather to
  // zero before reaching unrelated UV islands; untouched areas only upscale.
  const w=1-smooth(clamp((r-4)/4,0,1));
  sx+=dx*width/512*w;sy+=dy*height/512*w;
 }
 return [sx,sy];
}
export function resample(source,size=2048,landmarks=LANDMARKS){
 const {width:w,height:h,data}=source;
 const output=Buffer.alloc(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const [sx,sy]=sourcePoint((x+.5)*w/size-.5,(y+.5)*h/size-.5,w,h,landmarks);
  const px=clamp(sx,0,w-1),py=clamp(sy,0,h-1);
  const x0=Math.floor(px),y0=Math.floor(py),x1=Math.min(w-1,x0+1),y1=Math.min(h-1,y0+1);
  const a=px-x0,b=py-y0,k=(y*size+x)*4;
  const i00=(y0*w+x0)*4,i10=(y0*w+x1)*4,i01=(y1*w+x0)*4,i11=(y1*w+x1)*4;
  for(let c=0;c<4;c++)output[k+c]=Math.round((1-b)*((1-a)*data[i00+c]+a*data[i10+c])+b*((1-a)*data[i01+c]+a*data[i11+c]));
 }
 return {width:size,height:size,data:output};
}
