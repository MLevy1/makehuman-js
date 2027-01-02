// Conservative local appearance reconstruction. These are color/geometry
// hypotheses, not semantic AI segmentation; ambiguous surfaces stay visible
// in the review map. No photo or color data leaves the browser.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const lum=(r,g,b)=>.2126*r+.7152*g+.0722*b;
const chroma=(r,g,b)=>{const s=Math.max(1,r+g+b);return [r/s,g/s,b/s];};
const median=a=>a.sort((x,y)=>x-y)[a.length>>1];
export const materialNames=['Unknown','Skin-like','Fabric-like','Hair-like','Footwear-like'];
export const materialColors=[[115,125,140],[237,171,110],[74,135,225],[74,186,119],[170,128,219]];
export function estimateSkinPalette(samples){
 if(samples.length<12)return null;
 const rgb=[0,1,2].map(k=>median(samples.map(p=>p[k]))),l=lum(...rgb),c=chroma(...rgb);
 if(l<18||l>248)return null;
 const errors=samples.map(p=>Math.hypot(...chroma(...p).map((v,k)=>v-c[k]))),mad=median(errors);
 if(mad>.065)return null;
 return {rgb,l,c,tolerance:clamp(mad*3+.035,.05,.105)};
}
export function classifyColor(r,g,b,region,palette){
 if(!palette)return 0;
 const l=lum(r,g,b),c=chroma(r,g,b),d=Math.hypot(...c.map((v,k)=>v-palette.c[k])),ratio=l/palette.l;
 // Relative chroma and brightness accommodate a range of skin tones. Don't
 // force ambiguous warm textiles into a skin or hair class.
 if(d<palette.tolerance&&ratio>.60&&ratio<1.68)return 1;
 const warm=r>b*1.20&&g>b*1.035,skinHue=d<palette.tolerance*1.8;
 if(warm&&skinHue&&ratio<.60&&ratio>.20)return 3;
 if(region==='foot'&&(ratio<.67||d>palette.tolerance*1.4))return 4;
 if((ratio<.60&&!warm)||d>palette.tolerance*1.7)return 2;
 return 0;
}
export function materialSourceWeight(region,key,label,angle){
 const horizontal=key==='front'||key==='back',vertical=key==='top'||key==='bottom';
 let w=1;
 if(region==='torso'||region==='hip'||region==='leg'||region==='neck'){
  if(horizontal)w=1.30;
  if(vertical)w=.24;
  if(label===3)w*=.32; // hanging hair is likely an occlusion, not body material
 }else if(region==='face'){
  if(key==='front')w=1.6;
  if(vertical)w=.20;
 }else if(region==='scalp'){
  if(key==='bottom')w=.14;
 }else if(region==='arm'){
  if(horizontal)w=1.15;
  if(vertical)w=.65;
 }
 // The hand/foot surfaces retain genuine top/bottom evidence.
 return w;
}
export function initMaterialBake(bake,palette){
 const n=bake.size*bake.size;
 bake.material={palette,label:new Uint8Array(n),altLabel:new Uint8Array(n),altWeight:new Uint16Array(n),altRGB:new Uint8Array(n*3),altMirror:new Uint8Array(n),altSource:new Uint8Array(n),source:new Uint8Array(n),review:new Uint8Array(n)};
 return bake;
}
const setAlt=(m,i,label,w,rgb,mirrored,source)=>{m.altMirror[i]=mirrored?1:0;m.altSource[i]=source;m.altLabel[i]=label;m.altWeight[i]=w;const o=i*3;m.altRGB[o]=rgb[0];m.altRGB[o+1]=rgb[1];m.altRGB[o+2]=rgb[2];};
// Keep one best observed source and the strongest incompatible alternative.
// Never average unlike materials into a fictitious intermediate color.
export function materialSample(bake,i,rgb,weight,quality,region,key,mirrored=false){
 const m=bake.material,o=i*4,label=classifyColor(rgb[0],rgb[1],rgb[2],region,m.palette),w=clamp(Math.round(weight*materialSourceWeight(region,key,label,quality)*(mirrored?.55:1)),1,65535);
 const old=bake.weights[i],existing=m.label[i],oldMirror=!!bake.mirrored?.[i],source=['front','back','side','right','top','bottom'].indexOf(key)+1;
 if(mirrored&&old&&!oldMirror&&bake.rgba[o+3]>=105)return;
 if(!mirrored&&oldMirror){bake.weights[i]=0;}
 const prior=bake.weights[i];
 if(prior&&label!==existing&&label&&existing&&Math.min(w,prior)>=120&&Math.min(w,prior)/Math.max(w,prior)>.15)m.review[i]|=1;
 if(prior&&w<=prior){
  if(label!==existing&&label&&w>m.altWeight[i])setAlt(m,i,label,w,rgb,mirrored,source);
  return;
 }
 if(prior&&label!==existing&&existing&&prior>m.altWeight[i])setAlt(m,i,existing,prior,bake.rgba.subarray(o,o+3),oldMirror,m.source[i]);
 if(m.altLabel[i]===label){m.altLabel[i]=0;m.altWeight[i]=0;}
 bake.weights[i]=w;m.label[i]=label;m.source[i]=source;for(let k=0;k<3;k++)bake.rgba[o+k]=rgb[k];bake.rgba[o+3]=Math.round(255*quality);
 if(bake.mirrored)bake.mirrored[i]=mirrored?1:0;
}
// Remove only small disputed islands with a strong surrounding material
// consensus AND a directly observed alternative. Retain unsupported areas
// for review, rather than inventing garment edges or painting across seams.
export function repairMaterials(bake){
 const {size,domain,rgba,weights,material:m}=bake,n=size*size;if(!m)return 0;
 const labels=m.label.slice(),radius=Math.max(2,Math.round(size/256)),dirs=[[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]];
 let repaired=0;
 for(let i=0;i<n;i++){
  if(!domain[i]||!weights[i]||!m.altWeight[i]||!(m.review[i]&1))continue;
  const target=m.altLabel[i];if(!target||target===labels[i]||m.altWeight[i]<Math.max(120,weights[i]*.20))continue;
  const x=i%size,y=Math.floor(i/size);let votes=0,valid=0;
  for(const [dx,dy] of dirs){
   const x1=x+dx*radius,y1=y+dy*radius;if(x1<0||x1>=size||y1<0||y1>=size)continue;
   let connected=true;for(let k=1;k<=radius;k++){if(!domain[(y+dy*k)*size+x+dx*k]){connected=false;break;}}
   const j=y1*size+x1;if(!connected||!weights[j]||!labels[j])continue;
   valid++;if(labels[j]===target)votes++;
  }
  if(valid>=6&&votes>=6&&votes/valid>=.85){const o=i*4,a=i*3;rgba[o]=m.altRGB[a];rgba[o+1]=m.altRGB[a+1];rgba[o+2]=m.altRGB[a+2];m.label[i]=target;m.source[i]=m.altSource[i];if(bake.mirrored)bake.mirrored[i]=m.altMirror[i];m.review[i]=2;repaired++;}
 }
 return repaired;
}
export function materialReviewMap(bake,fill){
 const n=bake.size*bake.size,out=new Uint8ClampedArray(n*4),m=bake.material;let conflict=0;
 for(let i=0;i<n;i++){
  if(!bake.domain[i])continue;const o=i*4;
  let color=materialColors[m.label[i]];if(!bake.weights[i])color=fill?.[i]<255?[83,148,233]:[137,48,55];else if(m.review[i]===1){color=[244,82,159];conflict++;}else if(m.review[i]===2)color=[66,219,200];out.set([...color,255],o);
 }
 return {rgba:out,conflict};
}
