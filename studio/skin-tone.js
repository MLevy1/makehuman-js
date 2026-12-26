// Nondestructive color grading on the original hm08 diffuse atlas.
// Region masks are made from the unchanged rest topology, not morphed positions.
export const skinRegions=[
 ['face','Head / face'],['neck','Neck'],['chest','Chest'],['abdomen','Abdomen'],['back','Back'],['hips','Hips / seat'],['arms','Arms'],['hands','Hands'],['legs','Legs'],['feet','Feet'],['underarms','Underarms'],['lips','Lips'],['areolae','Nipples / areolae']
];
export const toneControls=[
 ['depth','Skin depth','Lighter','Darker'],
 ['warmth','Warmth','Cooler','Warmer'],
 ['tint','Undertone','Olive','Rosy'],
 ['saturation','Saturation','Muted','Richer']
];
const fields=toneControls.map(([k])=>k);
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const fade=(a,b,v)=>{const t=clamp((v-a)/(b-a));return t*t*(3-2*t);};
const band=(lo,hi,edge,v)=>fade(lo,lo+edge,v)*(1-fade(hi-edge,hi,v));
export const defaultGrade=()=>({depth:0,warmth:0,tint:0,saturation:0});
export const defaultSkinTone=()=>({global:defaultGrade(),regions:Object.fromEntries(skinRegions.map(([k])=>[k,defaultGrade()]))});
export function normalizeSkinTone(value){
 const grade=v=>Object.fromEntries(fields.map(k=>[k,Number.isFinite(v?.[k])?clamp(v[k],-100,100):0]));
 return {global:grade(value?.global),regions:Object.fromEntries(skinRegions.map(([k])=>[k,grade(value?.regions?.[k])]))};
}
export const hasGrade=g=>fields.some(k=>g[k]!==0);
export const hasSkinTone=s=>hasGrade(s.global)||skinRegions.some(([k])=>hasGrade(s.regions[k]));
function boneWeight(g,i,pattern){
 const ids=g.skinIndices[i],weights=g.skinWeights[i];if(!ids||!weights)return 0;
 let w=0;for(const k of ['x','y','z','w'])if(pattern.test(g.bones[ids[k]]?.name||''))w+=weights[k];return clamp(w);
}
function broadWeights(g,i){
 const {x,y,z}=g.vertices[i],ax=Math.abs(x);
 const arms=boneWeight(g,i,/upperarm|lowerarm/i),hands=boneWeight(g,i,/wrist|finger/i),legs=boneWeight(g,i,/upperleg|lowerleg/i),feet=boneWeight(g,i,/foot|toe/i);
 const arm=fade(.12,.80,arms),hand=fade(.08,.85,hands),leg=fade(.10,.85,legs),foot=fade(.10,.85,feet);
 const torso=(1-fade(.06,.65,arms+hands))*(1-fade(1.25,1.90,ax));
 const front=fade(.05,.85,z),rear=1-fade(.10,.72,z);
 const under=1-fade(.2,1,Math.hypot((ax-1.62)/.64,(y-4.31)/.68,(z-.48)/.83));
 return [fade(5.96,6.45,y)*(1-fade(.25,.85,arms)),band(4.75,6.48,.58,y)*(1-fade(.45,1.02,ax)),torso*front*band(2.3,5.55,.65,y),torso*front*band(.20,3.36,.63,y),torso*rear*band(.2,5.55,.65,y),torso*band(-1.42,1.24,.55,y),arm*(1-hand),hand,leg*(1-foot),foot,under,0,0];
}
// Fine pigment masks use the hm08 UV landmarks. The atlas is rotated around
// the mouth, so a tapered ellipse in atlas space follows the lip outline.
export function pigmentWeights(u,v){
 const x=u*512,y=v*512;
 const lip=1-fade(.53,1,Math.hypot((x-465)/9.7,(y-264.4)/13.0));
 const areola=Math.max(...[.3250975,.43596313].map(cx=>1-fade(.35,1,Math.hypot((x-cx*512)/7.5,(y-(1-.69782)*512)/6.8))));
 return [lip,areola];
}
export const MASK_SIZE=512;
// Barycentric rasterization gives smooth, stable mask boundaries across UV
// triangles. Rasterize only the actual skin surface, not helper/eye meshes.
export function createSkinMasks(geometry,size=MASK_SIZE){
 const count=skinRegions.length,pixels=size*size;
 const weights=geometry.vertices.map((_,i)=>broadWeights(geometry,i)),out=Array.from({length:count},()=>new Uint8Array(pixels));
 for(let i=0;i<geometry.faces.length;i++){
  const f=geometry.faces[i];if((f.oldMaterialIndex??f.materialIndex)!==0)continue;
  const uv=geometry.faceVertexUvs[0][i];if(!uv||uv.length!==3)continue;
  const p=uv.map(v=>[v.x*size,(1-v.y)*size]),[a,b,c]=p;
  const den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);if(Math.abs(den)<1e-8)continue;
  const x0=Math.max(0,Math.floor(Math.min(...p.map(q=>q[0])))),x1=Math.min(size-1,Math.ceil(Math.max(...p.map(q=>q[0]))));
  const y0=Math.max(0,Math.floor(Math.min(...p.map(q=>q[1])))),y1=Math.min(size-1,Math.ceil(Math.max(...p.map(q=>q[1]))));
  const A=weights[f.a],B=weights[f.b],C=weights[f.c];
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
   const px=x+.5,py=y+.5,t=((b[1]-c[1])*(px-c[0])+(c[0]-b[0])*(py-c[1]))/den,s=((c[1]-a[1])*(px-c[0])+(a[0]-c[0])*(py-c[1]))/den,w=1-t-s;
   if(t<-.001||s<-.001||w<-.001)continue;
   const at=y*size+x;
   for(let k=0;k<count-2;k++)out[k][at]=Math.max(out[k][at],Math.round(clamp(A[k]*t+B[k]*s+C[k]*w)*255));
   const [lip,areola]=pigmentWeights(px/size,py/size);out[count-2][at]=Math.round(255*lip);out[count-1][at]=Math.round(255*areola);
  }
 }
 // Extend regional pigment a few texels into UV gutters to prevent visible
 // seams with bilinear filtering, while leaving the regional cores unchanged.
 for(const m of out){for(let pass=0;pass<2;pass++){const copy=m.slice();for(let y=1;y<size-1;y++)for(let x=1;x<size-1;x++){const at=y*size+x;if(copy[at]===0)m[at]=Math.round(Math.max(copy[at-1],copy[at+1],copy[at-size],copy[at+size])*.68);}}}
 return {size,masks:out};
}
// Rational luminance curve keeps dark and light detail recoverable. Color
// offsets depend on luminance, so deep tones do not become chalky overlays.
export function gradePixel(r,g,b,depth,warmth,tint,saturation){
 const lum=.2126*r+.7152*g+.0722*b;
 const l=lum/255,adjusted=255*l/(l+(1-l)*depth||1);
 const sat=Math.max(0,1+saturation/100),ratio=lum>0?Math.min(3,adjusted/lum):1;
 const chroma=sat*ratio,mid=4*(adjusted/255)*(1-adjusted/255);
 const warm=warmth*.36*mid,rose=tint*.29*mid;
 return [adjusted+(r-lum)*chroma+warm+rose,adjusted+(g-lum)*chroma-rose*.67,adjusted+(b-lum)*chroma-warm+rose*.18];
}
// Accumulate regional offsets at a small atlas resolution, then interpolate
// them when grading full resolution pixels. Only enabled regions are visited.
export function gradeSkinPixels(source,destination,width,height,state,atlas){
 const enabled=skinRegions.map(([k],i)=>[state.regions[k],atlas.masks[i]]).filter(([g])=>hasGrade(g));
 const size=atlas.size,n=size*size;
 const channels=fields.map(()=>new Float32Array(n));
 for(let k=0;k<4;k++){const f=fields[k],a=channels[k],v=state.global[f];a.fill(v);for(const [grade,mask] of enabled)if(grade[f]){const value=grade[f]/255;for(let i=0;i<n;i++)a[i]+=mask[i]*value;}}
 for(let i=0;i<n;i++)channels[0][i]=Math.pow(2,clamp(channels[0][i],-150,150)/50);
 const x0=new Uint16Array(width),x1=new Uint16Array(width),fx=new Float32Array(width);
 for(let x=0;x<width;x++){const v=clamp((x+.5)*size/width-.5,0,size-1);x0[x]=Math.floor(v);x1[x]=Math.min(size-1,x0[x]+1);fx[x]=v-x0[x];}
 // Keep the hot loop allocation-free. Compute interpolated rows once,
 // including the vertical interpolation at this output row.
 const rows=fields.map(()=>new Float32Array(width));
 for(let y=0;y<height;y++){
  const v=clamp((y+.5)*size/height-.5,0,size-1),ya=Math.floor(v),yb=Math.min(size-1,ya+1),fy=v-ya;
  for(let k=0;k<4;k++){const a=channels[k],row=rows[k],A=ya*size,B=yb*size;for(let x=0;x<width;x++){const l=x0[x],r=x1[x],t=fx[x];row[x]=(a[A+l]*(1-t)+a[A+r]*t)*(1-fy)+(a[B+l]*(1-t)+a[B+r]*t)*fy;}}
  const [depth,warmth,tint,saturation]=rows;
  for(let x=0;x<width;x++){
   const i=(y*width+x)*4,r=source[i],g=source[i+1],b=source[i+2],l=(.2126*r+.7152*g+.0722*b)/255;
   const adjusted=255*l/(l+(1-l)*depth[x]||1),ratio=l>0?Math.min(3,adjusted/(255*l)):1,chroma=Math.max(0,1+saturation[x]/100)*ratio,lum=l*255,mid=4*(adjusted/255)*(1-adjusted/255),warm=warmth[x]*.36*mid,rose=tint[x]*.29*mid;
   destination[i]=adjusted+(r-lum)*chroma+warm+rose;destination[i+1]=adjusted+(g-lum)*chroma-rose*.67;destination[i+2]=adjusted+(b-lum)*chroma-warm+rose*.18;destination[i+3]=source[i+3];
  }
 }
}
