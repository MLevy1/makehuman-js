// Translate the orbit target along the camera's screen-space right/up axes.
export function panDelta(dx,dy,theta,phi,radius,fov,height){
 const scale=2*radius*Math.tan(fov*Math.PI/360)/Math.max(1,height);
 const st=Math.sin(theta),ct=Math.cos(theta),sp=Math.sin(phi),cp=Math.cos(phi);
 return [-dx*ct*scale-dy*st*sp*scale,dy*cp*scale,dx*st*scale-dy*ct*sp*scale];
}
