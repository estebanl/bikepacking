// Exercise a clean catalog extension outside the release tree.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {cpSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,rmSync,symlinkSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {chromium,expect} from '@playwright/test'
import {preview} from 'vite'
import {Vector3} from 'three'
import {asset} from '../art/surface.mjs'

const root=mkdtempSync(join(tmpdir(),'rig-check-'))
const read=file=>JSON.parse(readFileSync(file))
const save=(file,value)=>writeFileSync(file,JSON.stringify(value))
function hashes(dir,include){
  return Object.fromEntries(readdirSync(dir,{recursive:true}).filter(include).sort().map(file=>
    [file,createHash('sha256').update(readFileSync(join(dir,file))).digest('hex')]))
}

async function product(){
  const folder='catalog/gear/test/zip'
  mkdirSync(folder,{recursive:true})
  const template=read('catalog/gear/tailfin/zip/product.json')
  const [variant]=template.variants
  const id='TestZip'
  // Convert the example's bike-space GLB to metres relative to MountHead.
  const head=(await asset('blur')).getObjectByName('MountHead').getWorldPosition(new Vector3())
  const bytes=readFileSync('public/Zip08.glb')
  const end=20+bytes.readUInt32LE(12)
  const json=JSON.parse(bytes.subarray(20,end))
  const node=json.nodes.find(n=>n.name===variant.id)
  node.name=id
  node.translation=new Vector3(...(node.translation??[0,0,0])).sub(head).toArray()
  const chunk=Buffer.from(JSON.stringify(json))
  const padded=Buffer.alloc(Math.ceil(chunk.length/4)*4,32)
  chunk.copy(padded)
  const glb=Buffer.concat([bytes.subarray(0,20),padded,bytes.subarray(end)])
  glb.writeUInt32LE(glb.length,8)
  glb.writeUInt32LE(padded.length,12)
  writeFileSync(folder+'/model.glb',glb)
  cpSync('public/Zip08.webp',folder+'/preview.webp')
  save(folder+'/product.json',{...template,productId:'test-zip',variants:[{
    ...variant,id,name:'Fixture bag',attachment:{mount:'Top tube',node:id,anchor:'Head'},
    loadCenterMm:{x:-208,referenceX:0},model:'model.glb',preview:'preview.webp'
  }]})
}

function bike(){
  // Reuse measured Blur L geometry under a new size key.
  for(const dir of ['public','src/fit'])cpSync(dir+'/blur-l',dir+'/blur-ci',{recursive:true})
  for(const name of ['bikes','arkel','clearance','divide']){
    const file='src/'+name+'.json'
    const data=read(file), profiles=data.profiles??data
    profiles['blur-ci']={...profiles['blur-l']}
    if(name==='bikes')profiles['blur-ci'].size='CI'
    save(file,data)
  }
}

async function verify(){
  const server=await preview({base:'/bikepacking/configurator/',preview:{host:'127.0.0.1',port:0}})
  let browser
  try{
    browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--enable-unsafe-swiftshader']})
    const page=await browser.newPage()
    const files=[]
    page.on('request',r=>{
      if(r.url().endsWith('.glb'))files.push(new URL(r.url()).pathname.split('/configurator/')[1])
    })
    const button=name=>page.getByRole('button',{name,exact:true})
    const canvas=page.locator('canvas')
    await page.goto(server.resolvedUrls.local[0])
    await expect(button('Frame')).toBeEnabled({timeout:20000})
    await button('Browse gear').click()
    await page.getByRole('searchbox').fill('Fixture bag')
    await expect(button('Install Fixture bag 0.8 L')).toBeEnabled()
    assert.deepEqual(files,['blur.glb'])
    await button('Install Fixture bag 0.8 L').click()
    await expect(canvas).toHaveAttribute('data-gear','TestZip')
    assert.deepEqual(files,['blur.glb','products/test-zip/model.glb'])
    await button('Save & share').click()
    await page.getByLabel('Rig name').fill('Trial')
    await button('Save rig').click()
    await button('Close').click()
    await button('Remove 0.8 L').click()
    await page.reload()
    await button('Save & share').click()
    await button('Restore Trial').click()
    await expect(canvas).toHaveAttribute('data-gear','TestZip',{timeout:20000})
    await page.getByLabel('Bike and size').selectOption('blur-ci')
    await expect(canvas).toHaveAttribute('data-model','blur-ci')
    await expect(canvas).toHaveAttribute('data-gear','TestZip',{timeout:20000})
    await page.reload()
    await expect(canvas).toHaveAttribute('data-gear','TestZip',{timeout:20000})
    assert.ok(files.includes('blur-ci/bike.glb'))
    assert.ok(files.every(f=>['blur.glb','blur-ci/bike.glb','products/test-zip/model.glb'].includes(f)))
  }finally{
    await browser?.close()
    await server.close()
  }
}

const cwd=process.cwd()
try{
  for(const file of ['src','art','catalog','tests','public','package.json','tsconfig.json','index.html']){
    cpSync(file,join(root,file),{recursive:true,filter:path=>!/(art\/work|public\/products|\.generated\.json)$/.test(path)})
  }
  symlinkSync(resolve('node_modules'),join(root,'node_modules'),'dir')
  process.chdir(root)
  const chassis=()=>hashes('public',file=>/(^|\/)(blur|bike)\.glb$/.test(file))
  const products=()=>hashes('catalog/gear',file=>/\.(glb|webp|png|json)$/.test(file))
  const before=chassis()
  await product()
  assert.deepEqual(chassis(),before)
  const manifests=products()
  bike()
  const bikes=chassis()
  execFileSync('npm',['run','build'],{stdio:'inherit'})
  assert.deepEqual(chassis(),bikes)
  assert.deepEqual(products(),manifests)
  await verify()
}finally{
  process.chdir(cwd)
  rmSync(root,{recursive:true,force:true})
}
