import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import {hairPreset,normalizeHairRecipe,normalizeParametricHair,createScalp,scalpCoords,hairlineAngle,generateGuides,generateHairGeometry,paintCoverage,partGap,scalpPartAlpha,growthFlow,groomOperation,guideEditDefaults,growthBoundary,growthPaintLimit,hasExtendedGrowth,GROWTH_NX,GROWTH_NY,NX,NY,editSculpt,normalizeSculpt,editSculptVolume,normalizeSculptVolume,hairlineEdgeAlpha} from './parametric-hair.js';
const json=JSON.parse(fs.readFileSync(new URL('./node_modules/makehuman-data/public/data/models/human_full_size.json',import.meta.url)));delete json.materials;
const model=new THREE.JSONLoader().parse(json).geometry;
const scalp=createScalp(model),r=hairPreset(),guides=generateGuides(scalp,r),g=generateHairGeometry(scalp,r,guides);
assert(guides.length>200&&guides.length<600);assert(g.faces.length<65000);assert(g.faces.length===g.faceVertexUvs[0].length);assert(g.vertices.every(v=>Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z)));
assert(guides.every(a=>a.points.length===19));assert.deepEqual(guides.map(x=>x.id),generateGuides(scalp,r).map(x=>x.id));
const empty={...r,coverage:Array(NX*NY).fill(0)};assert.equal(generateGuides(scalp,empty).length,0);assert.equal(generateHairGeometry(scalp,empty,[]).faces.length,0);
const masked=normalizeHairRecipe(r);paintCoverage(masked,.04,.5,.15,0);assert(masked.coverage.some(x=>x<100));assert(generateGuides(scalp,masked).length<guides.length);
const a=guides[0];const edited=normalizeHairRecipe({...r,guides:{[a.id]:{length:65,sweep:35,lift:20}}});const b=generateGuides(scalp,edited).find(x=>x.id===a.id);assert(b);assert(b.points.at(-1).distanceTo(a.points.at(-1))>.1);
assert.equal(normalizeParametricHair(JSON.parse(JSON.stringify({recipe:edited,visible:true}))).recipe.guides[a.id].length,65);
const short=generateHairGeometry(scalp,hairPreset('short'));assert(short.boundingBox.min.y>g.boundingBox.min.y);
console.log('Parametric hair: scalp fit, deterministic guide IDs, vertex/UV geometry, coverage erase, guide editing, recipe round-trip and presets passed');

// A side part should terminate near the crown, not pull the nape apart.
const rearRecipe=normalizeHairRecipe({...r,length:25,part:-45});
const partPoint=(z)=>new THREE.Vector3(-.45,Math.sqrt(1-.45*.45-z*z),z);
assert(partGap(partPoint(.40),rearRecipe));assert(!partGap(partPoint(-.35),rearRecipe));
assert(!partGap(partPoint(.40),{...rearRecipe,partLength:0}));
const rearRegion=rearRecipe.regions.Back,local={sweep:0};
const l=growthFlow(Math.PI,-1,rearRecipe,rearRegion,local),rr=growthFlow(Math.PI,1,rearRecipe,rearRegion,local);
assert(Math.abs(l.sweep-rr.sweep)<1e-9);
assert(Math.abs(l.sweep)<.12);
const rearGuides=generateGuides(scalp,rearRecipe).filter(x=>x.region==='Back'||x.region==='Nape');
assert(rearGuides.length>60);
const down=rearGuides.flatMap(x=>x.points.slice(10)).filter(p=>p.z<scalp.center.z-.5);
for(const x of [-.35,-.15,0,.15,.35])assert(down.some(p=>Math.abs(p.x-x)<.11),'Missing rear guide band near '+x);
console.log('Finite part, independent posterior growth and central rear coverage passed');

