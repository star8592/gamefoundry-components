import { Vector4 } from 'three';

const MAX_WAVES=24;
const G=9.81;
const TAU=Math.PI*2;

function finite(value,name){if(!Number.isFinite(value))throw new RangeError(`Invalid ${name}`);return value}
function rng32(seed){let s=(seed>>>0)||0x9e3779b9;return ()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return (s>>>0)/4294967296}}

export const GERSTNER_VERTEX_CHUNK=`#define GFC_MAX_WAVES ${MAX_WAVES}
uniform vec4 uWaveA[GFC_MAX_WAVES]; // dirX, dirZ, waveNumber, amplitude
uniform vec4 uWaveB[GFC_MAX_WAVES]; // angularFrequency, horizontalSteepness, phase, reserved
uniform int uWaveCount;
uniform float uTime;
struct GfcWaveSample { vec3 displacement; vec3 tangentX; vec3 tangentZ; float jacobian; float breaking; };
GfcWaveSample gfcSampleWaves(vec2 xz){
  GfcWaveSample r;
  r.displacement=vec3(0.0);
  r.tangentX=vec3(1.0,0.0,0.0);
  r.tangentZ=vec3(0.0,0.0,1.0);
  for(int i=0;i<GFC_MAX_WAVES;i++){
    if(i>=uWaveCount)break;
    vec4 a=uWaveA[i],b=uWaveB[i];
    vec2 d=a.xy;float k=a.z,amp=a.w,q=b.y;
    float phase=k*dot(d,xz)-b.x*uTime+b.z;
    float s=sin(phase),c=cos(phase),ka=k*amp;
    r.displacement.x+=q*amp*d.x*c;
    r.displacement.y+=amp*s;
    r.displacement.z+=q*amp*d.y*c;
    r.tangentX.x-=q*ka*d.x*d.x*s;
    r.tangentX.y+=ka*d.x*c;
    r.tangentX.z-=q*ka*d.x*d.y*s;
    r.tangentZ.x-=q*ka*d.x*d.y*s;
    r.tangentZ.y+=ka*d.y*c;
    r.tangentZ.z-=q*ka*d.y*d.y*s;
  }
  r.jacobian=r.tangentX.x*r.tangentZ.z-r.tangentX.z*r.tangentZ.x;
  r.breaking=clamp((0.78-r.jacobian)/0.78,0.0,1.0);
  return r;
}`;

