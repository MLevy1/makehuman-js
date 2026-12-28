// Rigid scene placement, separate from the skeleton and photo camera.
// Distances in the UI are cm; scene coordinates are dm. Rotate about neutral floor.
import * as THREE from 'three';
const D=Math.PI/180;
export const placementLimits={yaw:[-180,180],pitch:[-90,90],roll:[-90,90],x:[-300,300],y:[-200,200],z:[-300,300]};
export const defaultPlacement=()=>({yaw:0,pitch:0,roll:0,x:0,y:0,z:0});
export function normalizePlacement(value){
 return Object.fromEntries(Object.entries(placementLimits).map(([k,[lo,hi]])=>[k,Number.isFinite(value?.[k])?Math.max(lo,Math.min(hi,value[k])):0]));
}
export function placementQuaternion(p={}){
 return new THREE.Quaternion().setFromEuler(new THREE.Euler((p.pitch||0)*D,(p.yaw||0)*D,(p.roll||0)*D,'YXZ'));
}
export function placementTransform(p={},floor=0){
 const q=placementQuaternion(p),pivot=new THREE.Vector3(0,floor,0),offset=new THREE.Vector3((p.x||0)/10,(p.y||0)/10,(p.z||0)/10);
 // One affine transform in centered mesh coordinates.
 const translation=pivot.clone().add(offset).sub(pivot.clone().applyQuaternion(q));
 return {q,translation};
}
export function placePoints(points,p,floor=0){
 if(!p||Object.values(p).every(v=>!v))return points;
 const {q,translation}=placementTransform(p,floor);
 return Object.fromEntries(Object.entries(points).map(([key,pt])=>[key,pt?new THREE.Vector3(...pt).applyQuaternion(q).add(translation).toArray():pt]));
}
// Convert centered model transform to Object3D position, maintaining the same world pivot.
export function objectPlacement(p,floor,midY,position){
 const {q,translation}=placementTransform(p,floor);
 const center=new THREE.Vector3(0,midY,0);
 return {q,position:position.clone().add(center).add(translation).sub(center.clone().applyQuaternion(q))};
}
