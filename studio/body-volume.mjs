// The MakeHuman body surface (original material 0) is a closed triangle mesh.
// Coordinates are decimeters: one cubic mesh unit is one liter. Helpers,
// clothing, and temporarily masked body faces must not change the result.
const cache=new WeakMap();
function topology(geometry){
 if(cache.has(geometry))return cache.get(geometry);
 const faces=geometry.faces.filter(f=>(f.oldMaterialIndex??f.materialIndex)===0);
 const edges=new Map();
 for(const {a,b,c} of faces)for(const [i,j] of [[a,b],[b,c],[c,a]]){
  const key=i<j?i+':'+j:j+':'+i;
  const edge=edges.get(key)||[0,0];edge[0]++;edge[1]+=i<j?1:-1;edges.set(key,edge);
 }
 const closed=faces.length>0&&[...edges.values()].every(([count,orientation])=>count===2&&orientation===0);
 const result={faces,closed};cache.set(geometry,result);return result;
}
export function bodyVolumeLiters(vertices,geometry){
 if(!geometry?.faces||!vertices?.length)return NaN;
 const {faces,closed}=topology(geometry);if(!closed)return NaN;
 // Shift to a nearby origin for stable signed tetrahedron summation.
 const origin=vertices[faces[0].a];if(!origin)return NaN;
 const ox=origin.x,oy=origin.y,oz=origin.z;let sum=0;
 for(const {a,b,c} of faces){
  const A=vertices[a],B=vertices[b],C=vertices[c];if(!A||!B||!C)return NaN;
  const ax=A.x-ox,ay=A.y-oy,az=A.z-oz,bx=B.x-ox,by=B.y-oy,bz=B.z-oz,cx=C.x-ox,cy=C.y-oy,cz=C.z-oz;
  sum+=ax*(by*cz-bz*cy)+ay*(bz*cx-bx*cz)+az*(bx*cy-by*cx);
 }
 const v=Math.abs(sum)/6;return Number.isFinite(v)&&v>0?v:NaN;
}
