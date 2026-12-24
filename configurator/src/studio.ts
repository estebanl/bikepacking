import {modelBytes,StaleCatalog} from './release'
import {checkPair,pairKey} from './pairs'
import {intersects} from './intersection'
import {isShell} from './arkel'
import {frameBag} from './frameBag'
import {registry,type Assembly,type Rear} from './catalog'
import {finishFor,type Paint} from './paint'
import {rockies} from './rockies'
import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {assemble, loader, node} from './rig'
import {motion} from './motion'

import {obstacles} from './clearance.js'
import {parts,bikeInfo,isGravel,bikes,fit,type Model,mounts,items,catalog,type Loadout} from './catalog'

export const views = ['Overview','Drive side','Left side','Rear','Axle','Seatpost',...mounts,...parts] as const
export type View = typeof views[number] | 'Rear tire'
export type Options = { paint?:Paint, view:View|null, fitted:Rear|null, drop:number, spin:boolean, load:Loadout }
export type Studio = ReturnType<typeof studio>

export type ModelStatus={id:Assembly,installing:boolean,retry?:()=>void,stale?:boolean}|null
function disposeMeshes(root:T.Object3D){
  const resources=new Set<T.Material|T.BufferGeometry|T.Texture>()
  root.traverse(o=>{
    if(!(o instanceof T.Mesh))return
    resources.add(o.geometry)
    for(const material of [o.material].flat()){
      resources.add(material)
      for(const value of Object.values(material))if(value instanceof T.Texture)resources.add(value)
    }
  })
  resources.forEach(r=>r.dispose())
}

