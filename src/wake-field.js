import {
  ClampToEdgeWrapping, Color, DataTexture, LinearFilter,
  Mesh, NoBlending, NoColorSpace, OrthographicCamera, PlaneGeometry, RGBAFormat,
  Scene, ShaderMaterial, UnsignedByteType, Vector2, Vector4, WebGLRenderTarget,
} from 'three';

export const KELVIN_HALF_ANGLE = Math.asin(1 / 3);
const MAX_EMITTERS = 4;
const MAX_SPLASHES = 8;

export function snapFieldOrigin(x, z, texel) {
  if (![x, z, texel].every(Number.isFinite) || texel <= 0) throw new RangeError('Invalid field origin');
  return { x: Math.round(x / texel) * texel, z: Math.round(z / texel) * texel };
}

export function wakeWorldToUv(x, z, originX, originZ, worldSize) {
  if (![x, z, originX, originZ, worldSize].every(Number.isFinite) || worldSize <= 0) throw new RangeError('Invalid wake coordinates');
  return { x: (x - originX) / worldSize + 0.5, y: (z - originZ) / worldSize + 0.5 };
}

/** CPU reference kernel used by tests and debug tooling; the GPU pass uses the same geometry. */
export function evaluateWakeKernel(x, z, emitter) {
  const dx = x - emitter.x, dz = z - emitter.z;
  const fx = Math.cos(emitter.heading), fz = Math.sin(emitter.heading);
  const along = dx * fx + dz * fz;
  const cross = -dx * fz + dz * fx;
  const aft = Math.max(-along, 0);
  const envelope = along < 0 ? Math.exp(-aft / Math.max(1, emitter.trailLength ?? 100)) : 0;
  const side = Math.tan(KELVIN_HALF_ANGLE) * aft;
  const width = Math.max(0.35, (emitter.beam ?? 4) * 0.22 + aft * 0.008);
  const armA = Math.exp(-0.5 * ((cross - side) / width) ** 2);
  const armB = Math.exp(-0.5 * ((cross + side) / width) ** 2);
  const centerWidth = Math.max(0.45, (emitter.beam ?? 4) * 0.45 + aft * 0.006);
  const center = Math.exp(-0.5 * (cross / centerWidth) ** 2);
  const arms=Math.max(armA,armB)*envelope;
  const armStart=Math.max(0,Math.min(1,(aft-5)/7));
  const armFade=armStart*armStart*(3-2*armStart);
  const foamArms=arms*armFade*Math.exp(-aft/Math.max(1,(emitter.beam??4)*6));
  return { along, cross, aft, envelope, armA, armB, arms, foamArms, center: center * envelope };
}

const vertexShader = /* glsl */ `
varying vec2 vUv;
void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }
`;

const fragmentShader = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uPrevious;
uniform sampler2D uShoreMask;
uniform vec2 uOrigin;
uniform vec2 uPreviousOrigin;
uniform vec2 uShoreOrigin;
uniform float uShoreSize;
uniform float uWorldSize;
uniform float uDt;
uniform float uTime;
uniform float uFoamTau;
uniform float uWakeTau;
uniform float uWetTau;
uniform float uHeightTau;
uniform float uHeightRange;
uniform vec2 uWindDir;
uniform float uWindSpeed;
uniform float uShoreStrength;
uniform float uShoreFoamRate;
uniform int uEmitterCount;
uniform int uSplashCount;
uniform vec4 uEmitters[${MAX_EMITTERS}]; // x,z,heading,speed
uniform vec4 uEmitterShape[${MAX_EMITTERS}]; // trail length, beam, intensity, height
uniform vec4 uSplashes[${MAX_SPLASHES}]; // x,z,radius,strength
uniform float uEnabled;
uniform float uReset;

