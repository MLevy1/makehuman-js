// Build from the stock MakeHuman UV texture assets already distributed with Studio.
import {readFile,readdir,writeFile} from 'node:fs/promises';
import {join,dirname,extname,relative} from 'node:path';
import {PNG} from 'pngjs';
import {linear,lab,center,robust,palette} from './core.mjs';
export async function generateExemplars(skinsDir,output){
 const files=[];async function walk(dir){for(const e of await readdir(dir,{withFileTypes:true})){const p=join(dir,e.name);if(e.isDirectory()&&e.name!=='textures')await walk(p);else if(e.isFile()&&e.name.endsWith('.json')&&!e.name.includes('aligned-v1'))files.push(p);}}
 await walk(skinsDir);const exemplars=[],seen=new Set();
 for(const path of files){try{
  const mat=JSON.parse(await readFile(path,'utf8'));if(typeof mat.mapDiffuse!=='string'||extname(mat.mapDiffuse).toLowerCase()!=='.png')continue;
  const source=join(dirname(path),mat.mapDiffuse);if(seen.has(source))continue;seen.add(source);const img=PNG.sync.read(await readFile(source));
  if(img.width<128||img.height<128||Math.abs(img.width/img.height-1)>.05)continue;
  // Common MakeHuman UV chest patch between documented nipple-ring UV landmarks.
  // This is a small local diffuse-texture exemplar, not an entire atlas or scan.
  const pixels=[];for(let j=0;j<48;j++)for(let i=0;i<48;i++){
   const u=.3805+(i/47-.5)*.055,v=.69782+(j/47-.5)*.045,x=Math.round(u*(img.width-1)),y=Math.round((1-v)*(img.height-1)),k=(y*img.width+x)*4;
   if(img.data[k+3]<240)continue;const c=[0,1,2].map(n=>linear(img.data[k+n]/255));const l=lab(c);if(l[0]<.12||l[0]>.98||Math.hypot(l[1],l[2])>.25)continue;pixels.push(c);
  }
  if(pixels.length<300)continue;const valid=robust(pixels),base=center(valid),L=lab(base),spread=Math.sqrt(valid.reduce((s,c)=>s+lab(c).reduce((a,x,i)=>a+(x-L[i])**2,0),0)/valid.length);
  const points=valid.filter((_,i)=>i%3===0).map(c=>({c,w:1}));
  exemplars.push({name:relative(skinsDir,path).replace(/\.json$/,'').replace(/_/g,' '),source:relative(skinsDir,source),base,spread,palette:palette(points)});
 }catch(err){console.warn('Skipped skin exemplar '+relative(skinsDir,path)+': '+err.message);}}
 await writeFile(output,JSON.stringify({version:1,description:'Stock MakeHuman diffuse-map chest patch samples, not calibrated reflectance data',exemplars}));
 console.log('Stock skin material exemplars:',exemplars.length);
}
