import * as THREE from 'three';
import {topology,insidePolygon,combineSelection,mirrorFaces} from './hair-selection.mjs';

const dist=(p,a,b)=>{const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));return Math.hypot(p.x-a.x-dx*t,p.y-a.y-dy*t);};
const centroid=(a,b,c)=>({x:(a.x+b.x+c.x)/3,y:(a.y+b.y+c.y)/3,z:(a.z+b.z+c.z)/3});
function projected(mesh,camera,rect){
 const g=mesh.geometry,t=topology(g),v=g.vertices.map(v=>{const n=v.clone().applyMatrix4(mesh.matrixWorld).project(camera);return {x:(n.x*.5+.5)*rect.width,y:(.5-n.y*.5)*rect.height,z:n.z};});
 return {t,v,faces:t.faces.map((f,i)=>{const a=v[f.a],b=v[f.b],c=v[f.c];return {i,a,b,c,p:centroid(a,b,c)};})};
}
// Coarse screen-space depth buffer of hair triangles. This distinguishes
// overlapping front/back layers without a raycast for every vertex.
function depthMap(faces,rect){
 const cell=5,w=Math.ceil(rect.width/cell),h=Math.ceil(rect.height/cell),depth=new Float32Array(w*h);depth.fill(Infinity);
 for(const {a,b,c} of faces){
  const area=(b.y-c.y)*(a.x-c.x)+(c.x-b.x)*(a.y-c.y);if(Math.abs(area)<.0001)continue;
  const x0=Math.max(0,Math.floor(Math.min(a.x,b.x,c.x)/cell)),x1=Math.min(w-1,Math.floor(Math.max(a.x,b.x,c.x)/cell));
  const y0=Math.max(0,Math.floor(Math.min(a.y,b.y,c.y)/cell)),y1=Math.min(h-1,Math.floor(Math.max(a.y,b.y,c.y)/cell));
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
   const px=(x+.5)*cell,py=(y+.5)*cell,u=((b.y-c.y)*(px-c.x)+(c.x-b.x)*(py-c.y))/area,v=((c.y-a.y)*(px-c.x)+(a.x-c.x)*(py-c.y))/area,j=y*w+x;
   if(u>=0&&v>=0&&u+v<=1)depth[j]=Math.min(depth[j],u*a.z+v*b.z+(1-u-v)*c.z);
  }
 }
 return p=>{const x=Math.floor(p.x/cell),y=Math.floor(p.y/cell);return x>=0&&x<w&&y>=0&&y<h&&p.z<=depth[y*w+x]+.0005;};
}
export class HairSelectionView{
 constructor(){this.active=null;this.target=null;this.stroke=null;this.overlay=null;this.last=null;}
 stop(){if(this.active?.button)this.active.button.textContent="Select in preview";this.active=null;this.stroke=null;this.clearStroke();}
 clearTarget(){this.stop();this.target=null;this.removeOverlay();}
 removeOverlay(){if(this.overlay){this.overlay.parent?.remove(this.overlay);this.overlay.geometry.dispose();this.overlay.material.dispose();this.overlay=null;}this.last=null;}
 focus(target){if(this.target?.mesh!==target.mesh)this.removeOverlay();this.target=target;}
 start(target,canvas){this.focus(target);this.active=target;this.canvas=canvas;}
 clearStroke(){if(this.canvas){this.canvas.getContext('2d').clearRect(0,0,this.canvas.width,this.canvas.height);this.canvas.hidden=true;}}
 point(e,cv){const r=cv.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};}
 down(e,cv){if(!this.active)return false;if(this.stroke)return true;this.stroke={id:e.pointerId,points:[this.point(e,cv)]};cv.setPointerCapture(e.pointerId);this.drawStroke(cv);return true;}
 move(e,cv){if(!this.stroke||this.stroke.id!==e.pointerId)return false;const p=this.point(e,cv),last=this.stroke.points[this.stroke.points.length-1];if(Math.hypot(p.x-last.x,p.y-last.y)>2)this.stroke.points.push(p);this.drawStroke(cv);return true;}
 drawStroke(cv){if(!this.canvas||!this.stroke||this.active.mode==='tap')return;const r=cv.getBoundingClientRect(),can=this.canvas;can.width=Math.ceil(r.width);can.height=Math.ceil(r.height);can.hidden=false;const ctx=can.getContext('2d'),p=this.stroke.points;ctx.strokeStyle='#80f4d9';ctx.fillStyle='#80f4d92a';ctx.lineJoin='round';ctx.lineCap='round';ctx.lineWidth=this.active.mode==='paint'?this.active.brush*2:2;ctx.beginPath();ctx.moveTo(p[0].x,p[0].y);for(const q of p.slice(1))ctx.lineTo(q.x,q.y);if(this.active.mode==='lasso'){ctx.closePath();ctx.fill();}ctx.globalAlpha=this.active.mode==='paint'?.35:1;ctx.stroke();}
 up(e,cv,camera,cancel=false){if(!this.stroke||this.stroke.id!==e.pointerId)return false;const stroke=this.stroke;this.stroke=null;this.clearStroke();if(cancel||!this.active)return true;
  const t=this.active,rect=cv.getBoundingClientRect(),points=stroke.points;points.push(this.point(e,cv));camera.updateMatrixWorld(true);t.mesh.updateMatrixWorld(true);
  const {t:top,v,faces}=projected(t.mesh,camera,rect),state=t.state,hidden=new Set(state.hidden),visible=faces.filter(f=>!hidden.has(f.i)),isVisible=t.through?()=>true:depthMap(visible,rect);
  let picked=[];
  if(t.mode==='tap'&&!t.through){
   const p=points[0],ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2(p.x/rect.width*2-1,1-p.y/rect.height*2),camera);
   const hit=ray.intersectObject(t.mesh,false)[0];if(hit?.faceIndex!==undefined)picked=[t.mesh.geometry._hairVisibleIds?.[hit.faceIndex]??hit.faceIndex];
  }
  if(!picked.length){
   const p=points[0];const candidates=visible.filter(f=>{
    if(f.p.z< -1||f.p.z>1||!isVisible(f.p))return false;
    const samples=[f.p,f.a,f.b,f.c];
    if(t.mode==='lasso'&&points.length>3)return samples.some(q=>insidePolygon(q.x,q.y,points));
    if(t.mode==='paint')return samples.some(q=>points.some((a,i)=>i===0?Math.hypot(q.x-a.x,q.y-a.y)<=t.brush:dist(q,points[i-1],a)<=t.brush));
    return Math.hypot(f.p.x-p.x,f.p.y-p.y)<24;
   });
   if(t.mode==='tap'&&!t.through)candidates.sort((a,b)=>Math.hypot(a.p.x-p.x,a.p.y-p.y)-Math.hypot(b.p.x-p.x,b.p.y-p.y));picked=(t.mode==='tap'&&!t.through?candidates.slice(0,1):candidates).map(f=>f.i);
  }
  this.select(t,picked);return true;
 }
 select(t,picked){
  const top=topology(t.mesh.geometry),hidden=new Set(t.state.hidden);
  if(t.cards)picked=[...new Set(picked.flatMap(i=>top.islands[i]||[]))];
  if(t.state.mirror)picked=mirrorFaces(top.faces,t.mesh.geometry.vertices,picked);
  t.state.selected=combineSelection(t.state.selected,picked.filter(i=>!hidden.has(i)),t.combine);
  this.last=null;t.changed();
 }
 frame(pose){
  const t=this.target,ok=t&&t.owner.isConnected&&t.owner.open&&t.owner.closest('.hair-fit-section')?.open&&t.mesh.visible&&!pose;
  if(!ok){this.removeOverlay();if(this.active&&(!t?.owner.isConnected||!t?.owner.open))this.stop();return;}
  const g=t.mesh.geometry,state=t.state,sel=state.selected,hidden=state.hidden;
  if(this.last&&this.last.g===g&&this.last.v===g.vertices&&this.last.sel===sel&&this.last.hidden===hidden)return;
  this.removeOverlay();this.last={g,v:g.vertices,sel,hidden};if(!sel.length)return;
  const source=topology(g),geom=new THREE.Geometry(),mask=new Set(hidden),mat=new THREE.MeshBasicMaterial({color:0xffffff,side:THREE.DoubleSide,transparent:true,opacity:.46,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3,vertexColors:THREE.FaceColors});
  const map=new Map();for(const i of sel){const f=source.faces[i];if(!f)continue;const vi=[f.a,f.b,f.c].map(v=>{if(!map.has(v)){map.set(v,geom.vertices.length);geom.vertices.push(g.vertices[v].clone());}return map.get(v);});const face=new THREE.Face3(...vi);face.color.setHex(mask.has(i)?0xff8e36:0x60f0d1);geom.faces.push(face);}
  if(!geom.faces.length){geom.dispose();mat.dispose();return;}geom.computeFaceNormals();this.overlay=new THREE.Mesh(geom,mat);this.overlay.renderOrder=5;t.mesh.add(this.overlay);
 }
}
