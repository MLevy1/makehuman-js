import {maskBounds} from './shape-fit.mjs';
const median=a=>{const b=[...a].sort((x,y)=>x-y),i=b.length>>1;return b.length%2?b[i]:(b[i-1]+b[i])/2;};
const boundsAt=(m,w,y)=>{let l=w,r=-1,n=0;for(let x=0;x<w;x++)if(m[y*w+x]){l=Math.min(l,x);r=x;n++;}return r>=l?{l,r,n,width:r-l+1}:null;};
const bands=[
 ['head',.065,.035,.10],['neck',.152,.135,.17],
 ['chest',.285,.265,.305],['waist',.365,.345,.385],
 ['hips',.455,.435,.475],['thighs',.585,.56,.61],['calves',.815,.79,.84]
];
// Only broad silhouettes, not internal face details. No arms or hands;
// profile neck/head can include a ponytail and are explicitly uncertain.
// Fitted clothing is an outer envelope, not a direct skin measurement.
const garmentAllowance={chest:1.0,waist:.8,hips:1.2};
function envelope(value,base,allowance){
 return base>value?value:base<value-allowance?value-allowance:base;
}
export function directEvidence(views,w,h,{clothed=false,heightCm=170}={}){
 const allowance=(region,height)=>clothed?(garmentAllowance[region]||0)*height/heightCm:0;
 const output={width:[[0,1]],depth:[[0,1]],depthOffset:[[0,0]],regions:[],rejected:[]};
 const valid=[];
 for(const {key,photo,model} of views){
  const a=photo&&maskBounds(photo,w,h),b=model&&maskBounds(model,w,h);
  if(!a||!b){output.rejected.push(key+': no reliable foreground');continue;}
  const height=b.bottom-b.top;
  if(height<h*.55||Math.abs(a.top-b.top)>height*.045||Math.abs(a.bottom-b.bottom)>height*.035){output.rejected.push(key+': crown/floor mismatch');continue;}
  valid.push({key,photo,model,a,b,height,dx:views.find(v=>v.key===key)?.dx});
 }
 for(const [region,t,lo,hi] of bands){
  for(const axis of ['width','depth']){
   const estimates=[];
   for(const v of valid){
    const side=v.key==='side'||v.key==='right';
    if(side!==(axis==='depth'))continue;
    if(side)continue; // profile depth is measured separately below, without hair at the posterior edge
    const values=[];
    for(let y=Math.ceil(v.b.top+lo*v.height);y<=Math.floor(v.b.top+hi*v.height);y+=2){
     const a=boundsAt(v.photo,w,y),b=boundsAt(v.model,w,y);
     if(!a||!b||b.width<5||a.width>v.height*.42||b.width>v.height*.42)continue;
     // Refuse misregistered silhouettes and disconnected arms/legs at torso rows.
     if(Math.abs((a.l+a.r-b.l-b.r)/2)>v.height*.045)continue;
     if(!['thighs','calves'].includes(region)&&(a.n/a.width<.84||b.n/b.width<.84))continue;
     const ratio=envelope(a.width,b.width,2*allowance(region,v.height))/b.width;if(ratio>=.55&&ratio<=1.75)values.push(ratio);
    }
    if(values.length>=3&&(Math.max(...values)-Math.min(...values))<=.48)estimates.push(median(values));
   }
   if(!estimates.length||Math.max(...estimates)-Math.min(...estimates)>.25){
    output[axis].push([t,1]);output.regions.push({region,axis,verified:false});
   }else{
    const ratio=median(estimates);output[axis].push([t,ratio]);output.regions.push({region,axis,verified:true,ratio,views:estimates.length});
   }
  }
 }
 // Screen x points toward the back on the left-facing view and toward
 // the front on the right-facing view. Convert both into native +Z (front).
 // Camera origin is not inferred from a body that has yet to be fitted.
 output.depth=[[0,1]];output.depthOffset=[[0,0]];
 output.regions=output.regions.filter(r=>r.axis!=='depth');
 for(const [region,t,lo,hi] of bands){
  const estimates=[],anteriorOnly=['head','neck','chest','waist'].includes(region);
  for(const v of valid.filter(v=>v.key==='side'||v.key==='right')){
   const sign=v.key==='side'?-1:1,origin=w/2+(Number(v.dx)||0),rows=[];
   for(let y=Math.ceil(v.b.top+lo*v.height);y<=Math.floor(v.b.top+hi*v.height);y+=2){
    const p=boundsAt(v.photo,w,y),m=boundsAt(v.model,w,y);if(!p||!m||m.width<5||m.width>v.height*.29)continue;
    const front=sign<0?p.l:p.r,modelFront=sign<0?m.l:m.r;
    if(Math.abs(front-modelFront)>v.height*.085)continue;
    if(anteriorOnly){const a=sign*(front-modelFront),gap=allowance(region,v.height);rows.push({ratio:1,shift:envelope(a,0,gap)/v.height});continue;}
    if(p.width>v.height*.30||p.n/p.width<.80||m.n/m.width<.80)continue;
    const ratio=envelope(p.width,m.width,2*allowance(region,v.height))/m.width;if(ratio<.55||ratio>1.75)continue;
    const pc=(p.l+p.r)/2-origin,mc=(m.l+m.r)/2-origin;
    rows.push({ratio,shift:sign*(pc-ratio*mc)/v.height});
   }
   if(rows.length<3)continue;
   const ratio=median(rows.map(r=>r.ratio)),shift=median(rows.map(r=>r.shift));
   if(Math.abs(shift)>.075||median(rows.map(r=>Math.abs(r.shift-shift)))>.012)continue;
   estimates.push({ratio,shift});
  }
  const shifts=estimates.map(e=>e.shift),ratios=estimates.map(e=>e.ratio);
  const verified=estimates.length>0&&Math.max(...shifts)-Math.min(...shifts)<=.018&&Math.max(...ratios)-Math.min(...ratios)<=.25;
  const ratio=verified?median(ratios):1,shift=verified?median(shifts):0;
  output.depth.push([t,ratio]);output.depthOffset.push([t,shift]);
  output.regions.push({region,axis:anteriorOnly?'front profile position':'depth and position',verified,ratio,shift,views:estimates.length});
 }
 // The crown and face belong to one cranium, not to separate horizontal
 // slices. Hold the head correction constant through the skull; blend into
 // the neck only below it. Previously the crown was pinned to zero while
 // the face could move by centimeters, creating a slanted forehead.
 for(const rows of [output.width,output.depth,output.depthOffset]){
  rows[0][1]=rows[1][1];rows.splice(2,0,[.112,rows[1][1]]);
 }
 output.width.push([.94,1],[1,1]);output.depth.push([.94,1],[1,1]);output.depthOffset.push([.94,0],[1,0]);
 output.valid=valid.length;
 return output;
}

