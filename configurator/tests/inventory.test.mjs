import test from 'node:test'
import assert from 'node:assert/strict'
import {readItems,totals} from '../src/inventory.ts'

const oats={id:'a',name:' Oats ',category:' Food ',quantity:3,grams:80,ml:125}

test('packing totals multiply each unit and propagate missing volumes',()=>{
  const [item]=readItems([oats])
  assert.equal(item.name,'Oats')
  assert.equal(item.category,'Food')
  assert.deepEqual(totals([item]),{quantity:3,grams:240,ml:375})
  assert.deepEqual(totals([item,{quantity:2,grams:15}]),{quantity:5,grams:270,ml:undefined})
})

test('reject malformed inventory and unsafe totals before saving or loading',()=>{
  for(const key of ['quantity','grams','ml']){
    for(const value of [0,-1,0.5,NaN,Infinity,'1',null,Number.MAX_SAFE_INTEGER]){
      assert.throws(()=>readItems([{...oats,[key]:value}]))
    }
  }
  for(const key of ['name','category'])assert.throws(()=>readItems([{...oats,[key]:' '}]))
  assert.throws(()=>readItems([oats,oats]))
})
