// Lossless target encoding: nonzero runs within each target, in original order.
// Values remain signed 16-bit and accumulation order remains unchanged.
const MAGIC=0x3152484d; // MHR1
export function packTargets(dense,stride){
 if(!Number.isInteger(stride)||stride<=0||stride>65535||dense.length%stride)throw Error('Invalid target dimensions');
 const n=dense.length/stride, offsets=new Uint32Array(n+1);let words=0;
 for(let t=0;t<n;t++){
  offsets[t]=words;const base=t*stride;
  for(let i=0;i<stride;){if(dense[base+i]===0){i++;continue;}const start=i;while(i<stride&&dense[base+i]!==0)i++;words+=2+i-start;}
 }
 offsets[n]=words;const buffer=new ArrayBuffer((4+n)*4+words*2),header=new Uint32Array(buffer,0,4+n);
 header.set([MAGIC,stride,n]);header.set(offsets,3);
 const data=new Uint16Array(buffer,header.byteLength);let p=0;
 for(let t=0;t<n;t++){const base=t*stride;for(let i=0;i<stride;){if(dense[base+i]===0){i++;continue;}const start=i;while(i<stride&&dense[base+i]!==0)i++;data[p++]=start;data[p++]=i-start;for(let j=start;j<i;j++)data[p++]=dense[base+j];}}
 return buffer;
}
export function readTargetRuns(buffer,stride,n){
 if(buffer.byteLength<16||buffer.byteLength%2)throw Error('Invalid target library');
 const head=new Uint32Array(buffer,0,3);
 if(head[0]!==MAGIC||head[1]!==stride||head[2]!==n||buffer.byteLength<(4+n)*4)throw Error('Target library does not match mesh');
 const offsets=new Uint32Array(buffer,12,n+1),data=new Uint16Array(buffer,(4+n)*4);
 if(offsets[0]!==0||offsets[n]!==data.length)throw Error('Incomplete target library');
 for(let t=0;t<n;t++){
  if(offsets[t]>offsets[t+1])throw Error('Invalid target offsets');
  let previous=0,p=offsets[t];while(p<offsets[t+1]){const start=data[p++],length=data[p++];if(!length||start<previous||start+length>stride||p+length>offsets[t+1])throw Error('Invalid target run');previous=start+length;p+=length;}
  if(p!==offsets[t+1])throw Error('Invalid target run boundary');
 }
 return {stride,n,offsets,data,signed:new Int16Array(buffer,(4+n)*4)};
}
export function accumulateRuns(runs,influences,out){
 const {n,offsets,data,signed}=runs;
 for(let t=0;t<n;t++){const w=influences[t];if(!w)continue;let p=offsets[t];while(p<offsets[t+1]){let i=data[p++],length=data[p++];const end=p+length;while(p<end)out[i++]+=signed[p++]*w;}}
 return out;
}
