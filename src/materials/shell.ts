import { ShaderMaterial } from "three";
export const finishes = [
  [
    "Clásica",
    "Verde Uva",
    "radial-gradient(circle at 45% 55%,#e6ffad,#9bd65c 50%,#468856 80%)",
    "#c5f340",
  ],
  [
    "Cristal",
    "Cristal Helado",
    "linear-gradient(140deg,#638cce,#eaffff 42%,#87c6ff 67%,#f0fcff)",
    "#8bd2fd",
  ],
  [
    "Oro",
    "Oro Champán",
    "linear-gradient(145deg,#b45e0e,#fffaba 36%,#ffc554 56%,#b57622 80%,#fff5b3)",
    "#ffbd38",
  ],
  [
    "Neón",
    "Neón 2027",
    "linear-gradient(135deg,#62ffff 15%,#592cff 42%,#34096c 64%,#ff22ed 79%)",
    "#b440ff",
  ],
  [
    "Perla",
    "Perla Nacarada",
    "linear-gradient(140deg,#fba8bf,#fffced 44%,#ffcbd8 65%,#adabfa)",
    "#ffaccf",
  ],
];
export function shell() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { kind: { value: 0 }, power: { value: 0 } },
    vertexShader: `
varying vec3 N;
void main(){

 N=normalMatrix*normal;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`,
    fragmentShader: `
varying vec3 N;
uniform float kind,power;
void main(){
 vec3 n=normalize(N);
 float z=max(n.z,0.),edge=1.-z;
 float light=dot(n,normalize(vec3(-.6,.8,.42)))*.5+.5;
 float glow=exp(-3.8*length(n.xy-vec2(.15,-.28)));

 vec3 col=mix(vec3(.16,.36,.025),vec3(.74,.96,.28),light);
 col+=vec3(.46,.38,.065)*glow+vec3(.05,.08,.01)*z*z;
 col+=vec3(.26,.26,.12)*smoothstep(.72,.99,-n.y);
 vec3 rim=vec3(.92,1.,.54);
 if(kind==1.){
 col=mix(vec3(.26,.46,.85),vec3(.82,.99,1.),light)+glow*.42;
 col+=.05*sin(7.*n.y+3.*n.x);
 rim=vec3(.86,1.,1.);
 }else if(kind==2.){
 col=mix(vec3(.61,.26,.025),vec3(1.,.88,.47),light)+glow*vec3(.65,.35,.12);
 col+=.095*sin(11.*n.y-5.*n.x);
 rim=vec3(1.,.91,.54);
 }else if(kind==3.){
 rim=mix(vec3(.14,1.,1.),vec3(1.,.05,.86),smoothstep(-.45,.45,n.x-n.y*.5));
 col=vec3(.09,.02,.22)+rim*(.12+edge*1.1)+glow*vec3(.6,.11,1.);
 }else if(kind==4.){
 col=mix(vec3(.84,.59,.78),vec3(1.,.965,.84),light)+.075*sin(vec3(0.,2.,4.)+8.*n.y+4.*n.x);
 rim=vec3(1.,.9,.98);
 }
 // Smooth skin, broad diffuse lighting and two studio reflections.
 col*=.84+.16*smoothstep(.02,.62,z);
 col=mix(col,rim,.72*smoothstep(.44,1.,edge));
 vec2 uv=mat2(.84,-.54,.54,.84)*(n.xy-vec2(-.43,.57));
 vec2 spec=uv*vec2(4.4,9.2);
 float r2=dot(spec,spec);
 float key=.39*exp(-r2*.32)+.6*exp(-r2*r2*1.35);
 vec2 dotOffset=n.xy-vec2(-.19,.735);
 key+=.84*exp(-890.*dot(dotOffset,dotOffset));
 float strip=smoothstep(.23,.94,n.x-.32*n.y)*exp(-185.*(z-.41)*(z-.41));
 col=mix(col,vec3(1.),min(.99,key+.66*strip));
 col+=.36*pow(edge,5.)+power*.43;
 gl_FragColor=vec4(col,min(1.,.73+edge*.63-power*.15));
}`,
  });
}
