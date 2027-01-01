import assert from 'node:assert/strict';
import {defaultViewport,viewportPoint,unviewportPoint,zoomViewport,MAX_ZOOM} from './viewport-navigation.js';
const anchor={x:120,y:240},v=zoomViewport(defaultViewport(),100,anchor);
assert.equal(MAX_ZOOM,32);assert.equal(v.zoom,32);assert.deepEqual(viewportPoint(anchor,v),anchor);assert.deepEqual(unviewportPoint(anchor,v),anchor);
console.log('3200% viewport zoom: anchor and inverse projection preserved');
