import assert from 'node:assert/strict';
import * as THREE from 'three';
import {setHiddenFaces} from './hair-selection.mjs';
import {exportAssembledGLB} from './assembled-glb.js';
const g=new THREE.Geometry();g.vertices=[new THREE.Vector3(-1,-8,0),new THREE.Vector3(1,-8,0),new THREE.Vector3(0,8,0),new THREE.Vector3(0,9,0)];
g.faces=[new THREE.Face3(0,1,2,undefined,undefined,0),new THREE.Face3(1,0,3,undefined,undefined,1)];
g.faces[0].oldMaterialIndex=0;g.faces[1].oldMaterialIndex=1;g.faceVertexUvs[0]=[[new THREE.Vector2(0,0),new THREE.Vector2(1,0),new THREE.Vector2(.5,1)],[new THREE.Vector2(),new THREE.Vector2(),new THREE.Vector2()]];g.computeFaceNormals();g.computeVertexNormals();
g.skinIndices=g.vertices.map(()=>new THREE.Vector4(0,1,0,0));g.skinWeights=g.vertices.map(()=>new THREE.Vector4(.3,.7,0,0));
const h=new THREE.Object3D(),body=new THREE.Mesh(g,new THREE.MultiMaterial([new THREE.MeshPhongMaterial({name:'Skin'}),new THREE.MeshPhongMaterial({name:'Helper'})]));
h.mesh=body;h.add(body);const root=new THREE.Bone(),child=new THREE.Bone();root.name='root';child.name='head';child.position.y=4;root.add(child);body.add(root);h.skeleton={bones:[root,child]};
const hair=new THREE.Mesh(g.clone(),new THREE.MeshPhongMaterial({name:'Hair',alphaTest:.25,side:THREE.DoubleSide}));hair.geometry.skinIndices=g.skinIndices;hair.geometry.skinWeights=g.skinWeights;hair.position.z=1;h.add(hair);h.proxies={children:[{key:'hair',visible:true,mesh:hair},{key:'hidden',visible:false,mesh:hair}]};
async function parse(r){const ab=await r.blob.arrayBuffer(),v=new DataView(ab);assert.equal(v.getUint32(0,true),0x46546c67);assert.equal(v.getUint32(8,true),ab.byteLength);const l=v.getUint32(12,true);return {j:JSON.parse(new TextDecoder().decode(new Uint8Array(ab,20,l))),v,bin:28+l};}
const a=await parse(await exportAssembledGLB(h,{rigged:true}));assert.equal(a.j.meshes.length,2);assert.equal(a.j.skins.length,1);assert.equal(a.j.skins[0].joints.length,2);assert.equal(a.j.nodes.filter(n=>n.skin===0).length,2);
const prim=a.j.meshes[0].primitives[0];assert.equal(a.j.meshes[0].primitives.length,1);assert.equal(a.j.accessors[prim.indices].count,3);assert(Math.abs(a.j.accessors[prim.attributes.POSITION].max[1]-1.6)<1e-6);assert.equal(a.j.accessors[prim.attributes.POSITION].min[1],0);assert.equal(a.j.materials.find(m=>m.name==='Hair').alphaMode,'MASK');assert.equal(a.j.materials.find(m=>m.name==='Hair').doubleSided,true);
const uv=a.j.accessors[prim.attributes.TEXCOORD_0],uvOff=a.bin+(a.j.bufferViews[uv.bufferView].byteOffset||0);assert.equal(a.v.getFloat32(uvOff+4,true),1);
const b=await parse(await exportAssembledGLB(h));assert(!b.j.skins);assert(!b.j.meshes[0].primitives[0].attributes.JOINTS_0);
g.faces[0].materialIndex=1;const c=await parse(await exportAssembledGLB(h,{keepCovered:true}));assert.equal(c.j.meshes.length,2);const d=await parse(await exportAssembledGLB(h));assert.equal(d.j.meshes.length,1);
console.log('Assembled GLB tests passed: surfaces, masks, scale, UVs, alpha, shared rig and unrigged');


// Hidden structural faces must be absent from GLB, not merely transparent.
g.faces[0].materialIndex=0;hair.geometry.faces[1].materialIndex=0;
const beforeMask=await parse(await exportAssembledGLB(h));assert.equal(beforeMask.j.accessors[beforeMask.j.meshes[1].primitives[0].indices].count,6);
setHiddenFaces(hair.geometry,[1]);
const masked=await parse(await exportAssembledGLB(h,{rigged:true}));
assert.equal(masked.j.meshes.length,2);assert.equal(masked.j.meshes[1].primitives.length,1);
assert.equal(masked.j.accessors[masked.j.meshes[1].primitives[0].indices].count,3);
setHiddenFaces(hair.geometry,[0,1]);
const allHidden=await parse(await exportAssembledGLB(h));
assert.equal(allHidden.j.meshes.length,1);
setHiddenFaces(hair.geometry,[]);
console.log('Hidden hair triangles excluded from GLB, including fully hidden attachments');
