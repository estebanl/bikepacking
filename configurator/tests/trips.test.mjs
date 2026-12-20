import test from 'node:test'
import assert from 'node:assert/strict'
import {duration,saveTrip} from '../src/trips.ts'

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
