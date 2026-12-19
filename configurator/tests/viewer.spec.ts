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

for(const mobile of [false,true]){
  const name=mobile?'mobile':'desktop'
  test(name+' named rigs and copied links round-trip across browsers',async({browser,baseURL})=>{
    const options={viewport:mobile?{width:390,height:844}:{width:1440,height:920},
      hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce' as const}
    const page=await browser.newPage({...options,permissions:['clipboard-read','clipboard-write']})
    const button=(name:string)=>page.getByRole('button',{name,exact:true})
    await page.goto(baseURL+'?gear&pack')
    await expect(button('Remove AeroPack')).toBeEnabled({timeout:20000})
    await page.locator('.weights summary').click()
    await page.getByLabel('Bottle + cage dry mass in grams').fill('120')
    await page.getByLabel('Tailfin AeroPack payload in grams').fill('2000')
    await page.getByRole('slider').press('End')
    await expect(page.locator('canvas')).toHaveAttribute('data-drop','150')
    const totals=await page.locator('.weights').textContent()
    const warnings=await page.locator('.fit').textContent()
    await button('Save & share').click()
    await page.getByLabel('Rig name').fill('Weekend XC')
    await button('Save rig').click()
    await expect(button('Restore Weekend XC')).toBeVisible()
    await button('Copy current link').click()
    await expect(page.getByText('Link copied.')).toBeVisible()
    const url=await page.evaluate(()=>navigator.clipboard.readText())
    expect(url.startsWith(baseURL+'#rig=')).toBeTruthy()
    expect(url).not.toContain('Weekend')
    await page.screenshot({path:'review/'+name+'-share.jpg',quality:90})
    await button('Close').click()
    await button('Remove AeroPack').click()
    await page.reload()
    await expect(button('Install AeroPack')).toBeEnabled({timeout:20000})
    await button('Save & share').click()
    await button('Restore Weekend XC').click()
    await expect(page.locator('.weights')).toHaveText(totals!)
    await page.goBack()
    await expect(button('Install AeroPack')).toBeVisible()
    await page.goForward()
    await expect(page.locator('.weights')).toHaveText(totals!)
    await button('Save & share').click()
    await button('Delete Weekend XC').click()
    await button('Delete').click()
    await expect(button('Restore Weekend XC')).toHaveCount(0)
    await page.close()

    const fresh=await browser.newPage(options)
    await fresh.goto(url)
    const canvas=fresh.locator('canvas')
    await expect(canvas).toHaveAttribute('data-gear','Zip08,Half,Roll,Bottle',{timeout:20000})
    await expect(canvas).toHaveAttribute('data-fitted','true')
    await expect(canvas).toHaveAttribute('data-drop','150')
    await expect(fresh.locator('h1')).toHaveText('Santa Cruz Blur')
    await expect(fresh.locator('.identity')).toContainText('Size M')
    await expect(fresh.locator('.weights')).toHaveText(totals!)
    await expect(fresh.locator('.fit')).toHaveText(warnings!)
    await fresh.goto(url.replace('Zip08','Retired'))
    await expect(fresh.getByRole('alert')).toContainText('Unavailable gear')
    await expect(canvas).toHaveAttribute('data-gear','')
    await fresh.getByRole('button',{name:'Start fresh'}).click()
    await expect(fresh.getByRole('alert')).toHaveCount(0)
    await fresh.close()
  })
}

test('storage and clipboard failures leave a usable share link',async({browser,baseURL})=>{
  const page=await browser.newPage({viewport:{width:320,height:720}})
  await page.addInitScript(()=>{
    Object.defineProperty(window,'localStorage',{get(){throw Error('Blocked')}})
    Object.defineProperty(navigator,'clipboard',{value:undefined})
  })
  await page.goto(baseURL!)
  await page.getByRole('button',{name:'Save & share'}).click()
  await expect(page.getByText(/Local storage unavailable/)).toBeVisible()
  await page.getByRole('button',{name:'Copy current link'}).click()
  await expect(page.getByLabel('Share link')).toHaveValue(/#rig=/)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(320)
  await page.close()
})

for(const mobile of [false,true]){
  for(const model of ['blur-s','blur-l','blur-xl','stigmata-m','solo-m']){
    const name=(mobile?'mobile':'desktop')+'-'+model
    test('catalog '+name,async({browser,baseURL})=>{
      const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:920},
        hasTouch:mobile,isMobile:mobile,reducedMotion:'reduce'})
      const errors:string[]=[]
      page.on('pageerror',e=>errors.push(e.message))
      await page.goto(baseURL+'?gear&pack')
      const canvas=page.locator('canvas')
      const button=(name:string)=>page.getByRole('button',{name,exact:true})
      await expect(button('Remove AeroPack')).toBeEnabled({timeout:20000})
      await page.getByRole('slider').press('End')
      await page.getByRole('combobox').selectOption(model)
      const gravel=!model.startsWith('blur-')
      if(model==='solo-m'){
        await expect(page.locator('h1')).toHaveText('Rocky Mountain Solo Alloy 50')
        await expect(page.locator('.paint')).toHaveText('Red Red Wine / Highway to Hell')
      }
      await expect(canvas).toHaveAttribute('data-model',model)
      await expect(canvas).toHaveAttribute('data-gear',gravel?'Zip08,Half,Bottle':'Zip08,Half,Roll,Bottle',{timeout:20000})
      await expect(canvas).toHaveAttribute('data-fitted','true')
      await expect(canvas).toHaveAttribute('data-drop',gravel?'0':'150')
      if(gravel){
        await expect(page.getByText(/Bar Cage and contents removed/)).toBeVisible()
        await expect(button('Handlebar')).toBeDisabled()
      }
      if(!gravel)await page.getByRole('slider').press('Home')
      const total=await page.locator('.weights').textContent()
      const warnings=await page.locator('.fit').textContent()
      await page.reload()
      await expect(button('Remove AeroPack')).toBeEnabled({timeout:20000})
      await expect(page.getByRole('combobox')).toHaveValue(model)
      await expect(page.locator('.weights')).toHaveText(total!)
      await expect(page.locator('.fit')).toHaveText(warnings!)
      const stats=await page.evaluate(()=>({
        ms:performance.getEntriesByName('rig-visible')[0].startTime,
        files:performance.getEntriesByType('resource').filter(e=>e.name.endsWith('.glb')).map(e=>e.name),
        width:document.documentElement.scrollWidth
      }))
      console.log(name,Math.round(stats.ms))
      expect(stats.files.map(url=>url.split("/").pop()).sort()).toEqual(["bike.glb","divide.glb","gear.glb","pack.glb"])
      expect(stats.files.every(url=>url.includes('/'+model+'/'))).toBeTruthy()
      expect(stats.width).toBe(page.viewportSize()!.width)
      await button('Drive side').click()
      await expect(canvas).toHaveAttribute('data-view','Drive side')
      await page.evaluate(()=>window.scrollTo(0,0))
      await page.screenshot({path:'review/'+name+'.jpg',quality:90})
      if(gravel){
        for(const slot of ['Frame','Top tube','Down tube']){
          await button(slot).click()
          await page.getByRole('button',{name:/^Remove [0-9]/}).click()
        }
        await button('Remove AeroPack').click()
        await button('Overview').click()
        await expect(canvas).toHaveAttribute('data-fitted','false')
        await page.evaluate(()=>window.scrollTo(0,0))
        await page.screenshot({path:'review/'+name+'-bare.jpg',quality:90})
      }
      expect(errors).toEqual([])
      await page.close()
    })
  }
}

