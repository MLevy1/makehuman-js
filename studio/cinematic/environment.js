import * as THREE from 'three';
const rnd=seed=>()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
const canvas=(w,h=w)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
const tex=c=>{const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;};
function groundTexture(grass,renderer){
 const c=canvas(512),g=c.getContext('2d'),r=rnd(grass?713:52),im=g.createImageData(512,512);
 for(let y=0;y<512;y++)for(let x=0;x<512;x++){
  const i=(y*512+x)*4,a=x/512*Math.PI*2,b=y/512*Math.PI*2;
  const field=Math.sin(a*3+Math.sin(b*2))*Math.cos(b*4)+.6*Math.sin(a*9+b*6)+.2*Math.sin(a*31-b*24);
  const n=(r()-.5)*(grass?34:32)+field*(grass?10:6),base=grass?[80,91,51]:[154,146,128];
  for(let k=0;k<3;k++)im.data[i+k]=base[k]+n;im.data[i+3]=255;
 }g.putImageData(im,0,0);
 for(let i=0;i<(grass?14000:9500);i++){
  const x=r()*512,y=r()*512,l=r(),w=.4+r()*1.8,h=grass?1+r()*5:.4+r()*2.3;
  g.fillStyle=grass?(l<.33?'#30452399':l<.67?'#a6a16b88':'#5d773b88'):(l<.25?'#55504466':l<.65?'#c7bda788':'#93817088');
  g.beginPath();g.ellipse(x,y,w,h,r()*Math.PI,0,Math.PI*2);g.fill();
 }const t=tex(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=Math.min(renderer.capabilities.getMaxAnisotropy(),4);return t;
}
function foliageTexture(){
 const c=canvas(512),g=c.getContext('2d'),r=rnd(84);
 // A broken, irregular leaf-cluster silhouette rather than solid tree spheres.
 const blobs=Array.from({length:13},(_,i)=>{const a=i*2.3999,d=i===0?0:55+r()*112;return [256+Math.cos(a)*d,256+Math.sin(a)*d,46+r()*58]});
 for(let i=0;i<9000;i++){
  const [cx,cy,rr]=blobs[Math.floor(r()*blobs.length)],a=r()*Math.PI*2,d=Math.sqrt(r())*rr,x=cx+Math.cos(a)*d,y=cy+Math.sin(a)*d;
  const l=r(),h=76+r()*35,s=23+r()*29;g.fillStyle='hsl('+h+' '+s+'% '+(17+l*22+(1-y/512)*10)+'%)';
  g.beginPath();g.ellipse(x,y,1.3+r()*4.8,2.1+r()*7.2,a,0,Math.PI*2);g.fill();
 }
 const t=tex(c);t.anisotropy=4;return t;
}
function barkTexture(){
 const c=canvas(256),g=c.getContext('2d'),r=rnd(513);g.fillStyle='#625649';g.fillRect(0,0,256,256);
 for(let i=0;i<1550;i++){const x=r()*256,y=r()*256;g.strokeStyle=r()<.5?'#332c2555':'#a2988255';g.lineWidth=.5+r()*2;g.beginPath();g.moveTo(x,y);g.lineTo(x+(r()-.5)*5,y+8+r()*48);g.stroke();}
 const t=tex(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;return t;
}
function skyTexture(sunny){
 const c=canvas(512,256),g=c.getContext('2d'),gr=g.createLinearGradient(0,0,0,256);
 if(sunny){gr.addColorStop(0,'#3876b6');gr.addColorStop(.33,'#80abc9');gr.addColorStop(.50,'#d1dce0');gr.addColorStop(.51,'#9ba18b');gr.addColorStop(1,'#676d4c');}
 else{gr.addColorStop(0,'#aebac3');gr.addColorStop(.35,'#d6dce0');gr.addColorStop(.50,'#e1e3df');gr.addColorStop(.51,'#9a9d87');gr.addColorStop(1,'#686d50');}
 g.fillStyle=gr;g.fillRect(0,0,512,256);const im=g.getImageData(0,0,512,256),r=rnd(91);
 for(let y=0;y<128;y++)for(let x=0;x<512;x++){const a=x/512*2*Math.PI,b=y/128*Math.PI,k=(Math.sin(a*3+b*4)+.5*Math.sin(a*7-b*8)+.4*Math.cos(a*13+b*15))*.45;
  const amt=Math.max(0,k-(sunny?.36:0))*20*(1-y/150);const i=(y*512+x)*4;for(let j=0;j<3;j++)im.data[i+j]+=amt+(r()-.5)*2;
 }g.putImageData(im,0,0);const t=tex(c);t.mapping=THREE.EquirectangularReflectionMapping;return t;
}
function setInstance(mesh,index,pos,scale,rot,color){
 const d=new THREE.Object3D();d.position.copy(pos);d.scale.copy(scale);d.rotation.set(...rot);d.updateMatrix();mesh.setMatrixAt(index,d.matrix);if(color)mesh.setColorAt(index,color);
}
const v=(x,y,z)=>new THREE.Vector3(x,y,z);
export function buildEnvironments(scene,renderer,pmrem,studioEnvironment){
 const outdoor=new THREE.Group(),studio=new THREE.Group();scene.add(outdoor,studio);
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(120,120),new THREE.MeshStandardMaterial({color:0x969797,roughness:.95}));floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;studio.add(floor);
 const lawnMap=groundTexture(true,renderer);lawnMap.repeat.set(75,75);
 const lawn=new THREE.Mesh(new THREE.PlaneGeometry(120,120),new THREE.MeshStandardMaterial({map:lawnMap,roughness:1}));lawn.rotation.x=-Math.PI/2;lawn.position.y=-.013;lawn.receiveShadow=true;outdoor.add(lawn);
 const pathMap=groundTexture(false,renderer);pathMap.repeat.set(4,24);
 // Irregular gravel path extending beyond the camera's full travel.
 const pathV=[],uv=[],indices=[];const n=110;for(let i=0;i<=n;i++){
  const z=-35+i*.65,w=3.5+.09*Math.sin(z*2.7)+.07*Math.cos(z*4.9),center=.12*Math.sin(z*.25);
  pathV.push(center-w,0,z,center+w,0,z);uv.push(0,i/n,1,i/n);
  if(i<n){const a=i*2;indices.push(a,a+2,a+1,a+1,a+2,a+3);}
 }const pg=new THREE.BufferGeometry();pg.setAttribute('position',new THREE.Float32BufferAttribute(pathV,3));pg.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));pg.setIndex(indices);pg.computeVertexNormals();
 const path=new THREE.Mesh(pg,new THREE.MeshStandardMaterial({map:pathMap,roughness:1}));path.receiveShadow=true;outdoor.add(path);
 const r=rnd(143),trees=[];for(const side of [-1,1])for(let row=0;row<2;row++)for(let i=0;i<16;i++){
  const z=-25+i*3.9+2*r(),x=side*(5.4+row*6+r()*4),h=4+r()*4.8;trees.push({x,z,h});
 }
 // Fill the far background, not the walking space.
 for(let i=0;i<22;i++)trees.push({x:-28+i*2.6+r()*2,z:-30-r()*12,h:4+r()*5});
 const bark=new THREE.MeshStandardMaterial({map:barkTexture(),roughness:1,color:0xc3b49b}),branches=new THREE.InstancedMesh(new THREE.CylinderGeometry(.65,1,1,7),bark,trees.length*5);
 const canopy=new THREE.InstancedMesh(new THREE.PlaneGeometry(2,2),new THREE.MeshStandardMaterial({map:foliageTexture(),alphaTest:.43,side:THREE.DoubleSide,roughness:1,color:0xffffff}),trees.length*17+480);
 const branchD=new THREE.Object3D(),up=v(0,1,0);let bi=0,ci=0;
 function branch(a,b,rad){const d=b.clone().sub(a);branchD.position.copy(a).addScaledVector(d,.5);branchD.quaternion.setFromUnitVectors(up,d.clone().normalize());branchD.scale.set(rad,d.length(),rad);branchD.updateMatrix();branches.setMatrixAt(bi++,branchD.matrix);}
 for(const {x,z,h} of trees){
  const radius=.095+h*.019,lean=(r()-.5)*.55;branch(v(x,0,z),v(x+lean,h*.85,z),radius);
  for(let j=0;j<4;j++){const a=j*Math.PI/2+r()*.9,len=1+r()*1.2;branch(v(x,h*(.37+j*.08),z),v(x+Math.cos(a)*len,h*(.75+r()*.17),z+Math.sin(a)*len),radius*.43);}
  const hue=.195+r()*.075,tint=new THREE.Color().setHSL(hue,.17,.60+r()*.15);
  for(let j=0;j<17;j++){
   const a=j*2.3999,level=(j%5)/4,spread=(.68+Math.sin(level*Math.PI)*.9)*(h/6),cx=x+Math.cos(a)*spread*(.6+r()*.55),cz=z+Math.sin(a)*spread*(.6+r()*.55),cy=h*(.58+level*.39)+r()*.6;
   const scale=(.95+r()*.57)*h/6;setInstance(canopy,ci++,v(cx,cy,cz),v(scale*1.35,scale,1),[(r()-.5)*.9,a,(r()-.5)*.4],tint);
  }
 }// Understory breaks up the uniform trunks and obscures the distant flat horizon.
 for(let i=0;i<80;i++){
  const z=-28+r()*48,side=i%2?1:-1,x=side*(5.1+r()*15),h=.45+r()*1.6,tint=new THREE.Color().setHSL(.18+r()*.07,.2,.45+r()*.15);
  for(let j=0;j<6;j++){const a=j*2.3999,scale=h*(.4+r()*.28);setInstance(canopy,ci++,v(x+Math.cos(a)*h*.42,h*(.3+r()*.45),z+Math.sin(a)*h*.42),v(scale*1.2,scale,1),[(r()-.5)*.8,a,(r()-.5)*.3],tint);}
 }
 branches.castShadow=true;branches.receiveShadow=true;canopy.castShadow=true;canopy.receiveShadow=true;outdoor.add(branches,canopy);
 // Grass clumps: three intersecting tapered blades, instanced as one draw call.
 const grassV=[],grassI=[];for(let b=0;b<5;b++){const a=b*2.3999,w=.022+(b%2)*.014,l=.18+(b%3)*.055,x=Math.cos(a)*.035,z=Math.sin(a)*.035,dx=Math.cos(a)*w,dz=Math.sin(a)*w,p=grassV.length/3;
  grassV.push(x-dx,0,z-dz,x+dx,0,z+dz,x+Math.sin(a)*.06,l,z+Math.cos(a)*.06);grassI.push(p,p+1,p+2);}
 const gg=new THREE.BufferGeometry();gg.setAttribute('position',new THREE.Float32BufferAttribute(grassV,3));gg.setIndex(grassI);gg.computeVertexNormals();
 const grass=new THREE.InstancedMesh(gg,new THREE.MeshStandardMaterial({color:0xffffff,side:THREE.DoubleSide,roughness:1}),12500);
 for(let i=0;i<grass.count;i++){const side=i%2?1:-1,z=-22+r()*56,x=side*(3.45+Math.pow(r(),1.7)*12)+.12*Math.sin(z*.25),sc=.45+r()*.85;setInstance(grass,i,v(x,-.01,z),v(sc,sc,sc),[0,r()*6.28,0],new THREE.Color().setHSL(.19+r()*.08,.27+r()*.22,.20+r()*.16));}grass.receiveShadow=true;outdoor.add(grass);
 const cloudy=skyTexture(false),clear=skyTexture(true),cloudEnv=pmrem.fromEquirectangular(cloudy),sunEnv=pmrem.fromEquirectangular(clear);
 return {set(mode,photo=false){const isStudio=mode==='studio',isSun=mode==='sun';studio.visible=!photo&&isStudio;outdoor.visible=!photo&&!isStudio;scene.background=photo?null:isStudio?new THREE.Color(0xbcbdbf):isSun?clear:cloudy;scene.environment=isStudio?studioEnvironment:isSun?sunEnv.texture:cloudEnv.texture;scene.fog=photo?null:isStudio?new THREE.Fog(0xbcbdbf,5,22):new THREE.FogExp2(isSun?0xbacbd3:0xc8d0cf,isSun?.014:.024);}};
}
