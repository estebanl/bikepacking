import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {Box3,Vector3} from 'three'
import {assemble,loader,node} from '../src/rig.js'
import {registry,isGravel,bikes,fit,estimate,models,clearance,unavailableReason} from '../src/catalog.ts'
import {serialize,deserialize,changeBike} from '../src/rigFile.ts'

const decode=loader()
async function asset(path){
  const data=await readFile('public/'+path+'.glb')
  return (await decode.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),'')).scene
}
const near=(a,b,t=.2)=>assert.ok(Math.abs(a-b)<t,a+' vs '+b)
const center=object=>new Box3().setFromObject(object,true).getCenter(new Vector3())
for(const model of models)test(model+' exported chassis, mounting points, travel and rig links',async()=>{
  const b=bikes[model], gravel=isGravel(model), solo=model.startsWith('solo-')
  const path=model==='blur-m'?'':model+'/'
  const [bike,pack,divide]=await Promise.all([path?'bike':'blur','pack','divide'].map(id=>asset(path+id)))
  const rig=assemble(bike,b.wheelbase,gravel)
  rig.attach(pack,'Rear')
  rig.attach(divide,'Divide')
  for(const id of fit[model].supported){
    const {url,anchor}=fit[model].models[id]
    const part=await asset(url.slice(0,-4))
    assert.ok(node(part,id))
    if(!anchor&&!url.startsWith('arkel-v1/'))rig.attach(part,registry[id].attachment.mount)
  }
  const gear=bike
  const bb=rig.mount('BB'),head=rig.mount('Head')
  near(bb.y*1000,b.height)
  near((head.x-bb.x)*1000,b.reach)
  near((head.y-bb.y)*1000,b.stack)
  near(bb.distanceTo(rig.mount('Collar'))*1000,b.seat)
  near(bb.distanceTo(rig.rear)*1000,b.rear)
  near((rig.front.x-rig.rear.x)*1000,b.wheelbase)
  for(const end of ['Front','Rear']){
    const hub=center(node(bike,end+'_Hub'))
    const bounds=new Box3().setFromObject(node(bike,end+(solo?'_Tyre_700x38':gravel?'_Tyre_700x45':'_Tyre_29x24')),true)
    near(hub.distanceTo(rig.mount(end))*1000,0)
    near(bounds.min.y*1000,0)
    near(bounds.max.y*1000,2*(b.height+b.drop),1)
    near((bounds.max.z-bounds.min.z)*1000,solo?38:gravel?45:61,2)
  }
  if(solo){
    assert.equal(node(bike,'Solo_Alloy_front_triangle').children[0].material.name,'Red Red Wine')
    assert.equal(node(bike,'Solo_wordmark').children[0].material.name,'Highway to Hell')
  }
  rig.install(1,'Divide')
  assert.ok(divide.parent.visible&&!pack.parent.visible&&!node(bike,'Rear_Axle').visible)
  near(node(divide,'DivideSocket').getWorldPosition(new Vector3()).distanceTo(rig.rear)*1000,0)
  const deck=center(node(divide,'Deck'))
  for(const [id,side] of [['PanLeft',-1],['PanRight',1]]){
    const bag=center(node(gear,id))
    assert.ok(bag.z*side>.14)
    near(bag.x,deck.x-.014,.002)
  }
  near(center(node(gear,'RackTop')).x,deck.x,.001)
  const seatBag=node(gear,'SeatBag')
  const offset=center(seatBag).sub(rig.mount('Seat'))
  const start=center(seatBag)
  rig.drop(gravel?0:150)
  bike.updateMatrixWorld(true)
  const seatLoad=drop=>estimate({Saddle:'SeatBag'},null,drop,{SeatBag:600},undefined,model)
  const shift=(center(seatBag).x-start.x)*1000
  near(seatLoad(gravel?0:150).front-seatLoad(0).front,950*shift/b.wheelbase,.01)
  near(center(seatBag).sub(rig.mount('Seat')).distanceTo(offset),0,.0001)
  rig.drop(0)
  const rack=estimate({},'Divide',gravel?0:150,{Divide:1700},undefined,model)
  assert.deepEqual([rack.gear,rack.total,rack.capacity,rack.warnings],[960,b.grams+2660,0,[]])
  near(rack.front,b.grams*.45+2660*(deck.x-rig.rear.x)*1000/b.wheelbase,2)
  rig.install(1)
  assert.ok(!divide.parent.visible&&pack.parent.visible)
  for(const key of ['Post','Left','Right','Rear']){
    near(node(pack,'Socket'+key).getWorldPosition(new Vector3()).distanceTo(rig.mount(key))*1000,0)
  }
  const deckBag=node(gear,'RackTop')
  const relative=center(deckBag).sub(center(node(divide,'Deck')))
  rig.install(.4,'Divide')
  bike.updateMatrixWorld(true)
  near(center(deckBag).sub(center(node(divide,'Deck'))).distanceTo(relative),0,.0001)
  const valve=id=>center(node(gear,id).children.find(c=>c.name.startsWith('Valve')))
  for(const [standard,raised] of [['Bottle','Raised'],['Short','ShortRaised']]){
    const shift=valve(raised).sub(valve(standard))
    near(shift.length()*1000,35)
    near(shift.x*1000,fit[model].centers[raised]-fit[model].centers[standard],1)
  }
  near(valve('Bottle').distanceTo(valve('Short'))*1000,58.3,.5)
  const roll=gear.getObjectByName('Roll')
  const barRig={model,load:{Handlebar:'Roll'},payload:{Roll:250},drop:0,fitted:null}
  if(gravel){
    assert.equal(roll,undefined)
    assert.equal(fit[model].centers.Roll,undefined)
    assert.throws(()=>deserialize(serialize(barRig)),/Unavailable gear/)
  }else{
    const bar=rig.mount('Bar')
    const clamps=roll.children.filter(c=>c.name.startsWith('Split_clamp')).map(center).sort((a,b)=>a.z-b.z)
    assert.equal(clamps.length,2)
    for(const [i,clamp] of clamps.entries()){
      near(clamp.distanceTo(bar.clone().setZ(bar.z+(i?0.036:-0.036)))*1000,0)
    }
    const size=new Box3().setFromObject(roll,true).getSize(new Vector3())
    near(size.z*1000,448,3)
    near(fit[model].centers.Roll,(bar.x-bb.x)*1000+123,0.6)
    assert.deepEqual(fit[model].contacts.Roll,['Brake hose'])
    const saved=deserialize(serialize(barRig))
    assert.deepEqual(saved.load,barRig.load)
    assert.deepEqual(saved.payload,barRig.payload)
  }
  for(const [id,width,height,depth,offset,grams,litres] of [
    ['Pack9',400,160,160,115,375,9],
    ['PackQR',320,220,240,132,530,11]
  ]){
    const packed={model,load:{Handlebar:id},payload:{[id]:250},drop:0,fitted:null}
    if(id==='Pack9'&&gravel&&b.bar!==460){
      assert.equal(gear.getObjectByName(id),undefined)
      assert.equal(fit[model].centers[id],undefined)
      assert.throws(()=>deserialize(serialize(packed)),/410 mm/)
      assert.deepEqual(changeBike(packed,model).payload,{})
      continue
    }
    const part=node(gear,id)
    const size=new Box3().setFromObject(part,true).getSize(new Vector3())
    near(size.z*1000,width,1)
    near(size.y*1000,height,2)
    // The 9 L depth excludes spacers. QR includes its adapter.
    const body=id==='Pack9'?node(part,'Double_roll'):part
    near(new Box3().setFromObject(body,true).getSize(new Vector3()).x*1000,depth,2)
    near(fit[model].centers[id],(rig.mount('Bar').x-bb.x)*1000+offset,.6)
    assert.deepEqual(fit[model].contacts[id],gravel?[]:['Brake hose'])
    const saved=deserialize(serialize(packed))
    assert.deepEqual(saved.payload,packed.payload)
    assert.deepEqual(saved.load,packed.load)
    assert.equal(saved.model??'blur-m',model)
    const result=estimate(saved.load,null,0,saved.payload,undefined,model)
    assert.equal(result.gear,grams)
    assert.equal(result.total,b.grams+grams+250)
    assert.equal(result.capacity,litres)
    assert.equal(result.usable,gravel?litres:0)
  }
  const drop=gravel?0:150
  const r={load:{Frame:'Half','Top tube':'Zip08','Down tube':'Bottle'},payload:{Half:600,Rear:500},fitted:'Rear',model,drop}
  const parsed=deserialize(serialize(r))
  assert.equal(parsed.model??'blur-m',model)
  const result=estimate(parsed.load,parsed.fitted,parsed.drop,parsed.payload,parsed.bottleGrams,model)
  assert.equal(result.clash,!gravel)
  assert.equal(result.warnings.some(w=>w.includes('Shock')),!gravel)
  assert.equal(result.warnings.some(w=>w.includes('Bottle + cage × Tailfin Half')),model==='blur-s')
  assert.equal(result.total,b.grams+248+150+1129+1100)
  near(result.front+result.rear,result.total)
})

