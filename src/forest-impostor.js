import {Box3,Vector3,Scene,OrthographicCamera,WebGLRenderTarget,DataTexture,RGBAFormat,UnsignedByteType,LinearFilter,LinearMipmapLinearFilter,MeshBasicMaterial,PlaneGeometry,InstancedMesh,Group,Object3D,Color,HemisphereLight,DirectionalLight,DoubleSide,LinearSRGBColorSpace,Vector4} from 'three';
export function viewIndex(angle,views=8){return ((Math.round(angle*views/(2*Math.PI))%views)+views)%views;}
// Bake one normalized tree into azimuthal color/alpha views. This is
// a WebGL2 fixed-lighting billboard, not a depth-aware octahedral impostor.
export function bakeTreeViews(renderer,tree,{views=8,size=256}={}){
 if(!Number.isInteger(views)||views<4||views>32||!Number.isInteger(size)||size<32||size>1024)throw new RangeError('Invalid bake options');
 const b=new Box3().setFromObject(tree),h=b.max.y-b.min.y;
 if(!Number.isFinite(h)||h<=0)throw new RangeError('Empty tree');
 const center=b.getCenter(new Vector3()),w=Math.max(Math.hypot(b.min.x-center.x,b.min.z-center.z),Math.hypot(b.max.x-center.x,b.max.z-center.z))*2;
 const span=Math.max(w,h)*1.12;
 const scene=new Scene(),previousParent=tree.parent;
 scene.add(tree);scene.add(new HemisphereLight(0xe4f1ff,0x645139,1.7));const sun=new DirectionalLight(0xffe8cb,2);sun.position.set(-3,6,4);scene.add(sun);
 const cam=new OrthographicCamera(-span/2,span/2,span/2,-span/2,.01,span*8);
 const rt=new WebGLRenderTarget(size,size,{format:RGBAFormat,type:UnsignedByteType,depthBuffer:true});
 const old=renderer.getRenderTarget(),clear=renderer.getClearColor(new Color()),alpha=renderer.getClearAlpha(),vp=renderer.getViewport(new Vector4()),scissor=renderer.getScissor(new Vector4()),scissorTest=renderer.getScissorTest(),autoClear=renderer.autoClear;
 const textures=[],lodState=[];
 tree.traverse(o=>{if(o.isLOD)lodState.push([o,o.autoUpdate,o.levels.map(l=>l.object.visible)])});
 try{
  renderer.setScissorTest(false);renderer.autoClear=true;renderer.setClearColor(0,0);
  for(let i=0;i<views;i++){
   const a=i*2*Math.PI/views;cam.position.set(center.x+Math.sin(a)*span*3,center.y,center.z+Math.cos(a)*span*3);cam.lookAt(center);
   tree.traverse(o=>{if(o.isLOD){o.autoUpdate=false;o.levels.forEach((l,j)=>l.object.visible=j===0)}});
   renderer.setRenderTarget(rt);renderer.clear();renderer.render(scene,cam);
   const pixels=new Uint8Array(size*size*4);renderer.readRenderTargetPixels(rt,0,0,size,size,pixels);
   // Alpha-tested source foliage yields binary coverage; no premultiplied
   // edge color correction is required for this initial fixed-view adapter.
   const t=new DataTexture(pixels,size,size,RGBAFormat,UnsignedByteType);t.colorSpace=LinearSRGBColorSpace;t.magFilter=LinearFilter;t.minFilter=LinearMipmapLinearFilter;t.generateMipmaps=true;t.needsUpdate=true;textures.push(t);
  }
 }catch(e){textures.forEach(t=>t.dispose());throw e}
 finally{renderer.setRenderTarget(old);renderer.setViewport(vp);renderer.setScissor(scissor);renderer.setScissorTest(scissorTest);renderer.setClearColor(clear,alpha);renderer.autoClear=autoClear;rt.dispose();for(const [o,auto,visible] of lodState){o.autoUpdate=auto;o.levels.forEach((l,i)=>l.object.visible=visible[i])}tree.removeFromParent();previousParent?.add(tree)}
 return {textures,span:span/h,centerY:(center.y-b.min.y)/h,dispose(){textures.forEach(t=>t.dispose())}};
}
export function createImpostorForest({atlas,placements}){
 if(!atlas?.textures?.length||!Array.isArray(placements)||!placements.length)throw new RangeError('Missing atlas or placements');
 for(const p of placements)if(![p.x,p.y??0,p.z,p.height??12,p.yaw??0].every(Number.isFinite)||(p.height??12)<=0)throw new RangeError('Invalid placement');
 const root=new Group(),dummy=new Object3D(),geo=new PlaneGeometry(atlas.span,atlas.span);geo.translate(0,atlas.centerY,0);
 const meshes=atlas.textures.map(t=>{const mat=new MeshBasicMaterial({map:t,alphaTest:.38,side:DoubleSide,toneMapped:false});const m=new InstancedMesh(geo,mat,placements.length);m.count=0;root.add(m);return m});
 let disposed=false,counts=[];
 function update(camera){if(disposed)return;counts=meshes.map(()=>0);
  for(const p of placements){const a=Math.atan2(camera.x-p.x,camera.z-p.z),i=viewIndex(a-(p.yaw??0),meshes.length);dummy.position.set(p.x,p.y??0,p.z);dummy.rotation.set(0,a,0);dummy.scale.setScalar(p.height??12);dummy.updateMatrix();meshes[i].setMatrixAt(counts[i]++,dummy.matrix);}
  meshes.forEach((m,i)=>{m.count=counts[i];m.visible=m.count>0;m.instanceMatrix.needsUpdate=true;if(m.visible)m.computeBoundingSphere()});
 }
 return {object:root,update,diagnostics(){return {instances:placements.length,triangles:2*counts.reduce((a,b)=>a+b,0),drawCalls:counts.filter(Boolean).length,counts:[...counts]}},dispose(){if(disposed)return;disposed=true;root.removeFromParent();meshes.forEach(m=>{m.dispose();m.material.dispose()});geo.dispose();root.clear()}};
}
