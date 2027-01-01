// Direct-fitting metadata travels alongside the legacy numeric modifier map.
// Missing metadata is the legacy (unmodified) geometry. Malformed direct
// geometry is rejected instead of silently loading a mismatched texture.
import {checkedProjectionMesh} from './projection-mesh.mjs';
import {normalizeDirectFit} from '../src/js/human/direct-fit.mjs';
export function checkedDirectFit(value){
 if(value==null)return null;
 const fit=normalizeDirectFit(value);
 if(!fit)throw Error('Invalid saved direct geometry. Rebake or restore the original project.');
 return fit;
}
export function sameDirectFit(a,b){return JSON.stringify(checkedDirectFit(a))===JSON.stringify(checkedDirectFit(b));}
export function projectionGeometry(modifiers,directFit=null){
 if(!modifiers||typeof modifiers!=='object'||Array.isArray(modifiers))throw Error('Invalid saved shape modifiers.');
 return {modifiers:{...modifiers},experimentalDirectFit:checkedDirectFit(directFit)};
}
export function geometryFromSkin(record){
 if(!record?.referenceShape)throw Error('The installed texture has no bake-time geometry.');
 return {...projectionGeometry(record.referenceShape,record.referenceDirectFit),...(record.referenceMesh?{mesh:checkedProjectionMesh(record.referenceMesh)}:{})};
}
