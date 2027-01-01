// Exact neutral geometry accompanying a bake. Native units are decimeters;
// quantization to .001 dm gives .01 cm per component. The topology hash
// prevents applying coordinates to a different vertex ordering.
const unit=1000,limit=40000;
export const meshToleranceCm=.025;
function encode(values){
 const bytes=new Uint8Array(values.length*2),v=new DataView(bytes.buffer);
 for(let i=0;i<values.length;i++){const n=Math.round(values[i]*unit);if(!Number.isFinite(n)||n< -32768||n>32767)throw Error('Neutral mesh coordinate is out of range');v.setInt16(i*2,n,true);}
 let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));
 return btoa(s);
}
export function decodeMeshValues(value,count){
 if(!Number.isInteger(count)||count<1||count>limit||typeof value!=='string'||value.length!==Math.ceil(count*6/3)*4)throw Error('Invalid neutral mesh coordinates');
 const str=atob(value);if(str.length!==count*6)throw Error('Invalid neutral mesh coordinate length');
 const bytes=Uint8Array.from(str,c=>c.charCodeAt(0)),view=new DataView(bytes.buffer),out=new Float32Array(count*3);
 for(let i=0;i<out.length;i++)out[i]=view.getInt16(i*2,true)/unit;
 return out;
}
export function topologyId(geometry){
 let h=2166136261;const mix=n=>{h=Math.imul(h^(n>>>0),16777619)>>>0;};
 mix(geometry.vertices.length);mix(geometry.faces.length);
 for(const f of geometry.faces){mix(f.a);mix(f.b);mix(f.c);}
 return h.toString(16).padStart(8,'0');
}
export function captureProjectionMesh(geometry){
 const count=geometry.vertices.length;if(count<1||count>limit)throw Error('Unsupported mesh vertex count');
 return {version:1,count,topology:topologyId(geometry),coordinates:encode(geometry.vertices.flatMap(v=>[v.x,v.y,v.z]))};
}
export function checkedProjectionMesh(value){
 if(value==null)return null;
 if(value.version!==1||!/^([0-9a-f]{8})$/.test(value.topology))throw Error('Invalid baked mesh topology');
 decodeMeshValues(value.coordinates,value.count);
 return {version:1,count:value.count,topology:value.topology,coordinates:value.coordinates};
}
export function projectionMeshComparison(geometry,snapshot){
 if(snapshot.count!==geometry.vertices.length||topologyId(geometry)!==snapshot.topology)throw Error('The baked mesh topology does not match this Character Studio base mesh');
 const values=decodeMeshValues(snapshot.coordinates,snapshot.count);let max=0,sum=0,changed=0;
 for(let i=0;i<snapshot.count;i++){const v=geometry.vertices[i],j=i*3,d=Math.hypot(v.x-values[j],v.y-values[j+1],v.z-values[j+2])*10;max=Math.max(max,d);sum+=d*d;if(d>meshToleranceCm)changed++;}
 return {maxCm:max,rmsCm:Math.sqrt(sum/snapshot.count),changed,count:snapshot.count};
}
// Build a correction over the normal morphs, not an absolute replacement.
// If the source already carried a correction, combine it with the residual.
export function correctionForMesh(geometry,snapshot,fit){
 projectionMeshComparison(geometry,snapshot);
 const coords=decodeMeshValues(snapshot.coordinates,snapshot.count),previous=fit?.version===2?decodeMeshValues(fit.offsets,fit.count):null;
 if(previous&&fit.count!==snapshot.count)throw Error('Existing correction has a different vertex count');
 const deltas=[];
 for(let i=0;i<snapshot.count;i++){const v=geometry.vertices[i],j=i*3;deltas.push(coords[j]-v.x+(previous?.[j]||0),coords[j+1]-v.y+(previous?.[j+1]||0),coords[j+2]-v.z+(previous?.[j+2]||0));}
 return {version:2,base:fit?.version===2?fit.base:fit||null,count:snapshot.count,offsets:encode(deltas)};
}