export function studio(model:Model,host:HTMLElement, manual:()=>void, ready:()=>void, fail:()=>void,status:(s:ModelStatus)=>void=()=>{}) {
  const stage=host.closest<HTMLElement>('.stage')
  const gravel=isGravel(model)
  const renderer = new T.WebGLRenderer({antialias:true,alpha:true})
  renderer.setPixelRatio(Math.min(devicePixelRatio,2))
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.02
  const canvas = renderer.domElement
  canvas.setAttribute('aria-label','Interactive '+bikeInfo(model).name+'. Drag to orbit, pinch or scroll to zoom.')
  host.append(canvas)
  const scene = new T.Scene()
  const {skyDome,terrain}=rockies()
  let scenery=!stage
  scene.add(skyDome,terrain)
  const camera = new T.PerspectiveCamera(28,1,.03,130)
  const orbit = new OrbitControls(camera,canvas)
  orbit.minDistance=.15
  orbit.maxDistance=25
  orbit.autoRotateSpeed=1
  orbit.addEventListener('start',manual)
  const room = new RoomEnvironment()
  const pmrem = new T.PMREMGenerator(renderer)
  const env = pmrem.fromScene(room,.04)
  scene.environment = env.texture
  room.dispose()
  pmrem.dispose()
  const key = new T.DirectionalLight(0xfff5ea,2.05)
  key.position.set(2,4,3)
  const fill=new T.HemisphereLight(0x000000,0xfff5ea,0)
  scene.add(key,fill)
  const soft = document.createElement('canvas')
  soft.width=soft.height=128
  const ctx=soft.getContext('2d')!
  const gradient=ctx.createRadialGradient(64,64,0,64,64,64)
  gradient.addColorStop(0,'#0008')
  gradient.addColorStop(.42,'#0002')
  gradient.addColorStop(1,'#0000')
  ctx.fillStyle=gradient
  ctx.fillRect(0,0,128,128)
  const shadow=new T.MeshBasicMaterial({map:new T.CanvasTexture(soft),transparent:true,depthWrite:false})
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  let rig:ReturnType<typeof assemble>|undefined
  let options:Options={view:'Overview',drop:0,fitted:null,spin:false,load:{}}
  let frame=0, last=0, disposed=false
  const rear=motion(1.9), dropper=motion(350)
  const render=()=>{
    // Keep the full sky inside the camera's far plane at every zoom level.
    skyDome.position.copy(camera.position)
    // Keep underside inspection unobstructed when orbiting below the tires.
    skyDome.visible=scenery
    terrain.visible=scenery&&camera.position.y>=0
    fill.intensity=2.4*T.MathUtils.smoothstep(orbit.getPolarAngle(),Math.PI/2,2.15)
    renderer.render(scene,camera)
    if(stage&&rig&&options.view==='Drive side'){
      // Project the anchors through the same camera as the model on resize.
      const top=host.offsetTop,halfHeight=host.clientHeight/2
      const pin=(key:string,point:T.Vector3)=>{
        point.project(camera)
        stage.style.setProperty('--'+key+'-x',((point.x+1)*50)+'%')
        stage.style.setProperty('--'+key+'-y',(top+(1-point.y)*halfHeight)+'px')
      }
      pin('bar',rig.mount('Bar'))
      pin('tube',new T.Vector3(.26,.87,0))
      pin('tire',rig.rear.clone().add(new T.Vector3(.03,rig.rear.y,0)))
    }
    canvas.dataset.view=options.view??'Manual'
  }
  const request=()=>{ if(!frame) frame=requestAnimationFrame(tick) }
  orbit.addEventListener('change',request)
  let shown:Rear='Rear'
  function positionRig() {
    if(!rig)return
    const progress=rear.value, stroke=dropper.value
    if(options.fitted)shown=options.fitted
    canvas.dataset.rear=progress&&current(shown)?shown:''
    rig.install(current(shown)?progress*progress*(3-2*progress):0,shown)
    rig.drop(stroke)
    canvas.dataset.fitted=progress===1&&current(shown)?"true":progress===0?"false":"moving"
    canvas.dataset.drop=String(stroke)
  }
  function tick(time:number) {
    frame=0
    if(!rig || disposed) return
    const dt=Math.min(.05,(time-last)/1000)
    last=time
    // Time bounded transitions independently from the capped scene step so
    // sparse frames skip intermediate positions without prolonging motion.
    rear.step(time,reduced.matches)
    dropper.step(time,reduced.matches)
    positionRig()
    if(orbit.autoRotate) orbit.update(dt)
    render()
    if(!rear.done || !dropper.done || orbit.autoRotate) request()
  }
  let bikeRoot:T.Group|undefined
  const highlights=new T.Group()
  scene.add(highlights)
  const accent=new T.MeshBasicMaterial({color:0xff6a15,toneMapped:false,transparent:true,
    opacity:.82,depthTest:false,depthWrite:false,side:T.FrontSide})
  function highlight(view:View|null){
    highlights.clear()
    const part=parts.find(p=>p===view)
    if(part&&bikeRoot){
      // Bike meshes are static in world space at the cockpit.
      bikeRoot.traverse(obj=>{
        if(obj instanceof T.Mesh&&obstacles[part].test(obj.parent!.name)){
          const overlay=new T.Mesh(obj.geometry,accent)
          overlay.matrixAutoUpdate=false
          overlay.matrix.copy(obj.matrixWorld)
          highlights.add(overlay)
        }
      })
    }
    canvas.dataset.highlight=part&&highlights.children.length?part:''
  }
  function show(view:View) {
    if(!rig) return
    const {rear,front,mount}=rig
    const target=rear.clone().lerp(front,.5)
    target.y=.51
    let width=2.14+(bikes[model].wheelbase-1178)/1000,height=1.22
    const direction=new T.Vector3(0,0,1)
    if(view==='Overview') { direction.set(.46,.125,1); height=1.43; target.y=.47; target.x+=.075 }
    if(view==='Left side') direction.z=-1
    if(view==='Rear') { direction.set(-1,.09,.045);width=1.18;height=1.62 }
    if(view==='Axle') {
      target.copy(mount('Right'));direction.set(-.58,.29,1);width=.42;height=.39
    }
    if(view==='Seatpost') {
      target.copy(mount('Post'));target.x-=.05;target.y+=.05
      direction.set(.45,.35,1);width=.49;height=.52
    }
    if(view==='Top tube'){target.set(.26,.87,0);direction.set(.24,.46,1);width=.52;height=.47}
    if(view==='Frame'){target.set(.14,.68,0);direction.set(-.06,-.16,1);width=.62;height=.54}
    if(view==='Handlebar'){target.copy(mount('Bar'));target.x+=.05;target.y-=.08
      direction.set(-.8,-.45,1);width=.68;height=.63}
    if(view==='Hoods'||view==='Grips'||view==='Levers'||view==='Bars'){
      target.copy(mount('Bar'));target.x+=.055
      direction.set(.22,1,.05);width=gravel ? .68 : .94;height=.52
    }
    if(view==='Brake hose'){
      target.copy(mount('Bar'));target.x+=.055;target.y-=.07
      direction.set(-.65,-.42,1);width=.56;height=.46
    }
    if(view==='Front tire'){
      target.copy(mount('Bar'));target.x+=.13;target.y-=.16
      direction.set(.1,.04,1);width=.55;height=.62
    }
    if(view==='Left fork'||view==='Right fork'){
      target.copy(front);target.y+=.18;target.x-=.08
      direction.set(.25,.1,view==='Left fork'?-1:1);width=.48;height=.48
    }
    if(view==='Down tube'){target.set(.13,.52,0);direction.set(.28,.15,1);width=.5;height=.46}
    if(view==='Under down tube'){target.set(.23,.40,0);direction.set(.42,.05,1);width=.52;height=.5}
    // Keep the complete bike clear of the toolbars. Close-ups fill the canvas.
    if(view==='Rear tire'){
      target.copy(rear);target.y*=2;target.x+=.04
      width=.58;height=.42
    }else if(views.indexOf(view)<4){
      height /= stage&&!scenery ? .95 : host.clientWidth<600 ? .72 : .83
      target.y+=.035
    }
    const distance=Math.max(width/camera.aspect,height)/(2*Math.tan(T.MathUtils.degToRad(camera.fov/2)))
    camera.position.copy(target).add(direction.setLength(distance))
    orbit.target.copy(target)
    orbit.update()
    request()
  }
  function resize() {
    if(!host.clientWidth || !host.clientHeight) return
    camera.aspect=host.clientWidth/host.clientHeight
    camera.updateProjectionMatrix()
    renderer.setSize(host.clientWidth,host.clientHeight)
    if(options.view) show(options.view)
    if(rig) render()
  }
  const observer=new ResizeObserver(resize)
  observer.observe(host)
  const gltf=loader()
  // A decoded model stays available for reinstall until replaced on its mount.
  const cached=new Map<string,{id:Assembly,root:T.Group}>()
  type Job={id:Assembly,controller:AbortController,commit?:()=>void,retry?:()=>void,stale?:boolean}
  const pending=new Map<string,Job>()
  const slotOf=(id:Assembly)=>registry[id].attachment.mount
  const selected=(id:Assembly)=>id==='Rear'||id==='Divide'?options.fitted===id:options.load[catalog[id].mount]===id
  const current=(id:Assembly)=>{
    const entry=cached.get(slotOf(id))
    return entry?.id===id?entry.root:undefined
  }
  function report(){
    const jobs=[...pending.values()]
    const job=jobs.find(j=>j.retry)??jobs[0]
    const installing=jobs.some(j=>j.commit&&!j.retry)
    status(job?{id:job.id,retry:job.retry,stale:job.stale,installing}:null)
  }
  function cancel(slot:string){
    pending.get(slot)?.controller.abort()
    pending.delete(slot)
  }
  function cancelAll(){
    for(const slot of pending.keys())cancel(slot)
  }
  async function prepare(id:Assembly,commit?:()=>void,retry=false){
    const slot=slotOf(id)
    cancel(slot)
    const controller=new AbortController()
    const job:Job={id,controller,commit}
    pending.set(slot,job)
    report()
    let root:T.Group|undefined
    try{
      const spec=fit[model].models[id]!
      const bytes=await modelBytes(spec,controller.signal,retry)
      if(controller.signal.aborted)return
      root=(await gltf.parseAsync(bytes,'')).scene
      if(controller.signal.aborted){disposeMeshes(root);return}
      node(root,registry[id].attachment.node)
      if(isShell(id))root=frameBag(root,model,id,rig!.mount('BB'))
      else if(spec.anchor)root.position.add(rig!.mount(spec.anchor))
      rig!.attach(root,slot==='Rear'?id:slot)
    }catch(error){
      if(root)disposeMeshes(root)
      if(!controller.signal.aborted){
        job.stale=error instanceof StaleCatalog
        job.retry=()=>void prepare(id,commit,true)
        report()
      }
      return
    }
    pending.delete(slot)
    const old=cached.get(slot)
    if(old){
      old.root.removeFromParent()
      disposeMeshes(old.root)
    }
    cached.set(slot,{id,root})
    commit?.()
    report()
    fitGear()
    request()
  }
  function fitGear(){
    for(const {id,root} of cached.values()){
      // The parent handles the rear assembly's exit animation.
      root.visible=selected(id)||(slotOf(id)==='Rear'&&!options.fitted&&shown===id)
    }
    const frame=options.load.Frame
    if(isShell(frame)){
      const bag=current(frame)
      for(const other of [options.load['Top tube'],options.load['Down tube'],options.load['Under down tube']]){
        const neighbor=other&&current(other)
        if(bag&&other&&neighbor)checkPair(pairKey(model,frame,other,options.drop),()=>intersects(bag,neighbor))
      }
    }
    canvas.dataset.shell=isShell(frame)&&current(frame)?frame:''
    canvas.dataset.gear=items.filter(id=>selected(id)&&current(id)).join(',')
  }
  function syncGear(){
    const ids:Assembly[]=Object.values(options.load)
    if(options.fitted)ids.push(options.fitted)
    for(const [slot,job] of pending){
      if(!job.commit&&!selected(job.id))cancel(slot)
      if(slot.endsWith(' arch')&&options.fitted!=='Rear')cancel(slot)
      if(['Rack top','Left rail','Right rail'].includes(slot)&&options.fitted!=='Divide')cancel(slot)
    }
    fitGear()
    report()
    return Promise.all(ids.filter(id=>!current(id)&&!pending.has(slotOf(id))).map(id=>prepare(id)))
  }
  const materials=new Map<T.MeshPhysicalMaterial,T.MeshPhysicalMaterial>()
  function repaint(){
    const finish=finishFor(options.paint)
    for(const [material,original] of materials){
      if(finish.id==='cherry'){
        material.copy(original)
      }else if(material.name==='Decal'){
        material.color.set(finish.ink)
      }else{
        material.color.set(finish.frame)
        material.metalness=finish.sheen==='anodized' ? .65 : original.metalness
        material.roughness=finish.sheen==='matte' ? .65 : finish.sheen==='anodized' ? .38 : original.roughness
        material.clearcoat=finish.sheen==='gloss' ? original.clearcoat : .05
      }
    }
  }
  const prefix=model==='blur-m'?'./':'./'+model+'/'
  canvas.dataset.model=model
  gltf.loadAsync(prefix+(model==='blur-m'?'blur':'bike')+'.glb').then(async bike=>{
    if(disposed){disposeMeshes(bike.scene);return}
    rig=assemble(bike.scene,bikes[model].wheelbase,gravel)
    if(!gravel){
      bike.scene.traverse(obj=>{
        if(!(obj instanceof T.Mesh))return
        for(const m of [obj.material].flat()){
          if((m.name==='Frame - Gloss Tart Cherry'||m.name==='Decal')&&!materials.has(m))
            materials.set(m,m.clone())
        }
      })
      repaint()
    }
    bikeRoot=bike.scene
    bikeRoot.updateMatrixWorld()
    highlight(options.view)
    scene.add(bike.scene)
    await syncGear()
    if(disposed)return
    for(const axle of [rig.front,rig.rear]){
      const patch=new T.Mesh(new T.PlaneGeometry(.48,.15),shadow)
      patch.rotation.x=-Math.PI/2
      patch.position.x=axle.x
      scene.add(patch)
    }
    rear.snap(Number(!!options.fitted))
    dropper.snap(options.drop)
    positionRig()
    resize()
    performance.mark('rig-visible')
    ready()
  }).catch(e=>{if(!disposed){console.error(e);fail()}})
  return {
    scenery(visible:boolean){scenery=visible;request()},
    choose(id:Assembly,commit:()=>void){
      const slot=slotOf(id)
      cancel(slot)
      // A rack change invalidates outstanding installs on its rails and deck.
      if(slot==='Rear'||slot==='Saddle'){
        for(const key of ['Rear','Saddle','Left arch','Right arch','Rack top','Left rail','Right rail'])cancel(key)
      }
      if(selected(id)||current(id)){report();commit()}
      else void prepare(id,commit)
    },
    cancelAll,
    update(next:Options,restoring=false) {
      const changed=options.view!==next.view
      const travelChanged=options.drop!==next.drop
      const recolour=options.paint!==next.paint
      const changedGear=options.load!==next.load||options.fitted!==next.fitted
      const now=performance.now()
      rear.to(Number(!!next.fitted),now,reduced.matches)
      dropper.to(next.drop,now,reduced.matches)
      options=next
      if(restoring)cancelAll()
      if(rig&&(restoring||changedGear))void syncGear()
      else if(travelChanged)fitGear()
      if(recolour)repaint()
      orbit.autoRotate=next.spin
      if(changed)highlight(next.view)
      if(changed && next.view) show(next.view)
      request()
    },
    reset(){show('Overview')},
    zoom(factor:number) {
      manual()
      camera.position.sub(orbit.target).multiplyScalar(factor).add(orbit.target)
      orbit.update()
      request()
    },
    dispose(){
      disposed=true
      cancelAll()
      cancelAnimationFrame(frame)
      observer.disconnect()
      orbit.dispose()
      highlights.clear()
      accent.dispose()
      disposeMeshes(scene)
      materials.forEach(m=>m.dispose())
      shadow.map?.dispose()
      env.dispose()
      renderer.dispose()
      canvas.remove()
    }
  }
}
