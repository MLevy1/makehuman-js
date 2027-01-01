// Identical pose targets are used on native MakeHuman and source animation rigs.
// Directions are expressed in anatomical world axes, +Y up, +Z forward.
// These are controlled rig stress poses, not professionally authored motion.
export const STRESS_POSES=[
 {id:'squat',label:'Deep squat',torso:[25,0],thigh:[[.28,-.35,.88],[.28,-.35,.88]],shin:[[.12,-.85,-.52],[.12,-.85,-.52]],arm:[[.15,-.18,.97],[.15,-.18,.97]],fore:[[.1,.10,.99],[.1,.10,.99]]},
 {id:'high-knee',label:'High knee',thigh:[[.05,.06,.99],[.04,-1,0]],shin:[[.04,-.94,-.34],[.03,-1,0]]},
 {id:'reach',label:'Overhead reach',arm:[[.22,.97,.09],[.22,.97,.09]],fore:[[.11,.99,.05],[.11,.99,.05]]},
 {id:'sit',label:'Sitting',thigh:[[.13,-.08,.99],[.13,-.08,.99]],shin:[[.06,-1,-.05],[.06,-1,-.05]],arm:[[.15,-.95,.16],[.15,-.95,.16]],fore:[[.1,-.1,.99],[.1,-.1,.99]]},
 {id:'twist',label:'Torso twist',torso:[0,48]},
 {id:'bend',label:'Forward bend',torso:[65,0],thigh:[[.06,-1,.1],[.06,-1,.1]],shin:[[.04,-1,-.1],[.04,-1,-.1]],arm:[[.12,-1,.08],[.12,-1,.08]],fore:[[.08,-1,.08],[.08,-1,.08]]}
]
const D=Math.PI/180;
export function stressNames(native){
 const n=native?{hip:'root____head',spine1:'spine05____head',spine2:'spine03____head'}:{hip:'pelvis',spine1:'spine_01',spine2:'spine_02'};
 const pairs=native?{thigh:'upperleg01',shin:'lowerleg01',foot:'foot',toe:'toe2-1',arm:'upperarm01',fore:'lowerarm01',hand:'wrist'}:{thigh:'thigh',shin:'calf',foot:'foot',toe:'ball',arm:'upperarm',fore:'lowerarm',hand:'hand'};
 for(const s of ['L','R'])for(const [key,name] of Object.entries(pairs))n[key+s]=native?name+'.'+s+'____head':name+'_'+s.toLowerCase();
 return n;
}
export function stressSnapshot(bones){return bones.map(b=>({bone:b,q:b.quaternion.clone(),p:b.position.clone()}))}
export function restoreStress(snapshot){for(const {bone,q,p} of snapshot){bone.quaternion.copy(q);bone.position.copy(p)}}
function inverse(q){return q.invert?q.invert():q.inverse()}
export function applyStress(THREE,root,bones,key,intensity=1,native=true,snapshot=null){
 const recipe=STRESS_POSES.find(p=>p.id===key);if(!recipe)throw Error('Unknown stress pose')
 const snap=snapshot||stressSnapshot(bones);restoreStress(snap);root.updateMatrixWorld(true);
 const map=new Map(bones.map(b=>[b.name,b])),names=stressNames(native),joint=k=>map.get(names[k]),V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z),Q=()=>new THREE.Quaternion()
 const pos=k=>joint(k)?.getWorldPosition(V()),world=b=>b.getWorldQuaternion(Q()),update=()=>root.updateMatrixWorld(true)
 const hip=joint('hip');if(!hip||!joint('thighL')||!joint('shinL')||!joint('footL')||!joint('armL'))throw Error('Required humanoid joints missing')
 const floor=Math.min(...['footL','footR'].map(k=>pos(k)?.y??Infinity)),footQ=new Map(['L','R'].map(s=>[s,joint('foot'+s)?world(joint('foot'+s)):null]));
 const amount=Math.max(0,Math.min(1,intensity));
 function setWorld(b,q){if(!b)return;const parent=b.parent?world(b.parent):Q();b.quaternion.copy(inverse(parent).multiply(q)).normalize();update()}
 function turn(k,axis,angle){const b=joint(k);if(b)setWorld(b,Q().setFromAxisAngle(axis,angle*D*amount).multiply(world(b)))}
 function aim(from,to,direction){const b=joint(from),child=joint(to);if(!b||!child)return;
  const dir=pos(to).sub(pos(from));if(dir.lengthSq()<1e-10)return;dir.normalize();
  const target=V(...direction).normalize(),delta=Q().setFromUnitVectors(dir,target),q=Q();q.slerp(delta,amount);
  setWorld(b,q.multiply(world(b)));
 }
 if(recipe.torso){for(const k of ['spine1','spine2']){turn(k,V(1,0,0),recipe.torso[0]/2);turn(k,V(0,1,0),recipe.torso[1]/2)}}
 for(const [i,s] of ['L','R'].entries()){
  const sign=pos('thigh'+s)?.x>=pos('hip').x?1:-1;
  const side=d=>[d[0]*sign,d[1],d[2]];
  aim('thigh'+s,'shin'+s,side(recipe.thigh?.[i]||[.04,-1,.02]));
  aim('shin'+s,'foot'+s,side(recipe.shin?.[i]||[.03,-1,-.02]));
  if(footQ.get(s))setWorld(joint('foot'+s),world(joint('foot'+s)).slerp(footQ.get(s),amount));
  aim('arm'+s,'fore'+s,side(recipe.arm?.[i]||[.14,-1,-.04]));
  aim('fore'+s,'hand'+s,side(recipe.fore?.[i]||[.09,-1,.13]));
 }
 // Keep the lower ankle at its neutral height. This is a stress pose, not IK contact locking.
 const current=Math.min(...['footL','footR'].map(k=>pos(k)?.y??Infinity));
 if(Number.isFinite(floor-current)&&hip.parent){const destination=hip.getWorldPosition(V()).add(V(0,floor-current,0));hip.position.copy(hip.parent.worldToLocal(destination));update()}
 return snap.filter(({bone,q,p})=>Math.abs(bone.quaternion.dot(q))<.9999999||bone.position.distanceToSquared(p)>1e-10).map(({bone,q,p})=>({name:bone.name,restQ:q.toArray(),q:bone.quaternion.toArray(),restP:p.toArray(),p:bone.position.toArray()}));
}
export function stressClips(THREE,root,bones,native=true){
 const snap=stressSnapshot(bones);try{return STRESS_POSES.map(({id,label})=>({id,label,tracks:applyStress(THREE,root,bones,id,1,native,snap)}))}finally{restoreStress(snap);root.updateMatrixWorld(true)}
}
