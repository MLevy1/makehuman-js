import assert from 'node:assert/strict';
import {rgb,hex,lab,calibrate,profiles} from './core.mjs';
import {fromLab,surfaceRecipe,enrichProfiles,previewPixels,chooseExemplar} from './material-recipes.mjs';
const base=rgb('#644534'),back=rgb('#644534'),c=fromLab(lab(base));assert.ok(c.every((v,i)=>Math.abs(v-base[i])<.000001));
const roles=surfaceRecipe(base,'Skin','back');assert.equal(roles.length,7);assert.equal(new Set(roles.map(s=>hex(s.color))).size,7);assert.ok(Math.abs(roles.reduce((s,x)=>s+x.fraction,0)-1)<1e-9);
for(const family of ['Skin','Hair','Eyes','Lips','Pigmentation / areola','Tattoo / pigment','Fabric','Other material'])for(const color of ['#21140f','#644534','#bd967d','#f7d9c9','#1448df','#fefefe','#030303']){const r=surfaceRecipe(rgb(color),family,'cheek',180);assert.ok(r.every(s=>s.color.every(v=>Number.isFinite(v)&&v>=0&&v<=1)));assert.ok(r.length>=5);}
const neutral=surfaceRecipe(base,'Skin','back',0);assert.ok(neutral.every(s=>hex(s.color)===hex(base)));
const p={region:'back',family:'Skin',photos:3,samples:3,baseColor:back,fitted:[{color:back,fraction:1}],observed:[{color:back,fraction:1}]};
const ex={name:'Example',source:'asset.png',base:rgb('#a78871'),spread:.05,palette:[{color:rgb('#a78871'),fraction:1}]};
const enriched=enrichProfiles([p],100,[ex])[0];assert.equal(enriched.template.name,'Example');assert.equal(enriched.fitted.length,7);assert.equal(hex(enriched.baseColor),'#644534');
const preview=previewPixels(enriched,100,80);assert.equal(preview.length,32000);assert.ok(new Set(Array.from({length:8000},(_,i)=>preview.slice(i*4,i*4+3).join(','))).size>3);
const weak=calibrate([{kind:'env',type:'Sky',lighting:'shade',weight:1,pixels:Array(30).fill(rgb('#defeff'))},{kind:'env',type:'Ocean / water',lighting:'shade',weight:1,pixels:Array(30).fill(rgb('#9ac2cb'))}],{},'shade');assert.equal(weak.absoluteWeight,0);assert.ok(Math.abs(weak.gain.reduce((a,b)=>a*b,1)-1)<1e-8);
console.log('Material recipes, gamut, variance, stock exemplar and weak-light calibration tests passed.');
console.log(roles.map(s=>[s.role,hex(s.color),Math.round(s.fraction*100)+'%']));
