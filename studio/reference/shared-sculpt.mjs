// Shared neutral geometry editing. All units are decimeters.
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export function pickSurface(projected,faces,p){
 let hit=null;
 for(const f of faces){
  const ids=f.ids,[a,b,c]=ids.map(i=>projected[i]);if(!a||!b||!c)continue;
  const d=(b.y-c.y)*(a.x-c.x)+(c.x-b.x)*(a.y-c.y);if(Math.abs(d)<1e-8)continue;
  const u=((b.y-c.y)*(p.x-c.x)+(c.x-b.x)*(p.y-c.y))/d,v=((c.y-a.y)*(p.x-c.x)+(a.x-c.x)*(p.y-c.y))/d,w=1-u-v;
  if(Math.min(u,v,w)<-1e-6)continue;
  const z=u*a.z+v*b.z+w*c.z;
  if(!hit||z>hit.z){const weights=[u,v,w];hit={id:ids[weights.indexOf(Math.max(...weights))],z};}
 }
 return hit;
}
// Convert an orthographic screen movement into a neutral-space displacement,
// using the actual local skinning Jacobian rather than assuming rest pose.
export function neutralDelta(dx,dy,scale,basis,axes){
 if(!Number.isFinite(scale)||scale<=0)throw Error('Invalid view scale');
 const world=basis.right.map((x,i)=>(x*dx-basis.up[i]*dy)/scale);
 const [a,b,c]=axes,det=dot(a,cross(b,c));if(Math.abs(det)<.05)throw Error('This posed surface cannot be edited reliably; use another view.');
 return [dot(world,cross(b,c))/det,dot(world,cross(c,a))/det,dot(world,cross(a,b))/det];
}
export function sculptOffsets(vertices,center,delta,radius,mirror=false){
 if(!Number.isFinite(radius)||radius<.05||radius>1.2||!center.every(Number.isFinite)||!delta.every(Number.isFinite))throw Error('Invalid brush');
 const length=Math.hypot(...delta),limit=Math.min(.15,radius*.30),factor=length>limit?limit/length:1,d=delta.map(x=>x*factor);
 const mirrored=[-center[0],center[1],center[2]],other=[-d[0],d[1],d[2]];
 const weight=(v,p)=>{const t=Math.hypot(...v.map((x,i)=>x-p[i]))/radius;return t>=1?0:1-t*t*(3-2*t);};
 const offsets=vertices.map(v=>{const a=weight(v,center),b=mirror?weight(v,mirrored):0,den=Math.max(1,a+b);return d.map((x,i)=>(x*a+other[i]*b)/den);});
 return {offsets,delta:d,limited:factor<1};
}
