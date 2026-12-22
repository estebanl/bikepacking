import {hash} from 'node:crypto'
import {readFileSync,writeFileSync,mkdirSync,readdirSync,rmSync} from 'node:fs'
import assert from 'node:assert/strict'
import {loader} from '../src/rig.js'

export async function release(records,fit){
  const decoder=loader()
  const assets={}
  const nodes=new Map()
  async function add(path,node){
    if(!assets[path]){
      const bytes=readFileSync('public/'+path)
      if(node){
        assert.equal(bytes.toString('ascii',0,4),'glTF',path)
        assert.equal(bytes.readUInt32LE(8),bytes.length,path)
        const {scene}=await decoder.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'')
        const names=new Set()
        scene.traverse(part=>names.add(part.name))
        nodes.set(path,names)
      }else if(path.endsWith('.webp')){
        assert.equal(bytes.toString('ascii',8,12),'WEBP',path)
      }else assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a',path)
      assets[path]=hash('sha256',bytes)
    }
    if(node)assert(nodes.get(path).has(node),path+' missing '+node)
    return assets[path]
  }
  for(const item of Object.values(records))await add(item.preview)
  const supported=new Set()
  for(const [bike,{models}] of Object.entries(fit)){
    await add(bike==='blur-m'?'blur.glb':bike+'/bike.glb','MountBB')
    for(const [id,{url,revision}] of Object.entries(models)){
      assert.equal(await add(url,records[id].attachment.node),revision,url)
      supported.add(id)
    }
  }
  for(const id of Object.keys(records))assert(supported.has(id),'No model for '+id)
  const files={'index.json':records,'fit.json':fit,'assets.json':assets}
  const hashes=Object.fromEntries(Object.entries(files).map(([name,data])=>[name,hash('sha256',JSON.stringify(data))]))
  const manifest={schema:1,fitAlgorithm:'bvh-v1',hashes}
  const release=hash('sha256',JSON.stringify(manifest))
  const dir='public/releases/'+release
  mkdirSync(dir,{recursive:true})
  for(const [name,data] of Object.entries(files))writeFileSync(dir+'/'+name,JSON.stringify(data))
  // Only prune generated index files, leaving other public content alone.
  for(const previous of readdirSync('public/releases')){
    if(previous!==release&&/^[0-9a-f]{64}$/.test(previous)){
      for(const name of Object.keys(files))rmSync('public/releases/'+previous+'/'+name,{force:true})
    }
  }
  const pointer=JSON.stringify({...manifest,release})
  writeFileSync('public/catalog.json',pointer)
  writeFileSync('src/release.generated.json',pointer)
}
