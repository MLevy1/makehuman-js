// Approximate US garment sizing from the bust and underbust mesh tape paths.
// Uses a direct-underbust convention (not the traditional +4-inch convention).
// Reference: https://www.hourglasslingerie.net/pages/size-guide
// A real bra's fit depends on fabric, shape, compression, and brand.
const cups=['AA','A','B','C','D','DD','DDD','G','H','I','J','K','L','M','N','O','P','Q','R'];
export function estimateBraSize(bustCm,underbustCm) {
 if(!Number.isFinite(bustCm)||!Number.isFinite(underbustCm)||underbustCm<=0||bustCm<underbustCm)return null;
 const under=underbustCm/2.54,bust=bustCm/2.54;
 const band=2*Math.round(under/2);
 const cupIndex=Math.round(bust-under);
 if(band<20||band>70||cupIndex<0||cupIndex>=cups.length)return null;
 return band+cups[cupIndex];
}
