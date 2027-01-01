// Relax only previously applied direct corrections, not underlying anatomy.
// Graph neighborhood prevents influence from jumping across near-touching skin.
export function smoothCorrections(vertices,faces,residual,index,radius,mirror=false,passes=12){
 const n=vertices.length;if(residual.length!==n*3||!vertices[index]||radius<=0)throw Error('Invalid correction repair');
 const adj=Array.from({length:n},()=>new Map());
 const len=(a,b)=>Math.hypot(...a.map((x,k)=>x-b[k]));
 for(const f of faces){const ids=f.ids||[f.a,f.b,f.c];for(let k=0;k<3;k++){const a=ids[k],b=ids[(k+1)%3],d=Math.max(.0001,len(vertices[a],vertices[b]));adj[a].set(b,d);adj[b].set(a,d);}}
 if(!adj[index].size)throw Error('Select a body surface');
 const seeds=[index],p=vertices[index];
 if(mirror&&Math.abs(p[0])>.015){const q=[-p[0],p[1],p[2]];let best=.25,other=-1;for(let i=0;i<n;i++){if(!adj[i].size||Math.sign(vertices[i][0])===Math.sign(p[0]))continue;const d=len(q,vertices[i]);if(d<best){best=d;other=i;}}if(other>=0)seeds.push(other);}
 const dist=new Float64Array(n);dist.fill(Infinity);const pending=[];
 for(const i of seeds){dist[i]=0;pending.push([0,i]);}
 // Small bounded brush; shortest path uses local edges.
 while(pending.length){pending.sort((a,b)=>b[0]-a[0]);const [d,i]=pending.pop();if(d!==dist[i])continue;for(const [j,l] of adj[i]){const v=d+l;if(v<radius&&v<dist[j]){dist[j]=v;pending.push([v,j]);}}}
 const active=[];for(let i=0;i<n;i++)if(dist[i]<radius){const t=dist[i]/radius;active.push([i,1-t*t*(3-2*t)]);}
 let field=Array.from(residual);
 for(let k=0;k<passes;k++){const next=field.slice();for(const [i,w] of active){const avg=[0,0,0];let total=0;for(const [j,d] of adj[i]){const inv=1/d;total+=inv;for(let a=0;a<3;a++)avg[a]+=field[j*3+a]*inv;}if(total)for(let a=0;a<3;a++)next[i*3+a]+=w*.55*(avg[a]/total-field[i*3+a]);}field=next;}
 const offsets=Array.from({length:n},(_,i)=>[0,1,2].map(k=>field[i*3+k]-residual[i*3+k]));
 // Cap each repair pass to 3mm; repeated smoothing remains undoable.
 const max=offsets.reduce((s,a)=>Math.max(s,Math.hypot(...a)),0),factor=max>.03?.03/max:1;
 return {offsets:offsets.map(v=>v.map(x=>x*factor)),max:max*factor,limited:factor<1};
}
