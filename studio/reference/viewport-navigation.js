import {W,H} from './calibration.js';
export const MIN_ZOOM=.4,MAX_ZOOM=32;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const defaultViewport=()=>({zoom:1,dx:0,dy:0});
export function viewportPoint(p,v){return {x:W/2+(p.x-W/2)*v.zoom+v.dx,y:H/2+(p.y-H/2)*v.zoom+v.dy};}
export function unviewportPoint(p,v){return {x:W/2+(p.x-W/2-v.dx)/v.zoom,y:H/2+(p.y-H/2-v.dy)/v.zoom};}
export function panViewport(v,dx,dy){return {...v,dx:v.dx+dx,dy:v.dy+dy};}
// Keep the original content point under the old anchor at the new anchor.
// Allows a two-finger gesture to pan and zoom at the same time.
export function zoomViewport(v,factor,oldAnchor={x:W/2,y:H/2},newAnchor=oldAnchor){
 const p=unviewportPoint(oldAnchor,v),zoom=clamp(v.zoom*factor,MIN_ZOOM,MAX_ZOOM);
 return {zoom,dx:newAnchor.x-W/2-(p.x-W/2)*zoom,dy:newAnchor.y-H/2-(p.y-H/2)*zoom};
}
