import {readFile} from 'node:fs/promises'
import {BufferGeometry,Float32BufferAttribute,Vector3} from 'three'
import {MeshBVH} from 'three-mesh-bvh'
import {loader} from '../src/rig.js'

const decoder=loader()
export async function asset(path){
  const data=await readFile(new URL('../public/'+path+'.glb',import.meta.url))
  const {scene}=await decoder.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),'')
  scene.updateMatrixWorld()
  return scene
}

// Decode packed positions before measuring in a common, metre-scale frame.
export function surface(root,include=()=>true){
  const positions=[],indices=[],point=new Vector3()
  root.traverse(mesh=>{
    if(!mesh.isMesh||!include(mesh.parent.name,mesh))return
    const {index,attributes:{position}}=mesh.geometry
    const base=positions.length/3
    for(let i=0;i<position.count;i++){
      point.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld)
      positions.push(point.x,point.y,point.z)
    }
    for(let i=0;i<(index?.count??position.count);i++)indices.push(base+(index?index.getX(i):i))
  })
  if(!positions.length)return null
  const g=new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute(positions,3))
  g.setIndex(indices)
  g.boundsTree=new MeshBVH(g)
  return g
}
