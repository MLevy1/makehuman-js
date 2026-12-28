// Independent locks: photo/camera/placement/pose belong to each reference; scale/shape are shared.
export const viewLockKeys=['photo','camera','placement','pose'];
export const sharedLockKeys=['scale','shape'];
export const lockOrder=['photo','scale','camera','placement','pose','shape'];
export function normalizeLocks(value,keys){
 return Object.fromEntries(keys.map(k=>[k,value?.[k]===true]));
}
export function isLocked(shared,view,key){
 return (sharedLockKeys.includes(key)?shared:view)?.[key]===true;
}
export function nextUnlocked(shared,view){
 return lockOrder.find(k=>!isLocked(shared,view,k))||null;
}
export function canReplacePhoto(view){return !viewLockKeys.some(k=>view?.[k]===true);}
export function undoUnlocked(camera,pose,previousCamera,previousPose,view){
 return {camera:!view?.camera&&previousCamera?previousCamera:camera,pose:!view?.pose&&previousPose?previousPose:pose};
}
// Keep actual mesh height constant using the existing height morph, not the camera.
// A bounded secant search is fast for the usual small contour adjustments.
export function solveHeightLock({target,min,max,value,height,apply,tolerance=.12,maxSteps=5}){
 let x=value,y=height,best={x,y};if(Math.abs(y-target)<=tolerance)return {ok:true,value:x,height:y};
 let slope=50/Math.max(1e-6,max-min);
 for(let i=0;i<maxSteps;i++){
  const next=Math.max(min,Math.min(max,x+(target-y)/slope));
  if(Math.abs(next-x)<1e-7)break;
  const ny=apply(next);if(!Number.isFinite(ny))break;
  if(Math.abs(ny-target)<Math.abs(best.y-target))best={x:next,y:ny};
  const measured=(ny-y)/(next-x);if(Number.isFinite(measured)&&measured>1e-4)slope=measured;
  x=next;y=ny;if(Math.abs(y-target)<=tolerance)return {ok:true,value:x,height:y};
 }
 if(best.x!==x){y=apply(best.x);x=best.x;}
 return {ok:Math.abs(y-target)<=tolerance,value:x,height:y};
}

