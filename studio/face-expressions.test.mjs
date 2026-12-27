import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {weights,rotations,paired,setWeight,scaledPreset,presets,multiplyQuaternion,FaceExpressionRig,expressionGroup} from './face-expressions.mjs';
const units=JSON.parse(readFileSync(new URL('./face-pose-units.json',import.meta.url))).units;
const approx=(a,b)=>Math.abs(a-b)<1e-6;
test('the 59 CC0 units contain finite normalized facial pivot rotations',()=>{
 assert.equal(Object.keys(units).length,59);
 for(const [name,unit] of Object.entries(units)){
  assert.ok(Object.keys(unit).length,name);
  for(const [bone,q] of Object.entries(unit)){assert.ok(bone.endsWith('____head'));assert.ok(q.every(Number.isFinite));assert.ok(approx(Math.hypot(...q),1));assert.ok(!/root|spine|upperarm|upperleg/.test(bone));}
  assert.ok(expressionGroup(name));
 }
});
test('old JSON defaults neutral, bad values are removed, independent and linked controls work',()=>{
 assert.deepEqual(weights(undefined,units),{});assert.deepEqual(weights({fake:1,JawDrop:5,LeftBrowDown:-1},units),{JawDrop:1});
 assert.equal(paired('LeftUpperLidClosed',units),'RightUpperLidClosed');assert.equal(paired('MouthRightPullUp',units),'MouthLeftPullUp');
 assert.equal(paired('TongueLeft',units),null);assert.deepEqual(setWeight({},'LeftBrowDown',.5,true,units),{LeftBrowDown:.5,RightBrowDown:.5});
 assert.deepEqual(setWeight({},'LeftBrowDown',.5,false,units),{LeftBrowDown:.5});
});
test('preset weights are valid; blending is finite, normalized, and reversible',()=>{
 for(const [name,p] of Object.entries(presets)){assert.equal(Object.keys(weights(p,units)).length,Object.keys(p).length);for(const q of Object.values(rotations(scaledPreset(name,.7,units),units)))assert.ok(approx(Math.hypot(...q),1));}
 assert.deepEqual(rotations({},units),{});const full=rotations({JawDrop:1},units)['jaw____head'],half=rotations({JawDrop:.5},units)['jaw____head'];assert.ok(full[0]>0&&half[0]<full[0]);assert.ok(approx(multiplyQuaternion(half,half)[0],full[0]));
});
test('blink only drives the intended eyelid, opposite eye is untouched',()=>{
 const q=rotations({LeftUpperLidClosed:1},units);assert.ok(q['orbicularis03.L____head']);assert.ok(!q['orbicularis03.R____head']);assert.ok(q['orbicularis03.L____head'][0]>0);
});
test('rig overlay never accumulates rotations, and clear restores body pose',()=>{
 class Q{constructor(v=[0,0,0,1]){this.v=v;}clone(){return new Q(this.v.slice());}copy(q){this.v=q.v.slice();return this;}set(...v){this.v=v;return this;}multiply(q){this.v=multiplyQuaternion(this.v,q.v);return this;}normalize(){return this;}}
 const face={name:'jaw____head',quaternion:new Q([0,.1,0,Math.sqrt(.99)])},body={name:'spine05____head',quaternion:new Q([.5,0,0,Math.sqrt(.75)])},original=face.quaternion.v.slice(),rig=new FaceExpressionRig({bones:[face,body]});
 rig.apply({JawDrop:.55},units);const posed=face.quaternion.v.slice();assert.notDeepEqual(posed,original);rig.apply({JawDrop:.55},units);assert.deepEqual(face.quaternion.v,posed);rig.clear();assert.deepEqual(face.quaternion.v,original);assert.equal(body.quaternion.v[0],.5);
});
