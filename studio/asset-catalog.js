// Display metadata never changes a MakeHuman asset's stable identifier.
export const catalogName=value=>String(value??'').replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,100);
export function sortedAssets(entries,search='',category='',sort='category'){
 const q=search.trim().toLocaleLowerCase(),cmp=(a,b)=>a.localeCompare(b,undefined,{numeric:true,sensitivity:'base'});
 return entries.filter(a=>(!category||a.category===category)&&(!q||[a.label,a.original,a.category].some(v=>String(v??'').toLocaleLowerCase().includes(q))))
  .sort((a,b)=>(sort==='category'?cmp(a.category,b.category):0)||(sort==='za'?-1:1)*cmp(a.label,b.label)||cmp(a.key,b.key));
}
export function thumbnailPath(paths,source,material=''){
 const dir=p=>p.slice(0,p.lastIndexOf('/')+1),base=p=>p.split('/').pop().replace(/\.[^.]+$/,'').toLowerCase();
 const folder=dir(source),names=[base(source),base(material)].filter(Boolean);
 const candidates=paths.filter(p=>dir(p)===folder&&/\.thumb(?:\.(?:png|jpe?g|webp))?$/i.test(p));
 return candidates.find(p=>names.includes(p.split('/').pop().replace(/\.thumb(?:\.[^.]+)?$/i,'').toLowerCase()))||(candidates.length===1?candidates[0]:null);
}
export const CATALOG_PREFS='character-studio-asset-catalog-v1';
export function loadCatalogPrefs(storage){
 try{const v=JSON.parse(storage.getItem(CATALOG_PREFS)||'{}');return {sort:['category','az','za'].includes(v.sort)?v.sort:'category',aliases:Object.fromEntries(Object.entries(v.aliases||{}).filter(([k,v])=>typeof v==='string'&&catalogName(v)).map(([k,v])=>[k,catalogName(v)]))};}catch{return {sort:'category',aliases:{}};}
}
