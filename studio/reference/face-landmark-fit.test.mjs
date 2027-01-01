import assert from 'node:assert/strict';
import {fitFaceLandmarks,checkFaceEdges} from './face-landmark-fit.mjs';
const anchors={'l-eye':[.3,7,1],'r-eye':[-.3,7,1],nose:[0,6.7,1.3],mouth:[0,6.4,1.2],chin:[0,6,1]};
const vertices=[...Object.values(anchors),[0,5,1],[0,-5,0]];
const observations=Object.keys(anchors).flatMap(key=>[0,1,2].map(axis=>({key,axis,delta:axis===2?.3:.1})));
const fit=fitFaceLandmarks(vertices,anchors,observations,{fadeStart:5,fadeEnd:6,radius:1.5});
assert.ok(fit.offsets[0][2]>.25);assert.deepEqual(fit.offsets[6],[0,0,0]);
assert.ok(checkFaceEdges(vertices,[{ids:[0,1,2]},{ids:[2,3,4]}],fit.offsets).ok);
assert.throws(()=>fitFaceLandmarks(vertices,anchors,observations.filter(o=>o.axis!==2),{fadeStart:5,fadeEnd:6,radius:1.5}),/profile/);
const contradictory=[...observations,{key:'nose',axis:2,delta:-.2}];assert.ok(fitFaceLandmarks(vertices,anchors,contradictory,{fadeStart:5,fadeEnd:6,radius:1.5}).rejected.some(s=>s.includes('nose')));
console.log('Direct face landmark fit: independent axes, conflicting-view rejection, smooth neck boundary and topology checks passed');

// Even a deliberately uneven landmark correction cannot bend the upper
// or rear cranium: every unobserved skull vertex shares the same translation.
const skull=[[0,8,1],[0,8,-.4],[.6,7.8,.2],[0,7,-.8]];
const varied=observations.map(o=>({...o,delta:o.delta+(o.key==='nose'&&o.axis===2?.15:0)}));
const guarded=fitFaceLandmarks([...vertices,...skull],anchors,varied,{fadeStart:5,fadeEnd:6,radius:1.5});
for(let i=vertices.length+1;i<vertices.length+skull.length;i++)assert.deepEqual(guarded.offsets[i],guarded.offsets[vertices.length]);
