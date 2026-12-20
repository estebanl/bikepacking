import {hardware,type Assembly} from './catalog'
import {removalPreview,type Rig} from './rigFile'

export function Requirements({id}:{id:Assembly}){
  const {requires,supplied,separate}=hardware[id]
  return <>
    <p>Requires {requires} · Includes {supplied}</p>
    {separate&&<p>Buy separately · {separate}</p>}
  </>
}

export function HardwareDetails({rig,id}:{rig:Rig,id:Assembly}){
  const removed=removalPreview(rig,id)
  return <div className="hardware">
    <Requirements id={id}/>
    <p>Unverified · {hardware[id].check}</p>
    {removed&&<p className="hit">Removes {removed}</p>}
  </div>
}