void main(){
  if(uReset>0.5){gl_FragColor=vec4(0.0,0.5,0.0,0.0);return;}
  vec2 world=uOrigin+(vUv-0.5)*uWorldSize;
  vec2 backUV=vUv+(uOrigin-uPreviousOrigin)/uWorldSize-uWindDir*(uWindSpeed*0.035*uDt/uWorldSize);
  vec4 prev=vec4(0.0,0.5,0.0,0.0);
  if(all(greaterThanEqual(backUV,vec2(0.0)))&&all(lessThanEqual(backUV,vec2(1.0)))) prev=texture2D(uPrevious,backUV);
  float foam=prev.r*exp(-uDt/max(uFoamTau,0.01));
  float height=(prev.g*2.0-1.0)*uHeightRange*exp(-uDt/max(uHeightTau,0.01));
  float hullFoam=prev.b*exp(-uDt/max(uWakeTau,0.01));
  float wet=prev.a*exp(-uDt/max(uWetTau,0.01));

  if(uEnabled>0.5){
    for(int i=0;i<${MAX_EMITTERS};i++){
      if(i>=uEmitterCount)break;
      vec4 e=uEmitters[i],p=uEmitterShape[i];
      vec2 forward=vec2(cos(e.z),sin(e.z));
      vec2 right=vec2(-forward.y,forward.x);
      vec2 delta=world-e.xy;
      float along=dot(delta,forward);
      float crossTrack=dot(delta,right);
      float aft=max(-along,0.0);
      float env=exp(-aft/max(p.x,1.0))*step(0.0,-along);
      float side=aft*0.35355339059;
      float width=max(0.35,p.y*0.22+aft*0.008);
      float armA=exp(-0.5*pow((crossTrack-side)/width,2.0));
      float armB=exp(-0.5*pow((crossTrack+side)/width,2.0));
      float arms=max(armA,armB)*env;
      float armFoam=arms*smoothstep(5.0,12.0,aft)*exp(-aft/max(p.y*6.0,1.0));
      float centerWidth=max(0.45,p.y*0.45+aft*0.006);
      float center=exp(-0.5*pow(crossTrack/centerWidth,2.0))*env;
      float speedFactor=clamp(e.w/9.0,0.0,1.0);
      float strength=clamp(p.z,0.0,2.0)*speedFactor;
      float armDeposit=armFoam*strength;
      float centerDeposit=center*strength;
      foam+=armDeposit*uDt*1.0;
      hullFoam+=centerDeposit*uDt*0.55;
      float wave=sin(aft*0.52-uTime*(0.8+e.w*0.16))*center*strength*p.w;
      wave+=sin(aft*0.34+uTime*0.7)*arms*strength*p.w*0.35;
      float weight=clamp(center*strength+arms*strength*0.3,0.0,1.0);
      height=mix(height,wave,weight);
    }
    for(int i=0;i<${MAX_SPLASHES};i++){
      if(i>=uSplashCount)break;
      vec4 s=uSplashes[i];
      float d=length(world-s.xy);
      float width=max(0.22,s.z*0.12);
      float ring=exp(-0.5*pow((d-s.z)/width,2.0))*s.w;
      foam+=ring*uDt*3.0;
      float wave=sin(d*2.2-uTime*3.4)*exp(-d*0.075)*s.w*0.12;
      height=mix(height,wave,clamp(ring,0.0,1.0));
    }
    if(uShoreStrength>0.0){
      vec2 suv=(world-uShoreOrigin)/uShoreSize+0.5;
      if(all(greaterThanEqual(suv,vec2(0.0)))&&all(lessThanEqual(suv,vec2(1.0)))){
        float shore=texture2D(uShoreMask,suv).r*uShoreStrength;
        wet=max(wet,shore);
        foam+=shore*uDt*uShoreFoamRate;
      }
    }
  }
  gl_FragColor=vec4(clamp(foam,0.0,1.0),clamp(0.5+height/(2.0*uHeightRange),0.0,1.0),clamp(hullFoam,0.0,1.0),clamp(wet,0.0,1.0));
}
`;

export function createWorldWakeField(renderer, {
  size=384, worldSize=240, foamLifetime=1.8, wakeLifetime=8.5,
  wetLifetime=10, heightLifetime=0.8, heightRange=0.5,
  windDrift=0.42, maxEmitters=MAX_EMITTERS, maxSplashes=MAX_SPLASHES,
}={}) {
  if(!renderer?.isWebGLRenderer||!renderer.capabilities?.isWebGL2) throw new TypeError('WorldWakeField requires a WebGL2Renderer');
  if(!Number.isInteger(size)||size<64||size>1024||!Number.isFinite(worldSize)||worldSize<=0) throw new RangeError('Invalid wake field dimensions');
  if(maxEmitters!==MAX_EMITTERS||maxSplashes!==MAX_SPLASHES) throw new RangeError('This build uses fixed GPU emitter capacities');
  if(![foamLifetime,wakeLifetime,wetLifetime,heightLifetime,heightRange,windDrift].every(v=>Number.isFinite(v)&&v>0)) throw new RangeError('Invalid wake field tuning');

  const texelSize=worldSize/size;
  const makeTarget=()=>new WebGLRenderTarget(size,size,{
    format:RGBAFormat,type:UnsignedByteType,minFilter:LinearFilter,magFilter:LinearFilter,
    wrapS:ClampToEdgeWrapping,wrapT:ClampToEdgeWrapping,depthBuffer:false,stencilBuffer:false,
  });
  let read=makeTarget(),write=makeTarget();
  const zero=new DataTexture(new Uint8Array([0,0,0,255]),1,1,RGBAFormat,UnsignedByteType);
  zero.colorSpace=NoColorSpace;zero.minFilter=zero.magFilter=LinearFilter;zero.needsUpdate=true;
  const origin=new Vector2(),previousOrigin=new Vector2(),shoreOrigin=new Vector2();
  const emitterData=Array.from({length:MAX_EMITTERS},()=>new Vector4());
  const shapeData=Array.from({length:MAX_EMITTERS},()=>new Vector4());
  const splashData=Array.from({length:MAX_SPLASHES},()=>new Vector4());
  const uniforms={
    uPrevious:{value:read.texture},uShoreMask:{value:zero},uOrigin:{value:origin},uPreviousOrigin:{value:previousOrigin},uShoreOrigin:{value:shoreOrigin},
    uShoreSize:{value:worldSize},uWorldSize:{value:worldSize},uDt:{value:0},uTime:{value:0},
    uFoamTau:{value:foamLifetime},uWakeTau:{value:wakeLifetime},uWetTau:{value:wetLifetime},uHeightTau:{value:heightLifetime},uHeightRange:{value:heightRange},
    uWindDir:{value:new Vector2(0,0)},uWindSpeed:{value:0},uShoreStrength:{value:0},uShoreFoamRate:{value:1.2},
    uEmitterCount:{value:0},uSplashCount:{value:0},uEmitters:{value:emitterData},uEmitterShape:{value:shapeData},uSplashes:{value:splashData},uEnabled:{value:1},uReset:{value:0},
  };
  const material=new ShaderMaterial({uniforms,vertexShader,fragmentShader,depthTest:false,depthWrite:false,transparent:false,blending:NoBlending,toneMapped:false});
  const geometry=new PlaneGeometry(2,2),quad=new Mesh(geometry,material);quad.frustumCulled=false;
  const scene=new Scene();scene.add(quad);const camera=new OrthographicCamera(-1,1,1,-1,0,1);
  let disposed=false,frames=0,lastEmitterCount=0,lastSplashCount=0,enabled=true;
  let shoreTexture=zero;
  const restoreState=()=>{
    const target=renderer.getRenderTarget(),viewport=renderer.getViewport(new Vector4()),scissor=renderer.getScissor(new Vector4());
    const scissorTest=renderer.getScissorTest(),clearColor=renderer.getClearColor(new Color()),clearAlpha=renderer.getClearAlpha(),autoClear=renderer.autoClear;
    return ()=>{renderer.setRenderTarget(target);renderer.setViewport(viewport);renderer.setScissor(scissor);renderer.setScissorTest(scissorTest);renderer.setClearColor(clearColor,clearAlpha);renderer.autoClear=autoClear;};
  };
  function draw(target){
    const restore=restoreState();
    try{renderer.setScissorTest(false);renderer.autoClear=false;renderer.setRenderTarget(target);renderer.render(scene,camera);}
    finally{restore();}
  }
  function reset(){
    if(disposed)return;
    uniforms.uReset.value=1;uniforms.uPrevious.value=zero;
    try{draw(read);draw(write)}finally{uniforms.uReset.value=0;uniforms.uPrevious.value=read.texture}
    origin.set(0,0);previousOrigin.set(0,0);frames=0;lastEmitterCount=0;lastSplashCount=0;
  }
  // Both buffers start with a neutral encoded height (0.5), not transparent black.
  reset();

  function setShoreMask(texture,{x=0,z=0,size:shoreSize=worldSize,strength=1,foamRate=1.2}={}){
    if(disposed)throw new Error('WorldWakeField is disposed');
    if(texture!==null&&texture!==undefined&&!texture.isTexture)throw new TypeError('shore mask must be a Three.js Texture');
    if(!Number.isFinite(x)||!Number.isFinite(z)||!Number.isFinite(shoreSize)||shoreSize<=0||!Number.isFinite(strength)||strength<0||!Number.isFinite(foamRate)||foamRate<0)throw new RangeError('Invalid shoreline mask settings');
    shoreTexture=texture??zero;uniforms.uShoreMask.value=shoreTexture;shoreOrigin.set(x,z);uniforms.uShoreSize.value=shoreSize;uniforms.uShoreStrength.value=texture?strength:0;uniforms.uShoreFoamRate.value=foamRate;
  }
  function update({dt=1/60,time=0,center={x:0,z:0},emitters=[],splashes=[],windDir={x:0,z:0},windSpeed=0,enabled:nextEnabled=true}={}){
    if(disposed)throw new Error('WorldWakeField is disposed');
    if(!Number.isFinite(dt)||!Number.isFinite(time)||!Number.isFinite(center.x)||!Number.isFinite(center.z)||!Number.isFinite(windDir.x)||!Number.isFinite(windDir.z)||!Number.isFinite(windSpeed))throw new RangeError('Invalid wake update');
    if(!Array.isArray(emitters)||emitters.length>MAX_EMITTERS||!Array.isArray(splashes)||splashes.length>MAX_SPLASHES)throw new RangeError('Wake field capacity exceeded');
    for(const e of emitters){
      const vals=[e?.x,e?.z,e?.heading,e?.speed??0,e?.trailLength??100,e?.beam??4,e?.intensity??1,e?.height??0.12];
      if(!vals.every(Number.isFinite)||vals[3]<0||vals[4]<=0||vals[5]<=0||vals[6]<0)throw new RangeError('Invalid wake emitter');
    }
    for(const s of splashes)if(![s?.x,s?.z,s?.radius,s?.strength].every(Number.isFinite)||s.radius<=0||s.strength<0)throw new RangeError('Invalid wake splash');
    const snapped=snapFieldOrigin(center.x,center.z,texelSize);
    previousOrigin.copy(origin);origin.set(snapped.x,snapped.z);
    uniforms.uPrevious.value=read.texture;uniforms.uDt.value=Math.min(Math.max(dt,0),0.05);uniforms.uTime.value=time;
    const wl=Math.hypot(windDir.x,windDir.z)||1;uniforms.uWindDir.value.set(windDir.x/wl,windDir.z/wl);uniforms.uWindSpeed.value=Math.max(0,windSpeed)*windDrift;
    enabled=nextEnabled;uniforms.uEnabled.value=enabled?1:0;
    lastEmitterCount=emitters.length;lastSplashCount=splashes.length;
    for(let i=0;i<MAX_EMITTERS;i++){
      const e=emitters[i],v=emitterData[i],p=shapeData[i];
      if(!e){v.set(0,0,0,0);p.set(1,1,0,0);continue}
      v.set(e.x,e.z,e.heading,e.speed??0);p.set(e.trailLength??100,e.beam??4,e.intensity??1,e.height??0.12);
    }
    for(let i=0;i<MAX_SPLASHES;i++){
      const s=splashes[i],v=splashData[i];
      if(!s){v.set(0,0,0,0);continue}
      v.set(s.x,s.z,s.radius,s.strength);
    }
    uniforms.uEmitterCount.value=lastEmitterCount;uniforms.uSplashCount.value=lastSplashCount;
    draw(write);const tmp=read;read=write;write=tmp;frames++;
  }
  return {
    get texture(){return read.texture;},
    get center(){return origin.clone();},
    get enabled(){return enabled;},
    setShoreMask,update,reset,
    worldToUv(x,z){return wakeWorldToUv(x,z,origin.x,origin.y,worldSize)},
    diagnostics(){return {frames,resolution:size,worldSize,texelSize,emitters:lastEmitterCount,splashes:lastSplashCount,drawCallsPerUpdate:1,enabled,center:{x:origin.x,z:origin.y},channels:{r:'sea/splash foam',g:'signed wake elevation encoded 0..1',b:'hull wake foam',a:'shore wetness'}}},
    inspect(points=[]){if(disposed)throw new Error('WorldWakeField is disposed');const pixels=new Uint8Array(size*size*4);renderer.readRenderTargetPixels(read,0,0,size,size,pixels);const sums=[0,0,0,0],counts=[0,0,0,0],max=[0,0,0,0];for(let i=0;i<pixels.length;i+=4)for(let c=0;c<4;c++){const v=pixels[i+c];sums[c]+=v;max[c]=Math.max(max[c],v);if(v>20)counts[c]++}const total=size*size,samples=points.map(p=>{const uv=wakeWorldToUv(p.x,p.z,origin.x,origin.y,worldSize),ix=Math.max(0,Math.min(size-1,Math.floor(uv.x*size))),iy=Math.max(0,Math.min(size-1,Math.floor(uv.y*size))),k=(iy*size+ix)*4;return {label:p.label??'',uv,rgba:[...pixels.slice(k,k+4)].map(v=>+(v/255).toFixed(3))}});return {mean:sums.map(v=>+(v/total/255).toFixed(4)),coverage:counts.map(v=>+(v/total).toFixed(4)),max:max.map(v=>+(v/255).toFixed(3)),samples}},
    dispose(){if(disposed)return;disposed=true;read.dispose();write.dispose();material.dispose();geometry.dispose();zero.dispose();scene.clear()},
  };
}
