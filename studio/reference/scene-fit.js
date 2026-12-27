// Photo line constraints in homogeneous image coordinates. Ground lines are
// parallel in the real world; they need not align with the character axes.
import {basis,perspectiveDistance,cameraLimits} from './camera-fit.js';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export const sceneKeys=['ground-a1','ground-a2','ground-b1','ground-b2','vertical-a1','vertical-a2','vertical-b1','vertical-b2'];
export const defaultGround=()=>({left:false,right:false,auto:true,offset:0,show:true});
export function normalizeGround(g){return {left:g?.left===true,right:g?.right===true,auto:g?.auto!==false,offset:clamp(Number.isFinite(g?.offset)?g.offset:0,-60,100),show:g?.show!==false};}
const line=(p,q)=>{if(!p||!q||Math.hypot(p.x-q.x,p.y-q.y)<5)return null;return [p.y-q.y,q.x-p.x,p.x*q.y-q.x*p.y];};
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export function sceneEvidence(points={}){
 const a=line(points['ground-a1'],points['ground-a2']),b=line(points['ground-b1'],points['ground-b2']);
 const ground=a&&b?cross(a,b):null,vertical=[line(points['vertical-a1'],points['vertical-a2']),line(points['vertical-b1'],points['vertical-b2'])].filter(Boolean);
 return {ground:ground&&Math.hypot(...ground)>1e-6?ground:null,vertical};
}
export function sceneResiduals(evidence,which,state,frame){
 if(!evidence||state.projection!=='perspective')return [];
 const {right,up,direction}=basis(which,state),f=frame.ppm*state.zoom*perspectiveDistance(state),cx=frame.cx+state.dx,cy=frame.cy+state.dy;
 const res=[];
 if(evidence.ground){const [x,y,w]=evidence.ground;const rx=(x-cx*w)/f,ry=-(y-cy*w)/f,n=Math.hypot(rx,ry,w);if(n>1e-10)res.push((right[1]*rx+up[1]*ry-direction[1]*w)/n);}
 // A world vertical line projects through the vertical vanishing point.
 for(const l of evidence.vertical){const v=[right[1]*f-cx*direction[1],-up[1]*f-cy*direction[1],-direction[1]];const a=l[0]*f,b=-l[1]*f,c=l[0]*cx+l[1]*cy+l[2],n=Math.hypot(a,b,c);if(n>1e-10)res.push((l[0]*v[0]+l[1]*v[1]+l[2]*v[2])/n);}
 return res;
}
export function sceneCost(evidence,which,state,frame){return sceneResiduals(evidence,which,state,frame).reduce((s,v)=>s+v*v,0);}
export function fitSceneCamera(evidence,which,initial,frame){
 if(!evidence?.ground&&!evidence?.vertical?.length)throw Error('Mark two parallel floor lines or a vertical line first.');
 const state={...initial,projection:'perspective',distance:perspectiveDistance(initial)};
 // Scene lines cannot uniquely determine focal distance and roll/pitch.
 // Hold focal distance and principal point fixed; prefer nearby orientation.
 const cost=s=>sceneCost(evidence,which,s,frame)+.0000005*((s.pitch-initial.pitch)**2+(s.roll-initial.roll)**2);
 let best=cost(state);
 for(const step of [15,7,3,1,.25])for(let sweep=0;sweep<8;sweep++){
  let changed=false;for(const k of ['pitch','roll']){let old=state[k],chosen=old;for(const sign of [-1,1]){state[k]=clamp(old+sign*step,...cameraLimits[k]);const c=cost(state);if(c<best){best=c;chosen=state[k];changed=true;}}state[k]=chosen;}if(!changed)break;
 }
 return state;
}
export function contactKeys(ground){return ['left','right'].flatMap((s,i)=>ground?.[s]?[ (i?'r':'l')+'-heel',(i?'r':'l')+'-toe']:[]);}
export function contactState(points,ground,neutralFloor){
 const keys=contactKeys(ground).filter(k=>points[k]);const y=ground?.auto!==false&&keys.length?keys.reduce((s,k)=>s+points[k][1],0)/keys.length:neutralFloor+(ground?.offset||0)/10;
 return {keys,y,errors:keys.map(k=>points[k][1]-y),max:keys.length?Math.max(...keys.map(k=>Math.abs(points[k][1]-y))):0};
}
