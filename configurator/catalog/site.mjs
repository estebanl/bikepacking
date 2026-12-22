import assert from 'node:assert/strict'
import {readFileSync,readdirSync,statSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {hash} from 'node:crypto'

// Keep the inventory outside the public tree, alongside the rollback archive.
const [mode,root,inventory]=process.argv.slice(2)
assert(['record','verify'].includes(mode)&&root&&inventory)
const read=file=>readFileSync(join(root,file))
const files={}
let bytes=0,gpx=0
for(const file of readdirSync(root,{recursive:true}).sort()){
  if(!statSync(join(root,file)).isFile())continue
  const data=read(file)
  files[file]=hash('sha256',data)
  bytes+=data.length
  if(file.startsWith('gpx/')&&file.endsWith('.gpx'))gpx+=data.length
}
assert(gpx&&files['index.html']&&files['configurator/index.html'],'Incomplete site')
const {release,...manifest}=JSON.parse(read('configurator/catalog.json'))
assert.equal(hash('sha256',JSON.stringify(manifest)),release)
const prefix='configurator/releases/'+release+'/'
for(const name of ['index.json','fit.json','assets.json']){
  assert(manifest.hashes[name])
  assert.equal(files[prefix+name],manifest.hashes[name],name)
}
for(const [file,revision] of Object.entries(JSON.parse(read(prefix+'assets.json')))){
  assert.equal(files['configurator/'+file],revision,file)
}
if(mode==='record')writeFileSync(inventory,JSON.stringify(files))
else assert.deepEqual(files,JSON.parse(readFileSync(inventory)))
console.log('Validated',release,bytes,'site bytes including',gpx,'GPX bytes')
if(bytes>=500000000)console.warn('::warning::Review object storage and CDN delivery')
