// Surface layers share the same UV atlas as the hair groom. Decals are
// projected in physical model space, not stamped as distorted UV rectangles.
export const MAX_LAYERS=16;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const finite=(v,d,a,b)=>Number.isFinite(v)?clamp(v,a,b):d;
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>{const l=Math.hypot(...a)||1;return a.map(v=>v/l);};
export function decal(name='Tattoo'){return {type:'decal',name,visible:true,opacity:85,blend:'multiply',width:80,aspect:1,rotation:0,depth:45,anchor:null,image:''};}
export function pigment(name='Pigment'){return {type:'pigment',name,visible:true,opacity:60,blend:'normal',color:'#a46f60'};}
export function normalizeSurface(r){
 const out=r.type==='decal'?decal():pigment();
 out.name=typeof r.name==='string'?r.name.slice(0,60)||out.name:out.name;out.visible=r.visible!==false;
 out.opacity=finite(r.opacity,out.opacity,0,100);out.blend=['normal','multiply','screen','soft-light'].includes(r.blend)?r.blend:out.blend;
 if(r.type==='decal'){
  out.width=finite(r.width,80,5,500);out.aspect=finite(r.aspect,1,.05,20);out.rotation=finite(r.rotation,0,-180,180);out.depth=finite(r.depth,45,5,100);
  if(Array.isArray(r.anchor)&&r.anchor.length===2&&r.anchor.every(v=>Number.isFinite(v)&&v>=0&&v<=1))out.anchor=r.anchor.slice();
  if(typeof r.image==='string'&&r.image.length<8e6&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(r.image))out.image=r.image;
 }else if(/^#[0-9a-f]{6}$/i.test(r.color))out.color=r.color;
 return out;
}
export function anchorFrame(atlas,anchor){
 if(!anchor)return null;const {size,ids,xyz,faces}=atlas,x=Math.min(size-1,Math.floor(anchor[0]*size)),y=Math.min(size-1,Math.floor(anchor[1]*size));
 let i=-1,best=Infinity;
 for(let dy=-5;dy<=5;dy++)for(let dx=-5;dx<=5;dx++){const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=size||yy>=size)continue;const j=yy*size+xx,d=dx*dx+dy*dy;if(ids[j]>=0&&d<best){i=j;best=d;}}
 if(i<0)return null;
 const n=faces[ids[i]].n,up=Math.abs(n[1])>.97?[0,0,-1]:[0,1,0],right=norm(cross(up,n)),vertical=norm(cross(n,right));
 return {center:Array.from(xyz.subarray(i*3,i*3+3)),n,right,vertical};
}
export function projectedPixels(atlas,layer,visit){
 const frame=anchorFrame(atlas,layer.anchor);if(!frame)return;
 const {center,n,right,vertical}=frame,w=layer.width*.01,h=w/layer.aspect,angle=layer.rotation*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
 const limit=Math.min(w,h)*layer.depth/100;
 for(const i of atlas.valid){const j=i*3,dx=atlas.xyz[j]-center[0],dy=atlas.xyz[j+1]-center[1],dz=atlas.xyz[j+2]-center[2];
  if(Math.abs(dx)>w+h||Math.abs(dy)>w+h||Math.abs(dz)>w+h)continue;
  const d=dx*n[0]+dy*n[1]+dz*n[2];if(Math.abs(d)>limit||dot(atlas.faces[atlas.ids[i]].n,n)<.15)continue;
  const x=dx*right[0]+dy*right[1]+dz*right[2],y=dx*vertical[0]+dy*vertical[1]+dz*vertical[2];
  const u=(x*c+y*s)/w+.5,v=.5-(-x*s+y*c)/h;
  if(u>=0&&u<1&&v>=0&&v<1)visit(i,u,v);
 }
}