// Pixel-valued errors, measured on the same fixed photo rows before/after.
// Use both cranial edges above the ears, anterior profile below the ears
// (ponytails are not anatomy), and both edges for frontal views.
export function headContourErrors({key,photo,model},w,h){
 const p=photo&&maskBounds(photo,w,h),m=model&&maskBounds(model,w,h);
 if(!p||!m||p.bottom-p.top<h*.50)return null;
 const height=p.bottom-p.top,profile=key==='side'||key==='right';
 const cranial=[],face=[];
 for(let y=Math.ceil(p.top+.015*height);y<=Math.floor(p.top+.135*height);y++){
  const a=boundsAt(photo,w,y),b=boundsAt(model,w,y),t=(y-p.top)/height;
  if(!a)continue;
  const values=t<.085?cranial:face;
  if(!b){values.push(a.width);continue;}
  if(t<.085||!profile)values.push(Math.abs(a.l-b.l),Math.abs(a.r-b.r));
  else values.push(Math.abs(key==='side'?a.l-b.l:a.r-b.r));
 }
 const avg=a=>a.reduce((s,v)=>s+v,0)/a.length;
 const p90=a=>[...a].sort((x,y)=>x-y)[Math.floor((a.length-1)*.90)];
 return cranial.length>=6&&face.length>=6?{crown:Math.abs(p.top-m.top),cranial:avg(cranial),cranialP90:p90(cranial),face:avg(face)}:null;
}
export function headContourSafe(before,after,tolerance=.75){
 return !!before&&!!after&&['crown','cranial','cranialP90','face'].every(k=>Number.isFinite(before[k])&&Number.isFinite(after[k])&&after[k]<=before[k]+tolerance);
}

// Compare broad visible body areas while excluding the T-pose arm band,
// fingers and feet. The same metric is evaluated before and after.
export function contourMetric(views,w,h,{clothed=false,heightCm=170}={}){
 let diff=0,union=0;
 for(const {key,photo,model} of views){if(!photo||!model)continue;const b=maskBounds(photo,w,h);if(!b)continue;
  for(let y=b.top;y<=b.bottom;y++){const t=(y-b.top)/Math.max(1,b.bottom-b.top);if(t>.175&&t<.255||t>.94)continue;
   if(clothed&&t>.255&&t<.50){
    const p=boundsAt(photo,w,y),m=boundsAt(model,w,y);if(!p||!m)continue;
    const gap=(t<.40?1:1.2)*(b.bottom-b.top)/heightCm;
    const edge=(a,z)=>Math.abs(envelope(a,z,gap)-z);
    diff+=(key==='side'||key==='right')&&t<.42?edge(key==='side'?-p.l:p.r,key==='side'?-m.l:m.r):edge(-p.l,-m.l)+edge(p.r,m.r);
    union+=Math.max(1,p.width,m.width);continue;
   }
   // Hair may extend behind the neck and torso. Compare the visible
   // anterior edge there; do not reward making the body match a ponytail.
   if((key==='side'||key==='right')&&t<.42){
    const p=boundsAt(photo,w,y),m=boundsAt(model,w,y);if(!p||!m)continue;
    diff+=Math.abs(key==='side'?p.l-m.l:p.r-m.r);union+=Math.max(1,m.width);continue;
   }
   for(let x=0;x<w;x++){if(t>.12&&t<.36&&Math.abs(x-w/2)>(b.bottom-b.top)*.18)continue;const i=y*w+x;union+=photo[i]||model[i]?1:0;diff+=photo[i]!==model[i]?1:0;}
  }
 }
 return union?diff/union:null;
}

