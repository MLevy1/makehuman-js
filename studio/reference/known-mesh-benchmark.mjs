// Offline regression: exact orthographic camera + source triangles + independently
// rendered UV-coordinate images. No shape fitting or perceptual texture heuristics.
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createBake,addView,finishBake,raster} from './texture-bake.mjs';
const dir=process.argv[2];
if(!dir)throw Error('Usage: node known-mesh-benchmark.mjs <capture directory>');
const g=JSON.parse(readFileSync(join(dir,'geometry.json')));
if(g.format!=='known-orthographic-mesh-1')throw Error('Unsupported capture');
const {vertices,faces}=g.body,size=1024;
const sub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const normals=faces.map(f=>{const [a,b,c]=f.ids.map(i=>vertices[i]);const n=cross(sub(b,a),sub(c,a)),l=Math.hypot(...n);return n.map(x=>l?x/l:0);});
const high=Math.max(...vertices.map(v=>v[2])),low=Math.min(...vertices.map(v=>v[2]));
const head=new Uint8Array(size*size);
for(const f of faces){f.head=f.ids.every(i=>vertices[i][2]>low+(high-low)*.855);if(f.head)raster(...f.uv.map(([u,v])=>[u*size,(1-v)*size]),size,size,i=>head[i]=1);}
function capture(camera,width,shift=0){
 return {points:vertices.map(v=>{const p=sub(v,g.center);return {x:(.5+dot(p,camera.right)/g.cameraScale+shift)*width,y:(.5-dot(p,camera.up)/g.cameraScale)*width,z:dot(sub(camera.location,v),camera.direction)};}),facing:normals.map(n=>dot(n,camera.direction)),perspective:false};
}
function image(prefix,key,width){
 const raw=join(dir,prefix+'-'+key+'.rgba');
 if(existsSync(raw)){const data=readFileSync(raw);if(data.length!==width*width*4)throw Error('wrong image dimensions');return {width,height:width,data};}
 const {PNG}=require('pngjs');const img=PNG.sync.read(readFileSync(join(dir,prefix+'-'+key+'.png')));
 if(img.width!==width||img.height!==width)throw Error('wrong image dimensions');return img;
}
function stats(bake,region){
 const errors=[];let domain=0;for(let i=0;i<bake.domain.length;i++)if(bake.domain[i]&&(!region||region[i])){domain++;if(bake.weights[i]){const x=i%size,y=Math.floor(i/size),u=(x+.5)/size,v=1-(y+.5)/size;errors.push(size*Math.hypot(bake.rgba[i*4]/255-u,bake.rgba[i*4+1]/255-v));}}
 errors.sort((a,b)=>a-b);const quantile=q=>+(errors[Math.floor((errors.length-1)*q)]??0).toFixed(2);
 return {coveragePct:+(100*errors.length/domain).toFixed(2),medianAtlasPx:quantile(.5),p95AtlasPx:quantile(.95),over10PxPct:+(100*errors.filter(e=>e>10).length/errors.length).toFixed(2)};
}
function run(prefix,width,shift=0){
 const bake=createBake(size,faces);
 for(const [key,camera] of Object.entries(g.views)){
  const view=capture(camera,width,shift);view.photo=image(prefix,key,width);
  addView(bake,faces,view,{minFacing:.18,rejectBackdrop:false,anchorFace:key==='front'});
 }
 const report=prefix==='uv'?{all:stats(bake),head:stats(bake,head)}:null;
 const out=finishBake(bake,2,{gapRadius:0});
 const name=prefix+(shift?' shifted':'');writeFileSync(join(dir,name+'.rgba'),out.rgba);return report;
}
const results={sourceBodyVertices:vertices.length,sourceBodyTriangles:faces.length,atlasSize:size,cameraCheckMaxPx:Math.max(...Object.values(g.views).map(v=>v.projectionCheckMaxPx)),exact:run('uv',768),shiftedControl:run('uv',768,.02)};
run('photo',1536);
console.log(JSON.stringify(results,null,2));writeFileSync(join(dir,'results.json'),JSON.stringify(results,null,2));
assert.ok(results.cameraCheckMaxPx<.01,'Calibration differs from renderer');
assert.ok(results.exact.head.coveragePct>=70,'Insufficient head coverage');
assert.ok(results.exact.head.p95AtlasPx<=12,'Known-mesh head reprojection failed');
assert.ok(results.exact.head.over10PxPct<=10,'Excessive head UV outliers');
assert.ok(results.shiftedControl.head.medianAtlasPx>results.exact.head.medianAtlasPx*5,'Misregistration control did not fail as expected');
console.log('Known-mesh baseline passed; shifted-camera control detected.');
