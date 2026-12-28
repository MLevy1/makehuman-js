/* Hair Studio: a deterministic recipe generates scalp-attached guides and
   game-ready textured ribbons. Native character coordinates are decimeters. */
import * as THREE from 'three';
import {SurfaceIndex} from './layer-stack.js';
export const HAIR_HANDOFF='parametric-hair-return-v1',HAIR_SOURCE='parametric-hair-source-v1';
export const REGIONS=['Crown','Fringe','Left','Right','Back','Nape'];
export const NX=40,NY=20;
export const GROWTH_NX=80,GROWTH_NY=28,GROWTH_RANGE=.70;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),num=(v,d,a,b)=>Number.isFinite(v)?clamp(v,a,b):d,rad=x=>x*Math.PI/180;
const hash=(n)=>{let x=Math.imul(n+127,0x9e3779b1);x^=x>>>16;x=Math.imul(x,0x85ebca6b);x^=x>>>13;return (x>>>0)/4294967296;};
const hex=(v,d)=>typeof v==='string'&&/^#[a-f0-9]{6}$/i.test(v)?v:d;
export const sideDefaults=()=>({temple:35,sideburn:40,ear:50,fullness:18,loose:0,length:8,wave:20});
const regional=()=>({length:100,volume:100,wave:100,density:100,sweep:0});
export function hairPreset(name='loose'){
 const common={format:'parametric-hair-1',name:'Shoulder-length waves',preset:'loose',style:'loose',tieHeight:45,tieOffset:0,tieSpacing:65,bunSize:9,bunTwist:65,bunFullness:65,sleekness:75,ponyLength:36,ponyWidth:5,ponyWave:12,braidLength:34,braidWidth:5,braidPitch:5,sides:{Left:sideDefaults(),Right:sideDefaults()},edgeSoftness:65,lockCoherence:62,lockSize:4,rootVolume:28,midVolume:22,endVolume:5,hairlineFeather:22,lockRoundness:65,lockDefinition:48,lockContrast:40,edgeBlend:55,seed:219, length:30,density:80,volume:45,wave:60,wavelength:9,part:-32,partLength:70,partExposure:0,faceFrame:65,sweep:8,layering:40,taper:62,hairline:3,cardWidth:13,color:'#62452f',highlight:'#a77b52',highlights:26,coverage:Array(NX*NY).fill(100),growth:Array(GROWTH_NX*GROWTH_NY).fill(0),regions:Object.fromEntries(REGIONS.map(r=>[r,regional()])),guides:{}};
 if(name==='bob')return {...common,name:'Side-parted bob',preset:'bob',length:19,wave:12,layering:18,part:-25,volume:35};
 if(name==='straight')return {...common,name:'Long straight',preset:'straight',lockCoherence:32,lockDefinition:26,lockRoundness:46,rootVolume:12,midVolume:8,endVolume:0,length:43,wave:5,layering:16,part:0,volume:25};
 if(name==='short')return {...common,name:'Short swept hair',preset:'short',lockCoherence:0,lockRoundness:0,lockDefinition:0,lockContrast:0,edgeBlend:0,rootVolume:0,midVolume:0,endVolume:0,length:9,wave:15,layering:38,part:-40,volume:18};
 if(name==='highbun')return {...common,name:'High bun',preset:'highbun',style:'bun',partLength:0,part:0,tieHeight:90,volume:18};
 if(name==='lowbun')return {...common,name:'Low bun',preset:'lowbun',style:'bun',partLength:60,part:-20,tieHeight:20,volume:18};
 if(name==='ponytail')return {...common,name:'Ponytail',preset:'ponytail',style:'ponytail',partLength:0,part:0,tieHeight:60,volume:18};
 if(name==='braid')return {...common,name:'Single braid',preset:'braid',style:'braid',partLength:60,part:0,tieHeight:17,volume:18};
 if(name==='doublebraid')return {...common,name:'Twin braids',preset:'doublebraid',style:'doubleBraid',partLength:100,part:0,tieHeight:25,braidWidth:4,braidLength:31,volume:18};
 return common;
}
export function normalizeHairRecipe(s={}){
 const d=hairPreset();const out={...d,name:typeof s?.name==='string'?s.name.slice(0,80):d.name,seed:Math.round(num(s?.seed,d.seed,0,1e9)),color:hex(s?.color,d.color),highlight:hex(s?.highlight,d.highlight)};
 const keys=['loose','bob','straight','short','highbun','lowbun','braid','doublebraid','ponytail'];
 out.preset=keys.includes(s?.preset)?s.preset:keys.find(k=>hairPreset(k).name===s?.name)||'loose';
 out.style=['loose','bun','braid','doubleBraid','ponytail'].includes(s?.style)?s.style:hairPreset(out.preset).style;
 for(const [k,a,b] of [['tieHeight',0,100],['tieOffset',-75,75],['tieSpacing',25,100],['bunSize',5,14],['bunTwist',0,100],['bunFullness',0,100],['sleekness',0,100],['edgeSoftness',0,100],['lockRoundness',0,100],['lockDefinition',0,100],['lockContrast',0,100],['edgeBlend',0,100],['lockCoherence',0,100],['lockSize',2,8],['rootVolume',0,100],['midVolume',0,100],['endVolume',0,100],['hairlineFeather',0,100],['ponyLength',12,65],['ponyWidth',2,9],['ponyWave',0,100],['braidLength',12,58],['braidWidth',2,8],['braidPitch',3,10],['length',4,65],['density',10,100],['volume',0,100],['wave',0,100],['wavelength',3,24],['part',-75,75],['partLength',0,100],['partExposure',0,100],['faceFrame',0,100],['sweep',-100,100],['layering',0,100],['taper',0,100],['hairline',-20,20],['cardWidth',5,30],['highlights',0,100]])out[k]=num(s?.[k],d[k],a,b);
 // Legacy recipes retain their original silhouette until the new controls
 // are enabled; new presets have a modest grouped-lock structure.
 for(const k of ['lockCoherence','rootVolume','midVolume','endVolume','hairlineFeather','lockRoundness','lockDefinition','lockContrast','edgeBlend'])if(s?.[k]===undefined)out[k]=0;
 for(const side of ['Left','Right'])for(const [k,a,b] of [['temple',0,100],['sideburn',0,100],['ear',0,100],['fullness',0,100],['loose',0,100],['length',2,28],['wave',0,100]])out.sides[side][k]=num(s?.sides?.[side]?.[k],d.sides[side][k],a,b);
 if(Array.isArray(s?.coverage)&&s.coverage.length===NX*NY)out.coverage=s.coverage.map(v=>Math.round(num(v,100,0,100)));
 if(Array.isArray(s?.growth)&&s.growth.length===GROWTH_NX*GROWTH_NY)out.growth=s.growth.map(v=>Math.round(num(v,0,0,100)));
 for(const r of REGIONS){const v=s?.regions?.[r];for(const [k,a,b] of [['length',20,180],['volume',0,200],['wave',0,200],['density',0,150],['sweep',-90,90]])out.regions[r][k]=num(v?.[k],d.regions[r][k],a,b);}
 for(const [key,g] of Object.entries(s?.guides||{}).slice(0,2000))if(/^\d+:\d+:\d+$/.test(key))out.guides[key]={length:num(g?.length,100,20,180),sweep:num(g?.sweep,0,-120,120),lift:num(g?.lift,0,-50,100),hidden:g?.hidden===true,tuck:num(g?.tuck,0,0,100)>0?100:0,route:['overEar','frontShoulder','backShoulder'].includes(g?.route)?g.route:'',smooth:num(g?.smooth,0,0,100),cut:num(g?.cut,100,5,100),sculpt:normalizeSculpt(g?.sculpt),sculptLength:g?.sculptLength!==false,sculptVolume:normalizeSculptVolume(g?.sculptVolume)};
 return out;
}
export function normalizeParametricHair(s){return s?.recipe?{visible:s.visible!==false,recipe:normalizeHairRecipe(s.recipe)}:null;}
const gaussian=(x,c,w)=>Math.exp(-Math.pow((x-c)/w,2));
const sideName=a=>Math.sin(a)>=0?'Left':'Right';
const angleDegrees=a=>Math.abs(Math.atan2(Math.sin(a),Math.cos(a)))*180/Math.PI;
const sideRecipe=(a,s)=>s.sides?.[sideName(a)]||sideDefaults();
export function hairlineAngle(a,s){
 const front=Math.cos(a),base=front>=0?88-30*front+3*Math.sin(a)**2*front:88-28*front;
 if(!s.style||s.style==='loose')return rad(base+s.hairline+1.4*Math.sin(a*5)+.7*Math.cos(a*11));
 const degrees=angleDegrees(a),side=sideRecipe(a,s),sideWeight=smooth(degrees/20)*smooth((180-degrees)/20);
 // Localized temporal recession, a preauricular point, an arch over
 // the ear and a separate transition behind it. Left/right curves
 // meet continuously at forehead and nape.
 const temple=(1+side.temple*.13)*gaussian(degrees,43,17);
 const sideburn=(2+side.sideburn*.32)*gaussian(degrees,74,13.5);
 const ear=(side.ear-50)*.22*gaussian(degrees,96,12);
 const posterior=6*gaussian(degrees,122,17);
 let limit=base+s.hairline+3+sideWeight*(-temple+sideburn-ear)+posterior;
 // Do not let a high general hairline/long sideburn swallow the pinna.
 // The guide and underlayer both obey the same smooth ear envelope.
 const keepEar=gaussian(degrees,98,13),ceiling=103+(1-keepEar)*42;
 limit=Math.min(limit,ceiling);
 return rad(clamp(limit+.8*Math.sin(a*7)+.6*Math.cos(a*13),44,133));
}
function sideLift(a,s){
 if(!s.style||s.style==='loose')return 0;
 const degrees=angleDegrees(a);return sideRecipe(a,s).fullness*.00165*gaussian(degrees,69,34)*smooth(degrees/20)*smooth((180-degrees)/20);
}
export function regionAt(a,p){if(p<rad(34))return 'Crown';if(Math.cos(a)>.58)return 'Fringe';if(Math.cos(a)<-.62)return p>rad(89)?'Nape':'Back';return Math.sin(a)>0?'Left':'Right';}
const dir=(a,p)=>new THREE.Vector3(Math.sin(a)*Math.sin(p),Math.cos(p),Math.cos(a)*Math.sin(p));
const azimuth=v=>Math.atan2(v.x,v.z);
const normAngle=a=>((a/(Math.PI*2))%1+1)%1;
// Keep paint on the head/upper nape, not the eyes, pinnae, or torso.
// Values are relative to the current preset hairline, so existing recipes
// and hairline controls retain their original coordinate system.
export function growthPaintLimit(a,s){
 const deg=angleDegrees(a),safe=82+35*smooth(deg/65)+34*smooth((deg-104)/43)-12*gaussian(deg,98,12);
 return clamp(rad(safe)/hairlineAngle(a,s),1,1+GROWTH_RANGE);
}
const profileCache=new WeakMap();
function growthProfile(s){
 const old=profileCache.get(s);if(old&&old.array===s.growth)return old.values;
 const values=Array(GROWTH_NX).fill(1);
 if(s.growth)for(let x=0;x<GROWTH_NX;x++)for(let y=GROWTH_NY-1;y>=0;y--)if(s.growth[y*GROWTH_NX+x]>=35){values[x]=1+(y+1)*GROWTH_RANGE/GROWTH_NY;break;}
 profileCache.set(s,{array:s.growth,values});return values;
}
export function growthBoundary(a,s){
 const values=growthProfile(s),x=normAngle(a)*GROWTH_NX-.5,i=Math.floor(x),t=x-i;
 const l=values[(i+GROWTH_NX)%GROWTH_NX],r=values[(i+1+GROWTH_NX)%GROWTH_NX];
 return Math.min(growthPaintLimit(a,s),l+(r-l)*smooth(t));
}
const grownAngle=(a,s)=>hairlineAngle(a,s)*growthBoundary(a,s);
export function hasExtendedGrowth(s){return growthProfile(s).some(x=>x>1);}
function arrayAt(s,u,v){
 if(v<=1){const x=((Math.floor(u*NX)%NX)+NX)%NX,y=clamp(Math.floor(v*NY),0,NY-1);return s.coverage[y*NX+x]/100;}
 const a=u*Math.PI*2;if(!s.growth||v>growthPaintLimit(a,s)||v>growthBoundary(a,s)+.001)return 0;
 // The outer edge is represented by the interpolated angular profile;
 // the explicit mask still permits gaps or disconnected painted areas.
 const x=u*GROWTH_NX-.5,x0=Math.floor(x),tx=x-x0,y=clamp((v-1)*GROWTH_NY/GROWTH_RANGE-.5,0,GROWTH_NY-1),y0=Math.floor(y),ty=y-y0;
 const at=(ix,iy)=>s.growth[clamp(iy,0,GROWTH_NY-1)*GROWTH_NX+(ix+GROWTH_NX)%GROWTH_NX]/100;
 const lo=at(x0,y0)*(1-tx)+at(x0+1,y0)*tx,hi=at(x0,y0+1)*(1-tx)+at(x0+1,y0+1)*tx;
 return lo*(1-ty)+hi*ty;
}
export function scalpCoords(scalp,point,s){const d=point.clone().sub(scalp.center).normalize(),a=azimuth(d),p=Math.acos(clamp(d.y,-1,1));return {u:normAngle(a),v:p/hairlineAngle(a,s),a,p};}
export function paintCoverage(s,u,v,radius,value){
 const next=s.coverage.slice(),extra=(s.growth||Array(GROWTH_NX*GROWTH_NY).fill(0)).slice();
 const brush=(cu,cv)=>{const dx=Math.abs(cu-u),dy=cv-v,dist=Math.hypot(Math.min(dx,1-dx)*Math.max(.22,v)*2.2,dy);return clamp((radius-dist)/(radius*.35),0,1);};
 for(let y=0;y<NY;y++)for(let x=0;x<NX;x++){const w=brush((x+.5)/NX,(y+.5)/NY);if(w)next[y*NX+x]=Math.round(next[y*NX+x]*(1-w)+value*w);}
 for(let x=0;x<GROWTH_NX;x++){
  const cu=(x+.5)/GROWTH_NX,limit=growthPaintLimit(cu*Math.PI*2,s);
  for(let y=0;y<GROWTH_NY;y++){
   const cv=1+(y+.5)*GROWTH_RANGE/GROWTH_NY;if(cv>limit)break;
   const w=brush(cu,cv);if(w)extra[y*GROWTH_NX+x]=Math.round(extra[y*GROWTH_NX+x]*(1-w)+value*w);
  }
 }
 s.coverage=next;s.growth=extra;
}
export function createScalp(g){
 const ids=new Set();for(const f of g.faces)if((f.oldMaterialIndex??f.materialIndex)===0)for(const i of [f.a,f.b,f.c])ids.add(i);
 if(!ids.size)throw Error('No body surface for scalp fitting');
 let min=Infinity,top=-Infinity;for(const i of ids){min=Math.min(min,g.vertices[i].y);top=Math.max(top,g.vertices[i].y);}
 const height=top-min,centerY=top-height*.052,upper=[...ids].map(i=>g.vertices[i]).filter(v=>v.y>centerY+.04);
 const box=new THREE.Box3().setFromPoints(upper),center=new THREE.Vector3((box.min.x+box.max.x)/2,centerY,(box.min.z+box.max.z)/2),rx=Math.max(.25,(box.max.x-box.min.x)/2),rz=Math.max(.3,(box.max.z-box.min.z)/2),ry=top-centerY;
 const faces=g.faces.filter(f=>(f.oldMaterialIndex??f.materialIndex)===0&&Math.max(g.vertices[f.a].y,g.vertices[f.b].y,g.vertices[f.c].y)>centerY-height*.063).map(f=>[g.vertices[f.a],g.vertices[f.b],g.vertices[f.c]]);
 // Sample the fitted native scalp from its interior. Cache a spherical grid
 // so sliders regenerate guides without repeatedly tracing scalp triangles.
 const cache=new Map(),exactCache=new Map(),ray=new THREE.Ray(center,new THREE.Vector3()),hit=new THREE.Vector3();
 function trace(q){ray.direction.copy(q);let best=Infinity;
  for(const [a,b,c] of faces){const h=ray.intersectTriangle(a,b,c,false,hit);if(h){const t=h.distanceTo(center);if(t>.08&&t<best)best=t;}}
  const fallback=1/Math.sqrt((q.x/rx)**2+(q.y/ry)**2+(q.z/rz)**2);
  return Number.isFinite(best)?clamp(best,fallback*.5,fallback*1.7):fallback;
 }
 function exact(a,p){const q=dir(a,p),key=a+':'+p;let r=exactCache.get(key);if(r===undefined){r=trace(q);if(exactCache.size>6000)exactCache.clear();exactCache.set(key,r);}return center.clone().addScaledVector(q,r);}
 function sample(a,p){
  const na=Math.round(normAngle(a)*96)%96,np=clamp(Math.round(p/Math.PI*64),0,64),k=na+':'+np;
  let r=cache.get(k);const d=dir(a,p);
  if(r===undefined){r=trace(dir(na/96*Math.PI*2,np/64*Math.PI));cache.set(k,r);}
  return center.clone().addScaledVector(d,r);
 }
 // Smooth interpolation of radial samples avoids stair-stepped card roots.
 function surface(a,p){
  const x=normAngle(a)*96,y=clamp(p/Math.PI*64,0,64),ix=Math.floor(x),iy=Math.floor(y),tx=x-ix,ty=y-iy;
  const rr=(i,j)=>sample(i/96*Math.PI*2,j/64*Math.PI).distanceTo(center),lo=rr(ix,iy)*(1-tx)+rr(ix+1,iy)*tx,hi=rr(ix,Math.min(64,iy+1))*(1-tx)+rr(ix+1,Math.min(64,iy+1))*tx;
  return center.clone().addScaledVector(dir(a,p),lo*(1-ty)+hi*ty);
 }
 const upperFaces=g.faces.filter(f=>(f.oldMaterialIndex??f.materialIndex)===0&&Math.max(g.vertices[f.a].y,g.vertices[f.b].y,g.vertices[f.c].y)>top-8);
 const collision=new SurfaceIndex(g,f=>(f.oldMaterialIndex??f.materialIndex)===0&&Math.max(g.vertices[f.a].y,g.vertices[f.b].y,g.vertices[f.c].y)>top-8,.48);
 // A posterior depth field prevents rear locks from passing through the
 // neck/back where a nearest-surface query can miss deep intersections.
 const spacing=.045,depth=new Map(),frontDepthMap=new Map();
 for(const f of upperFaces){const [a,b,c]=[g.vertices[f.a],g.vertices[f.b],g.vertices[f.c]],den=(b.y-c.y)*(a.x-c.x)+(c.x-b.x)*(a.y-c.y);if(Math.abs(den)<1e-8)continue;
  const minX=Math.ceil(Math.min(a.x,b.x,c.x)/spacing),maxX=Math.floor(Math.max(a.x,b.x,c.x)/spacing),minY=Math.ceil(Math.min(a.y,b.y,c.y)/spacing),maxY=Math.floor(Math.max(a.y,b.y,c.y)/spacing);
  for(let i=minX;i<=maxX;i++)for(let j=minY;j<=maxY;j++){const x=i*spacing,y=j*spacing,u=((b.y-c.y)*(x-c.x)+(c.x-b.x)*(y-c.y))/den,v=((c.y-a.y)*(x-c.x)+(a.x-c.x)*(y-c.y))/den;if(u<-.00001||v<-.00001||u+v>1.00001)continue;const z=u*a.z+v*b.z+(1-u-v)*c.z,k=i+':'+j;depth.set(k,Math.min(depth.get(k)??Infinity,z));frontDepthMap.set(k,Math.max(frontDepthMap.get(k)??-Infinity,z));}
 }
 function depthAt(field,x,y,back){const i=Math.floor(x/spacing),j=Math.floor(y/spacing),tx=x/spacing-i,ty=y/spacing-j,a=field.get(i+':'+j),b=field.get((i+1)+':'+j),c=field.get(i+':'+(j+1)),d=field.get((i+1)+':'+(j+1));
  if([a,b,c,d].every(Number.isFinite))return (a*(1-tx)+b*tx)*(1-ty)+(c*(1-tx)+d*tx)*ty;const values=[a,b,c,d].filter(Number.isFinite);return values.length?(back?Math.min(...values):Math.max(...values)):NaN;}
 const rearDepth=(x,y)=>depthAt(depth,x,y,true),frontDepth=(x,y)=>depthAt(frontDepthMap,x,y,false);
 let lateral=null;
 function sideDepth(z,y,sign){
  if(!lateral){
   lateral=[new Map(),new Map()];
   for(const f of upperFaces){
    const [a,b,c]=[g.vertices[f.a],g.vertices[f.b],g.vertices[f.c]],den=(b.y-c.y)*(a.z-c.z)+(c.z-b.z)*(a.y-c.y);if(Math.abs(den)<1e-8)continue;
    const loZ=Math.ceil(Math.min(a.z,b.z,c.z)/spacing),hiZ=Math.floor(Math.max(a.z,b.z,c.z)/spacing),loY=Math.ceil(Math.min(a.y,b.y,c.y)/spacing),hiY=Math.floor(Math.max(a.y,b.y,c.y)/spacing);
    for(let i=loZ;i<=hiZ;i++)for(let j=loY;j<=hiY;j++){
     const z=i*spacing,y=j*spacing,u=((b.y-c.y)*(z-c.z)+(c.z-b.z)*(y-c.y))/den,v=((c.y-a.y)*(z-c.z)+(a.z-c.z)*(y-c.y))/den;if(u<-.00001||v<-.00001||u+v>1.00001)continue;
     const x=u*a.x+v*b.x+(1-u-v)*c.x,k=i+':'+j;lateral[0].set(k,Math.min(lateral[0].get(k)??Infinity,x));lateral[1].set(k,Math.max(lateral[1].get(k)??-Infinity,x));
    }
   }
  }
  return depthAt(lateral[sign>0?1:0],z,y,sign<0);
 }
 const ears=new Map();
 function earLandmark(sign){
  if(ears.has(sign))return ears.get(sign).clone();
  let best=null,r=-Infinity;
  for(let y=-.84;y<=-.30;y+=.075)for(let z=-.47;z<=.16;z+=.075){
   const yy=center.y+y*ry,zz=center.z+z*rz,xx=sideDepth(zz,yy,sign);
   if(Number.isFinite(xx)&&(xx-center.x)*sign>r){r=(xx-center.x)*sign;best=new THREE.Vector3(xx,yy,zz);}
  }
  if(!best)best=center.clone().add(new THREE.Vector3(sign*rx,-ry*.55,-rz*.15));
  ears.set(sign,best);return best.clone();
 }
 return {center,rx,rz,ry,top,height,sample:surface,exact,collision,rearDepth,frontDepth,sideDepth,earLandmark};
}
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
// A part is a finite, tapered line from the front hairline toward the
// crown, not an open seam extending down the back of the scalp.
export function partGap(d,s,width=.035){
 if(s.partLength<=0||d.y<.58)return false;
 const end=.65-s.partLength*.0105,fade=smooth((d.z-end)/.14);
 return fade>0&&Math.abs(d.x-s.part/100)<width*fade;
}
// Texture-space part rather than removing complete scalp quads. The
// analytical curve follows the exact same surface UV mapping as the cap.
// It reaches the hairline and tapers toward the crown, with a narrow
// soft edge for antialiasing. Returns opacity, not coverage paint.
export function scalpPartAlpha(a,p,s){
 if(s.partLength<=0||!(s.partExposure>0))return 1;
 const sp=Math.sin(p),x=Math.sin(a)*sp,z=Math.cos(a)*sp;
 const end=.65-s.partLength*.0105,fade=smooth((z-end)/.14);
 if(fade<=0)return 1;
 const radius=.014*fade*s.partExposure/100,edge=Math.min(.003,radius*.5);
 return 1-fade*smooth((radius+edge-Math.abs(x-s.part/100))/(edge*2));
}
// Behind the crown, local growth follows its own rearward meridian. The
// front part selects a side only in the anterior/temple region; blend into
// rear flow without a hard boundary (or two diverging hanging curtains).
export function growthFlow(a,partSide,s,region,local,jitter=0){
 const back=clamp(-Math.cos(a),0,1),front=clamp(Math.cos(a),0,1);
 const rear=smooth((back-.04)/.66);
 const sideExit=partSide*(Math.PI/2-front*.36+back*1.1);
 const base=a+wrap(sideExit-a)*(1-rear);
 const turn=rad(s.sweep*(.30-.20*rear)+region.sweep+local.sweep)*.65;
 const exitA=base+turn+jitter*(1-.55*rear);
 return {exitA,sweep:wrap(exitA-a),rear,back,front};
}

