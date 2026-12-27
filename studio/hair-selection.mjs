// Stable face IDs refer to the original attachment topology, not the filtered
// preview. Keep selection and structural edits independent of brush shaping.
const ids=(xs)=>[...new Set((Array.isArray(xs)?xs:[]).filter(x=>Number.isSafeInteger(x)&&x>=0&&x<1000000))].sort((a,b)=>a-b);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function normalizeStructure(s={}){
 const operations=(Array.isArray(s?.operations)?s.operations:[]).slice(0,100).map(o=>({faces:ids(o?.faces),kind:o?.kind,axis:['x','y','z'].includes(o?.axis)?o.axis:'y',amount:Number.isFinite(o?.amount)?clamp(o.amount,-150,150):0})).filter(o=>o.faces.length&&['move','rotate','scale','shorten'].includes(o.kind));
 return {selected:ids(s?.selected),hidden:ids(s?.hidden),mirror:s?.mirror===true,operations};
}
export function faceIslands(faces){
 const parent=faces.map((_,i)=>i),vertices=new Map();
 const root=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;};
 faces.forEach((f,i)=>{for(const v of [f.a,f.b,f.c]){
  if(vertices.has(v))parent[root(i)]=root(vertices.get(v));else vertices.set(v,i);
 }});
 const groups=new Map();faces.forEach((_,i)=>{const r=root(i);if(!groups.has(r))groups.set(r,[]);groups.get(r).push(i);});
 const lookup=[];for(const group of groups.values())for(const i of group)lookup[i]=group;
 return lookup;
}
const faceVertices=f=>[f.a,f.b,f.c];
export function selectedVertices(faces,selection){
 const out=new Set();for(const i of selection){const f=faces[i];if(f)for(const v of faceVertices(f))out.add(v);}return [...out];
}
export function combineSelection(old,next,mode='replace'){
 const set=new Set(mode==='replace'?[]:old);
 for(const i of next)if(mode==='subtract')set.delete(i);else set.add(i);
 return ids([...set]);
}
export function insidePolygon(x,y,points){
 let inside=false;for(let i=0,j=points.length-1;i<points.length;j=i++){
  const a=points[i],b=points[j];if((a.y>y)!==(b.y>y)&&x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)inside=!inside;
 }return inside;
}
export function structuralVertices(vertices,faces,operations,protect=false){
 const out=vertices.map(v=>v.clone()),top=out.reduce((m,v)=>Math.max(m,v.y),-Infinity);
 for(const op of operations){
  const selected=selectedVertices(faces,op.faces);if(!selected.length)continue;
  let x=0,y=0,z=0,hi=-Infinity,lo=Infinity;
  for(const i of selected){const v=out[i];x+=v.x;y+=v.y;z+=v.z;hi=Math.max(hi,v.y);lo=Math.min(lo,v.y);}
  x/=selected.length;y/=selected.length;z/=selected.length;
  for(const i of selected){const v=out[i],before=v.clone(),dx=v.x-x,dy=v.y-y,dz=v.z-z;
   if(op.kind==='move')v[op.axis]+=op.amount/100;
   if(op.kind==='scale'){const f=Math.max(.05,1+op.amount/100);v.x=x+dx*f;v.y=y+dy*f;v.z=z+dz*f;}
   if(op.kind==='shorten')v.y=hi+(v.y-hi)*Math.max(.05,1-op.amount/100);
   if(op.kind==='rotate'){const a=op.amount*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
    if(op.axis==='x'){v.y=y+dy*c-dz*s;v.z=z+dy*s+dz*c;}
    if(op.axis==='y'){v.x=x+dx*c+dz*s;v.z=z-dx*s+dz*c;}
    if(op.axis==='z'){v.x=x+dx*c-dy*s;v.y=y+dx*s+dy*c;}
   }
   if(protect){const t=clamp((top-vertices[i].y-.7)/.8,0,1),w=t*t*(3-2*t);v.x=before.x+(v.x-before.x)*w;v.y=before.y+(v.y-before.y)*w;v.z=before.z+(v.z-before.z)*w;}
  }
 }
 return out;
}
export function mirrorFaces(faces,vertices,selected){
 // Find a reflected centroid near the opposite side of the scalp. Imported
 // asymmetric styles may lack a matching face; do not select distant pieces.
 const centers=faces.map(f=>{const a=vertices[f.a],b=vertices[f.b],c=vertices[f.c];return [(a.x+b.x+c.x)/3,(a.y+b.y+c.y)/3,(a.z+b.z+c.z)/3];});
 const result=new Set(selected),step=.12,grid=new Map(),key=(x,y,z)=>x+','+y+','+z;
 centers.forEach((p,i)=>{const k=key(...p.map(v=>Math.floor(v/step)));if(!grid.has(k))grid.set(k,[]);grid.get(k).push(i);});
 for(const i of selected){const a=centers[i];if(!a)continue;let best=-1,d=step*step;const [x,y,z]=[-a[0],a[1],a[2]].map(v=>Math.floor(v/step));
  for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(let dz=-1;dz<=1;dz++){
   for(const j of grid.get(key(x+dx,y+dy,z+dz))||[]){const b=centers[j];if(a[0]*b[0]>0)continue;const q=(a[0]+b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2;if(q<d){d=q;best=j;}}
  }
  if(best>=0)result.add(best);
 }return [...result];
}
export function topology(g){
 if(!g._hairTopology)g._hairTopology={faces:g.faces.slice(),uvs:g.faceVertexUvs.map(layer=>layer.slice()),islands:faceIslands(g.faces)};
 return g._hairTopology;
}
export function setHiddenFaces(g,hidden=[]){
 const t=topology(g),mask=new Set(hidden);
 const keep=t.faces.map((_,i)=>i).filter(i=>!mask.has(i));
 const changed=!g._hairVisibleIds||keep.length!==g._hairVisibleIds.length||keep.some((i,j)=>i!==g._hairVisibleIds[j]);
 if(!changed)return;
 g._hairVisibleIds=keep;g.faces=keep.map(i=>t.faces[i]);
 g.faceVertexUvs=t.uvs.map(layer=>layer.length?keep.map(i=>layer[i]):[]);
 // Three r82 caches Geometry -> DirectGeometry; force topology rebuild.
 g.elementsNeedUpdate=true;g.uvsNeedUpdate=true;g.groupsNeedUpdate=true;
}
