// Shared rest-space translations for complete anatomical parts. Native units: dm.
// Descendant bones define the rigid core; geodesic distance along the skin
// blends the transition without picking up nearby, disconnected fingers/limbs.
export const partTypes={
 hand:{root:'wrist',proximal:'lowerarm01',blend:1.15,collar:.12,label:'Hand'},
 foot:{root:'foot',proximal:'lowerleg01',blend:1.45,collar:.18,label:'Foot'},
 forearm:{root:'lowerarm01',blend:.8,label:'Forearm + hand'},
 arm:{root:'upperarm01',blend:1.1,label:'Arm + hand'},
 shin:{root:'lowerleg01',blend:.9,label:'Lower leg + foot'},
 leg:{root:'upperleg01',blend:1.2,label:'Leg + foot'},
 head:{root:'head',blend:.65,label:'Head',central:true}
};
const coord=p=>Array.isArray(p)?p:[p.x,p.y,p.z];
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const fields=['x','y','z','w'];
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
function descendant(b,root){while(b){if(b===root)return true;b=b.parent;}return false;}
export function partMask({vertices,faces,bones,skinIndices,skinWeights,jointGroups={}},type,side,blendFactor=1){
 const spec=partTypes[type];if(!spec)throw Error('Unknown anatomical part');
 const rootName=spec.root+(spec.central?'':'.'+side)+'____head';
 const root=bones.find(b=>b.name===rootName);if(!root)throw Error('Missing native joint '+rootName);
 const owned=bones.map(b=>descendant(b,root)),ownedNames=new Set(bones.filter((_,i)=>owned[i]).map(b=>b.name));
 const p=vertices.map(coord),n=p.length,weights=new Float64Array(n),skin=new Float64Array(n),adj=Array.from({length:n},()=>[]),surface=new Set();
 for(const f of faces){const ids=f.ids||[f.a,f.b,f.c];for(let j=0;j<3;j++){const a=ids[j],b=ids[(j+1)%3];surface.add(a);surface.add(b);const d=distance(p[a],p[b]);adj[a].push([b,d]);adj[b].push([a,d]);}}
 const center=ids=>ids?.length?ids.reduce((s,i)=>s.map((x,k)=>x+p[i][k]/ids.length),[0,0,0]):null;
 const pivot=center(jointGroups[rootName]);
 const proximalName=spec.proximal?spec.proximal+'.'+side+'____head':null,proximal=proximalName?bones.find(b=>b.name===proximalName):null,proximalPoint=proximal&&center(jointGroups[proximalName]);
 const length=pivot&&proximalPoint?distance(pivot,proximalPoint):0;
 const axis=length>.2?proximalPoint.map((x,k)=>(x-pivot[k])/length):null;
 const limb=proximal?bones.map(b=>descendant(b,proximal)):null,limbWeight=new Float64Array(n);
 for(let i=0;i<n;i++){const js=skinIndices[i],ws=skinWeights[i];if(!js||!ws)continue;let total=0,part=0;for(const k of fields){const w=ws[k]||0;total+=w;if(owned[js[k]])part+=w;if(limb?.[js[k]])limbWeight[i]+=w;}skin[i]=total?part/total:0;if(total)limbWeight[i]/=total;}
 // Include all strongly associated skin, even the ends of individual digits.
 // The remaining surface is blended by shortest path from that rigid region.
 const core=[...surface].filter(i=>skin[i]>=.35);
 if(core.length<3)throw Error('No weighted surface found for '+spec.label);
 const radius=axis?Math.min(spec.blend*blendFactor,Math.max(.3,length*.8-spec.collar)):spec.blend*blendFactor;
 if(!Number.isFinite(radius)||radius<=0)throw Error('Invalid transition width');
 const distances=new Float64Array(n);distances.fill(Infinity);
 // Binary heap; each entry is [distance, vertex ID].
 const heap=[];
 const push=e=>{let i=heap.length;heap.push(e);while(i){const parent=(i-1)>>1;if(heap[parent][0]<=e[0])break;heap[i]=heap[parent];i=parent;}heap[i]=e;};
 const pop=()=>{const first=heap[0],last=heap.pop();if(heap.length){let i=0;while(i*2+1<heap.length){let child=i*2+1;if(child+1<heap.length&&heap[child+1][0]<heap[child][0])child++;if(heap[child][0]>=last[0])break;heap[i]=heap[child];i=child;}heap[i]=last;}return first;};
 for(const i of core){distances[i]=0;push([0,i]);}
 while(heap.length){const [d,i]=pop();if(d!==distances[i])continue;for(const [j,len] of adj[i]){const next=d+len;if(next<radius&&next<distances[j]){distances[j]=next;push([next,j]);}}}
 for(const i of surface)weights[i]=1-smooth(distances[i]/radius);
 // A radial/geodesic falloff can move one side of an ankle more than the
 // other. On distal limbs use a continuous longitudinal field instead:
 // every cross-section moves together, including the ankle/wrist collar.
 const axialWeight=point=>{const t=point.reduce((sum,x,k)=>sum+(x-pivot[k])*axis[k],0);return 1-smooth((t-spec.collar)/radius);};
 if(axis)for(const i of surface)weights[i]=(limbWeight[i]>.1||skin[i]>=.35)?axialWeight(p[i]):0;
 // Native morph helpers can lack normal skin weights. Move the joint-position
 // groups for the entire part rigidly so rebaking updates its skeleton too.
 for(let i=0;i<n;i++)if(!surface.has(i))weights[i]=skin[i]>=.35?1:smooth(skin[i]/.35);
 if(axis)for(let i=0;i<n;i++)if(!surface.has(i)&&limbWeight[i]>.1)weights[i]=axialWeight(p[i]);
 const limbNames=new Set(bones.filter((_,i)=>limb?.[i]).map(b=>b.name));
 for(const [name,ids] of Object.entries(jointGroups)){
  if(!ids?.length)continue;
  const c=center(ids);
  // Root head and the coincident parent-tail helpers must not separate.
  let w=ownedNames.has(name)||pivot&&distance(c,pivot)<.015?1:0;
  if(axis&&limbNames.has(name))w=axialWeight(c);
  else if(!w&&pivot&&!axis){const d=distance(c,pivot);if(d<radius)w=1-smooth(d/radius);}
  else if(axis&&pivot&&distance(c,pivot)<.015)w=1;
  if(w)for(const i of ids)if(!surface.has(i))weights[i]=Math.max(weights[i],w);
 }
 return {weights,core:axis?core.filter(i=>weights[i]>=.999):core,rootName,radius,axial:!!axis};
}
export function partOffsets(weights,opposite,delta){
 const length=Math.hypot(...delta),limit=.25,factor=length>limit?limit/length:1,d=delta.map(x=>x*factor);
 const offsets=Array.from(weights,(a,i)=>{const b=opposite?.[i]||0,den=Math.max(1,a+b);return d.map((x,k)=>(a*x+b*(k===0?-x:x))/den);});
 return {offsets,delta:d,limited:factor<1};
}