// Apply a consistent front or rear route to the whole hanging lock,
// then distribute collision clearance upstream and downstream. A single
// point may never suddenly jump to the opposite side of the body.
export function smoothLock(points,exitFraction,scalp,toRear,clearance=.10,count=19){
 const n=points.length,dist=[0];
 for(let i=1;i<n;i++)dist.push(dist[i-1]+points[i].distanceTo(points[i-1]));
 const first=Math.min(n-1,Math.ceil(exitFraction*(n-1))),sign=toRear?-1:1,depth=toRear?scalp.rearDepth:scalp.frontDepth;
 const required=points.map((p,i)=>{
  if(i<first||first===n-1||!depth)return 0;
  const z=depth(p.x,p.y);
  return Number.isFinite(z)?Math.max(0,(z-p.z)*sign+clearance):0;
 });
 // Gaussian influence gives a long smooth bend around shoulders, rather
 // than a row of individual collision corrections. Large deviations get
 // a wider influence radius. At the closest point, full clearance holds.
 const routed=points.map((point,i)=>{
  let shift=0;
  for(let j=first;j<n;j++){const d=required[j];if(d<=0)continue;const radius=.28+.75*d,delta=(dist[j]-dist[i])/radius;shift=Math.max(shift,d*Math.exp(-delta*delta));}
  const anchor=i<first?smooth(i/Math.max(1,first)):1;
  const p=point.clone();p.z+=shift*anchor*sign;return p;
 });
 // Filter both the scalp-to-hanging junction and contact envelope in
 // arc-length space. Keep the root and the ends fixed.
 const step=dist[n-1]/(n-1),uniform=[];
 let k=0;
 for(let i=0;i<n;i++){const target=i*step;while(k<n-2&&dist[k+1]<target)k++;const t=(target-dist[k])/Math.max(1e-8,dist[k+1]-dist[k]);uniform.push(routed[k].clone().lerp(routed[k+1],clamp(t,0,1)));}
 for(let pass=0;pass<4;pass++){
  const old=uniform.map(p=>p.clone());
  for(let i=1;i<n-1;i++){const t=i/(n-1),weight=.38*smooth(t/.10)*smooth((1-t)/.08);
   uniform[i].lerp(old[i-1].clone().add(old[i+1]).multiplyScalar(.5),weight);
  }
 }
 // Resample evenly along the final path, retaining the existing mesh budget.
 const lengths=[0];for(let i=1;i<n;i++)lengths.push(lengths[i-1]+uniform[i].distanceTo(uniform[i-1]));
 const out=[];k=0;
 for(let i=0;i<count;i++){const target=lengths[n-1]*i/(count-1);while(k<n-2&&lengths[k+1]<target)k++;const t=(target-lengths[k])/Math.max(1e-8,lengths[k+1]-lengths[k]);out.push(uniform[k].clone().lerp(uniform[k+1],clamp(t,0,1)));}
 return out;
}

