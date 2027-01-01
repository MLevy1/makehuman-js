// Orthographic and perspective camera calibration. Angles are degrees; 3D points are
// decimeters relative to the model center; image coordinates are pixels.
const D=Math.PI/180;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const baseYaw={front:0,side:90,back:180,right:-90,top:0,bottom:0};
export const defaultCamera=()=>({yaw:0,pitch:0,roll:0,dx:0,dy:0,zoom:1});
export const cameraLimits={yaw:[-180,180],pitch:[-85,85],roll:[-180,180],zoom:[.1,12],distance:[1.5,300],shiftX:[-30,30],shiftY:[-30,30]};
export function basis(which,{yaw=0,pitch=0,roll=0}={}){
 const t=((baseYaw[which]||0)+yaw)*D,p=((which==='top'?90:which==='bottom'?-90:0)+pitch)*D,r=roll*D;
 const st=Math.sin(t),ct=Math.cos(t),sp=Math.sin(p),cp=Math.cos(p),sr=Math.sin(r),cr=Math.cos(r);
 const right=[ct,0,-st],up=[-st*sp,cp,-ct*sp];
 return {direction:[st*cp,sp,ct*cp],right:right.map((x,i)=>x*cr+up[i]*sr),up:up.map((x,i)=>x*cr-right[i]*sr)};
}
export const perspectiveDistance=state=>clamp(Number(state.distance)||35,...cameraLimits.distance);
export function projectionScale(point,which,state,frame){
 const s=frame.ppm*state.zoom;if(state.projection!=='perspective')return s;
 const d=perspectiveDistance(state),depth=dot(point,basis(which,state).direction);
 return s*d/Math.max(.1,d-depth);
}
export function projectPoint(point,which,state,frame){
 const b=basis(which,state),s=projectionScale(point,which,state,frame);
 const physical=state.projection==='perspective'&&state.physical;
 return {x:frame.cx+state.dx+s*(dot(point,b.right)+(physical?state.shiftX||0:0)),y:frame.cy+state.dy-s*(dot(point,b.up)+(physical?state.shiftY||0:0))};
}
export function residuals(pairs,which,state,frame){
 return pairs.map(p=>{const q=projectPoint(p.point,which,state,frame);return {...p,projected:q,error:Math.hypot(q.x-p.photo.x,q.y-p.photo.y)};});
}
export function rmsError(pairs,which,state,frame){
 if(!pairs.length)return null;
 const r=residuals(pairs,which,state,frame);return Math.sqrt(r.reduce((s,p)=>s+p.error*p.error,0)/r.length);
}
// Solve lateral camera translation instead of shifting the image's optical center.
export function fitCameraOffset(pairs,which,state,frame){
 const physical=state.projection==='perspective'&&state.physical;
 const base=physical?{...state,shiftX:0,shiftY:0}:{...state,dx:0,dy:0};
 let xx=0,yy=0,den=0;
 for(const p of pairs){const q=projectPoint(p.point,which,base,frame),s=physical?projectionScale(p.point,which,base,frame):1,w=p.weight??1;xx+=w*s*(p.photo.x-q.x);yy+=w*s*(p.photo.y-q.y);den+=w*s*s;}
 if(!den)return state;
 return physical?{...state,shiftX:clamp(xx/den,...cameraLimits.shiftX),shiftY:clamp(-yy/den,...cameraLimits.shiftY)}:{...state,dx:xx/den,dy:yy/den};
}
function similarity(pairs,which,yaw,pitch,frame,initial,fitScale,distance=perspectiveDistance(initial)){
 const b=basis(which,{yaw,pitch,roll:0}),perspective=initial.projection==='perspective';
 if(perspective&&pairs.some(p=>distance-dot(p.point,b.direction)<=.1))return null;
 const xy=pairs.map(p=>{const f=perspective?distance/Math.max(.1,distance-dot(p.point,b.direction)):1;return [dot(p.point,b.right)*frame.ppm*f,-dot(p.point,b.up)*frame.ppm*f];});
 const physical=perspective&&initial.physical,units=pairs.map(p=>physical?distance/(distance-dot(p.point,b.direction)):1),cx=frame.cx+(physical?initial.dx:0),cy=frame.cy+(physical?initial.dy:0);
 let weights=pairs.map(p=>p.weight??1),result=null;
 // Iteratively reweight large residuals to reduce influence of a misplaced or
 // pose-dependent point; the reported RMS still includes every landmark.
 const robustRadius=Math.max(6,frame.ppm*.35);
 for(let iter=0;iter<4;iter++){
  let sw=0,ax=0,ay=0,bx=0,by=0;
  for(let i=0;i<pairs.length;i++){const w=weights[i],p=pairs[i].photo,u=units[i];sw+=w*u*u;ax+=w*u*xy[i][0];ay+=w*u*xy[i][1];bx+=w*u*(p.x-cx);by+=w*u*(p.y-cy);}
  if(sw<=0)return null;ax/=sw;ay/=sw;bx/=sw;by/=sw;
  let c=0,s=0,d=0;
  for(let i=0;i<pairs.length;i++){const w=weights[i],u=units[i],x=xy[i][0]-ax*u,y=xy[i][1]-ay*u,X=pairs[i].photo.x-cx-bx*u,Y=pairs[i].photo.y-cy-by*u;c+=w*(x*X+y*Y);s+=w*(x*Y-y*X);d+=w*(x*x+y*y);}
  if(d<1e-6)return null;
  const roll=clamp(Math.atan2(s,c)/D,...cameraLimits.roll),cr=Math.cos(roll*D),sr=Math.sin(roll*D);
  const zoom=fitScale?clamp((c*cr+s*sr)/d,...cameraLimits.zoom):initial.zoom;
  const dx=bx-zoom*(cr*ax-sr*ay),dy=by-zoom*(sr*ax+cr*ay);
  const state={yaw,pitch,roll,zoom,dx:physical?initial.dx:dx,dy:physical?initial.dy:dy,...(perspective?{projection:"perspective",distance}:initial.projection?{projection:initial.projection}:{}),...(physical?{physical:true,shiftX:clamp(dx/(frame.ppm*zoom),...cameraLimits.shiftX),shiftY:clamp(-dy/(frame.ppm*zoom),...cameraLimits.shiftY)}:{})};
  let cost=0,total=0,sq=0;
  for(let i=0;i<pairs.length;i++){const p=pairs[i].photo,q=projectPoint(pairs[i].point,which,state,frame),e=Math.hypot(q.x-p.x,q.y-p.y),w=pairs[i].weight??1;cost+=w*(e<=robustRadius?e*e:2*robustRadius*e-robustRadius*robustRadius);total+=w;sq+=e*e;weights[i]=w*Math.min(1,robustRadius/Math.max(e,1e-9));}
  // Small tie breaker toward the nominal view / initial orientation for
  // near-ambiguous fits (e.g. almost coplanar landmarks).
  result={state,cost:cost/total+0.00005*((yaw-initial.yaw)**2+(pitch-initial.pitch)**2),rms:Math.sqrt(sq/pairs.length)};
 }
 return result;
}
export function fitCamera(pairs,which,frame,initial=defaultCamera(),fitScale=false,options={}){
 if(pairs.length<4)throw Error('Mark at least four distinct landmarks.');
 const points=pairs.map(p=>p.photo),xs=points.map(p=>p.x),ys=points.map(p=>p.y);
 if(Math.max(...ys)-Math.min(...ys)<(fitScale?15:frame.ppm*2)||Math.max(...xs)-Math.min(...xs)<(fitScale?5:frame.ppm*.25))throw Error('Landmarks are too clustered. Choose points spread across the body, including depth cues.');
 let best=null,alternate=null;
 const scan=(yaw,pitch,distance)=>{
  yaw=clamp(yaw,...cameraLimits.yaw);pitch=clamp(pitch,...cameraLimits.pitch);
  const candidate=similarity(pairs,which,yaw,pitch,frame,initial,fitScale,distance);
  if(!candidate)return;
  if(options.sceneCost)candidate.cost+=options.sceneCost(candidate.state)*frame.ppm**2*3;
  if(!best||candidate.cost<best.cost)best=candidate;
 };
 const depths=initial.projection==='perspective'?[perspectiveDistance(initial),10,18,30,55,100,200]:[undefined];
 for(const d of depths)for(let y=-180;y<=180;y+=15)for(let p=-80;p<=80;p+=10)scan(y,p,d);
 scan(initial.yaw,initial.pitch,perspectiveDistance(initial));
 if(!best)throw Error('Could not solve camera orientation.');
 for(const step of [5,2,0.5,.1]){
  const center=best.state;
  for(let a=-3;a<=3;a++)for(let b=-3;b<=3;b++)scan(center.yaw+a*step,center.pitch+b*step,center.distance);
  if(initial.projection==='perspective')for(let j=-4;j<=4;j++)scan(best.state.yaw,best.state.pitch,clamp(center.distance*Math.exp(j*step/45),...cameraLimits.distance));
 }
 // Detect a separated solution with almost the same robust error.
 for(let y=-180;y<=180;y+=15)for(let p=-80;p<=80;p+=10){
  if(Math.abs(y-best.state.yaw)<35&&Math.abs(p-best.state.pitch)<25)continue;
  const c=similarity(pairs,which,y,p,frame,initial,fitScale,best.state.distance);
  if(c&&(!alternate||c.cost<alternate.cost))alternate=c;
 }
 const nearLimit=['pitch','roll'].some(k=>Math.abs(best.state[k])>cameraLimits[k][1]-1);
 const ambiguous=!!alternate&&alternate.cost-best.cost<Math.max(1,frame.ppm*frame.ppm*.005);
 const scaleAtLimit=fitScale&&(best.state.zoom<cameraLimits.zoom[0]+.005||best.state.zoom>cameraLimits.zoom[1]-.005);
 return {...best,ambiguous,nearLimit,scaleAtLimit,before:rmsError(pairs,which,initial,frame)};
}


// Two wrist observations provide a stable scale, roll and center for a true
// overhead T-pose without pretending crown-to-floor height is visible.
export function fitOverheadWrists(points,photo,frame,which='top'){
 if(!['top','bottom'].includes(which))throw Error('Choose a vertical reference view');
 const state={...defaultCamera(),projection:'orthographic'};
 const a=projectPoint(points[0],which,state,frame),b=projectPoint(points[1],which,state,frame);
 const dx=b.x-a.x,dy=b.y-a.y,px=photo[1].x-photo[0].x,py=photo[1].y-photo[0].y;
 const d=Math.hypot(dx,dy),q=Math.hypot(px,py);
 if(d<10||q<10)throw Error('Mark both wrists, well separated in the vertical reference image');
 state.roll=((Math.atan2(py,px)-Math.atan2(dy,dx))/D+540)%360-180;
 state.zoom=clamp(q/d,...cameraLimits.zoom);
 const x=projectPoint(points[0],which,state,frame),y=projectPoint(points[1],which,state,frame);
 state.dx=(photo[0].x+photo[1].x-x.x-y.x)/2;state.dy=(photo[0].y+photo[1].y-x.y-y.y)/2;
 return state;
}
