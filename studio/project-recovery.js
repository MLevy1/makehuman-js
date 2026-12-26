// The browser keeps one editable project, not duplicate asset files.
export const RECOVERY_KEY = 'character-studio-current-v1';
export function projectName(value) {
 return String(value??'').trim().replace(/\.json$/i,'').replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g,'-').replace(/[. ]+$/,'').trim().slice(0,120)||'character';
}
export function projectFilename(value){return projectName(value)+'.json';}
export function readRecovery(storage){const raw=storage.getItem(RECOVERY_KEY);return raw===null?null:JSON.parse(raw);}
export function writeRecovery(storage,project){storage.setItem(RECOVERY_KEY,JSON.stringify(project));}
export function clearRecovery(storage){storage.removeItem(RECOVERY_KEY);}
