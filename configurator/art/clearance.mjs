import {writeFile} from 'node:fs/promises'
import {Matrix4} from 'three'
import {asset,surface} from './surface.mjs'
import {obstacles} from '../src/clearance.js'
import bikes from '../src/bikes.json' with {type:'json'}

const identity=new Matrix4()
const report={}
for(const model of Object.keys(bikes)){
  const prefix=model==='blur-m'?'':model+'/'
  const bike=await asset(prefix?prefix+'bike':'blur')
  const {default:contacts}=await import('../src/'+(prefix?'fit/'+prefix:'')+'contacts.json',{with:{type:'json'}})
  const targets=Object.entries(obstacles).map(([label,re])=>[label,surface(bike,name=>re.test(name))])
  const checks=report[model]={}
  const hoods=targets.find(([label])=>label==='Hoods')[1]
  if(hoods){
    const p=hoods.attributes.position
    let left=-Infinity,right=Infinity
    for(let i=0;i<p.count;i++){
      const z=p.getZ(i)
      if(z<0)left=Math.max(left,z)
      else right=Math.min(right,z)
    }
    if(Number.isFinite(right-left))checks.hoodWidth=Math.round(1000*(right-left))
  }
  for(const id of ['Roll','Pack9','PackQR']){
    if(!contacts[id])continue
    const pack=await asset(prefix+id)
    const full=surface(pack)
    // Only exclude the bar interface when checking against the bar itself.
    const free=surface(pack,name=>!/^(Split_clamp|Cage_arm|Bar_strap|Foam_spacer|Bar_Lock_loop|Bar_Lock_arm)/.test(name))
    const gaps=checks[id]={}
    for(const [label,target] of targets){
      const bag=label==='Bars'?free:full
      if(!bag||!target)continue
      const {distance}=bag.boundsTree.closestPointToGeometry(target,identity,{},null,1e-9)
      gaps[label]=distance===0?'interference':Math.round(distance*1000)
    }
  }
  console.log(model,checks)
}
await writeFile(new URL('../src/clearance.json',import.meta.url),JSON.stringify(report,null,2)+'\n')
