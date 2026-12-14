import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js'
import {assemble, loader} from './rig'

export const views = ['Overview','Drive side','Left side','Rear','Axle','Seatpost'] as const
export type View = typeof views[number]
export type Options = { view:View|null, fitted:boolean, drop:number, spin:boolean }
export type Studio = ReturnType<typeof studio>

export function studio(host:HTMLElement, manual:()=>void, ready:()=>void, fail:()=>void) {
  const renderer = new T.WebGLRenderer({antialias:true,alpha:true})
  renderer.setPixelRatio(Math.min(devicePixelRatio,2))
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.02
  const canvas = renderer.domElement
  canvas.setAttribute('aria-label','Interactive Santa Cruz Blur. Drag to orbit, pinch or scroll to zoom.')
  host.append(canvas)
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(28,1,.005,40)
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
  scene.add(key)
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
  let options:Options={view:'Overview',drop:0,fitted:false,spin:false}
  let frame=0, last=0, progress=0, stroke=0, disposed=false
  const render=()=>{
    renderer.render(scene,camera)
    canvas.dataset.view=options.view??'Manual'
  }
  const request=()=>{ if(!frame) frame=requestAnimationFrame(tick) }
  orbit.addEventListener('change',request)
  function positionRig() {
    if(!rig)return
    rig.install(progress*progress*(3-2*progress))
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
    progress=approach(progress,+options.fitted,1.9)
    stroke=approach(stroke,options.drop,350)
    positionRig()
    if(orbit.autoRotate) orbit.update(dt)
    render()
    if(progress!==+options.fitted || stroke!==options.drop || orbit.autoRotate) request()
  }
  function show(view:View) {
    if(!rig) return
    const {rear,front,mount}=rig
    const target=rear.clone().lerp(front,.5)
    target.y=.51
    let width=2.14,height=1.22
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
    // Keep the complete bike clear of the toolbars. Close-ups fill the canvas.
    if(view!=='Axle' && view!=='Seatpost'){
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
  Promise.all(['blur','pack'].map(id=>gltf.loadAsync('./'+id+'.glb'))).then(([bike,pack])=>{
    if(disposed) return
    rig=assemble(bike.scene,pack.scene)
    scene.add(bike.scene,pack.scene)
    for(const axle of [rig.front,rig.rear]){
      const patch=new T.Mesh(new T.PlaneGeometry(.48,.15),shadow)
      patch.rotation.x=-Math.PI/2
      patch.position.x=axle.x
      scene.add(patch)
    }
    progress=+options.fitted
    stroke=options.drop
    positionRig()
    resize()
    performance.mark('rig-visible')
    ready()
  }).catch(e=>{console.error(e);fail()})
  return {
    update(next:Options) {
      const changed=options.view!==next.view
      options=next
      orbit.autoRotate=next.spin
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
      cancelAnimationFrame(frame)
      observer.disconnect()
      orbit.dispose()
      scene.traverse(o=>{
        if(o instanceof T.Mesh){
          o.geometry.dispose()
          for(const m of [o.material].flat()) m.dispose()
        }
      })
      shadow.map?.dispose()
      env.dispose()
      renderer.dispose()
      canvas.remove()
    }
  }
}
