import { Renderer, Program, Mesh, Triangle } from 'ogl';
import { useEffect, useRef } from 'react';

const hex = value => { const h = value.replace('#',''); return [0,2,4].map(i => parseInt(h.slice(i,i+2),16)/255).concat(1); };
const vertex = `attribute vec2 uv;attribute vec2 position;varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position,0,1);}`;
const fragment = `precision highp float;uniform float iTime;uniform vec3 iResolution;uniform float uSpinRotation;uniform float uSpinSpeed;uniform vec2 uOffset;uniform vec4 uColor1;uniform vec4 uColor2;uniform vec4 uColor3;uniform float uContrast;uniform float uLighting;uniform float uSpinAmount;uniform float uPixelFilter;uniform float uSpinEase;uniform bool uIsRotate;uniform vec2 uMouse;varying vec2 vUv;
vec4 effect(vec2 s,vec2 p){float px=length(s.xy)/uPixelFilter;vec2 uv=(floor(p.xy*(1.0/px))*px-.5*s.xy)/length(s.xy)-uOffset;float l=length(uv);float speed=uSpinRotation*uSpinEase*.2;if(uIsRotate){speed=iTime*speed;}speed+=302.2;float mi=uMouse.x*2.0-1.0;speed+=mi*.1;float a=atan(uv.y,uv.x)+speed-uSpinEase*20.0*(uSpinAmount*l+(1.0-uSpinAmount));vec2 mid=(s.xy/length(s.xy))/2.0;uv=(vec2(l*cos(a)+mid.x,l*sin(a)+mid.y)-mid);uv*=30.0;speed=iTime*uSpinSpeed+mi*2.0;vec2 uv2=vec2(uv.x+uv.y);for(int i=0;i<5;i++){uv2+=sin(max(uv.x,uv.y))+uv;uv+=.5*vec2(cos(5.1123314+.353*uv2.y+speed*.131121),sin(uv2.x-.113*speed));uv-=cos(uv.x+uv.y)-sin(uv.x*.711-uv.y);}float cm=.25*uContrast+.5*uSpinAmount+1.2;float paint=min(2.0,max(0.0,length(uv)*.035*cm));float c1=max(0.0,1.0-cm*abs(1.0-paint));float c2=max(0.0,1.0-cm*abs(paint));float c3=1.0-min(1.0,c1+c2);float light=(uLighting-.2)*max(c1*5.0-4.0,0.0)+uLighting*max(c2*5.0-4.0,0.0);return (.3/uContrast)*uColor1+(1.0-.3/uContrast)*(uColor1*c1+uColor2*c2+vec4(c3*uColor3.rgb,c3*uColor1.a))+light;}void main(){gl_FragColor=effect(iResolution.xy,vUv*iResolution.xy);}`;

export default function Balatro({ spinRotation=-2, spinSpeed=7, offset=[0,0], color1='#de443b', color2='#006bb4', color3='#162325', contrast=3.5, lighting=.4, spinAmount=.25, pixelFilter=745, spinEase=1, isRotate=false, mouseInteraction=true }) {
  const ref = useRef(null);
  useEffect(() => { const container=ref.current;if(!container)return;const renderer=new Renderer({dpr:Math.min(devicePixelRatio,2)}),gl=renderer.gl;let program;
    const resize=()=>{renderer.setSize(container.offsetWidth,container.offsetHeight);if(program)program.uniforms.iResolution.value=[gl.canvas.width,gl.canvas.height,gl.canvas.width/gl.canvas.height];};
    const geometry=new Triangle(gl);program=new Program(gl,{vertex,fragment,uniforms:{iTime:{value:0},iResolution:{value:[1,1,1]},uSpinRotation:{value:spinRotation},uSpinSpeed:{value:spinSpeed},uOffset:{value:offset},uColor1:{value:hex(color1)},uColor2:{value:hex(color2)},uColor3:{value:hex(color3)},uContrast:{value:contrast},uLighting:{value:lighting},uSpinAmount:{value:spinAmount},uPixelFilter:{value:pixelFilter},uSpinEase:{value:spinEase},uIsRotate:{value:isRotate},uMouse:{value:[.5,.5]}}});const mesh=new Mesh(gl,{geometry,program});let id;
    const update=t=>{id=requestAnimationFrame(update);program.uniforms.iTime.value=t*.001;renderer.render({scene:mesh});};
    const move=e=>{if(!mouseInteraction)return;const r=container.getBoundingClientRect();program.uniforms.uMouse.value=[(e.clientX-r.left)/r.width,1-(e.clientY-r.top)/r.height];};
    container.appendChild(gl.canvas);window.addEventListener('resize',resize);container.addEventListener('mousemove',move);resize();id=requestAnimationFrame(update);
    return()=>{cancelAnimationFrame(id);window.removeEventListener('resize',resize);container.removeEventListener('mousemove',move);gl.canvas.remove();gl.getExtension('WEBGL_lose_context')?.loseContext();};
  },[spinRotation,spinSpeed,color1,color2,color3,contrast,lighting,spinAmount,pixelFilter,spinEase,isRotate,mouseInteraction]);
  return <div ref={ref} className="balatro"/>;
}
