import {Box3, Group, Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'

export function loader() {
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
}

/** @param {import('three').Object3D} root @param {string} name */
export function node(root, name) {
  const obj = root.getObjectByName(name)
  if (!obj) throw Error('Missing part ' + name)
  return obj
}

export function assemble(bike, wheelbase=1178, rigid=false) {
  const point = (root, name) => node(root, name).getWorldPosition(new Vector3())
  const mount = key => point(bike, 'Mount' + key)
  const rear = mount('Rear'), front = mount('Front')
  const bounds = new Box3().setFromObject(bike,true)
  if (Math.abs(front.distanceTo(rear)-wheelbase/1000) > .0001 || Math.abs(bounds.min.y) > .0005)
    throw Error('Unexpected bicycle scale or ground height')
  const carriage = new Group()
  const racks = {Rear:new Group(), Divide:new Group()}
  bike.add(carriage,racks.Rear,racks.Divide)
  for (const id of ['Saddle','Saddle_Rails','Saddle_Clamp','Dropper_Stanchion','MountSeat'])
    if(!rigid) carriage.attach(node(bike,id))
  const axis = mount('Collar').sub(mount('Seat')).normalize()
  const axle = node(bike,'Rear_Axle')
  return {
    front, rear, mount, bounds,
    // Align in the resting datum before parenting, even during a moving install.
    attach(root, slot) {
      if(slot==='Rear'||slot==='Divide'){
        const socket = slot==='Rear'?'SocketRear':'DivideSocket'
        root.position.add(rear.clone().sub(point(root,socket)))
        if(slot==='Rear')for(const key of ['Left','Right','Post']){
          if(mount(key).distanceTo(point(root,'Socket'+key))>.0005)throw Error('Mount mismatch '+key)
        }
        racks[slot].add(root)
      }else if(slot==='Saddle')carriage.add(root)
      else if(slot.endsWith(' arch'))racks.Rear.add(root)
      else if(['Rack top','Left rail','Right rail'].includes(slot))racks.Divide.add(root)
      else bike.add(root)
    },
    drop(mm) {
      carriage.position.copy(axis).multiplyScalar(mm/1000)
    },
    install(progress, selection='Rear') {
      axle.visible = progress < 1
      for(const [key,group] of Object.entries(racks)){
        group.visible = progress > 0 && selection===key
        group.position.set(-.16,.29,0).multiplyScalar(1-progress)
      }
    }
  }
}
