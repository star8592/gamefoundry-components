import {Group,InstancedMesh,MeshStandardMaterial,Object3D,DynamicDrawUsage} from 'three';
import {createProceduralTree} from './vegetation.js';
// Shared geometry and material per variant/LOD. Use the native Three.js
// instancing projection: upstream per-tree wind shader is not instance-aware.
export function createForest({placements,seeds=[42,43,44],distances=[0,28,65],textures={},preset='Oak Medium'}){
 if(!Array.isArray(placements)||!placements.length||!seeds.length)throw new RangeError('Forest needs placements and variants');
 if(distances.length!==3||distances[0]!==0||!distances.every(Number.isFinite)||distances[1]<=0||distances[2]<=distances[1])throw new RangeError('Invalid LOD distances');
 const root=new Group(),dummy=new Object3D();
 const groups=seeds.map(()=>[]);
 placements.forEach((p,i)=>{
  const {x,y=0,z,height=12,yaw=0,variant=i%seeds.length}=p;
  if(![x,y,z,height,yaw].every(Number.isFinite)||height<=0||!Number.isInteger(variant)||!groups[variant])throw new RangeError('Invalid placement');
  groups[variant].push({x,y,z,height,yaw});
 });
 const batches=seeds.map((seed,i)=>{
  const tree=createProceduralTree({seed,preset,height:1,distances,...textures});
  tree.object.updateMatrixWorld(true);
  const levels=tree.object.lod.levels.map(l=>l.object.children.map(m=>{
   const geometry=m.geometry.clone().applyMatrix4(m.matrixWorld);
   const material=new MeshStandardMaterial().copy(m.material);
   const mesh=new InstancedMesh(geometry,material,Math.max(1,groups[i].length));
   mesh.instanceMatrix.setUsage(DynamicDrawUsage);mesh.count=0;
   root.add(mesh);return mesh;
  }));
  tree.dispose();return levels;
 });
 let disposed=false;
 let counts=[0,0,0];
 function update(cameraPosition){
  if(disposed)return;
  counts=[0,0,0];
  batches.forEach((levels,v)=>{
   const n=[0,0,0];
   for(const p of groups[v]){
    const d=Math.hypot(cameraPosition.x-p.x,cameraPosition.y-p.y,cameraPosition.z-p.z);
    const level=d<distances[1]?0:d<distances[2]?1:2;
    const i=n[level]++;
    dummy.position.set(p.x,p.y,p.z);dummy.rotation.set(0,p.yaw,0);dummy.scale.setScalar(p.height);dummy.updateMatrix();
    for(const mesh of levels[level])mesh.setMatrixAt(i,dummy.matrix);
   }
   levels.forEach((meshes,l)=>{counts[l]+=n[l];for(const mesh of meshes){mesh.count=n[l];mesh.visible=n[l]>0;mesh.instanceMatrix.needsUpdate=true;if(mesh.visible)mesh.computeBoundingSphere();}});
  });
 }
 return {object:root,update,diagnostics(){return {counts:[...counts],instances:placements.length,batches:batches.flat(2).filter(m=>m.count>0).length}},dispose(){if(disposed)return;disposed=true;root.removeFromParent();for(const m of batches.flat(2)){m.dispose();m.geometry.dispose();m.material.dispose();}root.clear();}};
}
