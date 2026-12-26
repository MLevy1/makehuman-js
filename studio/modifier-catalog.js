import {backControls} from '../src/js/human/back-anatomy.mjs';
import modeling from 'makehuman-data/src/json/sliders/modeling_sliders.json';

const title=s=>String(s).replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
const measurementLabels={
 neckcirc:'Neck circumference',neckheight:'Neck length',upperarm:'Upper arm circumference',upperarmlenght:'Upper arm length',
 lowerarmlenght:'Forearm length',wrist:'Wrist circumference',frontchest:'Front chest width',bust:'Chest / bust circumference',underbust:'Underbust circumference',
 waist:'Waist circumference',napetowaist:'Nape to waist',waisttohip:'Waist to hip',shoulder:'Shoulder length',hips:'Hip circumference',
 upperlegheight:'Upper leg length',thighcirc:'Thigh circumference',lowerlegheight:'Lower leg length',calf:'Calf circumference',
 kneecirc:'Knee circumference',ankle:'Ankle circumference'
};
const categories=['Macro modelling','Face','Torso','Back','Arms and Legs','Gender','dimensions','other'];
const categoryLabels={'Macro modelling':'Body',Face:'Face',Torso:'Torso',Back:'Back & shoulders','Arms and Legs':'Limbs',Gender:'Details',dimensions:'Dimensions',other:'Other'};
const fallbackCategory=group=>group.startsWith('macrodetails')?'Macro modelling':['head','forehead','eyebrows','neck','eyes','nose','mouth','ears','chin','cheek'].includes(group)?'Face':
 ['torso','hip','stomach','buttocks','pelvis'].includes(group)?'Torso':['armslegs','legs'].includes(group)?'Arms and Legs':['breast','genitals'].includes(group)?'Gender':group==='measure'?'dimensions':'other';
const macroEnds={'macrodetails/Gender':['Feminine','Masculine'],'macrodetails/Age':['Younger','Older'],'macrodetails-universal/Muscle':['Less','More'],'macrodetails-universal/Weight':['Lower','Higher'],'macrodetails-height/Height':['Shorter','Taller'],'macrodetails-proportions/BodyProportions':['Less','More']};
function direction(word){return ({decr:'Decrease',incr:'Increase',min:'Less',max:'More',horiz:'Horizontal',vert:'Vertical'})[word]||title(word);}
function fallbackLabel(k){
 const [group,name]=k.split('/');const stem=name.split('|')[0];
 if(group==='measure'){const base=stem.replace(/^measure-/,'').replace(/-decrease$/,'');return measurementLabels[base]||title(base);}
 return title(stem.replace(new RegExp('^'+group+'-'),'').replace(/-(?:decr|incr|less|more|min|max|in|out|up|down|forward|backward)$/,''));
}
// The engine registry is authoritative. The older UI JSON supplies nice
// labels and ordering, but must never decide whether a modifier is accessible.
export function buildModifierCatalog(modifiers){
 const seen=new Set(),entries=[];
 function add(mod,category,group,label){
  const m=modifiers[mod];if(!m||seen.has(mod)||!Number.isFinite(m.min)||!Number.isFinite(m.max)||m.min>=m.max)return;
  seen.add(mod);
  const endpoints=macroEnds[mod]||(m.left&&m.right?[direction(m.leftLabel),direction(m.rightLabel)]:[m.min===0?'None':'Min',m.max===1?'Full':'Max']);
  entries.push({mod,category,group,label:label||fallbackLabel(mod),endpoints});
 }
 for(const category of categories){const data=modeling[category];if(!data)continue;for(const [group,defs] of Object.entries(data.modifiers))for(const d of defs)add(d.mod,category,group,d.label);}
 for(const [key,group,label,lo,hi] of backControls){const mod='back/'+key;add(mod,'Back',group,label);if(seen.has(mod))entries.at(-1).endpoints=[lo,hi];}
 for(const [mod,m] of Object.entries(modifiers)){
  const group=m.groupName||mod.split('/')[0],category=fallbackCategory(group);
  add(mod,category,group==='measure'?'Measurement morphs':title(group),null);
 }
 const backOrder=['Upper back muscles','Lower back','Muscle definition'];
 return entries.sort((a,b)=>categories.indexOf(a.category)-categories.indexOf(b.category)||(a.category==='Back'&&b.category==='Back'?backOrder.indexOf(a.group)-backOrder.indexOf(b.group):0));
}
export function groupModifiers(entries){
 const groups=new Map();
 for(const entry of entries){const key=entry.category+' / '+entry.group;if(!groups.has(key))groups.set(key,{category:entry.category,label:entry.group,entries:[]});groups.get(key).entries.push(entry);}
 return [...groups.values()];
}
export function categoryLabel(category){return categoryLabels[category]||category;}

