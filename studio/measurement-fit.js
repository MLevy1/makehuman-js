// Fit the original MakeHuman modifiers within their own supported ranges.
import {paths} from './measurements.js';
import {chestSection,chestKeys,tapeLength} from './chest-section.js';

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
 const section=keys.some(k=>chestKeys.has(k))?chestSection(human.mesh.geometry):null;
 const landmarkPath=k=>chestKeys.has(k)?[...section.indices,...paths[k]]:k==='breast-projection'?[8471,1799,1892]:k==='height'?bodyIndices:paths[k];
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
   if(chestKeys.has(key)){
    length=tapeLength(section,key,(i,a)=>positions[offsets.get(i)+a]);
    if(!Number.isFinite(length)){const ring=paths[key].map(i=>offsets.get(i));for(let i=1;i<ring.length;i++)length=(i===1?0:length)+dist(ring[i-1],ring[i]);if(ring[0]!==ring.at(-1))length+=dist(ring.at(-1),ring[0]);}
   }else if(key==='breast-projection'){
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
 const volume='breast/BreastSize', bandKey=modifierFor('underbust-circ'), bustKey=modifierFor('bust-circ'), weightKey='macrodetails-universal/Weight';
 const oldChest=anatomical?makeEvaluator(human,bodyIndices,['bust-circ','underbust-circ','breast-projection'])():null;
 if(anatomical&&hasBust&&!hasBand)goals={...goals,'underbust-circ':oldChest['underbust-circ']};
 const keys=Object.keys(goals);
 const primary=keys.filter(k=>!anatomical||!['bust-circ','underbust-circ'].includes(k)).map(modifierFor);
 const frame=anatomical?[bandKey,...(hasBust&&!keepFullness?[bustKey]:[]),...(allowTorso?torsoHelpers.slice(0,2):[]),...(allowBuild&&allowTorso?[weightKey]:[])]:[];
 if(anatomical)primary.push(...frame,...(hasBust&&!keepFullness?[volume]:[]));
 const dedicated=[...new Set(primary)].filter(k=>controls[k]);
 const helper=!anatomical&&allowTorso&&chest?torsoHelpers.slice(0,2).filter(k=>controls[k]):[];
 const all=[...new Set([...dedicated,...helper,...(anatomical&&hasBust&&!keepFullness?[bustKey]:[])])];
 const original=Object.fromEntries(all.map(k=>[k,controls[k].getValue()]));
 const weightAnchor=Number.isFinite(buildAnchor)?buildAnchor:original[weightKey];
 const desiredBuild=anatomical&&allowBuild?Math.max(weightAnchor-.12,Math.min(weightAnchor+.15,original[weightKey]+((goals['underbust-circ']??oldChest['underbust-circ'])-oldChest['underbust-circ'])/115)):weightAnchor;
 const priors=anatomical?Object.fromEntries(frame.map(k=>{
  const c=controls[k],strength=k===bandKey?6:k===bustKey?8:k===weightKey?25:4;
  return [k,{center:k===weightKey?desiredBuild:c.defaultValue,strength}];
 })): {};
 const penaltyKeys=Object.keys(priors);
 const bounds=k=>{const m=controls[k];if(k===weightKey){return {min:Math.max(m.min,Math.min(original[k],weightAnchor-.12)),max:Math.min(m.max,Math.max(original[k],weightAnchor+.15))};}return m;};
 const evaluate=makeEvaluator(human,bodyIndices,keys);
 let activeKeys=keys, activePenalties=penaltyKeys;
 function residuals(m){return [...activeKeys.map(k=>(m[k]-goals[k])*5),...activePenalties.map(k=>(controls[k].getValue()-priors[k].center)*priors[k].strength)];}
 let measured=evaluate(),score=0;
 function loss(){measured=evaluate();return residuals(measured).reduce((s,r)=>s+r*r,0);}

 score=loss();
 const done=()=>!anatomical&&keys.every(k=>Math.abs(measured[k]-goals[k])<=fitTolerance);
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
  if(list.length<2||activeKeys.length+activePenalties.length<2)return;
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
  if(anatomical){
   const other=dedicated.filter(k=>!frame.includes(k)&&k!==volume);
   if(other.length){activeKeys=keys.filter(k=>!['bust-circ','underbust-circ'].includes(k));activePenalties=[];score=loss();sweep(other,8);}
   if(hasBust&&!keepFullness){
    // A cup difference is not a volume measurement; this is a shape-design
    // calibration only. Establish native breast fullness first, then fit the
    // underlying frame around it. Keep the native morph responsible for fine fit.
    const difference=(goals['bust-circ']-goals['underbust-circ'])/2.54;
    const preferred=Math.max(.05,Math.min(.90,.10+.11*difference));
    controls[volume].setValue(preferred);
    controls[bustKey].setValue(controls[bustKey].defaultValue);
    activeKeys=['underbust-circ','bust-circ'];activePenalties=penaltyKeys;score=loss();
    sweep(frame,10);
    // Permit only a small change to the chosen native fullness, and only
    // when both tape measurements benefit. Never flatten it to chase a number.
    const old=controls[volume].getValue(),baselineScore=score;
    let best=old,bestScore=baselineScore;
    for(const d of [-.04,-.02,.02,.04]){const v=Math.max(0,Math.min(1,preferred+d));controls[volume].setValue(v);const value=loss();if(value<bestScore){best=v;bestScore=value;}}
    controls[volume].setValue(best);score=loss();sweep(frame,5);
   }else{
    activeKeys=['underbust-circ'];activePenalties=penaltyKeys;score=loss();sweep(frame,10);
   }
  }else{
   sweep(dedicated,16);
   if(helper.length&&keys.some(k=>Math.abs(measured[k]-goals[k])>fitTolerance))sweep([...helper,...dedicated],10);
  }
  const changed=all.filter(k=>Math.abs(controls[k].getValue()-original[k])>1e-5);
  const frameExtreme=anatomical&&frame.some(k=>k!==weightKey&&Math.abs(controls[k].getValue())>=.9);
  return {measured:evaluate(),frameExtreme,shapeMiss:anatomical&&hasBust&&!keepFullness&&Math.abs(evaluate()['bust-circ']-goals['bust-circ'])>fitTolerance,bandMiss:anatomical&&hasBust&&!hasBand&&Math.abs(evaluate()['underbust-circ']-goals['underbust-circ'])>fitTolerance,changed,previous:Object.fromEntries(changed.map(k=>[k,original[k]]))};
 }catch(e){
  for(const k of all)controls[k].setValue(original[k]);
  throw e;
 }
}