// Verify actual rear-view card coverage, including depth relative to the
// body, rather than merely checking for guides somewhere in each x band.
function coveredAt(g,x,y,skinZ){
 for(const f of g.faces){if(f.materialIndex!==0)continue;const [a,b,c]=[g.vertices[f.a],g.vertices[f.b],g.vertices[f.c]];
  if(x<Math.min(a.x,b.x,c.x)||x>Math.max(a.x,b.x,c.x)||y<Math.min(a.y,b.y,c.y)||y>Math.max(a.y,b.y,c.y))continue;
  const den=(b.y-c.y)*(a.x-c.x)+(c.x-b.x)*(a.y-c.y);if(Math.abs(den)<1e-9)continue;
  const u=((b.y-c.y)*(x-c.x)+(c.x-b.x)*(y-c.y))/den,v=((c.y-a.y)*(x-c.x)+(a.x-c.x)*(y-c.y))/den;
  if(u>=0&&v>=0&&u+v<=1&&u*a.z+v*b.z+(1-u-v)*c.z<skinZ-.025)return true;
 }
 return false;
}
for(const part of [-60,0,60]){
 const recipe=normalizeHairRecipe({...r,length:25,part,density:65});
 const mesh=generateHairGeometry(scalp,recipe);
 let hit=0,count=0;
 for(let x=-.25;x<=.251;x+=.05)for(let y=scalp.top-2.45;y<=scalp.top-1.4;y+=.07){
  const z=scalp.rearDepth(x,y);if(!Number.isFinite(z))continue;count++;if(coveredAt(mesh,x,y,z))hit++;
 }
 console.log('Rear visible card coverage',part,hit+'/'+count);
 assert(count>100&&hit/count>.88,'Rear drape has gaps at part '+part);
}

// Front roots stay attached; the framing control alters the anterior
// hang independently of the central rear paths.
const lowFrame=generateGuides(scalp,{...rearRecipe,faceFrame:0}),highFrame=generateGuides(scalp,{...rearRecipe,faceFrame:100});
const byId=new Map(lowFrame.map(g=>[g.id,g]));
const fringe=highFrame.filter(g=>g.region==='Fringe'&&byId.has(g.id));
assert(fringe.length>30);
assert(fringe.every(g=>g.points[0].distanceTo(g.root)>=.0449&&g.points[0].distanceTo(g.root)<=.0551));
const displacement=fringe.reduce((sum,g)=>sum+g.points.at(-1).distanceTo(byId.get(g.id).points.at(-1)),0)/fringe.length;
assert(displacement>.1);
for(const g of highFrame.filter(g=>g.region==='Back'&&Math.abs(g.root.x)<.15&&byId.has(g.id)))assert(g.points.at(-1).distanceTo(byId.get(g.id).points.at(-1))<1e-6);
assert.equal(normalizeHairRecipe({}).faceFrame,65);
console.log('Front root attachment, editable face framing, and independent rear flow passed');

// The scalp shell must be continuous regardless of the part location;
// the narrow seam is now alpha-masked, not whole deleted quads.
const fullCap=96*(24*2-1);
for(const part of [-60,-45,0,45,60]){
 const recipe=normalizeHairRecipe({...rearRecipe,part,partExposure:100});
 const cap=generateHairGeometry(scalp,recipe,[]);
 assert.equal(cap.faces.length,fullCap,'Part removed scalp quads');
 const opacity=(x,z,s=recipe)=>scalpPartAlpha(Math.atan2(x,z),Math.asin(Math.hypot(x,z)),s);
 for(let z=.13;z<=.60;z+=.025){
  assert(opacity(part/100,z)<.5,'Part mask breaks along its center');
  assert.equal(opacity(part/100+.04,z),1,'Part mask leaks away from seam');
 }
 assert.equal(opacity(part/100,-.30),1,'Part leaks down rear');
 assert.equal(opacity(part/100,.40,{...recipe,partLength:0}),1);
 assert.equal(opacity(part/100,.40,{...recipe,partExposure:0}),1);
}
assert(generateHairGeometry(scalp,masked,[]).faces.length<fullCap,'Paint erasing must still remove coverage');
assert.equal(normalizeHairRecipe({}).partExposure,0);
console.log('Continuous scalp geometry, optional part exposure, and editable paint coverage passed');

