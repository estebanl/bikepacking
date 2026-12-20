import test from 'node:test'
import assert from 'node:assert/strict'
import {estimate,geometry} from '../src/catalog.ts'
import {loader,node} from '../src/rig.js'
import {readFile} from 'node:fs/promises'
import {Vector3} from 'three'

test('static model uses exported axle positions and conserves empty bike mass',async()=>{
  const data=await readFile('public/blur.glb')
  const bike=(await loader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),'')).scene
  const x=end=>node(bike,'Mount'+end).getWorldPosition(new Vector3()).x*1000
  assert.ok(Math.abs(x('Rear')-geometry.rearX)<.01)
  assert.ok(Math.abs(x('Front')-x('Rear')-geometry.wheelbase)<.01)
  const r=estimate({},null,0)
  assert.deepEqual([r.total,r.front,r.rear,r.capacity,r.usable],[11440,5148,6292,0,0])
})

// PR #3 fit-engine invariants, with independent moments for this frame.
test('hardware and payload contribute once at each horizontal center',()=>{
  const r=estimate({Handlebar:'Roll','Top tube':'Zip08'},'Rear',0,{Roll:3000,Rear:2000})
  const rearOffset=Math.sqrt(435*435-38.5*38.5)
  const moment=3499*(615+rearOffset)+3129*(rearOffset-417)+150*(259+rearOffset)
  assert.ok(Math.abs(r.front-5148-moment/1178)<1e-7)
  assert.equal(r.gear,1778)
  assert.equal(r.cargo,5000)
  assert.equal(r.total,18218)
  assert.equal(r.front+r.rear,r.total)
  assert.equal(r.usable,21.8)
  assert.ok(r.affected.has('Roll'))
})

test('replacement, missing weight, and travel edges preserve the selected configuration',()=>{
  const a=estimate({'Top tube':'Zip08'},null,0)
  const b=estimate({'Top tube':'Zip11'},null,0)
  assert.equal(b.total-a.total,16)
  assert.equal(b.capacity,1.1)
  const r=estimate({'Down tube':'Bottle'},null,0,{Bottle:750})
  assert.deepEqual(r.missing,['Bottle'])
  assert.equal(r.total,12190)
  assert.equal(r.usable,0)
  assert.equal(estimate({'Down tube':'Bottle'},null,0,{Bottle:750},120).total,12310)
  for(let drop=0;drop<=150;drop+=5){
    const loaded=estimate({Frame:'Half'},'Rear',drop)
    assert.equal(loaded.clash,drop>=45)
    assert.equal(loaded.usable,drop>=45?0:21)
    assert.ok(loaded.warnings.some(w=>w.includes('Shock')))
    assert.ok(Math.abs(Math.round(loaded.front)+Math.round(loaded.rear)-loaded.total)<=1)
  }
  assert.equal(estimate({},null,150).clash,false)
})

test('reject invalid mounts, detached payload, negative and nonfinite inputs',()=>{
  for(const load of [{Frame:'Roll'},{wrong:'Zip08'},{Frame:'missing'},{Frame:'Half',Handlebar:'Half'}])
    assert.throws(()=>estimate(load,null,0))
  for(const drop of [-5,1,155,NaN]) assert.throws(()=>estimate({},null,drop))
  for(const p of [{Rear:200},{Zip11:50},{Half:Infinity},{Half:-1},{Half:1.4}])
    assert.throws(()=>estimate({Frame:'Half'},null,0,p))
  assert.throws(()=>estimate({'Down tube':'Bottle'},null,0,{},NaN))
})

test('a shared conflict is counted once and reported on both mounts',()=>{
  const rig=estimate({Frame:'Compact','Down tube':'Bottle'},null,0)
  const shared='Bottle + cage × Compact Frame Bag'
  assert.equal(rig.warnings.filter(w=>w===shared).length,1)
  for(const id of ['Compact','Bottle'])assert.ok(rig.conflicts.get(id).includes(shared))
  const single=estimate({Frame:'Compact'},null,0)
  assert.ok(!single.conflicts.get('Compact').includes(shared))
  assert.ok(!single.conflicts.has('Bottle'))
})
