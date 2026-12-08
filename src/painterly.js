import {Color,Mesh,Vector2} from 'three';
import {createPaintGlobalUniforms,createPainterlyMaterial,createPainterlyDepthMaterial,installSmoothNormalAttribute} from '../vendor/painterly/PainterlyMaterial.ts';
import {createPaintTexture} from '../vendor/painterly/paintTexture.ts';
import {createPigmentTexture} from '../vendor/painterly/pigmentTexture.ts';
import {SurfaceBrushwork} from '../vendor/painterly/SurfaceBrushwork.ts';
const treatments={impasto:{painterliness:1,impastoStrength:.85,pigmentVariation:.85},gouache:{painterliness:1,impastoStrength:.35,pigmentVariation:.7},soft:{painterliness:.65,impastoStrength:.15,pigmentVariation:.4}};
export function createPainterly({seed=73021,size=256,style='gouache'}={}){
 if(!Number.isInteger(seed)||!Number.isInteger(size)||size<32||size>1024||!Object.hasOwn(treatments,style))throw new RangeError('Invalid painterly options');
 const paint=createPaintTexture({seed,size}).texture,pigment=createPigmentTexture(seed,size);
 const globals=createPaintGlobalUniforms(paint,pigment),brushes=new SurfaceBrushwork(globals),meshes=[];
 let disposed=false;
 function setStyle(name){if(disposed)throw Error('Disposed');if(!Object.hasOwn(treatments,name))throw RangeError('Unknown style');for(const [k,v] of Object.entries(treatments[name]))globals[k].value=v;}
 setStyle(style);
 function mesh(geometry,{color=0x80a354,brushwork=true,projectionScale=.26}={}){
  if(disposed)throw Error('Disposed');
  const base=new Color(color),dark=base.clone().multiplyScalar(.38),light=base.clone().lerp(new Color(0xfff1ce),.32);
  const g=installSmoothNormalAttribute(geometry.clone(),'existing');
  const palette={dark,light,reflectionDark:dark,reflectionLight:light,rim:light,outline:dark,outlineSecondary:light};
  const mat=createPainterlyMaterial(globals,{palette,surfaceColor:base,objectTextureScale:projectionScale,texturelessSurface:true});
  const m=new Mesh(g,mat);m.castShadow=true;m.receiveShadow=true;
  m.customDepthMaterial=createPainterlyDepthMaterial(globals,projectionScale);
  meshes.push(m);if(brushwork)brushes.addSurface(m,mat,.16,seed+meshes.length);
  return m;
 }
 return {mesh,setStyle,resize(w,h){globals.viewportSize.value.copy(new Vector2(w,h))},setBrushwork(enabled){brushes.sync(enabled,3)},setLightDirection(v){globals.lightDirection.value.copy(v).normalize()},diagnostics(){return {meshes:meshes.length,strokes:brushes.strokeCount,size}},dispose(){if(disposed)return;disposed=true;brushes.dispose();for(const m of meshes){m.removeFromParent();m.geometry.dispose();m.material.dispose();m.customDepthMaterial.dispose()}paint.dispose();pigment.dispose();}};
}
