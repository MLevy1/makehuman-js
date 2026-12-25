// Match only complete side tokens and only real, adjustable registry entries.
export function buildSymmetryPairs(modifiers){
 const pairs=new Map();
 const valid=m=>m&&Number.isFinite(m.min)&&Number.isFinite(m.max)&&m.min<m.max;
 for(const key of Object.keys(modifiers)){
  const peer=key.replace(/(^|[-/|])([lr])(?=-)/g,(_,sep,side)=>sep+(side==='l'?'r':'l'));
  if(peer!==key&&valid(modifiers[key])&&valid(modifiers[peer]))pairs.set(key,peer);
 }
 return pairs;
}
export function applySymmetricModifier(modifiers,pairs,key,value,enabled,reset=false){
 const m=modifiers[key];m.setValue(value);
 const peer=enabled&&modifiers[pairs.get(key)];
 if(peer)peer.setValue(reset?peer.defaultValue:Math.max(peer.min,Math.min(peer.max,value)));
}
