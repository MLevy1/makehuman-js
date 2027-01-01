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
