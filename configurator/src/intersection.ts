import {Mesh,Vector3,type Object3D} from 'three'

// Copy only the selected surfaces. Never transfer buffers owned by the renderer.
function triangles(root:Object3D){
  root.updateWorldMatrix(true,true)
  const values:number[]=[]
  const point=new Vector3()
  root.traverse(mesh=>{
    if(!(mesh instanceof Mesh))return
    const {index,attributes:{position}}=mesh.geometry
    for(let i=0;i<(index?.count??position.count);i++){
      point.fromBufferAttribute(position,index?index.getX(i):i).applyMatrix4(mesh.matrixWorld)
      values.push(point.x,point.y,point.z)
    }
  })
  return new Float32Array(values)
}

export function intersects(a:Object3D,b:Object3D){
  return new Promise<boolean>((resolve,reject)=>{
    const left=triangles(a),right=triangles(b)
    const worker=new Worker(new URL('./fitWorker.ts',import.meta.url),{type:'module'})
    const timer=setTimeout(fail,15000)
    function stop(){clearTimeout(timer);worker.terminate()}
    function fail(){stop();reject(Error('Fit unavailable'))}
    worker.onerror=worker.onmessageerror=fail
    worker.onmessage=({data})=>{
      stop()
      if(typeof data==='boolean')resolve(data)
      else fail()
    }
    try{worker.postMessage([left,right],[left.buffer,right.buffer])}catch{fail()}
  })
}
