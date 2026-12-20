import {readFile,writeFile} from 'node:fs/promises'
import {BufferGeometry,Float32BufferAttribute,Matrix4,Vector3} from 'three'
import {MeshBVH} from 'three-mesh-bvh'
import {loader} from '../src/rig.js'
import {obstacles} from '../src/clearance.js'
import bikes from '../src/bikes.json' with {type:'json'}

const decoder=loader()
async function asset(path){
  const data=await readFile(new URL('../public/'+path+'.glb',import.meta.url))
  const {scene}=await decoder.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),'')
  scene.updateMatrixWorld()
  return scene
}

// Decode packed positions before measuring in a common, metre-scale frame.
function surface(root,include=()=>true){
  const positions=[],indices=[],point=new Vector3()
  root.traverse(mesh=>{
    if(!mesh.isMesh||!include(mesh.parent.name))return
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

const identity=new Matrix4()
const report={}
for(const model of Object.keys(bikes)){
  const prefix=model==='blur-m'?'':model+'/'
  const bike=await asset(prefix?prefix+'bike':'blur')
  const gear=await asset(prefix+'gear')
  const targets=Object.entries(obstacles).map(([label,re])=>[label,surface(bike,name=>re.test(name))])
  const checks=report[model]={}
  const hoods=targets.find(([label])=>label==='Hoods')[1]
  if(hoods){
    const p=hoods.attributes.position
    let left=-Infinity,right=Infinity
    for(let i=0;i<p.count;i++){
      const z=p.getZ(i)
      if(z<0)left=Math.max(left,z)
      else right=Math.min(right,z)
    }
    if(Number.isFinite(right-left))checks.hoodWidth=Math.round(1000*(right-left))
  }
  for(const id of ['Roll','Pack9','PackQR']){
    const pack=gear.getObjectByName(id)
    if(!pack)continue
    const full=surface(pack)
    // Only exclude the bar interface when checking against the bar itself.
    const free=surface(pack,name=>!/^(Split_clamp|Cage_arm|Bar_strap|Foam_spacer|Bar_Lock_loop|Bar_Lock_arm)/.test(name))
    const gaps=checks[id]={}
    for(const [label,target] of targets){
      const bag=label==='Bars'?free:full
      if(!bag||!target)continue
      const {distance}=bag.boundsTree.closestPointToGeometry(target,identity,{},null,1e-9)
      gaps[label]=distance===0?'interference':Math.round(distance*1000)
    }
  }
  console.log(model,checks)
}
await writeFile(new URL('../src/clearance.json',import.meta.url),JSON.stringify(report,null,2)+'\n')