// Straight hair reveals abrupt shoulder routing and ribbon-frame flips
// that are less obvious in wavy hair. Test every built-in preset.
for(const name of ['straight','loose','bob','short']){
 const recipe=hairPreset(name),paths=generateGuides(scalp,recipe);
 let maxTurn=0,contacts=0,penetrations=0;
 for(const guide of paths){
  for(let j=1;j<guide.points.length-1;j++){
   const prev=guide.points[j].clone().sub(guide.points[j-1]),next=guide.points[j+1].clone().sub(guide.points[j]);
   if(prev.lengthSq()>1e-9&&next.lengthSq()>1e-9)maxTurn=Math.max(maxTurn,prev.angleTo(next)*180/Math.PI);
  }
  if(name==='straight'||name==='loose')for(const p of guide.points.filter(p=>p.y<scalp.center.y-.65)){
   const z=(guide.routeRear?scalp.rearDepth:scalp.frontDepth)(p.x,p.y);
   if(!Number.isFinite(z))continue;contacts++;if((p.z-z)*(guide.routeRear?-1:1)<-.01)penetrations++;
  }
 }
 assert(maxTurn<60,name+' guide has an abrupt bend: '+maxTurn);
 if(name==='straight'||name==='loose')assert(contacts>1000&&penetrations===0,name+' had centerline body intersections');
 const mesh=generateHairGeometry(scalp,recipe,paths);
 for(const guide of paths){const {start,across}=mesh.hairCardRanges.find(r=>r.id===guide.id);let last=null;for(let i=0;i<guide.points.length;i++){
  const cross=mesh.vertices[start+i*across+across-1].clone().sub(mesh.vertices[start+i*across]).normalize();
  if(last)assert(cross.dot(last)>-.001,'Ribbon frame flips sign');last=cross;
 }}
 console.log(name+' max turn '+maxTurn.toFixed(1)+' degrees; '+penetrations+'/'+contacts+' sampled torso intersections');
}

// Gathered hairstyles have scalp-root cards and closed-looking bundle
// meshes in their own opaque strand material. The original recipe
// format, painted coverage, and morphology-based fitting remain intact.
for(const [preset,tubes] of [['highbun',4],['lowbun',4],['braid',3],['doublebraid',6],['ponytail',11]]){
 const recipe=hairPreset(preset),normalized=normalizeHairRecipe(JSON.parse(JSON.stringify(recipe))),paths=generateGuides(scalp,normalized),bundles=paths.filter(g=>g.tube),geo=generateHairGeometry(scalp,recipe,paths);
 assert.equal(normalized.preset,preset);assert.equal(normalized.style,recipe.style);
 assert.equal(bundles.length,tubes);assert(paths.filter(g=>g.gather).length>200);
 assert(geo.faces.some(f=>f.materialIndex===2));assert(geo.faces.length<65000);
 assert(geo.vertices.every(v=>Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z)));
 assert.equal(geo.faces.length,geo.faceVertexUvs[0].length);
 assert.deepEqual(paths.map(g=>g.id),generateGuides(scalp,recipe).map(g=>g.id));
 const erased={...recipe,coverage:Array(NX*NY).fill(0)};assert.equal(generateGuides(scalp,erased).length,0);assert.equal(generateHairGeometry(scalp,erased,[]).faces.length,0);
 if(recipe.style==='doubleBraid'){const a=bundles[0].points.at(-1),b=bundles[3].points.at(-1);assert(Math.abs(a.x-b.x)>.4);}
 if(recipe.style==='braid'){const shorter=generateGuides(scalp,{...recipe,braidLength:15}).find(g=>g.tube);assert(shorter.points.at(-1).y>bundles[0].points.at(-1).y+1);}
 if(recipe.style==='ponytail'){const shorter=generateGuides(scalp,{...recipe,ponyLength:15}).find(g=>g.tube);assert(shorter.points.at(-1).y>bundles[0].points.at(-1).y+1);const wider=generateGuides(scalp,{...recipe,ponyWidth:9}).find(g=>g.tube);assert(Math.max(...wider.radii)>Math.max(...bundles[0].radii));}
 if(recipe.style==='bun'){const larger=generateGuides(scalp,{...recipe,bunSize:14}).find(g=>g.kind==='bunCore');assert(Math.max(...larger.radii)>Math.max(...bundles[0].radii));}
 console.log(preset,paths.length+' guides',geo.faces.length+' faces',bundles.length+' bundles');
}
assert.equal(normalizeHairRecipe({name:'Long straight'}).style,'loose');
assert.equal(normalizeHairRecipe({name:'Long straight'}).preset,'straight');

