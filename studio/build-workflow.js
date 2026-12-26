/* Guided order is a suggested editing sequence, not an automatic solver. */
export const steps=[
 {name:'Foundation',description:'Start with the base gender, age, ancestry, height and overall proportions. These can change every later measurement.',watch:['height','bust-circ','underbust-circ','waist-circ','hips-circ']},
 {name:'Body frame',description:'Set the torso and rib cage, pelvis, shoulders and limb lengths before adjusting local fullness. Check underbust before breast size.',watch:['height','underbust-circ','frontchest-dist','shoulder-dist','hips-circ','upperleg-height','lowerleg-height']},
 {name:'Body composition',description:'Set overall weight and muscle, then regional muscle and body mass. Recheck the frame after large changes.',watch:['underbust-circ','waist-circ','hips-circ','upperarm-circ','thigh-circ']},
 {name:'Regional refinement',description:'Refine bust, waist, buttocks, neck and individual contours. Breast fullness follows rib cage and overall build; measure the resulting bust and underbust rather than forcing a size.',watch:['bust-circ','underbust-circ','waist-circ','hips-circ','neck-circ']},
 {name:'Face & details',description:'Refine the head, facial features, hands, feet and remaining detail sliders. Earlier steps remain editable.',watch:['neck-height','wrist-circ','ankle-circ']},
 {name:'Appearance',description:'Set skin, hair, and surface details. These do not change the body measurements.',watch:[]},
 {name:'Layer assembly',description:'Add garments, then order clothing from skin outward. Adjust offsets and local clearances where layers intersect.',watch:[]},
 {name:'Export',description:'Save your editable project and back up imported assets. Export the fitted character as a textured GLB, with the optional native rig.',watch:[]}
];
export function stepFor(d){
 const k=d.mod.toLowerCase(),g=d.group.toLowerCase();
 if(k.startsWith('macrodetails')){
  if(/weight|muscle/.test(k))return 2;
  return 0;
 }
 if(k.startsWith('back/'))return 3;
 if(k.startsWith('measure/')){
  if(/measure-bust|measure-waist(?:-|$)|measure-hips|neckcirc|wrist|ankle|thighcirc|calf|kneecirc|upperarm(?!lenght|length)/.test(k)&&!/underbust/.test(k))return 3;
  return 1;
 }
 if(/breast|buttocks|stomach|pelvis-tone|bulge|hip-waist/.test(k))return 3;
 if(/muscle|skinny\|fat/.test(k)&&d.category!=='Face')return 2;
 if(/torso-|hip-|legs-|leg-genu/.test(k)||/(upper|lower)(arm|leg)-scale-vert/.test(k))return 1;
 if(k.startsWith('neck/'))return 3;
 if(d.category==='Torso'||d.category==='Gender')return 3;
 if(d.category==='Arms and Legs'&&!/hand|foot/.test(k))return 3;
 return 4;
}
export function stepOrder(d){
 const k=d.mod.toLowerCase();
 if(k.startsWith('macrodetails/'))return /gender/.test(k)?0:/age/.test(k)?1:2;
 if(/height\/height/.test(k))return 3;
 if(/proportions/.test(k))return 4;
 if(/weight/.test(k))return 0;
 if(/muscle/.test(k)&&k.startsWith('macrodetails'))return 1;
 if(k.startsWith('torso/'))return 0;
 if(k.startsWith('hip/'))return 1;
 if(k.startsWith('measure/'))return 9;
 if(/breastsize/.test(k))return 0;
 if(/breastfirmness/.test(k))return 1;
 if(k.startsWith('breast/'))return 2;
 return 5;
}
export function stepEntries(catalog,step){
 return catalog.filter(d=>stepFor(d)===step).sort((a,b)=>stepOrder(a)-stepOrder(b)).map(d=>{
  const k=d.mod.toLowerCase();let group=d.group,label=d.label;
  if(step===1){
   if(k.startsWith('torso/')||/measure-(underbust|frontchest|napetowaist)/.test(k)){group='Rib cage & torso';if(/torso-scale-depth/.test(k))label='Torso depth';if(/torso-scale-horiz/.test(k))label='Torso width';if(/torso-scale-vert/.test(k))label='Torso length';}
   else if(k.startsWith('hip/')||/measure-waisttohip/.test(k))group='Pelvis & hip frame';
   else if(/measure-shoulder/.test(k))group='Shoulders';
  }
  if(step===3&&k.startsWith('back/'))group='Back & shoulders · '+d.group;
  if(step===3&&(/breast/.test(k)||/measure-bust-/.test(k))){group='Breast fullness & shape';if(/breastsize/.test(k))label='Breast fullness';}
  return {...d,category:'guided',group,label};
 });
}
export function measurementDelta(before,after,threshold=.05){
 return Object.keys(after).filter(k=>Number.isFinite(before[k])&&Number.isFinite(after[k])).map(k=>({key:k,delta:after[k]-before[k]})).filter(x=>Math.abs(x.delta)>=threshold).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta));
}
