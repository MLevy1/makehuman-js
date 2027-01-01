// Evidence for a shared multi-view pose. All coordinates are fixed canvas pixels.
export const limbKey=k=>/^[lr]-(shoulder|elbow|wrist|palm|tip|hip|knee|ankle|heel|toe)$/.test(k);
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const median=a=>[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)];
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function col(mask,w,h,x){
 x=Math.round(x);if(x<0||x>=w)return null;let lo=h,hi=-1,n=0;
 for(let y=0;y<h;y++)if(mask[y*w+x]){lo=Math.min(lo,y);hi=y;n++;}
 return hi>=lo&&n/(hi-lo+1)>.85?{y:(lo+hi)/2,width:hi-lo+1}:null;
}
// Only near-horizontal, isolated arms. The wrist/elbow's along-arm position
// is an estimate from relative reach, NOT an independently detected joint.
export function armEvidence(photo,model,w,h,points){
 if(!photo||!model)return [];
 const extent=(mask,sign,from)=>{for(let x=sign>0?w-1:0;sign*(x-from)>0;x-=sign){const c=col(mask,w,h,x);if(c&&c.width>=3)return x;}return null;};
 const out=[];
 for(const side of ['l','r']){
  const shoulder=points[side+'-shoulder'],elbow=points[side+'-elbow'],wrist=points[side+'-wrist'];
  if(!shoulder||!elbow||!wrist)continue;
  const dx=wrist.x-shoulder.x,span=Math.abs(dx),sign=Math.sign(dx);
  if(span<w*.14||Math.abs(wrist.y-shoulder.y)>span*.28||distance(shoulder,wrist)/(distance(shoulder,elbow)+distance(elbow,wrist))<.96)continue;
  const me=extent(model,sign,wrist.x),pe=extent(photo,sign,shoulder.x+dx*.65);
  const clipped=me===null||pe===null||Math.min(me,pe)<3||Math.max(me,pe)>w-4;
  const ratio=clipped?1:(pe-shoulder.x)/(me-shoulder.x);
  if(ratio<.75||ratio>1.25)continue;
  for(const [name,p] of [['elbow',elbow],['wrist',wrist]]){
   const x=shoulder.x+(p.x-shoulder.x)*ratio,shifts=[];
   for(const offset of [-3,0,3]){
    const a=col(model,w,h,p.x+offset),b=col(photo,w,h,x+offset);
    if(!a||!b||a.width<3||b.width/a.width<.4||b.width/a.width>2.3||Math.abs(a.y-b.y)>span*.4)continue;
    shifts.push(b.y-a.y);
   }
   if(shifts.length>=2&&Math.max(...shifts)-Math.min(...shifts)<7)out.push({key:side+'-'+name,photo:{x,y:p.y+median(shifts)},weight:.35,estimated:true,yOnly:clipped});
  }
  const tip=points[side+'-tip'];
  if(!clipped&&tip&&Math.abs(tip.x-me)<span*.15){
   const a=col(model,w,h,me-sign*4),b=col(photo,w,h,pe-sign*4);
   if(a&&b&&Math.abs(a.y-b.y)<span*.4)out.push({key:side+'-tip',photo:{x:tip.x+pe-me,y:tip.y+b.y-a.y},weight:.18,estimated:true});
  }
 }
 return out;
}
// Fit a single shared pose, never a different skeleton for each camera.
// Coordinate descent is intentionally limited to limb rotations.
export function fitSharedPose(initial,params,views,project,{steps=[12,5,2,.7],sweeps=3}={}){
 const pose=initial.slice(),keys=views.flatMap(v=>v.observations.map(o=>o.key)),indices=params.map((p,i)=>{const side=p.joint.endsWith('.L')?'l':p.joint.endsWith('.R')?'r':'',arm=/^(clavicle|upperarm01|lowerarm01|wrist)\./.test(p.joint);return keys.some(k=>k.startsWith(side+'-')&&(arm?/shoulder|elbow|wrist|palm|tip/.test(k):/hip|knee|ankle|heel|toe/.test(k)))&&p.kind!=='translation'&&/^(clavicle|upperarm01|lowerarm01|wrist|upperleg01|lowerleg01|foot)\./.test(p.joint)?i:-1;}).filter(i=>i>=0);
 const errors=state=>views.map(v=>{
  const pts=project(v,state);let sum=0,weight=0;
  for(const o of v.observations){const p=pts[o.key];if(!p)continue;sum+=(o.weight||1)*Math.hypot(o.yOnly?0:p.x-o.photo.x,o.xOnly?0:p.y-o.photo.y)**2;weight+=o.weight||1;}
  return {key:v.key,sum,weight,rms:weight?Math.sqrt(sum/weight):0};
 });
 const score=e=>e.reduce((s,v)=>s+v.sum,0)/Math.max(1,e.reduce((s,v)=>s+v.weight,0));
 const before=errors(pose);let best=score(before);
 for(const step of steps)for(let sweep=0;sweep<sweeps;sweep++){
  let changed=false;
  for(const i of indices){
   const p=params[i],start=pose[i]||0;let chosen=start;
   for(const sign of [-1,1]){
    pose[i]=clamp(start+sign*step,p.min,p.max);
    const trial=score(errors(pose));
    if(trial<best-.005){best=trial;chosen=pose[i];changed=true;}
   }
   pose[i]=chosen;
  }
  if(!changed)break;
 }
 const after=errors(pose),accepted=best<score(before)*.95&&after.every((v,i)=>v.rms<=before[i].rms+1.5);
 return {pose:accepted?pose:initial.slice(),accepted,before,after:accepted?after:before};
}
// Fixed orthographic camera registration using multiple spread points.
// Two wrists alone cannot verify depth consistency: use a third off-axis
// point (e.g. nose, heel or forefoot) to test the result.
export function registrationQuality(pairs){
 if(pairs.length<3)return false;
 let best=0;for(let i=0;i<pairs.length;i++)for(let j=i+1;j<pairs.length;j++)for(let k=j+1;k<pairs.length;k++){
  const a=pairs[i].photo,b=pairs[j].photo,c=pairs[k].photo,d=distance(a,b);
  if(d>20)best=Math.max(best,Math.abs((b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x))/d);
 }
 return best>=8;
}
// Solve only mutually supported world axes. A single view must not stretch
// a part; contradictory opposing observations are explicitly withheld.
export function sharedAxisDelta(observations,tolerance=.20){
 const delta=[0,0,0],supported=[];
 for(let axis=0;axis<3;axis++){
  const rows=observations.filter(o=>o.axis===axis),values=rows.map(o=>o.delta);
  if(!values.length||Math.max(...values)-Math.min(...values)>tolerance)continue;
  delta[axis]=mean(values);supported.push(axis);
 }
 return {delta,supported};
}
export function planarRegistration(pairs,frame,state,project){
 if(!registrationQuality(pairs))return null;
 const base={...state,yaw:0,pitch:0,roll:0,zoom:1,dx:0,dy:0};
 const a=pairs.map(p=>project(p.point,base)),b=pairs.map(p=>p.photo);
 const ax=mean(a.map(p=>p.x)),ay=mean(a.map(p=>p.y)),bx=mean(b.map(p=>p.x)),by=mean(b.map(p=>p.y));
 let dot=0,cross=0,den=0;
 for(let i=0;i<a.length;i++){const x=a[i].x-ax,y=a[i].y-ay,u=b[i].x-bx,v=b[i].y-by;dot+=x*u+y*v;cross+=x*v-y*u;den+=x*x+y*y;}
 if(den<1)return null;
 // Camera roll rotates the screen counterclockwise with the existing basis.
 const angle=Math.atan2(cross,dot),zoom=Math.hypot(dot,cross)/den,roll=angle*180/Math.PI;
 if(zoom<.1||zoom>12||Math.abs(roll)>10)return null;
 const next={...base,zoom,roll};
 const predicted=pairs.map(p=>project(p.point,next));
 next.dx=bx-mean(predicted.map(p=>p.x));next.dy=by-mean(predicted.map(p=>p.y));
 const errors=pairs.map(p=>distance(project(p.point,next),p.photo));
 const rms=Math.sqrt(mean(errors.map(x=>x*x)));
 return rms<=Math.max(4,frame.ppm*zoom*.22)?{camera:next,rms}:null;
}
// A rough vertical registration when no landmarks exist. Full arm spans in
// the already height-calibrated front/back image establish scale, rather
// than the current mesh's arm length. Depth origin is only provisional.
export function armFrame(mask,w,h){
 if(!mask)return null;
 let l=w,r=-1;for(let x=0;x<w;x++){const c=col(mask,w,h,x);if(c&&c.width>=3){l=Math.min(l,x);r=Math.max(r,x);}}
 const span=r-l;
 if(l<3||r>w-4||span<w*.40)return null;
 const sample=sign=>[.12,.15,.18].map(t=>col(mask,w,h,sign<0?l+span*t:r-span*t)).filter(c=>c&&c.width<span*.12);
 const a=sample(-1),b=sample(1);
 if(a.length<2||b.length<2)return null;
 const ly=median(a.map(c=>c.y)),ry=median(b.map(c=>c.y));
 if(Math.abs(ly-ry)>span*.13)return null;
 return {span,x:(l+r)/2,y:(ly+ry)/2,ly,ry};
}
// Knee and ankle lateral/depth offsets from uncovered leg cross-sections.
// Sample above the ankle rather than treating a shoe toe/sole as bare skin.
// These are horizontal contour observations, never inferred knee height.
export function legEvidence(photo,model,w,h,points,which){
 if(!photo||!model)return [];
 const profile=which==='side'||which==='right',sides=profile?[which==='side'?'l':'r']:['l','r'],out=[];
 const runs=(mask,y)=>{const a=[];y=Math.round(y);if(y<0||y>=h)return a;for(let x=0;x<w;){if(!mask[y*w+x]){x++;continue;}const l=x;while(x<w&&mask[y*w+x])x++;if(x-l>=3)a.push({x:(l+x-1)/2,width:x-l});}return a;};
 for(const side of sides){
  const knee=points[side+'-knee'],ankle=points[side+'-ankle'];if(!knee||!ankle||ankle.y-knee.y<h*.12)continue;
  for(const [name,p,offset] of [['knee',knee,0],['ankle',ankle,(ankle.y-knee.y)*.20]]){
   const shifts=[];
   for(const dy of [-4,0,4]){
    const y=p.y-offset+dy,a=runs(model,y),b=runs(photo,y);
    if(a.length!==(profile?1:2)||b.length!==a.length)continue;
    const nearest=arr=>arr.reduce((best,x)=>!best||Math.abs(x.x-p.x)<Math.abs(best.x-p.x)?x:best,null);
    const m=nearest(a),q=nearest(b);if(q.width/m.width<.55||q.width/m.width>1.65||Math.abs(q.x-m.x)>h*.055)continue;
    shifts.push(q.x-m.x);
   }
   if(shifts.length>=2&&Math.max(...shifts)-Math.min(...shifts)<5)out.push({key:side+'-'+name,photo:{x:p.x+median(shifts),y:p.y},weight:.35,estimated:true,xOnly:true});
  }
 }
 return out;
}
