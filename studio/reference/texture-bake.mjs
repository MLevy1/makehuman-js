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
export function createBake(size,faces,classification=false){
 const n=size*size,domain=new Uint8Array(n);
 for(const f of faces){const q=f.uv.map(p=>[p[0]*size,(1-p[1])*size]);raster(...q,size,size,i=>domain[i]=1);}
 return {size,domain,rgba:new Uint8ClampedArray(n*4),weights:new Uint16Array(n),classes:classification?new Uint8Array(n):null,manual:classification?new Uint8Array(n):null,occluded:classification?new Uint8Array(n):null};
}
function sample(photo,x,y,out){
 // Source coordinates correspond to pixel centers.
 x=clamp(x-.5,0,photo.width-1);y=clamp(y-.5,0,photo.height-1);
 const x0=Math.floor(x),y0=Math.floor(y),x1=Math.min(photo.width-1,x0+1),y1=Math.min(photo.height-1,y0+1);
 const u=x-x0,v=y-y0,d=photo.data,w=photo.width;
 const a=(y0*w+x0)*4,b=(y0*w+x1)*4,c=(y1*w+x0)*4,e=(y1*w+x1)*4;
 for(let k=0;k<4;k++)out[k]=(d[a+k]*(1-u)+d[b+k]*u)*(1-v)+(d[c+k]*(1-u)+d[e+k]*u)*v;
}
// Conservative neutral studio backdrop detection. Only a color connected to
// the photo border is removed; colored/busy or tightly cropped photos opt out.
export function studioBackdrop(photo){
 const scale=Math.min(1,512/Math.max(photo.width,photo.height)),w=Math.ceil(photo.width*scale),h=Math.ceil(photo.height*scale),n=w*h;
 const rgb=new Uint8Array(n*3),border=[];for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x,o=(Math.min(photo.height-1,Math.floor((y+.5)/scale))*photo.width+Math.min(photo.width-1,Math.floor((x+.5)/scale)))*4;rgb.set(photo.data.subarray(o,o+3),i*3);if(x===0||y===0||x===w-1||y===h-1)border.push(i);}
 const neutral=i=>{const o=i*3,r=rgb[o],g=rgb[o+1],b=rgb[o+2];return Math.max(r,g,b)-Math.min(r,g,b)<=23&&(r+g+b)/3>=105;};
 const values=border.filter(neutral).map(i=>(rgb[i*3]+rgb[i*3+1]+rgb[i*3+2])/3).sort((a,b)=>a-b);
 if(values.length<border.length*.72)return null;const mid=values[values.length>>1];
 const allowed=i=>neutral(i)&&Math.abs((rgb[i*3]+rgb[i*3+1]+rgb[i*3+2])/3-mid)<48;
 if(border.filter(allowed).length<border.length*.72)return null;
 const bg=new Uint8Array(n),q=new Int32Array(n);let head=0,tail=0;
 const push=i=>{if(!bg[i]&&allowed(i)){bg[i]=1;q[tail++]=i;}};for(const i of border)push(i);
 while(head<tail){const i=q[head++],x=i%w;if(x)push(i-1);if(x<w-1)push(i+1);if(i>=w)push(i-w);if(i<n-w)push(i+w);}
 if(tail<n*.08||tail>n*.96)return null;
 return (x,y)=>!!bg[Math.min(h-1,Math.floor(y*scale))*w+Math.min(w-1,Math.floor(x*scale))];
}
export function addView(bake,faces,view,opts={}){
 const {size,rgba,weights,classes,manual,occluded}=bake,{photo,points,perspective,mask}=view;
 const scale=Math.min(1,1400/Math.max(photo.width,photo.height)),dw=Math.max(1,Math.ceil(photo.width*scale)),dh=Math.max(1,Math.ceil(photo.height*scale));
 const depth=new Float32Array(dw*dh);depth.fill(Infinity);
 const owner=new Int32Array(dw*dh);owner.fill(-1);
 const projected=points.map(p=>[p.x*scale,p.y*scale,p.z]);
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
   if(owner[di]<0)return;
   const blocker=faces[owner[di]]?.part,margin=blocker&&f.part&&blocker!==f.part ? .008 : .035;
   if(owner[di]!==id&&z>depth[di]+margin){
    if(occluded){occluded[i]|=(blocker===3||blocker===4)?3:1;}
    return;
   }
   let m=1,mark=0;if(mask){const mi=(Math.min(mask.height-1,Math.floor(y/photo.height*mask.height))*mask.width+Math.min(mask.width-1,Math.floor(x/photo.width*mask.width)))*4;
    if(opts.maskClass){mark=opts.maskClass(mask.data[mi],mask.data[mi+1],mask.data[mi+2]);if(mark===4)return;}
    else m=mask.data[mi]/255;
   }
   if(m<.05)return;
   if(!mark&&backdrop?.(x,y)){if(occluded)occluded[i]|=4;return;}
   sample(photo,x,y,rgbaSample);if(rgbaSample[3]<16)return;
   const w=Math.max(1,Math.round(4000*angle*angle*m*viewWeight*rgbaSample[3]/255)),off=i*4;
   let prior=weights[i];
   if(classes&&opts.classify){
    const cat=mark||opts.classify(rgbaSample,i,f),isManual=mark>0;
    if(prior&&(classes[i]!==cat)){
     // Do not average different materials. Explicit classification wins over
     // heuristic classification; otherwise keep the strongest accumulated view.
     if((manual[i]&&!isManual)||((!isManual||manual[i])&&w<=prior))return;
     prior=0;rgba[off+3]=0;
    }
    classes[i]=cat;manual[i]=prior?Math.max(manual[i],Number(isManual)):Number(isManual);
   }
   const sum=prior+w;
   for(let k=0;k<3;k++)rgba[off+k]=(rgba[off+k]*prior+rgbaSample[k]*w)/sum;
   rgba[off+3]=Math.max(rgba[off+3],Math.round(255*angle*m));
   weights[i]=Math.min(65535,sum);hits++;
  });
 });
 return hits;
}
export function finishBake(bake,padding=4){
 const {size,domain,rgba,weights}=bake,n=size*size;
 let total=0,covered=0;
 for(let i=0;i<n;i++){if(domain[i]){total++;if(weights[i])covered++;}}
 // Preserve confidence as a separate visualization. Raw projected pixels are
 // fully opaque, with transparent gaps. Extend only beyond UV island edges.
 const confidence=new Uint8ClampedArray(n*4);
 for(let i=0;i<n;i++){if(!domain[i])continue;const a=rgba[i*4+3],o=i*4;confidence[o]=weights[i]?Math.round(225*(1-a/255)):145;confidence[o+1]=weights[i]?Math.round(70+185*a/255):48;confidence[o+2]=weights[i]?145:64;confidence[o+3]=255;rgba[o+3]=weights[i]?255:0;}
 const dist=new Uint8Array(n);dist.fill(255);for(let i=0;i<n;i++)if(weights[i])dist[i]=0;
 const copy=(i,j)=>{if(domain[i]||dist[j]>=padding||dist[j]+1>=dist[i])return;dist[i]=dist[j]+1;const a=i*4,b=j*4;rgba[a]=rgba[b];rgba[a+1]=rgba[b+1];rgba[a+2]=rgba[b+2];rgba[a+3]=255;};
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){const i=y*size+x;if(x)copy(i,i-1);if(y)copy(i,i-size);}
 for(let y=size-1;y>=0;y--)for(let x=size-1;x>=0;x--){const i=y*size+x;if(x+1<size)copy(i,i+1);if(y+1<size)copy(i,i+size);}
 return {rgba,confidence,covered,total};
}
