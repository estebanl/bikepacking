import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {cpSync,mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import manifest from '../src/release.generated.json' with {type:'json'}

test('the complete site restores together and rejects partial or mixed releases',t=>{
  const root=mkdtempSync(join(tmpdir(),'rig-release-'))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const original=join(root,'original'),restored=join(root,'restored')
  const check=(mode,path)=>execFileSync(process.execPath,
    ['catalog/site.mjs',mode,path,join(root,'inventory.json')],{stdio:'pipe'})
  mkdirSync(join(original,'gpx'),{recursive:true})
  cpSync('public',join(original,'configurator'),{recursive:true})
  for(const file of ['index.html','configurator/index.html','gpx/test.gpx'])writeFileSync(join(original,file),'original')
  check('record',original)
  cpSync(original,restored,{recursive:true})
  const prefix='configurator/releases/'+manifest.release+'/'
  for(const file of [prefix+'index.json',prefix+'fit.json','configurator/Zip08.glb','configurator/Zip08.webp','gpx/test.gpx']){
    writeFileSync(join(restored,file),'changed')
    assert.throws(()=>check('verify',restored),file)
    cpSync(join(original,file),join(restored,file))
  }
  rmSync(join(restored,'configurator/Zip08.webp'))
  assert.throws(()=>check('record',restored))
  cpSync(original,restored,{recursive:true})
  check('verify',restored)
})
