// Facial pose weights are deliberately independent of body morphs and rest rig.
// Unit quaternions are converted from the CC0 MakeHuman face pose unit BVH.
export const presets={
 Neutral:{},
 Smile:{MouthLeftPullUp:.65,MouthRightPullUp:.65,LeftCheekUp:.35,RightCheekUp:.35},
 Grin:{MouthLeftPullUp:.85,MouthRightPullUp:.85,MouthLeftPullSide:.35,MouthRightPullSide:.35,JawDrop:.22,LeftCheekUp:.4,RightCheekUp:.4},
 Sad:{MouthLeftPullDown:.55,MouthRightPullDown:.55,LeftInnerBrowUp:.65,RightInnerBrowUp:.65},
 Anger:{LeftBrowDown:.7,RightBrowDown:.7,NoseWrinkler:.35,LeftLowerLidUp:.4,RightLowerLidUp:.4,UpperLipUp:.25},
 Surprise:{LeftInnerBrowUp:.8,RightInnerBrowUp:.8,LeftOuterBrowUp:.7,RightOuterBrowUp:.7,LeftUpperLidOpen:.5,RightUpperLidOpen:.5,JawDrop:.6},
 Disgust:{NoseWrinkler:.65,UpperLipUp:.45,LeftBrowDown:.3,RightBrowDown:.3},
 Skeptical:{LeftOuterBrowUp:.65,RightBrowDown:.3,MouthLeftPullSide:.25},
 Blink:{LeftUpperLidClosed:1,RightUpperLidClosed:1},
 'Left wink':{LeftUpperLidClosed:1,LeftCheekUp:.25},
 'Right wink':{RightUpperLidClosed:1,RightCheekUp:.25}
};
export function weights(raw,units){
 const out={};if(!raw||typeof raw!=='object')return out;
 for(const k of Object.keys(units)){const v=raw[k];if(typeof v==='number'&&Number.isFinite(v)&&v>0)out[k]=Math.min(1,v);}
 return out;
}
export function scaledPreset(name,strength,units){
 const factor=Math.max(0,Math.min(1,Number(strength)||0));
 return weights(Object.fromEntries(Object.entries(presets[name]||{}).map(([k,v])=>[k,v*factor])),units);
}
export function paired(name,units){
 const other=name.startsWith('Left')?'Right'+name.slice(4):name.startsWith('Right')?'Left'+name.slice(5):name.startsWith('MouthLeft')?'MouthRight'+name.slice(9):name.startsWith('MouthRight')?'MouthLeft'+name.slice(10):'';
 return Object.hasOwn(units,other)?other:null;
}
export function setWeight(state,name,value,linked,units){
 const next={...state,[name]:value};const pair=linked&&paired(name,units);if(pair)next[pair]=value;return weights(next,units);
}
// Convert shortest-arc unit quaternion to a rotation vector, then sum scaled
// contributions. This is order independent and avoids Euler-axis discontinuities.
export function rotations(raw,units){
 const sums=new Map();
 for(const [name,v] of Object.entries(weights(raw,units))){
  for(const [bone,q] of Object.entries(units[name])){
   const len=Math.hypot(q[0],q[1],q[2]);if(len<1e-9)continue;
   const angle=2*Math.atan2(len,q[3]),f=angle*v/len;
   const a=sums.get(bone)||[0,0,0];for(let i=0;i<3;i++)a[i]+=q[i]*f;sums.set(bone,a);
  }
 }
 const out={};
 for(const [bone,a] of sums){
  const len=Math.hypot(...a);if(len<1e-8)continue;
  const angle=Math.min(len,Math.PI*.48),scale=Math.sin(angle/2)/len;
  out[bone]=[...a.map(x=>x*scale),Math.cos(angle/2)];
 }
 return out;
}
export function multiplyQuaternion(a,b){
 const [x,y,z,w]=a,[i,j,k,l]=b;
 const q=[w*i+x*l+y*k-z*j,w*j-x*k+y*l+z*i,w*k+x*j-y*i+z*l,w*l-x*i-y*j-z*k],n=Math.hypot(...q);
 return q.map(v=>v/n);
}
export class FaceExpressionRig{
 constructor(skeleton){this.bones=new Map(skeleton.bones.map(b=>[b.name,b]));this.original=new Map();}
 clear(){for(const [b,q] of this.original)b.quaternion.copy(q);this.original.clear();}
 apply(state,units){
  this.clear();
  for(const [name,q] of Object.entries(rotations(state,units))){
   const b=this.bones.get(name);if(!b)continue;
   this.original.set(b,b.quaternion.clone());
   b.quaternion.multiply(b.quaternion.clone().set(...q)).normalize();
  }
 }
}
export function expressionGroup(name){
 if(/Brow/.test(name))return 'Brows';
 if(/Lid|Eye/.test(name))return 'Eyes & eyelids';
 if(/Cheek|Nose|Nasolabial/.test(name))return 'Cheeks & nose';
 if(/Jaw|Chin/.test(name))return 'Jaw & chin';
 if(/Tongue/.test(name))return 'Tongue';
 return 'Mouth & lips';
}
