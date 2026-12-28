// Mobile viewport input. A gesture is transient, not project state.
// Recover on a fresh primary pointer, cancelled capture, or view/mode change.
export function attachViewportGestures(canvas,{
 root=window,doc=document,getMode,isReady=()=>true,
 orbit=()=>{},pan=()=>{},zoom=()=>{},paintStart=()=>{},paintMove=()=>{},paintEnd=()=>{},pick=()=>{},selectStart=()=>{},selectMove=()=>{},selectEnd=()=>{},selectCancel=()=>{},end=()=>{}
}){
 const pointers=new Map();
 let multi=false,painting=false,selecting=false,origin=null,moved=false,generation=0;
 const point=e=>({x:e.clientX,y:e.clientY,clientX:e.clientX,clientY:e.clientY});
 const delta=(a,b)=>({x:b.x-a.x,y:b.y-a.y});
 const span=([a,b])=>Math.max(1,Math.hypot(a.x-b.x,a.y-b.y));
 const mid=([a,b])=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
 function release(id){try{if(canvas.hasPointerCapture?.(id))canvas.releasePointerCapture(id);}catch{}}
 function finishPaint(){if(painting){painting=false;paintEnd();}}
 function cancelSelection(){if(selecting){selecting=false;selectCancel();}}
 function reset(){
  const ids=[...pointers.keys()];generation++;
  pointers.clear();multi=false;origin=null;moved=false;
  finishPaint();cancelSelection();
  for(const id of ids)release(id);
  end();
 }
 function down(e){
  if(!isReady()||(e.pointerType==='mouse'&&e.button!==0))return;
  // Safari can resume after an interrupted sequence without sending
  // its final pointerup. A new primary contact must start from zero.
  if(e.isPrimary||e.pointerType==='mouse'||pointers.has(e.pointerId))reset();
  const p={...point(e),type:e.pointerType};generation++;pointers.set(e.pointerId,p);
  try{canvas.setPointerCapture(e.pointerId);}catch{} // window listeners are the fallback
  e.preventDefault();
  if(pointers.size===1){origin=p;moved=false;}
  else{multi=true;finishPaint();cancelSelection();}
 }
 function move(e){
  const old=pointers.get(e.pointerId);if(!old)return;
  if(e.pointerType==='mouse'&&e.buttons===0){reset();return;}
  const before=[...pointers.values()],p={...point(e),type:e.pointerType};pointers.set(e.pointerId,p);
  e.preventDefault();
  const after=[...pointers.values()];
  if(after.length>2)return;
  if(after.length===2){
   multi=true;const d=delta(mid(before),mid(after));
   pan(d.x,d.y);zoom(span(before)/span(after));return;
  }
  const d=delta(old,p),mode=getMode();
  if(mode==='orbit'){orbit(d.x,d.y);return;}
  if(mode==='pan'){pan(d.x,d.y);return;}
  // Lifting one finger after a pinch resumes navigation immediately,
  // but must not turn the remaining finger into an accidental paint stroke.
  if(multi)return;
  if(!origin)origin=old;
  if(Math.hypot(p.x-origin.x,p.y-origin.y)>4)moved=true;
  if((mode==='groom'||mode==='sculpt')&&moved){if(!selecting){selecting=true;selectStart(origin);}selectMove(p);}
  if(mode==='paint'&&moved){
   if(!painting){painting=true;paintStart(origin);}
   paintMove(p);
  }
 }
 function up(e){
  if(!pointers.has(e.pointerId))return;
  const mode=getMode(),single=pointers.size===1&&!multi;
  const wasPainting=painting;
  pointers.delete(e.pointerId);
  if(single&&!moved&&!wasPainting){
   if(mode==='paint'){painting=true;paintStart(point(e));}
   if(mode==='guide')pick(point(e));
   if(mode==='groom'||mode==='sculpt'){selecting=true;selectStart(point(e));}
  }
  // Clear state BEFORE releasing capture: lostpointercapture can be
  // delivered synchronously, or after the next event in some browsers.
  if(!pointers.size){if(selecting){selecting=false;if(single)selectEnd();else selectCancel();}multi=false;origin=null;moved=false;finishPaint();end();}
  release(e.pointerId);
 }
 function cancel(e){if(pointers.has(e.pointerId))reset();}
 canvas.addEventListener('pointerdown',down,{passive:false});
 // Window-level movement/end handling survives rejected pointer capture,
 // drag outside the preview, and controls covering the canvas.
 root.addEventListener('pointermove',move,{capture:true,passive:false});
 root.addEventListener('pointerup',up,true);
 root.addEventListener('pointercancel',cancel,true);
 canvas.addEventListener('lostpointercapture',cancel);
 root.addEventListener('pointerdown',e=>{if(pointers.size&&!canvas.contains(e.target))reset();},true);
 // When a touch end is missing for just one finger, reconcile the
 // remaining physical contact instead of retaining a phantom pinch.
 function reconcile(touches){
  if(touches.length!==1||pointers.size<2||[...pointers.values()].some(p=>p.type!=='touch'))return;
  const finger=touches[0];let keep=null,best=18;
  for(const [id,p] of pointers){const d=Math.hypot(p.x-finger.clientX,p.y-finger.clientY);if(d<=best){best=d;keep=id;}}
  if(keep===null){reset();return;}
  for(const id of [...pointers.keys()])if(id!==keep){pointers.delete(id);release(id);}
  pointers.set(keep,{...point(finger),type:'touch'});
  // Preserve multi so painting still waits for a fresh contact. Orbit
  // and Pan, however, immediately work again with the remaining finger.
 }
 canvas.addEventListener('touchstart',e=>reconcile(e.touches),{passive:true});
 // Touch events are an independent backup for mobile browsers that
 // occasionally omit a pointer end during system gestures.
 root.addEventListener('touchend',e=>{const session=generation;const touches=Array.from(e.touches);setTimeout(()=>{if(session!==generation||!pointers.size)return;if(!touches.length)reset();else reconcile(touches);},0);},true);
 root.addEventListener('touchcancel',()=>reset(),true);
 root.addEventListener('blur',reset);
 root.addEventListener('pagehide',reset);
 root.addEventListener('pageshow',reset);
 doc.addEventListener('visibilitychange',reset);
 canvas.addEventListener('contextmenu',e=>{e.preventDefault();reset();});
 canvas.addEventListener('gesturestart',e=>e.preventDefault(),{passive:false});
 canvas.addEventListener('gesturechange',e=>e.preventDefault(),{passive:false});
 canvas.addEventListener('gestureend',e=>{e.preventDefault();reset();},{passive:false});
 return {reset};
}
