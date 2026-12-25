import assert from 'node:assert/strict';
import {W,H,HEAD,FLOOR,containPhoto,calibratedPhoto,toCanvas,toPhoto,validHeightPoints,pixelsPerDM,landmarkDeltaCm} from './calibration.js';
const ref={img:{width:900,height:1800},head:{x:450,y:100},floor:{x:450,y:1700}};
assert.ok(validHeightPoints(ref.head,ref.floor));assert.ok(!validHeightPoints(ref.floor,ref.head));
let t=calibratedPhoto(ref,170);assert.equal(toCanvas(ref.floor,t).y,FLOOR);assert.ok(Math.abs(toCanvas(ref.head,t).y-HEAD)<1e-6);
for(const t of [containPhoto(900,1800),calibratedPhoto({...ref,flip:true,angle:13,zoom:1.04,dx:20,dy:-10},170)]){
 const x={x:326,y:1398},round=toPhoto(toCanvas(x,t),t);assert.ok(Math.abs(round.x-x.x)<1e-6&&Math.abs(round.y-x.y)<1e-6);
}
assert.ok(Math.abs(landmarkDeltaCm(100,100+pixelsPerDM(170),170)-10)<1e-6);
assert.equal(W,540);assert.equal(H,680);console.log('Reference calibration transforms passed');
