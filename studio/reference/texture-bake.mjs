import {materialSample,repairMaterials,materialReviewMap} from './material-projection.mjs';
// CPU rasterizer for native UVs. Coordinates are in source-photo pixel space;
// depth is forward camera distance, UV v increases upwards.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
export function raster(a,b,c,w,h,visit){
 const area=cross(a,b,c);if(!Number.isFinite(area)||Math.abs(area)<1e-8)return;
 const loX=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),hiX=Math.min(w-1,Math.ceil(Math.max(a[0],b[0],c[0])));
 const loY=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),hiY=Math.min(h-1,Math.ceil(Math.max(a[1],b[1],c[1])));
 for(let y=loY;y<=hiY;y++)for(let x=loX;x<=hiX;x++){
  const px=x+.5,py=y+.5;
  const u=((b[0]-px)*(c[1]-py)-(b[1]-py)*(c[0]-px))/area;
  const v=((c[0]-px)*(a[1]-py)-(c[1]-py)*(a[0]-px))/area;
  const t=1-u-v;if(u>=-1e-7&&v>=-1e-7&&t>=-1e-7)visit(y*w+x,u,v,t);
 }
}
// Pair neutral mesh vertices across the actual sagittal plane. UV positions
// are deliberately not reflected: their layout is unrelated to anatomy.
export function buildMirrorMap(vertices,faces){
 const ids=[...new Set(faces.flatMap(f=>f.ids))],map=new Int32Array(vertices.length);map.fill(-1);if(!ids.length)return map;
 let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
 for(const i of ids){const v=vertices[i];minX=Math.min(minX,v.x);maxX=Math.max(maxX,v.x);minY=Math.min(minY,v.y);maxY=Math.max(maxY,v.y);}
 const center=(minX+maxX)/2,cell=Math.max(1e-6,(maxY-minY)*.003),cells=new Map(),key=(x,y,z)=>x+','+y+','+z;
 for(const i of ids){const v=vertices[i],k=key(Math.floor(v.x/cell),Math.floor(v.y/cell),Math.floor(v.z/cell));let a=cells.get(k);if(!a)cells.set(k,a=[]);a.push(i);}
 for(const i of ids){const v=vertices[i],x=2*center-v.x,y=v.y,z=v.z,a=Math.floor(x/cell),b=Math.floor(y/cell),c=Math.floor(z/cell);let best=-1,d=cell*cell;
  for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)for(let dz=-1;dz<=1;dz++)for(const j of cells.get(key(a+dx,b+dy,c+dz))||[]){const p=vertices[j],dd=(p.x-x)**2+(p.y-y)**2+(p.z-z)**2;if(dd<d){best=j;d=dd;}}
  map[i]=best;
 }
 const result=map.slice();for(const i of ids)if(map[i]<0||map[map[i]]!==i)result[i]=-1;return result;
}
export function singleSideReference(all,selected,enabled=true){
 if(!enabled||all.filter(r=>r.key==='side'||r.key==='right').length!==1)return null;
 return selected.find(r=>r.key==='side'||r.key==='right')||null;
}
export function createBake(size,faces){
 const n=size*size,domain=new Uint8Array(n);
 for(const f of faces){const q=f.uv.map(p=>[p[0]*size,(1-p[1])*size]);raster(...q,size,size,i=>domain[i]=1);}
 return {size,domain,rgba:new Uint8ClampedArray(n*4),weights:new Uint16Array(n)};
}
function sample(photo,x,y,out){
 // Source coordinates correspond to pixel centers.
 x=clamp(x-.5,0,photo.width-1);y=clamp(y-.5,0,photo.height-1);
 const x0=Math.floor(x),y0=Math.floor(y),x1=Math.min(photo.width-1,x0+1),y1=Math.min(photo.height-1,y0+1);
 const u=x-x0,v=y-y0,d=photo.data,w=photo.width;
 const a=(y0*w+x0)*4,b=(y0*w+x1)*4,c=(y1*w+x0)*4,e=(y1*w+x1)*4;
 for(let k=0;k<4;k++)out[k]=(d[a+k]*(1-u)+d[b+k]*u)*(1-v)+(d[c+k]*(1-u)+d[e+k]*u)*v;
}
// Only border-connected, light neutral studio background is excluded.
// An isolated pale shirt/detail inside the silhouette remains photographic.
export function studioBackdrop(photo){
 const scale=Math.min(1,768/Math.max(photo.width,photo.height)),w=Math.ceil(photo.width*scale),h=Math.ceil(photo.height*scale),n=w*h;
 const rgb=new Uint8Array(n*3),border=[];for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x,o=(Math.min(photo.height-1,Math.floor((y+.5)/scale))*photo.width+Math.min(photo.width-1,Math.floor((x+.5)/scale)))*4;rgb.set(photo.data.subarray(o,o+3),i*3);if(x===0||y===0||x===w-1||y===h-1)border.push(i);}
 const neutral=i=>{const o=i*3,r=rgb[o],g=rgb[o+1],b=rgb[o+2];return Math.max(r,g,b)-Math.min(r,g,b)<=27&&(r+g+b)/3>=95;};
 const values=border.filter(neutral).map(i=>(rgb[i*3]+rgb[i*3+1]+rgb[i*3+2])/3).sort((a,b)=>a-b);
 if(values.length<border.length*.7)return null;const mid=values[values.length>>1];
 const allowed=i=>neutral(i)&&Math.abs((rgb[i*3]+rgb[i*3+1]+rgb[i*3+2])/3-mid)<50;
 if(border.filter(allowed).length<border.length*.7)return null;
 const bg=new Uint8Array(n),q=new Int32Array(n);let head=0,tail=0;
 const push=i=>{if(!bg[i]&&allowed(i)){bg[i]=1;q[tail++]=i;}};for(const i of border)push(i);
 while(head<tail){const i=q[head++],x=i%w;if(x)push(i-1);if(x<w-1)push(i+1);if(i>=w)push(i-w);if(i<n-w)push(i+w);}
 if(tail<n*.05||tail>n*.97)return null;
 return (x,y)=>!!bg[Math.min(h-1,Math.floor(y*scale))*w+Math.min(w-1,Math.floor(x*scale))];
}
// Local edge extension: only missing UV texels acquire color. Never copy
// across transparent atlas gutters or alter actual projected pixels.
export function fillGaps(bake,radius){
 const {size,domain,rgba,weights}=bake,n=size*size,limit=Math.min(240,Math.max(0,Math.round(radius)));
 if(!limit)return {filled:0,distance:null};
 const distance=new Uint8Array(n);distance.fill(255);
 for(let i=0;i<n;i++)if(domain[i]&&weights[i])distance[i]=0;
 function extend(i,j){if(!domain[i]||!domain[j]||distance[j]>=limit||distance[j]+1>=distance[i])return;
  if(bake.material){
   const label=bake.material.label[j];if(!label&&bake.material.palette)return;
   const x=i%size,neighbors=[x?i-1:-1,x+1<size?i+1:-1,i-size,i+size];
   // Do not bridge a gap between directly observed unlike materials.
   if(label&&neighbors.some(k=>k>=0&&k<n&&domain[k]&&weights[k]&&bake.material.label[k]&&bake.material.label[k]!==label))return;
   bake.material.label[i]=label;
  }
  distance[i]=distance[j]+1;const o=i*4,p=j*4;rgba[o]=rgba[p];rgba[o+1]=rgba[p+1];rgba[o+2]=rgba[p+2];rgba[o+3]=255;
 }
 for(let pass=0;pass<2;pass++){
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){const i=y*size+x;if(x)extend(i,i-1);if(y)extend(i,i-size);}
  for(let y=size-1;y>=0;y--)for(let x=size-1;x>=0;x--){const i=y*size+x;if(x+1<size)extend(i,i+1);if(y+1<size)extend(i,i+size);}
 }
 let filled=0;for(let i=0;i<n;i++)if(distance[i]>0&&distance[i]<=limit)filled++;
 return {filled,distance};
}
export function addView(bake,faces,view,opts={}){
 const {size,rgba,weights}=bake,{photo,points,perspective,mask}=view;
 const scale=Math.min(1,1400/Math.max(photo.width,photo.height)),dw=Math.max(1,Math.ceil(photo.width*scale)),dh=Math.max(1,Math.ceil(photo.height*scale));
 const depth=new Float32Array(dw*dh);depth.fill(Infinity);
 const owner=new Int32Array(dw*dh);owner.fill(-1);
 const projected=(view.depthPoints||points).map(p=>p?[p.x*scale,p.y*scale,p.z]:null);
 if(opts.mirrored&&!bake.mirrored)bake.mirrored=new Uint8Array(size*size);
 if(opts.anchorFace&&!bake.faceAnchor)bake.faceAnchor=new Uint8Array(size*size);
 // Both front and back faces can occlude. Reject near-plane crossings rather
 // than projecting a triangle through the lens. Normal body views don't cross.
 faces.forEach((f,id)=>{
  const a=projected[f.ids[0]],b=projected[f.ids[1]],c=projected[f.ids[2]];
  if(!a||!b||!c||Math.min(a[2],b[2],c[2])<=.1)return;
  raster(a,b,c,dw,dh,(i,u,v,t)=>{
   const z=perspective?1/(u/a[2]+v/b[2]+t/c[2]):u*a[2]+v*b[2]+t*c[2];
   if(z<depth[i]){depth[i]=z;owner[i]=id;}
  });
 });
 const backdrop=opts.rejectBackdrop?studioBackdrop(photo):null;
 const rgbaSample=[0,0,0,0],minFacing=opts.minFacing??.18,viewWeight=opts.weight??1;
 let hits=0;
 faces.forEach((f,id)=>{
  const a=points[f.ids[0]],b=points[f.ids[1]],c=points[f.ids[2]];
  if(!a||!b||!c||Math.min(a.z,b.z,c.z)<=.1)return;
  const normal=f.facing??view.facing?.[id]??1;if(normal<=minFacing)return;
  const uv=f.uv.map(p=>[p[0]*size,(1-p[1])*size]);
  const angle=clamp((normal-minFacing)/(1-minFacing),0,1);
  const wa=perspective?a.z:1,wb=perspective?b.z:1,wc=perspective?c.z:1;
  raster(...uv,size,size,(i,u,v,t)=>{
   const d=u*wa+v*wb+t*wc,z=u*a.z+v*b.z+t*c.z;
   const x=(u*a.x*wa+v*b.x*wb+t*c.x*wc)/d,y=(u*a.y*wa+v*b.y*wb+t*c.y*wc)/d;
   if(x<0||y<0||x>=photo.width||y>=photo.height)return;
   const di=Math.min(dh-1,Math.floor(y*scale))*dw+Math.min(dw-1,Math.floor(x*scale));
   if(owner[di]<0||((opts.mirrored||owner[di]!==id)&&z>depth[di]+.035))return;
   let m=1;if(mask)m=mask.data[(Math.min(mask.height-1,Math.floor(y/photo.height*mask.height))*mask.width+Math.min(mask.width-1,Math.floor(x/photo.width*mask.width)))*4]/255;
   if(m<.05)return;
   // Bilinear sampling must not mix any backdrop texel into a foreground texel.
   const x0=clamp(Math.floor(x-.5),0,photo.width-1),x1=Math.min(photo.width-1,x0+1),y0=clamp(Math.floor(y-.5),0,photo.height-1),y1=Math.min(photo.height-1,y0+1);
   if(backdrop&&(backdrop(x,y)||backdrop(x0+.5,y0+.5)||backdrop(x1+.5,y0+.5)||backdrop(x0+.5,y1+.5)||backdrop(x1+.5,y1+.5))){bake.backgroundRejected=(bake.backgroundRejected||0)+1;return;}
   sample(photo,x,y,rgbaSample);if(rgbaSample[3]<16)return;
   const anchor=bake.faceAnchor?.[i]||0;
   // Preserve a confidently photographed frontal facial feature. A profile
   // can still contribute to the transition and cover a texel with no front evidence.
   if(!opts.anchorFace&&anchor>=245)return;
   if(opts.mirrored&&anchor>=128)return;
   const factor=opts.anchorFace?1:1-.96*anchor/255;
   const w=Math.max(1,Math.round(4000*angle*angle*m*viewWeight*rgbaSample[3]/255*factor)),off=i*4;
   if(opts.anchorFace&&f.head){const strength=clamp((normal-.50)/.33,0,1)*m*rgbaSample[3]/255;bake.faceAnchor[i]=Math.max(anchor,Math.round(255*strength));}
   if(bake.material){materialSample(bake,i,rgbaSample,w,angle*m,f.region||'torso',opts.viewKey||'front',!!opts.mirrored);hits++;return;}
   let prior=weights[i];
   if(opts.mirrored){const q=Math.round(255*angle*m);if(prior&&!bake.mirrored[i]&&(rgba[off+3]>=105||q<rgba[off+3]+55))return;if(prior&&bake.mirrored[i]&&q<=rgba[off+3])return;prior=0;bake.mirrored[i]=1;rgba[off+3]=0;}
   const sum=prior+w;
   for(let k=0;k<3;k++)rgba[off+k]=(rgba[off+k]*prior+rgbaSample[k]*w)/sum;
   rgba[off+3]=Math.max(rgba[off+3],Math.round(255*angle*m));
   weights[i]=Math.min(65535,sum);hits++;
  });
 });
 return hits;
}
export function finishBake(bake,padding=4,opts={}){
 const {size,domain,rgba,weights}=bake,n=size*size;
 const materialRepaired=repairMaterials(bake);
 let total=0,covered=0,mirrored=0;
 for(let i=0;i<n;i++){if(domain[i]){total++;if(weights[i]){if(bake.mirrored?.[i])mirrored++;else covered++;}}}
 // Preserve confidence as a separate visualization. Raw projected pixels are
 // fully opaque, with transparent gaps. Extend only beyond UV island edges.
 const confidence=new Uint8ClampedArray(n*4);
 for(let i=0;i<n;i++){if(!domain[i])continue;const a=rgba[i*4+3],o=i*4;confidence[o]=weights[i]?Math.round(225*(1-a/255)):145;confidence[o+1]=weights[i]?Math.round(70+185*a/255):48;confidence[o+2]=weights[i]?145:64;confidence[o+3]=255;if(bake.mirrored?.[i]){confidence[o]=180;confidence[o+1]=100;confidence[o+2]=235;}rgba[o+3]=weights[i]?255:0;}
 const repair=fillGaps(bake,opts.gapRadius||0);
 if(repair.distance)for(let i=0;i<n;i++)if(repair.distance[i]>0&&repair.distance[i]<255){const o=i*4;confidence[o]=70;confidence[o+1]=150;confidence[o+2]=250;}
 const dist=new Uint8Array(n);dist.fill(255);for(let i=0;i<n;i++)if(domain[i]&&rgba[i*4+3])dist[i]=0;
 const copy=(i,j)=>{if(domain[i]||dist[j]>=padding||dist[j]+1>=dist[i])return;dist[i]=dist[j]+1;const a=i*4,b=j*4;rgba[a]=rgba[b];rgba[a+1]=rgba[b+1];rgba[a+2]=rgba[b+2];rgba[a+3]=255;};
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){const i=y*size+x;if(x)copy(i,i-1);if(y)copy(i,i-size);}
 for(let y=size-1;y>=0;y--)for(let x=size-1;x>=0;x--){const i=y*size+x;if(x+1<size)copy(i,i+1);if(y+1<size)copy(i,i+size);}
 const review=bake.material?materialReviewMap(bake,repair.distance):null;
 return {rgba,confidence,covered,mirrored,total,filled:repair.filled,backgroundRejected:bake.backgroundRejected||0,materialRepaired,materialReview:review?.rgba,materialConflicts:review?.conflict||0};
}

