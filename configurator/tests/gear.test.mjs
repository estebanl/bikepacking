import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {Box3, Group, Vector3} from 'three'
import {asset} from '../art/surface.mjs'
import {node} from '../src/rig.js'

const contacts=JSON.parse(await readFile('src/contacts.json','utf8'))

const gear=new Group()
for(const id of Object.keys(contacts)){
  const root=await asset((id.startsWith('Arkel')?'arkel-v1/':'')+id)
  assert.equal(root.children.length,1)
  gear.add(node(root,id))
}

test('each contact report entry has an independent mounted assembly',()=>{
  assert.deepEqual(gear.children.map(c=>c.name).sort(),Object.keys(contacts).sort())
  for(const id of ['Half','Roll','Zip08','Zip11','Bottle']){
    const part=node(gear,id)
    const bounds=new Box3().setFromObject(part,true)
    assert.ok(part.children.length>=10)
    assert.ok(bounds.min.y>.4 && bounds.max.y<1.1)
    assert.ok(Math.abs(bounds.getCenter(new Vector3()).z)<.01)
  }
})

test('catalog sizes survive compression and retain their static fit warnings',()=>{
  for(const [id,width] of [['Zip08',65],['Zip11',75],['Roll',448]]){
    const size=new Box3().setFromObject(node(gear,id),true).getSize(new Vector3())
    assert.ok(Math.abs(size.z*1000-width)<3,id)
  }
  assert.ok(contacts.Half.includes('Shock'))
  assert.ok(contacts.Roll.includes('Brake hose'))
  assert.ok(contacts.Bottle.includes('Latch'))
})
