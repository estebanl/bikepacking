import {BufferGeometry,BufferAttribute,Matrix4} from 'three'
import {MeshBVH} from 'three-mesh-bvh'

function tree(positions:Float32Array){
  if(!positions.length)throw Error('Missing geometry')
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',new BufferAttribute(positions,3))
  const bvh=new MeshBVH(geometry)
  geometry.boundsTree=bvh
  return {geometry,bvh}
}

self.onmessage=({data:[a,b]})=>{
  self.postMessage(tree(a).bvh.intersectsGeometry(tree(b).geometry,new Matrix4()))
}
