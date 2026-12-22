import {checkPair,pairKey} from './pairs'
import {intersects} from './intersection'
import {pilotEnabled,isShell,release,type Shell} from './arkel'
import {frameBag} from './frameBag'
import type {Rear} from './catalog'
import {finishFor,type Paint} from './paint'
import {rockies} from './rockies'
import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {assemble, loader, node} from './rig'

import {obstacles} from './clearance.js'
import {parts,bikeInfo,isGravel,bikes,fit,type Model,mounts,items,catalog,type Loadout} from './catalog'

export const views = ['Overview','Drive side','Left side','Rear','Axle','Seatpost',...mounts,...parts] as const
export type View = typeof views[number]
export type Options = { paint?:Paint, view:View|null, fitted:Rear|null, drop:number, spin:boolean, load:Loadout }
export type Studio = ReturnType<typeof studio>

export type ShellStatus={id:Shell,retry?:()=>void}|null
function assetURL(id:Shell){
  const base=import.meta.env.VITE_GEAR_BASE_URL || '.'
  return new URL(base.replace(/\/+$/,'')+'/'+release+'/'+id+'.glb',document.baseURI)
}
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

export function studio(model:Model,host:HTMLElement, manual:()=>void, ready:()=>void, fail:()=>void,status:(s:ShellStatus)=>void=()=>{}) {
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
  let frame=0, last=0, progress=0, stroke=0, disposed=false
  const render=()=>{
    // Keep the full sky inside the camera's far plane at every zoom level.
    skyDome.position.copy(camera.position)
    // Keep underside inspection unobstructed when orbiting below the tires.
    terrain.visible=camera.position.y>=0
    fill.intensity=2.4*T.MathUtils.smoothstep(orbit.getPolarAngle(),Math.PI/2,2.15)
    renderer.render(scene,camera)
    canvas.dataset.view=options.view??'Manual'
  }
  const request=()=>{ if(!frame) frame=requestAnimationFrame(tick) }
  orbit.addEventListener('change',request)
  let shown:Rear='Rear'
  function positionRig() {
    if(!rig)return
    if(options.fitted)shown=options.fitted
    canvas.dataset.rear=progress?shown:''
    rig.install(progress*progress*(3-2*progress),shown)
    rig.drop(stroke)
    canvas.dataset.fitted=progress===1?"true":progress===0?"false":"moving"
    canvas.dataset.drop=String(stroke)
  }
  function tick(time:number) {
    frame=0
    if(!rig || disposed) return
    const dt=Math.min(.05,(time-last)/1000)
    last=time
    function approach(x:number,y:number,speed:number) {
      return reduced.matches ? y : x+T.MathUtils.clamp(y-x,-dt*speed,dt*speed)
    }
    progress=approach(progress,Number(!!options.fitted),1.9)
    stroke=approach(stroke,options.drop,350)
    positionRig()
    if(orbit.autoRotate) orbit.update(dt)
    render()
    if(progress!==Number(!!options.fitted) || stroke!==options.drop || orbit.autoRotate) request()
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
    if(view==='Down tube'){target.set(.13,.52,0);direction.set(.28,.15,1);width=.5;height=.46}
    // Keep the complete bike clear of the toolbars. Close-ups fill the canvas.
    if(views.indexOf(view)<4){
      height /= host.clientWidth<600 ? .72 : .83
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
  let gear:T.Group|undefined
  // Keep one decoded shell per viewer. A swap only evicts it after successful decoding.
  let cached:{id:Shell,bag:T.Group}|undefined
  let pending:AbortController|undefined
  function cancelShell(){
    pending?.abort()
    pending=undefined
    status(null)
  }
  async function prepare(id:Shell,commit?:()=>void){
    cancelShell()
    if(cached?.id===id){commit?.();return}
    const controller=pending=new AbortController()
    status({id})
    let shell:T.Group|undefined
    try{
      const response=await fetch(assetURL(id),{signal:controller.signal})
      if(!response.ok)throw Error(String(response.status))
      const bytes=await response.arrayBuffer()
      if(controller.signal.aborted)return
      shell=(await gltf.parseAsync(bytes,'')).scene
      if(controller.signal.aborted){disposeMeshes(shell);return}
      node(shell,id)
      const bag=frameBag(shell,model,id,rig!.mount('BB'))
      if(cached){
        cached.bag.removeFromParent()
        disposeMeshes(cached.bag)
      }
      cached={id,bag}
      scene.add(bag)
    }catch{
      if(shell)disposeMeshes(shell)
      if(!controller.signal.aborted){
        pending=undefined
        status({id,retry:()=>prepare(id,commit)})
      }
      return
    }
    pending=undefined
    status(null)
    commit?.()
    fitGear()
    request()
  }
  function syncShell(){
    if(!pilotEnabled || !gear)return
    cancelShell()
    const id=options.load.Frame
    if(isShell(id) && id!==cached?.id)void prepare(id)
  }
  function checkNeighbors(){
    if(!gear||!cached||cached.id!==options.load.Frame)return
    const {id,bag}=cached
    if(!fit[model].pilot[id])return
    const bundle=gear
    for(const other of [options.load['Top tube'],options.load['Down tube']]){
      if(other)checkPair(pairKey(model,id,other,options.drop),()=>intersects(bag,node(bundle,other)))
    }
  }
  function fitGear() {
    checkNeighbors()
    if(!gear) return
    if(cached)cached.bag.visible=options.load.Frame===cached.id
    canvas.dataset.shell=cached?.bag.visible?cached.id:''
    const visible=items.filter(id=>{
      if(!fit[model].supported.includes(id))return false
      const part=node(gear!,id)
      const selected=options.load[catalog[id].mount]===id
      part.visible=selected && cached?.id!==id
      return selected
    })
    canvas.dataset.gear=visible.join(',')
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
  Promise.all([model==='blur-m'?'blur':'bike','pack','gear','divide'].map(id=>gltf.loadAsync(prefix+id+'.glb'))).then(([bike,pack,accessories,divide])=>{
    if(disposed){[bike,pack,accessories,divide].forEach(g=>disposeMeshes(g.scene));return}
    rig=assemble(bike.scene,pack.scene,bikes[model].wheelbase,gravel,divide.scene,accessories.scene)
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
    gear=accessories.scene
    syncShell()
    fitGear()
    scene.add(bike.scene,pack.scene,gear,divide.scene)
    for(const axle of [rig.front,rig.rear]){
      const patch=new T.Mesh(new T.PlaneGeometry(.48,.15),shadow)
      patch.rotation.x=-Math.PI/2
      patch.position.x=axle.x
      scene.add(patch)
    }
    progress=Number(!!options.fitted)
    stroke=options.drop
    positionRig()
    resize()
    performance.mark('rig-visible')
    ready()
  }).catch(e=>{if(!disposed){console.error(e);fail()}})
  return {
    chooseFrame(id:string,commit:()=>void){
      if(pilotEnabled && isShell(id) && options.load.Frame!==id)void prepare(id,commit)
      else {cancelShell();commit()}
    },
    cancelShell,
    update(next:Options,restoring=false) {
      const changed=options.view!==next.view
      const refit=options.load!==next.load || options.drop!==next.drop
      const recolour=options.paint!==next.paint
      const changedFrame=options.load.Frame!==next.load.Frame
      options=next
      if(changedFrame || restoring)syncShell()
      if(recolour)repaint()
      if(refit) fitGear()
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
      pending?.abort()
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