export function createGerstnerWaveField({
  seed=20261208,waveCount=20,windDirection={x:0.86,z:0.51},
  significantWaveHeight=1.25,baseWavelength=150,choppiness=0.72,
  directionSpread=0.78,frequencyRatio=0.82,amplitudeRatio=0.82,
}={}){
  if(!Number.isInteger(waveCount)||waveCount<4||waveCount>MAX_WAVES)throw new RangeError('waveCount must be 4..24');
  finite(seed,'seed');finite(windDirection.x,'windDirection.x');finite(windDirection.z,'windDirection.z');
  if(Math.hypot(windDirection.x,windDirection.z)<1e-6)throw new RangeError('windDirection must be non-zero');
  for(const [v,n] of [[significantWaveHeight,'significantWaveHeight'],[baseWavelength,'baseWavelength'],[choppiness,'choppiness'],[directionSpread,'directionSpread'],[frequencyRatio,'frequencyRatio'],[amplitudeRatio,'amplitudeRatio']])finite(v,n);
  if(significantWaveHeight<=0||baseWavelength<4||choppiness<0||choppiness>1.5||directionSpread<0||directionSpread>Math.PI||frequencyRatio<=0.5||frequencyRatio>=1||amplitudeRatio<=0.5||amplitudeRatio>=1)throw new RangeError('Invalid wave spectrum parameters');
  const random=rng32(seed),windAngle=Math.atan2(windDirection.z,windDirection.x),relativeAngles=[];
  const weights=Array.from({length:waveCount},(_,i)=>amplitudeRatio**i);
  const weightEnergy=weights.reduce((sum,v)=>sum+v*v,0);
  const amplitudeScale=significantWaveHeight/(4*Math.sqrt(weightEnergy*0.5));
  const waves=weights.map((weight,i)=>{
    const t=i/Math.max(1,waveCount-1),relative=(random()-.5)*directionSpread*(.28+.72*t);
    relativeAngles.push(relative);
    const angle=windAngle+relative,k=TAU/(baseWavelength*frequencyRatio**i),amplitude=weight*amplitudeScale;
    const omega=Math.sqrt(G*k),q=Math.min(1,choppiness/(Math.max(1e-6,k*amplitude*waveCount)));
    return {dirX:Math.cos(angle),dirZ:Math.sin(angle),relative,k,amplitude,baseAmplitude:amplitude,omega,q,phase:random()*TAU};
  });
  const waveA=Array.from({length:MAX_WAVES},()=>new Vector4()),waveB=Array.from({length:MAX_WAVES},()=>new Vector4());
  const uniforms={uWaveA:{value:waveA},uWaveB:{value:waveB},uWaveCount:{value:waveCount},uTime:{value:0}};
  let currentWindAngle=windAngle,currentHeight=significantWaveHeight,currentChoppiness=choppiness,disposed=false;
  function sync(){
    for(let i=0;i<MAX_WAVES;i++){
      const w=waves[i],a=waveA[i],b=waveB[i];
      if(!w){a.set(0,0,1,0);b.set(0,0,0,0);continue}
      a.set(w.dirX,w.dirZ,w.k,w.amplitude);b.set(w.omega,w.q,w.phase,0);
    }
  }
  sync();
  function setSeaState({significantWaveHeight:nextHeight=currentHeight,windDirection:nextWind={x:Math.cos(currentWindAngle),z:Math.sin(currentWindAngle)},choppiness:nextChop=currentChoppiness}={}){
    if(disposed)throw new Error('Wave field is disposed');
    finite(nextHeight,'significantWaveHeight');finite(nextWind.x,'windDirection.x');finite(nextWind.z,'windDirection.z');finite(nextChop,'choppiness');
    if(nextHeight<=0||Math.hypot(nextWind.x,nextWind.z)<1e-6||nextChop<0||nextChop>1.5)throw new RangeError('Invalid sea state');
    currentHeight=nextHeight;currentChoppiness=nextChop;currentWindAngle=Math.atan2(nextWind.z,nextWind.x);
    const scale=nextHeight/significantWaveHeight;
    for(const w of waves){
      const angle=currentWindAngle+w.relative;w.dirX=Math.cos(angle);w.dirZ=Math.sin(angle);
      w.amplitude=w.baseAmplitude*scale;w.q=Math.min(1,currentChoppiness/(Math.max(1e-6,w.k*w.amplitude*waveCount)));
    }
    sync();
  }
  function sample(x,z,time,target={}){
    if(disposed)throw new Error('Wave field is disposed');
    finite(x,'x');finite(z,'z');finite(time,'time');
    let dx=1,dy=0,dz=0,ex=0,ey=0,ez=1,height=0;
    target.displacementX=0;target.displacementZ=0;
    for(const w of waves){
      const phase=w.k*(w.dirX*x+w.dirZ*z)-w.omega*time+w.phase,s=Math.sin(phase),c=Math.cos(phase),ka=w.k*w.amplitude;
      const qa=w.q*w.amplitude;
      dx-=qa*w.dirX*w.dirX*w.k*s;dy+=ka*w.dirX*c;dz-=qa*w.dirX*w.dirZ*w.k*s;
      ex-=qa*w.dirX*w.dirZ*w.k*s;ey+=ka*w.dirZ*c;ez-=qa*w.dirZ*w.dirZ*w.k*s;
      target.displacementX=(target.displacementX??0)+qa*w.dirX*c;
      target.displacementZ=(target.displacementZ??0)+qa*w.dirZ*c;
      height+=w.amplitude*s;
    }
    const normalX=ey*dz-ez*dy,normalY=ez*dx-ex*dz,normalZ=ex*dy-ey*dx;
    const n=Math.hypot(normalX,normalY,normalZ)||1;
    target.height=height;target.displacementY=height;
    target.normalX=normalX/n;target.normalY=normalY/n;target.normalZ=normalZ/n;
    target.jacobian=dx*ez-dz*ex;target.breaking=Math.max(0,Math.min(1,(.78-target.jacobian)/.78));
    target.waveCount=waveCount;
    return target;
  }
  return {
    uniforms,shaderChunk:GERSTNER_VERTEX_CHUNK,waveCount,
    setTime(time){if(disposed)throw new Error('Wave field is disposed');uniforms.uTime.value=finite(time,'time')},
    setSeaState,
    sample,
    waves(){return waves.map(w=>({...w}))},
    diagnostics(){const energy=waves.reduce((s,w)=>s+w.amplitude*w.amplitude*.5,0);return {waveCount,significantWaveHeight:currentHeight,estimatedHs:4*Math.sqrt(energy),windDirection:{x:Math.cos(currentWindAngle),z:Math.sin(currentWindAngle)},choppiness:currentChoppiness,backend:'WebGL2 analytic Gerstner'}},
    dispose(){disposed=true;},
  };
}