// A profile camera can be framed around a different depth origin (e.g. a
// bounding box including hair or shoes). Estimate a common world-depth offset
// from the uncovered lower legs, never the hair or garment silhouette.
function profileSamples(v,w,h){
 const {photo,model}=v,a=photo&&maskBounds(photo,w,h),b=model&&maskBounds(model,w,h);
 if(!a||!b)return null;
 const height=b.bottom-b.top;
 if(height<h*.55||Math.abs(a.top-b.top)>height*.035||Math.abs(a.bottom-b.bottom)>height*.035)return null;
 const bands=[[.60,.70],[.77,.88]],all=[];
 for(const [lo,hi] of bands){
  const values=[];
  for(let y=Math.ceil(b.top+lo*height);y<=Math.floor(b.top+hi*height);y+=2){
   const p=boundsAt(photo,w,y),m=boundsAt(model,w,y);
   if(!p||!m||p.width<4||m.width<4||p.width>height*.23||m.width>height*.23||p.n/p.width<.80||m.n/m.width<.80)continue;
   const ratio=p.width/m.width;
   if(ratio<.55||ratio>1.8)continue;
   values.push((p.l+p.r-m.l-m.r)/2);
  }
  if(values.length<Math.max(4,height*.03))return null;
  all.push(values);
 }
 const shifts=all.map(median),values=all.flat(),shift=median(values);
 if(Math.abs(shifts[0]-shifts[1])>height*.035||median(values.map(x=>Math.abs(x-shift)))>height*.018)return null;
 return {height,shift,values};
}
export function sideRegistration(views,w,h){
 const profiles=views.filter(v=>v.key==='side'||v.key==='right');
 if(profiles.length&&profiles.every(v=>v.locked))return {offsets:{},reason:'Calibrated profile origins retained; contour displacement is geometry evidence, not a camera shift.'};
 const estimates=profiles.map(v=>{const evidence=profileSamples(v,w,h),sign=v.key==='side'?1:-1,dx=Number(v.dx)||0;return {...v,evidence,sign,dx,world:evidence?sign*(dx+evidence.shift):null};});
 const good=estimates.filter(v=>v.evidence);
 if(!good.length)return {offsets:{},reason:'No reliable uncovered leg contours for side registration.'};
 if(estimates.length>1&&good.length!==estimates.length)return {offsets:{},reason:'One profile lacks reliable leg alignment; paired registration unchanged.'};
 const target=median(good.map(v=>v.world)),height=median(good.map(v=>v.evidence.height));
 const disagreement=Math.max(...good.map(v=>v.world))-Math.min(...good.map(v=>v.world));
 // The two views should share a depth axis, but their image origins can
 // differ by a small amount. Averaging that residual leaves both overlays
 // visibly displaced. Retain the common estimate as a consistency check,
 // then solve each image's harmless translation independently.
 if(good.some(v=>Math.abs(v.world)>height*.15)||disagreement>height*.025)return {offsets:{},disagreement,reason:'Side views disagree on the depth origin; framing unchanged.'};
 if(good.some(v=>v.locked&&Math.abs(v.evidence.shift)>2))return {offsets:{},disagreement,reason:'Camera lock prevents consistent side registration.'};
 const offsets={};
 for(const v of good){
  if(v.locked)continue;
  const dx=Math.round((v.dx+v.evidence.shift)*10)/10,delta=dx-v.dx;
  const before=median(v.evidence.values.map(Math.abs)),after=median(v.evidence.values.map(x=>Math.abs(x-delta)));
  // Do not move a view if the independent shift makes its clean contour worse.
  if(after>before+.5)return {offsets:{},disagreement,reason:'Profile shift worsens a contour; framing unchanged.'};
  if(Math.abs(delta)>=.75&&before-after>=.5)offsets[v.key]=dx;
 }
 return {offsets,worldOffset:target,disagreement,reason:Object.keys(offsets).length?'Side cameras registered independently from upper and lower leg contours.':'Side cameras already aligned within tolerance.'};
}
