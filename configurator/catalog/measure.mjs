import {preview} from 'vite'
import {chromium} from '@playwright/test'
import {readdirSync,statSync} from 'node:fs'

const bytes=readdirSync('dist',{recursive:true}).reduce((sum,file)=>{
  const stat=statSync('dist/'+file)
  return sum+(stat.isFile()?stat.size:0)
},0)
const server=await preview({preview:{host:'127.0.0.1',port:4184,strictPort:true}})
try{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--enable-unsafe-swiftshader']})
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce'})
    const stats=()=>page.evaluate(()=>({
      ms:Math.round(performance.getEntriesByName('rig-visible').at(-1).startTime-
        (performance.getEntriesByName('switch')[0]?.startTime??0)),
      transfer:[...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')]
        .reduce((sum,e)=>sum+e.transferSize,0)
    }))
    await page.goto(server.resolvedUrls.local[0]+'?gear')
    await page.waitForFunction(()=>performance.getEntriesByName('rig-visible').length===1)
    const initial=await stats()
    await page.getByLabel('Bike and size').evaluate(el=>el.addEventListener('change',()=>performance.mark('switch'),{once:true}))
    await page.getByLabel('Bike and size').selectOption('blur-l')
    await page.waitForFunction(()=>performance.getEntriesByName('rig-visible').length===2)
    const next=await stats()
    console.log({chromium:browser.version(),bytes,initial,switchMs:next.ms,switchBytes:next.transfer-initial.transfer})
  }finally{await browser.close()}
}finally{await server.close()}
