import {test,expect} from '@playwright/test'

for(const mobile of [false,true]){
  const name=mobile?'mobile':'desktop'
  test(name+' bare and loaded inspection',async({browser,baseURL})=>{
    const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:920},
      hasTouch:mobile,isMobile:mobile,reducedMotion:mobile?'reduce':'no-preference'})
    const errors:string[]=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto(baseURL!)
    const button=(name:string)=>page.getByRole('button',{name,exact:true})
    await expect(button('Install AeroPack')).toBeEnabled({timeout:20000})
    const stats=await page.evaluate(()=>({
      firstFrameMs:Math.round(performance.getEntriesByName('rig-visible')[0].startTime),
      bytes:[...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')]
        .reduce((a,b)=>a+(b as PerformanceResourceTiming).transferSize,0)
    }))
    console.log(name,stats)
    expect(stats.bytes).toBeLessThan(5000000)
    expect(stats.bytes).toBeGreaterThan(1900000)
    const shot=async (id:string)=>{
      await page.screenshot({path:'review/'+name+'-'+id+'.jpg',quality:90})
    }
    await shot('bare')
    const canvas=page.locator('canvas')
    const before=await canvas.screenshot()
    if(mobile) await button('Install AeroPack').tap()
    else await button('Install AeroPack').click()
    await expect(button('Remove AeroPack')).toBeVisible()
    // Wait for the complete assembly, even on slower software WebGL.
    await page.waitForFunction(()=>document.querySelector('canvas')?.dataset.fitted==='true')
    await page.mouse.move(1,1)
    await shot('loaded')
    expect((await canvas.screenshot()).equals(before)).toBeFalsy()
    for(const view of ['Drive side','Left side','Rear','Axle','Seatpost']){
      await button(view).click()
      await expect(button(view)).toHaveAttribute('aria-pressed','true')
      await expect(canvas).toHaveAttribute('data-view',view)
      if(!mobile)await shot(view.toLowerCase().replace(' ','-'))
    }
    await page.getByRole('slider').press('End')
    await expect(page.getByText('150 mm')).toBeVisible()
    await page.waitForFunction(()=>document.querySelector('canvas')?.dataset.drop==='150')
    await expect(page.getByRole('status').filter({hasText:'Saddle overlaps pack'})).toBeVisible()
    if(!mobile)await shot('lowered')
    await button('Reset view').click()
    await expect(button('Overview')).toHaveAttribute('aria-pressed','true')
    await button('Zoom in').click()
    await button('Zoom out').click()
    await button('Remove AeroPack').click()
    await page.waitForFunction(()=>document.querySelector('canvas')?.dataset.fitted==='false')
    await expect(page.getByText('Fit unverified')).toBeVisible()
    await button('Overview').click()
    const box=await canvas.boundingBox()
    const x=box!.x+box!.width/2, y=box!.y+box!.height/2
    if(mobile){
      const session=await page.context().newCDPSession(page)
      const touch=(type:'touchStart'|'touchMove'|'touchEnd',dx:number)=>
        session.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:x+dx,y}]})
      await touch('touchStart',0)
      await touch('touchMove',60)
      await touch('touchEnd',0)
    }else{
      await page.mouse.move(x,y)
      await page.mouse.down()
      await page.mouse.move(x+70,y)
      await page.mouse.up()
    }
    await expect(button('Overview')).toHaveAttribute('aria-pressed','false')
    expect(errors).toEqual([])
    await page.close()
  })
}

for(const mobile of [false,true]){
  const name=mobile?'mobile':'desktop'
  test(name+' individual and combined gear',async({browser,baseURL})=>{
    const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:920},
      hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce'})
    const errors:string[]=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto(baseURL!)
    const canvas=page.locator('canvas')
    const click=async (text:string)=>{
      const b=page.getByRole('button',{name:text,exact:true})
      if(mobile)await b.tap()
      else await b.click()
    }
    const shot=async (id:string)=>{
      await page.mouse.move(1,1)
      await page.screenshot({path:'review/'+name+'-'+id+'.jpg',quality:90})
    }
    const cases=[['Frame','2.3 L','Half'],['Handlebar','8 L','Roll'],['Down tube','750 ml','Bottle'],['Top tube','0.8 L','Zip08']]
    for(const [mount,size,id] of cases){
      await click(mount)
      await expect(canvas).toHaveAttribute('data-view',mount)
      await click('Install '+size)
      await expect(canvas).toHaveAttribute('data-gear',id)
      await expect(page.locator('.fit')).toContainText('Fit unverified')
      if(id==='Half')await expect(page.locator('.fit')).toContainText('Shock')
      if(id==='Roll')await expect(page.locator('.fit')).toContainText('Brake hose')
      if(id==='Bottle')await expect(page.locator('.fit')).toContainText('Latch')
      await shot(id)
      await click('Remove '+size)
      await expect(canvas).toHaveAttribute('data-gear','')
    }
    await click('Install 0.8 L')
    await click('Swap to 1.1 L')
    await expect(canvas).toHaveAttribute('data-gear','Zip11')
    await shot('Zip11')
    for(const [mount,size] of cases.slice(0,3)){
      await click(mount)
      await click('Install '+size)
    }
    await click('Install AeroPack')
    await click('Drive side')
    await expect(canvas).toHaveAttribute('data-fitted','true')
    await expect(canvas).toHaveAttribute('data-gear','Zip11,Half,Roll,Bottle')
    await expect(page.locator('.caption')).toContainText('interference')
    await shot('combined')
    expect(errors).toEqual([])
    await page.close()
  })
}

for(const mobile of [false,true]){
  test((mobile?'mobile':'desktop')+' cargo calculations and missing dry mass',async({browser,baseURL})=>{
    const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:920},
      hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce'})
    await page.goto(baseURL+'?pack&gear')
    const panel=page.locator('.weights')
    await expect(page.getByRole('button',{name:'Remove AeroPack'})).toBeEnabled({timeout:20000})
    await expect(panel).toContainText('Known subtotal 13.466 kg')
    await panel.locator('summary').click()
    await panel.getByLabel(/Bottle \+ cage dry mass/).fill('120')
    await panel.getByLabel('Bottle + cage payload in grams').fill('750')
    await panel.getByLabel(/Tailfin AeroPack/).fill('2000')
    await expect(panel).toContainText('Estimated total 16.336 kg')
    await expect(panel).toContainText('21.8 L usable')
    await expect(panel).toContainText('32.85 L')
    await panel.locator('summary').scrollIntoViewIfNeeded()
    await page.evaluate(()=>window.scrollTo(0,0))
    await page.screenshot({path:'review/'+(mobile?'mobile':'desktop')+'-balance.jpg',quality:90})
    await panel.locator('summary').click()
    await page.getByRole('button',{name:'Remove AeroPack'}).click()
    await expect(panel).toContainText('Estimated total 13.207 kg')
    await page.close()
  })
}
