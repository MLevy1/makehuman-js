// The same editor and WebGL canvas are shared by all phone layouts.
export const PHONE_QUERY='(max-width: 720px) and (orientation: portrait)';
export function setupPhoneLayout({showCategory,searchAll,onResize}){
 const main=document.querySelector('main'),select=document.getElementById('phone-category'),search=document.getElementById('phone-search'),field=document.getElementById('search'),media=window.matchMedia(PHONE_QUERY);
 const buttons=[...document.querySelectorAll('button[data-phone-layout]')];
 function setLayout(layout){
  if(!['split','preview','edit'].includes(layout))return;
  main.dataset.phoneLayout=layout;
  for(const b of buttons){const active=b.dataset.phoneLayout===layout;b.classList.toggle('selected',active);b.setAttribute('aria-pressed',String(active));}
  if(layout==='preview'&&document.activeElement===field)field.blur();
  // Resize synchronously before a hair-picking camera is framed.
  onResize?.();
 }
 function showSearch(open){
  main.classList.toggle('phone-search-open',open);
  search.setAttribute('aria-pressed',String(open));search.textContent=open?'Close find':'Find sliders';
  if(!open&&document.activeElement===field)field.blur();
 }
 function syncCategory(key){
  // Includes the engine's optional Other category, added after morph loading.
  const tabs=[...document.querySelectorAll('#tabs button')];
  select.replaceChildren(...tabs.map(tab=>{const o=document.createElement('option');o.value=tab.dataset.key;o.textContent=tab.textContent;return o;}));
  select.value=key;
  if(field.parentElement.hidden)showSearch(false);
 }
 for(const b of buttons)b.onclick=()=>setLayout(b.dataset.phoneLayout);
 select.onchange=()=>showCategory(select.value);
 search.onclick=()=>{
  if(main.classList.contains('phone-search-open')&&main.dataset.phoneLayout!=='preview'){showSearch(false);field.value='';field.dispatchEvent(new Event('input'));return;}
  if(main.dataset.phoneLayout!=='edit')setLayout('edit');
  if(field.parentElement.hidden)searchAll();
  showSearch(true);field.focus();
 };
 return {
  syncCategory,
  setEnabled(enabled){select.disabled=search.disabled=!enabled;},
  revealPreview(){if(media.matches&&main.dataset.phoneLayout==='edit')setLayout('split');}
 };
}
