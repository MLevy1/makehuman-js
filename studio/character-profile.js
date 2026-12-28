// Character-design estimates, not medical measurements.
// Age comes from the macro factor; mass follows morphed body volume at an
// assumed average bulk density of 1 kg/L. No age-specific BMI extrapolation.
// Adult fat estimate: Woolcott & Bergman (2018), relative fat mass (RFM).
// https://doi.org/10.1038/s41598-018-29362-1
// Waist landmarks differ from the study protocol; intermediate morphs
// interpolate the two coefficients solely for fictional character design.
export function estimateProfile(factors, measurements) {
 const age=factors.getAgeYears(), height=measurements.height, waist=measurements['waist-circ'];
 const gender=Math.max(0,Math.min(1,factors.getGender()));
 const adult=age>=20;
 const volume=measurements.volumeLiters;
 const weight=Number.isFinite(volume)&&volume>0?volume:NaN;
 let bodyFat=adult&&Number.isFinite(height)&&height>0&&Number.isFinite(waist)&&waist>0?64-20*(height/waist)+12*(1-gender):NaN;
 // Extremely stylized/out-of-domain geometry can yield impossible values.
 // Show an unavailable estimate instead of clamping to a misleading result.
 if(bodyFat<=0||bodyFat>=100)bodyFat=NaN;
 return {age,weight,bodyFat,adult,volume};
}
export function profileDisplay(key,profile,alternate=false) {
 const n=profile[key];
 if(!Number.isFinite(n))return alternate?'':'—';
 if(key==='age')return alternate?'':Math.round(n)+' yr';
 if(key==='weight')return alternate?(n<10?(n/0.45359237).toFixed(1):Math.round(n/0.45359237))+' lb':(n<10?n.toFixed(1):Math.round(n))+' kg';
 if(key==='bodyFat')return alternate?'':'~'+Math.round(n)+'%';
 return '—';
}

export function profileNote(profile){return 'Age follows the age morph. Weight is estimated from the closed, unposed body mesh volume at an assumed 1 kg/L for all ages; clothing and hair are excluded. '+(profile.adult===false?'Body-fat estimation is adult-only.':'Body fat is a rough adult height/waist estimate, not measured tissue composition.');}
