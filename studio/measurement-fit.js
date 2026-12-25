// Fit the original MakeHuman modifiers within their own supported ranges.
import {paths} from './measurements.js';

const names={
 'bust-circ':'bust','underbust-circ':'underbust','waist-circ':'waist','hips-circ':'hips',
 'neck-circ':'neckcirc','neck-height':'neckheight','frontchest-dist':'frontchest',
 'napetowaist-dist':'napetowaist','waisttohip-dist':'waisttohip','shoulder-dist':'shoulder',
 'upperarm-circ':'upperarm','upperarm-length':'upperarmlenght','lowerarm-length':'lowerarmlenght',
 'wrist-circ':'wrist','thigh-circ':'thighcirc','knee-circ':'kneecirc','calf-circ':'calf',
 'ankle-circ':'ankle','upperleg-height':'upperlegheight','lowerleg-height':'lowerlegheight'
};
export const modifierFor=key=>key==='height'?'macrodetails-height/Height':names[key]?`measure/measure-${names[key]}-decrease|increase`:null;
const torsoHelpers=['torso/torso-scale-horiz-decr|incr','torso/torso-scale-depth-decr|incr','breast/BreastSize'];
export const fitTolerance=0.5; // cm, independent of selected display units

// Use the engine's exact linear target blend at the tape landmarks only.
// The mesh is baked once at the end. This avoids rebaking all geometry,
// clothing and normals on every fitting iteration on a tablet.
export function makeEvaluator(human,bodyIndices,keys){
 const vertices=human.mesh.geometry.vertices, influences=human.morphTargetInfluences;
 const data=human.targets.targetData,stride=vertices.length*3;
 const landmarkPath=k=>k==='breast-projection'?[8471,1799,1892]:k==='height'?bodyIndices:paths[k];
 const indices=[...new Set(keys.flatMap(landmarkPath))];
 const offsets=new Map(indices.map((i,j)=>[i,j*3]));
 const positions=new Float64Array(indices.length*3);
 const baseOffsets=indices.map(i=>i*3);
 indices.forEach((i,j)=>{const v=vertices[i];positions.set([v.x,v.y,v.z],3*j);});
 const last=Array.from(influences);
 const landmarks=keys.map(k=>({key:k,p:landmarkPath(k).map(i=>offsets.get(i))}));
 return ()=>{
  for(let j=0;j<last.length;j++){
   const d=influences[j]-last[j];if(!d)continue;
   const base=j*stride,weight=d*.001;
   for(let i=0;i<baseOffsets.length;i++){
    const a=base+baseOffsets[i],b=3*i;
    positions[b]+=data[a]*weight;positions[b+1]+=data[a+1]*weight;positions[b+2]+=data[a+2]*weight;
   }
   last[j]=influences[j];
  }
  const result={};
  const dist=(a,b)=>Math.hypot(positions[a]-positions[b],positions[a+1]-positions[b+1],positions[a+2]-positions[b+2]);
  for(const {key,p} of landmarks){
   let length=0;
   if(key==='breast-projection'){
    length=(positions[p[0]+2]+positions[p[1]+2])/2-positions[p[2]+2];
   }else if(key==='height'){
    let lo=Infinity,hi=-Infinity;
    for(const a of p){lo=Math.min(lo,positions[a+1]);hi=Math.max(hi,positions[a+1]);}length=hi-lo;
   }else{
    for(let i=1;i<p.length;i++)length+=dist(p[i-1],p[i]);
    if(key.endsWith('-circ')&&p[0]!==p.at(-1))length+=dist(p.at(-1),p[0]);
   }
   result[key]=length*10;
  }
  return result;
 };
}