// Elastic placement is defined at the scalp, not a fractional index in
// the tail. Its ring is closed and shares the squeezed neck cross-section.
for(const tieHeight of [10,60,95])for(const ponyWidth of [2,5,9]){
 const recipe={...hairPreset('ponytail'),tieHeight,ponyWidth},paths=generateGuides(scalp,recipe),band=paths.find(g=>g.kind==='ponyTie'),core=paths.find(g=>g.kind==='ponytail'),short=generateGuides(scalp,{...recipe,ponyLength:12}).find(g=>g.kind==='ponyTie'),long=generateGuides(scalp,{...recipe,ponyLength:65}).find(g=>g.kind==='ponyTie');
 assert(band.closed&&band.material===3);
 assert(band.points.every((p,i)=>p.distanceTo(short.points[i])<1e-8&&p.distanceTo(long.points[i])<1e-8),'Tie moves with length');
 const origin=band.points.reduce((p,q)=>p.add(q),new THREE.Vector3()).multiplyScalar(1/band.points.length),radius=band.points[0].distanceTo(origin);
 const j=core.points.reduce((best,p,i)=>p.distanceTo(origin)<core.points[best].distanceTo(origin)?i:best,0);
 assert(core.points[j].distanceTo(origin)<1e-7,'Elastic is not at actual neck');
 assert(core.radii[j]<radius&&core.radii[j]<Math.max(...core.radii),'Hair is not compressed at tie');
 const locks=paths.filter(g=>g.kind==='ponytail').slice(1);
 assert(locks.every(g=>{const edge=g.points[j].distanceTo(origin)+g.radii[j];return edge>=radius-band.radii[0]-.005&&edge<=radius+band.radii[0]+.005;}),'Elastic does not fit the lock cross-section');
 const geo=generateHairGeometry(scalp,recipe,[band]),edges=new Map();
 for(const f of geo.faces.filter(f=>f.materialIndex===3))for(const [a,b] of [[f.a,f.b],[f.b,f.c],[f.c,f.a]]){const key=Math.min(a,b)+':'+Math.max(a,b);edges.set(key,(edges.get(key)||0)+1);}
 assert(edges.size>0&&[...edges.values()].every(n=>n===2),'Elastic is not a watertight ring');
}
console.log('Ponytail elastic: length-independent placement, compressed neck, contact fit and closed mesh passed');

// Side editing stays local and recipe-compatible; the ear arch remains
// above the pinna even when sideburns and general coverage are maximized.
for(const preset of ['ponytail','lowbun','highbun','braid','doublebraid']){
 const r=hairPreset(preset),a=73*Math.PI/180,ear=98*Math.PI/180,temple=43*Math.PI/180;
 const left={...r,sides:{...r.sides,Left:{...r.sides.Left,sideburn:100,temple:100,ear:100,fullness:90,loose:100,length:14}}};
 const right={...r,sides:{...r.sides,Left:{...r.sides.Left,sideburn:0,temple:0,ear:0,fullness:0}}};
 assert(hairlineAngle(a,left)>hairlineAngle(a,right)+.25,'Sideburn has insufficient range');
 assert(hairlineAngle(temple,left)<hairlineAngle(temple,right)-.15,'Temple shape is not adjustable');
 assert(hairlineAngle(ear,left)<hairlineAngle(ear,right),'Ear clearance has no effect');
 for(const q of [a,ear,temple])assert.equal(hairlineAngle(-q,left),hairlineAngle(-q,r),'Opposite side changed');
 assert(hairlineAngle(ear,{...right,hairline:20})<106*Math.PI/180,'Hairline covers ear');
 const normalized=normalizeHairRecipe(JSON.parse(JSON.stringify(left))),paths=generateGuides(scalp,normalized),locks=paths.filter(g=>g.sideLock);
 assert(locks.length>10&&locks.every(g=>g.region==='Left'));
 const shorter=generateGuides(scalp,{...left,sides:{...left.sides,Left:{...left.sides.Left,length:4}}}).find(g=>g.id===locks[0].id);
 assert(shorter.points.at(-1).y>locks[0].points.at(-1).y+.3,'Loose strand length has no effect');
 const erased={...left,coverage:Array(NX*NY).fill(0)};assert.equal(generateGuides(scalp,erased).length,0);
 const geo=generateHairGeometry(scalp,normalized,paths);assert(geo.vertices.every(v=>Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z)));
 assert(geo.faces.length<65000);
}
const loose=hairPreset('loose');assert.equal(hairlineAngle(.9,loose),hairlineAngle(.9,{...loose,sides:{Left:{temple:100},Right:{sideburn:100}}}));
console.log('Gathered sides: independent temple/ear/sideburn controls, optional locks, old recipe compatibility and coverage passed');

