// A photo-only, topology-preserving facial correction. A landmark observation
// contributes only the axis actually measured by a registered orthographic view.
// Native units: dm. No source mesh, texture or morph-target lookup is used.
const median=a=>{const v=[...a].sort((x,y)=>x-y),i=v.length>>1;return v.length%2?v[i]:(v[i-1]+v[i])/2;};
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const dist2=(a,b)=>a.reduce((s,x,i)=>s+(x-b[i])**2,0);
const smooth=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
export const facialMarks=['l-eye','r-eye','nose','mouth','chin','l-ear','r-ear'];
export function solveLinear(matrix,rhs){
 const a=matrix.map((r,i)=>[...r,rhs[i]]),n=a.length;
 for(let k=0;k<n;k++){
  let p=k;for(let i=k+1;i<n;i++)if(Math.abs(a[i][k])>Math.abs(a[p][k]))p=i;
  if(Math.abs(a[p][k])<1e-9)throw Error('Facial landmarks are not independently constrained');
  [a[k],a[p]]=[a[p],a[k]];const f=a[k][k];for(let j=k;j<=n;j++)a[k][j]/=f;
  for(let i=0;i<n;i++)if(i!==k){const v=a[i][k];for(let j=k;j<=n;j++)a[i][j]-=v*a[k][j];}
 }
 return a.map(r=>r[n]);
}
export function fitFaceLandmarks(vertices,anchors,observations,{fadeStart,fadeEnd,radius,regularization=.035}){
 if(![fadeStart,fadeEnd,radius].every(Number.isFinite)||fadeEnd<=fadeStart||radius<=0)throw Error('Invalid head fitting region');
 const points=Object.fromEntries(Object.entries(anchors).filter(([k,a])=>facialMarks.includes(k)&&Array.isArray(a)&&a.length===3&&a.every(Number.isFinite)));
 const grouped=new Map(),rejected=[];
 for(const o of observations){
  if(!points[o.key]||!Number.isInteger(o.axis)||o.axis<0||o.axis>2||!Number.isFinite(o.delta)||Math.abs(o.delta)>.9){rejected.push(o.key+' invalid or >9 cm');continue;}
  const k=o.key+'/'+o.axis;if(!grouped.has(k))grouped.set(k,[]);grouped.get(k).push(o.delta);
 }
 const controls=[[],[],[]],accepted=[];
 for(const [k,values] of grouped){
  const [key,axis]=k.split('/');const spread=Math.max(...values)-Math.min(...values);
  if(spread>.15){rejected.push(key+' axis '+axis+' disagrees between views');continue;}
  const delta=mean(values);controls[+axis].push({key,point:points[key],delta});accepted.push({key,axis:+axis,delta,observations:values.length});
 }
 if(new Set(accepted.map(o=>o.key)).size<4||controls[0].length<3||controls[1].length<4||controls[2].length<3)throw Error('Mark at least four distinct facial points, including three profile points and three front points. Resolve contradictory marks first.');
 const kernel=(a,b)=>Math.exp(-dist2(a,b)/(2*radius*radius)),fields=controls.map(c=>{
  if(!c.length)return null;const translation=median(c.map(a=>a.delta));
  return {c,translation,w:solveLinear(c.map((a,i)=>c.map((b,j)=>kernel(a.point,b.point)+(i===j?regularization:0))),c.map(a=>a.delta-translation))};
 });
 // Any displacement shared by the facial features is a rigid head
 // translation. Local landmark residuals fade out above the eye line and
 // behind the ears, so facial evidence cannot shear the unmarked skull.
 const eyes=Object.entries(points).filter(([k])=>k.endsWith('-eye')).map(([,v])=>v[1]);
 const eyeY=eyes.length?mean(eyes):Math.max(...Object.values(points).map(v=>v[1]));
 const ears=Object.entries(points).filter(([k])=>k.endsWith('-ear')).map(([,v])=>v[2]);
 const rear=ears.length?mean(ears):Math.min(...Object.values(points).map(v=>v[2]));
 let max=0,moved=0;const offsets=vertices.map(v=>{
  const fade=smooth((v[1]-fadeStart)/(fadeEnd-fadeStart));
  if(!fade)return [0,0,0];
  const local=(1-smooth((v[1]-eyeY-radius*.12)/(radius*.33)))*smooth((v[2]-rear+radius*.28)/(radius*.28));
  const delta=fields.map(f=>f?fade*(f.translation+local*f.c.reduce((s,c,i)=>s+kernel(v,c.point)*f.w[i],0)):0);
  const size=Math.hypot(...delta);max=Math.max(max,size);if(size>.001)moved++;return delta;
 });
 if(!Number.isFinite(max)||max>1.1)throw Error('Facial correction is too large; verify profile registration first');
 return {offsets,accepted,rejected,max,moved};
}
// Reject grossly collapsed/stretched edges rather than trusting landmark RMS alone.
// No change to mesh topology, UVs, bones, or vertex ordering.
export function checkFaceEdges(vertices,faces,offsets,strength=1){
 let minRatio=Infinity,maxRatio=0,checked=0;
 for(const f of faces){const ids=f.ids||[f.a,f.b,f.c];
  for(let i=0;i<3;i++){const a=ids[i],b=ids[(i+1)%3],u=vertices[a],v=vertices[b],p=offsets[a],q=offsets[b];
   if(!p.some(Boolean)&&!q.some(Boolean))continue;
   const before=Math.sqrt(dist2(u,v));if(before<.0001)continue;
   const after=Math.sqrt(dist2(u.map((x,k)=>x+p[k]*strength),v.map((x,k)=>x+q[k]*strength)));
   const ratio=after/before;minRatio=Math.min(minRatio,ratio);maxRatio=Math.max(maxRatio,ratio);checked++;
  }
 }
 return {ok:checked>0&&minRatio>=.4&&maxRatio<=2.5,minRatio,maxRatio,checked};
}
