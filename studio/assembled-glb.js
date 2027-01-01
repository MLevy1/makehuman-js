import {alphaPolicy,textureHasAlpha} from './material-alpha.mjs';
import {multiplyQuaternion} from './face-expressions.mjs';
/* GLB 2.0 writer for the legacy Three.js Geometry used by MakeHuman.
 * All coordinates are baked in meters relative to the character's floor.
 * Surfaces remain distinct, with one optional shared native armature.
 */
import * as THREE from 'three';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const bytes=a=>new Uint8Array(a.buffer,a.byteOffset,a.byteLength);
const linear=v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4);
const color=m=>['r','g','b'].map(k=>linear(clamp(m.color?.[k]??1,0,1)));
const mats=mesh=>mesh.material.materials||[mesh.material];
function imagesReady(t){
 return new Promise((resolve,reject)=>{
  let n=0;const check=()=>{const im=t?.image;if(im&&(im.naturalWidth||im.width)&&(im.naturalHeight||im.height)&&im.complete!==false)resolve(im);else if(++n>160)reject(Error('A texture did not finish loading'));else setTimeout(check,75);};check();
 });
}
async function imagePNG(texture,alphaMap){
 const image=texture?await imagesReady(texture):await imagesReady(alphaMap),canvas=document.createElement('canvas');
 canvas.width=image.naturalWidth||image.width;canvas.height=image.naturalHeight||image.height;
 const ctx=canvas.getContext('2d');if(texture)ctx.drawImage(image,0,0);else{ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);}
 if(alphaMap){
  const alpha=await imagesReady(alphaMap),a=document.createElement('canvas');a.width=canvas.width;a.height=canvas.height;const ac=a.getContext('2d');ac.drawImage(alpha,0,0,a.width,a.height);
  const ap=ac.getImageData(0,0,a.width,a.height).data,p=ctx.getImageData(0,0,a.width,a.height);
  for(let i=0;i<p.data.length;i+=4)p.data[i+3]=Math.round(p.data[i+3]*ap[i+1]/255);ctx.putImageData(p,0,0);
 }
 const blob=await new Promise((res,rej)=>canvas.toBlob(b=>b?res(b):rej(Error('Texture encoding failed')),'image/png'));
 return new Uint8Array(await blob.arrayBuffer());
}
export class GLBWriter{
 constructor(){
  this.j={asset:{version:'2.0',generator:'Character Studio assembled export'},scene:0,scenes:[{nodes:[]}],nodes:[],meshes:[],materials:[],accessors:[],bufferViews:[],buffers:[{byteLength:0}],images:[],textures:[],samplers:[]};
  this.parts=[];this.length=0;this.materialMap=new Map();this.textureMap=new Map();this.imageEncoder=imagePNG;
 }
 view(data,target){
  const pad=(4-this.length%4)%4;if(pad){this.parts.push(new Uint8Array(pad));this.length+=pad;}
  const n=this.j.bufferViews.length,v={buffer:0,byteOffset:this.length,byteLength:data.byteLength};if(target)v.target=target;
  this.j.bufferViews.push(v);this.parts.push(bytes(data));this.length+=data.byteLength;return n;
 }
 accessor(data,type,componentType,count,target,bounds){
  const v={bufferView:this.view(data,target),componentType,count,type};if(bounds)Object.assign(v,bounds);return this.j.accessors.push(v)-1;
 }
 async texture(t,alpha){
  if(!t&&!alpha)return undefined;const key=t||alpha;let variants=this.textureMap.get(key);if(!variants){variants=new Map();this.textureMap.set(key,variants);}
  if(variants.has(alpha))return variants.get(alpha);const png=await this.imageEncoder(t,alpha),source=this.j.images.push({bufferView:this.view(png),mimeType:'image/png'})-1;
  const wrap=x=>x===THREE.RepeatWrapping?10497:x===THREE.MirroredRepeatWrapping?33648:33071;
  const sampler=this.j.samplers.push({wrapS:wrap(key.wrapS),wrapT:wrap(key.wrapT),magFilter:9729,minFilter:9987})-1;
  const id=this.j.textures.push({source,sampler})-1;variants.set(alpha,id);return id;
 }
 async material(m,name,garment=false){
  if(this.materialMap.has(m))return this.materialMap.get(m);
  const map=await this.texture(m.map,m.alphaMap),alpha=clamp(m.opacity??1,0,1);
  const pbr={baseColorFactor:[...color(m),alpha],metallicFactor:clamp(m.userData?.studioMetallic??0,0,1),roughnessFactor:clamp(m.userData?.studioRoughness??clamp(Math.sqrt(2/((m.shininess??20)+2)),.2,1),0,1)};
  if(map!==undefined)pbr.baseColorTexture={index:map};
  const out={name:m.name||name,pbrMetallicRoughness:pbr,doubleSided:m.side===THREE.DoubleSide||m.side===THREE.BackSide};
  const detected=textureHasAlpha(m.map),policy=alphaPolicy({opacity:alpha,cutoff:m.alphaTest,transparent:m.transparent||!!m.alphaMap,hasAlpha:!!m.alphaMap||detected===true,solidTexture:detected===false&&!m.alphaMap,garment});
  if(policy.mode!=='OPAQUE')out.alphaMode=policy.mode;if(policy.mode==='MASK')out.alphaCutoff=clamp(policy.cutoff,0,1);
  // Normal maps use the same UV set on MakeHuman assets.
  if(m.normalMap){out.normalTexture={index:await this.texture(m.normalMap),scale:m.normalScale?.x??1};}
  const idx=this.j.materials.push(out)-1;this.materialMap.set(m,idx);return idx;
 }
 finish(){
  for(const k of ['images','textures','samplers','skins'])if(this.j[k]?.length===0)delete this.j[k];
  const binLength=(this.length+3)&~3;this.j.buffers[0].byteLength=binLength;
  const raw=new TextEncoder().encode(JSON.stringify(this.j)),jsonLength=(raw.length+3)&~3,total=12+8+jsonLength+8+binLength;
  const header=new Uint8Array(20),dv=new DataView(header.buffer);dv.setUint32(0,0x46546c67,true);dv.setUint32(4,2,true);dv.setUint32(8,total,true);dv.setUint32(12,jsonLength,true);dv.setUint32(16,0x4e4f534a,true);
  const json=new Uint8Array(jsonLength).fill(32);json.set(raw);const binHeader=new Uint8Array(8),bd=new DataView(binHeader.buffer);bd.setUint32(0,binLength,true);bd.setUint32(4,0x004e4942,true);
  return new Blob([header,json,binHeader,...this.parts,new Uint8Array(binLength-this.length)],{type:'model/gltf-binary'});
 }
}
function validWeights(g,i,jointCount){
 const j=g.skinIndices[i],w=g.skinWeights[i];if(!j||!w)throw Error('An attachment has no native rig weights; choose unrigged export instead.');
 const ids=[],ws=[];for(const k of ['x','y','z','w']){const v=w[k],id=j[k];if(!Number.isFinite(v)||v<0||!Number.isInteger(id)||id<0||id>=jointCount)throw Error('Invalid native skin weights; choose unrigged export instead.');ids.push(id);ws.push(v);}
 const sum=ws.reduce((a,b)=>a+b,0);if(sum<=1e-8)return [[0,0,0,0],[1,0,0,0]];
 return [ids,ws.map(v=>v/sum)];
}
function addRig(writer,human,convert){
 const bones=human.skeleton?.bones;if(!bones?.length)throw Error('Native skeleton unavailable');
 const index=new Map(bones.map((b,i)=>[b,i])),world=bones.map(b=>new THREE.Matrix4().multiplyMatrices(convert,b.matrixWorld));
 const rootIds=[],offset=writer.j.nodes.length,ibm=new Float32Array(bones.length*16);
 for(let i=0;i<bones.length;i++){
  const b=bones[i],parent=index.get(b.parent),m=parent===undefined?world[i]:new THREE.Matrix4().getInverse(world[parent]).multiply(world[i]);
  const pos=new THREE.Vector3(),q=new THREE.Quaternion(),scale=new THREE.Vector3();m.decompose(pos,q,scale);
  const node={name:b.name||'Joint '+i,translation:pos.toArray(),rotation:q.toArray(),scale:scale.toArray()};
  const children=b.children.filter(c=>index.has(c)).map(c=>offset+index.get(c));if(children.length)node.children=children;
  writer.j.nodes.push(node);if(parent===undefined)rootIds.push(offset+i);
  ibm.set(new THREE.Matrix4().getInverse(world[i]).elements,i*16);
 }
 const inv=writer.accessor(ibm,'MAT4',5126,bones.length);
 writer.j.skins=[{name:'Native MakeHuman skeleton',joints:bones.map((_,i)=>offset+i),inverseBindMatrices:inv,...(rootIds.length===1?{skeleton:rootIds[0]}:{})}];
 writer.j.scenes[0].nodes.push(...rootIds);return bones.length;
}
// Face clips animate only facial pivots; neutral skin bind remains unchanged.
export function writeFaceClips(writer,clips){
 const joints=writer.j.skins?.[0]?.joints||[];
 const byName=new Map(joints.map(i=>[writer.j.nodes[i].name,i]));
 const animations=[];
 for(const clip of clips){
  const blink=/blink|wink/i.test(clip.name),times=new Float32Array(blink?[0,.12,.18,.32]:[0,.35,1.25,1.6]);
  const samplers=[],channels=[],input=writer.accessor(times,'SCALAR',5126,times.length,undefined,{min:[0],max:[times[times.length-1]]});
  for(const [name,delta] of Object.entries(clip.rotations||{})){
   const node=byName.get(name);if(node===undefined)continue;
   const base=writer.j.nodes[node].rotation||[0,0,0,1];
   let target=multiplyQuaternion(base,delta);if(base.reduce((s,v,i)=>s+v*target[i],0)<0)target=target.map(v=>-v);
   const output=writer.accessor(new Float32Array([...base,...target,...target,...base]),'VEC4',5126,4);
   channels.push({sampler:samplers.length,target:{node,path:'rotation'}});samplers.push({input,output,interpolation:'LINEAR'});
  }
  if(channels.length)animations.push({name:clip.name,samplers,channels});
 }
 if(animations.length)writer.j.animations=animations;
 return animations.length;
}
// Native benchmark clips use exactly the poses seen in the stress workspace.
export function writeStressClips(writer,clips){
 const names=new Map((writer.j.skins?.[0]?.joints||[]).map(i=>[writer.j.nodes[i].name,i]));let count=0;
 for(const clip of clips){const channels=[],samplers=[],times=new Float32Array([0,.6,1.6,2.2]),input=writer.accessor(times,'SCALAR',5126,4,undefined,{min:[0],max:[2.2]});
  const add=(node,path,rest,target)=>{const output=writer.accessor(new Float32Array([...rest,...target,...target,...rest]),path==='rotation'?'VEC4':'VEC3',5126,4);channels.push({sampler:samplers.length,target:{node,path}});samplers.push({input,output,interpolation:'LINEAR'})};
  for(const t of clip.tracks){const node=names.get(t.name);if(node===undefined)continue;const n=writer.j.nodes[node],base=n.rotation||[0,0,0,1],target=multiplyQuaternion(base,multiplyQuaternion([-t.restQ[0],-t.restQ[1],-t.restQ[2],t.restQ[3]],t.q));if(base.reduce((v,x,i)=>v+x*target[i],0)<0)for(let i=0;i<4;i++)target[i]*=-1;
   if(Math.abs(base.reduce((v,x,i)=>v+x*target[i],0))<.9999999)add(node,'rotation',base,target);
   const delta=t.p.map((v,i)=>(v-t.restP[i])*.1);if(Math.hypot(...delta)>1e-7){const rest=n.translation||[0,0,0];add(node,'translation',rest,rest.map((v,i)=>v+delta[i]))}
  }
  if(channels.length){(writer.j.animations??=[]).push({name:'Native Stress · '+clip.label,samplers,channels});count++}
 }
 return count;
}
function positionBounds(arr){const low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];for(let i=0;i<arr.length;i++){const k=i%3;low[k]=Math.min(low[k],arr[i]);high[k]=Math.max(high[k],arr[i]);}return {min:low,max:high};}
async function writeMesh(writer,mesh,name,convert,body,rigCount,keepCovered,garment=false){
 const g=mesh.geometry,materials=mats(mesh),groups=new Map();
 for(let i=0;i<g.faces.length;i++){
  const f=g.faces[i],mi=f.materialIndex??0;
  if(body){if((f.oldMaterialIndex??mi)!==0||(!keepCovered&&mi!==0))continue;}
  const key=body?0:mi,m=materials[key];if(!m||m.visible===false||m.opacity===0)continue;
  if(!groups.has(key))groups.set(key,[]);groups.get(key).push(i);
 }
 const mat=new THREE.Matrix4().multiplyMatrices(convert,mesh.matrixWorld),norm=new THREE.Matrix3().getNormalMatrix(mat),primitives=[];
 for(const [mi,faceIds] of groups){
  const material=materials[mi],pos=[],normal=[],uv=[],indices=[],joints=[],weights=[],seen=new Map(),u=g.faceVertexUvs[0]||[];
  const tex=material.map||material.alphaMap||material.normalMap;
  for(const i of faceIds){
   const f=g.faces[i],ids=[f.a,f.b,f.c],order=material.side===THREE.BackSide?[0,2,1]:[0,1,2];
   for(const j of order){
    const vi=ids[j],n=(f.vertexNormals[j]||f.normal).clone().applyMatrix3(norm).normalize();
    if(material.side===THREE.BackSide)n.negate();if(n.lengthSq()<.5)n.set(0,1,0);
    const tuv=u[i]?.[j],x=(tuv?.x??0)*(tex?.repeat?.x??1)+(tex?.offset?.x??0),y=(tuv?.y??0)*(tex?.repeat?.y??1)+(tex?.offset?.y??0),v=tex?.flipY===false?y:1-y;
    const key=[vi,n.x,n.y,n.z,x,v].map(x=>Number(x).toPrecision(9)).join('/');
    let ii=seen.get(key);if(ii===undefined){ii=pos.length/3;seen.set(key,ii);const p=g.vertices[vi].clone().applyMatrix4(mat);if(![p.x,p.y,p.z].every(Number.isFinite))throw Error('Nonfinite mesh position');pos.push(p.x,p.y,p.z);normal.push(n.x,n.y,n.z);uv.push(x,v);
     if(rigCount){const [id,w]=validWeights(g,vi,rigCount);joints.push(...id);weights.push(...w);}
    }
    indices.push(ii);
   }
  }
  const p=new Float32Array(pos),n=pos.length/3,ia=n>65535?new Uint32Array(indices):new Uint16Array(indices);
  const attributes={POSITION:writer.accessor(p,'VEC3',5126,n,34962,positionBounds(p)),NORMAL:writer.accessor(new Float32Array(normal),'VEC3',5126,n,34962),TEXCOORD_0:writer.accessor(new Float32Array(uv),'VEC2',5126,n,34962)};
  if(rigCount){attributes.JOINTS_0=writer.accessor(new Uint16Array(joints),'VEC4',5123,n,34962);attributes.WEIGHTS_0=writer.accessor(new Float32Array(weights),'VEC4',5126,n,34962);}
  primitives.push({attributes,indices:writer.accessor(ia,'SCALAR',n>65535?5125:5123,ia.length,34963),material:await writer.material(material,name,garment),mode:4});
 }
 if(primitives.length){const m=writer.j.meshes.push({name,primitives})-1;const node={name,mesh:m};if(rigCount)node.skin=0;writer.j.scenes[0].nodes.push(writer.j.nodes.push(node)-1);}
 return primitives.length;
}
// Caller flushes the current morph/layer geometry and supplies rest skeleton
// matrices if rigged. Body helpers and hidden proxies are never exported.
export async function exportAssembledGLB(human,{name='Character',rigged=false,keepCovered=false,faceClips=[],stressClips=[],assetName=p=>p.name||p.key,isClothing=()=>false,onProgress=()=>{},writer=new GLBWriter()}={}){
 human.updateMatrixWorld(true);
 const body=human.mesh,geom=body.geometry,used=new Set();
 for(const f of geom.faces)if((f.oldMaterialIndex??f.materialIndex)===0){used.add(f.a);used.add(f.b);used.add(f.c);}
 if(!used.size)throw Error('Body surface not found');
 let floor=Infinity;for(const i of used)floor=Math.min(floor,geom.vertices[i].y);
 const inv=new THREE.Matrix4().getInverse(body.matrixWorld),units=new THREE.Matrix4().makeScale(.1,.1,.1);
 units.multiply(new THREE.Matrix4().makeTranslation(0,-floor,0));const convert=units.multiply(inv);
 const rigCount=rigged?addRig(writer,human,convert):0;
 onProgress('Baking body…');await writeMesh(writer,body,name+' body',convert,true,rigCount,keepCovered);
 const worn=human.proxies.children.filter(p=>p.visible&&p.mesh);
 for(const p of worn){const label=assetName(p);onProgress('Baking '+label+'…');await writeMesh(writer,p.mesh,label,convert,false,rigCount,false,isClothing(p.key));}
 if(human.parametricHairMesh?.visible){const mesh=human.parametricHairMesh;onProgress('Baking generated hair…');await writeMesh(writer,mesh,mesh.name||'Generated hair',convert,false,rigCount,false);}
 if(!writer.j.meshes.length)throw Error('No visible meshes to export');
 const expressionCount=rigCount&&faceClips.length?writeFaceClips(writer,faceClips):0;
 const stressCount=rigCount&&stressClips.length?writeStressClips(writer,stressClips):0;
 return {blob:writer.finish(),meshCount:writer.j.meshes.length,jointCount:rigCount,expressionCount,stressCount};
}


