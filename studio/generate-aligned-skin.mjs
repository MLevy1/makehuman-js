import {readFile,writeFile} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {PNG} from 'pngjs';
import {ORIGINAL_SKIN,ALIGNED_SKIN,resample} from './skin-alignment.mjs';
export async function generateAlignedSkin(skinsDir){
 const originalPath=join(skinsDir,ORIGINAL_SKIN);
 const material=JSON.parse(await readFile(originalPath,'utf8'));
 const source=PNG.sync.read(await readFile(join(dirname(originalPath),material.mapDiffuse)));
 if(source.width!==512||source.height!==512)throw Error('Original diffuse map dimensions changed; review landmark offsets.');
 const corrected=resample(source);
 const alignedPath=join(skinsDir,ALIGNED_SKIN);
 const mapDiffuse='textures/aligned-v1-2048.png';
 await writeFile(join(dirname(alignedPath),mapDiffuse),PNG.sync.write(corrected,{colorType:2}));
 await writeFile(alignedPath,JSON.stringify({...material,mapDiffuse},null,2)+'\n');
}
