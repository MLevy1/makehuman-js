// Procedural albedo hypotheses, not measurements of tissue or material chemistry.
// Oklab offsets keep color structure linked to the fitted base tone.
import {lab,clamp,hex,correct} from './core.mjs?v=14';
export function fromLab([L,a,b]){
 const ll=(L+.3963377774*a+.2158037573*b)**3,mm=(L-.1055613458*a-.0638541728*b)**3,ss=(L-.0894841775*a-1.2914855480*b)**3;
 return [4.0767416621*ll-3.3077115913*mm+.2309699292*ss,-1.2684380046*ll+2.6097574011*mm-.3413193965*ss,-.0041960863*ll-.7034186147*mm+1.7076147010*ss];
}
function gamut(v){let [L,a,b]=v;L=clamp(L,.025,.975);for(let n=0;n<18;n++){const c=fromLab([L,a,b]);if(c.every(x=>x>=0&&x<=1))return c;a*=.87;b*=.87;}return fromLab([L,0,0]).map(x=>clamp(x));}
const distance=(a,b)=>a.reduce((s,x,i)=>s+(x-b[i])**2,0);
export function chooseExemplar(base,exemplars){if(!exemplars?.length)return null;const l=lab(base);return exemplars.reduce((best,x)=>distance(l,lab(x.base))<distance(l,lab(best.base))?x:best);}
const recipes={
 Skin:[
 ['Base pigmentation',.38,0,0,0],['Lighter pigment variation',.16,.055,-.005,.003],['Deeper pigment variation',.15,-.07,.016,.013],['Red / vascular appearance',.12,-.018,.047,-.011],['Golden / olive undertone',.10,.012,-.033,.035],['Cool muted undertone',.07,-.026,-.008,-.033],['Small concentrated pigment',.02,-.105,.028,.020]],
 Hair:[['Dominant strand',.38,0,0,0],['Lighter strands',.17,.10,.006,.027],['Darker strands / roots',.19,-.09,.005,-.005],['Warm strand variation',.12,.01,.035,.04],['Cool strand variation',.09,-.02,-.018,-.028],['Fine pale strands',.05,.16,-.025,-.008]],
 Eyes:[['Dominant iris pigment',.36,0,0,0],['Inner radial fibers',.21,.085,.015,.03],['Deeper radial fibers',.18,-.08,.008,-.01],['Outer iris ring',.12,-.12,-.01,-.025],['Secondary pigment flecks',.08,.015,.025,.04],['Pale fibers',.05,.12,-.02,-.015]],
 Lips:[['Base lip pigment',.38,0,0,0],['Red pigment variation',.2,-.018,.05,.005],['Lighter pigment',.17,.065,-.015,-.005],['Deeper pigment',.13,-.07,.02,-.017],['Cooler tone',.08,-.018,.003,-.035],['Muted edge pigment',.04,.025,-.035,.012]],
 'Pigmentation / areola':[['Base pigment',.39,0,0,0],['Lighter pigment',.18,.055,-.01,-.005],['Deeper pigment',.18,-.065,.018,.006],['Warm variation',.1,-.012,.04,.02],['Cool variation',.1,-.02,-.008,-.035],['Fine pigment detail',.05,-.1,.018,.01]],
 'Tattoo / pigment':[['Dominant ink appearance',.48,0,0,0],['Dense pigment',.2,-.06,.01,0],['Diffuse / faded pigment',.18,.08,-.018,.012],['Cool pigment variation',.08,-.02,-.01,-.025],['Warm pigment variation',.06,.018,.022,.021]],
 Fabric:[['Dominant dye',.41,0,0,0],['Lighter fibers',.18,.075,-.01,-.004],['Darker fibers',.19,-.075,.008,.004],['Sun-faded dye',.09,.045,-.015,.018],['Secondary fiber color',.08,-.014,.02,-.02],['Fine weave variation',.05,-.04,-.015,.012]],
 'Other material':[['Base color',.45,0,0,0],['Lighter variation',.2,.065,0,0],['Deeper variation',.2,-.065,0,0],['Warmer variation',.075,0,.016,.022],['Cooler variation',.075,0,-.012,-.022]]
};
const regionWeights=(family,region,roles)=>{
 if(family!=='Skin')return roles;
 const r=region.toLowerCase();let weights=roles.map(x=>x[1]);
 if(/cheek|nose|ear|elbow|knee|knuckle/.test(r))weights[3]*=1.65;
 if(/palm|sole/.test(r)){weights[1]*=1.5;weights[2]*=.65;}
 if(/forearm|hand|face|shoulder/.test(r)){weights[2]*=1.25;weights[6]*=1.35;}
 if(/back|abdomen|torso|chest/.test(r)){weights[3]*=.8;weights[0]*=1.15;}
 const sum=weights.reduce((s,x)=>s+x,0);return roles.map((x,i)=>[x[0],weights[i]/sum,...x.slice(2)]);
};
export function surfaceRecipe(base,family,region,variation=100,exemplar=null){
 const ref=lab(base),roles=regionWeights(family,region,recipes[family]||recipes['Other material']);
 // Use the actual stock texture's spread to tune the procedural contrast, not
 // to claim individual RGB samples have identifiable biological causes.
 const exemplarScale=exemplar?clamp(exemplar.spread/.045,.7,1.3):1;
 const strength=clamp(variation/100,0,2)*exemplarScale;
 // Center the offsets: a recipe adds variation without shifting the fitted mean.
 const offset=[2,3,4].map(i=>roles.reduce((s,x)=>s+x[1]*x[i],0));
 const lightScale=Math.min(1,Math.max(.32,ref[0]/.42,(1-ref[0])*.25),Math.max(.25,(1-ref[0])/.32));
 return roles.map(([role,fraction,L,a,b])=>({role,fraction,color:gamut([ref[0]+(L-offset[0])*strength*lightScale,ref[1]+(a-offset[1])*strength*lightScale,ref[2]+(b-offset[2])*strength*lightScale])}));
}
export function enrichProfiles(profiles,variation=100,exemplars=[],linkSkin=true){
 const skin=profiles.filter(p=>p.family==='Skin');let shared=null;
 if(linkSkin&&skin.length){const weights=skin.map(p=>Math.sqrt(p.photos));const total=weights.reduce((a,b)=>a+b,0);shared=[0,1,2].map(i=>skin.reduce((s,p,j)=>s+p.baseColor[i]*weights[j],0)/total);}
 return profiles.map(p=>{
  const observedBase=p.baseColor;
  const base=shared&&p.family==='Skin'?observedBase.map((v,i)=>v*.57+shared[i]*.43):observedBase;
  const ex=p.family==='Skin'?chooseExemplar(base,exemplars):null;
  const fitted=surfaceRecipe(base,p.family,p.region,variation,ex);
  const templatePalette=ex?ex.palette.map(s=>({fraction:s.fraction,color:gamut(lab(s.color).map((v,i)=>lab(base)[i]+(v-lab(ex.base)[i])*clamp(variation/100,0,2)))})):[];
  return {...p,observedBase,baseColor:base,baseMatch:p.fitted,fitted,template:ex?{name:ex.name,source:ex.source,base:ex.base,spread:ex.spread,palette:ex.palette,adaptedPalette:templatePalette}:null,recipeMethod:'procedural albedo color roles; weights are design proportions, not measured fractions',variation,linkedSkin:!!(shared&&p.family==='Skin')};
 });
}
// Deterministic, multi-scale color-field preview; no baked lighting or normal map.
function hash(x,y,seed){let n=Math.imul(x+73,374761393)^Math.imul(y+127,668265263)^Math.imul(seed+1,144664877);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295;}
function noise(x,y,seed){let i=Math.floor(x),j=Math.floor(y),a=x-i,b=y-j;a=a*a*(3-2*a);b=b*b*(3-2*b);return (hash(i,j,seed)*(1-a)+hash(i+1,j,seed)*a)*(1-b)+(hash(i,j+1,seed)*(1-a)+hash(i+1,j+1,seed)*a)*b;}
export function previewPixels(p,w=220,h=104){
 const out=new Uint8ClampedArray(w*h*4),colors=p.fitted.map(x=>x.color),thresholds=p.fitted.map((_,i)=>p.fitted.slice(0,i+1).reduce((s,x)=>s+x.fraction,0));
 const seed=[...p.region].reduce((s,x)=>(s*31+x.charCodeAt(0))|0,17);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  let v;
  if(p.family==='Hair')v=.79*noise(x/2.3,y/65,seed)+.21*noise(x/14,y/18,seed+4);
  else if(p.family==='Fabric')v=.53*noise(x/30,y/25,seed)+.27*hash(x>>1,y>>1,seed+2)+.2*((x+y)%4)/3;
  else if(p.family==='Eyes'){let dx=(x-w/2)/w,dy=(y-h/2)/h,angle=Math.atan2(dy,dx);v=.7*noise(angle*24,Math.hypot(dx,dy)*7,seed)+.3*noise(x/17,y/17,seed+9);}
  else v=.48*noise(x/42,y/35,seed)+.31*noise(x/12,y/12,seed+3)+.21*hash(x,y,seed+8);
  // Map a roughly bell-shaped noise distribution to coverage bins.
  v=clamp((v-.5)*1.65+.5);let i=thresholds.findIndex(t=>v<=t);if(i<0)i=colors.length-1;
  let c=colors[i];const mix=p.family==='Skin'?.72:.55,base=p.baseColor;
  if(p.template?.adaptedPalette?.length){const tp=p.template.adaptedPalette,u=hash(x>>1,y>>1,seed+7);let sum=0;const chosen=tp.find(s=>(sum+=s.fraction)>=u)||tp[tp.length-1];c=c.map((v,j)=>clamp(v*.82+chosen.color[j]*.18));}
  const k=(y*w+x)*4;for(let j=0;j<3;j++){const z=clamp(c[j]*mix+base[j]*(1-mix));out[k+j]=Math.round((z<=.0031308?z*12.92:1.055*z**(1/2.4)-.055)*255);}out[k+3]=255;
 }
 return out;
}