test('bike changes preserve compatible contents and remove only unsupported options',()=>{
  const from={load:{Frame:'Half',Handlebar:'Roll'},payload:{Half:100,Roll:50},drop:120,fitted:'Rear'}
  const gravel=changeBike(from,'stigmata-m')
  assert.deepEqual(gravel.load,{Frame:'Half'})
  assert.deepEqual(gravel.payload,{Half:100})
  assert.match(gravel.notice,/Bar Cage/)
  assert.equal(gravel.drop,0)
  assert.equal(changeBike(from,'blur-xl').drop,120)
  assert.throws(()=>deserialize(serialize({...from,model:'stigmata-m',drop:0})))
  assert.throws(()=>deserialize(serialize({...from,...gravel,drop:5})))
})

test('clearance covers each exported handlebar assembly and excludes bar mounts',()=>{
  for(const model of models){
    for(const id of ['Roll','Pack9','PackQR']){
      const {gaps}=clearance(model,id)
      if(!fit[model].contacts[id]){
        assert.equal(gaps,undefined)
        continue
      }
      const gravel=isGravel(model)
      for(const key of ['Bars','Levers','Front tire',gravel?'Hoods':'Grips'])
        assert.ok(gaps[key]>0,model+' '+id+' '+key)
      assert.equal(gaps[gravel?'Grips':'Hoods'],undefined)
      if(gravel)assert.ok(gaps['Brake hose']>0)
      else assert.equal(gaps['Brake hose'],'interference')
      const {warnings}=estimate({Handlebar:id},null,0,{},undefined,model)
      assert.equal(warnings.length,gravel?0:1)
    }
  }
})

