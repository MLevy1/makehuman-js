import {basis,projectPoint,cameraLimits,perspectiveDistance} from './camera-fit.js';
import {posedPoints,anatomyCost,constrainPoseChange} from './pose-fit.js';
import {setPoseParameter,symmetricIndices} from './pose-anatomy.mjs';
import {contactState,sceneCost} from './scene-fit.js';
export const regions=Object.fromEntries([['head','Head & neck'],['chest','Upper torso'],['waist','Waist / lower torso'],['pelvis','Pelvis / hips'],...['l','r'].flatMap(s=>[['shoulder','Shoulder'],['arm','Upper arm'],['forearm','Forearm'],['hand','Hand'],['thigh','Thigh'],['knee','Knee'],['calf','Lower leg'],['foot','Foot']].map(([k,l])=>[s+'-'+k,(s==='l'?'Left ':'Right ')+l]))]);
export const edges={left:'Left edge',right:'Right edge',top:'Top edge',bottom:'Bottom edge'};
export const confidence={clear:['Clear body outline',1],clothing:['Fitted clothing',.35],uncertain:['Loose clothing / hair',.1],hidden:['Occluded / ignore',0]};
export function parseContourStage(stage){const [prefix,region,edge,quality]=String(stage||'').split(':');return prefix==='contour'&&Object.hasOwn(regions,region)&&Object.hasOwn(edges,edge)&&Object.hasOwn(confidence,quality)?{region,edge,quality}:null;}
export function normalizeContours(items,point){return (Array.isArray(items)?items:[]).slice(0,48).flatMap(c=>{const p=point(c?.point);return p&&parseContourStage('contour:'+c.region+':'+c.edge+':'+c.quality)?[{region:c.region,edge:c.edge,quality:c.quality,point:p}]:[];});}
function classify(name,v,mid,landmarks){
 const y=v.y;
 const s=/\.([LR])(?:____|$)/.exec(name)?.[1]?.toLowerCase();
 if(/upperleg|lowerleg/.test(name)&&s){const knee=landmarks[s+'-knee']?.point;if(knee&&Math.abs(y-mid-(knee.y??knee[1]))<.65)return s+'-knee';return s+(/upperleg/.test(name)?'-thigh':'-calf');}
 if(s){if(/clavicle|shoulder/.test(name))return s+'-shoulder';if(/upperarm/.test(name)){const p=landmarks[s+'-shoulder']?.point;if(p&&Math.hypot(v.x-p.x,v.y-mid-p.y,v.z-p.z)<.9)return s+'-shoulder';return s+'-arm';}if(/lowerarm/.test(name))return s+'-forearm';if(/wrist|finger|thumb|metacarp|index|middle|ring|pinky/.test(name))return s+'-hand';if(/foot|toe/.test(name))return s+'-foot';}
 if(/root|pelvis|spine05/.test(name))return 'pelvis';
 if(/spine0[34]/.test(name))return 'waist';
 if(/spine0[12]|breast/.test(name))return 'chest';
 if(/head|neck|jaw|eye|face/.test(name))return 'head';
 return null;
}
export function regionVertices(mesh,body,mid,landmarks){
 const g=mesh.geometry,groups=Object.fromEntries(Object.keys(regions).map(k=>[k,[]]));
 for(const id of body){const idx=g.skinIndices[id],w=g.skinWeights[id],v=g.vertices[id];if(!idx||!w||!v)continue;const axis=['x','y','z','w'].sort((a,b)=>w[b]-w[a])[0];let b=mesh.skeleton.bones[idx[axis]],r=null;while(b&&!r){r=classify(b.name,v,mid,landmarks);b=b.parent;}if(r)groups[r].push(id);}
 // Farthest-point sampling covers the actual surface, including extremes.
 for(const [k,ids] of Object.entries(groups)){if(ids.length<=96)continue;const selected=[ids[0]],dist=new Float64Array(ids.length).fill(Infinity);for(let j=1;j<96;j++){const p=g.vertices[selected[j-1]];let best=-1,bi=0;for(let i=0;i<ids.length;i++){dist[i]=Math.min(dist[i],p.distanceToSquared(g.vertices[ids[i]]));if(dist[i]>best){best=dist[i];bi=i;}}if(best<=0)break;selected.push(ids[bi]);}groups[k]=selected;}
 return groups;
}
const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
export function hull(points){const pts=points.filter(p=>Number.isFinite(p.x+p.y)).sort((a,b)=>a.x-b.x||a.y-b.y);if(pts.length<3)return pts;const half=arr=>{const h=[];for(const p of arr){while(h.length>=2&&cross(h[h.length-2],h[h.length-1],p)<=0)h.pop();h.push(p);}return h.slice(0,-1);};return [...half(pts),...half(pts.slice().reverse())];}
export function matchEdge(poly,p,edge){if(poly.length<3)return null;const dir=({left:[-1,0],right:[1,0],top:[0,-1],bottom:[0,1]})[edge];let best=null;for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],dx=b.x-a.x,dy=b.y-a.y,l=Math.hypot(dx,dy);if(!l||(dy*dir[0]-dx*dir[1])/l<.25)continue;const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(l*l))),q={x:a.x+t*dx,y:a.y+t*dy},error=Math.hypot(q.x-p.x,q.y-p.y);if(!best||error<best.error)best={q,error};}return best;}
export function visiblePoint(p,which,state){if(state.projection!=='perspective')return true;const d=basis(which,state).direction;return perspectiveDistance(state)-p.reduce((s,v,i)=>s+v*d[i],0)>.1;}
export function contourMatches(points,groups,observations,which,state,frame){
 const outlines={};for(const r of new Set(observations.map(c=>c.region))){const ps=(groups[r]||[]).map(k=>points[k]).filter(p=>p&&visiblePoint(p,which,state));outlines[r]=hull(ps.map(p=>projectPoint(p,which,state,frame)));}
 return observations.map(c=>({...c,weight:confidence[c.quality][1],...matchEdge(outlines[c.region],c.photo,c.edge)}));
}
export function contourRms(matches){const good=matches.filter(m=>m.weight&&Number.isFinite(m.error)),weight=good.reduce((s,m)=>s+m.weight,0);return weight?Math.sqrt(good.reduce((s,m)=>s+m.weight*m.error**2,0)/weight):null;}
export function refineContours(rig,groups,observations,landmarks,which,frame,state,initial,options={}){
 const pose=rig.params.map((_,i)=>initial[i]||0),start=pose.slice(),base={...state},ground=options.ground,placement=options.placement,floor=options.neutralFloor;
 const active=observations.filter(c=>confidence[c.quality][1]>0);if(!active.length)throw Error('Mark at least one usable contour');
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const evalFit=(p,c)=>{const pts=posedPoints(rig,p,placement,floor),rows=contourMatches(pts,groups,active,which,c,frame),rms=contourRms(rows);let cost=0,w=0;
 for(const m of rows){cost+=m.weight*(Number.isFinite(m.error)?m.error**2:frame.ppm**2*25);w+=m.weight;}
 for(const l of landmarks){const q=pts[l.key];if(!q)continue;const v=projectPoint(q,which,c,frame),weight=2*(l.weight||1);cost+=weight*(visiblePoint(q,which,c)?Math.hypot(v.x-l.photo.x,v.y-l.photo.y)**2:frame.ppm**2*25);w+=weight;}
 const g=contactState(pts,ground,floor);cost/=Math.max(w,1);cost+=g.max**2*frame.ppm**2*4;cost+=(sceneCost(options.evidence,which,c,frame)||0)*frame.ppm**2*2;
 cost+=p.reduce((sum,v,i)=>sum+(v-start[i])**2,0)*.018+(options.anatomical?anatomyCost(rig,p)*frame.ppm**2:0);
 return {cost,rms};};
 let p=pose,c=base,best=evalFit(p,c),before=best.rms;
 if(before===null)throw Error('No marked region has a visible projected outline');
 // Limit pose edits to the ancestors of the marked surface samples.
 const relevant=new Set();for(const obs of active)for(const k of groups[obs.region]||[]){const pt=rig.points[k];if(!pt)continue;for(let j0 of (pt.samples.length?pt.samples.map(s=>s.joint):[pt.joint]))for(let j=j0;j>=0;j=rig.joints[j].parent)for(const i of rig.joints[j].params)if(rig.params[i].kind!=='translation'&&rig.params[i].joint!=='root')relevant.add(i);}
 for(const step of [8,4,2,1]){
  if(options.fitPose)for(const i of symmetricIndices(rig,[...relevant],options.symmetry)){const origin=p[i],param=rig.params[i];for(const sign of [-1,1]){const trial=p.slice();setPoseParameter(rig,trial,i,origin+sign*step,options.symmetry);const v=evalFit(trial,c);if(v.cost+1e-6<best.cost){p=trial;best=v;}}}
  if(options.fitCamera)for(const k of ['yaw','pitch','roll',...(options.fitScale?['zoom','distance']:[]),'shiftX','shiftY','dx','dy']){if(k==='distance'&&c.projection!=='perspective'||['shiftX','shiftY'].includes(k)&&!c.physical||['dx','dy'].includes(k)&&c.physical)continue;const origin=c[k]??(k==='distance'?perspectiveDistance(c):0),delta=k==='zoom'?step*.012:k==='distance'?step*.25:k.startsWith('shift')?step*.07:k==='dx'||k==='dy'?step:step*.5;for(const sign of [-1,1]){const trial={...c,[k]:clamp(origin+sign*delta,...(cameraLimits[k]||[-2000,2000]))},v=evalFit(p,trial);if(v.cost+1e-6<best.cost){c=trial;best=v;}}}
 }
 if(options.fitPose&&options.anatomical){p=constrainPoseChange(rig,start,p);best=evalFit(p,c);}return {pose:p,camera:c,before,after:best.rms};
}
