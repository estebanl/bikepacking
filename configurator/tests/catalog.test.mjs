import test from 'node:test'
import assert from 'node:assert/strict'
import {cpSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {registry} from '../catalog/registry.mjs'
import {reference} from '../catalog/reference.mjs'
import {models,assemblies,hardware,selectable} from '../src/catalog.ts'
import {details} from '../src/productDetails.ts'
import baseline from './catalog-baseline.json' with {type:'json'}

for(const [model,expected] of Object.entries(baseline)){
  test(model+' matches the bundled gear baseline',()=>{
    assert.ok(models.includes(model))
    assert.deepEqual(reference(model),expected)
  })
}

test('known permanent IDs retain their measurements and hardware',()=>{
  for(const [id,grams,litres] of [['Arkel25',160,2.5],['Arkel4',180,4],['Arkel5',220,5],['Rear',1129,21],['Divide',960,0]]){
    assert.ok(selectable.includes(id))
    assert.equal(assemblies[id].grams,grams)
    assert.equal(assemblies[id].litres,litres)
    assert.match(details[id].url,/^https:/)
  }
  assert.equal(hardware.PanLeft.host,'Divide')
  assert.equal(assemblies.Short.grams,null)
})

function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),'gear-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const root=join(dir,'gear')
  const write=(data,name='sample')=>{
    const folder=join(root,'test',name)
    mkdirSync(folder,{recursive:true})
    writeFileSync(join(folder,'product.json'),JSON.stringify(data))
  }
  const sample=JSON.parse(readFileSync('catalog/gear/arkel/water-resistant/product.json','utf8'))
  return {dir,root,write,sample}
}

test('invalid manifests fail with the product path',t=>{
  const {root,write,sample}=fixture(t)
  for(const [change,reason] of [
    [p=>p.schemaVersion=2,/schemaVersion/],
    [p=>p.source='javascript:void(0)',/source/],
    [p=>p.variants.push(p.variants[0]),/duplicate variant/],
    [p=>p.variants[0].grams='160 g',/grams/],
    [p=>p.variants[0].litres=-1,/litres/],
    [p=>p.variants[0].dimensionsMm.inches=3,/inches/],
    [p=>p.variants[0].loadCenterMm.x=null,/loadCenterMm/],
    [p=>p.variants[0].model='../gear.glb',/unsafe/],
    [p=>p.variants[0].preview='/preview.png',/unsafe/],
    [p=>p.variants[0].preview='absent.webp',/absent.webp/],
    [p=>p.variants[0].hardware.host='Unknown',/hardware host/]
  ]){
    const data=structuredClone(sample)
    change(data)
    write(data)
    assert.throws(()=>registry(root),error=>error.message.includes('sample/product.json')&&reason.test(error.message))
  }
  write(JSON.parse(readFileSync('catalog/gear/generic/rack-top/product.json','utf8')))
  assert.throws(()=>registry(root),/RackTop.*missing hardware host Divide/)
  write(sample)
  write(sample,'other')
  assert.throws(()=>registry(root),/duplicate productId/)
})

test('a Solo-only variant loads without Blur keys and retired IDs still restore',async t=>{
  const {dir,root,write,sample}=fixture(t)
  const id='SoloFrame'
  const variant=sample.variants[0]
  variant.id=variant.attachment.node=id
  variant.model='solo-m/gear.glb'
  write({...sample,productId:'solo-frame',variants:[variant]})
  const records={...registry(),...registry(root)}
  records.Arkel4.retired=true
  // Isolate the synthetic fit facts and generated registry from the real viewer.
  cpSync('src',join(dir,'src'),{recursive:true})
  writeFileSync(join(dir,'package.json'),JSON.stringify({type:'module'}))
  const save=(path,value)=>writeFileSync(join(dir,'src',path),JSON.stringify(value))
  save('registry.generated.json',records)
  const facts=JSON.parse(readFileSync('src/fit.generated.json','utf8'))
  const solo=facts['solo-m']
  solo.supported.push(id)
  solo.contacts[id]=[]
  solo.centers[id]=155
  save('fit.generated.json',facts)
  const catalog=await import(join(dir,'src/catalog.ts'))
  const {deserialize,serialize}=await import(join(dir,'src/rigFile.ts'))
  assert.ok(catalog.selectable.includes(id))
  assert.ok(catalog.unavailableReason('blur-m',id))
  assert.equal(catalog.unavailableReason('solo-m',id),undefined)
  const result=catalog.estimate({Frame:id},null,0,{},undefined,'solo-m')
  assert.equal(result.gear,160)
  assert.ok(Number.isFinite(result.front))
  assert.ok(!catalog.selectable.includes('Arkel4'))
  const rig={load:{Frame:'Arkel4'},drop:0,fitted:null,payload:{Arkel4:100}}
  assert.equal(deserialize(serialize(rig)).load.Frame,'Arkel4')
})