// Bounded coordinate minimization of squared errors. Start with only dedicated
// measurement controls, then optionally allow torso shape helpers for chest fit.
// The goal list contains explicitly entered targets only, not every body dimension.
export function fitMeasurements(human,bodyIndices,goals,{allowTorso=true,keepFullness=false,allowBuild=true,buildAnchor}={}){
 const controls=human.modifiers.children;
 const female=human.factors.getGender()<.5&&human.factors.getAgeYears()>=18;
 const chest=Object.hasOwn(goals,'bust-circ')||Object.hasOwn(goals,'underbust-circ');
 const anatomical=female&&chest;
 const hasBust=Object.hasOwn(goals,'bust-circ'),hasBand=Object.hasOwn(goals,'underbust-circ');
 let desiredVolume=null,desiredBuild=null;
 if(anatomical){
  const measure=makeEvaluator(human,bodyIndices,['bust-circ','underbust-circ','breast-projection']);
  const old=measure(),b=controls['breast/BreastSize'],oldSize=b.getValue();
  const band=goals['underbust-circ']??old['underbust-circ'];
  const bust=goals['bust-circ']??old['bust-circ'];
  const w=controls['macrodetails-universal/Weight'],anchor=Number.isFinite(buildAnchor)?buildAnchor:w.getValue();
  desiredBuild=allowBuild?Math.max(w.min,Math.min(w.max,anchor+Math.max(-.12,Math.min(.15,(band-old['underbust-circ'])/100)))):anchor;
  let projection=old['breast-projection'];
  if(hasBust&&!keepFullness){
   // Calibrate to the native chest of this character (age, body type, other
   // shape settings retained). This also repairs flattened v0.06 fits.
   const chestControls=[modifierFor('bust-circ'),modifierFor('underbust-circ'),...torsoHelpers];
   const snapshot=chestControls.map(k=>[k,controls[k].getValue()]);
   try{
    for(const k of chestControls)controls[k].setValue(controls[k].defaultValue);
    const native=measure();
    // A larger requested ribcage can use a modest whole-body build change.
    // Calibrate against the pre-fit build, not the already-fitted tape size.
    const weight=controls['macrodetails-universal/Weight'],oldWeight=weight.getValue();
    if(allowBuild){weight.setValue(anchor);const baseBand=measure()['underbust-circ'];weight.setValue(oldWeight);measure();desiredBuild=Math.max(weight.min,Math.min(weight.max,anchor+Math.max(-.12,Math.min(.15,(band-baseBand)/100))));}
    // Sister sizes approximate similar cup volume at different band sizes.
    // Mapping each volume step to a native slider increment is a design
    // heuristic, not a physical bra-volume equation or a sizing standard.
    const volumeIndex=(b,u)=>Math.round(u/5.08)+Math.round((b-u)/2.54);
    desiredVolume=Math.max(b.min,Math.min(b.max,b.defaultValue+0.14*(volumeIndex(bust,band)-volumeIndex(native['bust-circ'],native['underbust-circ']))));
    b.setValue(desiredVolume);projection=measure()['breast-projection'];
   }finally{for(const [k,v] of snapshot)controls[k].setValue(v);}
  }else desiredVolume=oldSize;
  goals={...goals,'breast-projection':projection};
  if(hasBust&&!hasBand)goals['underbust-circ']=band;
 }
 const keys=Object.keys(goals);
 const primary=keys.filter(k=>!anatomical||!['bust-circ','underbust-circ','breast-projection'].includes(k)).map(modifierFor);
 if(anatomical){if(allowBuild&&allowTorso)primary.push('macrodetails-universal/Weight');if(hasBust&&!keepFullness)primary.push('breast/BreastSize');primary.push(modifierFor('underbust-circ'));if(hasBust)primary.push(modifierFor('bust-circ'));if(allowTorso)primary.push(...torsoHelpers.slice(0,2));}
 const dedicated=[...new Set(primary)].filter(k=>controls[k]);
 const helper=!anatomical&&allowTorso&&chest?torsoHelpers.slice(0,2).filter(k=>controls[k]):[];
 const all=[...new Set([...dedicated,...helper])];
 const original=Object.fromEntries(all.map(k=>[k,controls[k].getValue()]));
 // Penalize large regional deformation rather than treating every solution
 // with the same tape values as equally plausible.
 const priors=anatomical?Object.fromEntries(all.map(k=>{
  const c=controls[k],local=k.startsWith('measure/measure-bust')||k.startsWith('measure/measure-underbust');
  const frame=k.startsWith('torso/torso-scale'),build=k==='macrodetails-universal/Weight',volume=k==='breast/BreastSize';
  const strength=local?3.5:frame?2.5:build?16.0:volume?10.0:k.startsWith('breast/')?2.0:0;
  return [k,{center:local||frame?c.defaultValue:build&&desiredBuild!==null?desiredBuild:volume&&desiredVolume!==null?desiredVolume:original[k],strength}];
 }).filter(([,p])=>p.strength>0)):{};
 const penaltyKeys=Object.keys(priors);
 const bounds=k=>{const m=controls[k];if(k==='macrodetails-universal/Weight'){const a=Number.isFinite(buildAnchor)?buildAnchor:original[k];return {min:Math.max(m.min,Math.min(original[k],a-.12)),max:Math.min(m.max,Math.max(original[k],a+.15))};}return m;};
 const evaluate=makeEvaluator(human,bodyIndices,keys);
 function residuals(m){return [...keys.map(k=>(m[k]-goals[k])*(k==='breast-projection'?3:2.5)),...penaltyKeys.map(k=>(controls[k].getValue()-priors[k].center)*priors[k].strength)];}
 let measured=evaluate(),score=0;
 function loss(){measured=evaluate();return residuals(measured).reduce((s,r)=>s+r*r,0);}
 if(desiredVolume!==null&&dedicated.includes('breast/BreastSize'))controls['breast/BreastSize'].setValue(desiredVolume);
 score=loss();
 const done=()=>keys.every(k=>Math.abs(measured[k]-goals[k])<=fitTolerance)&&!anatomical;
 function coordinate(k){
  const m=controls[k],initial=m.getValue(),{min,max}=bounds(k);
  let best=initial,bestScore=score;
  const test=v=>{
   m.setValue(v);const s=loss();
   if(s<bestScore-1e-9){bestScore=s;best=v;}
   return s;
  };
  // Bracket the best interval with a coarse grid (including the current shape).
  const grid=[...new Set([...Array.from({length:5},(_,i)=>min+(max-min)*i/4),initial])].sort((a,b)=>a-b);
  for(const v of grid)test(v);
  const idx=grid.indexOf(best);
  let lo=grid[Math.max(0,idx-1)],hi=grid[Math.min(grid.length-1,idx+1)];
  // Ternary refinement of the local smooth minimum. Keep the best observed sample.
  for(let i=0;i<14;i++){
   const a=lo+(hi-lo)/3,b=hi-(hi-lo)/3;
   if(test(a)<test(b))hi=b;else lo=a;
  }
  test((lo+hi)/2);m.setValue(best);score=loss();
 }
 // Simultaneous damped least-squares step: chest morphs often affect both
 // circumferences, so a coordinated change can improve a fit that no single
 // slider can improve on its own.
 function joint(list){
  if(list.length<2||keys.length<2)return;
  const values=list.map(k=>controls[k].getValue()),baseline=evaluate();
  const residual=residuals(baseline).map(v=>-v),before=score;
  const jac=list.map((k,j)=>{
   const m=controls[k],v=values[j],{min,max}=bounds(k),h=(max-min)*0.01;
   const lo=Math.max(min,v-h),hi=Math.min(max,v+h);
   m.setValue(lo);const a=residuals(evaluate());m.setValue(hi);const b=residuals(evaluate());m.setValue(v);evaluate();
   return a.map((_,i)=>(b[i]-a[i])/(hi-lo));
  });
  let active=list.map((_,j)=>j),delta=[];
  // Project out directions that are already blocked by a bound.
  for(let attempt=0;attempt<list.length;attempt++){
   const n=residual.length,A=Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>active.reduce((sum,c)=>sum+jac[c][i]*jac[c][j],0)+(i===j?0.1:0)));
   for(let i=0;i<n;i++)A[i].push(residual[i]);
   for(let i=0;i<n;i++){
    let p=i;for(let j=i+1;j<n;j++)if(Math.abs(A[j][i])>Math.abs(A[p][i]))p=j;
    [A[p],A[i]]=[A[i],A[p]];const d=A[i][i];for(let j=i;j<=n;j++)A[i][j]/=d;
    for(let r=0;r<n;r++)if(r!==i){const f=A[r][i];for(let j=i;j<=n;j++)A[r][j]-=f*A[i][j];}
   }
   delta=list.map((_,j)=>active.includes(j)?jac[j].reduce((s,v,i)=>s+v*A[i][n],0):0);
   const next=active.filter(j=>!(values[j]<=bounds(list[j]).min+1e-5&&delta[j]<0)&&!(values[j]>=bounds(list[j]).max-1e-5&&delta[j]>0));
   if(next.length===active.length||!next.length)break;
   active=next;
  }
  let best=values,bestScore=before;
  for(const scale of [1,.5,.25,.1]){
   const candidate=values.map((v,j)=>Math.max(bounds(list[j]).min,Math.min(bounds(list[j]).max,v+scale*delta[j])));
   candidate.forEach((v,j)=>controls[list[j]].setValue(v));const s=loss();
   if(s<bestScore){best=candidate;bestScore=s;}
  }
  best.forEach((v,j)=>controls[list[j]].setValue(v));score=loss();
 }
 function sweep(list,limit){
  for(let i=0;i<limit&&!done();i++){
   const before=score;
   joint(list);
   for(const k of list){if(done())break;coordinate(k);}
   if(before-score<1e-5)break;
  }
 }
 try{
  sweep(dedicated,16);
  if(helper.length&&keys.some(k=>Math.abs(measured[k]-goals[k])>fitTolerance))sweep([...helper,...dedicated],10);
  const changed=all.filter(k=>Math.abs(controls[k].getValue()-original[k])>1e-5);
  return {measured:evaluate(),shapeMiss:anatomical&&Math.abs(measured['breast-projection']-goals['breast-projection'])>0.2,shapeTarget:goals['breast-projection'],bandMiss:anatomical&&hasBust&&!hasBand&&Math.abs(measured['underbust-circ']-goals['underbust-circ'])>fitTolerance,desiredVolume,changed,previous:Object.fromEntries(changed.map(k=>[k,original[k]]))};
 }catch(e){
  for(const k of all)controls[k].setValue(original[k]);
  throw e;
 }
}
