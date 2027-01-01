import assert from 'node:assert/strict';import {pipelineStages,manualStages,isPipelineStage,restoreStage,nextStage} from './reconstruction-workflow.mjs';
assert.deepEqual(pipelineStages.map(([k])=>k),['references','reconstruct','surface','finish']);
assert.equal(restoreStage({tab:'fit'}),'references');assert.equal(restoreStage({tab:'pose',workflowUI:1}),'pose');assert.equal(restoreStage({tab:'surface',workflowUI:1}),'surface');
assert.equal(restoreStage({tab:'invalid',workflowUI:1}),'references');assert.equal(nextStage('references'),'reconstruct');assert.equal(nextStage('reconstruct'),'surface');assert.equal(nextStage('surface'),'finish');assert.equal(nextStage('finish'),null);
for(const [key] of manualStages){assert(!isPipelineStage(key));assert.equal(nextStage(key),'reconstruct');}
console.log('Reconstruction workflow routing and legacy workspace migration tests passed');
