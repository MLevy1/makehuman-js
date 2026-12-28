import {profileDisplay} from './character-profile.js';
export function renderClothingReadout(parent,make,headingClass='measure-heading',noteClass='preview-note'){
 const section=make('section','clothing-readout');
 section.append(make('h3',headingClass,'Estimated clothing sizes'));
 const family=make('small','clothing-family');family.dataset.clothingFamily='true';section.append(family);
 const grid=make('div','clothing-grid');
 for(const [key,label] of [['shirt','Shirt'],['pants','Pants'],['dress','Dress']]){
  const cell=make('div','clothing-cell');
  if(key==='dress')cell.dataset.clothingDress='true';
  const value=make('strong','clothing-value'),detail=make('small','clothing-detail');
  value.dataset.clothingSize=key;detail.dataset.clothingDetail=key;
  cell.append(make('span','clothing-label',label),value,detail);grid.append(cell);
 }
 const note=make('p',noteClass);note.dataset.clothingNote='true';section.append(grid,note);parent.append(section);
}
export function updateClothingReadouts(clothing={},profile={},root=document){
 for(const e of root.querySelectorAll('[data-clothing-size]'))e.textContent=clothing[e.dataset.clothingSize]||'—';
 for(const e of root.querySelectorAll('[data-clothing-detail]'))e.textContent=clothing[e.dataset.clothingDetail+'Detail']||'';
 for(const e of root.querySelectorAll('[data-clothing-dress]'))e.hidden=!clothing.showDress;
 for(const e of root.querySelectorAll('[data-clothing-family]'))e.textContent=clothing.family||'';
 for(const e of root.querySelectorAll('[data-clothing-note]'))e.textContent=clothing.note||'';
 for(const e of root.querySelectorAll('[data-clothing-summary]')){
  e.textContent=['Shirt '+(clothing.shirt||'—'),'Pants '+(clothing.pants||'—'),...(clothing.showDress?['Dress '+clothing.dress]:[]),'Est. '+(profileDisplay('weight',profile,true)||'—')].join(' · ');
 }
}
