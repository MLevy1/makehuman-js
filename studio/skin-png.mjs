// PNG atlas checks and record updates are independent of UI and geometry.
export function pngDimensions(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<33||![137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v)||String.fromCharCode(...bytes.slice(12,16))!=='IHDR')throw Error('Choose a valid PNG image.');
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),w=d.getUint32(16),h=d.getUint32(20);
 if(w!==h||w<128||w>4096)throw Error('Use a square MakeHuman UV PNG, 128–4096 pixels per side.');
 return {width:w,height:h};
}
export function replaceDiffuseFiles(record,bytes){
 pngDimensions(bytes);
 if(record?.kind!=='skin'||!record.texture||!record.source)throw Error('Select an imported skin first.');
 const files=new Map(record.files),source=files.get(record.source);
 if(!source||!files.has(record.texture))throw Error('Original skin material or texture is missing.');
 const texture=record.texture.replace(/\.[^./]+$/,'.png'),leaf=texture.split('/').pop();
 if(texture!==record.texture){
  const text=new TextDecoder().decode(source);if(!/^\s*diffuseTexture\s+.+$/m.test(text))throw Error('The skin material has no diffuse texture entry.');
  files.set(record.source,new TextEncoder().encode(text.replace(/^\s*diffuseTexture\s+.+$/m,'diffuseTexture '+leaf)));
  files.delete(record.texture);
 }
 files.set(texture,bytes);
 return {...record,texture,material:{...record.material,texture:leaf},files:[...files],preview:undefined,updatedAt:Math.max(Date.now(),(record.updatedAt||0)+1)};
}
