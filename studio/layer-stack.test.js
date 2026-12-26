// Bundle with esbuild for a Node smoke test; the production app uses the same module.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {SurfaceIndex,fitGeometry,normalizeLayerState,LayerFitter} from './layer-stack.js';
function plane(z){const g=new THREE.Geometry();g.vertices=[[-1,-1,z],[1,-1,z],[1,1,z],[-1,1,z]].map(p=>new THREE.Vector3(...p));g.faces=[new THREE.Face3(0,1,2),new THREE.Face3(0,2,3)];g.computeFaceNormals();g.computeVertexNormals();return g;}
const outer=plane(-.04),inner=plane(0),s=new SurfaceIndex(inner);
const r=fitGeometry(outer,0,2,[s]);assert.equal(r.adjusted,4);assert.ok(outer.vertices.every(v=>Math.abs(v.z-.02)<1e-6));
const reverse=plane(-.04);reverse.faces.reverse();for(const f of reverse.faces)[f.b,f.c]=[f.c,f.b];assert.equal(fitGeometry(reverse,0,2,[s]).adjusted,0);
const distant=plane(-.5);assert.equal(fitGeometry(distant,0,2,[s]).adjusted,0);
const offset=plane(0);fitGeometry(offset,5,2,[]);assert.ok(offset.vertices.every(v=>Math.abs(v.z-.05)<1e-6));
const state=normalizeLayerState([{key:'a',offset:999,fit:true},{key:'a'},{key:'bad'}],['a','b'],k=>['a','b'].includes(k));assert.deepEqual(state,[{key:'a',offset:25,clearance:2,fit:true},{key:'b',offset:0,clearance:2,fit:true}]);
const mk=(key,z)=>{const geometry=plane(z);return {key,visible:true,mesh:{geometry},updatePositions(){geometry.vertices=plane(z).vertices;}}};
const a=mk('a',.01),b=mk('b',.005),h={mesh:{geometry:plane(-.1)},proxies:{children:[a,b]}},f=new LayerFitter(),entries=[{key:'a',offset:0,clearance:2,fit:false},{key:'b',offset:0,clearance:2,fit:true}];f.apply(h,entries,()=>true);assert.ok(b.mesh.geometry.vertices.every(v=>Math.abs(v.z-.03)<1e-6));f.apply(h,entries,()=>true);assert.ok(b.mesh.geometry.vertices.every(v=>Math.abs(v.z-.03)<1e-6));entries[1].fit=false;f.apply(h,entries,()=>true);assert.ok(b.mesh.geometry.vertices.every(v=>Math.abs(v.z-.005)<1e-6));
// A small obstacle under a large garment face misses every outer vertex.
const patch=plane(.08);for(const v of patch.vertices){v.x*=.25;v.y*=.25;}
const coarse=plane(.03);const patchResult=fitGeometry(coarse,0,2,[new SurfaceIndex(patch)]);
assert(patchResult.adjusted>0);assert(coarse.vertices.some(v=>v.z>.08));assert.equal(patchResult.remaining,0);
// Hidden garments must not affect later layers.
entries[1].fit=true;a.visible=false;f.apply(h,entries,()=>true);assert(b.mesh.geometry.vertices.every(v=>Math.abs(v.z-.005)<1e-6));assert.equal(f.clothingSurfaces().length,1);
console.log('Layer geometry tests passed: signed clearance, opposing normals, distance limit, mm scaling, state validation, non-accumulating fit/reset');
