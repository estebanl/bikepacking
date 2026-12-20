import test from 'node:test'
import assert from 'node:assert/strict'
import {serialize,deserialize,link,readURL} from '../src/rigFile.ts'
import {estimate} from '../src/catalog.ts'

const base=new URL('https://estebanl.github.io/bikepacking/configurator/?pack&view=Rear')
const full={load:{'Top tube':'Zip11',Handlebar:'Roll',Frame:'Half','Down tube':'Bottle'},
  fitted:'Rear',drop:45,bottleGrams:125,payload:{Zip11:15,Rear:1200,Half:400,Bottle:750}}
const data=JSON.parse(serialize(full))

test('share fragments preserve configuration, exclude private names and strip preview flags',()=>{
  const url=new URL(link({...full,name:'My trip',spin:true},base))
  assert.equal(url.pathname,base.pathname)
  assert.equal(url.search,'')
  assert.ok(!url.href.includes('trip'))
  assert.deepEqual(readURL(url),full)
  assert.deepEqual(readURL(base),{load:{},payload:{},fitted:'Rear',drop:0,bottleGrams:undefined})
})

test('all 540 Blur mount combinations restore with identical weights and warnings',()=>{
  const metrics=r=>estimate(r.load,r.fitted,r.drop,r.payload,r.bottleGrams)
  for(const fitted of [null,'Rear','Divide'])for(const top of [undefined,'Zip08','Zip11'])
  for(const bar of [undefined,'Roll','Pack9','PackQR'])for(const frame of [undefined,'Half','Compact'])
  for(const bottle of [undefined,'Bottle','Short','Raised','ShortRaised']){
    const load={}
    if(top)load['Top tube']=top
    if(frame)load.Frame=frame
    if(bar)load.Handlebar=bar
    if(bottle)load['Down tube']=bottle
    const rig={fitted,load,drop:150,payload:Object.fromEntries(Object.values(load).map(id=>[id,50]))}
    assert.deepEqual(metrics(readURL(new URL(link(rig,base)))),metrics(rig))
  }
})

test('reject unsupported or malformed snapshots before applying any fields',()=>{
  for(const change of [{bike:'old'},{size:'XXS'},{rear:'old'},{v:2},{drop:155},{drop:'0'},
    {load:{Frame:'Zip11'}},{load:{Handlebar:'retired'}},{load:{unknown:'Half'}},
    {payload:{Bottle:-1}},{payload:{Zip08:50}},{payload:null},{payload:[]},
    {load:[]},{bottleGrams:null},{extra:true}]){
    assert.throws(()=>deserialize(JSON.stringify({...data,...change})))
  }
  for(const bad of ['#rig=%ZZ','#rig={','#rig=[]','#rig=','#rig='+('x'.repeat(3000))]){
    assert.throws(()=>readURL(new URL(bad,base)))
  }
})

test('Blur finishes survive sharing, while unknown and incompatible colours are rejected',()=>{
  const rig={...full,paint:'spring'}
  assert.deepEqual(readURL(new URL(link(rig,base))),rig)
  assert.throws(()=>deserialize(serialize({...full,paint:'unknown'})))
  assert.throws(()=>deserialize(serialize({...rig,model:'stigmata-m',load:{},payload:{},drop:0})))
})

test('Divide payload and rear identifier survive shared links',()=>{
  const rig={...full,fitted:'Divide',payload:{Divide:1500}}
  assert.equal(JSON.parse(serialize(rig)).rear,'old-man-mountain-divide')
  assert.deepEqual(readURL(new URL(link(rig,base))),rig)
  assert.throws(()=>deserialize(serialize({...full,fitted:'Divide'})))
  assert.equal(readURL(new URL('?divide',base)).fitted,'Divide')
})