test('hood obstruction, packing allowance and narrower roll surface gaps are distinct',()=>{
  assert.equal(clearance('solo-xs').hoodWidth,382)
  assert.match(unavailableReason('solo-xs','Roll'),/448 mm.*382 mm/)
  assert.match(unavailableReason('solo-m','Pack9'),/410 mm.*402 mm/)
  assert.equal(clearance('solo-xs','PackQR').gaps['Front tire'],4)
  assert.equal(clearance('solo-l','Pack9').gaps.Hoods,16)
  assert.equal(clearance('solo-l','PackQR').gaps.Hoods,58)
  assert.equal(clearance('blur-m','PackQR').gaps.Grips,143)
  assert.equal(clearance('missing','PackQR').gaps,undefined)
})

test('frame bag and bottle checks follow size, cage position and installed gear',()=>{
  const setup=(model,Frame,bottle,ml)=>estimate({Frame,'Down tube':bottle},null,0,{[bottle]:ml},120,model)
  const small=setup('blur-s','Half','Bottle',750)
  assert.ok(small.warnings.includes('Bottle + cage × Tailfin Half Frame Bag'))
  assert.deepEqual([small.capacity,small.usable,small.water,small.usableWater],[2.3,0,.75,0])
  const short=setup('blur-s','Half','Short',500)
  assert.deepEqual(short.warnings.filter(w=>w.startsWith('Bottle')),['Bottle + cage × Latch'])
  assert.equal(small.total-short.total,250)
  const standard=setup('blur-m','Half','Bottle',750)
  const raised=setup('blur-m','Half','Raised',750)
  assert.deepEqual(standard.warnings.filter(w=>w.startsWith('Bottle')),['Bottle + cage × Latch'])
  assert.ok(raised.warnings.includes('Bottle + cage × Shock'))
  assert.ok(raised.warnings.includes('Bottle + cage × Tailfin Half Frame Bag'))
  assert.equal(raised.total,standard.total)
  assert.ok(raised.front>standard.front)
  const xs=setup('solo-xs','Half','ShortRaised',500)
  assert.deepEqual(xs.warnings,['Half Frame Bag × Frame'])
  assert.deepEqual([xs.usable,xs.usableWater],[0,.5])
  const compact=setup('solo-xs','Compact','ShortRaised',500)
  assert.deepEqual(compact.warnings,[])
  assert.deepEqual([compact.capacity,compact.usable,compact.water,compact.usableWater],[1,1,.5,.5])
  assert.equal(compact.total,bikes['solo-xs'].grams+140+120+500)
})
