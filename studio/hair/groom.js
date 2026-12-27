// Hair Studio: UV-anchored growth masks and deterministic area-based roots.
import {zlibSync,unzlibSync} from 'fflate';
export const SIZE=1024,MAX_REGIONS=8,PREVIEW_CAP=30000,BAKE_CAP=220000;
export const settings=[
 ['length','Length',0,40,.1,'mm'],['density','Density',0,350,1,'hairs/cm²'],['diameter','Diameter',15,180,1,'µm'],
 ['variation','Length variation',0,100,1,'%'],['colorVariation','Color variation',0,100,1,'%'],
 ['angle','Growth angle',0,90,1,'°'],['direction','Growth direction',-180,180,1,'°'],['curl','Curl',0,100,1,'%']
];
export function region(name='Growth 1'){return {name,color:'#50382b',length:5,density:45,diameter:70,variation:35,colorVariation:22,angle:35,direction:0,curl:10,mask:new Uint8Array(SIZE*SIZE)};}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function normalizeSettings(r){const out=region(typeof r?.name==='string'?r.name.slice(0,60):'Growth');for(const [k,,lo,hi] of settings)if(Number.isFinite(r?.[k]))out[k]=clamp(r[k],lo,hi);if(/^#[\da-f]{6}$/i.test(r?.color))out.color=r.color;return out;}
function to64(bytes){let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);}
export function packRegion(r){const {mask,...rest}=r;return {...rest,mask:to64(zlibSync(mask,{level:6}))};}
export function unpackRegion(r){const out=normalizeSettings(r);if(typeof r?.mask!=='string'||r.mask.length>2*SIZE*SIZE)throw Error('Invalid coverage mask');const bytes=Uint8Array.from(atob(r.mask),c=>c.charCodeAt(0)); // fixed-size output prevents allocation spikes
 const data=unzlibSync(bytes,{out:new Uint8Array(SIZE*SIZE)});if(data.length!==SIZE*SIZE)throw Error('Wrong mask size');out.mask=data;return out;}
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub=(a,b)=>a.map((n,i)=>n-b[i]);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>{const n=Math.hypot(...a)||1;return a.map(x=>x/n);};
const vec=v=>[v.x,v.y,v.z];
const cell=.35,cellKey=(x,y,z)=>x+','+y+','+z;
export function surfaceAtlas(g,size=SIZE){
 const n=size*size,ids=new Int32Array(n).fill(-1),bx=new Float32Array(n),by=new Float32Array(n),xyz=new Float32Array(n*3),faces=[],valid=[],grid=new Map(),counts=[];
 for(let fi=0;fi<g.faces.length;fi++){
  const f=g.faces[fi],uv=g.faceVertexUvs[0][fi];if((f.oldMaterialIndex??f.materialIndex)!==0||!uv)continue;
  const a=vec(g.vertices[f.a]),e1=sub(vec(g.vertices[f.b]),a),e2=sub(vec(g.vertices[f.c]),a),cr=cross(e1,e2),area=Math.hypot(...cr)/2;if(area<1e-10)continue;
  const p=uv.map(t=>[t.x*size,(1-t.y)*size]),[u,v,w]=p,den=(v[0]-u[0])*(w[1]-u[1])-(v[1]-u[1])*(w[0]-u[0]);if(Math.abs(den)<1e-9)continue;
  const id=faces.length,normals=f.vertexNormals?.length===3?f.vertexNormals.map(vec):[norm(cr),norm(cr),norm(cr)];faces.push({a,e1,e2,area,p,den,normals,n: norm(cr)});counts.push(0);
  const x0=clamp(Math.floor(Math.min(...p.map(q=>q[0]))),0,size-1),x1=clamp(Math.ceil(Math.max(...p.map(q=>q[0]))),0,size-1),y0=clamp(Math.floor(Math.min(...p.map(q=>q[1]))),0,size-1),y1=clamp(Math.ceil(Math.max(...p.map(q=>q[1]))),0,size-1);
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const dx=x+.5-u[0],dy=y+.5-u[1],s=(dx*(w[1]-u[1])-dy*(w[0]-u[0]))/den,t=((v[0]-u[0])*dy-(v[1]-u[1])*dx)/den;if(s<-.00001||t<-.00001||s+t>1.00001)continue;const i=y*size+x;if(ids[i]>=0)continue;ids[i]=id;bx[i]=s;by[i]=t;counts[id]++;for(let k=0;k<3;k++)xyz[i*3+k]=a[k]+s*e1[k]+t*e2[k];valid.push(i);const key=cellKey(...[0,1,2].map(k=>Math.floor(xyz[i*3+k]/cell)));if(!grid.has(key))grid.set(key,[]);grid.get(key).push(i);}
 }
 const weight=faces.map((f,i)=>counts[i]?f.area*100/counts[i]:0);return {size,ids,bx,by,xyz,faces,valid,grid,weight};
}
export function stamp(atlas,mask,center,normal,radius,strength=1,softness=.35,mode='paint'){
 const {grid,xyz,ids,faces}=atlas;let changed=0;const lo=center.map(x=>Math.floor((x-radius)/cell)),hi=center.map(x=>Math.floor((x+radius)/cell));
 for(let z=lo[2];z<=hi[2];z++)for(let y=lo[1];y<=hi[1];y++)for(let x=lo[0];x<=hi[0];x++)for(const i of grid.get(cellKey(x,y,z))||[]){
  const d=Math.hypot(xyz[i*3]-center[0],xyz[i*3+1]-center[1],xyz[i*3+2]-center[2])/radius;if(d>=1||dot(faces[ids[i]].n,normal)<-.15)continue;
  let t=clamp((1-d)/Math.max(.02,softness),0,1);t=t*t*(3-2*t)*strength;const old=mask[i];let next;
  if(mode==='soften'){const s=atlas.size;let sum=0,n=0;for(const j of [i-1,i+1,i-s,i+s])if(ids[j]>=0&&Math.hypot(xyz[j*3]-xyz[i*3],xyz[j*3+1]-xyz[i*3+1],xyz[j*3+2]-xyz[i*3+2])<.035){sum+=mask[j];n++;}next=n?old+(sum/n-old)*t:old;}
  else next=old+((mode==='erase'?0:255)-old)*t;mask[i]=Math.round(next);if(mask[i]!==old)changed++;
 }return changed;
}
function rng(seed){let n=seed>>>0;return ()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296;};}
export function growthStats(atlas,regions){return regions.map(r=>{let area=0;for(const i of atlas.valid)if(r.mask[i])area+=atlas.weight[atlas.ids[i]]*r.mask[i]/255;return {area,count:r.length>0?area*r.density:0};});}
export function generateRoots(atlas,regions,cap=PREVIEW_CAP){
 const stats=growthStats(atlas,regions),expected=stats.reduce((s,r)=>s+r.count,0),ratio=Math.min(1,cap/Math.max(1,expected)),roots=[];
 for(let ri=0;ri<regions.length;ri++){const r=regions[ri];if(!r.length||!r.density||!stats[ri].area)continue;
  for(const i of atlas.valid){if(!r.mask[i])continue;const id=atlas.ids[i],f=atlas.faces[id],rand=rng(Math.imul(i+1,73856093)^Math.imul(r.seed??ri+11,19349663));const n=Math.floor(atlas.weight[id]*r.mask[i]/255*r.density*ratio+rand());
   for(let k=0;k<n&&roots.length<cap;k++){
    const [a,b,c]=f.p,dx=i%atlas.size+rand()-a[0],dy=Math.floor(i/atlas.size)+rand()-a[1];let s=(dx*(c[1]-a[1])-dy*(c[0]-a[0]))/f.den,t=((b[0]-a[0])*dy-(b[1]-a[1])*dx)/f.den;
    if(s<0||t<0||s+t>1){s=atlas.bx[i];t=atlas.by[i];}
    const p=f.a.map((v,j)=>v+s*f.e1[j]+t*f.e2[j]),normal=norm(f.normals[0].map((v,j)=>v*(1-s-t)+f.normals[1][j]*s+f.normals[2][j]*t));
    let down=[0,-1,0];if(Math.abs(dot(down,normal))>.97)down=[0,0,-1];let tangent=norm(down.map((v,j)=>v-dot(down,normal)*normal[j])),side=norm(cross(normal,tangent));const angle=r.direction*Math.PI/180+(rand()-.5)*.28;tangent=tangent.map((v,j)=>v*Math.cos(angle)+side[j]*Math.sin(angle));side=norm(cross(normal,tangent));
    const len=Math.max(.0001,r.length*.01*(1+(rand()-.5)*2*r.variation/100)),lean=r.angle*Math.PI/180,shade=1+(rand()-.5)*r.colorVariation/100*.70;
    const u=(a[0]+s*(b[0]-a[0])+t*(c[0]-a[0]))/atlas.size,v=(a[1]+s*(b[1]-a[1])+t*(c[1]-a[1]))/atlas.size;
    const h={p,normal,tangent,side,len,lean,bend:(rand()-.5)*r.curl/100*.65,shade,u,v,f,r,pathScale:1};
    let arc=0,prev=p;for(let q=1;q<=3;q++){const pt=pointOnHair(h,q/3);arc+=Math.hypot(...sub(pt,prev));prev=pt;}h.pathScale=len/Math.max(1e-9,arc);roots.push(h);
   }
  }
 }
 return {roots,stats,expected,ratio};
}
export function pointOnHair(h,t){const lift=Math.sin(h.lean)*t*(1-.32*t),along=Math.cos(h.lean)*t+.15*t*t;return h.p.map((v,i)=>v+h.len*(h.pathScale||1)*(h.normal[i]*lift+h.tangent[i]*along+h.side[i]*Math.sin(t*Math.PI)*h.bend));}
export function uvEnd(h){const {f,tangent}=h,d11=dot(f.e1,f.e1),d12=dot(f.e1,f.e2),d22=dot(f.e2,f.e2),det=d11*d22-d12*d12;if(det<1e-14)return [0,0];const p=dot(tangent,f.e1),q=dot(tangent,f.e2),s=(p*d22-q*d12)/det,t=(q*d11-p*d12)/det;const len=h.len*(h.pathScale||1)*Math.max(.04,Math.cos(h.lean)+.15);return [(s*(f.p[1][0]-f.p[0][0])+t*(f.p[2][0]-f.p[0][0]))*len,(s*(f.p[1][1]-f.p[0][1])+t*(f.p[2][1]-f.p[0][1]))*len];}

