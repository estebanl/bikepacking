import test from 'node:test'
import assert from 'node:assert/strict'
import {emptyShopping,readShopping,shoppingList,productLink} from '../src/shopping.ts'

test('a shared rack needs one fit kit, with each pannier counted independently',()=>{
  const shopping=emptyShopping()
  shopping.entries={Divide:{status:'Owned',prices:{CAD:'200'}},PanLeft:{prices:{CAD:'79.95'}},PanRight:{prices:{CAD:'79,95'}}}
  const list=shoppingList(['Divide','PanLeft','PanRight'],'blur-m',shopping)
  assert.equal(list.rows.length,4)
  assert.equal(list.needed,3)
  assert.equal(list.unpriced,1)
  assert.equal(list.cents,15990)
  shopping.entries.PanLeft.status='Owned'
  shopping.entries['Divide-hardware-blur-m']={prices:{CAD:'0'}}
  const next=shoppingList(['Divide','PanLeft','PanRight'],'blur-m',shopping)
  assert.equal(next.cents,7995)
  assert.equal(next.unpriced,0)
  assert.equal(shoppingList(['Divide'],'blur-s',shopping).unpriced,1)
})

test('conditional axle stays out of costs until needed, and currency changes never relabel prices',()=>{
  const shopping=emptyShopping()
  shopping.entries.Rear={status:'Owned'}
  const list=()=>shoppingList(['Rear'],'blur-m',shopping)
  assert.equal(list().unresolved,true)
  const axle=shopping.entries['Rear-hardware-blur-m']={status:'Included',prices:{CAD:'23.45'}}
  assert.equal(list().unresolved,false)
  assert.equal(list().needed,0)
  assert.equal(list().cents,0)
  axle.status='Needed'
  assert.equal(list().cents,2345)
  shopping.currency='USD'
  assert.equal(list().unpriced,1)
  assert.equal(list().cents,0)
  assert.equal(shoppingList([],'blur-m',shopping).rows.length,0)
})

test('local shopping data accepts web links and valid prices only',()=>{
  assert.equal(productLink('javascript:alert(1)'),undefined)
  assert.equal(productLink('https://example.org/item'),'https://example.org/item')
  const saved=readShopping({currency:'CAD',entries:{Divide:{status:'Included',prices:{CAD:'-1',USD:'12'}}}})
  assert.deepEqual(saved.entries.Divide,{prices:{USD:'12'}})
})
