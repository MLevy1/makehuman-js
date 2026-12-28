// Approximate US body-measurement reference ranges, NOT garment dimensions.
// Rounded and harmonized from Lands' End regular/plus, men's and youth
// charts (Kohl's/Target), and Carter's baby/toddler sizes. Not brand fit advice.
// Adult rows are upper boundaries between approximate nominal sizes.
const WOMEN=[
 ['00','XXS',31.5,25.5,34.5],['0','XXS',32.5,26.5,35.5],
 ['2','XS',33.5,27.5,36.5],['4','XS',34.5,28.5,37.5],
 ['6','S',35.5,29.5,38.5],['8','S',36.5,30.5,39.5],
 ['10','M',37.75,31.5,40.75],['12','M',39.25,33,42.25],
 ['14','L',41,34.5,43.75],['16','L',43,36.5,45.5],
 ['18','XL',45,39,47.25],['20','XXL',47,41.5,49],
 ['20W','2X',49,43.5,51],['22W','2X',51,45.5,53],
 ['24W','3X',53,47.5,55],['26W','3X',55,49.5,57]
];
// Men/unisex: chest, waist, hip; 2XL/XXL are equivalent labels here.
const MEN=[
 ['XS',33,27,33],['S',37,31,37],['M',41,35,41],
 ['L',45,39,44.75],['XL',49,43,47.75],['XXL',53,47,50.25],
 ['3XL',57,52.5,55.75],['4XL',61,56.5,57.75],['5XL',65,60.5,60.5]
];
// Youth includes approximate height, chest, waist, seat upper bounds.
const YOUTH=[
 ['XXS (2–3)',39,21.5,21.5,22.5],['XS (4–5)',45,23.5,22.75,24.5],
 ['S (6–7)',49,26,24,27],['M (8)',53,27,25,28.25],
 ['L (10–12)',59,29,27,31],['XL (14–16)',65,32.75,30,34],
 ['XXL (18–20)',69,35.5,33,37]
];
const BABY=[
 ['NB',21.5],['3M',24],['6M',26.5],['9M',28.5],['12M',30.5],
 ['18M',32.5],['24M',34.25],['2T',36.5],['3T',38.5],['4T',41.5],['5T',43.5]
];
const inch=n=>Number.isFinite(n)&&n>0?n/2.54:NaN;
// findIndex=-1 means above the reference chart; keep that distinct from missing.
function band(x,rows,col){if(!Number.isFinite(x))return null;const i=rows.findIndex(r=>x<=r[col]+1e-7);return i<0?rows.length:i;}
function largest(...values){return values.every(Number.isInteger)?Math.max(...values):null;}
function label(i,rows,col){if(i===null)return '—';return i>=rows.length?'>'+rows.at(-1)[col]:rows[i][col];}
function details(entries){return entries.map(([k,v])=>k+' '+v).join(' · ');}
const empty={family:'',shirt:'—',pants:'—',dress:'—',shirtDetail:'',pantsDetail:'',dressDetail:'',showDress:false,note:''};
export function estimateClothing(measurements={},age,gender){
 const chest=inch(measurements['bust-circ']),waist=inch(measurements['waist-circ']),hip=inch(measurements['hips-circ']),height=inch(measurements.height);
 if(!Number.isFinite(age)||!Number.isFinite(gender))return {...empty};
 if(age<4&&Number.isFinite(height)&&height<=BABY.at(-1)[1]){
  const i=band(height,BABY,1),size=label(i,BABY,0);
  return {...empty,family:'Baby / toddler (US)',shirt:size,pants:size,shirtDetail:'Height-based',pantsDetail:'Height-based',note:'Baby and toddler labels use stature. Check actual garment widths for fit.'};
 }
 if(age<18){
  const h=band(height,YOUTH,1),c=band(chest,YOUTH,2),w=band(waist,YOUTH,3),p=band(hip,YOUTH,4),top=largest(h,c),bottom=largest(h,w,p);
  // Tall/wide teen characters can fit adult clothing; show an explicitly
  // labelled adult-scale estimate when stature exceeds the youth chart.
  if(!(age>=12&&h===YOUTH.length)){
   return {...empty,family:'Youth (US)',shirt:label(top,YOUTH,0),pants:label(bottom,YOUTH,0),shirtDetail:details([['Chest',label(c,YOUTH,0)],['Height',label(h,YOUTH,0)]]),pantsDetail:details([['Waist',label(w,YOUTH,0)],['Hips',label(p,YOUTH,0)],['Height',label(h,YOUTH,0)]]),note:'Youth sizes include height. An above-chart result means a regular youth size may not fit.'};
  }
 }
 const female=gender<.5,rows=female?WOMEN:MEN,a=female?1:0,col=female?2:1;
 const c=band(chest,rows,col),w=band(waist,rows,col+1),p=band(hip,rows,col+2),shirt=largest(c,w),pants=largest(w,p),dress=largest(c,w,p);
 const ca=label(c,rows,a),wa=label(w,rows,a),pa=label(p,rows,a),cn=label(c,rows,0),wn=label(w,rows,0),pn=label(p,rows,0);
 return {...empty,family:(female?'Women’s':'Men’s / unisex')+' US reference'+(age<18?' (adult chart for tall youth)':''),
  shirt:label(shirt,rows,a),pants:label(pants,rows,a),showDress:female&&age>=18,
  dress:dress===null?'—':dress>=rows.length?'>US '+rows.at(-1)[0]:'US '+rows[dress][0]+' · '+rows[dress][1],
  shirtDetail:details([['Chest',ca],['Waist',wa]]),pantsDetail:details([['Waist',wa],['Hips',pa]]),
  dressDetail:details([['Bust',cn],['Waist',wn],['Hips',pn]]),
  note:'Estimated from body circumference, not garment mesh. The largest required area drives each size; different area sizes indicate fit differences, not unrealistic anatomy. Actual sizing, stretch and cut vary by brand.'};
}