// Tied styles share the native scalp, coverage mask, roots and material
// pipeline with loose styles. Gather locks toward one or two anchors,
// then build an actual coiled bun or three crossing braid bundles.
const lerp=(a,b,t)=>a+(b-a)*t;
const sleek=s=>s.style==='bun'||s.style==='ponytail'?s.sleekness/100:0;
function sphericalMix(a,b,t){
 const angle=Math.acos(clamp(a.dot(b),-1,1)),sin=Math.sin(angle);
 if(Math.abs(sin)<1e-5)return a.clone().lerp(b,t).normalize();
 return a.clone().multiplyScalar(Math.sin((1-t)*angle)/sin).addScaledVector(b,Math.sin(t*angle)/sin).normalize();
}
function tiedAnchor(scalp,s,side){
 const a=Math.PI+(side?side*s.tieSpacing/100*.88:s.tieOffset/100*.75);
 const p=rad(lerp(112,23,s.tieHeight/100)),normal=dir(a,p);
 const root=scalp.sample(a,Math.min(p,hairlineAngle(a,s)));
 const point=root.clone().addScaledVector(normal,.075);
 const right=new THREE.Vector3(1,0,0).addScaledVector(normal,-normal.x).normalize();
 const up=new THREE.Vector3().crossVectors(normal,right).normalize();
 return {a,p,normal,root,point,right,up};
}
function tubeGuide(id,points,radii,kind='bundle'){
 return {id,region:'Back',root:points[0],points,radii,tube:true,kind,width:0,variant:0};
}
function bunBundles(anchor,s,index){
 const {point,normal,right,up}=anchor,R=s.bunSize/20,shape=[],full=.76+s.bunFullness*.0036;
 // A compact oval foundation stays inside the folded locks. Unlike a
 // concentric spiral, the outer shape consists of crossing, tucked folds.
 const core=[],radii=[];
 for(let j=0;j<=24;j++){const t=j/24;core.push(point.clone().addScaledVector(normal,R*(-.18+1.30*full*t)));radii.push(Math.max(.012,R*.77*Math.pow(Math.sin(Math.PI*t),.52)));}
 shape.push(tubeGuide('90:'+index+':0',core,radii,'bunCore'));
 // Control points in the attachment's tangent plane (x,y,depth).
 // The broad locks wrap across the knot, change direction, and disappear
 // beneath their neighbors. Ends are buried, not exposed as spiral tips.
 const folds=[
  [[-.16,.08,.12],[-.55,.43,.34],[-.63,-.07,.45],[-.37,-.56,.61],[.09,-.49,.80],[.46,-.17,.87],[.46,.19,.65],[.20,.20,.35]],
  [[.12,-.16,.12],[.54,-.35,.33],[.61,.11,.41],[.40,.51,.57],[-.08,.56,.73],[-.46,.27,.88],[-.48,.03,.74],[-.20,-.13,.38]],
  [[-.43,-.22,.36],[-.32,-.43,.65],[-.05,-.23,.94],[.17,.10,1.03],[.22,.36,.91],[.05,.48,.66],[-.16,.35,.36]]
 ];
 const rotation=(s.bunTwist-50)*.019,cs=Math.cos(rotation),sn=Math.sin(rotation);
 for(let k=0;k<folds.length;k++){
  const control=folds[k].map(([x,y,z])=>point.clone().addScaledVector(right,R*(x*cs-y*sn)).addScaledVector(up,R*(x*sn+y*cs)*1.03).addScaledVector(normal,R*(z-.075)*full));
  const curve=new THREE.CatmullRomCurve3(control),pts=curve.getPoints(64),r=[],thickness=[];
  for(let j=0;j<pts.length;j++){
   const t=j/(pts.length-1),body=smooth(t/.16)*smooth((1-t)/.20),variation=1+.10*Math.sin(t*7+k*2.1);
   r.push(R*(.065+(k===2?.29:.36)*body)*variation);
   thickness.push(R*(.04+(k===2?.20:.25)*body)*full);
  }
  shape.push({...tubeGuide('90:'+index+':'+(k+1),pts,r,'bunFold'),thickness,frameNormal:normal});
 }
 return shape;
}
function ponytailBundles(scalp,anchor,s,index){
 const L=s.ponyLength/10,R=s.ponyWidth/20,wave=s.ponyWave/100,shape=[];
 // First build the gathered neck and its constriction in physical
 // units. The elastic stays at the root even when tail length changes.
 const start=anchor.point.clone().addScaledVector(anchor.normal,-.04);
 const tieAt=.045+R*.28,halfWidth=clamp(R*.12,.009,.032),neckEnd=tieAt+halfWidth+.03;
 const dists=[0,tieAt*.25,tieAt*.5,tieAt-halfWidth,tieAt,tieAt+halfWidth,neckEnd].sort((a,b)=>a-b);
 const steps=48;
 for(let j=1;j<=steps;j++)dists.push(lerp(neckEnd,L,j/steps));
 const turn=.18+R*.80,raw=dists.map(d=>{
  const q=Math.max(0,d-neckEnd),exit=turn*(1-Math.exp(-q/turn)),t=q/Math.max(.1,L-neckEnd);
  const p=start.clone().addScaledVector(anchor.normal,Math.min(d,neckEnd)+exit);
  p.y-=q-exit;
  p.z-=.12*t;
  p.x+=R*.42*wave*Math.sin(t*8)*smooth(t/.25);
  p.z+=R*.50*wave*Math.sin(t*11)*smooth(t/.25);
  return p;
 });
 // Smoothly route the hanging part around the shoulders; never move the
 // neck or elastic, which must share a fixed scalp-anchored cross-section.
 const required=raw.map((p,i)=>{
  if(dists[i]<=neckEnd)return 0;
  const z=scalp.rearDepth?.(p.x,p.y);
  return Number.isFinite(z)?Math.max(0,p.z-z+R*1.12+.045):0;
 });
 const center=raw.map((p,i)=>{
  let shift=0;for(let j=0;j<raw.length;j++){const d=required[j];if(d<=0)continue;const spread=.28+.75*d,dd=(dists[j]-dists[i])/spread;shift=Math.max(shift,d*Math.exp(-dd*dd));}
  return p.clone().add(new THREE.Vector3(0,0,-shift*smooth((dists[i]-neckEnd)/.32)));
 });
 // Carry a perpendicular frame along the whole ponytail so every lock
 // is inside the SAME cross-section as the elastic, not world X/Z.
 const frames=[];let side=anchor.right.clone();
 for(let j=0;j<center.length;j++){
  const axis=center[Math.min(center.length-1,j+1)].clone().sub(center[Math.max(0,j-1)]).normalize();
  side=side.clone().addScaledVector(axis,-side.dot(axis)).normalize();
  if(side.lengthSq()<.01)side=anchor.right.clone().addScaledVector(axis,-anchor.right.dot(axis)).normalize();
  frames.push({side,other:new THREE.Vector3().crossVectors(axis,side).normalize()});
 }
 for(let k=0;k<10;k++){
  const pts=[],r=[],thickness=[],seed=s.seed+k*1739,phase=k*Math.PI*2/9,outer=k!==0;
  const end=L*(outer?.86+hash(seed)*.14:.90);
  for(let j=0;j<center.length&&dists[j]<=end;j++){
   const d=dists[j],t=d/L,u=d/end,q=Math.max(0,d-neckEnd);
   // Wide root, narrow waist under the full width of the band, then
   // flared hair. At the elastic the outer locks total exactly .46 R.
   const neck=d<tieAt-halfWidth?lerp(.64,.46,smooth(d/Math.max(.001,tieAt-halfWidth))):lerp(.46,1,smooth((d-tieAt-halfWidth)/(.22+R*.9)));
   const taper=(1-.22*smooth(t/.85))*(1-.96*smooth((u-.86)/.14)),size=R*neck*taper,spread=R*neck*(1-.38*smooth(t/.9)),p=center[j].clone(),frame=frames[j];
   if(outer){
    const angle=phase+(.28*Math.sin(t*4+phase)+wave*.15*Math.sin(t*9+phase))*smooth(q/.25);
    p.addScaledVector(frame.side,Math.cos(angle)*spread*.64).addScaledVector(frame.other,Math.sin(angle)*spread*.64);
    p.addScaledVector(frame.side,R*.24*Math.sin(t*10+phase)*smooth(q/.4)*(wave+.15));
   }
   pts.push(p);r.push(Math.max(.004,size*(outer?.36:.72)));
   thickness.push(Math.max(.004,size*(outer?lerp(.36,.32,smooth(q/.25)):lerp(.72,.58,smooth(q/.25)))));
  }
  // Tip taper reaches the exact end even when it falls between samples.
  if(pts.length>1){r[r.length-1]=.004;thickness[thickness.length-1]=.004;}
  shape.push({...tubeGuide('92:'+index+':'+k,pts,r,'ponytail'),thickness});
 }
 // Closed, flat elastic band with a smooth seam. Its internal radius
 // slightly overlaps the compressed hair; no caps or exposed rope ends.
 const origin=start.clone().addScaledVector(anchor.normal,tieAt),axis=anchor.normal,ring=[],rr=[],tt=[];
 const bandRadius=R*.46,radial=Math.max(.006,R*.052);
 for(let j=0;j<48;j++){
  const a=j/48*Math.PI*2;ring.push(origin.clone().addScaledVector(anchor.right,Math.cos(a)*bandRadius).addScaledVector(anchor.up,Math.sin(a)*bandRadius));
  rr.push(radial);tt.push(halfWidth);
 }
 shape.push({...tubeGuide('92:'+index+':10',ring,rr,'ponyTie'),thickness:tt,frameNormal:axis,closed:true,material:3});
 return shape;
}
function braidBundles(scalp,anchor,s,index){
 const length=s.braidLength/10,R=s.braidWidth/20,turns=Math.max(1.2,s.braidLength/s.braidPitch*.54),steps=Math.max(48,Math.ceil(turns*23));
 const raw=[];
 for(let j=0;j<=steps;j++){
  const t=j/steps,p=anchor.point.clone().addScaledVector(anchor.normal,R*.65);
  p.y-=length*t;p.z-=.07*Math.sin(Math.PI*t/2);
  // Double braids hang slightly outward from the gathering point.
  if(s.style==='doubleBraid')p.x+=Math.sign(anchor.point.x-scalp.center.x)*.20*smooth(t/.55);
  raw.push(p);
 }
 const center=smoothLock(raw,0,scalp,true,R+.10,steps+1),shape=[];
 // Narrow neck of gathered hair starts at the real scalp anchor, then
 // transitions smoothly out to the body-clearance route.
 const neck=Math.max(4,Math.ceil(steps*.10));
 for(let j=0;j<=neck;j++){
  const f=j/neck,p=anchor.point.clone();p.y-=length*j/steps;
  center[j].lerp(p,1-smooth(f));
 }
 // Phase-offset figure-eight paths produce alternating over/under
 // crossings, unlike a simple helix (which only looks like twisted rope).
 for(let k=0;k<3;k++){
  const pts=[],r=[];
  for(let j=0;j<=steps;j++){
   const t=j/steps,body=smooth(t/.09)*smooth((1-t)/.13),taper=1-.48*smooth((t-.7)/.3),phase=2*Math.PI*turns*t+k*2*Math.PI/3;
   const p=center[j].clone();p.x+=R*.53*body*taper*Math.sin(phase);p.z+=R*.40*body*taper*Math.sin(2*phase);
   pts.push(p);r.push(Math.max(.018,R*.43*taper*(.54+.46*body)));
  }
  shape.push(tubeGuide('91:'+index+':'+k,pts,r,'braid'));
 }
 return shape;
}
function gatheredSideLocks(scalp,s){
 const guides=[];
 for(const [side,sign] of [['Left',1],['Right',-1]]){
  const settings=s.sides[side],region=s.regions[side];
  const count=Math.round(settings.loose*.26);
  for(let k=0;k<count;k++){
   const id='93:'+(sign>0?0:1)+':'+k,seed=s.seed+sign*2879+k*401,a=sign*rad(55+(k%3)*7+(hash(seed)-.5)*4),v=.91+.08*hash(seed+1),p=v*hairlineAngle(a,s);
   if(hash(seed+2)>Math.min(1,arrayAt(s,normAngle(a),v)*s.density/100*region.density/100))continue;
   const root=(scalp.exact||scalp.sample)(a,p),local=s.guides[id]||{length:100,sweep:0,lift:0},L=settings.length/10*(.85+.19*hash(seed+3))*local.length/100*region.length/100;
   const lift=.043+sideLift(a,s)*.6+local.lift*.0015,angle=a-sign*rad(3+hash(seed+4)*5)+rad(local.sweep*.18+region.sweep*.12),exitP=p+Math.min(rad(18),L*.39),exit=(scalp.sample(angle,exitP)).addScaledVector(dir(angle,exitP),Math.max(.05,lift+.025));
   const points=[],exitFrac=clamp(.25/Math.max(.2,L),.12,.45),wave=settings.wave/100,phase=hash(seed+5)*Math.PI*2;
   for(let j=0;j<=36;j++){
    const t=j/36;
    if(t<=exitFrac){const f=t/exitFrac,aa=lerp(a,angle,smooth(f)),pp=lerp(p,exitP,f);points.push((scalp.sample(aa,pp)).addScaledVector(dir(aa,pp),Math.max(.035,lift)+.025*smooth(f)));continue;}
    const q=(t-exitFrac)/(1-exitFrac),drop=L*(1-exitFrac)*q,out=exit.clone();
    out.y-=drop;out.x+=sign*(.065*Math.sin(q*Math.PI*.8)+wave*.10*Math.sin(q*6.5+phase)*smooth(q/.24));out.z+=.035*q+wave*.105*Math.sin(q*7.2+phase+1.1)*smooth(q/.25);
    // Keep the lock outside the cheek, ahead of the ear, and free of
    // the shoulder when the user chooses a longer tendril.
    const d=out.clone().sub(scalp.center),angleOut=azimuth(d),polar=Math.acos(clamp(d.y/d.length(),-1,1));
    if(polar<rad(139)){const surface=scalp.sample(angleOut,polar).distanceTo(scalp.center)+.045;if(d.length()<surface)out.copy(scalp.center).addScaledVector(d.normalize(),surface);}
    points.push(out);
   }
   const path=smoothLock(points,exitFrac,scalp,false,.035,19);
   guides.push({id,region:side,root,points:path,width:.018+hash(seed+7)*.022,variant:Math.floor(hash(seed+9)*4),sideLock:true});
  }
 }
 return guides;
}
export function generateTiedGuides(scalp,s){
 const twin=s.style==='doubleBraid',anchors=twin?[tiedAnchor(scalp,s,-1),tiedAnchor(scalp,s,1)]:[tiedAnchor(scalp,s,0)];
 const guides=[],counts=anchors.map(()=>0),rows=11,cols=44;
 for(let row=0;row<(hasExtendedGrowth(s)?rows+Math.ceil(rows*GROWTH_RANGE):rows);row++)for(let col=0;col<cols;col++){
  const id=row+':'+col+':0',seed=s.seed+row*1733+col*97,a=(col+(row%2)*.5+(hash(seed)-.5)*.42)/cols*Math.PI*2,v=(row+.4+(hash(seed+1)-.5)*.38)/rows,p=v*hairlineAngle(a,s),d=dir(a,p),region=regionAt(a,p),settings=s.regions[region];
  if(hash(seed+2)>Math.min(1,arrayAt(s,normAngle(a),v)*s.density/100*settings.density/100))continue;
  if(partGap(d,s,.023))continue;
  const root=(scalp.exact||scalp.sample)(a,p),group=twin?(d.x>s.part/100?0:1):0,anchor=anchors[group],local=s.guides[id]||{lift:0,sweep:0};
  counts[group]++;
  const points=[],target=anchor.normal,steps=24;
  for(let j=0;j<=steps;j++){
   const t=j/steps,u=sphericalMix(d,target,t),aa=azimuth(u)+rad(s.sweep*.08+settings.sweep*.14+local.sweep*.18)*Math.sin(Math.PI*t),pp=Math.min(Math.acos(clamp(u.y,-1,1)),grownAngle(aa,s));
   const gap=.050-.038*sleek(s)+sideLift(aa,s)*smooth((1-pp/grownAngle(aa,s))/.24)*.85+Math.sin(Math.PI*t)*(.018*(1-sleek(s))+s.volume*.0013*settings.volume/100*(1-.75*sleek(s))+local.lift*.0015);
   const pos=(j===0?root.clone():scalp.sample(aa,pp)).addScaledVector(dir(aa,pp),Math.max(.043-.036*sleek(s),gap));
   // Slightly spread the ends along the anchor so the gathered roots
   // enter the bundle instead of collapsing to a single visible point.
   if(t>.78){const end=anchor.point.clone().addScaledVector(anchor.right,(hash(seed+8)-.5)*.11).addScaledVector(anchor.up,(hash(seed+9)-.5)*.11);pos.lerp(end,smooth((t-.78)/.22));}
   points.push(pos);
  }
  const path=smoothLock(points,1,scalp,true,0,19);
  for(let j=1;j<path.length-2;j++){
   const q=scalpCoords(scalp,path[j],s),d=dir(q.a,q.p),min=scalp.sample(q.a,q.p).distanceTo(scalp.center)+.064-.055*sleek(s);
   if(q.v<=growthBoundary(q.a,s)+.025&&path[j].distanceTo(scalp.center)<min)path[j].copy(scalp.center).addScaledVector(d,min);
  }
  guides.push({id,region,root,points:path,width:s.cardWidth/100*(.9+hash(seed+7)*.55),variant:Math.floor(hash(seed+9)*4),gather:true});
 }
 // No disconnected buns/braids after a coverage erase. The bundle
 // diameter scales with the amount of hair reaching its own anchor.
 for(let i=0;i<anchors.length;i++)if(counts[i]){
  const factor=clamp(Math.sqrt(counts[i]/(rows*cols*(twin?.5:1)*.66)),.35,1),adjusted={...s,bunSize:s.bunSize*factor,braidWidth:s.braidWidth*factor,ponyWidth:s.ponyWidth*factor};
  guides.push(...(s.style==='bun'?bunBundles(anchors[i],adjusted,i):s.style==='ponytail'?ponytailBundles(scalp,anchors[i],adjusted,i):braidBundles(scalp,anchors[i],adjusted,i)));
 }
 guides.push(...gatheredSideLocks(scalp,s));
 return guides;
}
export function generateGuides(scalp,raw){
 const s=normalizeHairRecipe(raw),base=s.style==='loose'?generateLooseGuides(scalp,s):generateTiedGuides(scalp,s);
 return base.map(guide=>groomGuide(scalp,s,guide));
}
// Stable root-space groups: each has a shared wave phase, wavelength,
 // volume and a broad flow center. The underlying root IDs never change.
