import {raster} from './texture-bake.mjs';
export const MAT={unknown:0,skin:1,fabric:2,hair:3,exclude:4};
export const EVIDENCE={unknown:0,observed:1,reconstructed:2,inferred:3,manual:4};
export const MASK_COLORS=[[255,255,255],[255,160,65],[55,135,255],[65,205,125],[0,0,0]];
export const MATERIAL_COLORS=[[145,145,145],[239,169,115],[72,145,240],[65,205,125],[0,0,0]];
export const EVIDENCE_COLORS=[[215,79,83],[63,198,156],[72,145,240],[220,171,75],[186,113,236]];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const faceUV=(f,s)=>f.uv.map(p=>[p[0]*s,(1-p[1])*s]);
export function maskClass(r,g,b){
 let d=Infinity,k=0;for(let i=0;i<MASK_COLORS.length;i++){const p=MASK_COLORS[i],v=(p[0]-r)**2+(p[1]-g)**2+(p[2]-b)**2;if(v<d){d=v;k=i;}}return k;
}
// Deliberately conservative: colors are evidence, not semantic segmentation.
// Dark/cool fabric and skin-like colors are the most reliable cases.
export function guessMaterial(rgb,base,scalp=false,fine=false){
 const [r,g,b]=rgb,max=Math.max(r,g,b),min=Math.min(r,g,b),l=(r+g+b)/3;
 const cr=r/(g+10),cb=b/(g+10),br=base?base[0]/(base[1]+10):1.13,bb=base?base[2]/(base[1]+10):.82;
 const warm=r>g+5&&g>b-4;
 const skinLike=warm&&Math.abs(cr-br)<.31&&Math.abs(cb-bb)<.25&&l>Math.max(31,(base?(base[0]+base[1]+base[2])/3:120)*.32);
 if(fine===2&&warm&&l>25)return MAT.skin;
 if(fine&&skinLike)return MAT.skin;
 const baseL=base?(base[0]+base[1]+base[2])/3:145;
 // Scalp color is not just dark brown. Warm midtone hair can have nearly
 // identical hue to skin but markedly lower luminance or greater saturation.
 if(scalp&&r>=b&&(l<baseL*(scalp===2?.90:.73)||(!skinLike&&l<125))&&l>10)return MAT.hair;
 if(scalp&&l<65&&max-min<34)return MAT.hair;
 if(skinLike)return MAT.skin;
 if(b>r+9||b>g+12||(max-min<30&&l<115))return MAT.fabric;
 if(l<38)return scalp?MAT.hair:MAT.fabric;
 return MAT.unknown;
}
// Coarse atlas topology: UV islands are joined only through actual shared
// mesh edges. Each seam link samples a small distance inside both triangles.
export function buildSurfaceGraph(faces,size=256){
 const n=size*size,owner=new Int32Array(n);owner.fill(-1);
 const parent=Int32Array.from(faces,(_,i)=>i);
 function root(i){while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;}
 const edges=new Map(),uvs=faces.map(f=>faceUV(f,size));
 for(let i=0;i<faces.length;i++){
  const f=faces[i];raster(...uvs[i],size,size,p=>owner[p]=i);
  for(let a=0;a<3;a++){const b=(a+1)%3,lo=f.ids[a]<f.ids[b]?a:b,hi=lo===a?b:a,key=f.ids[lo]+'/'+f.ids[hi],entry={i,lo,hi,third:3-lo-hi};
   const prior=edges.get(key);if(prior){const p=uvs[prior.i],q=uvs[i],same=Math.hypot(p[prior.lo][0]-q[lo][0],p[prior.lo][1]-q[lo][1])<.01&&Math.hypot(p[prior.hi][0]-q[hi][0],p[prior.hi][1]-q[hi][1])<.01;if(same)parent[root(i)]=root(prior.i);else prior.seams=(prior.seams||[]).concat(entry);}else edges.set(key,entry);
  }
 }
 const island=new Int32Array(n);island.fill(-1);for(let i=0;i<n;i++)if(owner[i]>=0)island[i]=root(owner[i]);
 const seam=new Map();
 function cell(e,t){const p=uvs[e.i],a=p[e.lo],b=p[e.hi],c=p[e.third],x=a[0]+(b[0]-a[0])*t,y=a[1]+(b[1]-a[1])*t,len=Math.hypot(c[0]-x,c[1]-y),f=Math.min(.4,1/Math.max(.1,len)),px=x+(c[0]-x)*f,py=y+(c[1]-y)*f;
  let best=-1,dist=Infinity;for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){const xx=Math.floor(px)+dx,yy=Math.floor(py)+dy;if(xx<0||yy<0||xx>=size||yy>=size)continue;const k=yy*size+xx;if(island[k]!==root(e.i))continue;const d=(xx+.5-px)**2+(yy+.5-py)**2;if(d<dist){best=k;dist=d;}}return best;
 }
 function link(a,b){if(a<0||b<0||a===b)return;let x=seam.get(a);if(!x)seam.set(a,x=[]);if(!x.includes(b))x.push(b);x=seam.get(b);if(!x)seam.set(b,x=[]);if(!x.includes(a))x.push(a);}
 for(const a of edges.values())for(const b of a.seams||[]){const p=uvs[a.i],q=uvs[b.i],count=Math.max(2,Math.ceil(Math.max(Math.hypot(p[a.lo][0]-p[a.hi][0],p[a.lo][1]-p[a.hi][1]),Math.hypot(q[b.lo][0]-q[b.hi][0],q[b.lo][1]-q[b.hi][1]))));for(let j=0;j<count;j++){const t=(j+.5)/count;link(cell(a,t),cell(b,t));}}
 function neighbors(i,fn){const x=i%size,y=(i/size)|0,id=island[i];if(x>0&&island[i-1]===id)fn(i-1);if(x<size-1&&island[i+1]===id)fn(i+1);if(y>0&&island[i-size]===id)fn(i-size);if(y<size-1&&island[i+size]===id)fn(i+size);for(const k of seam.get(i)||[])fn(k);}
 return {size,owner,island,seam,neighbors};
}
export function atlasRegions(masks,size,index){
 if(!masks)return {fine:0,region:0};
 const x=index%size,y=(index/size)|0,s=masks.size,j=Math.min(s-1,Math.floor(y*s/size))*s+Math.min(s-1,Math.floor(x*s/size)),n=s*s;
 let region=0,v=0;for(let k=0;k<11;k++){const a=masks.data[k*n+j];if(a>v){v=a;region=k;}}
 return {region,fine:Math.max(masks.data[11*n+j]||0,masks.data[12*n+j]||0),lip:masks.data[11*n+j]||0,areola:masks.data[12*n+j]||0};
}
export function prepareClassification(size,faces,base,masks){
 const coarse=Math.min(256,size),graph=buildSurfaceGraph(faces,coarse),n=coarse*coarse,region=new Uint8Array(n),fine=new Uint8Array(n),lipFlag=new Uint8Array(n),scalp=new Uint8Array(n),part=new Uint8Array(n),height=new Float32Array(n),normalZ=new Float32Array(n),position=new Float32Array(n*3);
 for(let f=0;f<faces.length;f++){
  const face=faces[f],p=face.positions;if(!p)continue;
  const a=p[0],b=p[1],c=p[2],x=(b[1]-a[1])*(c[2]-a[2])-(b[2]-a[2])*(c[1]-a[1]),y=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]),z=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]),nz=z/Math.max(1e-9,Math.hypot(x,y,z));
  raster(...faceUV(face,coarse),coarse,coarse,(i,u,v,t)=>{if(graph.owner[i]!==f)return;for(let k=0;k<3;k++)position[i*3+k]=u*a[k]+v*b[k]+t*c[k];height[i]=position[i*3+1];normalZ[i]=nz;});
 }
 for(let i=0;i<n;i++){const r=atlasRegions(masks,coarse,i),f=graph.owner[i]>=0?faces[graph.owner[i]]:null;region[i]=r.region;fine[i]=r.fine;lipFlag[i]=r.lip>100?1:0;scalp[i]=f?.scalp===2?2:f?.scalp?1:0;part[i]=f?.part||(masks?[6,7,1,1,1,1,3,4,2,5,1][r.region]:0);}
 const lookup=i=>Math.min(coarse-1,Math.floor(((i/size)|0)*coarse/size))*coarse+Math.min(coarse-1,Math.floor((i%size)*coarse/size));
 return {graph,region,fine,scalp,part,height,normalZ,position,lookup,classify(rgb,i,face){const k=lookup(i),o=i*4;return guessMaterial(rgb,base?[base[o],base[o+1],base[o+2]]:null,face.scalp===2?2:face.scalp?1:0,lipFlag[k]?2:fine[k]>100?1:0);}};
}
const hash=(x,y)=>{let t=(Math.imul(x+1,73856093)^Math.imul(y+1,19349663))>>>0;t=Math.imul(t^(t>>>13),1274126177);return (t^(t>>>16))>>>0;};
function median(a){if(!a.length)return 0;a.sort((x,y)=>x-y);const m=a.length>>1;return a.length%2?a[m]:(a[m-1]+a[m])/2;}
function nearest(graph,seeds,allow=()=>true){
 const n=graph.size**2,source=new Int32Array(n);source.fill(-1);const dist=new Int16Array(n);dist.fill(32767);const queue=new Int32Array(n);let head=0,tail=0;
 for(let i=0;i<n;i++)if(graph.owner[i]>=0&&seeds(i)){source[i]=i;dist[i]=0;queue[tail++]=i;}
 while(head<tail){const i=queue[head++];graph.neighbors(i,j=>{if(dist[j]!==32767||!allow(i,j))return;dist[j]=dist[i]+1;source[j]=source[i];queue[tail++]=j;});}
 return {source,dist};
}
function medial(m,other){return Math.hypot(m[0]-other[0],m[1]-other[1],m[2]-other[2]);}
// An anatomical cross-section classifier. Opposing front/back observations
// support closing a hidden garment span; observed manual labels stay binding.
export function garmentProfile(prepared,votes,quality){
 const {graph,part,height,normalZ}=prepared,n=graph.size**2,B=100;
 const amount=new Float32Array(8*B*2*2),donors=Array.from({length:8*B},()=>[]);
 function bin(k){return clamp(Math.round(height[k]*(B-1)),0,B-1);}
 for(let k=0;k<n;k++){if(!part[k]||graph.owner[k]<0)continue;const p=part[k],h=bin(k),o=k*4,mat=votes[o+MAT.fabric]>votes[o+MAT.skin]?MAT.fabric:MAT.skin,w=quality[o+mat]/4000;if(w<.08||!votes[o+mat])continue;
  if(mat===MAT.fabric)donors[p*B+h].push(k);
  if(Math.abs(normalZ[k])<.36)continue;
  const n=((p*B+h)*2+(normalZ[k]>0?0:1))*2;amount[n+(mat===MAT.fabric?1:0)]+=w;
 }
 function support(k,skin=false){const p=part[k],h=bin(k);if(!p||p===4||p===6||p===7)return 0;let frontSkin=0,frontFabric=0,backSkin=0,backFabric=0;
  for(let d=-2;d<=2;d++){if(h+d<0||h+d>=B)continue;const o=(p*B+h+d)*4,w=1-Math.abs(d)*.22;frontSkin+=amount[o]*w;frontFabric+=amount[o+1]*w;backSkin+=amount[o+2]*w;backFabric+=amount[o+3]*w;}
  const f=frontFabric+frontSkin,b=backFabric+backSkin;if(f<.8||b<.8)return 0;
  return skin?Math.min(frontSkin/f,backSkin/b):Math.min(frontFabric/f,backFabric/b);
 }
 function bestDonor(k,local){const p=part[k],h=bin(k);if(!p||local===k)return local;let best=local,score=Infinity;const pos=prepared.position;
  function consider(i){if(i<0)return;const dh=Math.abs(height[k]-height[i]),dx=pos[k*3]-pos[i*3],dz=pos[k*3+2]-pos[i*3+2],s=dh*8+Math.sqrt(dx*dx+dz*dz);if(s<score){best=i;score=s;}}
  consider(local);for(let d=-2;d<=2;d++)if(h+d>=0&&h+d<B){const a=donors[p*B+h+d],stride=Math.max(1,Math.floor(a.length/24));for(let t=0;t<a.length;t+=stride)consider(a[t]);}return best;
 }
 return {support,bestDonor};
}
function blendField(graph,values,anchors,steps,relax=.12,allowed=()=>true){
 let col=values.slice(),next=col.slice();const n=graph.size**2;
 for(let p=0;p<steps;p++){for(let i=0;i<n;i++){if(graph.owner[i]<0)continue;let w=relax,a=0,b=0,c=0;const o=i*3,aw=anchors[i];if(aw){w+=aw;a+=values[o]*aw;b+=values[o+1]*aw;c+=values[o+2]*aw;}
  graph.neighbors(i,j=>{if(!allowed(i,j))return;w++;a+=col[j*3];b+=col[j*3+1];c+=col[j*3+2];});
  next[o]=a/w;next[o+1]=b/w;next[o+2]=c/w;
 }[col,next]=[next,col];}return col;
}
function fieldAt(field,graph,i,size,k,out){
 const s=graph.size,x=(i%size+.5)*s/size-.5,y=(((i/size)|0)+.5)*s/size-.5,xx=Math.floor(x),yy=Math.floor(y),fx=x-xx,fy=y-yy,id=graph.island[k];let w=0;out[0]=out[1]=out[2]=0;
 for(let dy=0;dy<=1;dy++)for(let dx=0;dx<=1;dx++){const a=xx+dx,b=yy+dy;if(a<0||b<0||a>=s||b>=s)continue;const j=b*s+a;if(graph.island[j]!==id||id<0)continue;const q=(dx?fx:1-fx)*(dy?fy:1-fy);w+=q;for(let c=0;c<3;c++)out[c]+=field[j*3+c]*q;}
 for(let c=0;c<3;c++)out[c]=w?out[c]/w:field[k*3+c];return out;
}
export function reconstruct(bake,faces,base,masks,prepared,manual={},options={}){
 const {size,rgba,domain,weights,classes,occluded}=bake,n=size*size,{graph,region,fine,scalp,part,height,normalZ,lookup}=prepared,cs=graph.size,cn=cs*cs,light=clamp(options.lighting??.65,0,1);
 const overlay=new Uint8Array(n);
 const votes=new Float32Array(cn*4),sums=new Float32Array(cn*4*3),donor=new Int32Array(cn*4);donor.fill(-1);
 const quality=new Uint16Array(cn*4),corrected=new Uint8Array(n),manualVotes=new Uint8Array(cn),armBlocked=new Uint16Array(cn),cellCount=new Uint16Array(cn);
 // Learn the character's own hair color from confidently observed scalp or
 // explicit hair labels; do not use body hair occluders or stock skin.
 const hairSamples=[[],[],[]];let stride=Math.max(1,Math.floor(size/256));
 for(let i=0;i<n;i+=stride){const k=lookup(i),o=i*4;if(!weights[i]||!domain[i]||!scalp[k]||classes[i]!==MAT.hair||(!bake.manual?.[i]&&rgba[o+3]<80))continue;for(let c=0;c<3;c++)hairSamples[c].push(rgba[o+c]);}
 const hairPalette=hairSamples[0].length>=5?hairSamples.map(median):null;
 const baseMean=i=>base?(base[i*4]+base[i*4+1]+base[i*4+2])/3:145;
 let reclassifiedHair=0;
 // Search the rear central corridor for photographed hanging hair. A warm,
 // scalp-matched strand can otherwise be mislabeled skin and recolored.
 // Explicit hair masks also work outside the scalp. This is an appearance
 // overlay only, never a skin observation or a clothing donor.
 const pos=prepared.position;
 function hangingHair(i,k,cat){
  if(scalp[k])return false;
  if(bake.manual?.[i])return cat===MAT.hair;
  if(!hairPalette||!part[k]||![1,7].includes(part[k])||height[k]<.54||height[k]>.96||normalZ[k]>-.20||Math.abs(pos[k*3])>.075)return false;
  const o=i*4,r=rgba[o],g=rgba[o+1],b=rgba[o+2],l=(r+g+b)/3;
  return r>g+8&&g>b+2&&medial([r,g,b],hairPalette)<79&&l<baseMean(i)*.95;
 }
 for(let i=0;i<n;i++){if(!domain[i])continue;const k=lookup(i),o=i*4;cellCount[k]++;if(occluded?.[i]&2)armBlocked[k]++;if(!weights[i])continue;let cat=classes[i];
  if(hangingHair(i,k,cat)){overlay[i]=1;cat=MAT.exclude;}
  else if(cat===MAT.hair&&!scalp[k])cat=MAT.exclude;
  else if(!bake.manual?.[i]&&scalp[k]&&hairPalette&&cat!==MAT.hair&&!fine[k]){
   const rgb=[rgba[o],rgba[o+1],rgba[o+2]],l=(rgb[0]+rgb[1]+rgb[2])/3,near=medial(rgb,hairPalette),skinDist=base?medial(rgb,[base[o],base[o+1],base[o+2]]):50;
   if(near<(scalp[k]===2?68:47)&&near+8<skinDist&&l<baseMean(i)*1.04){cat=MAT.hair;reclassifiedHair++;}
  }
  corrected[i]=cat;if(cat===MAT.exclude||cat===MAT.unknown)continue;
  const w=Math.max(1,Math.min(weights[i],4000)),j=k*4+cat;votes[j]+=w;for(let c=0;c<3;c++)sums[j*3+c]+=rgba[o+c]*w;
  if(w>quality[j]){quality[j]=w;donor[j]=i;}if(bake.manual?.[i])manualVotes[k]=1;
 }
 const profile=garmentProfile(prepared,votes,quality),seed=new Uint8Array(cn),profileScore=new Float32Array(cn),skinScore=new Float32Array(cn);
 for(let k=0;k<cn;k++){if(graph.owner[k]<0)continue;let m=0;for(let c=1;c<=3;c++)if(votes[k*4+c]>votes[k*4+m])m=c;seed[k]=m;profileScore[k]=profile.support(k);skinScore[k]=profile.support(k,true);}
 const samePart=(i,j)=>!part[i]||!part[j]||part[i]===part[j];
 const any=nearest(graph,i=>!!seed[i]),fabricNear=nearest(graph,i=>seed[i]===MAT.fabric,samePart),hairNear=nearest(graph,i=>seed[i]===MAT.hair,(i,j)=>!!scalp[j]),skinNear=nearest(graph,i=>seed[i]===MAT.skin,(i,j)=>!scalp[i]||!!scalp[j]);
 const labels=seed.slice(),source=new Int32Array(cn);source.fill(-1);const inferred=new Uint8Array(cn);
 for(let k=0;k<cn;k++){if(graph.owner[k]<0)continue;let m=seed[k]||any.source[k]>=0&&seed[any.source[k]]||0;
  const strong=profileScore[k]>.70,side=Math.abs(normalZ[k])<.78;
  if(strong&&side&&!manualVotes[k]&&fabricNear.source[k]>=0&&(!seed[k]||profileScore[k]>.86||quality[k*4+MAT.skin]<2000||(armBlocked[k]>.15*cellCount[k]&&quality[k*4+MAT.skin]<3800))){m=MAT.fabric;inferred[k]=1;}
  if(side&&skinScore[k]>.88&&!manualVotes[k]&&skinNear.source[k]>=0&&seed[k]!==MAT.skin){m=MAT.skin;inferred[k]=1;}
  if(scalp[k]&&hairNear.source[k]>=0&&!manualVotes[k]&&(m===MAT.hair||(!seed[k]&&(hairNear.dist[k]<(scalp[k]===2?35:17)&&hairNear.dist[k]<skinNear.dist[k]+(scalp[k]===2?5:0)))))m=MAT.hair;
  if(m===MAT.hair&&!scalp[k])m=MAT.skin;
  labels[k]=m;if(m===MAT.fabric){source[k]=profile.bestDonor(k,fabricNear.source[k]);if(fabricNear.dist[k]>40&&!strong)source[k]=-1;}
  else if(m===MAT.hair){source[k]=hairNear.source[k];if(hairNear.dist[k]>(scalp[k]===2?35:17))source[k]=-1;}
  else if(m===MAT.skin)source[k]=skinNear.source[k];
 }
 // Close tiny uncertain holes surrounded by one material. No manually
 // classified or strongly evidenced region can be overwritten by this pass.
 for(let pass=0;pass<3;pass++){const next=labels.slice();for(let k=0;k<cn;k++){if(graph.owner[k]<0||manualVotes[k]||quality[k*4+seed[k]]>2200)continue;let count=0,f=0,h=0;
  graph.neighbors(k,j=>{if(!samePart(k,j))return;count++;if(labels[j]===MAT.fabric)f++;if(labels[j]===MAT.hair)h++;});
  if(count>=3&&f/count>=.76&&fabricNear.source[k]>=0){next[k]=MAT.fabric;source[k]=profile.bestDonor(k,fabricNear.source[k]);inferred[k]=1;}
  else if(count>=3&&h/count>=.76&&scalp[k]&&hairNear.source[k]>=0){next[k]=MAT.hair;source[k]=hairNear.source[k];}
 }labels.set(next);}
 // Texture donor colors are smoothed within their inferred material, but not
 // across distinct fabric colors (e.g. shirt vs denim).
 let col=new Float32Array(cn*3),next=new Float32Array(cn*3);
 for(let k=0;k<cn;k++){const s=source[k],m=labels[k];if(s<0||!m)continue;const j=s*4+m,w=votes[j];if(!w)continue;for(let c=0;c<3;c++)col[k*3+c]=sums[j*3+c]/w;}
 const seedColor=col.slice();for(let pass=0;pass<12;pass++){next.set(col);for(let k=0;k<cn;k++){if(source[k]<0||seed[k]===labels[k]||!labels[k])continue;let w=1,a=col[k*3],b=col[k*3+1],c=col[k*3+2];graph.neighbors(k,j=>{if(labels[k]!==labels[j]||source[j]<0||((seedColor[k*3]-seedColor[j*3])**2+(seedColor[k*3+1]-seedColor[j*3+1])**2+(seedColor[k*3+2]-seedColor[j*3+2])**2)>3025)return;w++;a+=col[j*3];b+=col[j*3+1];c+=col[j*3+2];});next[k*3]=a/w;next[k*3+1]=b/w;next[k*3+2]=c/w;}[col,next]=[next,col];}
 // Fitting skin: robust per-region color shifts relative to the native base,
 // weighted by surface confidence. Region boundaries are feathered, then
 // residual color variation diffused over the real mesh (including seams).
 const samples=Array.from({length:11},()=>[[],[],[]]),global=[[],[],[]],skinDelta=new Float32Array(cn*3),skinCount=new Float32Array(cn),photoSkin=new Float32Array(cn*3);
 for(let i=0;i<n;i++){if(!domain[i]||!weights[i]||corrected[i]!==MAT.skin)continue;const k=lookup(i),o=i*4;if((inferred[k]&&labels[k]===MAT.fabric&&!bake.manual?.[i])||fine[k]>100||rgba[o+3]<65)continue;
  const w=Math.min(weights[i]/4000,1);skinCount[k]+=w;for(let c=0;c<3;c++){photoSkin[k*3+c]+=rgba[o+c]*w;if(base)skinDelta[k*3+c]+=clamp(rgba[o+c]-base[o+c],-65,65)*w;}
 }
 for(let k=0;k<cn;k++)if(skinCount[k]){for(let c=0;c<3;c++){skinDelta[k*3+c]/=skinCount[k];photoSkin[k*3+c]/=skinCount[k];if(base&&skinCount[k]>.3){samples[region[k]][c].push(skinDelta[k*3+c]);global[c].push(skinDelta[k*3+c]);}}}
 const globalTone=global.map(a=>clamp(median(a),-45,45)),regional=samples.map(a=>a.map((v,c)=>v.length>3?clamp(.65*median(v)+.35*globalTone[c],-45,45):globalTone[c]));
 const baseline=new Float32Array(cn*3),residual=new Float32Array(cn*3),anchors=new Float32Array(cn),smoothPhoto=new Float32Array(cn*3),photoAnchors=new Float32Array(cn);
 for(let k=0;k<cn;k++){if(graph.owner[k]<0)continue;let ws=0;if(masks){const j=Math.min(masks.size-1,Math.floor(((k/cs)|0)*masks.size/cs))*masks.size+Math.min(masks.size-1,Math.floor((k%cs)*masks.size/cs)),m=masks.size**2;for(let r=0;r<11;r++){const w=masks.data[r*m+j]/255;if(!w)continue;ws+=w;for(let c=0;c<3;c++)baseline[k*3+c]+=regional[r][c]*w;}}
  for(let c=0;c<3;c++){const o=k*3+c;baseline[o]=ws?baseline[o]/ws:regional[region[k]][c];if(skinCount[k])residual[o]=clamp(skinDelta[o]-baseline[o],-25,25);}
  if(skinCount[k])anchors[k]=Math.min(2,Math.sqrt(skinCount[k])*.6);
  const donorCell=skinNear.source[k];if(donorCell>=0){const s=skinCount[k]?k:donorCell;for(let c=0;c<3;c++)smoothPhoto[k*3+c]=skinCount[s]?photoSkin[s*3+c]:col[k*3+c];if(skinCount[k])photoAnchors[k]=.55;}
 }
 // Smooth the baseline and residual separately; the weak prior prevents a
 // lighting artifact in one patch from changing a completely unseen region.
 const ones=new Float32Array(cn);ones.fill(2);
 const tone=blendField(graph,baseline,ones,10,0),local=blendField(graph,residual,anchors,28,.36);
 // Low-frequency photo color: remove broad illumination, retain bounded detail.
 const lowpass=blendField(graph,smoothPhoto,photoAnchors,8,.015,(i,j)=>labels[i]===MAT.skin&&labels[j]===MAT.skin);
 const combined=new Uint8ClampedArray(n*4),skin=new Uint8ClampedArray(n*4),fabric=new Uint8ClampedArray(n*4),hair=new Uint8ClampedArray(n*4),evidence=new Uint8ClampedArray(n*4),material=new Uint8ClampedArray(n*4),skinEvidence=new Uint8ClampedArray(n*4),sourceMaterial=new Uint8ClampedArray(n*4);
 const counts=[0,0,0,0,0],skinCounts=[0,0,0,0,0],featureStats={lips:{total:0,observed:0,manual:0},areolae:{total:0,observed:0,manual:0}},diagnostics={reclassifiedHair,occludedTexels:0,armOccludedTexels:0,garmentCompleted:0,hairCompleted:0,hangingHairTexels:0,backgroundRejected:0},t0=[0,0,0],t1=[0,0,0],lp=[0,0,0],temp=[0,0,0];
 function rgb(dst,o,r,g,b){dst[o]=r;dst[o+1]=g;dst[o+2]=b;dst[o+3]=255;}
 function donorColor(i,k,m){const s=source[k],j=s*4+m,d=donor[j];let variation=0;
  if(d>=0&&votes[j]){const h=hash(k%cs,(k/cs)|0),dx=((i%size+(h%9))%9)-4,dy=((((i/size)|0)+((h>>>8)%9))%9)-4,xx=d%size+dx,yy=((d/size)|0)+dy,di=yy*size+xx;
   if(xx>=0&&xx<size&&yy>=0&&yy<size&&weights[di]&&corrected[di]===m)variation=clamp((rgba[di*4]+rgba[di*4+1]+rgba[di*4+2])/3-(sums[j*3]+sums[j*3+1]+sums[j*3+2])/(3*votes[j]),-14,14);
  }
  for(let c=0;c<3;c++)temp[c]=col[k*3+c]+variation;return temp;
 }
 for(let i=0;i<n;i++){if(!domain[i])continue;const k=lookup(i),o=i*4,cat=weights[i]?corrected[i]:MAT.unknown,seen=!!weights[i]&&cat!==MAT.exclude,blocked=occluded?.[i]||0,manualClass=!!bake.manual?.[i];
  if(blocked&3){diagnostics.occludedTexels++;if(blocked&2)diagnostics.armOccludedTexels++;}if(blocked&4)diagnostics.backgroundRejected++;
  let use=seen&&cat!==MAT.unknown;
  // Raw remains intact. Replace likely contaminating, weak side projections
  // only when opposing views support a garment and the surface was occluded.
  if(seen&&!manualClass&&labels[k]===MAT.fabric&&source[k]>=0&&cat!==MAT.fabric&&(inferred[k]||(profileScore[k]>.76&&Math.abs(normalZ[k])<.78&&(blocked&2)&&rgba[o+3]<235)))use=false;
  if(seen&&!manualClass&&inferred[k]&&labels[k]===MAT.skin&&cat!==MAT.skin)use=false;
  if(seen&&!manualClass&&cat===MAT.unknown&&labels[k]===MAT.hair&&scalp[k]&&source[k]>=0&&rgba[o+3]<150)use=false;
  const fineRegion=fine[k]>30?atlasRegions(masks,size,i):null,lip=fineRegion?.lip||0,areola=fineRegion?.areola||0,feature=lip>areola?'lips':'areolae',fweight=Math.max(lip,areola)/255;
  if(fweight>.5){featureStats[feature].total++;if(use&&cat===MAT.skin)featureStats[feature].observed++;}
  if(base&&base[o+3]){
   fieldAt(tone,graph,i,size,k,t0);fieldAt(local,graph,i,size,k,t1);fieldAt(lowpass,graph,i,size,k,lp);
   const q=use&&cat===MAT.skin?Math.min(1,rgba[o+3]/100):0;
   for(let c=0;c<3;c++){
    const fitted=base[o+c]+t0[c]+t1[c]*(1-light*.60);
    // Don't paste a hard photographic patch. Preserve texture detail and
    // measured pigmentation, while suppressing low-frequency light variation.
    const observed=q&&lp[c]>4?clamp(rgba[o+c]-lp[c],-40,40):0;
    const detail=q*(.75+light*.15)*observed;
    const broad=q*(1-light)*.65*clamp(rgba[o+c]-observed-fitted,-36,36);
    let v=fitted+detail+broad;
    if(fweight>0){const native=base[o+c]+t0[c]*(1-fweight)*.7;v=v*(1-fweight)+native*fweight;if(q)v=v*(1-fweight*q*.8)+(rgba[o+c]-t1[c]*light*.5)*fweight*q*.8;}
    temp[c]=v;
   }rgb(skin,o,...temp);
  }else if(use&&cat===MAT.skin)rgb(skin,o,rgba[o],rgba[o+1],rgba[o+2]);
  else if(!base&&labels[k]===MAT.skin&&source[k]>=0&&skinNear.dist[k]<=12&&!fweight)rgb(skin,o,col[k*3],col[k*3+1],col[k*3+2]);
  const override=manual[feature];if(fweight>0&&Array.isArray(override)&&skin[o+3]){for(let c=0;c<3;c++)skin[o+c]=skin[o+c]*(1-fweight)+override[c]*fweight;if(fweight>.5)featureStats[feature].manual++;}
  let used=EVIDENCE.unknown,m=MAT.unknown;
  if(skin[o+3]){rgb(combined,o,skin[o],skin[o+1],skin[o+2]);used=base?EVIDENCE.inferred:EVIDENCE.reconstructed;m=MAT.skin;}
  if(!use&&source[k]>=0&&labels[k]===MAT.fabric){rgb(fabric,o,...donorColor(i,k,MAT.fabric));rgb(combined,o,fabric[o],fabric[o+1],fabric[o+2]);used=EVIDENCE.reconstructed;m=MAT.fabric;diagnostics.garmentCompleted++;}
  if(!use&&source[k]>=0&&labels[k]===MAT.hair&&scalp[k]){rgb(hair,o,...donorColor(i,k,MAT.hair));rgb(combined,o,hair[o],hair[o+1],hair[o+2]);used=EVIDENCE.reconstructed;m=MAT.hair;diagnostics.hairCompleted++;}
  if(use){m=cat;used=EVIDENCE.observed;
   if(cat===MAT.skin){rgb(combined,o,skin[o],skin[o+1],skin[o+2]);}
   else if(cat===MAT.fabric||cat===MAT.hair){
    // Keep observed garment/hair details. Tame only large luminance
    // differences relative to nearby same-material donor color.
    const layer=cat===MAT.fabric?fabric:hair,j=k*4+cat,w=votes[j],l=(rgba[o]+rgba[o+1]+rgba[o+2])/3,mean=w?(sums[j*3]+sums[j*3+1]+sums[j*3+2])/(3*w):l,shift=clamp(mean-l,-20,20)*light*.22;
    rgb(layer,o,rgba[o]+shift,rgba[o+1]+shift,rgba[o+2]+shift);rgb(combined,o,layer[o],layer[o+1],layer[o+2]);
   }else rgb(combined,o,rgba[o],rgba[o+1],rgba[o+2]);
  }
  if(overlay[i]){
   // Preserve actual strand RGB on the combined map when requested. Its
   // underlying fabric/skin remains independently reconstructed.
   rgb(hair,o,rgba[o],rgba[o+1],rgba[o+2]);diagnostics.hangingHairTexels++;
   if(options.hangingHair){rgb(combined,o,rgba[o],rgba[o+1],rgba[o+2]);m=MAT.hair;used=EVIDENCE.observed;}
  }
  if(m===MAT.skin&&fweight>.5&&override)used=EVIDENCE.manual;
  counts[used]++;rgb(evidence,o,...EVIDENCE_COLORS[used]);rgb(material,o,...MATERIAL_COLORS[m]);
  let skinUsed=!skin[o+3]?EVIDENCE.unknown:use&&cat===MAT.skin?EVIDENCE.observed:base?EVIDENCE.inferred:EVIDENCE.reconstructed;
  if(skin[o+3]&&fweight>.5&&override)skinUsed=EVIDENCE.manual;skinCounts[skinUsed]++;rgb(skinEvidence,o,...EVIDENCE_COLORS[skinUsed]);
  if(weights[i])rgb(sourceMaterial,o,...MATERIAL_COLORS[overlay[i]?MAT.hair:corrected[i]]);
 }
 for(const layer of [combined,skin,fabric,hair])pad(layer,domain,size,Math.max(2,size/512));
 return {combined,skin,fabric,hair,evidence,skinEvidence,material,sourceMaterial,counts,skinCounts,featureStats,diagnostics};
}
function pad(rgba,domain,size,padding){const n=size*size,d=new Uint8Array(n);d.fill(255);for(let i=0;i<n;i++)if(rgba[i*4+3])d[i]=0;
 function copy(i,j){if(domain[i]||d[j]>=padding||d[j]+1>=d[i])return;d[i]=d[j]+1;rgba.set(rgba.subarray(j*4,j*4+4),i*4);}
 for(let i=0;i<n;i++){if(i%size)copy(i,i-1);if(i>=size)copy(i,i-size);}for(let i=n-1;i>=0;i--){if(i%size<size-1)copy(i,i+1);if(i<n-size)copy(i,i+size);}
}