// No automatically generated stray edge locks, regardless of softness.
// Ordinary gathered ribbons must not extend past the front/side edge.
for(const preset of ['ponytail','lowbun','highbun','braid','doublebraid']){
 const r={...hairPreset(preset),edgeSoftness:100,cardWidth:30},paths=generateGuides(scalp,r),g=generateHairGeometry(scalp,r,paths);
 assert(paths.every(p=>!p.edgeWisp&&!p.sideLock),'Unrequested loose edge strands');
 let offset=97*25;
 for(const guide of paths){
  if(!guide.gather)break;
  for(let j=0;j<guide.points.length*3;j++){
   const q=scalpCoords(scalp,g.vertices[offset+j],r),degrees=Math.abs(q.a)*180/Math.PI;
   if(degrees<125)assert(q.v<=1.003,'Gathered card escaped hairline: '+q.v);
  }
  offset+=guide.points.length*3;
 }
}
console.log('Gathered edge: no random strands and no temple/ear ribbon overhang passed');

// Painting outside the original cap must add actual scalp geometry and
// new root IDs, without moving any pre-existing roots or the opposite side.
for(const preset of ['ponytail','lowbun','braid','loose','straight']){
 const recipe=hairPreset(preset),before=generateGuides(scalp,recipe);
 const old={...recipe};delete old.growth;
 assert.equal(growthBoundary(Math.PI,old),1);
 assert.equal(normalizeHairRecipe(old).growth.length,GROWTH_NX*GROWTH_NY);
 assert(recipe.growth.every(x=>x===0));
 const v=Math.min(1.14,growthPaintLimit(Math.PI,recipe)-.02);
 paintCoverage(recipe,.5,v,.1,100);
 assert(hasExtendedGrowth(recipe)&&growthBoundary(Math.PI,recipe)>1.10);
 assert.equal(growthBoundary(0,recipe),1);
 assert(recipe.coverage.every(x=>x===100));
 const after=generateGuides(scalp,recipe);
 const extras=after.filter(g=>g.root&&scalpCoords(scalp,g.root,recipe).v>1.02);
 assert(extras.length>0,preset+' no new roots');
 for(const guide of before.filter(g=>g.root)){const match=after.find(g=>g.id===guide.id);assert(match&&match.root.distanceTo(guide.root)<1e-9,'Original root moved');}
 const geo=generateHairGeometry(scalp,recipe,after);
 const added=geo.faces.filter(f=>f.materialIndex===1&&[f.a,f.b,f.c].every(i=>scalpCoords(scalp,geo.vertices[i],recipe).v>1.02));
 assert(added.length>0,preset+' missing new underlayer');
 assert.deepEqual(normalizeHairRecipe(JSON.parse(JSON.stringify(recipe))).growth,recipe.growth);
 paintCoverage(recipe,.5,v,.23,0);
 assert(!hasExtendedGrowth(recipe),'Extended growth was not erased');
 assert.equal(growthBoundary(Math.PI,recipe),1);
 console.log(preset, extras.length,'new roots',added.length,'extended scalp triangles');
}
console.log('Outside-hairline growth: local nape geometry, deterministic roots, recipe persistence, old recipe compatibility and erase passed');

