// Reconstruction navigation is independent of the geometry and photo state.
export const pipelineStages=[['references','References',null],['reconstruct','Geometry',null],['surface','Texture',null],['finish','Character',null]];
export const manualStages=[['calibrate','Photo alignment','photo'],['scale','Scale','scale'],['camera','Camera','camera'],['placement','Position','placement'],['pose','Pose','pose'],['fit','Shape sliders','shape'],['measure','Measurements',null],['export','Files & recovery',null]];
export const isPipelineStage=key=>pipelineStages.some(([k])=>k===key);
export function restoreStage(settings={}){const key=settings.tab;if(isPipelineStage(key))return key;if(settings.workflowUI===1&&manualStages.some(([k])=>k===key))return key;return 'references';}
export function nextStage(key){const index=pipelineStages.findIndex(([k])=>k===key);if(index>=0)return pipelineStages[index+1]?.[0]??null;return manualStages.some(([k])=>k===key)?'reconstruct':null;}
