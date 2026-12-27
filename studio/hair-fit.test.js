import assert from 'node:assert/strict';
import * as THREE from 'three';
import {HairFitter,hairDefaults,sanitizeHair,normalizeHairSettings,styleHairMaterials,shapeHair,fitHairSurface,newHairEdit,localHairVertices,hairRegionVertex} from './hair-fit.js';
import {SurfaceIndex,LayerFitter} from './layer-stack.js';
function plane(z,reverse=false){const g=new THREE.Geometry();g.vertices=[[-1,-1,z],[1,-1,z],[1,1,z],[-1,1,z]].map(p=>new THREE.Vector3(...p));g.faces=[new THREE.Face3(0,1,2),new THREE.Face3(0,2,3)];if(reverse)for(const f of g.faces)[f.b,f.c]=[f.c,f.b];g.computeFaceNormals();g.computeVertexNormals();return g;}
const body=plane(0),index=new SurfaceIndex(body,()=>true,.55);
for(const reverse of [false,true]){
 const hair=plane(-.04,reverse),r=fitHairSurface(hair,index,3);
 assert.equal(r.adjusted,4);assert(hair.vertices.every(v=>Math.abs(v.z-.03)<1e-6));
}
const far=plane(-.8);assert.equal(fitHairSurface(far,index,3).adjusted,0);
const mesh={material:new THREE.MeshPhongMaterial({map:new THREE.Texture(),transparent:true})};const s=hairDefaults();
styleHairMaterials(mesh,s);assert.equal(mesh.material.transparent,false);assert.equal(mesh.material.depthWrite,true);assert.equal(mesh.material.alphaTest,.25);assert.equal(mesh.material.side,THREE.DoubleSide);
styleHairMaterials(mesh,{...s,mode:'soft'});assert.equal(mesh.material.transparent,true);assert.equal(mesh.material.depthWrite,false);
styleHairMaterials(mesh,s);assert.equal(mesh.material.transparent,false);
const opaque={material:new THREE.MeshPhongMaterial()};styleHairMaterials(opaque,s);assert.equal(opaque.material.alphaTest,0);assert.equal(opaque.material.side,THREE.FrontSide);
const g=plane(.2);shapeHair(g,{...s,length:150,width:125,volume:100});assert(Math.abs(g.vertices[0].x+1.25)<1e-6);assert(g.vertices[0].y<-1);
const p={key:'hair',visible:true,mesh:{geometry:plane(-.04),material:mesh.material},updatePositions(){this.mesh.geometry.vertices=plane(-.04).vertices;}};
const h={mesh:{geometry:body},proxies:{children:[p]}};const fitter=new HairFitter();
fitter.apply(h,()=>true,()=>s);const first=p.mesh.geometry.vertices.map(v=>v.toArray());
fitter.apply(h,()=>true,()=>s);assert.deepEqual(p.mesh.geometry.vertices.map(v=>v.toArray()),first);
fitter.apply(h,()=>true,()=>({...s,fit:false}));assert(p.mesh.geometry.vertices.every(v=>Math.abs(v.z+.04)<1e-6));
assert.deepEqual(sanitizeHair({length:999,mode:'bad'}),{...s,length:150});
assert.equal(normalizeHairSettings({hair:{volume:113},bad:{}},k=>k==='hair').get('hair').volume,113);
// Hair should clear the finished visible garment, not just the body.
const clothing={key:'shirt',visible:true,mesh:{geometry:plane(.12)},updatePositions(){this.mesh.geometry.vertices=plane(.12).vertices;}};
h.proxies.children.push(clothing);const layers=new LayerFitter(),entries=[{key:'shirt',fit:false,offset:0,clearance:2}];
layers.apply(h,entries,k=>k==='shirt');fitter.apply(h,k=>k==='hair',()=>s,layers);
assert(p.mesh.geometry.vertices.every(v=>Math.abs(v.z-(.12+s.clearance/100))<1e-6));
fitter.apply(h,k=>k==='hair',()=>({...s,clothing:false}),layers);
assert(p.mesh.geometry.vertices.every(v=>Math.abs(v.z-s.clearance/100)<1e-6));
clothing.visible=false;layers.apply(h,entries,k=>k==='shirt');fitter.apply(h,k=>k==='hair',()=>s,layers);
assert(p.mesh.geometry.vertices.every(v=>Math.abs(v.z-s.clearance/100)<1e-6));
console.log('Hair rendering, two-sided clearance, shape, repeatability, reset and state tests passed');

