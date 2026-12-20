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

/** @param {import('three').Group} bike @param {import('three').Group} pack @param {import('three').Group} [divide] @param {import('three').Group} [gear] */
export function assemble(bike, pack, wheelbase=1178, rigid=false, divide, gear) {
  const point = (root, name) => node(root, name).getWorldPosition(new Vector3())
  const mount = key => point(bike, 'Mount' + key)
  const socket = key => point(pack, 'Socket' + key)
  const rear = mount('Rear'), front = mount('Front')
  const offset = rear.clone().sub(socket('Rear'))
  pack.position.add(offset)
  if (divide) divide.position.add(rear.clone().sub(point(divide,'DivideSocket')))
  const rackPosition = divide?.position.clone()
  const installed = pack.position.clone()
  for (const key of ['Left','Right','Post']) {
    if (mount(key).distanceTo(socket(key)) > .0005) throw Error('Mount mismatch ' + key)
  }
  const bounds = new Box3().setFromObject(bike,true)
  if (Math.abs(front.distanceTo(rear)-wheelbase/1000) > .0001 || Math.abs(bounds.min.y) > .0005)
    throw Error('Unexpected bicycle scale or ground height')
  const carriage = new Group()
  bike.add(carriage)
  for (const id of ['Saddle','Saddle_Rails','Saddle_Clamp','Dropper_Stanchion','MountSeat'])
    if(!rigid) carriage.attach(node(bike,id))
  const axis = mount('Collar').sub(mount('Seat')).normalize()
  const seatBag = gear && node(gear,'SeatBag')
  const axle = node(bike,'Rear_Axle')
  return {
    front, rear, mount, bounds,
    drop(mm) {
      carriage.position.copy(axis).multiplyScalar(mm/1000)
      seatBag?.position.copy(carriage.position)
    },
    install(progress, selection='Rear') {
      axle.visible = progress < 1
      pack.visible = progress > 0 && selection==='Rear'
      if(divide) divide.visible = progress > 0 && selection==='Divide'
      const rack = selection==='Divide' && divide
      const active = rack || pack
      active.position.copy(rack && rackPosition ? rackPosition : installed).addScaledVector(new Vector3(-.16,.29,0),1-progress)
    }
  }
}
