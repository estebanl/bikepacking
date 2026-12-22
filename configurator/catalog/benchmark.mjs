import assert from 'node:assert/strict'
import {preview,build} from 'vite'
import {chromium,expect} from '@playwright/test'
import {resolve} from 'node:path'

// Run the same estimator workload on phase one and the current build.
const [{output}]=await build({logLevel:'error',build:{write:false,lib:{
  entry:resolve('src/catalog.ts'),formats:['iife'],name:'Bench'
}}})
const server=await preview({preview:{host:'127.0.0.1',port:0}})
let browser
try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--enable-unsafe-swiftshader','--enable-precise-memory-info']})
  for(const mobile of [false,true]){
    const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:920},
      isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'})
    const synthetic=[]
    page.on('request',request=>{
      if(request.url().includes('/products/test-zip/')&&request.url().endsWith('.glb'))synthetic.push(request.url().split('/').pop())
    })
    const transfer=()=>page.evaluate(()=>[...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')]
      .reduce((sum,e)=>sum+e.transferSize,0))
    await page.goto(server.resolvedUrls.local[0]+'?gear')
    await page.waitForFunction(()=>performance.getEntriesByName('rig-visible').length)
    const initial=await transfer()
    await page.getByLabel('Bike and size').selectOption('blur-l')
    await page.waitForFunction(()=>performance.getEntriesByName('rig-visible').length===2)
    const switchBytes=await transfer()-initial
    await page.getByRole('button',{name:'Browse gear'}).click()
    const search=page.getByRole('searchbox')
    const large=process.argv.includes('--scale')
    if(large){
      await expect(page.getByText('1000 of 1000 variants')).toBeVisible()
      await page.getByRole('button',{name:'Next page'}).click()
      await expect(page.getByRole('article')).toHaveCount(24)
    }
    const times=[]
    for(const query of ['arkel','','500 ml','','zip','','arkel','','zip','']){
      times.push(await search.evaluate(async(input,value)=>{
        const start=performance.now()
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value)
        input.dispatchEvent(new Event('input',{bubbles:true}))
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
        return Math.round(performance.now()-start)
      },query))
    }
    const heapMB=await page.evaluate(()=>Math.round(performance.memory.usedJSHeapSize/1e6))
    if(large){
      assert.deepEqual(synthetic,[])
      await search.fill('Synthetic 1000')
      await expect(page.getByRole('article')).toHaveCount(1)
      await page.getByRole('article').getByRole('button').click()
      await expect(page.locator('canvas')).toHaveAttribute('data-gear',/Scale1000/)
      assert.deepEqual(synthetic,['Scale1000.glb'])
      assert(await page.locator('.options .choice').count()<=25)
    }
    const total=await transfer()
    await page.addScriptTag({content:output[0].code})
    const fitMs=await page.evaluate(()=>{
      const load={Frame:'Half','Top tube':'Zip08',Handlebar:'Roll','Down tube':'Bottle'}
      const start=performance.now()
      for(let i=0;i<1000;i++)Bench.estimate(load,null,0)
      return Math.round(performance.now()-start)
    })
    times.sort((a,b)=>a-b)
    const searchMs=(times[4]+times[5])/2
    console.log({chromium:browser.version(),mobile,initial,switchBytes,total,searchMs,heapMB,fitMs})
    if(large){
      assert(initial<5000000&&switchBytes<3500000&&total<9000000)
      assert(searchMs<200&&heapMB<150&&fitMs<250)
    }
    await page.close()
  }
}finally{
  await browser?.close()
  await server.close()
}
