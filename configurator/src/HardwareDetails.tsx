import {hardware,type Assembly} from './catalog'
import {removalPreview,type Rig} from './rigFile'

export function HardwareDetails({rig,id}:{rig:Rig,id:Assembly}){
  const {requires,supplied,separate,check}=hardware[id]
  const removed=removalPreview(rig,id)
  return <div className="hardware">
    <p>Requires {requires} · Includes {supplied}</p>
    {separate&&<p>Buy separately · {separate}</p>}
    <p>Unverified · {check}</p>
    {removed&&<p className="hit">Removes {removed}</p>}
  </div>
}
