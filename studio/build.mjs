import { build } from 'esbuild';
import { cp, mkdir, rm, readFile, writeFile, rename } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {packTargets} from '../src/js/human/target-runs.mjs';
import {generateAlignedSkin} from './generate-aligned-skin.mjs';
const dir=dirname(fileURLToPath(import.meta.url));
const dist=join(dir,'dist'), modules=join(dir,'node_modules');
const hash=buffer=>createHash('sha256').update(buffer).digest('hex').slice(0,16);
await rm(dist,{recursive:true,force:true});await mkdir(dist,{recursive:true});
await build({entryPoints:[join(dir,'app-source.js')],bundle:true,format:'esm',target:'safari15',outfile:join(dist,'app.js'),nodePaths:[modules],minify:true});
// Content-hashed filenames prevent stale browser or CDN assets from being
// combined with the HTML from a newer deployment. Data paths stay stable.
const appName='app-'+hash(await readFile(join(dist,'app.js')))+'.js';
await rename(join(dist,'app.js'),join(dist,appName));
const style=await readFile(join(dir,'studio.css'));
const styleName='studio-'+hash(style)+'.css';
await writeFile(join(dist,styleName),style);
const html=await readFile(join(dir,'index.html'),'utf8');
await writeFile(join(dist,'index.html'),html.replace('./app.js','./'+appName).replace('./studio.css','./'+styleName));
const refDir=join(dist,'reference');await mkdir(refDir,{recursive:true});
await build({entryPoints:[join(dir,'reference','reference-source.js')],bundle:true,format:'esm',target:'safari15',outfile:join(refDir,'reference.js'),nodePaths:[modules],minify:true});
const refName='reference-'+hash(await readFile(join(refDir,'reference.js')))+'.js';
await rename(join(refDir,'reference.js'),join(refDir,refName));
const refStyle=await readFile(join(dir,'reference','reference.css'));const refStyleName='reference-'+hash(refStyle)+'.css';
await writeFile(join(refDir,refStyleName),refStyle);
const refHTML=await readFile(join(dir,'reference','index.html'),'utf8');
await writeFile(join(refDir,'index.html'),refHTML.replace('./reference.js','./'+refName).replace('./reference.css','./'+refStyleName));
await cp(join(modules,'makehuman-data/public/data'),join(dist,'data'),{recursive:true});
const dense=await readFile(join(dist,'data','targets','targets.bin'));
const model=JSON.parse(await readFile(join(dist,'data','models','human_full_size.json'),'utf8'));
const runs=packTargets(new Int16Array(dense.buffer,dense.byteOffset,dense.byteLength/2),model.vertices.length);
await writeFile(join(dist,'data','targets','targets.runs.bin'),new Uint8Array(runs));
console.log('Lossless reference targets:',(dense.byteLength/1e6).toFixed(1),'MB →',(runs.byteLength/1e6).toFixed(1),'MB');
await generateAlignedSkin(join(dist,'data','skins'));
await writeFile(join(dist,'.nojekyll'),'');
console.log('Character Studio ready in studio/dist:',appName,styleName);

