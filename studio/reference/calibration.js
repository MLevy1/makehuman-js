// All geometry and photograph transforms share the same fixed orthographic canvas.
export const W=540,H=680,FLOOR=H-46,HEAD=46;
export const pixelsPerDM=heightCm=>(FLOOR-HEAD)/(heightCm/10);
export function containPhoto(width,height){const s=Math.min(W/width,H/height);return {x:W/2,y:H/2,s,angle:0,sign:1,anchorX:width/2,anchorY:height/2};}
export function calibratedPhoto(ref,heightCm){
 if(!validHeightPoints(ref.head,ref.floor)){const t=containPhoto(ref.img.width,ref.img.height);return {...t,x:t.x+(ref.dx||0),y:t.y+(ref.dy||0),s:t.s*(ref.zoom??1),angle:(ref.angle||0)*Math.PI/180,sign:ref.flip?-1:1};}
 const s=(FLOOR-HEAD)/(ref.floor.y-ref.head.y)*(ref.zoom??1);
 return {x:W/2+(ref.dx||0),y:FLOOR+(ref.dy||0),s,angle:(ref.angle||0)*Math.PI/180,sign:ref.flip?-1:1,anchorX:(ref.head.x+ref.floor.x)/2,anchorY:ref.floor.y};
}
export function toPhoto(p,t){const x=p.x-t.x,y=p.y-t.y,c=Math.cos(t.angle),s=Math.sin(t.angle);return {x:t.anchorX+(x*c+y*s)/t.s*t.sign,y:t.anchorY+(-x*s+y*c)/t.s};}
export function toCanvas(p,t){const x=(p.x-t.anchorX)*t.s*t.sign,y=(p.y-t.anchorY)*t.s,c=Math.cos(t.angle),s=Math.sin(t.angle);return {x:t.x+x*c-y*s,y:t.y+x*s+y*c};}
export function validHeightPoints(head,floor){return !!head&&!!floor&&floor.y-head.y>10;}
export function landmarkDeltaCm(referenceY,meshY,heightCm){return (meshY-referenceY)/pixelsPerDM(heightCm)*10;}
