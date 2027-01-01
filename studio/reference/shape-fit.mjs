// Conservative silhouette evidence for aligned, plain-background references.
// Missing or ambiguous observations are rejected, never given a synthetic target.
export function foregroundMask(data,w,h){
 const n=w*h, border=[];for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(x===0||x===w-1||y===0||y===h-1){const i=(y*w+x)*4;if(data[i+3]>240)border.push([data[i],data[i+1],data[i+2]]);}
 // The source image can be letterboxed. Find its actual opaque perimeter as well.
 if(border.length<20){for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=(y*w+x)*4;if(data[i+3]>240&&[-4,4,-4*w,4*w].some(d=>data[i+d+3]<64))border.push([data[i],data[i+1],data[i+2]]);}}
 if(border.length<20)return null;
 const median=a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)],bg=[0,1,2].map(c=>median(border.map(p=>p[c]))),distance=(r,g,b)=>Math.hypot(r-bg[0],g-bg[1],b-bg[2]),spread=median(border.map(p=>distance(...p)));
 if(spread>21||border.filter(p=>distance(...p)<Math.max(24,spread*3)).length<border.length*.80)return null;
 const threshold=Math.min(55,Math.max(23,spread*3+10)),seen=new Uint8Array(n),queue=new Int32Array(n);let start=0,end=0;
 const add=i=>{if(seen[i])return;const p=i*4;if(data[p+3]<100||distance(data[p],data[p+1],data[p+2])<=threshold){seen[i]=1;queue[end++]=i;}};
 for(let x=0;x<w;x++){add(x);add((h-1)*w+x);}for(let y=0;y<h;y++){add(y*w);add(y*w+w-1);}
 while(start<end){const i=queue[start++],x=i%w;if(x)add(i-1);if(x<w-1)add(i+1);if(i>=w)add(i-w);if(i<n-w)add(i+w);}
 // Keep only largest connected component (the character). Reject clipping.
 const mask=new Uint8Array(n);let best=[];for(let i=0;i<n;i++){if(seen[i])continue;let group=[];seen[i]=1;queue[0]=i;start=0;end=1;while(start<end){const j=queue[start++];group.push(j);const x=j%w;for(const k of [x?j-1:-1,x<w-1?j+1:-1,j-w,j+w])if(k>=0&&k<n&&!seen[k]){seen[k]=1;queue[end++]=k;}}if(group.length>best.length)best=group;}
 if(best.length<n*.035||best.length>n*.68)return null;for(const i of best)mask[i]=1;
 const b=maskBounds(mask,w,h);if(!b||b.top<1||b.bottom>=h-2||b.left<1||b.right>=w-2)return null;return mask;
}
export function alphaMask(data,w,h){return Uint8Array.from({length:w*h},(_,i)=>data[i*4+3]>128?1:0);}
export function maskBounds(mask,w,h){let top=h,bottom=-1,left=w,right=-1;for(let i=0;i<mask.length;i++)if(mask[i]){const y=Math.floor(i/w),x=i%w;top=Math.min(top,y);bottom=Math.max(bottom,y);left=Math.min(left,x);right=Math.max(right,x);}return bottom>=top?{top,bottom,left,right}:null;}
function runs(mask,w,y){const out=[];let x=0;while(x<w){if(!mask[y*w+x]){x++;continue;}const a=x;while(x<w&&mask[y*w+x])x++;if(x-a>=3)out.push([a,x-1]);}return out;}
function nearest(r,center){return r.reduce((best,p)=>!best||Math.abs((p[0]+p[1])/2-center)<Math.abs((best[0]+best[1])/2-center)?p:best,null);}
const width=p=>p[1]-p[0]+1;
const bands=[['face',.086,.116],['chest',.255,.295],['waist',.34,.395],['hips',.435,.485],['thigh',.56,.64],['calf',.77,.86]];
// Front/back use widths; side uses the anterior edge only for torso/face
// (hair and relaxed arms can hide the posterior contour). No hands, feet,
// scalp, crotch, shoulder joints or clothing-covered fine anatomy are fitted.
export function silhouetteEvidence(photo,model,w,h,view){
 const b=maskBounds(model,w,h),p=maskBounds(photo,w,h);if(!b||!p)return [];
 const height=b.bottom-b.top;if(height<h*.47||Math.abs(p.top-b.top)>height*.07||Math.abs(p.bottom-b.bottom)>height*.055)return [];
 const profile=view==='side'||view==='right',center=(b.left+b.right)/2,rows=[];
 for(const [region,lo,hi] of bands){
  if(region==='face'&&view==='back'||profile&&['thigh','calf'].includes(region))continue;
  const band=[];
  for(let y=Math.round(b.top+height*lo);y<=Math.round(b.top+height*hi);y+=2){
   const mr=runs(model,w,y),pr=runs(photo,w,y),legs=['thigh','calf'].includes(region);
   if(legs&&(mr.length!==2||pr.length!==2))continue;
   const selected=legs?mr:[nearest(mr,center)].filter(Boolean);
   for(const m of selected){const c=(m[0]+m[1])/2,q=nearest(pr,c);if(!q)continue;
    const mw=width(m),pw=width(q),maxShift=Math.max(3,height*.035);
    if(mw<4||pw/mw<.68||pw/mw>1.36||Math.abs((q[0]+q[1])/2-c)>maxShift||(!legs&&mw>height*.36))continue;
    // Front/back sizes use centered width rather than translating the body.
    const mode=profile?(view==='side'?'left':'right'):'width',value=mode==='width'?pw:q[mode==='left'?0:1],base=mode==='width'?mw:m[mode==='left'?0:1];
    if(Math.abs(value-base)>height*.045)continue;
    band.push({region,y,center:c,mode,value,base});
   }
  }
  if(band.length>=3)rows.push(...band);
 }
 return rows;
}
export function silhouetteLoss(mask,w,evidence,region=null){
 const rows=evidence.filter(e=>!region||region===e.region);if(!rows.length)return null;
 let sum=0;for(const e of rows){const p=nearest(runs(mask,w,e.y),e.center);const v=p?(e.mode==='width'?width(p):p[e.mode==='left'?0:1]):e.base+20;const d=Math.abs(v-e.value);sum+=d<=3?d*d:6*d-9;}
 return sum/rows.length;
}
export function conservativeStep(score,best,delta,range){return score+0.35*(delta/range)**2<best-0.04;}

