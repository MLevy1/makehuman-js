// Horizontal, taut tape approximations, using the original rest mesh surface.
// Keep the torso component, not separately intersected arms or helper meshes.
const cache=new WeakMap();
export const chestKeys=new Set(['bust-circ','underbust-circ']);
export function chestSection(geometry){
 if(cache.has(geometry))return cache.get(geometry);
 const v=geometry.vertices, minY=Math.min(v[4088].y,v[8471].y,v[1799].y)-1.7,maxY=Math.max(v[4088].y,v[8471].y,v[1799].y)+1.7;
 const faces=geometry.faces.filter(f=>(f.oldMaterialIndex??f.materialIndex)===0&&Math.max(v[f.a].y,v[f.b].y,v[f.c].y)>=minY&&Math.min(v[f.a].y,v[f.b].y,v[f.c].y)<=maxY);
 const indices=[...new Set([4088,8471,1799,10724,4072,...faces.flatMap(f=>[f.a,f.b,f.c])])];
 const edges=[],edgeMap=new Map(),triangles=faces.map(f=>[[f.a,f.b],[f.b,f.c],[f.c,f.a]].map(([i,j])=>{
  if(i>j)[i,j]=[j,i];const k=i*v.length+j;if(!edgeMap.has(k)){edgeMap.set(k,edges.length);edges.push([i,j]);}return edgeMap.get(k);
 }));
 const result={indices,edges,triangles};cache.set(geometry,result);return result;
}
export function tapeContour(section,key,coord){
 const y=(key==='bust-circ'?(coord(8471,1)+coord(1799,1))/2:(coord(10724,1)+coord(4072,1))/2)+1e-7;
 const points=new Array(section.edges.length),adj=new Array(section.edges.length);
 for(let i=0;i<section.edges.length;i++){
  const [a,b]=section.edges[i],ay=coord(a,1),by=coord(b,1);
  if((ay>y)===(by>y))continue;
  const t=(y-ay)/(by-ay),ax=coord(a,0),az=coord(a,2);
  points[i]=[ax+(coord(b,0)-ax)*t,az+(coord(b,2)-az)*t];
 }
 for(const tri of section.triangles){
  const hit=tri.filter(i=>points[i]);if(hit.length!==2)continue;
  const [a,b]=hit;(adj[a]??=[]).push(b);(adj[b]??=[]).push(a);
 }
 const seen=new Set();let best=null,width=0;
 for(let i=0;i<points.length;i++){
  if(!points[i]||!adj[i]||seen.has(i))continue;
  const queue=[i],pts=[];seen.add(i);let lo=Infinity,hi=-Infinity;
  while(queue.length){const j=queue.pop(),p=points[j];pts.push(p);lo=Math.min(lo,p[0]);hi=Math.max(hi,p[0]);for(const k of adj[j]||[])if(!seen.has(k)){seen.add(k);queue.push(k);}}
  if(lo<=0&&hi>=0&&hi-lo>width){width=hi-lo;best=pts;}
 }
 if(!best||best.length<3)return null;
 const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 best.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 const half=pts=>{const h=[];for(const p of pts){while(h.length>=2&&cross(h.at(-2),h.at(-1),p)<=0)h.pop();h.push(p);}return h.slice(0,-1);};
 const hull=half(best).concat(half(best.reverse()));
 return {y,points:hull};
}


export function contourLength(contour){
 if(!contour)return NaN;
 const h=contour.points;
 return h.reduce((s,p,i)=>s+Math.hypot(p[0]-h[(i+1)%h.length][0],p[1]-h[(i+1)%h.length][1]),0);
}
export function tapeLength(section,key,coord){return contourLength(tapeContour(section,key,coord));}