test('library restores each model directly from a different bike',async({browser,baseURL})=>{
  const page=await browser.newPage({reducedMotion:'reduce'})
  const button=(name:string)=>page.getByRole('button',{name,exact:true})
  const models=['blur-s','blur-l','blur-xl','stigmata-m','solo-m']
  for(const id of models){
    await page.goto(baseURL+'?bike='+id+'&pack&gear')
    await expect(button('Remove AeroPack')).toBeEnabled({timeout:20000})
    await expect(page.getByRole('combobox')).toHaveValue(id)
    await page.locator('.weights summary').click()
    await page.getByLabel('Tailfin AeroPack payload in grams').fill('925')
    await button('Save & share').click()
    await page.getByLabel('Rig name').fill(id)
    await button('Save rig').click()
    await expect(button('Restore '+id)).toBeVisible()
  }
  for(const id of models){
    if(!await page.getByRole('dialog').isVisible())await button('Save & share').click()
    await button('Restore '+id).click()
    await expect(page.locator('canvas')).toHaveAttribute('data-model',id)
    await expect(button('Remove AeroPack')).toBeEnabled({timeout:20000})
    await expect(page.getByLabel('Tailfin AeroPack payload in grams')).toHaveValue('925')
  }
  await page.close()
})

test('Blur frame colour changes in place and persists',async({page})=>{
  await page.setViewportSize({width:390,height:844})
  await page.goto('./')
  const colours=page.getByRole('group',{name:'Frame colour'})
  const cherry=colours.getByRole('button',{name:/Gloss Tart Cherry/})
  const green=colours.getByRole('button',{name:/Gloss Spring Green/})
  const canvas=page.locator('canvas')
  const ready=page.getByRole('button',{name:'Install AeroPack'})
  await expect(ready).toBeEnabled({timeout:20000})
  await expect(cherry).toHaveAttribute('aria-pressed','true')
  const before=await canvas.screenshot()
  await green.click()
  await expect(green).toHaveAttribute('aria-pressed','true')
  const after=await canvas.screenshot()
  expect(after.equals(before)).toBe(false)
  await page.reload()
  await expect(ready).toBeEnabled({timeout:20000})
  await expect(green).toHaveAttribute('aria-pressed','true')
  await expect(colours).toBeInViewport()
  await expect(colours.getByRole('button')).toHaveCount(20)
  await cherry.click()
  await expect.poll(async()=>before.equals(await canvas.screenshot())).toBe(true)
  await page.setViewportSize({width:1440,height:900})
  await green.click()
  await page.getByLabel('Bike and size').selectOption('blur-l')
  await expect(green).toHaveAttribute('aria-pressed','true')
  await page.getByLabel('Bike and size').selectOption('stigmata-m')
  await expect(colours).toHaveCount(0)
})

