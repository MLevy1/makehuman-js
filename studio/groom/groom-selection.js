// Screen-space lock selection. Sample every projected segment, rather than
// only control points, so lasso and brush work at any zoom level.
const dist2=(a,b)=>(a.x-b.x)**2+(a.y-b.y)**2;
function segmentDistance2(p,a,b){const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));return dist2(p,{x:a.x+t*dx,y:a.y+t*dy});}
export function insidePolygon(p,poly){
 let inside=false;
 for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inside=!inside;}
 return inside;
}
export function sampleProjectedGuides(guides,project){
 const samples=[];
 for(const guide of guides){
  if(guide.tube)continue;
  const points=guide.points.map(project);
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i];if(a.depth<=0||b.depth<=0)continue;
   const n=Math.max(1,Math.min(120,Math.ceil(Math.sqrt(dist2(a,b))/5)));
   for(let j=0;j<=n;j++){const t=j/n;samples.push({id:guide.id,index:i-1+t,count:points.length,x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,depth:a.depth+(b.depth-a.depth)*t});}
  }
 }
 return samples;
}
export function selectProjected(samples,path,{shape='brush',radius=24,through=false}={}){
 if(!path.length)return new Set();
 const cells=new Map(),cell=12,key=(x,y)=>Math.floor(x/cell)+':'+Math.floor(y/cell);
 if(!through)for(const p of samples){const k=key(p.x,p.y);cells.set(k,Math.min(cells.get(k)??Infinity,p.depth));}
 const result=new Set();
 for(const p of samples){
  if(!through&&p.depth>(cells.get(key(p.x,p.y))??Infinity)+.32)continue;
  let hit=false;
  if(shape==='lasso'&&path.length>=3)hit=insidePolygon(p,path);
  else if(path.length===1)hit=dist2(p,path[0])<=radius*radius;
  else for(let i=1;i<path.length;i++)if(segmentDistance2(p,path[i-1],path[i])<=radius*radius){hit=true;break;}
  if(hit)result.add(p.id);
 }
 return result;
}
export function combineSelection(before,found,action){
 const next=new Set(action==='replace'?[]:before);
 for(const id of found)if(action==='subtract')next.delete(id);else next.add(id);
 return next;
}

// The sculpt selection is per control point, not per guide. Each sample
// distributes its hit back to the neighboring points in arc order.
const ease=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
export function selectSegments(samples,path,{shape='brush',radius=32,softness=.65,through=false}={}){
 const chosen=new Map();if(!path.length)return chosen;
 const cells=new Map(),cell=12,key=(x,y)=>Math.floor(x/cell)+':'+Math.floor(y/cell);
 if(!through)for(const p of samples){const k=key(p.x,p.y);cells.set(k,Math.min(cells.get(k)??Infinity,p.depth));}
 for(const p of samples){
  if(!through&&p.depth>(cells.get(key(p.x,p.y))??Infinity)+.32)continue;
  let w=0;
  if(shape==='lasso'&&path.length>=3){
   if(insidePolygon(p,path))w=1;
   else if(softness>0){let d=Infinity;for(let j=0;j<path.length;j++)d=Math.min(d,segmentDistance2(p,path[j],path[(j+1)%path.length]));w=ease(1-Math.sqrt(d)/(radius*softness));}
  }else{
   let d=path.length===1?dist2(p,path[0]):Infinity;
   for(let j=1;j<path.length;j++)d=Math.min(d,segmentDistance2(p,path[j-1],path[j]));
   const distance=Math.sqrt(d);if(distance<=radius)w=softness<=0?1:ease((radius-distance)/(radius*softness));
  }
  if(w<=.001)continue;
  const i=Math.floor(p.index),f=p.index-i,arr=chosen.get(p.id)||Array(p.count).fill(0);
  if(i>0)arr[i]=Math.max(arr[i],w*(1-f));
  if(i+1<p.count)arr[i+1]=Math.max(arr[i+1],w*f);
  chosen.set(p.id,arr);
 }
 // A single hit is never extended to the entire lock. One neighboring
 // point of falloff smooths low-resolution curve transitions.
 for(const [id,arr] of chosen){
  const old=arr.slice();for(let i=1;i<arr.length;i++)arr[i]=Math.max(old[i],Math.max(old[i-1]||0,old[i+1]||0)*softness*.38);
  arr[0]=0;if(!arr.some(v=>v>.01))chosen.delete(id);
 }
 return chosen;
}
export function combineSegments(before,found,action){
 const out=new Map(action==='replace'?[]:[...before].map(([id,w])=>[id,w.slice()]));
 for(const [id,w] of found){const old=out.get(id)||Array(w.length).fill(0),next=w.map((v,i)=>action==='subtract'?Math.max(0,old[i]-v):Math.max(v,old[i]));
  if(next.some(x=>x>.01))out.set(id,next);else out.delete(id);}
 return out;
}
