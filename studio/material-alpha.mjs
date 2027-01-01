// Imported asset texture atlases often include transparency outside their UV islands.
// Respect explicit opacity and cutout settings; use depth-writing cutouts for garments.
export function alphaPolicy({opacity=1,cutoff=0,transparent=false,hasAlpha=false,solidTexture=false,garment=false}={}){
 if(opacity<.9999)return {mode:'BLEND'};
 if(cutoff>0)return {mode:'MASK',cutoff};
 if(solidTexture&&!hasAlpha)return {mode:'OPAQUE'};
 if(garment&&hasAlpha)return {mode:'MASK',cutoff:.1};
 return {mode:transparent?'BLEND':'OPAQUE'};
}
export function hasTransparency(pixels){for(let i=3;i<pixels.length;i+=4)if(pixels[i]<255)return true;return false;}
const alphaCache=new WeakMap();
export function textureHasAlpha(texture){
 if(!texture?.image)return false;
 const image=texture.image;if(alphaCache.has(image))return alphaCache.get(image);
 try{const c=document.createElement('canvas');c.width=image.naturalWidth||image.width;c.height=image.naturalHeight||image.height;
 if(!c.width||!c.height)return null;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);const result=hasTransparency(ctx.getImageData(0,0,c.width,c.height).data);alphaCache.set(image,result);return result;
 }catch{return null;}
}
export function normalizeAssetAlpha(m,garment=false){
 const detected=textureHasAlpha(m.map),hasAlpha=!!m.alphaMap||detected===true;
 const policy=alphaPolicy({opacity:m.opacity,cutoff:m.alphaTest,transparent:m.transparent||hasAlpha,hasAlpha,solidTexture:detected===false&&!m.alphaMap,garment});
 m.transparent=policy.mode==='BLEND';m.alphaTest=policy.mode==='MASK'?policy.cutoff:0;m.depthWrite=!m.transparent;m.needsUpdate=true;return policy;
}
