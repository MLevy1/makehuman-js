// Fictional character-design estimates, never clinical body composition.
// Fat-free density includes bone, organs, water and muscle, not muscle alone.
// Two-compartment density constants: https://pmc.ncbi.nlm.nih.gov/articles/PMC6366261/
// Age-related lean density: rounded anchors from Lohman and Wells, see
// https://pmc.ncbi.nlm.nih.gov/articles/PMC3703366/ and README.
// RFM (adult waist/height evidence only): https://doi.org/10.1038/s41598-018-29362-1
const FAT_DENSITY=0.9007;
const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x));
const lerp=(a,b,t)=>a+(b-a)*t;
const factor=(n)=>Number.isFinite(n)?clamp(n):.5;
const positive=n=>Number.isFinite(n)&&n>0;

// Rounded, sex-interpolated developmental lean-tissue density anchors.
// No individualized claims about bone density or later-life hydration.
const LEAN_DENSITY=[
 [1,1.069,1.068],[5,1.084,1.083],[10,1.092,1.090],
 [15,1.100,1.094],[20,1.100,1.100]
];
export function leanDensity(age,gender){
 const at=row=>lerp(row[1],row[2],factor(gender));
 if(age<=LEAN_DENSITY[0][0])return at(LEAN_DENSITY[0]);
 for(let i=1;i<LEAN_DENSITY.length;i++){
  const prev=LEAN_DENSITY[i-1],next=LEAN_DENSITY[i];
  if(age<=next[0])return lerp(at(prev),at(next),(age-prev[0])/(next[0]-prev[0]));
 }
 return at(LEAN_DENSITY.at(-1));
}
// An explicit allowlist: region weights are deliberately modest and sum
// over both sides. Morphs are proxies, not measured tissue fractions.
// No generic circumference, scale, breast shape, firmness or tone controls.
const REGIONAL=[
 ['head/head-skinny|fat',.002],
 ['torso/torso-muscle-dorsi-decr|incr',-.006],
 ['torso/torso-muscle-pectoral-decr|incr',-.006],
 ['back/trapezius-volume',-.002],
 ['back/lat-volume',-.003],
 ['back/rhomboid-volume',-.002],
 ['back/erector-volume',-.002],
];
for(const side of ['l','r']){
 const add=(part,key,weight)=>REGIONAL.push(['armslegs/'+side+'-'+part+'-'+key,weight]);
 for(const [part,w] of [['lowerarm',.002],['upperarm',.004],['lowerleg',.005],['upperleg',.009]]){
  add(part,'skinny|fat',w);add(part,'muscle-decr|incr',-w);
 }
 add('upperarm','shoulder-muscle-decr|incr',-.003);
}
function signedModifier(mod){
 if(!mod||typeof mod.getValue!=='function')return 0;
 const {min,max,defaultValue}=mod,v=mod.getValue();
 if(!Number.isFinite(v)||!Number.isFinite(min)||!Number.isFinite(max)||!(max>min))return 0;
 const base=Number.isFinite(defaultValue)?clamp(defaultValue,min,max):clamp(0,min,max);
 const delta=clamp(v,min,max)-base;
 const span=delta>=0?max-base:base-min;
 return span>0?clamp(delta/span,-1,1):0;
}
export function regionalComposition(modifiers={}){
 const children=modifiers.children||modifiers;
 let shift=0;
 for(const [id,weight] of REGIONAL)shift+=weight*signedModifier(children[id]);
 return clamp(shift,-.08,.08);
}
// Fractions are mass fractions: V=M*f/rhoFat+M*(1-f)/rhoLean.
// Use harmonic, not arithmetic, density. Excludes attachment volume.
export function mixtureDensity(fatFraction,lean){
 if(!Number.isFinite(fatFraction)||fatFraction<0||fatFraction>1||!positive(lean))return NaN;
 return 1/(fatFraction/FAT_DENSITY+(1-fatFraction)/lean);
}

export function estimateProfile(factors, measurements={},modifiers={}){
 const age=factors.getAgeYears(),gender=factor(factors.getGender());
 const adult=Number.isFinite(age)&&age>=20;
 const volume=measurements.volumeLiters,height=measurements.height,waist=measurements['waist-circ'];
 if(!Number.isFinite(age))return {age,weight:NaN,bodyFat:NaN,adult,volume,density:NaN};
 const muscle=2*factor(factors.getMuscle?.())-1,weightMorph=2*factor(factors.getWeight?.())-1;
 // A heuristic composition prior, not a direct mapping of slider values.
 // Young shapes use an internal neutral prior solely to estimate density;
 // the UI does not claim a child body-fat reading. Smooth age transitions.
 const maturity=clamp((age-5)/15);
 const base=lerp(.24,lerp(.28,.19,gender),maturity);
 const responsiveness=lerp(.45,1,maturity);
 const prior=base+responsiveness*(.24*weightMorph-.14*muscle);
 const regional=responsiveness*regionalComposition(modifiers);
 // Adult waist-to-height evidence tempers the morph prior. Gradual onset
 // avoids an artificial density jump when the age morph passes 20.
 let waistEvidence=NaN;
 if(adult&&positive(height)&&positive(waist)){
  const rfm=(64-20*height/waist+12*(1-gender))/100;
  if(rfm>0&&rfm<1)waistEvidence=rfm;
 }
 const evidenceWeight=Number.isFinite(waistEvidence)?.4*clamp((age-20)/5):0;
 const blended=evidenceWeight?lerp(prior+regional,waistEvidence,evidenceWeight):prior+regional;
 // Prevent extreme stylized morph combinations from implying pure fat/lean.
 // Internal numerical bounds, NOT recommended or healthy body-fat ranges.
 const fraction=clamp(blended,.035,.70);
 const density=mixtureDensity(fraction,leanDensity(age,gender));
 const weight=positive(volume)?volume*density:NaN;
 const bodyFat=adult&&positive(weight)?100*fraction:NaN;
 return {age,weight,bodyFat,adult,volume,density};
}
export function profileDisplay(key,profile,alternate=false){
 const n=profile[key];
 if(!Number.isFinite(n))return alternate?'':'—';
 if(key==='age')return alternate?'':Math.round(n)+' yr';
 if(key==='weight')return alternate?(n<10?(n/0.45359237).toFixed(1):Math.round(n/0.45359237))+' lb':(n<10?n.toFixed(1):Math.round(n))+' kg';
 if(key==='bodyFat')return alternate?'':'~'+Math.round(n)+'%';
 return '—';
}
export function profileNote(profile){
 const measured=positive(profile.volume)&&positive(profile.density)?'Body volume '+profile.volume.toFixed(1)+' L · modeled density '+profile.density.toFixed(3)+' kg/L. ':'';
 return measured+'Weight combines unposed body volume with age, weight and muscle morphs, explicit regional fat/muscle controls and adult waist evidence. Clothing/hair excluded. '+(profile.adult===false?'Body-fat readout is adult-only. ':'Body fat and weight use the same modeled composition. ')+'Illustrative estimates; tissue composition and internal air spaces are not measured.';
}
