export const DURATION=10,FPS=30;
export const defaults=Object.freeze({quality:'sd',height:162,heading:0,offset:0,speed:1.05,rate:1,shot:'follow',angle:'front',light:'soft',materialMode:'original',skinRoughness:.58,hairRoughness:.52,skinScatter:.6,skinVariation:1,hairAnisotropy:.5,hairDirection:0,materialRoles:{},shake:24,exposure:1,idle:'',walk:'',notes:'',review:{}});
export const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
export const smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x);};
export function settings(input={}){
 const s={...defaults};for(const [key,values] of Object.entries({quality:['clean','sd'],shot:['follow','fixed','portrait','detail'],angle:['front','side','back'],light:['studio','soft','sun'],materialMode:['original','corrected','enhanced']}))if(values.includes(input[key]))s[key]=input[key];
 for(const [key,[min,max]] of Object.entries({height:[100,230],heading:[-180,180],offset:[-25,25],speed:[.3,1.8],rate:[.6,1.5],shake:[0,100],exposure:[.6,1.5],skinRoughness:[.25,.95],hairRoughness:[.25,.95],skinScatter:[0,1.5],skinVariation:[0,1.5],hairAnisotropy:[0,.9],hairDirection:[0,180]}))if(Number.isFinite(input[key]))s[key]=clamp(input[key],min,max);
 for(const k of ['idle','walk','notes'])if(typeof input[k]==='string')s[k]=input[k].slice(0,k==='notes'?2000:250);
 s.materialRoles=Object.fromEntries(Object.entries(input.materialRoles&&typeof input.materialRoles==='object'?input.materialRoles:{}).filter(([k,v])=>k.length<=1000&&['skin','hair','keep'].includes(v)).slice(-400));
 s.review=input.review&&typeof input.review==='object'?{...input.review}:{};
 return s;
}
export function dimensions(quality){return quality==='clean'?[1280,960]:[640,480];}
export function chooseClips(names){
 const pick=pattern=>names.find(n=>pattern.test(n))||'';
 return {idle:pick(/idle|stand|breath|rest/i),walk:pick(/walk|stroll/i)};
}
// Analytic travel curve, easing into/out of a walk and gently turning.
// Integrated smoothstep ramp keeps root speed and blend approximately matched.
const integral=x=>{x=clamp(x,0,1);return x*x*x-.5*x*x*x*x;};
export function timeline(t,s,hasWalk=true){
 t=clamp(t,0,DURATION);const a=1.5,b=2.25,c=7.75,d=8.5,edge=b-a;
 const walk=hasWalk?smooth((t-a)/edge)*(1-smooth((t-c)/(d-c))):0;
 const distance=hasWalk?s.speed*(t<a?0:t<b?edge*integral((t-a)/edge):t<c?edge/2+t-b:t<d?edge/2+c-b+(t-c)-(d-c)*integral((t-c)/(d-c)):edge/2+c-b+(d-c)/2):0;
 const radius=9,turn=distance/radius;
 return {walk,distance,x:radius*(1-Math.cos(turn)),z:radius*Math.sin(turn),yaw:turn,walkTime:Math.max(0,Math.min(t,d)-a)*s.rate,idleTime:t*s.rate};
}
export function cameraJitter(t,strength){const k=strength/100;return {x:k*(Math.sin(t*2.7)*.018+Math.sin(t*5.9)*.008),y:k*(Math.sin(t*3.1)*.022+Math.sin(t*7.1)*.004),roll:k*Math.sin(t*1.7)*.006};}
export function codecCandidates(){return ['video/mp4;codecs=avc1.42E01E','video/mp4','video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'];}

// Reject linked resources so a local import never accidentally requests a
// remote texture, model, or other resource. Embedded data URIs are allowed.
export function validateGLB(buffer){
 const view=new DataView(buffer);
 if(view.byteLength<20||view.getUint32(0,true)!==0x46546c67||view.getUint32(4,true)!==2||view.getUint32(8,true)!==buffer.byteLength)throw Error('Choose a valid binary glTF 2.0 (.glb) file.');
 const n=view.getUint32(12,true);if(view.getUint32(16,true)!==0x4e4f534a||n+20>buffer.byteLength)throw Error('GLB has an invalid JSON chunk.');
 const data=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,n)));
 for(const item of [...(data.buffers||[]),...(data.images||[])])if(item.uri&&!/^data:/i.test(item.uri))throw Error('GLB references an external resource. Export with all textures and buffers embedded.');
 return data;
}
