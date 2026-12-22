// Compare an archived #70 build without shipping a second copy of its models.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {Box3,Vector3} from 'three'
import {asset} from '../art/surface.mjs'
import {loader,node} from '../src/rig.js'
import {isShell} from '../src/arkel.ts'
import {frameBag} from '../src/frameBag.ts'
import facts from '../src/fit.generated.json' with {type:'json'}

const legacy=process.argv[2]
if(!legacy)throw Error('Pass the legacy dist directory')
const bounds=object=>new Box3().setFromObject(object,true)
const decoder=loader()
let compared=0
for(const [model,{models}] of Object.entries(facts)){
  const prefix=model==='blur-m'?'':model+'/'
  const data=await readFile(join(legacy,prefix,'gear.glb'))
  const {scene}=await decoder.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'')
  const bike=await asset(prefix?prefix+'bike':'blur')
  const bb=node(bike,'MountBB').getWorldPosition(new Vector3())
  for(const old of scene.children){
    const id=old.name
    const next=await asset(models[id].url.slice(0,-4))
    if(isShell(id))frameBag(next,model,id,bb).updateMatrixWorld()
    const a=bounds(old),b=bounds(next)
    for(const edge of ['min','max'])for(const axis of ['x','y','z']){
      // Arkel webbing is fitted separately above the shell.
      if(isShell(id)&&edge==='max'&&axis==='y')continue
      const delta=Math.abs(a[edge][axis]-b[edge][axis])*1000
      assert.ok(delta<(isShell(id)?1:.2),model+' '+id+' '+edge+axis+' moved '+delta+' mm')
    }
    compared++
  }
}
console.log('Matched '+compared+' placements across '+Object.keys(facts).length+' bikes')