// Groom operations affect guide paths, not scalp roots or growth coverage.
const groomRecipe=hairPreset('loose'),original=generateGuides(scalp,groomRecipe);
const front=original.filter(g=>g.region==='Fringe'&&g.root.x>scalp.center.x+.12&&g.points.at(-1).z>scalp.center.z-.1);
assert(front.length>5);
const ids=front.map(g=>g.id),others=original.filter(g=>!ids.includes(g.id)),baseCap=generateHairGeometry(scalp,groomRecipe,[]);
groomOperation(groomRecipe,ids,'tuck',100);
const groomed=generateGuides(scalp,groomRecipe);
for(const g of front){
 const styled=groomed.find(x=>x.id===g.id);
 assert(styled.root.distanceTo(g.root)<1e-9&&styled.points[0].distanceTo(g.points[0])<1e-9,'Tuck moved root');
 assert(styled.points.at(-1).z<scalp.center.z-.10,'Tucked lock does not hang behind ear');
 assert(styled.points.every(p=>[p.x,p.y,p.z].every(Number.isFinite)));
}
for(const g of others)assert(groomed.find(x=>x.id===g.id).points.every((p,i)=>p.distanceTo(g.points[i])<1e-9),'Unselected lock moved');
const savedGroom=normalizeHairRecipe(JSON.parse(JSON.stringify(groomRecipe)));
assert.equal(savedGroom.guides[ids[0]].tuck,100);
groomOperation(groomRecipe,ids,'hide');
const hidden=generateGuides(scalp,groomRecipe),beforeMesh=generateHairGeometry(scalp,savedGroom,groomed),hiddenMesh=generateHairGeometry(scalp,groomRecipe,hidden);
assert.equal(hidden.filter(g=>g.hidden).length,ids.length);
assert.equal(beforeMesh.faces.length-hiddenMesh.faces.length,beforeMesh.hairCardRanges.filter(r=>ids.includes(r.id)).reduce((sum,r)=>sum+r.faceCount,0));
assert.equal(baseCap.faces.length,hiddenMesh.faces.filter(f=>f.materialIndex===1).length);
groomOperation(groomRecipe,ids,'restore');assert(generateGuides(scalp,groomRecipe).every(g=>!g.hidden));
groomOperation(groomRecipe,ids,'cut',60);groomOperation(groomRecipe,ids,'smooth',100);
const cut=generateGuides(scalp,groomRecipe),length=pts=>pts.slice(1).reduce((sum,p,i)=>sum+p.distanceTo(pts[i]),0);
for(const id of ids){const a=groomed.find(g=>g.id===id),b=cut.find(g=>g.id===id);assert(length(b.points)<length(a.points)*.79);assert(b.points[0].distanceTo(a.points[0])<1e-9);}
groomOperation(groomRecipe,ids,'reset');assert.deepEqual(groomRecipe.guides,{});
assert(groomRecipe.coverage.every(v=>v===100)&&!hasExtendedGrowth(groomRecipe));
console.log('Groom: ear tuck, isolated selection, preserved roots, hidden geometry, restore, cut, smooth, recipe round-trip passed');

const broadRecipe=hairPreset('loose'),broadIds=original.filter(g=>['Fringe','Left','Right'].includes(g.region)).map(g=>g.id);
groomOperation(broadRecipe,broadIds,'tuck');
for(const g of generateGuides(scalp,broadRecipe).filter(g=>broadIds.includes(g.id))){
 for(let i=2;i<g.points.length;i++){
  const a=g.points[i].clone().sub(g.points[i-1]),b=g.points[i-1].clone().sub(g.points[i-2]);
  assert(a.angleTo(b)<70*Math.PI/180,'Tuck creates a sharp reversal at '+g.id);
 }
}
console.log('Wide front-and-side tuck: no sharp guide reversals');

// Legacy recipes keep the original flow. New group controls use stable
// root IDs; adjacent locks share wave parameters, not coincident roots.
const legacy=hairPreset('loose');for(const k of ['lockCoherence','rootVolume','midVolume','endVolume','hairlineFeather'])delete legacy[k];
assert.equal(normalizeHairRecipe(legacy).lockCoherence,0);
const natural=hairPreset('loose'),naturalPaths=generateGuides(scalp,natural),legacyPaths=generateGuides(scalp,legacy);
assert.deepEqual(naturalPaths.map(g=>g.id),legacyPaths.map(g=>g.id));
const groups=new Map();
for(const g of naturalPaths){const group=groups.get(g.lockId)||[];group.push(g);groups.set(g.lockId,group);assert(g.root.distanceTo(legacyPaths.find(x=>x.id===g.id).root)<1e-9);}
assert(groups.size>10&&groups.size<naturalPaths.length/2);
for(const group of groups.values())assert(group.every(g=>g.lock.phase===group[0].lock.phase&&g.lock.spacing===group[0].lock.spacing));
assert(naturalPaths.some(g=>g.points[9].distanceTo(legacyPaths.find(x=>x.id===g.id).points[9])>.04));
assert.deepEqual(normalizeHairRecipe(JSON.parse(JSON.stringify(natural))).lockCoherence,natural.lockCoherence);
for(const field of ['rootVolume','midVolume','endVolume']){
 const edited=generateGuides(scalp,{...natural,[field]:90});
 assert(edited.some(g=>g.points.slice(1).some((p,i)=>p.distanceTo(naturalPaths.find(x=>x.id===g.id).points[i+1])>.025)));
 assert(edited.every(g=>g.points[0].distanceTo(naturalPaths.find(x=>x.id===g.id).points[0])<1e-9));
}
console.log('Natural locks: persistent groups, unchanged roots, independent volume envelopes and legacy compatibility passed');

