import {PlaneGeometry} from 'three';
import {Reflector} from 'three/addons/objects/Reflector.js';
export function createPlanarReflection({scene,width=8,height=8,resolution=512,color=0x999999,samples=0,clipBias=.003}={}){
 if(!scene?.isScene)throw new TypeError('scene required');
 if(![width,height].every(v=>Number.isFinite(v)&&v>0)||![256,512,1024].includes(resolution)||![0,4].includes(samples)||!Number.isFinite(clipBias)||clipBias<0||clipBias>.05)throw new RangeError('invalid reflection options');
 const geometry=new PlaneGeometry(width,height);
 const object=new Reflector(geometry,{textureWidth:resolution,textureHeight:resolution,color,multisample:samples,clipBias});
 scene.add(object);let disposed=false;
 return {object,dispose(){if(disposed)return;disposed=true;object.removeFromParent();object.dispose();geometry.dispose()}};
}
