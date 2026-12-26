// Read a normal single-volume ZIP's central directory and individual entries
// from Blob slices. Never allocate or decompress the whole archive at once.
import {inflateSync,strFromU8} from 'fflate';
const MiB=1024*1024, MAX_ENTRY=128*MiB, MAX_DIRECTORY=32*MiB;
export async function readBytes(file){
 if(typeof file.arrayBuffer==='function')try{return new Uint8Array(await file.arrayBuffer());}catch(e){if(typeof FileReader==='undefined')throw e;}
 return new Uint8Array(await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('Could not read file from Files. Download it to this device and try again.'));r.onabort=()=>reject(Error('File reading cancelled'));r.readAsArrayBuffer(file);}));
}
const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
const table=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=(n>>>1)^((n&1)?0xedb88320:0);return n>>>0;});
function crc32(bytes){let n=0xffffffff;for(const b of bytes)n=table[(n^b)&255]^(n>>>8);return (n^0xffffffff)>>>0;}
export async function zipEntries(file){
 const read=async(start,length)=>{if(start<0||length<0||start+length>file.size)throw Error('Truncated ZIP archive');return readBytes(file.slice(start,start+length));};
 const tail=await read(Math.max(0,file.size-65557),Math.min(file.size,65557)),t=view(tail);
 let at=tail.length-22;
 for(;at>=0;at--)if(t.getUint32(at,true)===0x06054b50&&at+22+t.getUint16(at+20,true)===tail.length)break;
 if(at<0)throw Error('Invalid ZIP directory');
 const count=t.getUint16(at+10,true),length=t.getUint32(at+12,true),offset=t.getUint32(at+16,true);
 if(t.getUint16(at+4,true)||t.getUint16(at+6,true)||t.getUint16(at+8,true)!==count)throw Error('Multi-volume ZIP archives are not supported');
 if(count===65535||length===0xffffffff||offset===0xffffffff)throw Error('ZIP64 archives are not supported; export a standard ZIP');
 if(length>MAX_DIRECTORY)throw Error('ZIP file directory is too large');
 const bytes=await read(offset,length),d=view(bytes),entries=[];let p=0;
 for(let i=0;i<count;i++){
  if(p+46>bytes.length||d.getUint32(p,true)!==0x02014b50)throw Error('Invalid ZIP file entry');
  const flags=d.getUint16(p+8,true),method=d.getUint16(p+10,true),crc=d.getUint32(p+16,true),compressed=d.getUint32(p+20,true),size=d.getUint32(p+24,true),n=d.getUint16(p+28,true),extra=d.getUint16(p+30,true),comment=d.getUint16(p+32,true),local=d.getUint32(p+42,true);
  if(p+46+n+extra+comment>bytes.length)throw Error('Truncated ZIP file entry');
  const name=strFromU8(bytes.subarray(p+46,p+46+n),!(flags&2048));p+=46+n+extra+comment;
  if(name.endsWith('/'))continue;
  entries.push({name,size,async read(){
   if(size>MAX_ENTRY||compressed>MAX_ENTRY)throw Error('Entry exceeds 128 MB: '+name);
   if(flags&1)throw Error('Encrypted ZIP entry: '+name);
   if(method!==0&&method!==8)throw Error('Unsupported ZIP compression: '+name);
   const header=view(await read(local,30));if(header.getUint32(0,true)!==0x04034b50)throw Error('Invalid local ZIP header: '+name);
   const data=await read(local+30+header.getUint16(26,true)+header.getUint16(28,true),compressed);
   const result=method===0?data:inflateSync(data,{out:new Uint8Array(size)});
   if(result.length!==size||crc32(result)!==crc)throw Error('Corrupt ZIP entry: '+name);
   return result;
  }});
 }
 return entries;
}
export async function looseEntry(file){return {name:file.webkitRelativePath||file.name,size:file.size,async read(){if(file.size>MAX_ENTRY)throw Error('File exceeds 128 MB: '+file.name);return readBytes(file);}};}
