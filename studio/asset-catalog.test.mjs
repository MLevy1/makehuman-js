import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalogName,sortedAssets,thumbnailPath,loadCatalogPrefs} from './asset-catalog.js';
const items=[{key:'1',label:'Zebra',original:'Old Jacket',category:'Clothing'},{key:'2',label:'Alpha 10',category:'Hair'},{key:'3',label:'Alpha 2',category:'Hair'}];
test('category grouping, natural name sorting, original-name search and category filters',()=>{
 assert.deepEqual(sortedAssets(items,'','','category').map(a=>a.key),['1','3','2']);
 assert.deepEqual(sortedAssets(items,'','','az').map(a=>a.key),['3','2','1']);
 assert.deepEqual(sortedAssets(items,'','','za').map(a=>a.key),['1','2','3']);
 assert.deepEqual(sortedAssets(items,'old jacket').map(a=>a.key),['1']);
 assert.deepEqual(sortedAssets(items,'','Hair').map(a=>a.key),['3','2']);
});
test('associated source thumbnails are selected only from the matching folder',()=>{
 assert.equal(thumbnailPath(['a/shirt.thumb','a/other.thumb.png','b/shirt.thumb.png'],'a/shirt.mhclo'),'a/shirt.thumb');
 assert.equal(thumbnailPath(['a/other.thumb.png'],'a/shirt.mhclo'),'a/other.thumb.png');
 assert.equal(thumbnailPath(['b/shirt.thumb.png'],'a/shirt.mhclo'),null);
});
test('names are bounded and preferences tolerate corrupt storage',()=>{
 assert.equal(catalogName('  My\n Asset  '),'My  Asset');
 assert.equal(catalogName('x'.repeat(200)).length,100);
 assert.deepEqual(loadCatalogPrefs({getItem:()=>'{bad'}),{sort:'category',aliases:{}});
 assert.deepEqual(loadCatalogPrefs({getItem:()=>JSON.stringify({sort:'za',aliases:{a:' New '}})}),{sort:'za',aliases:{a:'New'}});
});
