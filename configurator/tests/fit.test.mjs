import {readFileSync} from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {estimate,evaluateFit,fit,massAndBalance,models,validateRig,MountError} from '../src/catalog.ts'
import {checkPair,readPair,pairKey} from '../src/pairs.ts'
import {serialize,deserialize} from '../src/rigFile.ts'
import baseline from './catalog-baseline.json' with {type:'json'}

test('generated shell defaults and selected bottle pairs reproduce phase one',()=>{
  for(const model of models){
    const folder=model==='blur-m'?'src/':'src/fit/'+model+'/'
    const read=name=>JSON.parse(readFileSync(folder+name+'.json'))
    const report=fit[model]
    for(const [Frame,expected] of Object.entries(baseline[model].frames)){
      assert.deepEqual(report.contacts[Frame],read('contacts')[Frame])
      assert.equal(report.centers[Frame],read('centers')[Frame])
      const load={Frame,'Down tube':'Bottle'}
      const ids=validateRig(load,null,0,{Bottle:750},100,model)
      const mass=massAndBalance(ids,load,0,{Bottle:750},100,model)
      const result=evaluateFit(ids,load,null,0,model,
        ()=>report.contacts.Bottle.includes(Frame)?'overlap':'clear')
      assert.deepEqual({front:+mass.front.toFixed(3),total:mass.total,affected:[...result.affected],
        warnings:result.warnings},expected)
    }
  }
})

test('metadata blocks unsupported bars but restores a rig without fit geometry',()=>{
  assert.throws(()=>validateRig({Handlebar:'Roll'},null,0,{},undefined,'solo-m'),MountError)
  const rig={model:'solo-m',load:{Frame:'Compact'},drop:0,payload:{},fitted:null}
  const {contacts,centers}=fit['solo-m']
  const hits=contacts.Compact,x=centers.Compact
  try{
    delete contacts.Compact
    delete centers.Compact
    assert.equal(serialize(deserialize(serialize(rig))),serialize(rig))
    const result=estimate(rig.load,null,0,{},undefined,rig.model)
    assert.equal(result.unresolved.get('Compact'),'unknown')
    assert.equal(result.provisional,true)
    assert.equal(result.balanceKnown,false)
    assert.equal(result.usable,0)
  }finally{contacts.Compact=hits;centers.Compact=x}
})

test('late worker messages are scoped to geometry, selection and travel',async()=>{
  const load={Frame:'Arkel25','Down tube':'Bottle'}
  const ids=Object.values(load)
  const check=model=>evaluateFit(ids,load,null,0,model)
  const key=model=>pairKey(model,'Arkel25','Bottle',0)
  const old=key('solo-s'),current=key('solo-m')
  assert.notEqual(old,pairKey('solo-s','Arkel25','Bottle',5))
  assert.notEqual(old,pairKey('solo-s','Arkel25','Short',0))
  let finish
  const delayed=new Promise(resolve=>{finish=resolve})
  checkPair(old,()=>delayed)
  checkPair(current,async()=>false)
  const pending=check('solo-m')
  assert.equal(pending.unresolved.get('Bottle'),'pending')
  assert.equal(pending.usable+pending.usableWater,0)
  await new Promise(setImmediate)
  finish(true)
  await new Promise(setImmediate)
  assert.equal(readPair(current),'clear')
  assert.equal(check('solo-m').usable,2.5)
  const result=check('solo-s')
  assert.equal(result.usableWater+result.usable,0)
  assert.equal(result.conflicts.get('Bottle')[0],result.conflicts.get('Arkel25').at(-1))
  checkPair(key('solo-l'),async()=>{throw Error('missing mesh')})
  await new Promise(setImmediate)
  assert.equal(check('solo-l').unresolved.get('Arkel25'),'unknown')
})
