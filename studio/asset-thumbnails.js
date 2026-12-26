// Small CPU-generated previews for assets imported before thumbnails were
// retained, or assets without a supplied preview. No extra WebGL context.
const size=112;
function canvas(){const c=document.createElement('canvas');c.width=c.height=size;return c;}
function decode(bytes){
 return new Promise((resolve,reject)=>{const image=new Image(),url=URL.createObjectURL(new Blob([bytes]));image.onload=()=>{URL.revokeObjectURL(url);resolve(image);};image.onerror=()=>{URL.revokeObjectURL(url);reject(Error('Preview image unavailable'));};image.src=url;});
}
function contain(ctx,image){const scale=Math.min(size/image.width,size/image.height),w=image.width*scale,h=image.height*scale;ctx.drawImage(image,(size-w)/2,(size-h)/2,w,h);}
async function texturePixels(record){
 const bytes=record.texture&&new Map(record.files).get(record.texture);if(!bytes)return null;
 try{const img=await decode(bytes),c=canvas(),ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,size,size);return ctx.getImageData(0,0,size,size).data;}catch{return null;}
}
export async function importedThumbnail(record){
 const c=canvas(),ctx=c.getContext('2d');if(!ctx||!record)return null;
 if(record.preview?.bytes)try{contain(ctx,await decode(record.preview.bytes));return c.toDataURL('image/png');}catch{}
 if(record.kind==='skin'){const bytes=new Map(record.files).get(record.texture);if(!bytes)return null;try{contain(ctx,await decode(bytes));return c.toDataURL('image/png');}catch{return null;}}
 const obj=record.obj;if(!obj?.vertices?.length||!obj.faces?.length)return null;
 // A slight three-quarter view shows shape rather than just its UV atlas.
 const angle=.28,co=Math.cos(angle),si=Math.sin(angle);let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity;
 const points=obj.vertices.map(([x,y,z])=>{const u=x*co+z*si,d=z*co-x*si;xmin=Math.min(xmin,u);xmax=Math.max(xmax,u);ymin=Math.min(ymin,y);ymax=Math.max(ymax,y);return [u,y,d];});
 const scale=(size-14)/Math.max(xmax-xmin,ymax-ymin,.001),cx=(xmin+xmax)/2,cy=(ymin+ymax)/2;
 for(const p of points){p[0]=(p[0]-cx)*scale+size/2;p[1]=(cy-p[1])*scale+size/2;}
 const pixels=await texturePixels(record),base=(record.material?.color||[.65,.7,.75]).map(v=>v*255);
 const step=Math.max(1,Math.ceil(obj.faces.length/18000)),faces=[];
 for(let i=0;i<obj.faces.length;i+=step){
  const face=obj.faces[i],p=face.map(([idx])=>points[idx]);if(p.some(v=>!v))continue;
  const [a,b,d]=p,ux=b[0]-a[0],uy=b[1]-a[1],vx=d[0]-a[0],vy=d[1]-a[1],nz=ux*vy-uy*vx;
  const depth=(a[2]+b[2]+d[2])/3;let color=base;
  if(pixels){const uv=face.map(c=>obj.uvs[c[1]]);if(uv.every(Boolean)){const u=(uv[0][0]+uv[1][0]+uv[2][0])/3,v=(uv[0][1]+uv[1][1]+uv[2][1])/3;const x=Math.min(size-1,Math.max(0,Math.floor(u*size))),y=Math.min(size-1,Math.max(0,Math.floor((1-v)*size))),at=(y*size+x)*4;if(pixels[at+3]<45)continue;color=[pixels[at],pixels[at+1],pixels[at+2]];}}
  // Gentle directional lighting helps untextured geometry remain recognizable.
  const light=nz>0?.72:1;faces.push({p,depth,color:color.map(v=>Math.round(Math.max(0,Math.min(255,v*light))))});
 }
 faces.sort((a,b)=>a.depth-b.depth);
 for(const f of faces){const [a,b,d]=f.p;ctx.fillStyle='rgb('+f.color.join(',')+')';ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.lineTo(d[0],d[1]);ctx.closePath();ctx.fill();}
 return c.toDataURL('image/png');
}
