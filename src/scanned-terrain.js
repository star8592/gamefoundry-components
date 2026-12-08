import {PlaneGeometry,MeshStandardMaterial,Mesh,TextureLoader,RepeatWrapping,SRGBColorSpace,Vector3} from 'three';
export function createHeightSampler(data,{w,h,scale},{width=320,depth=295,heightScale=.35}={}){
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<2||h<2||data.length!==w*h||![scale,width,depth,heightScale].every(v=>Number.isFinite(v)&&v>0))throw new RangeError('Invalid heightfield');
 return (x,z)=>{
  const u=Math.min(w-1,Math.max(0,(x/width+.5)*(w-1))),v=Math.min(h-1,Math.max(0,(z/depth+.5)*(h-1)));
  const a=Math.floor(u),b=Math.floor(v),c=Math.min(a+1,w-1),d=Math.min(b+1,h-1),s=u-a,t=v-b;
  return ((data[b*w+a]*(1-s)+data[b*w+c]*s)*(1-t)+(data[d*w+a]*(1-s)+data[d*w+c]*s)*t)*scale*heightScale;
 };
}
export function createScannedTerrain({heightAt,width=320,depth=295,segments=192,material}){
 if(!Number.isInteger(segments)||segments<2||segments>512)throw new RangeError('Invalid segments');
 const g=new PlaneGeometry(width,depth,segments,segments);g.rotateX(-Math.PI/2);
 const p=g.attributes.position;
 for(let i=0;i<p.count;i++)p.setY(i,heightAt(p.getX(i),p.getZ(i)));
 p.needsUpdate=true;g.computeVertexNormals();g.computeBoundingSphere();
 const object=new Mesh(g,material);object.receiveShadow=true;
 return {object,heightAt,dispose(){object.removeFromParent();g.dispose()}};
}
export function createCliffMaterial({rock,ground,rockNormal,groundNormal,tileMeters=7}){
 if(![rock,ground,rockNormal,groundNormal].every(Boolean)||!Number.isFinite(tileMeters)||tileMeters<=0)throw new RangeError('Invalid cliff maps');
 const m=new MeshStandardMaterial({color:0xffffff,roughness:.93,metalness:0});
 m.onBeforeCompile=s=>{
  Object.assign(s.uniforms,{gfcRock:{value:rock},gfcGround:{value:ground},gfcRockN:{value:rockNormal},gfcGroundN:{value:groundNormal},gfcTile:{value:tileMeters}});
  s.vertexShader='varying vec3 gfcP; varying vec3 gfcN;\n'+s.vertexShader;
  s.vertexShader=s.vertexShader.replace('#include <project_vertex>','#include <project_vertex>\ngfcP=(modelMatrix*vec4(transformed,1.)).xyz; gfcN=inverseTransformDirection(transformedNormal,viewMatrix);');
  s.fragmentShader=`varying vec3 gfcP; varying vec3 gfcN; uniform sampler2D gfcRock,gfcGround,gfcRockN,gfcGroundN;uniform float gfcTile;
vec3 gfcWeights(vec3 n){vec3 w=pow(abs(n),vec3(4.));return w/max(dot(w,vec3(1.)),.0001);}
vec4 gfcSample(sampler2D tex,vec3 p,vec3 w){return texture2D(tex,p.zy)*w.x+texture2D(tex,p.xz)*w.y+texture2D(tex,p.xy)*w.z;}
vec3 gfcNormal(sampler2D tex,vec3 p,vec3 w,vec3 n){
 vec3 x=texture2D(tex,p.zy).xyz*2.-1., y=texture2D(tex,p.xz).xyz*2.-1., z=texture2D(tex,p.xy).xyz*2.-1.;
 vec3 a=vec3(0.,x.y,x.x),b=vec3(y.x,0.,y.y),c=vec3(z.x,z.y,0.);
 return normalize(n+(a*w.x+b*w.y+c*w.z)*.48);
}
`+s.fragmentShader;
  s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
vec3 gfcUnit=normalize(gfcN),gfcW=gfcWeights(gfcUnit),gfcUV=gfcP/gfcTile;
float gfcSlope=1.-smoothstep(.43,.84,abs(gfcUnit.y));
diffuseColor.rgb*=mix(gfcSample(gfcGround,gfcUV,gfcW).rgb,gfcSample(gfcRock,gfcUV,gfcW).rgb,gfcSlope);`);
  s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
normal=normalize(mat3(viewMatrix)*mix(gfcNormal(gfcGroundN,gfcUV,gfcW,gfcUnit),gfcNormal(gfcRockN,gfcUV,gfcW,gfcUnit),gfcSlope));`);
 };
 m.customProgramCacheKey=()=> 'gfc-triplanar-cliff-v1';return m;
}
export async function loadScannedTerrainData(){
 const u=new URL('./assets/terrain/massif_h.json',import.meta.url),b=new URL('./assets/terrain/massif_h.bin',import.meta.url);
 const [a,c]=await Promise.all([fetch(u),fetch(b)]);if(!a.ok||!c.ok)throw Error('Heightfield request failed');
 const meta=await a.json(),raw=await c.arrayBuffer(),v=new DataView(raw),data=new Uint16Array(raw.byteLength/2);
 for(let i=0;i<data.length;i++)data[i]=v.getUint16(i*2,true);
 return {data,meta};
}
export async function loadCliffTextures(){
 const l=new TextureLoader();
 const [rock,ground,rockNormal,groundNormal]=await Promise.all([
 l.loadAsync(new URL('./assets/terrain/rock_face_c.webp',import.meta.url).href),
 l.loadAsync(new URL('./assets/terrain/forrest_ground_01_c.webp',import.meta.url).href),
 l.loadAsync(new URL('./assets/terrain/rock_face_n.webp',import.meta.url).href),
 l.loadAsync(new URL('./assets/terrain/forrest_ground_01_n.webp',import.meta.url).href)]);
 rock.colorSpace=ground.colorSpace=SRGBColorSpace;
 for(const t of [rock,ground,rockNormal,groundNormal]){t.wrapS=t.wrapT=RepeatWrapping;t.anisotropy=4}
 return {rock,ground,rockNormal,groundNormal,dispose(){[rock,ground,rockNormal,groundNormal].forEach(t=>t.dispose())}};
}
