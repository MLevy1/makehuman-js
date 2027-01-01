// Experimental, topology-preserving neutral-space deformation. This is an
// optional layer AFTER the regular MakeHuman targets; no modifier is changed.
// Distances here are in the engine's native decimetres.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const maxCorrectionVertices=40000;
function decodeCorrection(value,count){
 if(!Number.isInteger(count)||count<1||count>maxCorrectionVertices||typeof value!=='string'||value.length!==count*8)return null;
 try{const raw=atob(value);if(raw.length!==count*6)return null;const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0)),view=new DataView(bytes.buffer),out=new Float32Array(count*3);for(let i=0;i<out.length;i++)out[i]=view.getInt16(i*2,true)*.001;return out;}catch{return null;}
}
const correctionCache=new WeakMap();
export function normalizeDirectFit(value){
 if(value?.version===2){
  const base=value.base==null?null:value.base?.version===1?normalizeDirectFit(value.base):null;
  if(value.base!=null&&!base)return null;
  const deltas=decodeCorrection(value.offsets,value.count);if(!deltas)return null;
  const fit={version:2,base,count:value.count,offsets:value.offsets};correctionCache.set(fit,deltas);return fit;
 }
 if(!value||value.version!==1||!Number.isFinite(value.minY)||!Number.isFinite(value.maxY)||value.maxY-value.minY<5||value.maxY-value.minY>25||!Number.isFinite(value.scale)||value.scale<.55||value.scale>1.8)return null;
 const normalize=(rows,min=.55,max=1.75)=>{
  if(!Array.isArray(rows)||rows.length>30)return null;
  let last=-1;const result=[];
  for(const r of rows){if(!Array.isArray(r)||r.length!==2||!Number.isFinite(r[0])||!Number.isFinite(r[1])||r[0]<0||r[0]>1||r[0]<=last||r[1]<min||r[1]>max)return null;last=r[0];result.push([r[0],r[1]]);}
  return result;
 };
 const width=normalize(value.width),depth=normalize(value.depth);
 const depthOffset=value.depthOffset===undefined?undefined:normalize(value.depthOffset,-.075,.075);
 return width&&depth&&depthOffset!==null?{version:1,minY:value.minY,maxY:value.maxY,scale:value.scale,width,depth,...(depthOffset?{depthOffset}:{})}:null;
}
function interpolation(rows,t){
 if(!rows.length)return 1;
 if(t<=rows[0][0])return rows[0][1];
 for(let i=1;i<rows.length;i++)if(t<=rows[i][0]){const [a,x]=rows[i-1],[b,y]=rows[i];return x+(y-x)*smooth((t-a)/(b-a));}
 return rows[rows.length-1][1];
}
export function applyDirectFit(vertices,fit){
 if(!fit)return vertices;
 if(fit.version===2){
  if(fit.count!==vertices.length)throw Error('Fitted mesh correction vertex count mismatch');
  let deltas=correctionCache.get(fit);if(!deltas){deltas=decodeCorrection(fit.offsets,fit.count);if(!deltas)throw Error('Invalid fitted mesh correction');correctionCache.set(fit,deltas);}
  applyDirectFit(vertices,fit.base);
  for(let i=0;i<vertices.length;i++){const j=i*3,v=vertices[i];v.x+=deltas[j];v.y+=deltas[j+1];v.z+=deltas[j+2];}
  return vertices;
 }
 const height=fit.maxY-fit.minY;
 for(const v of vertices){
  const t=clamp((fit.maxY-v.y)/height,0,1),x=v.x,z=v.z;
  // Fade torso deformation out across the arm roots. Hands and fingers
  // retain their original relative shape. Smooth interpolation avoids seams.
  const upper=smooth((t-.12)/.065)*(1-smooth((t-.35)/.09));
  const peripheral=smooth((Math.abs(x)/height-.105)/.075);
  const weight=1-upper*peripheral;
  const wx=1+(interpolation(fit.width,t)-1)*weight;
  const wz=1+(interpolation(fit.depth,t)-1)*weight;
  v.x=x*fit.scale*wx;
  v.z=z*fit.scale*wz+(fit.depthOffset?.length?interpolation(fit.depthOffset,t)*height*fit.scale*weight:0);
  v.y=fit.minY+(v.y-fit.minY)*fit.scale;
 }
 return vertices;
}
