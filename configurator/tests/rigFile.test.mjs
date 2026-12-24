import test from 'node:test'
import assert from 'node:assert/strict'
import {serialize,deserialize,link,readURL,toggleItem,changeBike,removalPreview} from '../src/rigFile.ts'
import {estimate,catalog,items,unavailableReason} from '../src/catalog.ts'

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

test('all available Blur M main mount combinations restore with identical weights and warnings',()=>{
  const metrics=r=>estimate(r.load,r.fitted,r.drop,r.payload,r.bottleGrams)
  const choices=mount=>[undefined,...items.filter(id=>catalog[id].mount===mount&&!unavailableReason('blur-m',id))]
  for(const fitted of [null,'Rear','Divide'])for(const top of choices('Top tube'))
  for(const bar of choices('Handlebar'))for(const frame of choices('Frame'))
  for(const bottle of choices('Down tube')){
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

test('Divide bags restore side-specific contents and leave with the rack',()=>{
  const legacy=readURL(new URL('?divide',base))
  assert.deepEqual(legacy.load,{})
  const rig={...legacy,load:{'Rack top':'RackTop','Left rail':'PanLeft','Right rail':'PanRight',Frame:'Compact'},
    payload:{Divide:80,RackTop:250,PanLeft:500,PanRight:320,Compact:100}}
  assert.deepEqual(readURL(new URL(link(rig,base))),rig)
  const r=estimate(rig.load,rig.fitted,0,rig.payload)
  assert.equal(r.gear,960+420+510*2+140)
  assert.equal(r.cargo,1250)
  assert.equal(r.capacity,26)
  assert.equal(r.usable,25)
  const one=toggleItem(rig,'PanLeft')
  assert.deepEqual(one.payload,{Divide:80,RackTop:250,PanRight:320,Compact:100})
  assert.equal(one.load['Right rail'],'PanRight')
  for(const id of ['Rear','Divide','SeatBag']){
    const next=toggleItem(rig,id)
    assert.deepEqual(next.payload,{Compact:100})
    assert.deepEqual(next.load,id==='SeatBag'?{Frame:'Compact',Saddle:id}:{Frame:'Compact'})
    assert.equal(next.fitted,id==='Rear'?'Rear':null)
  }
  for(const fitted of [null,'Rear'])assert.throws(()=>deserialize(serialize({...rig,fitted})))
  for(const load of [{'Left rail':'PanRight'},{Saddle:'SeatBag'}])
    assert.throws(()=>deserialize(serialize({...legacy,load})))
})

test('seat bag follows sampled tire overlap and resets travel on fixed posts',()=>{
  const rig={load:{Saddle:'SeatBag'},payload:{SeatBag:600},drop:150,fitted:null}
  for(const [model,threshold] of [['blur-s',90],['blur-m',90],['blur-l',125],['blur-xl',Infinity]]){
    let previous=0
    for(let drop=0;drop<=150;drop+=5){
      const r=estimate(rig.load,null,drop,rig.payload,undefined,model)
      assert.equal(r.usable,drop>=threshold?0:6)
      assert.equal(r.warnings.includes('Saddle bag × Rear tire'),drop>=threshold)
      assert.equal(r.gear+r.cargo,950)
      assert.ok(r.front>previous)
      previous=r.front
    }
  }
  const fixed={...rig,...changeBike(rig,'solo-xs')}
  assert.equal(fixed.drop,0)
  assert.deepEqual(deserialize(serialize(fixed)).payload,rig.payload)
  assert.throws(()=>deserialize(serialize({...fixed,drop:5})))
  assert.deepEqual(toggleItem(rig,'Divide').payload,{})
})

test('rack and bar requirements agree on install, restore and bike change',()=>{
  const rig={load:{'Left rail':'PanLeft','Right rail':'PanRight',Handlebar:'Roll'},
    fitted:'Divide',drop:0,payload:{PanLeft:150,PanRight:400,Roll:200}}
  assert.equal(estimate(rig.load,rig.fitted,0,rig.payload).gear,960+510*2+499)
  assert.equal(removalPreview(rig,'Rear'),
    'Old Man Mountain Divide, Left pannier + 150 g cargo, Right pannier + 400 g cargo')
  assert.equal(removalPreview(rig,'PackQR'),'Tailfin Bar Cage + Dry Bag + 200 g cargo')
  assert.deepEqual(toggleItem(rig,'Rear').payload,{Roll:200})
  const gravel={...rig,...changeBike(rig,'solo-xs')}
  assert.deepEqual(gravel.payload,{PanLeft:150,PanRight:400})
  assert.deepEqual(deserialize(serialize(gravel)).load,gravel.load)
  assert.throws(()=>toggleItem(gravel,'Roll'),/448 mm.*382 mm/)
  assert.throws(()=>deserialize(serialize({...rig,model:'solo-xs'})),/448 mm.*382 mm/)
  assert.throws(()=>toggleItem(full,'PanLeft'),/Install Divide first.*no rack deck/)
  assert.throws(()=>deserialize(serialize({...rig,fitted:'Rear'})),/Install Divide first.*no rack deck/)
})

test('bare cages retain independent positions, weights and host requirements',()=>{
  let rig={model:'solo-m',load:{},fitted:'Rear',drop:0,payload:{}}
  const install=id=>{rig={...rig,...toggleItem(rig,id)}}
  const weight=()=>estimate(rig.load,rig.fitted,0,rig.payload,rig.bottleGrams,rig.model)
  install('CargoArchLeftSmall')
  install('CargoArchRightSmall')
  assert.equal(weight().gear,1129+114)
  install('CargoArchRightLarge')
  assert.equal(weight().gear,1129+136)
  install('CargoArchLeftLarge')
  assert.equal(weight().gear,1129+158)
  install('CargoForkLeftLarge')
  install('CargoForkRightLarge')
  install('Bottle')
  rig.bottleGrams=120
  install('CargoDownSmall')
  assert.equal(rig.bottleGrams,undefined)
  assert.deepEqual(rig.payload,{})
  assert.equal(weight().water,0)
  assert.equal(weight().capacity,21)
  assert.equal(weight().gear,1129+373)
  assert.equal(weight().balanceKnown,true)
  rig.payload={CargoArchLeftLarge:200,CargoForkRightLarge:300}
  assert.equal(weight().cargo,500)
  assert.deepEqual(deserialize(serialize(rig)).load,rig.load)
  const blur=changeBike(rig,'blur-m')
  assert.deepEqual(blur.payload,{CargoArchLeftLarge:200})
  assert.match(blur.notice,/fork/)
  install('Divide')
  assert.deepEqual(rig.payload,{CargoForkRightLarge:300})
  assert.throws(()=>install('CargoArchRightLarge'),/AeroPack/)
  install('Bottle')
  assert.equal(weight().water,.75)
  assert.equal(rig.payload.Bottle,750)
})

test('a Downtube Pack sits under the tube alongside a bottle and counts as storage',()=>{
  let rig={model:'solo-m',load:{},fitted:null,drop:0,payload:{}}
  const install=id=>{rig={...rig,...toggleItem(rig,id)}}
  install('Bottle')
  rig.bottleGrams=120
  install('DownPack17')
  assert.deepEqual(rig.load,{'Down tube':'Bottle','Under down tube':'DownPack17'})
  assert.equal(rig.bottleGrams,120)
  rig.payload.DownPack17=900
  const r=estimate(rig.load,null,0,rig.payload,rig.bottleGrams,rig.model)
  assert.equal(r.water,.75)
  assert.equal(r.usable,1.7)
  assert.equal(r.gear,330)
  assert.deepEqual(r.warnings,[])
  assert.deepEqual(deserialize(serialize(rig)),rig)
  // Both sizes share the mount. Swapping drops the old contents.
  install('DownPack30')
  assert.deepEqual(rig.payload,{Bottle:750})
  const blur=estimate({'Under down tube':'DownPack17'},null,0,{},undefined,'blur-m')
  assert.equal(blur.usable,0)
  assert.deepEqual(blur.warnings,['Downtube Pack × Front tire under fork compression'])
})