for(const mobile of [false,true])test((mobile?'mobile':'desktop')+' Divide rear rack',async({browser,baseURL})=>{
  const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:920},
    isMobile:mobile,hasTouch:mobile,reducedMotion:mobile?'reduce':'no-preference'})
  await page.goto(baseURL!)
  const button=(name:string)=>page.getByRole('button',{name,exact:true})
  const canvas=page.locator('canvas')
  await button('Install Divide').click()
  await expect(canvas).toHaveAttribute('data-fitted','true',{timeout:20000})
  await expect(canvas).toHaveAttribute('data-rear','Divide')
  for(const view of ['Drive side','Left side','Rear','Axle']){
    await button(view).click()
    await expect(canvas).toHaveAttribute('data-view',view)
    if(view==='Drive side')await page.screenshot({path:'review/'+(mobile?'mobile':'desktop')+'-divide.jpg',quality:90})
  }
  await page.locator('.weights summary').click()
  const cargo=page.getByLabel('Old Man Mountain Divide payload in grams')
  await cargo.fill('1700')
  await page.reload()
  await expect(button('Remove Divide')).toBeEnabled({timeout:20000})
  await page.locator('.weights summary').click()
  await expect(cargo).toHaveValue('1700')
  await button('Swap to AeroPack').click()
  await expect(canvas).toHaveAttribute('data-rear','Rear')
  await expect(page.getByLabel('Tailfin AeroPack payload in grams')).toHaveValue('')
  await button('Swap to Divide').click()
  await expect(cargo).toHaveValue('')
  await button('Remove Divide').click()
  await expect(canvas).toHaveAttribute('data-fitted','false',{timeout:20000})
  await page.close()
})

for(const mobile of [false,true])test((mobile?'mobile':'desktop')+' searchable gear catalog',async({browser,baseURL})=>{
  const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:920},
    isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'})
  await page.goto(baseURL!)
  const browse=page.getByRole('button',{name:'Browse gear'})
  const dialog=page.getByRole('dialog',{name:'Gear catalog'})
  const cards=dialog.getByRole('article')
  const search=dialog.getByRole('searchbox')
  const clear=dialog.getByRole('button',{name:'Clear filters'})
  const canvas=page.locator('canvas')
  await expect(browse).toBeEnabled({timeout:20000})
  if(mobile)await browse.tap()
  else await browse.click()
  await expect(cards).toHaveCount(7)
  await expect(dialog.getByRole('link')).toHaveCount(6)
  await expect.poll(()=>dialog.locator('img').evaluateAll(images=>images.every(img=>(img as HTMLImageElement).naturalWidth>0))).toBe(true)
  expect(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth)).toBe(true)
  await search.fill('TAILFIN')
  await expect(cards).toHaveCount(5)
  await dialog.getByLabel('Mount').selectOption('Top tube')
  await expect(cards).toHaveCount(2)
  await dialog.getByLabel('Capacity').selectOption('1.1')
  await expect(cards).toHaveCount(1)
  await dialog.getByLabel('Category').selectOption('Racks')
  await expect(dialog.getByText(/No gear matches/)).toBeVisible()
  await clear.click()
  await expect(cards).toHaveCount(7)
  await search.fill('zip')
  await dialog.getByRole('button',{name:/Install .*1.1 L/}).click()
  await expect(canvas).toHaveAttribute('data-gear','Zip11')
  await expect(page.locator('summary')).toContainText('11.606 kg')
  await browse.click()
  await clear.click()
  await dialog.getByLabel('Capacity').selectOption('0')
  await expect(cards).toHaveCount(1)
  await cards.getByRole('button',{name:/Install Old Man Mountain/}).click()
  await expect(canvas).toHaveAttribute('data-rear','Divide')
  await expect(page.locator('summary')).toContainText('12.566 kg')
  await browse.click()
  await clear.click()
  await search.fill('bar cage')
  await expect(cards).toContainText('Modeled overlap')
  await expect(cards.getByRole('button')).toBeEnabled()
  await dialog.getByLabel('Close catalog').click()
  await page.getByLabel('Bike and size').selectOption('solo-xs')
  await expect(browse).toBeEnabled({timeout:20000})
  await browse.click()
  await expect(cards).toContainText('No 3D model for these drop bars')
  await expect(cards.getByRole('button')).toHaveCount(0)
  await search.fill('half frame')
  await expect(cards).toContainText('Modeled overlap')
  await cards.getByRole('button').click()
  await expect(canvas).toHaveAttribute('data-gear',/Half/)
  await expect(page.locator('.caption')).toHaveText('Modeled interference')
  await page.close()
})
