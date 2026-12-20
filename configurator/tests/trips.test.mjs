import test from 'node:test'
import assert from 'node:assert/strict'
import {departure} from '../src/departure.ts'
import {duration,saveChecked,saveTrip} from '../src/trips.ts'

test('duration includes both riding dates across leap days, DST and year boundaries',()=>{
  assert.equal(duration('2028-02-28','2028-03-01'),3)
  assert.equal(duration('2027-03-13','2027-03-15'),3)
  assert.equal(duration('2027-12-31','2028-01-01'),2)
  assert.equal(duration('2027-12-31','2027-12-31'),1)
})

test('invalid dates and blank names fail before storage',()=>{
  const fields={name:'Ride',terrain:'',conditions:'',start:'2027-03-01',end:'2027-02-28'}
  const save=changes=>saveTrip({...fields,...changes},{},{},'example')
  assert.throws(()=>save({}),/End date/)
  assert.throws(()=>save({start:'2027-02-29'}),/both trip dates/)
  assert.throws(()=>save({name:'  '}),/trip name/)
})

test('legacy trip payload stays manual across assignment saves and malformed plans are isolated',async()=>{
  const {loadTrips}=await import('../src/trips.ts')
  const {packedLoad}=await import('../src/assignments.ts')
  const {serialize}=await import('../src/rigFile.ts')
  const key='bikepacking:trip:old'
  const rig={load:{Frame:'Half'},fitted:null,drop:0,payload:{Half:125}}
  const legacy={v:1,name:'Lake',start:'2028-05-01',end:'2028-05-02',terrain:'',conditions:'',
    rig:serialize(rig),packing:[{id:'food',name:'Oats',category:'Food',quantity:2,grams:80}]}
  const storage={[key]:JSON.stringify(legacy),getItem(k){return this[k]},setItem(k,v){this[k]=v}}
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage})
  try{
    const [old]=loadTrips().trips
    assert.deepEqual(old.assignments,[])
    assert.deepEqual(old.checked,[])
    const loose=departure(old).find(g=>g.title==='Unassigned').tasks[0]
    saveChecked(old.id,[loose.key])
    assert.deepEqual(loadTrips().trips[0].checked,[loose.key])
    saveTrip({...old,name:'Lake tour'},old.rig,old.shopping,old.id,old.packing,[],[loose.key])
    assert.deepEqual(loadTrips().trips[0].checked,[loose.key])
    assert.equal(old.rig.payload.Half,125)
    const assignments=[{item:'food',bag:'Half',quantity:2}]
    saveTrip(old,old.rig,old.shopping,old.id,old.packing,assignments,[loose.key])
    storage[key+'-bad']=JSON.stringify({...legacy,assignments:[...assignments,...assignments]})
    const {trips:[saved],unreadable}=loadTrips()
    assert.equal(unreadable,1)
    assert.deepEqual(saved.checked,[])
    storage.setItem=()=>{throw Error()}
    assert.throws(()=>saveChecked(old.id,[loose.key]),/Checklist not saved/)
    assert.deepEqual(loadTrips().trips[0].checked,[])
    assert.equal(saved.rig.payload.Half,125)
    assert.equal(packedLoad(saved.rig,saved.packing,saved.assignments).result.cargo,285)
  }finally{
    if(original)Object.defineProperty(globalThis,'localStorage',original)
    else delete globalThis.localStorage
  }
})
