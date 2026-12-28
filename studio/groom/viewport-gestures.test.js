import assert from 'node:assert/strict';
import {attachViewportGestures} from './viewport-gestures.js';
class Canvas extends EventTarget{
 captures=new Set();failCapture=false;
 contains(t){return t===this;}
 setPointerCapture(id){if(this.failCapture)throw Error('capture not available');this.captures.add(id);}
 hasPointerCapture(id){return this.captures.has(id);}
 releasePointerCapture(id){this.captures.delete(id);}
}
const cv=new Canvas(),root=new EventTarget(),doc=new EventTarget(),calls=[];
let mode='orbit';
const add=(name)=>(...args)=>calls.push([name,...args]);
const controls=attachViewportGestures(cv,{root,doc,getMode:()=>mode,orbit:add('orbit'),pan:add('pan'),zoom:add('zoom'),paintStart:add('paintStart'),paintMove:add('paintMove'),paintEnd:add('paintEnd'),pick:add('pick'),selectStart:add('selectStart'),selectMove:add('selectMove'),selectEnd:add('selectEnd'),selectCancel:add('selectCancel'),end:add('end')});
const emit=(target,type,fields={})=>{const e=new Event(type,{cancelable:true});Object.assign(e,fields);target.dispatchEvent(e);};
const down=(id,x=0,y=0,primary=true)=>emit(cv,'pointerdown',{pointerId:id,clientX:x,clientY:y,pointerType:'touch',isPrimary:primary,button:0});
const move=(id,x,y)=>emit(root,'pointermove',{pointerId:id,clientX:x,clientY:y,pointerType:'touch'});
const up=(id,x=0,y=0)=>emit(root,'pointerup',{pointerId:id,clientX:x,clientY:y,pointerType:'touch'});
const count=name=>calls.filter(c=>c[0]===name).length;
function verifyRecovered(id){const before=count('orbit');down(id);move(id,15,8);up(id,15,8);assert.equal(count('orbit'),before+1);}
down(1);move(1,20,4);down(2,50,4,false);move(2,70,6);assert(count('pan')&&count('zoom'));up(2,70,6);const before=count('orbit');move(1,30,7);assert.equal(count('orbit'),before+1,'Orbit must resume after lifting one finger');up(1,30,7);
down(3);down(4,50,0,false);move(4,60,0);verifyRecovered(5); // Missing BOTH end events
down(6);down(7,30,0,false);emit(root,'pointercancel',{pointerId:7});verifyRecovered(8);
down(9);emit(cv,'lostpointercapture',{pointerId:9});verifyRecovered(10);
down(11);emit(root,'blur');verifyRecovered(12);
down(13);emit(doc,'visibilitychange');verifyRecovered(14);
down(15);emit(root,'touchend',{touches:[]});await new Promise(r=>setTimeout(r,5));verifyRecovered(16);
down(17);controls.reset();verifyRecovered(18);
down(171,5,5);down(172,55,5,false);emit(root,'touchend',{touches:[{clientX:55,clientY:5}]});await new Promise(r=>setTimeout(r,5));const partial=count('orbit');move(172,65,10);assert.equal(count('orbit'),partial+1,'Missing partial pointer end must not retain phantom pinch');up(172,65,10);
cv.failCapture=true;verifyRecovered(19);cv.failCapture=false;
mode='pan';const bp=count('pan');down(20);move(20,25,12);up(20,25,12);assert.equal(count('pan'),bp+1);
mode='paint';let start=count('paintStart');down(21);down(22,30,0,false);move(22,40,0);up(22);move(21,15,2);up(21);assert.equal(count('paintStart'),start,'Pinch must not paint');
down(23,4,4);up(23,4,4);assert.equal(count('paintStart'),start+1);
down(24);move(24,10,0);move(24,18,4);up(24,18,4);assert.equal(count('paintStart'),start+2);assert.equal(count('paintMove'),2);assert.equal(count('paintEnd'),2);
mode='guide';down(25,8,4);up(25,8,4);assert.equal(count('pick'),1);
down(26);down(27,45,0,false);up(27);up(26);assert.equal(count('pick'),1);
mode='orbit';verifyRecovered(28);
assert.equal(cv.captures.size,0);
console.log('Viewport: orbit, pan, two-finger zoom/pan, pinch recovery, interrupted capture, touch fallback, mode reset, paint and guide selection passed');

mode='groom';down(31,8,4);up(31,8,4);assert.equal(count('selectStart'),1);assert.equal(count('selectEnd'),1);
down(32,1,1);move(32,12,12);move(32,24,18);up(32,24,18);assert.equal(count('selectMove'),2);assert.equal(count('selectEnd'),2);
down(33,1,1);move(33,8,8);down(34,50,0,false);move(34,60,10);up(34);up(33);assert.equal(count('selectCancel'),1);assert.equal(count('selectEnd'),2);
mode='orbit';verifyRecovered(35);
console.log('Groom gesture: tap, drag, cancelled lasso/brush on pinch, orbit recovery passed');
mode='sculpt';const bs=count('selectStart'),be=count('selectEnd'),bc=count('selectCancel');
down(36);move(36,10,7);up(36,10,7);assert.equal(count('selectStart'),bs+1);assert.equal(count('selectEnd'),be+1);
down(37);move(37,8,8);down(38,50,0,false);move(38,65,10);up(38);up(37);assert.equal(count('selectCancel'),bc+1);assert.equal(count('selectEnd'),be+1);
mode='orbit';verifyRecovered(39);
console.log('Sculpt gesture: drag, pinch cancellation and orbit recovery passed');
