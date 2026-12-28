import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import * as locks from './workflow-locks.mjs';
const source=fs.readFileSync(new URL('./reference-source.js',import.meta.url),'utf8');
const html=fs.readFileSync(new URL('./index.html',import.meta.url),'utf8');
class Element {
 constructor(id=''){this.id=id;this.children=[];this.parentElement=null;this.attrs={};this.dataset={};this.value='';this.textContent='';this.hidden=false;this.inert=false;this.disabled=false;const classes=new Set();this.classList={contains:k=>classes.has(k),toggle:(k,on)=>on?classes.add(k):classes.delete(k)};}
 append(...items){for(const e of items){if(e.parentElement)e.parentElement.remove(e);this.children.push(e);e.parentElement=this;}}
 remove(e){this.children=this.children.filter(x=>x!==e);e.parentElement=null;}
 insertBefore(e,b){if(e.parentElement)e.parentElement.remove(e);const i=this.children.indexOf(b);assert(i>=0);this.children.splice(i,0,e);e.parentElement=this;}
 replaceChildren(...items){for(const e of this.children)e.parentElement=null;this.children=[];this.append(...items);}
 add(o){this.append(o);}
 setAttribute(k,v){this.attrs[k]=v;}
}
const ids=['main','header','workspace','workflow-panel','panel','joint-controls','expanded-dock','dock-slot','dock-stage','dock-lock','dock-next','focus-bar','focus-preview','focus-split','focus-controls','focus-exit','expanded-mark','expanded-landmark','expanded-fit','expanded-pose-fit','expanded-cancel'];
const elements=Object.fromEntries(ids.map(k=>[k,new Element(k)]));const $=k=>elements[k];
$('main').append($('workspace'),$('workflow-panel'));$('workspace').append($('joint-controls'),$('expanded-dock'));$('workflow-panel').append($('panel'));$('expanded-dock').append($('dock-slot'));
const refs={front:{key:'front',img:{},marks:{},stage:null,locks:locks.normalizeLocks(null,locks.viewLockKeys),expandBtn:new Element()},back:{key:'back',img:{},marks:{},stage:null,locks:locks.normalizeLocks(null,locks.viewLockKeys),expandBtn:new Element()}};
const shared=locks.normalizeLocks(null,locks.sharedLockKeys);
const c={...locks,refs,active:'front',loaded:true,busy:false,poseRig:{},tab:'calibrate',cameraMode:'setup',expanded:false,dockOpen:true,focusMode:'split',dockFocus:'split',layout:'all',previousLayout:'all',sharedLocks:shared,$,document:{querySelector:k=>$(k)},Option:class extends Element{constructor(t,v){super();this.textContent=t;this.value=v;}},locked:(r,k)=>locks.isLocked(shared,r.locks,k),marks:[['l-shoulder','Left shoulder']],markLabel:k=>k,cameraPairs:()=>[],queue:()=>{},setLayout:v=>{c.layout=v;},renderPanel:()=>{},renderArticulation:()=>{}};
vm.createContext(c);vm.runInContext(source.slice(source.indexOf('function setFocusMode('),source.indexOf('function startCal(')),c);
c.toggleExpanded(refs.front);assert(c.expanded);assert.equal($('workflow-panel').parentElement,$('dock-slot'));assert.equal($('joint-controls').parentElement,$('workflow-panel'));assert($('header').inert);assert(!$('workflow-panel').inert);
assert.equal($('dock-stage').children.length,8);assert.equal($('dock-stage').value,'calibrate');
c.tab='scale';c.updateDock();assert.equal($('dock-stage').value,'scale');shared.scale=true;c.updateDock();assert.equal($('dock-lock').textContent,'Unlock');assert($('dock-stage').children[1].textContent.includes('✓'));
c.active='back';c.tab='camera';refs.front.locks.camera=true;c.updateDock();assert.equal($('dock-lock').textContent,'Lock');
c.setDockOpen(false);assert($('expanded-dock').classList.contains('collapsed'));assert.equal($('focus-preview').attrs['aria-pressed'],'true');assert.equal($('workspace').dataset.focus,'preview');
c.setFocusMode('controls');assert.equal($('workspace').dataset.focus,'controls');assert(c.dockOpen);assert.equal($('focus-controls').attrs['aria-pressed'],'true');c.setDockOpen(false);assert.equal($('workspace').dataset.focus,'preview');
c.cameraMode='landmarks';refs.back.stage='l-shoulder';c.updateExpanded();assert(!$('expanded-mark').hidden);assert($('expanded-fit').hidden);assert.equal($('expanded-landmark').value,'l-shoulder');
refs.back.stage='scene:ground-a1';c.updateExpanded();assert($('expanded-landmark').disabled);assert(!$('expanded-cancel').hidden);
refs.back.stage=null;c.updateExpanded();assert(!$('expanded-mark').hidden);assert(!$('expanded-fit').hidden);
c.setDockOpen(true);c.updateExpanded();assert.equal($('workspace').dataset.focus,'controls');assert($('expanded-mark').hidden);c.tab='export';c.updateDock();assert($('dock-next').disabled);assert($('dock-lock').hidden);
c.toggleExpanded(refs.back);assert(!c.expanded);assert.equal($('workflow-panel').parentElement,$('main'));assert.equal($('joint-controls').parentElement,$('workspace'));assert(!$('header').inert);assert.equal(c.layout,'all');
for(const key of ['workflow-panel','panel','joint-controls','dock-stage','dock-lock','dock-next','focus-bar','focus-preview','focus-split','focus-controls','focus-exit','new-workspace','new-expanded'])assert.equal((html.match(new RegExp('id="'+key+'"','g'))||[]).length,1);
console.log('Expanded live-panel relocation, compact stages and lock states, marking visibility, and restoration passed.');