export function lockShape(s,row,col,copy,side){
 const size=Math.round(s.lockSize||4),sector=Math.floor((col+size*.5)/size)%Math.ceil(36/size),layer=Math.floor(row/4);
 const id=side+':'+sector+':'+layer,key=s.seed+sector*2731+layer*193+side*883;
 const strength=(s.lockCoherence||0)/100,offset=((col+size*.5)%size-size*.5)/size;
 return {id,strength,phase:hash(key+7)*Math.PI*2,spacing:.87+hash(key+17)*.26,amplitude:.76+hash(key+23)*.48,depth:hash(key+33)*2-1,offset,seed:key};
}
function volumeProfile(s,t){
 // Three overlapping envelopes: root lift, body at midlength, tip body.
 return .24*(s.rootVolume||0)/100*gaussian(t,.18,.18)*smooth(t/.09)
 +.36*(s.midVolume||0)/100*gaussian(t,.57,.26)*smooth(t/.15)
 +.24*(s.endVolume||0)/100*gaussian(t,.93,.20)*smooth(t/.3);
}
function generateLooseGuides(scalp,s){
 const guides=[],rows=11,cols=36,part=s.part/100;
 for(let row=0;row<(hasExtendedGrowth(s)?rows+Math.ceil(rows*GROWTH_RANGE):rows);row++)for(let col=0;col<cols;col++)for(let copy=0;copy<(row<3||Math.cos(col/cols*Math.PI*2)<-.65||Math.cos(col/cols*Math.PI*2)>.4||(row>=6&&Math.cos(col/cols*Math.PI*2)>-.35)?2:1);copy++){
  const id=row+':'+col+':'+copy,seed=s.seed+row*1733+col*97+copy*7937;
  const a=(col+(row%2)*.5+(hash(seed)-.5)*.5+copy*.28)/cols*Math.PI*2;
  const v=(row+.4+(hash(seed+1)-.5)*.38)/rows,p=v*hairlineAngle(a,s),r=regionAt(a,p),region=s.regions[r],cover=arrayAt(s,normAngle(a),v);
  if(hash(seed+2)>Math.min(1,cover*s.density/100*region.density/100))continue;
  const d=dir(a,p),root=(scalp.exact||scalp.sample)(a,p),side=d.x<part?-1:1;
  // Keep a narrow visible part rather than covering it with a scalp shell.
  if(partGap(d,s,.028))continue;
  const local=s.guides[id]||{length:100,sweep:0,lift:0};
  const flow=growthFlow(a,side,s,region,local,(hash(seed+12)-.5)*.24);
  const {rear,back,front}=flow,lock=lockShape(s,row,col,copy,side);
  // Anterior locks exit in front of the ears, not across the forehead
  // in one horizontal sheet. Blend into the existing posterior groom.
  const frame=(1-rear)*smooth((s.length-8)/9),frontBias=s.faceFrame/100;
  const frontExit=side*rad(72-33*frontBias+14*(1-front)+8*(hash(seed+8)-.5))+rad(s.sweep*.24+region.sweep+local.sweep)*.65;
  const sweep=flow.sweep+wrap(frontExit-a-flow.sweep)*frame;
  const exitP=rad(90-front*5+back*23+frame*9),travel=Math.max(0,exitP-p);
  // Length is referenced to crown strands; lower rows start further down,
  // yielding a coherent hem rather than long tails at the nape.
  const variation=(hash(seed+3)-.5)*s.layering*.016;
  const total=Math.max(.12,s.length/10*region.length/100*local.length/100 - (1-d.y)*scalp.ry*.58 - (hash(seed+11)*s.layering*.006)+variation);
  const lift=(.045+s.volume*.0024*region.volume/100+local.lift*.0025)*(1+(hash(seed+4)-.5)*.34);
  const points=[],steps=54,fullTravel=travel*.73+Math.abs(sweep)*.14;
  const shortGroom=1-smooth((total-.85)/.7),available=clamp(total/Math.max(.001,fullTravel),.08,1);
  const scalpReach=1-shortGroom*(1-available*.90);
  const arcLength=Math.min(total*.8,fullTravel),exitFraction=clamp(arcLength/total,.18,.78);
  const exitSurf=scalp.sample(a+sweep,Math.max(p,exitP)),exitDir=dir(a+sweep,Math.max(p,exitP));
  const frontLift=lift*(1-.42*frame);
  // Root ribbons must sit on the outside of the fitted coverage shell.
  // A root below the shell creates a large flat patch even at 100% coverage.
  const rootClear=.045+.010*frame;
  const exit=exitSurf.clone().addScaledVector(exitDir,frontLift+rootClear);
  // Shoulder-length and longer rear locks share a hem envelope. Crown
  // locks travel farther along the scalp; nape locks need less length.
  // Blend rather than hard-clamp, so short styles and local edits survive.
  const drape=rear*smooth((s.length-10)/12);
  const targetHem=scalp.top-s.length*.112*region.length/100*local.length/100
   +Math.abs(Math.sin(a+sweep))*.26
   +s.layering*.0035*(1-v)+(hash(seed+3)-.5)*s.layering*.004;
  const frontHem=targetHem+.14+Math.abs(Math.sin(a+sweep))*.04;
  const hang=(total-arcLength)*(1-drape-frame)+Math.max(.05,exit.y-targetHem)*drape+Math.max(.05,exit.y-frontHem)*frame;
  // Direct path over the cranial surface in unit-vector space. Unlike
  // interpolating longitude, it naturally arches away from the part
  // before falling toward the temple and does not form a flat fringe.
  const startDir=dir(a,p),endDir=dir(a+sweep,Math.max(p,exitP));
  const theta=Math.acos(clamp(startDir.dot(endDir),-1,1)),sinTheta=Math.sin(theta);
  for(let j=0;j<=steps;j++){
   const t=j/steps;let point;
   if(t<=exitFraction){const f=t/exitFraction,e=f*f*(3-2*f);let ap=a+sweep*e,pp=p+travel*f;
    if(frame>.001&&sinTheta>.001){const u=startDir.clone().multiplyScalar(Math.sin((1-f)*theta)/sinTheta).addScaledVector(endDir,Math.sin(f*theta)/sinTheta);
      ap+=wrap(azimuth(u)-ap)*frame;pp+=(Math.acos(clamp(u.y,-1,1))-pp)*frame;}
    const scalpClear=rootClear+frontLift*Math.pow(Math.sin(f*Math.PI*.5),1+frame*1.7);
    point=(j===0?root.clone():scalp.sample(ap,pp)).addScaledVector(dir(ap,pp),scalpClear);
   }else{
    const q=(t-exitFraction)/(1-exitFraction),drop=hang*q,wave=s.wave/100*region.wave/100;
    const waveSpacing=s.wavelength/10*lerp(1,lock.spacing,lock.strength);
    const phaseOffset=hash(seed+5)*2.5,phase=drop/waveSpacing*Math.PI*2+phaseOffset+wrap(lock.phase-phaseOffset)*lock.strength;
    const amp=wave*.29*(.4+.6*q)*lerp(1,lock.amplitude,lock.strength),dirOut=dir(a+sweep,Math.PI/2);
    point=exit.clone();point.y-=drop;point.addScaledVector(dirOut,(lift*.75+.08)*(1-.7*frame)*Math.sin(q*Math.PI*.7)+amp*(1-.86*drape)*(1-.85*frame)*Math.sin(phase)*Math.sin(q*Math.PI*.8));
    point.x+=side*(Math.max(0,drop-.65)*.11+amp*.8*Math.sin(phase+1.2)*q)*(1-rear)*(1-frame);
    point.z+=amp*.65*Math.cos(phase)*q*(1-rear)*(1-frame);
    // Frame the cheek with a controlled vertical S-wave, not an
    // outward flare. Independent phase keeps the ends from marching.
    if(frame>.001){const oldPhase=hash(s.seed+col*97)*Math.PI*2+row*.36,ph=drop/waveSpacing*Math.PI*2+oldPhase+wrap(lock.phase-oldPhase)*lock.strength;
      point.x+=side*frame*(.045*Math.sin(q*Math.PI)+amp*.63*Math.sin(ph)*Math.sin(q*Math.PI*.75));
      point.z+=frame*(frontBias*.31*Math.sin(q*Math.PI*.65)+amp*.23*Math.cos(ph)*q);
    }
    // A rear lock waves around its own radial flow instead of being pulled
    // sideways by the front part. Stagger phase and preserve central cover.
    const tangent=new THREE.Vector3(Math.cos(a+sweep),0,-Math.sin(a+sweep));
    const oldRear=hash(s.seed+col*97)*Math.PI*2+row*.25+copy*.24,rearPhase=drop/waveSpacing*Math.PI*2+oldRear+wrap(lock.phase-oldRear)*lock.strength;
    point.addScaledVector(tangent,rear*amp*(.53*(1-drape)+.76*drape)*Math.sin(phase*(1-drape)+rearPhase*drape+1.2)*q);
    // Natural rear drop bias; body contact is solved for the entire
    // strand below instead of pushing each vertex independently.
    if(back>.5)point.z-=smooth(drop/.8)*Math.max(0,drop-.8)*.13;
    // Coherent section swells and mild convergence, independent of
    // individual strand waviness. Keep a residual offset in each lock.
    const groupEnvelope=Math.sin(q*Math.PI*.83)*smooth(q/.20);
    point.addScaledVector(dirOut,lock.strength*(.065+.11*wave)*lock.depth*groupEnvelope);
    point.addScaledVector(tangent,-lock.offset*lock.strength*.12*groupEnvelope);
   }
   // Short locks stay on the head for most of their length. They must
   // not be stretched to the full long-hair exit and then folded back.
   if(shortGroom>.001){
    const f=t*scalpReach,e=f*f*(3-2*f);let ap=a+sweep*e,pp=p+travel*f;
    if(frame>.001&&sinTheta>.001){const u=startDir.clone().multiplyScalar(Math.sin((1-f)*theta)/sinTheta).addScaledVector(endDir,Math.sin(f*theta)/sinTheta);
      ap+=wrap(azimuth(u)-ap)*frame;pp+=(Math.acos(clamp(u.y,-1,1))-pp)*frame;}
    const shortPoint=(j===0?root.clone():scalp.sample(ap,pp)).addScaledVector(dir(ap,pp),rootClear+frontLift*Math.sin(t*Math.PI*.5));
    point.lerp(shortPoint,shortGroom);
   }
   const relief=s.lockDefinition/100*smooth((s.length-8)/12)*smooth(t/.18)*(1-smooth((t-.80)/.20));
   // Broad, coherent crests sit above neighboring under-locks. This is
   // applied before the existing contact and curve smoothing pass.
   const crest=(.035+.14*(lock.depth+1)/2)*relief*(.6+.4*Math.cos(lock.offset*Math.PI));
   const extraVolume=crest+volumeProfile(s,t)*smooth((s.length-7)/12)*region.volume/100*lerp(1,.8+.35*(lock.depth+1)/2,lock.strength);
   if(extraVolume>0){const direction=point.clone().sub(scalp.center);direction.y*=1-smooth(t/.43)*.95;direction.normalize();point.addScaledVector(direction,extraVolume);}
   points.push(point);
  }
  const toRear=Math.cos(a+sweep)<0;
  const path=smoothLock(points,exitFraction+(1-exitFraction)*shortGroom,scalp,toRear,.085+(toRear?.045*drape:0));
  guides.push({id,region:r,root,points:path,width:s.cardWidth/100*(.78+hash(seed+7)*.65)*(1+rear*.16),variant:Math.min(3,Math.floor(hash(seed+9)*4)),lockId:lock.id,lock,side,rear:drape,routeRear:toRear});
 }
 return guides;
}
// Non-destructive styling of the generated locks. Roots and the scalp mask
// never move; geometry/texture use the resulting paths rather than editing faces.
export const guideEditDefaults=()=>({length:100,sweep:0,lift:0,hidden:false,tuck:0,route:'',smooth:0,cut:100,sculpt:[],sculptLength:true,sculptVolume:[]});
export function groomOperation(recipe,ids,operation,value=100){
 for(const id of ids){
  const g={...guideEditDefaults(),...recipe.guides[id]};
  if(operation==='hide')g.hidden=true;
  else if(operation==='restore')g.hidden=false;
  else if(operation==='tuck'){g.tuck=value>0?100:0;g.route='';}
  else if(operation==='route'){g.route=['overEar','frontShoulder','backShoulder'].includes(value)?value:'';g.tuck=0;}
  else if(operation==='comb')g.sweep=clamp(g.sweep+value,-120,120);
  else if(operation==='cut')g.cut=clamp(g.cut*value/100,5,100);
  else if(operation==='smooth')g.smooth=clamp(value,0,100);
  else if(operation==='reset'){delete recipe.guides[id];continue;}
  else continue;
  recipe.guides[id]=g;
 }
}
function pathLength(points){return points.slice(1).reduce((sum,p,i)=>sum+p.distanceTo(points[i]),0);}
function resamplePath(points,n,fraction=1){
 const lengths=[0];for(let i=1;i<points.length;i++)lengths.push(lengths[i-1]+points[i].distanceTo(points[i-1]));
 const total=lengths.at(-1)*fraction;let j=0;
 return Array.from({length:n},(_,i)=>{const d=total*i/(n-1);while(j<points.length-2&&lengths[j+1]<d)j++;return points[j].clone().lerp(points[j+1],clamp((d-lengths[j])/Math.max(1e-8,lengths[j+1]-lengths[j]),0,1));});
}
// Guide path travels above the ear toward a posterior exit, then hangs
// down along the back of the neck. Ear positions are scaled to the fitted
// head; the radial surface and rear depth field keep the path outside skin.
function tuckedPath(scalp,s,g){
 const root=g.points[0],d=root.clone().sub(scalp.center).normalize();
 const sign=Math.abs(d.x)>.025?Math.sign(d.x):(g.side|| (g.region==='Right'?-1:1));
 const a=azimuth(d),p=Math.acos(clamp(d.y,-1,1));
 // Spread the exit across a narrow arc, not one shared point.
 if(Math.abs(a)>rad(116)&&p>rad(80)&&g.routeRear)return g.points;
 const desired=rad(127+12*clamp(Math.abs(a)/Math.PI,0,1)+6*(hash(g.id.split(':').reduce((v,k)=>v*31+Number(k),0))-.5));
 const exitA=sign*Math.min(rad(168),Math.max(desired,Math.abs(a)+rad(7)));
 const exitP=Math.min(rad(128),Math.max(p+rad(5),rad(104+8*clamp(p/rad(115),0,1)))),exitDir=dir(exitA,exitP);
 const mid=sphericalMix(d,exitDir,.5),earWeight=1-smooth((Math.abs(a)-rad(70))/rad(30));
 const above=sphericalMix(mid,dir(sign*rad(94),Math.min(p,rad(77))),earWeight);
 const clearance=Math.max(.075,g.width*.55+.035),route=[];
 for(let i=0;i<=30;i++){
  const t=i/30;
  // Spherical quadratic Bezier avoids crossing the ear at its widest point.
  const u=sphericalMix(sphericalMix(d,above,t),sphericalMix(above,exitDir,t),t);
  const ap=azimuth(u),pp=Math.acos(clamp(u.y,-1,1)),point=scalp.sample(ap,pp).addScaledVector(u,clearance+.045*Math.sin(t*Math.PI));
  route.push(i===0?root.clone():point);
 }
 const exit=route.at(-1),originalLength=pathLength(g.points),arc=pathLength(route),hang=Math.max(.05,originalLength-arc);
 const out=dir(exitA,Math.PI/2);
 for(let i=1;i<=36;i++){
  const q=i/36,drop=hang*q,point=exit.clone();point.y-=drop;
  const wave=(s.style==='loose'?s.wave/100:s.sides[sign>0?'Left':'Right'].wave/100)*(.10+.09*(g.lock?.strength||0)),phase=g.lock? p+wrap(g.lock.phase-p)*g.lock.strength:p;
  point.addScaledVector(out,Math.sin(q*Math.PI*.8)*(.10+wave*Math.sin(drop/(s.wavelength/10)*Math.PI*2+phase))+volumeProfile(s,.45+.55*q)*.55);
  point.z-=.06*q;route.push(point);
 }
 const routed=smoothLock(route,30/66,scalp,true,clearance,g.points.length);
 const fit=resamplePath(routed,g.points.length,Math.min(1,originalLength/Math.max(.001,pathLength(routed))));
 return fit;
}
// Cover the outer pinna rather than moving the lock behind it. The ear
// landmark is fitted from the actual mesh; the lateral depth field adds
// clearance gently over the whole section. Then route toward the shoulder.
function anatomicalPath(scalp,s,g,routeType){
 const root=g.points[0],d=root.clone().sub(scalp.center).normalize(),a=azimuth(d),p=Math.acos(clamp(d.y,-1,1));
 const sign=Math.abs(d.x)>.025?Math.sign(d.x):(g.side||(g.region==='Right'?-1:1));
 const ear=scalp.earLandmark(sign),clear=Math.max(.085,g.width*.62+.035);
 // Roots already low and behind the ear cannot be combed forward over
 // the pinna without a reversal; don't drag those roots across the neck.
 if(routeType==='overEar'&&Math.abs(a)>rad(123)&&p>rad(93))return g.points;
 const seed=g.id.split(':').reduce((v,k)=>v*31+Number(k),0),spread=(hash(seed+37)-.5)*.13;
 const atEar=ear.clone().add(new THREE.Vector3(sign*(clear+.04+volumeProfile(s,.36)*.24),spread,spread*.7));
 const earDir=atEar.clone().sub(scalp.center).normalize(),mid=sphericalMix(d,earDir,.5);
 const weight=1-smooth((Math.abs(a)-rad(65))/rad(65)),control=sphericalMix(mid,dir(sign*rad(80),Math.min(p,rad(78))),weight);
 const points=[];
 for(let i=0;i<=32;i++){
  const t=i/32,u=sphericalMix(sphericalMix(d,control,t),sphericalMix(control,earDir,t),t),aa=azimuth(u),pp=Math.acos(clamp(u.y,-1,1));
  const point=scalp.sample(aa,pp).addScaledVector(u,clear+volumeProfile(s,t*.42)*.52);
  point.lerp(atEar,smooth((t-.77)/.23));
  points.push(i===0?root.clone():point);
 }
 const original=pathLength(g.points),arc=pathLength(points),hang=Math.max(.04,original-arc);
 // Long hair follows gravity; front/back shoulder options vary only the
 // hanging path. Over-ear hangs down the outside of the ear first.
 const rear=routeType!=='frontShoulder',phase=g.lock?.phase??hash(seed+51)*Math.PI*2,w=s.wave/100*.16;
 for(let i=1;i<=40;i++){
  const q=i/40,drop=hang*q,point=atEar.clone();
  point.y-=drop;
  const blend=smooth(drop/(scalp.ry*.85));
  point.z+=(rear?-1:1)*(routeType==='overEar'?.06+.23*blend:.09+.44*blend)*drop+Math.sin(drop/(s.wavelength/10)*Math.PI*2+phase)*w*smooth(q/.22);
  point.x+=sign*(.08*Math.sin(q*Math.PI*.68)+volumeProfile(s,.4+.6*q)*.45+w*.64*Math.sin(drop/(s.wavelength/10)*Math.PI*2+phase+1)*smooth(q/.18));
  points.push(point);
 }
 // Solve side contact in a narrow anatomical band (not at the shoulders,
 // where lateral depth is the end of the arm). Spread influence along
 // arc length so the curve does not hook around the point of the ear.
 const dist=[0];for(let i=1;i<points.length;i++)dist.push(dist.at(-1)+points[i].distanceTo(points[i-1]));
 const required=points.map((point,i)=>{
  if(!i||point.y<ear.y-scalp.ry*.52||Math.abs(point.z-ear.z)>scalp.rz*.66)return 0;
  if((point.x-scalp.center.x)*sign<scalp.rx*.38)return 0;
  const outer=scalp.sideDepth(point.z,point.y,sign);
  return Number.isFinite(outer)?Math.max(0,(outer-point.x)*sign+clear):0;
 });
 const corrected=points.map((point,i)=>{
  let shift=0;for(let j=1;j<points.length;j++)if(required[j]>0){const sigma=.16+.7*required[j];shift=Math.max(shift,required[j]*Math.exp(-Math.pow((dist[j]-dist[i])/sigma,2)));}
  return point.clone().add(new THREE.Vector3(sign*shift*smooth(dist[i]/.25),0,0));
 });
 // Shoulder avoidance starts below the pinna. The full upper route
 // remains on the lateral side even when the rear drape is selected.
 const result=smoothLock(corrected,.67,scalp,rear,clear,g.points.length);
 return resamplePath(result,g.points.length,Math.min(1,original/Math.max(.001,pathLength(result))));
}
// Saved displacements use the existing normalized 19-point guide
// lattice (decimeters in character rest coordinates). A model rebuild
// re-applies the same sculpt after the parametric groom and cut.
export function normalizeSculpt(raw){
 if(!Array.isArray(raw)||raw.length!==19)return [];
 return raw.map((v,i)=>i===0||!Array.isArray(v)?[0,0,0]:[0,1,2].map(k=>Math.round(num(v[k],0,-8,8)*10000)/10000));
}
export function normalizeSculptVolume(raw){
 if(!Array.isArray(raw)||raw.length!==19)return [];
 return raw.map((v,i)=>i?Math.round(num(v,0,-.7,1.2)*10000)/10000:0);
}
export function editSculptVolume(recipe,selection,amount,reset=false){
 for(const [id,weights] of selection){
  const old={...guideEditDefaults(),...recipe.guides[id]},prior=normalizeSculptVolume(old.sculptVolume);
  old.sculptVolume=Array.from({length:19},(_,i)=>i?clamp(reset?(prior[i]||0)*(1-clamp(weights[i]||0,0,1)):(prior[i]||0)+amount*clamp(weights[i]||0,0,1),-.7,1.2):0);
  recipe.guides[id]=old;
 }
}
export function editSculpt(recipe,ids,changes,preserve=true,reset=false){
 for(const id of ids){
  const old={...guideEditDefaults(),...recipe.guides[id]},offset=normalizeSculpt(old.sculpt);const edits=changes.get(id);
  if(!edits)continue;
  old.sculpt=Array.from({length:19},(_,i)=>{
   const a=offset[i]||[0,0,0],b=edits[i];if(!i)return [0,0,0];
   return a.map((v,k)=>reset?v*(1-(b?.[0]||0)):clamp(v+(b?.[k]||0),-8,8));
  });old.sculptLength=preserve;recipe.guides[id]=old;
 }
}
// Contact solver checks the head's fitted radial surface and the side,
// front and rear depth fields below it. It chooses the closest exterior
// route, rather than forcing the entire lock forward or backward.
function sculptContact(scalp,p,clear){
 const out=p.clone(),d=out.clone().sub(scalp.center),r=d.length();
 if(r>.001){
  const polar=Math.acos(clamp(d.y/r,-1,1)),a=azimuth(d);
  if(polar<rad(122)&&out.y>scalp.center.y-scalp.ry*.84){
   const radMin=scalp.sample(a,polar).distanceTo(scalp.center)+clear;
   if(r<radMin)out.copy(scalp.center).addScaledVector(d,radMin/r);
  }
 }
 const front=scalp.frontDepth(out.x,out.y),back=scalp.rearDepth(out.x,out.y);
 if(Number.isFinite(front)&&Number.isFinite(back)&&out.z>back-clear&&out.z<front+clear){
  const left=scalp.sideDepth(out.z,out.y,-1),right=scalp.sideDepth(out.z,out.y,1);
  if(!Number.isFinite(left)||!Number.isFinite(right)||out.x>left-clear&&out.x<right+clear){
   const candidates=[[Math.abs(front+clear-out.z),'z',front+clear],[Math.abs(back-clear-out.z),'z',back-clear]];
   if(Number.isFinite(left))candidates.push([Math.abs(left-clear-out.x),'x',left-clear]);
   if(Number.isFinite(right))candidates.push([Math.abs(right+clear-out.x),'x',right+clear]);
   candidates.sort((a,b)=>a[0]-b[0]);out[candidates[0][1]]=candidates[0][2];
  }
 }
 // Pinna and local surface detail not captured by depth interpolation.
 if(scalp.collision){const correction=scalp.collision.outward(out,clear,.16);out.add(correction);}
 return out;
}
export function sculptPath(scalp,points,offsets,preserve=true,width=.10){
 if(!offsets?.length||!offsets.some(v=>v.some(x=>Math.abs(x)>.00005)))return points;
 const n=points.length,rest=points.slice(1).map((p,i)=>p.distanceTo(points[i])),clear=Math.max(.045,width*.42);
 const weight=points.map((p,i)=>i&&offsets[i]?Math.min(1,Math.hypot(...offsets[i])/.12):0);
 const mobility=weight.map((w,i)=>i===0?0:Math.max(w,(weight[i-1]||0)*.42,(weight[i+1]||0)*.42));
 const moved=points.map((p,i)=>i&&offsets[i]?p.clone().add(new THREE.Vector3(...offsets[i])):p.clone());
 for(let i=1;i<n;i++)if(mobility[i]>0)moved[i].copy(sculptContact(scalp,moved[i],clear));
 // Relax only edited points and their immediate neighbor ring. A few
 // alternating length/contact passes prevent telescoping without moving
 // unrelated sections. The constraint is deliberately soft near contact.
 for(let pass=0;pass<(preserve?16:12);pass++){
  for(let step=1;step<n;step++){
   const i=pass%2? n-step:step,a=moved[i-1],b=moved[i],delta=b.clone().sub(a),length=delta.length(),target=preserve?rest[i-1]:Math.min(length,rest[i-1]*1.35),sum=mobility[i-1]+mobility[i];
   if(length<1e-8||sum<1e-8)continue;
   const diff=length-target,correction=delta.multiplyScalar(diff/length*.75);
   a.addScaledVector(correction,mobility[i-1]/sum);b.addScaledVector(correction,-mobility[i]/sum);
  }
  // Smooth only the change in shape, preserving existing waves.
  const old=moved.map((p,i)=>p.clone().sub(points[i]));
  for(let i=1;i<n-1;i++)if(mobility[i]>0){const avg=old[i-1].clone().add(old[i+1]).multiplyScalar(.5);moved[i].addScaledVector(avg.sub(old[i]),.13*mobility[i]);}
  // Suppress hard reversals in the edited region, but leave existing
  // smooth waves alone. Also test between control points, where a
  // section crossing from front to back could otherwise clip the body.
  const curve=moved.map(p=>p.clone());
  for(let i=1;i<n-1;i++)if(mobility[i]>0){
   const a=curve[i].clone().sub(curve[i-1]),b=curve[i+1].clone().sub(curve[i]);
   if(a.lengthSq()>1e-8&&b.lengthSq()>1e-8&&a.angleTo(b)>rad(56))moved[i].lerp(curve[i-1].clone().add(curve[i+1]).multiplyScalar(.5),.32*mobility[i]);
  }
  for(let i=1;i<n;i++)if(mobility[i]>0)moved[i].copy(sculptContact(scalp,moved[i],clear));
  if(pass%2===0)for(let i=1;i<n;i++){
   const sum=mobility[i-1]+mobility[i];if(sum<1e-8)continue;
   const mid=moved[i-1].clone().lerp(moved[i],.5),shift=sculptContact(scalp,mid,clear).sub(mid);
   if(shift.lengthSq()<1e-6)continue;if(shift.length()>.18)shift.setLength(.18);
   moved[i-1].addScaledVector(shift,mobility[i-1]/sum*.8);moved[i].addScaledVector(shift,mobility[i]/sum*.8);
  }
 }
 for(let i=1;i<n;i++)if(mobility[i]>0)moved[i].copy(sculptContact(scalp,moved[i],clear));
 moved[0].copy(points[0]);return moved;
}
function groomGuide(scalp,s,g){
 const local=s.guides[g.id];if(!local||g.tube)return g;
 let points=g.points;
 if(local.tuck>0&&!g.gather)points=tuckedPath(scalp,s,g);
 else if(local.route&&!g.gather)points=anatomicalPath(scalp,s,g,local.route);
 if(local.smooth>0){
  points=points.map(v=>v.clone());
  // Keep root and tip fixed; soften waves without scaling the whole lock.
  for(let pass=0;pass<5;pass++){
   const old=points.map(v=>v.clone());
   for(let i=1;i<points.length-1;i++){
    const t=i/(points.length-1),w=local.smooth/100*.42*smooth(t/.18);
    points[i].lerp(old[i-1].add(old[i+1]).multiplyScalar(.5),w);
   }
  }
  // Prevent smoothing from entering the scalp or rear torso.
  for(let i=1;i<points.length;i++){
   const q=scalpCoords(scalp,points[i],s),d=dir(q.a,q.p);
   if(q.p<rad(118)){const radius=scalp.sample(q.a,q.p).distanceTo(scalp.center)+.045;if(points[i].distanceTo(scalp.center)<radius)points[i].copy(scalp.center).addScaledVector(d,radius);}
   if((local.route?local.route!=='frontShoulder':g.routeRear||local.tuck>=50)&&!g.gather&&q.p>=rad(105)){const z=scalp.rearDepth(points[i].x,points[i].y);if(Number.isFinite(z))points[i].z=Math.min(points[i].z,z-.075);}
  }
 }
 if(local.cut<100&&!g.gather)points=resamplePath(points,g.points.length,local.cut/100);
 if(!g.gather&&local.sculpt?.length)points=sculptPath(scalp,points,local.sculpt,local.sculptLength,g.width);
 return {...g,points,hidden:local.hidden===true,routeRear:local.route?local.route!=='frontShoulder':g.routeRear||local.tuck>=50};
}
function face(g,a,b,c,uvs,material=0){g.faces.push(new THREE.Face3(a,b,c,undefined,undefined,material));g.faceVertexUvs[0].push(uvs.map(u=>new THREE.Vector2(...u)));}
function appendBundle(g,guide){
 const {points,radii}=guide,n=points.length,sides=12,start=g.vertices.length,closed=!!guide.closed,material=guide.material??2;
 let cross=null;
 for(let j=0;j<n;j++){
  const tangent=points[closed?(j+1)%n:Math.min(n-1,j+1)].clone().sub(points[closed?(j+n-1)%n:Math.max(0,j-1)]).normalize();
  if(guide.frameNormal){const preferred=new THREE.Vector3().crossVectors(guide.frameNormal,tangent).normalize();if(preferred.lengthSq()>.01){if(cross&&preferred.dot(cross)<0)preferred.negate();cross=preferred;}}
  if(!cross)cross=new THREE.Vector3(1,0,0);
  cross.addScaledVector(tangent,-cross.dot(tangent)).normalize();
  if(cross.lengthSq()<.01){cross.set(0,0,1);cross.addScaledVector(tangent,-cross.dot(tangent)).normalize();}
  const up=new THREE.Vector3().crossVectors(tangent,cross).normalize();
  for(let i=0;i<sides;i++){const angle=i/sides*Math.PI*2;g.vertices.push(points[j].clone().addScaledVector(cross,Math.cos(angle)*radii[j]).addScaledVector(up,Math.sin(angle)*(guide.thickness?.[j]??radii[j])));}
 }
 for(let j=0;j<(closed?n:n-1);j++)for(let i=0;i<sides;i++){
  const a=start+j*sides+i,b=start+j*sides+(i+1)%sides,c=start+((j+1)%n)*sides+i,d=start+((j+1)%n)*sides+(i+1)%sides,u=i/sides,segments=closed?n:n-1,v=1-j/segments,du=1/sides,dv=1/segments;
  face(g,a,b,c,[[u,v],[u+du,v],[u,v-dv]],material);face(g,b,d,c,[[u+du,v],[u+du,v-dv],[u,v-dv]],material);
 }
 if(!closed)for(const j of [0,n-1]){const center=g.vertices.push(points[j].clone())-1,offset=start+j*sides,v=1-j/(n-1);
  for(let i=0;i<sides;i++)face(g,center,offset+(i+(j?0:1))%sides,offset+(i+(j?1:0))%sides,[[.5,v],[i/sides,v],[(i+1)/sides,v]],material);
 }
}
function shellLift(a,v,s){
 const edge=s.style==='loose'?lerp(1,lerp(.14,1,smooth((1-v)/.085)),s.edgeBlend/100):lerp(.25,1,smooth((1-v)/.14));
 return (.033+.035*sleek(s)+sideLift(a,s)*smooth((1-v)/.24))*edge;
}
// Gathered hair stays inside the intended hairline, including card
// corners. Fade/tuck ribbons into the shell at its perimeter so a
// wide card cannot project across the temple or ear arch.
function tuckGatheredEdge(vertex,scalp,s){
 const q=scalpCoords(scalp,vertex,s),deg=angleDegrees(q.a),relative=q.v/growthBoundary(q.a,s);
 // Leave the rear gathering point/bundle connection alone.
 if(deg>=137||relative<.88)return vertex;
 const weight=smooth((relative-.88)/.08)*smooth((137-deg)/9);
 const limit=grownAngle(q.a,s),v=Math.min(relative,.962),polar=v*limit;
 const direction=dir(q.a,polar),radius=scalp.sample(q.a,polar).distanceTo(scalp.center)+shellLift(q.a,v,s)-.022;
 const result=scalp.center.clone().addScaledVector(direction,Math.min(radius,vertex.distanceTo(scalp.center)));
 return vertex.lerp(result,weight);
}
export function generateHairGeometry(scalp,raw,guides=generateGuides(scalp,raw)){
 const s=normalizeHairRecipe(raw),g=new THREE.Geometry();g.faceVertexUvs[0]=[];g.bones=[];g.hairCardRanges=[];
 // A continuous fitted scalp underlayer. Coverage paint still removes
 // geometry intentionally; optional part exposure is defined by texture alpha,
 // not by deleting the entire mesh cell coincident with the part.
 const n=96,m=hasExtendedGrowth(s)?36:24;
 for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){const a=i/n*Math.PI*2,v=j/m,p=v*grownAngle(a,s),lift=shellLift(a,v,s);g.vertices.push((scalp.exact||scalp.sample)(a,p).addScaledVector(dir(a,p),lift));}
 for(let j=0;j<m;j++)for(let i=0;i<n;i++){const a=(i+.5)/n*Math.PI*2,p=(j+.5)/m*grownAngle(a,s),r=regionAt(a,p);
  if(arrayAt(s,(i+.5)/n,(j+.5)/m*growthBoundary(a,s))<.35||s.regions[r].density<10)continue;
  const a0=j*(n+1)+i,b=a0+1,c=a0+n+1,d0=c+1;
  const u=i/n,v=1-j/m,du=1/n,dv=1/m;
  if(j>0)face(g,a0,c,b,[[u,v],[u,v-dv],[u+du,v]],1);face(g,b,c,d0,[[u+du,v],[u,v-dv],[u+du,v-dv]],1);
 }
 for(const guide of guides){
  if(guide.hidden)continue;
  if(guide.tube){appendBundle(g,guide);continue;}
  const start=g.vertices.length,pts=guide.points,len=pts.length,loose=s.style==='loose'&&!guide.gather&&!guide.sideLock;
  const roundness=loose?s.lockRoundness/100:0,definition=loose?s.lockDefinition/100:0;
  const lock=guide.lock,detail=roundness>=.15&&lock&&hash(lock.seed+Number(guide.id.split(':')[2])*187+Number(guide.id.split(':')[0])*79)<.23;
  const across=detail?5:3,profile=normalizeSculptVolume(s.guides[guide.id]?.sculptVolume);
  const root=scalpCoords(scalp,guide.root||pts[0],s),edge=loose?s.edgeBlend/100*smooth((root.v/growthBoundary(root.a,s)-.80)/.2):0;
  let previousCross=null;
  for(let j=0;j<len;j++){
   const t=j/(len-1),p=pts[j],direction=pts[Math.min(j+1,len-1)].clone().sub(pts[Math.max(0,j-1)]).normalize(),out=p.clone().sub(scalp.center);out.y*=j<5?.85:.25;out.normalize();
   let cross=new THREE.Vector3().crossVectors(direction,out).normalize();
   if(previousCross){
    const transported=previousCross.clone().addScaledVector(direction,-previousCross.dot(direction)).normalize();
    if(transported.lengthSq()>.01){if(cross.dot(transported)<0)cross.negate();cross=transported.lerp(cross,.34).normalize();}
   }
   if(cross.lengthSq()<.01){cross.set(1,0,0);cross.addScaledVector(direction,-cross.dot(direction)).normalize();if(cross.lengthSq()<.01)cross.set(0,0,1);}
   previousCross=cross.clone();
   const normal=new THREE.Vector3().crossVectors(cross,direction).normalize();if(normal.dot(out)<0)normal.negate();
   const width=guide.width*(1+(profile[j]||0))*(1-edge*.30*(1-smooth(t/.19)))*(1+definition*(.14*(lock?.depth||0)-.06)*smooth(t/.16))*(guide.sideLock?1-.92*smooth((t-.55)/.45):1)*(guide.gather?1-.65*smooth((t-.67)/.33):1)*(.65+.35*smooth(t/.15))*(.8+.2*Math.sin(t*Math.PI))*(1-Math.pow(t,2.8)*s.taper*.0085*(1-(guide.rear||0)*.28));
   for(let k=0;k<across;k++){
    const x=2*k/(across-1)-1,arch=Math.sqrt(Math.max(0,1-x*x));
    const relief=width*(.09+roundness*.36*(.82+.18*(lock?.depth||0)))*(1-edge*.55*(1-smooth(t/.20)));
    const vertex=p.clone().addScaledVector(cross,x*width/2).addScaledVector(normal,arch*relief);
    g.vertices.push(guide.gather?tuckGatheredEdge(vertex,scalp,s):vertex);
   }
  }
  const variant=loose&&s.lockContrast>0&&lock?Math.floor(hash(lock.seed+127)*4):guide.variant;
  const u0=variant/4,u=k=>u0+.015+k*.22/(across-1);
  g.hairCardRanges.push({id:guide.id,start,across,length:len,faceCount:2*(across-1)*(len-1)});
  for(let j=0;j<len-1;j++)for(let k=0;k<across-1;k++){const a=start+j*across+k,b=a+1,c=a+across,d=c+1,v=1-j/(len-1),w=1-(j+1)/(len-1);face(g,a,b,c,[[u(k),v],[u(k+1),v],[u(k),w]]);face(g,b,d,c,[[u(k+1),v],[u(k+1),w],[u(k),w]]);}
 }
 g.computeFaceNormals();g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();return g;
}
export function hairTexture(s){
 // 256 texels across each card tile, with mostly sub-texel fine fibers
 // and restrained correlated tone. Larger lock contrast comes from the
 // curved geometry, not dark, wide painted stripes.
 const c=document.createElement('canvas');c.width=1024;c.height=1024;const ctx=c.getContext('2d'),base=new THREE.Color(s.color),hi=new THREE.Color(s.highlight);
 for(let tile=0;tile<4;tile++){
  const left=tile*256;
  for(let i=0;i<310;i++){
   const n=i+tile*619+s.seed,rnd=hash(n),x=left+15+(i+.5+(hash(n*13)-.5)*.8)/310*226;
   const contrast=(s.lockContrast||0)/100,band=.5+.5*Math.cos((i/310-.5)*Math.PI*2+tile*.36);
   const mix=clamp((hash(n*17)<s.highlights/100?.15+rnd*.28:rnd*.055)+contrast*(.10*tile/3+.15*band)*s.highlights/100,0,1);
   const broad=(.96+.04*Math.sin(i*.035+tile*1.8))*(1+contrast*(tile-1.5)*.065+contrast*(band-.5)*.09),col=base.clone().lerp(hi,mix).multiplyScalar((.82+hash(n*41)*.27)*broad);
   const edge=Math.min(1,(x-left-13)/15,(left+243-x)/15),end=865+hash(n*29)*159;
   ctx.lineWidth=.63+hash(n*11)*.82;ctx.strokeStyle='#'+col.getHexString();ctx.globalAlpha=clamp(edge,.2,1)*(.76+hash(n*3)*.24);
   ctx.beginPath();ctx.moveTo(x,0);ctx.bezierCurveTo(x+Math.sin(i*.27)*1.8,315,x+Math.cos(i*.21)*2.6,700,x+(hash(n*53)-.5)*5.5,end);ctx.stroke();
  }
 }
 ctx.globalAlpha=1;const tex=new THREE.Texture(c);tex.needsUpdate=true;tex.anisotropy=8;return tex;
}
// Fine, deterministic root tips with variable reach; alpha cutout
// preserves the same appearance in normal preview and GLB export.
export function hairlineEdgeAlpha(a,edge,s){
 const blend=(s.edgeBlend||0)/100,feather=(s.hairlineFeather||0)*.00033;
 if(blend===0){const irregular=.83+.17*Math.sin(a*47)+.10*Math.sin(a*89);return feather?smooth(edge/Math.max(.0001,feather*irregular)):1;}
 const width=Math.max(feather,.045*blend),grain=.5+.5*Math.sin(a*541+1.5*Math.sin(a*79)),local=.75+.23*Math.sin(a*23)+.19*Math.sin(a*61);
 const fill=smooth(edge/Math.max(.0001,width*local));
 return edge<=0?0:smooth((fill-(1-grain)*.43)/.57);
}
function scalpTexture(s,scalp,guides){
 const c=document.createElement('canvas');c.width=2048;c.height=1024;
 const ctx=c.getContext('2d'),base=new THREE.Color(s.color),hi=new THREE.Color(s.highlight),pixels=ctx.createImageData(c.width,c.height);
 // The root layer follows the lateral flow away from the front part,
 // rather than projecting all its stripes out of one polar singularity.
 const lifts=[base.r,base.g,base.b].map(v=>Math.round(v*255));
 for(let i=0;i<c.width;i++){
  const a=(i+.5)/c.width*Math.PI*2,limit=grownAngle(a,s),ca=Math.cos(a),sa=Math.sin(a);
  for(let j=0;j<c.height;j++){
   const p=(j+.5)/c.height*limit,sp=Math.sin(p),x=sp*sa,z=sp*ca;
   const side=x-s.part/100,front=smooth((z+.22)/.62);
   // Hair-grain curves: front/swept strands and rear meridional strands.
   const u=z+.25*Math.abs(side)+.12*side*side,grain1=.018*Math.sin(u*1130+.35*Math.sin(u*67))+.021*Math.sin(u*2767);
   const grain2=(.019*Math.sin(a*367)+.015*Math.sin(a*859))*smooth(sp/.22);
   const shadow=s.partLength>0? .075*Math.exp(-Math.pow(side/.025,2))*smooth((z-(.65-s.partLength*.0105))/.16):0;
   const l=.91+(front*grain1+(1-front)*grain2)*(1-.85*sleek(s))-shadow+(hash(i*101+j*733+s.seed)-.5)*.026,k=(j*c.width+i)*4;
   for(let channel=0;channel<3;channel++)pixels.data[k+channel]=Math.round(lifts[channel]*l);
   pixels.data[k+3]=255;
  }
 }
 ctx.putImageData(pixels,0,0);
 // Draw the actual projected root paths onto the textured base; this
 // reduces the visual discontinuity between the cap and the hair cards.
 for(let index=0;index<guides.length;index++){
  const guide=guides[index],path=[];if(guide.tube||guide.hidden)continue;let previous=null;
  for(const point of guide.points){
   const q=scalpCoords(scalp,point,s);
   const v=q.v/growthBoundary(q.a,s);if(v>1.025)break;
   let u=q.u;if(previous!==null)u+=Math.round(previous-u);
   previous=u;path.push([u*c.width,v*c.height]);
  }
  if(path.length<2)continue;
  const strands=sleek(s)>0?24:16;
  for(let strand=0;strand<strands;strand++){
   const n=index*19+strand+s.seed,variation=s.style==='loose'&&guide.lock?s.lockContrast/100*(hash(guide.lock.seed+127)-.5):0,col=base.clone().lerp(hi,clamp(hash(n*7)*s.highlights/280+variation*.18,0,1)).multiplyScalar((.86+hash(n*23)*.24)*(1+variation*.16)),offset=(strand-(strands-1)/2)*1.18;
   ctx.strokeStyle='#'+col.getHexString();ctx.globalAlpha=.43;ctx.lineWidth=.52+hash(n*13)*.63;ctx.lineCap='round';
   for(const shift of [-c.width,0,c.width]){ctx.beginPath();for(let j=0;j<path.length;j++){
     const [x,y]=path[j],a=path[Math.max(0,j-1)],b=path[Math.min(path.length-1,j+1)],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy)||1;
     const px=x+shift-dy/len*offset,py=y+dx/len*offset;
     if(j===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);
    }ctx.stroke();}
  }
 }
 ctx.globalAlpha=1;
 // Full coverage is the default. A user can choose actual exposed scalp
 // as a separate styling parameter rather than as a side effect of parting.
 if((s.partLength>0&&s.partExposure>0)||(s.style!=='loose'&&s.edgeSoftness>0)||(s.style==='loose'&&(s.hairlineFeather>0||s.edgeBlend>0))){
  const data=ctx.getImageData(0,0,c.width,c.height);
  for(let i=0;i<c.width;i++){const a=(i+.5)/c.width*Math.PI*2,limit=grownAngle(a,s);
   for(let j=0;j<c.height;j++){let alpha=scalpPartAlpha(a,(j+.5)/c.height*limit,s);if(s.style!=='loose'&&s.edgeSoftness>0){const distance=1-(j+.5)/c.height,feather=s.edgeSoftness*.00032;alpha*=smooth(distance/Math.max(.0001,feather));}if(s.style==='loose'&&(s.hairlineFeather>0||s.edgeBlend>0))alpha*=hairlineEdgeAlpha(a,1-(j+.5)/c.height,s);if(alpha<1)data.data[(j*c.width+i)*4+3]=Math.round(alpha*255);}
  }
  ctx.putImageData(data,0,0);
 }
 const tex=new THREE.Texture(c);tex.needsUpdate=true;tex.anisotropy=4;return tex;
}
function bundleTexture(s){
 const c=document.createElement('canvas');c.width=1024;c.height=1024;const ctx=c.getContext('2d'),base=new THREE.Color(s.color),hi=new THREE.Color(s.highlight);
 ctx.fillStyle='#'+base.clone().multiplyScalar(.74).getHexString();ctx.fillRect(0,0,c.width,c.height);
 for(let i=0;i<1400;i++){const x=hash(i+s.seed)*c.width,col=base.clone().lerp(hi,hash(i*31)*s.highlights/250).multiplyScalar(.84+hash(i*11)*.26);
  ctx.strokeStyle='#'+col.getHexString();ctx.lineWidth=.52+hash(i*7)*.81;ctx.beginPath();ctx.moveTo(x,0);ctx.bezierCurveTo(x-1,320,x+1,700,x,c.height);ctx.stroke();}
 const tex=new THREE.Texture(c);tex.needsUpdate=true;tex.anisotropy=4;return tex;
}
export function createHairMesh(scalp,recipe,human=null,guides=null){
 const s=normalizeHairRecipe(recipe),paths=guides||generateGuides(scalp,s),g=generateHairGeometry(scalp,s,paths);
 const map=hairTexture(s),card=new THREE.MeshPhongMaterial({name:'Hair strands',map,color:0xffffff,side:THREE.DoubleSide,alphaTest:.30,transparent:false,shininess:30,specular:0x201d19,skinning:!!human});
 const cap=new THREE.MeshPhongMaterial({name:'Scalp underlayer',map:scalpTexture(s,scalp,paths),color:0xffffff,side:THREE.DoubleSide,alphaTest:.5,transparent:false,shininess:14,specular:0x151311,skinning:!!human});
 const materials=[card,cap];if(s.style!=='loose')materials.push(new THREE.MeshPhongMaterial({name:'Gathered hair bundles',map:bundleTexture(s),color:0xffffff,side:THREE.DoubleSide,shininess:15,skinning:!!human}));
 if(s.style==='ponytail')materials.push(new THREE.MeshPhongMaterial({name:'Ponytail elastic',color:0x282323,side:THREE.DoubleSide,shininess:7,skinning:!!human}));
 const material=new THREE.MultiMaterial(materials);let mesh;
 if(human){const bones=human.skeleton.bones;let i=bones.findIndex(b=>b.name==='head');if(i<0)i=0;
  g.skinIndices=g.vertices.map(()=>new THREE.Vector4(i,0,0,0));g.skinWeights=g.vertices.map(()=>new THREE.Vector4(1,0,0,0));
  mesh=new THREE.SkinnedMesh(g,material);mesh.skeleton=human.skeleton;mesh.frustumCulled=false;
 }else mesh=new THREE.Mesh(g,material);
 mesh.name=s.name;mesh.renderOrder=3;return {mesh,guides:paths};
}
export function disposeHair(mesh){if(!mesh)return;mesh.parent?.remove(mesh);mesh.geometry.dispose();for(const m of mesh.material.materials||[mesh.material]){m.map?.dispose();m.dispose();}}
