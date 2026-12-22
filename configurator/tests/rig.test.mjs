import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {Box3,Vector3} from 'three'
import {loader,assemble,node} from '../src/rig.js'

const decode = loader()
const [bike,pack] = await Promise.all(['blur','pack'].map(async id=>{
  const data=await readFile('public/'+id+'.glb')
  return (await decode.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),'')).scene
}))
const rig=assemble(bike)
rig.attach(pack,'Rear')
const center=name=>new Box3().setFromObject(node(bike,name),true).getCenter(new Vector3())
test('actual hubs, tire contact and scale match exported datums',()=>{
  for (const end of ['Front','Rear']) {
    assert.ok(center(end+'_Hub').distanceTo(rig.mount(end)) < .0001)
    const wheel=new Box3().setFromObject(node(bike,end+'_Tyre_29x24'),true)
    assert.ok(Math.abs(wheel.min.y)<.0002)
  }
  assert.ok(Math.abs(center('Front_Hub').distanceTo(center('Rear_Hub'))-1.178)<.0002)
})
test('pack aligns to both axle ends and the post after repeated installs',()=>{
  for(const t of [0,.2,1,.5,0,1]){
    rig.install(t)
    assert.equal(node(bike,'Rear_Axle').visible,t<1)
    assert.equal(pack.parent.visible,t>0)
    if(t===1)for(const key of ['Left','Right','Post']){
      assert.ok(node(pack,'Socket'+key).getWorldPosition(new Vector3()).distanceTo(rig.mount(key))<.0001)
    }
  }
})
test('150 mm travel moves the carriage along the post while the mount stays fixed',()=>{
  const at=rig.mount('Post'),base=center('Saddle'),axis=rig.mount('Collar').sub(rig.mount('Seat')).normalize()
  for(const mm of [150,75,0]){
    rig.drop(mm)
    bike.updateMatrixWorld(true)
    assert.ok(center('Saddle').distanceTo(base.clone().addScaledVector(axis,mm/1000))<1e-6)
    assert.ok(rig.mount('Post').distanceTo(at)<1e-6)
  }
})
