import test from 'node:test'
import assert from 'node:assert/strict'
import {bagIds,manualRig,packedLoad} from '../src/assignments.ts'
import {toggleItem} from '../src/rigFile.ts'

const rig={load:{Frame:'Half','Down tube':'Bottle'},fitted:'Rear',drop:0,payload:{Half:55,Bottle:500}}
const items=[{id:'a',name:'Food',quantity:3,grams:100,ml:1200},{id:'b',quantity:1,grams:80}]
const front={item:'a',bag:'Half',quantity:2}
const back={item:'a',bag:'Rear',quantity:1}

test('split contents add once to manual payload and move axle loads',()=>{
  const split=packedLoad(rig,items,[front,back,{item:'b',bag:'Half',quantity:1}])
  assert.deepEqual(split.loaded.payload,{Half:335,Rear:100,Bottle:500})
  assert.deepEqual(manualRig(split.loaded,split.assigned),rig)
  assert.equal(split.remaining.get('a'),0)
  assert.equal(split.bags[0].ml,2400)
  assert.equal(split.bags[0].unknown,true)
  const moved=packedLoad(rig,items,[{...back,quantity:3},{item:'b',bag:'Half',quantity:1}])
  assert.equal(moved.result.total,split.result.total)
  assert.ok(moved.result.front<split.result.front)
  const removed={...rig,...toggleItem(rig,'Rear')}
  assert.deepEqual(bagIds(removed),['Half'])
  assert.equal(packedLoad(removed,items,[front]).remaining.get('a'),1)
})

test('invalid allocations cannot overfill quantities or target non-bags',()=>{
  for(const invalid of [{quantity:0},{quantity:1.5},{quantity:-1},{quantity:2},{item:'missing'},
    {bag:'Bottle'},{bag:'Divide'},{bag:'Zip08'}]){
    assert.throws(()=>packedLoad(rig,items,[front,{...back,...invalid}]))
  }
  assert.throws(()=>packedLoad({...rig,payload:{Rear:99999}},items,[back]),/payload limit/)
})