// Fine-scale evidence is sampled at native preview resolution, anchored to
// the projected posed anatomy instead of fixed fractions of whole-body height.
const length=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
const finitePoint=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y);
function rayWidth(mask,w,h,p,n,limit){
 const inside=t=>{const x=Math.round(p.x+n.x*t),y=Math.round(p.y+n.y*t);return x>=0&&x<w&&y>=0&&y<h&&!!mask[y*w+x];};
 if(!inside(0))return null;
 let lo=0,hi=0;while(lo>-limit&&inside(lo-1))lo--;while(hi<limit&&inside(hi+1))hi++;
 // A ray without two distinct edges may have merged with the torso or background.
 return lo<=-limit||hi>=limit?null:hi-lo+1;
}
function span(mask,w,h,p,n,limit){
 const across={x:-n.y,y:n.x},ends=[];
 for(const off of [-2,0,2]){
  const inside=t=>{const x=Math.round(p.x+n.x*t+across.x*off),y=Math.round(p.y+n.y*t+across.y*off);return x>=0&&x<w&&y>=0&&y<h&&!!mask[y*w+x];};
  if(!inside(0))continue;let t=0;while(t<limit&&inside(t+1))t++;if(t<limit)ends.push(t);
 }
 if(ends.length<2)return null;ends.sort((a,b)=>a-b);return ends[Math.floor(ends.length/2)];
}
function localRun(mask,w,y,c){return nearest(runs(mask,w,y),c);}
export function detailEvidence(photo,model,w,h,view,points,mode='detail'){
 const bounds=maskBounds(model,w,h),pb=maskBounds(photo,w,h);if(!bounds||!pb)return [];
 const height=bounds.bottom-bounds.top;if(height<h*.45||Math.abs(pb.top-bounds.top)>height*.065||Math.abs(pb.bottom-bounds.bottom)>height*.06)return [];
 const rows=[],profile=view==='side'||view==='right';
 if(mode!=='face'&&!profile){
  // Straight, nearly horizontal arms give a usable visible distal extent.
  // Do not infer how the upper/lower length is distributed from a bent arm.
  for(const side of ['l','r']){
   const a=points[side+'-shoulder'],b=points[side+'-elbow'],c=points[side+'-wrist'];
   if(![a,b,c].every(finitePoint))continue;const len=length(a,c),u=length(a,b),v=length(b,c);
   if(len<height*.19||len/(u+v)<.985||Math.abs(c.y-a.y)>len*.24)continue;
   const p=mix(a,b,.38),n={x:(c.x-a.x)/len,y:(c.y-a.y)/len},limit=Math.round(len*1.45);
   const mw=span(model,w,h,p,n,limit),pw=span(photo,w,h,p,n,limit);
   if(mw!==null&&pw!==null&&mw>len*.70&&pw>len*.70&&pw/mw>.83&&pw/mw<1.17)rows.push({region:'arm-span',kind:'span',a:side+'-shoulder',b:side+'-elbow',c:side+'-wrist',limit,base:mw,value:pw});
  }
  for(const side of ['l','r'])for(const [part,a,b] of [['upperarm','shoulder','elbow'],['forearm','elbow','wrist']]){
   const p=points[side+'-'+a],q=points[side+'-'+b];if(!finitePoint(p)||!finitePoint(q))continue;
   const len=length(p,q);if(len<height*.075)continue;
   const n={x:-(q.y-p.y)/len,y:(q.x-p.x)/len},limit=Math.floor(Math.min(len*.58,height*.07)),group=[];
   for(const t of [.36,.48,.60,.72,.82]){
    const center=mix(p,q,t),mw=rayWidth(model,w,h,center,n,limit),pw=rayWidth(photo,w,h,center,n,limit);
    if(mw===null||pw===null||mw<4||pw/mw<.55||pw/mw>1.65||Math.max(mw,pw)>len*.58)continue;
    group.push({region:part,kind:'ray',a:side+'-'+a,b:side+'-'+b,t,center,n,limit,base:mw,value:pw});
   }
   if(group.length>=3)rows.push(...group);
  }
 }
 if(mode!=='arms'&&view!=='back'){
  const nose=points.nose,chin=points.chin,eyes=[points['l-eye'],points['r-eye']].filter(finitePoint);
  if(finitePoint(nose)&&finitePoint(chin)&&eyes.length){
   const eye=eyes.reduce((a,p)=>({x:a.x+p.x/eyes.length,y:a.y+p.y/eyes.length}),{x:0,y:0}),lower=chin.y-nose.y,head=chin.y-eye.y;
   if(lower>height*.022&&head>height*.035&&head<height*.135){
    const center=profile?(eye.x+nose.x)/2:eye.x;
    const ranges=profile?[['nose',nose.y-head*.15,nose.y+head*.12],['mouth',nose.y+lower*.33,nose.y+lower*.60],['chin',nose.y+lower*.68,nose.y+lower*.88]]:[['cheek',nose.y+lower*.10,nose.y+lower*.42],['jaw',nose.y+lower*.48,nose.y+lower*.79]];
    for(const [region,lo,hi] of ranges){const group=[];
     for(let y=Math.round(lo);y<=Math.round(hi);y+=Math.max(1,Math.round(height/440))){
      if(y<0||y>=h)continue;const m=localRun(model,w,y,center),p=localRun(photo,w,y,center);if(!m||!p)continue;
      const mw=width(m),pw=width(p),c=(m[0]+m[1])/2;
      if(mw<5||pw/mw<.60||pw/mw>1.65||Math.abs(c-(p[0]+p[1])/2)>head*.65)continue;
      const edge=profile?(view==='side'?'left':'right'):'width',value=edge==='width'?pw:p[edge==='left'?0:1],base=edge==='width'?mw:m[edge==='left'?0:1];
      if(Math.abs(value-base)>head*.58)continue;
      group.push({region,kind:'face',y,center:c,mode:edge,value,base});
     }
     if(group.length>=2)rows.push(...group);
    }
   }
  }
 }
 return rows;
}
// Manual image landmarks supply length/spacing evidence only when both endpoints
// are visible and their direction agrees with the current posed overlay.
export function detailLandmarks(points,observed,view,mode='detail'){
 const rows=[],profile=view==='side'||view==='right';
 const add=(region,a,b)=>{const p=points[a],q=points[b],u=observed[a],v=observed[b];if(![p,q,u,v].every(finitePoint))return;const base=length(p,q),value=length(u,v);if(base<5||value/base<.65||value/base>1.45)return;const cosine=((q.x-p.x)*(v.x-u.x)+(q.y-p.y)*(v.y-u.y))/(base*value);if(cosine<.94)return;rows.push({kind:'landmark',region,a,b,base,value});};
 if(mode!=='face'&&!profile){for(const side of ['l','r']){add('upperarm-length',side+'-shoulder',side+'-elbow');add('forearm-length',side+'-elbow',side+'-wrist');}add('shoulder-width','l-shoulder','r-shoulder');}
 if(mode!=='arms'&&view==='front'){add('eye-spacing','l-eye','r-eye');add('lower-face','nose','chin');}
 return rows;
}
export function detailLoss(mask,w,h,rows,points,region){
 const samples=rows.filter(e=>e.region===region);if(!samples.length)return null;
 let sum=0;
 for(const e of samples){let v=null;
  if(e.kind==='ray'){const a=points[e.a],b=points[e.b];if(finitePoint(a)&&finitePoint(b)){const len=length(a,b);if(len>1){const n={x:-(b.y-a.y)/len,y:(b.x-a.x)/len};v=rayWidth(mask,w,h,mix(a,b,e.t),n,e.limit);}}}
  else if(e.kind==='span'){const a=points[e.a],b=points[e.b],c=points[e.c];if([a,b,c].every(finitePoint)){const len=length(a,c);if(len>1)v=span(mask,w,h,mix(a,b,.38),{x:(c.x-a.x)/len,y:(c.y-a.y)/len},e.limit);}}
  else if(e.kind==='landmark'){if(finitePoint(points[e.a])&&finitePoint(points[e.b]))v=length(points[e.a],points[e.b]);}
  else {const p=localRun(mask,w,e.y,e.center);if(p)v=e.mode==='width'?width(p):p[e.mode==='left'?0:1];}
  // Normalize by observed feature size; missing model evidence cannot improve loss.
  const unit=e.kind==='face'&&e.mode!=='width'?Math.max(6,h*.025):Math.max(6,e.base);
  const d=v===null?1:Math.abs(v-e.value)/unit;sum+=d<=.20?d*d:.4*d-.04;
 }
 return sum/samples.length;
}
// Resolve actual engine keys, never rely on a guessed slider existing.
export function detailCandidates(keys,available,linked){
 const rules=[
 ['upperarm',/^armslegs\/(?:r-)?upperarm-(?:skinny|scale-(?:horiz|depth)|circum)/,3],
 ['forearm',/^armslegs\/(?:r-)?lowerarm-(?:skinny|scale-(?:horiz|depth)|circum)/,3],
 ['upperarm',/^measure\/measure-upperarm-(?:circ|circumference)/,1],
 ['forearm',/^measure\/measure-(?:lowerarm|forearm)-(?:circ|circumference)/,1],
 ['upperarm-length',/^armslegs\/(?:r-)?upperarm-scale-vert/,1],
 ['forearm-length',/^armslegs\/(?:r-)?lowerarm-scale-vert/,1],
 ['arm-span',/^armslegs\/(?:r-)?(?:upperarm|lowerarm)-scale-vert/,2],
 ['shoulder-width',/^measure\/measure-shoulder-/,1],
 ['nose',/^nose\/nose-(?:scale-depth|trans-(?:backward|forward)|prominent|projection|tip-(?:depth|trans))/,3],
 ['mouth',/^mouth\/mouth-(?:scale-depth|trans-(?:backward|forward)|prominent)/,2],
 ['chin',/^chin\/chin-(?:prominent|scale-depth|trans-(?:backward|forward))/,3],
 ['cheek',/^(?:cheek|head)\/(?:r-)?(?:cheek|head)-(?:scale-horiz|width|volume)/,2],
 ['jaw',/^(?:chin|head|jaw)\/(?:chin|head|jaw)-(?:scale-horiz|width|jaw-width|jaw-scale-horiz|trans-in)/,3],
 ['eye-spacing',/^eyes\/(?:r-)?eye-(?:trans-in|trans-out|distance)/,1],
 ['lower-face',/^(?:chin|head)\/(?:chin|head)-(?:scale-vert|trans-up|trans-down|chin-height)/,2]
 ];
 const out=[],used=new Set();for(const [region,re,cap] of rules){if(!available.has(region))continue;
  const matches=keys.filter(k=>re.test(k)&&!used.has(k)&&(!/\/r-/.test(k)||linked)).slice(0,cap);
  for(const k of matches){out.push([k,region]);used.add(k);}
 }return out;
}
