// Character-design estimates, not medical measurements.
// Age and BMI are MakeHuman's macro-factor projections. Use the actual
// morphed body-only height rather than the engine's cached bounding box.
// Adult fat estimate: Woolcott & Bergman (2018), relative fat mass (RFM).
// https://doi.org/10.1038/s41598-018-29362-1
// Waist landmarks differ from the study protocol; intermediate morphs
// interpolate the two coefficients solely for fictional character design.
export function estimateProfile(factors, measurements) {
 const age=factors.getAgeYears(), height=measurements.height, waist=measurements['waist-circ'];
 const bmi=factors.getWeightBMI(), gender=Math.max(0,Math.min(1,factors.getGender()));
 const adult=age>=20;
 const weight=adult&&Number.isFinite(height)&&height>0&&Number.isFinite(bmi)?bmi*(height/100)**2:NaN;
 let bodyFat=adult&&Number.isFinite(height)&&height>0&&Number.isFinite(waist)&&waist>0?64-20*(height/waist)+12*(1-gender):NaN;
 // Extremely stylized/out-of-domain geometry can yield impossible values.
 // Show an unavailable estimate instead of clamping to a misleading result.
 if(bodyFat<=0||bodyFat>=100)bodyFat=NaN;
 return {age,weight,bodyFat,adult};
}
export function profileDisplay(key,profile,alternate=false) {
 const n=profile[key];
 if(!Number.isFinite(n))return alternate?'':'—';
 if(key==='age')return alternate?'':Math.round(n)+' yr';
 if(key==='weight')return alternate?Math.round(n/0.45359237)+' lb':Math.round(n)+' kg';
 if(key==='bodyFat')return alternate?'':'~'+Math.round(n)+'%';
 return '—';
}
