import test from 'node:test'
import assert from 'node:assert/strict'
import {Box3,Matrix4,Vector3} from 'three'
import {asset,surface} from '../art/surface.mjs'
import {frameBag} from '../src/frameBag.ts'
import {placement,release} from '../src/arkel.ts'
import {models,fit} from '../src/catalog.ts'

for(const model of models)test('Independent Arkel placement and contacts on '+model,async()=>{
  const prefix=model==='blur-m'?'':model+'/'
  const bike=await asset(prefix?prefix+'bike':'blur')
  const gear=await asset(prefix+'gear')
  const bb=bike.getObjectByName('MountBB').getWorldPosition(new Vector3())
  const {centers,contacts}=fit[model]
  const targets={
    Frame:surface(bike,n=>n.endsWith('front_triangle')),
    Shock:surface(bike,n=>/shock|rocker_link|link_sockets|link_washers|pivot_hardware|sidluxe/i.test(n)),
    Fork:surface(bike,n=>/fork|carbon_blade|steerer/i.test(n)),
    'Front tire':surface(bike,n=>n.startsWith('Front_Tyre')),
    Latch:surface(bike,n=>n==='Glovebox_Latch')
  }
  for(const key of ['Bottle','Short','Raised','ShortRaised','Zip08','Zip11'])targets[key]=surface(gear.getObjectByName(key))
  for(const id of ['Arkel25','Arkel4','Arkel5']){
    const shell=await asset(release+'/'+id)
    const bag=frameBag(shell,model,id,bb)
    bag.updateMatrixWorld()
    const legacy=gear.getObjectByName(id)
    const bounds=o=>new Box3().setFromObject(o,true)
    const a=bounds(shell),b=bounds(legacy)
    for(const key of ['min','max'])for(const axis of ['x','z'])
      assert.ok(Math.abs(a[key][axis]-b[key][axis])<.001,id+' '+key+axis)
    assert.ok(Math.abs(a.min.y-b.min.y)<.001)
    assert.ok(Math.abs(placement(model,id).x-centers[id])<=1)
    const full=surface(bag)
    const free=surface(bag,(_,mesh)=>!['Frame_band','V_mount'].includes(mesh.name))
    for(const [key,target] of Object.entries(targets)){
      const shape=key==='Frame'?free:full
      const hit=!!target && shape.boundsTree.intersectsGeometry(target,new Matrix4())
      const expected=contacts[id].includes(key)||!!contacts[key]?.includes(id)
      assert.equal(hit,expected,id+' '+key)
    }
  }
})
