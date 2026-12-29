import test from 'node:test';import assert from 'node:assert/strict';
import {solveLighting} from './joint-light.mjs';
import {profiles,correct} from './core.mjs';
import {skinPlan,synthesizeSkin,REGIONS,regionKey} from './skin-synthesis.mjs';
const px=c=>Array.from({length:20},()=>c);
const sample=(color,lighting,anchor,region='Face')=>({kind:'subject',family:'Skin',region,lighting,anchor,weight:1,pixels:px(color)});
test('linked patch reconciles different photos, without inventing absolute calibration',()=>{
 const photos=[{id:'a',samples:[sample([.6,.43,.30],'diffuse','cheek')],manual:{}},{id:'b',samples:[sample([.25,.18,.12],'shade','cheek')],manual:{}}];
 const s=solveLighting(photos),a=s.calibration(photos[0],'diffuse'),b=s.calibration(photos[1],'shade');
 assert.equal(s.edges,1);assert.equal(a.absolute,false);assert.equal(b.linked,true);
 assert(Math.abs(correct([.6,.43,.30],a.gain)[0]-correct([.25,.18,.12],b.gain)[0])<.08);
 const result=profiles(photos,0,s.calibration);assert.equal(result[0].linked,2);
});
test('without a linked anchor, leg shade is not treated as a true dark skin tone',()=>{
 const ps=[{family:'Skin',region:'Face',baseColor:[.6,.42,.30],samples:2,photos:1,direct:2,absolute:0},{family:'Skin',region:'Leg',baseColor:[.2,.14,.10],samples:2,photos:1,direct:0,absolute:0}];
 const p=skinPlan(ps);assert.deepEqual(p.global,[.6,.42,.30]);assert.equal(p.rows.find(r=>r.key==='legs').status,'Shade only · inferred');assert(p.rows.find(r=>r.key==='legs').color[0]>.50);
 assert.equal(regionKey('Left forearm'),'arms');assert.equal(regionKey('Calf'),'legs');
});
test('known neutral reference transfers support over a corresponding patch',()=>{
 const photos=[{id:'a',samples:[{kind:'env',type:'Neutral gray',known:'#808080',weight:2,lighting:'diffuse',pixels:px([.216,.216,.216])},sample([.6,.43,.30],'diffuse','cheek')],manual:{}},{id:'b',samples:[sample([.25,.18,.12],'shade','cheek')],manual:{}}];
 const s=solveLighting(photos);assert(s.calibration(photos[1],'shade').absolute);
});
test('water color is not accepted as fixed paired reflectance',()=>{
 const env={kind:'env',type:'Ocean / water',pair:'ocean',weight:1,lighting:'diffuse',pixels:px([.1,.2,.3])};
 const s=solveLighting([{id:'a',samples:[env]},{id:'b',samples:[env]}]);assert.equal(s.edges,0);
});
test('texture adaptation preserves variation and alpha; zero strength is identity',()=>{
 const size=32,n=size*size,src=new Uint8ClampedArray(n*4),masks=REGIONS.map(()=>new Uint8Array(n));
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){const j=y*size+x,i=j*4;src.set([150+x,111+x,90+x,255],i);masks[x<16?0:2][j]=255;}
 const p=skinPlan([{family:'Skin',region:'Face',baseColor:[.4,.24,.17],photos:2,samples:2,direct:2,absolute:2}]);
 const a=synthesizeSkin(src,size,size,masks,size,p,0);assert.deepEqual(a,src);
 const b=synthesizeSkin(src,size,size,masks,size,p,1);assert.notDeepEqual(b,src);assert(b[0]!==b[4]);assert.equal(b[3],255);
});