// Local shaping: exactly one anchor, smooth radius falloff, crown protection,
// and no cumulative drift on repeated application or reset.
const refs=[new THREE.Vector3(0,3,0),new THREE.Vector3(0,2.5,0),new THREE.Vector3(0,1,0),new THREE.Vector3(.5,1,0),new THREE.Vector3(2,1,0)];
const edit={...newHairEdit(2),radius:100,z:-40};
const result=localHairVertices(refs,refs,{...s,localEdits:[edit]});
assert.equal(result[2].z,-.4);assert.equal(result[3].z,-.2);assert.equal(result[4].z,0);assert(refs.every(v=>v.z===0));
const rootEdit={...newHairEdit(0),radius:150,x:40};
assert.equal(localHairVertices(refs,refs,{...s,localEdits:[rootEdit]})[0].x,0);
assert.equal(localHairVertices(refs,refs,{...s,protectRoots:false,localEdits:[rootEdit]})[0].x,.4);
const settings={...s,protectRoots:false,localEdits:[{...newHairEdit(0),radius:100,z:30}]};
fitter.apply(h,k=>k==='hair',()=>settings,layers);
const moved=p.mesh.geometry.vertices.map(v=>v.toArray());
assert(fitter.applyLocal(p,settings));assert.deepEqual(p.mesh.geometry.vertices.map(v=>v.toArray()),moved);
fitter.apply(h,k=>k==='hair',()=>settings,layers);
assert.deepEqual(p.mesh.geometry.vertices.map(v=>v.toArray()),moved);
fitter.applyLocal(p,{...settings,localEdits:[]});assert(p.mesh.geometry.vertices.every(v=>Math.abs(v.z-s.clearance/100)<1e-6));
assert.deepEqual(sanitizeHair({localEdits:[{vertex:-1},{vertex:3,radius:999,x:999}]}).localEdits,[{vertex:3,radius:250,x:150,y:0,z:0}]);
assert.equal(normalizeHairSettings({hair:settings},k=>k==='hair').get('hair').localEdits[0].z,30);
console.log('Local hair area falloff, protected crown, persistence and repeatability passed');

const regionVertices=[new THREE.Vector3(0,0,0),new THREE.Vector3(0,1,-1),new THREE.Vector3(0,1,1),new THREE.Vector3(-1,1,0),new THREE.Vector3(1,1,0),new THREE.Vector3(0,2,0)];
for(const [region,id] of [['ends',0],['back',1],['front',2],['left',3],['right',4],['crown',5]])assert.equal(hairRegionVertex(regionVertices,region),id);
assert.equal(hairRegionVertex([], 'ends'),-1);
console.log('Quick region selection passed');


// Structural masks survive refit and settings round-trip without changing
// the native vertex count or dropping UV alignment.
const structure={selected:[0],hidden:[0],mirror:false,operations:[{faces:[1],kind:'move',axis:'z',amount:25}]};
const edited={...s,protectRoots:false,fit:false,structure};
fitter.apply(h,k=>k==='hair',()=>edited,layers);
assert.equal(p.mesh.geometry.faces.length,1);
assert.equal(p.mesh.geometry.vertices.length,4);
const editedPositions=p.mesh.geometry.vertices.map(v=>v.toArray());
const reopened=normalizeHairSettings(JSON.parse(JSON.stringify({hair:edited}))).get('hair');
fitter.apply(h,k=>k==='hair',()=>reopened,layers);
assert.equal(p.mesh.geometry.faces.length,1);
assert.deepEqual(p.mesh.geometry.vertices.map(v=>v.toArray()),editedPositions);
fitter.applyLocal(p,{...edited,structure:{...structure,hidden:[]}});
assert.equal(p.mesh.geometry.faces.length,2);
fitter.applyLocal(p,{...edited,structure:{...structure,hidden:[0,1]}});
assert.equal(p.mesh.geometry.faces.length,0);
fitter.applyLocal(p,{...edited,structure:{...structure,hidden:[]}});
assert.equal(p.mesh.geometry.faces.length,2);
console.log('Structural selection, face masks, refit and restore passed');
