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
 if(scalp&&l<110&&r>=b&&(!skinLike||l<65))return MAT.hair;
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
 const coarse=Math.min(256,size),graph=buildSurfaceGraph(faces,coarse),n=coarse*coarse,region=new Uint8Array(n),fine=new Uint8Array(n),lipFlag=new Uint8Array(n),scalp=new Uint8Array(n);
 for(let i=0;i<n;i++){const r=atlasRegions(masks,coarse,i);region[i]=r.region;fine[i]=r.fine;lipFlag[i]=r.lip>100?1:0;scalp[i]=graph.owner[i]>=0&&faces[graph.owner[i]].scalp?1:0;}
 const lookup=i=>Math.min(coarse-1,Math.floor(((i/size)|0)*coarse/size))*coarse+Math.min(coarse-1,Math.floor((i%size)*coarse/size));
 return {graph,region,fine,scalp,lookup,classify(rgb,i,face){const k=lookup(i),o=i*4;return guessMaterial(rgb,base?[base[o],base[o+1],base[o+2]]:null,!!face.scalp,lipFlag[k]?2:fine[k]>100?1:0);}};
}
const hash=(x,y)=>{let t=(Math.imul(x+1,73856093)^Math.imul(y+1,19349663))>>>0;t=Math.imul(t^(t>>>13),1274126177);return (t^(t>>>16))>>>0;};
// Reconstruct on a coarse surface graph; copy observations at full resolution.
// Inference does not cross UV islands unless they share a mesh seam.
export function reconstruct(bake,faces,base,masks,prepared,manual={}){
 const {size,rgba,domain,weights,classes}=bake,n=size*size,{graph,region,fine,scalp,lookup}=prepared,cs=graph.size,cn=cs*cs;
 const votes=new Float32Array(cn*4),sums=new Float32Array(cn*4*3),donor=new Int32Array(cn*4);donor.fill(-1);
 const quality=new Uint16Array(cn*4),regionSum=new Float64Array(11*3),regionWeight=new Float64Array(11);
 const globalSum=[0,0,0];let globalWeight=0;
 const effective=i=>{const k=lookup(i);return classes[i]===MAT.hair&&!scalp[k]?MAT.exclude:classes[i];};
 for(let i=0;i<n;i++){if(!domain[i]||!weights[i])continue;const k=lookup(i),cat=effective(i);if(cat===MAT.exclude||cat===MAT.unknown)continue;
  const w=Math.max(1,Math.min(weights[i],4000)),j=k*4+cat,o=i*4;votes[j]+=w;for(let c=0;c<3;c++)sums[j*3+c]+=rgba[o+c]*w;
  if(w>quality[j]){quality[j]=w;donor[j]=i;}
  if(base&&cat===MAT.skin&&!fine[k]&&rgba[o+3]>50){const reg=region[k],ww=w/4000;for(let c=0;c<3;c++){const delta=clamp(rgba[o+c]-base[o+c],-65,65);regionSum[reg*3+c]+=delta*ww;globalSum[c]+=delta*ww;}regionWeight[reg]+=ww;globalWeight+=ww;}
 }
 const delta=Array.from({length:11},(_,r)=>[0,1,2].map(c=>{const glob=globalWeight?globalSum[c]/globalWeight:0;return clamp(regionWeight[r]>4?.70*regionSum[r*3+c]/regionWeight[r]+.30*glob:glob,-45,45);}));
 const labels=new Uint8Array(cn),source=new Int32Array(cn);source.fill(-1);const dist=new Int16Array(cn);dist.fill(32767);const queue=new Int32Array(cn);let tail=0,head=0;
 for(let k=0;k<cn;k++){if(graph.owner[k]<0)continue;let best=0;for(let c=1;c<=3;c++)if(votes[k*4+c]>votes[k*4+best])best=c;if(best){labels[k]=best;source[k]=k;dist[k]=0;queue[tail++]=k;}}
 while(head<tail){const i=queue[head++];graph.neighbors(i,j=>{if(dist[j]!==32767)return;dist[j]=dist[i]+1;labels[j]=labels[i];source[j]=source[i];queue[tail++]=j;});}
 // Smooth coarse donor colors only within a single material. Fixed seed cells
 // retain the real samples. Never propagate unique hair away from the scalp.
 let col=new Float32Array(cn*3),next=new Float32Array(cn*3);
 for(let k=0;k<cn;k++){const s=source[k],m=labels[k];if(s<0||!m)continue;const j=s*4+m,w=votes[j];for(let c=0;c<3;c++)col[k*3+c]=sums[j*3+c]/w;}
 const seedColor=col.slice();
 for(let pass=0;pass<14;pass++){next.set(col);for(let k=0;k<cn;k++){if(dist[k]===0||!labels[k])continue;let count=1,r=col[k*3],g=col[k*3+1],b=col[k*3+2];graph.neighbors(k,j=>{if(labels[k]!==labels[j])return;if(labels[k]===MAT.fabric&&Math.hypot(seedColor[k*3]-seedColor[j*3],seedColor[k*3+1]-seedColor[j*3+1],seedColor[k*3+2]-seedColor[j*3+2])>55)return;count++;r+=col[j*3];g+=col[j*3+1];b+=col[j*3+2];});next[k*3]=r/count;next[k*3+1]=g/count;next[k*3+2]=b/count;}[col,next]=[next,col];}
 const combined=new Uint8ClampedArray(n*4),skin=new Uint8ClampedArray(n*4),fabric=new Uint8ClampedArray(n*4),hair=new Uint8ClampedArray(n*4),evidence=new Uint8ClampedArray(n*4),material=new Uint8ClampedArray(n*4),skinEvidence=new Uint8ClampedArray(n*4),sourceMaterial=new Uint8ClampedArray(n*4);
 const counts=[0,0,0,0,0],skinCounts=[0,0,0,0,0],featureStats={lips:{total:0,observed:0,manual:0},areolae:{total:0,observed:0,manual:0}};
 function rgb(dst,o,r,g,b){dst[o]=r;dst[o+1]=g;dst[o+2]=b;dst[o+3]=255;}
 for(let i=0;i<n;i++){if(!domain[i])continue;const k=lookup(i),o=i*4,cat=weights[i]?effective(i):MAT.unknown,known=!!weights[i]&&cat!==MAT.exclude;
  const fineRegion=fine[k]>30?atlasRegions(masks,size,i):null;
  const lip=fineRegion?.lip||0,areola=fineRegion?.areola||0,feature=lip>areola?'lips':'areolae',fweight=Math.max(lip,areola)/255;
  if(fweight>.5){featureStats[feature].total++;if(known&&cat===MAT.skin)featureStats[feature].observed++;}
  // A base is always the underlying skin (even under an observed garment).
  // Native differentiated pigment is preserved when no photograph shows it.
  if(base&&base[o+3]){
   const grade=delta[region[k]],near=labels[k]===MAT.skin&&source[k]>=0&&dist[k]<=12&&!fweight?Math.max(0,1-dist[k]/13)*.65:0;
   const j=source[k]*4+MAT.skin,d=source[k]>=0?donor[j]:-1,skinRGB=[0,1,2].map(c=>{const shift=d>=0?clamp(col[k*3+c]-base[d*4+c],-45,45):grade[c];return base[o+c]+(grade[c]*(1-near)+shift*near)*(1-fweight);});
   rgb(skin,o,...skinRGB);
  }
  if(known&&cat===MAT.skin){const prior=skin[o+3]?Math.min(.45,Math.max(0,(90-rgba[o+3])/200)):0;rgb(skin,o,rgba[o]*(1-prior)+skin[o]*prior,rgba[o+1]*(1-prior)+skin[o+1]*prior,rgba[o+2]*(1-prior)+skin[o+2]*prior);}
  else if(!base&&labels[k]===MAT.skin&&source[k]>=0&&dist[k]<=12&&!fweight){rgb(skin,o,col[k*3],col[k*3+1],col[k*3+2]);}
  const override=manual[feature];if(fweight>0&&Array.isArray(override)&&skin[o+3]){for(let c=0;c<3;c++)skin[o+c]=skin[o+c]*(1-fweight)+override[c]*fweight;if(fweight>.5)featureStats[feature].manual++;}
  let used=EVIDENCE.unknown,m=MAT.unknown;
  if(skin[o+3]){rgb(combined,o,skin[o],skin[o+1],skin[o+2]);used=base?EVIDENCE.inferred:EVIDENCE.reconstructed;m=MAT.skin;}
  // Fabric expansion is local to its nearest observed material on the surface;
  // no unique print is fabricated. Add bounded donor microvariation.
  if(!known&&labels[k]===MAT.fabric&&source[k]>=0&&dist[k]<=40){const j=source[k]*4+MAT.fabric,d=donor[j];let variation=0;
   if(d>=0){const h=hash(k%cs,(k/cs)|0),dx=((i%size+(h%9))%9)-4,dy=((((i/size)|0)+((h>>>8)%9))%9)-4,xx=d%size+dx,yy=((d/size)|0)+dy,di=yy*size+xx;if(xx>=0&&xx<size&&yy>=0&&yy<size&&weights[di]&&classes[di]===MAT.fabric)variation=clamp((rgba[di*4]+rgba[di*4+1]+rgba[di*4+2])/3-(sums[j*3]+sums[j*3+1]+sums[j*3+2])/(3*votes[j]),-12,12);}
   rgb(fabric,o,col[k*3]+variation,col[k*3+1]+variation,col[k*3+2]+variation);rgb(combined,o,fabric[o],fabric[o+1],fabric[o+2]);used=EVIDENCE.reconstructed;m=MAT.fabric;
  }
  if(known){m=cat;used=EVIDENCE.observed;if(cat===MAT.fabric)rgb(fabric,o,rgba[o],rgba[o+1],rgba[o+2]);if(cat===MAT.hair)rgb(hair,o,rgba[o],rgba[o+1],rgba[o+2]);rgb(combined,o,cat===MAT.skin?skin[o]:rgba[o],cat===MAT.skin?skin[o+1]:rgba[o+1],cat===MAT.skin?skin[o+2]:rgba[o+2]);}
  if(m===MAT.skin&&fweight>.5&&override){used=EVIDENCE.manual;}
  counts[used]++;rgb(evidence,o,...EVIDENCE_COLORS[used]);rgb(material,o,...MATERIAL_COLORS[m]);
  let skinUsed=!skin[o+3]?EVIDENCE.unknown:known&&cat===MAT.skin?EVIDENCE.observed:base?EVIDENCE.inferred:EVIDENCE.reconstructed;
  if(skin[o+3]&&fweight>.5&&override)skinUsed=EVIDENCE.manual;skinCounts[skinUsed]++;rgb(skinEvidence,o,...EVIDENCE_COLORS[skinUsed]);
  if(weights[i])rgb(sourceMaterial,o,...MATERIAL_COLORS[classes[i]]);
 }
 // UV gutter padding for usable maps, never fill evidence outside domain.
 for(const layer of [combined,skin,fabric,hair])pad(layer,domain,size,Math.max(2,size/512));
 return {combined,skin,fabric,hair,evidence,skinEvidence,material,sourceMaterial,counts,skinCounts,featureStats};
}
function pad(rgba,domain,size,padding){const n=size*size,d=new Uint8Array(n);d.fill(255);for(let i=0;i<n;i++)if(rgba[i*4+3])d[i]=0;
 function copy(i,j){if(domain[i]||d[j]>=padding||d[j]+1>=d[i])return;d[i]=d[j]+1;rgba.set(rgba.subarray(j*4,j*4+4),i*4);}
 for(let i=0;i<n;i++){if(i%size)copy(i,i-1);if(i>=size)copy(i,i-size);}for(let i=n-1;i>=0;i--){if(i%size<size-1)copy(i,i+1);if(i<n-size)copy(i,i+size);}
}
