import {Tree,TreePreset} from '../vendor/ez-tree/ez-tree.es.js';
import {TextureLoader,SRGBColorSpace,Box3,Vector3} from 'three';
export const oakLeafAtlasURL=new URL('./assets/vegetation/oak.png',import.meta.url).href;
export const treePresets=Object.freeze(Object.keys(TreePreset).filter(p=>p.startsWith('Oak')));
export function createProceduralTree({preset='Oak Medium',seed=42,leafMap,barkMaps,height=12,distances=[0,35,90]}={}){
 if(!treePresets.includes(preset))throw new RangeError('Unsupported oak preset');
 if(!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff)throw new RangeError('Invalid seed');
 if(!Array.isArray(distances)||distances.length!==3||distances[0]!==0||!distances.every(Number.isFinite)||distances[1]<=0||distances[2]<=distances[1])throw new RangeError('Invalid LOD distances');
 if(!Number.isFinite(height)||height<=0)throw new RangeError('Invalid tree height');
 const tree=new Tree();
 tree.options.copy(structuredClone(TreePreset[preset]));
 tree.options.seed=seed;
 tree.options.bark.textured=Boolean(barkMaps);
 tree.options.bark.tint=0x806447;
 if(barkMaps)tree.options.bark.maps={...tree.options.bark.maps,...barkMaps};
 tree.options.leaves.map=leafMap??null;
 tree.generateLODs(Tree.defaultLODLevels.map((l,i)=>({...l,distance:distances[i]})));
 const bounds=new Box3().setFromObject(tree);
 const sourceHeight=bounds.getSize(new Vector3()).y;
 tree.scale.setScalar(height/sourceHeight);
 tree.position.y=-bounds.min.y*height/sourceHeight;
 const triangles=tree.lod.levels.map(l=>l.object.children.reduce((n,m)=>n+(m.geometry.index?.count??m.geometry.attributes.position.count)/3,0));
 let disposed=false;
 return {object:tree,triangles,update(t){if(!disposed)tree.update(t)},dispose(){if(disposed)return;disposed=true;tree.removeFromParent();const geometries=new Set(),materials=new Set();tree.traverse(m=>{if(m.isMesh){geometries.add(m.geometry);materials.add(m.material)}});geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());}};
}
export async function loadOakLeafAtlas(){const map=await new TextureLoader().loadAsync(oakLeafAtlasURL);map.colorSpace=SRGBColorSpace;return map;}

// Textures are owned by the caller and may be shared across many trees.
export async function loadOakTextures(){
 const loader=new TextureLoader();
 const [leafMap,color,normal,roughness]=await Promise.all([
  loadOakLeafAtlas(),
  loader.loadAsync(new URL('./assets/vegetation/bark-color.jpg',import.meta.url).href),
  loader.loadAsync(new URL('./assets/vegetation/bark-normal.jpg',import.meta.url).href),
  loader.loadAsync(new URL('./assets/vegetation/bark-roughness.jpg',import.meta.url).href)
 ]);
 color.colorSpace=SRGBColorSpace;
 return {leafMap,barkMaps:{color,normal,roughness},dispose(){[leafMap,color,normal,roughness].forEach(t=>t.dispose())}};
}