const routeIds=naturalPaths.filter(g=>['Fringe','Left','Right'].includes(g.region)).map(g=>g.id);
for(const route of ['overEar','frontShoulder','backShoulder']){
 const r=hairPreset('loose');groomOperation(r,routeIds,'route',route);
 const styled=generateGuides(scalp,r);
 let checked=0,penetrated=0,turn=0;
 for(const g of styled.filter(g=>routeIds.includes(g.id))){
  const original=naturalPaths.find(x=>x.id===g.id),sign=Math.sign(g.root.x)||1,ear=scalp.earLandmark(sign);
  assert(g.points[0].distanceTo(original.points[0])<1e-9);
  for(let i=1;i<g.points.length;i++){
   const v=g.points[i];if(i>1){const a=v.clone().sub(g.points[i-1]),b=g.points[i-1].clone().sub(g.points[i-2]);turn=Math.max(turn,a.angleTo(b)*180/Math.PI);}
   if(Math.abs(v.y-ear.y)<.30&&Math.abs(v.z-ear.z)<.20){const surface=scalp.sideDepth(v.z,v.y,sign);if(Number.isFinite(surface)){checked++;if((v.x-surface)*sign<-.015)penetrated++;}}
  }
  const end=g.points.at(-1),z=(route==='frontShoulder'?scalp.frontDepth:scalp.rearDepth)(end.x,end.y);
  if(end.y<scalp.center.y-.75&&Number.isFinite(z))assert((end.z-z)*(route==='frontShoulder'?1:-1)>=-.015,'Shoulder collision');
 }
 assert(checked>100&&penetrated===0,route+' pinna contact '+penetrated+'/'+checked);
 assert(turn<75,route+' sharp turn '+turn);
 assert.equal(normalizeHairRecipe(JSON.parse(JSON.stringify(r))).guides[routeIds[0]].route,route);
 groomOperation(r,routeIds,'route','');assert(generateGuides(scalp,r).every((g,i)=>g.points.every((v,j)=>v.distanceTo(naturalPaths[i].points[j])<1e-9)));
 console.log(route+': '+checked+' ear samples, no penetrations, max turn '+turn.toFixed(1));
}

const sculptIds=naturalPaths.filter(g=>g.region==='Fringe'&&g.root.x>scalp.center.x+.15&&g.points.at(-1).z>scalp.center.z+.1).slice(0,20).map(g=>g.id);
assert.equal(sculptIds.length,20);
const sculptChanges=new Map(sculptIds.map(id=>[id,Array.from({length:19},(_,i)=>[0,0,-1.4*Math.max(0,Math.min(1,(i-8)/5))])]));
const sculptRecipe=hairPreset('loose');
for(const preserve of [true,false]){
 const sr=hairPreset('loose');editSculpt(sr,sculptIds,sculptChanges,preserve);
 const edited=generateGuides(scalp,sr);
 for(const g of edited){
  const old=naturalPaths.find(a=>a.id===g.id);
  if(!sculptIds.includes(g.id)){assert(g.points.every((p,i)=>p.distanceTo(old.points[i])<1e-9));continue;}
  assert(g.points[0].distanceTo(old.points[0])<1e-9&&g.points[3].distanceTo(old.points[3])<1e-9);
  assert(g.points.at(-1).z<old.points.at(-1).z-.5);
  assert(length(g.points)/length(old.points)<1.35);
  for(let i=2;i<19;i++)assert(g.points[i].clone().sub(g.points[i-1]).angleTo(g.points[i-1].clone().sub(g.points[i-2]))<75*Math.PI/180);
 }
 const restored=generateGuides(scalp,normalizeHairRecipe(JSON.parse(JSON.stringify(sr))));
 assert(edited.every((g,i)=>g.points.every((p,j)=>p.distanceTo(restored[i].points[j])<.0002)));
 assert.equal(generateHairGeometry(scalp,sr,edited).faces.length,generateHairGeometry(scalp,natural,naturalPaths).faces.length);
 const reset=new Map(sculptIds.map(id=>[id,Array.from({length:19},()=>[1,0,0])]));
 editSculpt(sr,sculptIds,reset,true,true);
 assert(generateGuides(scalp,sr).every((g,i)=>g.points.every((p,j)=>p.distanceTo(naturalPaths[i].points[j])<1e-9)));
}
assert.deepEqual(normalizeSculpt([[1,2,3]]),[]);
console.log('Segment sculpt: root isolation, lower-lock motion, curvature, length tolerance, recipe round-trip, reset and constant face count passed');

