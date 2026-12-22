import * as T from 'three'
import {placement,type Shell} from './arkel.ts'
import type {Model} from './catalog.ts'

export function frameBag(shell:T.Group,model:Model,id:Shell,bb:T.Vector3){
  const {origin,slope,straps,sections}=placement(model,id)
  const bag=new T.Group()
  // Work in local mm inside the group. The viewer and decoded GLB use metres.
  bag.scale.setScalar(.001)
  bag.rotation.z=slope
  bag.position.fromArray(origin).multiplyScalar(.001).add(bb)
  shell.scale.multiplyScalar(1000)
  bag.add(shell)
  const material=new T.MeshStandardMaterial({color:0x191a1c,roughness:.84})
  for(const x of straps){
    // Cross sections are radial samples about a point 15 mm below the tube top.
    const radii=sections[x]
    const points=radii.map((r,i)=>{
      const angle=i*2*Math.PI/radii.length
      return new T.Vector3(0,-15+(r+1.4)*Math.cos(angle),-(r+1.4)*Math.sin(angle))
    })
    const band=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points,true),96,1.5,8,true),material)
    // Match the original 16 mm webbing width along the top tube.
    band.scale.x=8/1.5
    band.position.x=x
    band.name='Frame_band'
    bag.add(band)
    function box(name:string,w:number,h:number,d:number,y:number,z=0){
      const part=new T.Mesh(new T.BoxGeometry(w,h,d),material)
      part.name=name
      part.position.set(x,y,z)
      bag.add(part)
    }
    const bottom=-15-radii[16]
    box('V_mount',30,7,28,bottom-3)
    box('Keeper',22,10,6,-15,points[24].z+3.5)
    box('Mount_tab',20,Math.abs(bottom+50),24,(bottom-4-54)/2)
  }
  return bag
}
