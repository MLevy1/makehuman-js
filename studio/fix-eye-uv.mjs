// The packaged high-poly eye asset has a different UV layout from its bundled
// diffuse maps (which are identical to the low-poly atlas). Transfer the known
// working UVs in common MakeHuman rest-mesh coordinates, retaining all geometry,
// skin weights, materials, morph mapping and topology.
import THREE from 'three';
const fit=(asset,geometry,base)=>geometry.vertices.map((_,i)=>{
 const v=new THREE.Vector3(...asset.offsets[i]);
 asset.ref_vIdxs[i].forEach((id,j)=>v.addScaledVector(new THREE.Vector3().fromArray(base,id*3),asset.weights[i][j]));
 return v;
});
export function repairHighPolyEyes(high,low,base){
 const geometry=j=>new THREE.JSONLoader().parse({...j,materials:[]}).geometry;
 const hg=geometry(high),lg=geometry(low);
 const hv=fit(high,hg,base),lv=fit(low,lg,base);
 const triangles=lg.faces.map((f,i)=>({t:new THREE.Triangle(lv[f.a],lv[f.b],lv[f.c]),uv:lg.faceVertexUvs[0][i]}));
 const closest=new THREE.Vector3(),weights=new THREE.Vector3();
 // Use the closest point on the textured low-poly surface, interpolating
 // within its triangle rather than interpolating UVs across atlas seams.
 const mapped=hv.map(v=>{
  let best=null,dist=Infinity;
  for(const {t,uv} of triangles){
   t.closestPointToPoint(v,closest);const d=v.distanceToSquared(closest);
   if(d<dist){dist=d;t.barycoordFromPoint(closest,weights);best=[uv[0].x*weights.x+uv[1].x*weights.y+uv[2].x*weights.z,uv[0].y*weights.x+uv[1].y*weights.y+uv[2].y*weights.z];}
  }
  if(!best||!best.every(Number.isFinite))throw Error('Could not transfer eye UV');
  return best;
 });
 const faces=high.faces.slice();
 for(let i=0;i<faces.length;){
  const type=faces[i++];if(type!==11&&type!==10)throw Error('Unexpected high-poly eye face encoding');
  const count=type&1?4:3,ids=faces.slice(i,i+count);i+=count+1;
  for(let j=0;j<count;j++)faces[i++]=ids[j];
 }
 return {...high,faces,uvs:[mapped.flat()]};
}