// Rounded relief uses more cross-section samples only for selected accent
// cards. Existing recipes without the controls keep original geometry.
const oldRecipe={...natural};for(const k of ['lockRoundness','lockDefinition','lockContrast','edgeBlend'])delete oldRecipe[k];
const oldNormalized=normalizeHairRecipe(oldRecipe);
for(const k of ['lockRoundness','lockDefinition','lockContrast','edgeBlend'])assert.equal(oldNormalized[k],0);
const oldMesh=generateHairGeometry(scalp,oldNormalized),roundedMesh=generateHairGeometry(scalp,natural,naturalPaths);
assert(oldMesh.hairCardRanges.every(r=>r.across===3));
assert(roundedMesh.hairCardRanges.some(r=>r.across===5)&&roundedMesh.hairCardRanges.some(r=>r.across===3));
assert(roundedMesh.faces.length<65000&&roundedMesh.faces.length<oldMesh.faces.length*1.35);
const range=roundedMesh.hairCardRanges.find(r=>r.across===5),flatMesh=generateHairGeometry(scalp,{...natural,lockRoundness:0},naturalPaths),flatRange=flatMesh.hairCardRanges.find(r=>r.id===range.id);
const arch=(geo,r,j)=>geo.vertices[r.start+j*r.across+(r.across-1)/2].distanceTo(geo.vertices[r.start+j*r.across].clone().lerp(geo.vertices[r.start+j*r.across+r.across-1],.5));
assert(arch(roundedMesh,range,8)>arch(flatMesh,flatRange,8)*2);
const volumeRecipe=hairPreset('loose'),weights=Array.from({length:19},(_,i)=>i>=7&&i<=11?1:0),selection=new Map([[range.id,weights]]);
editSculptVolume(volumeRecipe,selection,.3);
const volPaths=generateGuides(scalp,volumeRecipe),volMesh=generateHairGeometry(scalp,volumeRecipe,volPaths);
const vr=volMesh.hairCardRanges.find(r=>r.id===range.id);
const span=(geo,r,j)=>geo.vertices[r.start+j*r.across].distanceTo(geo.vertices[r.start+j*r.across+r.across-1]);
assert(Math.abs(span(volMesh,vr,9)/span(roundedMesh,range,9)-1.3)<1e-6);
assert(Math.abs(span(volMesh,vr,3)-span(roundedMesh,range,3))<1e-9);
assert(volPaths.every((p,i)=>p.points.every((v,j)=>v.distanceTo(naturalPaths[i].points[j])<1e-9)));
assert.equal(normalizeHairRecipe(JSON.parse(JSON.stringify(volumeRecipe))).guides[range.id].sculptVolume[9],.3);
editSculptVolume(volumeRecipe,selection,0,true);assert(volumeRecipe.guides[range.id].sculptVolume.every(v=>v===0));
assert.deepEqual(normalizeSculptVolume([1]),[]);
assert.equal(hairlineEdgeAlpha(0,0,natural),0);
assert.equal(hairlineEdgeAlpha(1,.15,natural),1);
assert(Array.from({length:360},(_,i)=>hairlineEdgeAlpha(i*Math.PI/180,.012,natural)).some(v=>v>0&&v<1));
console.log('Rounded lock profiles: '+oldMesh.faces.length+' → '+roundedMesh.faces.length+' faces; local volume, legacy compatibility and tapered alpha passed');
