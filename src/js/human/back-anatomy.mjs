// Original, topology-preserving surface morphs for the hm08 rest mesh.
// Mesh units are decimeters; +Z is anterior, +Y superior.
// Compact smooth fields are evaluated in rest coordinates, then added to
// the ordinary MakeHuman bake. Garment helpers follow the same field;
// internal joint markers and other unrelated helpers are left unchanged.
export const backControls=[
 ['trapezius-volume','Upper back muscles','Trapezius volume','Flatter','Fuller'],
 ['trapezius-slope','Upper back muscles','Trapezius / shoulder slope','Lower','Raised'],
 ['lat-width','Upper back muscles','Latissimus dorsi width','Narrower','Wider'],
 ['lat-volume','Upper back muscles','Latissimus dorsi volume','Flatter','Fuller'],
 ['rhomboid-volume','Upper back muscles','Rhomboid fullness','Flatter','Fuller'],
 ['scapula','Upper back muscles','Shoulder blade prominence','Smoother','More prominent'],
 ['upper-definition','Muscle definition','Upper back definition','Softer','More defined'],
 ['erector-volume','Lower back','Spinal erector volume','Flatter','Fuller'],
 ['lumbar-curve','Lower back','Lower back curvature','Flatter','More inward'],
 ['lumbar-fullness','Lower back','Lower back fullness','Leaner','Fuller'],
 ['lower-definition','Muscle definition','Spinal erector definition','Softer','More defined']
];
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
function smooth(a,b,v){const t=clamp((v-a)/(b-a));return t*t*(3-2*t);}
function oval(x,y,cx,cy,rx,ry){const r=((x-cx)/rx)**2+((y-cy)/ry)**2;return r>=1?0:(1-r)**2;}
function rear(z){return 1-smooth(-.18,.64,z);}
function fields(v){
 const {x,y,z}=v,a=Math.abs(x),sign=Math.sign(x);
 // Posterior shapes are restricted to the torso; shoulder slope also
 // reaches the top shoulder surface. No anterior chest displacement.
 const back=rear(z),armFade=1-smooth(1.43,2.05,a);
 const trap=oval(a,y,.49,5.25,.97,1.29);
 const trapSlope=oval(a,y,.82,5.65,.88,.70)*smooth(.12,.35,a)*(1-smooth(.65,1.15,z));
 const latCenter=.73+.27*clamp((y-2.9)/1.65);
 const lat=oval(a,y,latCenter,3.85,.64,1.62);
 const latSide=oval(a,y,1.25,4.15,.64,1.31);
 const rhomb=oval(a,y,.49,4.62,.43,.91);
 // The inner/inferior scapular border runs diagonally toward the spine.
 const scapCenter=.73+.30*clamp((y-3.95)/1.12);
 const scap=oval(a,y,scapCenter,4.55,.34,.82);
 const erector=oval(a,y,.27,2.55,.33,1.68);
 const lumbar=oval(a,y,0,2.15,1.10,1.27);
 const flank=oval(a,y,.67,2.03,.70,1.20);
 // Definition redistributes surface depth: local ridges plus shallow
 // valleys, unlike volume which is predominantly outward displacement.
 const upperDef=.11*oval(a,y,.48,4.8,.30,.86)+.12*scap
   -.09*oval(a,y,.79,4.46,.23,.89)-.085*oval(a,y,.09,4.75,.21,1.05);
 const lowerDef=.115*oval(a,y,.27,2.56,.20,1.65)
   -.085*oval(a,y,.02,2.56,.17,1.67)-.05*oval(a,y,.52,2.55,.21,1.44);
 return [
  [0,.045*trap*back,-.26*trap*back],
  [0,.28*trapSlope,-.06*trapSlope*back],
  [sign*.30*latSide*back*armFade,0,-.05*latSide*back*armFade],
  [sign*.07*lat*back,0,-.28*lat*back],
  [0,0,-.18*rhomb*back],
  [0,0,-.23*scap*back],
  [0,0,-upperDef*back],
  [0,0,-.23*erector*back],
  [0,0,.31*lumbar*back],
  [sign*.10*flank*back,0,-(.23*flank+.12*lumbar)*back],
  [0,0,-lowerDef*back]
 ];
}
export function buildBackMorphs(geometry){
 const verts=geometry.vertices,eligible=new Uint8Array(verts.length);
 // The fixed hm08 material indices 0..2 identify skin, tights and skirt.
 for(const f of geometry.faces){const m=f.oldMaterialIndex??f.materialIndex;if(m>=0&&m<=2)eligible[f.a]=eligible[f.b]=eligible[f.c]=1;}
 const result=backControls.map(()=>[]);
 for(let i=0;i<verts.length;i++){
  if(!eligible[i])continue;
  const v=verts[i];if(v.y<.65||v.y>6.6||Math.abs(v.x)>2.15||v.z>1.15)continue;
  for(const [k,d] of fields(v).entries())if(d.some(n=>Math.abs(n)>1e-6))result[k].push([i,...d]);
 }
 return result.map(entries=>({indices:Uint16Array.from(entries,e=>e[0]),deltas:Float32Array.from(entries.flatMap(e=>e.slice(1)))}));
}
export function registerBackMorphs(human){
 const maps=buildBackMorphs(human.mesh.geometry),values=new Float32Array(backControls.length);
 for(const [i,[key]] of backControls.entries()){
  const fullName='back/'+key;
  human.modifiers.children[fullName]={fullName,groupName:'back',name:key,min:-1,max:1,defaultValue:0,macroDependencies:[],targets:[],
   getValue(){return values[i];},setValue(v){if(Number.isFinite(v))values[i]=clamp(v,-1,1);},resetValue(){values[i]=0;},isMacro(){return false;}};
 }
 return {maps,values};
}
export function applyBackMorphs(vertices,maps,values){
 // Sum all custom deltas on a fresh ordinary target bake. Cap combined
 // displacement smoothly to avoid extreme stacking of overlapping sliders.
 const accum=new Map();
 for(let k=0;k<values.length;k++){const value=values[k];if(!value)continue;const {indices,deltas}=maps[k];
  for(let j=0;j<indices.length;j++){const i=indices[j],d=accum.get(i)||[0,0,0];for(let a=0;a<3;a++)d[a]+=value*deltas[j*3+a];accum.set(i,d);}
 }
 for(const [i,d] of accum){const mag=Math.hypot(...d),cap=.45,scale=mag>0?cap*Math.tanh(mag/cap)/mag:1;const v=vertices[i];v.x+=d[0]*scale;v.y+=d[1]*scale;v.z+=d[2]*scale;}
 return vertices;
}
