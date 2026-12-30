// Neutral surface geometry. All measurement keys return centimeters.
// Apex landmarks are the same fixed topology as the bust tape.
import {chestSection,tapeContour,contourLength} from './chest-section.js';
export const chestMetrics=[
 ['bust-circ','Bust circumference'],['underbust-circ','Underbust'],
 ['bust-difference','Bust minus underbust'],['frontchest-dist','Front chest width'],
 ['apex-separation','Apex separation'],['apex-height-left','Left apex to underbust'],
 ['apex-height-right','Right apex to underbust'],
 ['projection-left','Left projection relative to underbust'],
 ['projection-right','Right projection relative to underbust']
];
export const rangeKeys=['bust-circ','underbust-circ','bust-difference','frontchest-dist','apex-separation','apex-height-left','apex-height-right','projection-left','projection-right'];
const point=v=>[v.x,v.y,v.z];
export function anteriorAtX(contour,x){
 if(!contour)return NaN;
 let front=-Infinity;
 const h=contour.points;
 for(let i=0;i<h.length;i++){
  const [ax,az]=h[i],[bx,bz]=h[(i+1)%h.length];
  if(x<Math.min(ax,bx)-1e-8||x>Math.max(ax,bx)+1e-8)continue;
  if(Math.abs(bx-ax)<1e-8){front=Math.max(front,az,bz);continue;}
  front=Math.max(front,az+(x-ax)/(bx-ax)*(bz-az));
 }
 return Number.isFinite(front)?front:NaN;
}
export function chestGeometry(vertices,geometry){
 const coord=(i,a)=>a===0?vertices[i].x:a===1?vertices[i].y:vertices[i].z;
 const sec=chestSection(geometry),bust=tapeContour(sec,'bust-circ',coord),under=tapeContour(sec,'underbust-circ',coord);
 const l=vertices[8471],r=vertices[1799],fl=vertices[8125],fr=vertices[1437];
 const values={'bust-circ':10*contourLength(bust),'underbust-circ':10*contourLength(under),'frontchest-dist':10*Math.hypot(fl.x-fr.x,fl.y-fr.y,fl.z-fr.z),'apex-separation':10*Math.abs(l.x-r.x)};
 values['bust-difference']=values['bust-circ']-values['underbust-circ'];
 const lines=[];
 for(const [c,color] of [[bust,0x5ce5c5],[under,0xe4af64]])if(c)lines.push({color,points:[...c.points,c.points[0]].map(([x,z])=>[x,c.y,z])});
 lines.push({color:0x80baff,points:[point(l),point(r)]});
 for(const [side,v] of [['left',l],['right',r]]){
  const z=anteriorAtX(under,v.x);
  values['apex-height-'+side]=under?10*(v.y-under.y):NaN;
  values['projection-'+side]=10*(v.z-z);
  if(Number.isFinite(z)){
   lines.push({color:0xd7afff,points:[[v.x,v.y,z],point(v)]});
   lines.push({color:0x80baff,points:[[v.x,under.y,z],[v.x,v.y,z]]});
  }
 }
 return {values,lines};
}
export const chestStages=[
 {name:'1. Rib cage',description:'Frame first. Torso dimensions and the underbust morph affect the whole chest.',keys:[
 ['torso/torso-scale-horiz-decr|incr','Torso width'],['torso/torso-scale-depth-decr|incr','Torso depth'],['torso/torso-scale-vert-decr|incr','Torso length'],['torso/torso-vshape-less|more','Torso taper'],['measure/measure-underbust-decrease|increase','Underbust morph'],['measure/measure-frontchest-decrease|increase','Front chest width morph']]},
 {name:'2. Chest composition',description:'These affect overall build or rib-cage contour, not just breasts.',keys:[
 ['macrodetails-universal/Weight','Overall weight'],['macrodetails-universal/Muscle','Overall muscle'],['torso/torso-muscle-pectoral-decr|incr','Pectoral muscle'],['torso/torso-muscle-dorsi-decr|incr','Back muscle']]},
 {name:'3. Fullness',description:'Use breast size first. The circumference morph can also change the surrounding chest.',keys:[
 ['breast/BreastSize','Breast size'],['measure/measure-bust-decrease|increase','Bust circumference morph']]},
 {name:'4. Shape and position',description:'Refine shape and distribution while watching the measured result.',keys:[
 ['breast/BreastFirmness','Firmness'],['breast/breast-dist-min|max','Separation'],['breast/breast-trans-vert-down|up','Vertical position'],['breast/breast-point-min|max','Pointiness'],['breast/breast-volume-vert-up|down','Vertical volume distribution']]},
 {name:'5. Fine details',description:'Local surface shape.',keys:[
 ['breast/nipple-size-min|max','Nipple size'],['breast/nipple-point-in|out','Nipple point']]}
];
export function chestEntries(catalog,stage){
 const map=new Map(catalog.map(d=>[d.mod.toLowerCase(),d]));
 return stage.keys.flatMap(([id,label])=>{const d=map.get(id.toLowerCase());return d?[{...d,label}]:[];});
}
// Five evenly spaced samples plus current value. Not a global solution or
// a guarantee that an unsampled nonmonotonic extremum cannot exist.
export function sampleSliderRange({min,max,current,read,apply,restore,keys=rangeKeys}){
 const values=[...new Set([min,min+(max-min)*.25,min+(max-min)*.5,min+(max-min)*.75,max,current])].filter(Number.isFinite).sort((a,b)=>a-b);
 const bounds={};
 try{
  for(const v of values){
   apply(v);const data=read();
   for(const k of keys){const n=data[k];if(!Number.isFinite(n))continue;const pair=bounds[k]??[n,n];pair[0]=Math.min(pair[0],n);pair[1]=Math.max(pair[1],n);bounds[k]=pair;}
  }
 }finally{restore();}
 return bounds;
}
