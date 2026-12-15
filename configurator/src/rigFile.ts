import {finishes,type Paint} from './paint.ts'
import {estimate,bikes,models,type Model,type Loadout,type Payload} from './catalog.ts'

export type Rig = {
  model?:Model
  paint?:Paint
  load:Loadout
  fitted:boolean
  drop:number
  payload:Payload
  bottleGrams?:number
}
function bikeId(model:Model){
  return model==='stigmata-m'?'santa-cruz-stigmata-2027-apex':'santa-cruz-blur-2027-xx-axs-fa-rsv'
}
const packId='tailfin-fixed-alloy-fast-release'
const invalid='Invalid rig data. Check the link or saved setup.'

export function serialize({model='blur-m',paint,load,fitted,drop,payload,bottleGrams}:Rig){
  return JSON.stringify({v:1,paint,bike:bikeId(model),size:bikes[model].size,rear:fitted?packId:null,load,drop,payload,bottleGrams})
}

function record(value:unknown):value is Record<string,unknown>{
  return typeof value==='object' && value!==null && !Array.isArray(value)
}

export function deserialize(raw:string):Rig{
  if(raw.length>2048)throw Error(invalid)
  let data:unknown
  try{data=JSON.parse(raw)}catch{throw Error(invalid)}
  if(!record(data))throw Error(invalid)
  if(data.v!==1)throw Error('Unsupported rig version.')
  const model=models.find(id=>bikeId(id)===data.bike&&bikes[id].size===data.size)
  if(!model)throw Error('This bike or size is unavailable.')
  if(data.rear!==null&&data.rear!==packId)throw Error('This rear assembly is unavailable.')
  const {load,drop,payload,bottleGrams}=data
  if(Object.keys(data).some(k=>!['v','paint','bike','size','rear','load','drop','payload','bottleGrams'].includes(k))||
    !record(load)||!record(payload)||typeof drop!=='number'||
    (bottleGrams!==undefined&&typeof bottleGrams!=='number'))throw Error(invalid)
  const paint=finishes.find(f=>f.id===data.paint)?.id
  if(data.paint!==undefined&&(!paint||model==='stigmata-m'))throw Error(invalid)
  const rig={...(paint?{paint}:{}),load:load as Loadout,drop,payload:payload as Payload,bottleGrams,fitted:data.rear===packId}
  // Run the same catalog, mount, travel and mass checks before changing any state.
  try{estimate(rig.load,rig.fitted,drop,rig.payload,bottleGrams,model)}
  catch{throw Error('Unavailable gear, incompatible mount, or invalid travel or payload.')}
  return model==='blur-m'?rig:{...rig,model}
}

export function link(rig:Rig,url:URL){
  return url.origin+url.pathname+'#rig='+encodeURIComponent(serialize(rig))
}

export function readURL(url:URL):Rig{
  if(url.hash.startsWith('#rig')){
    if(!url.hash.startsWith('#rig='))throw Error(invalid)
    let raw:string
    try{raw=decodeURIComponent(url.hash.slice(5))}catch{throw Error(invalid)}
    return deserialize(raw)
  }
  const params=url.searchParams
  const model=models.find(m=>m===(params.get('bike')??'blur-m'))
  if(!model)throw Error('This bike or size is unavailable.')
  const load:Loadout=params.has('gear')?{Frame:'Half','Top tube':'Zip08','Down tube':'Bottle'}:{}
  if(params.has('gear')&&model!=='stigmata-m')load.Handlebar='Roll'
  return {...(model==='blur-m'?{}:{model}),load,
    fitted:params.has('pack'),payload:{},drop:0,bottleGrams:undefined}
}

export function changeBike(rig:Rig,model:Model){
  const load={...rig.load}, payload={...rig.payload}
  const removed:string[]=[]
  let drop=rig.drop
  if(model==='stigmata-m'){
    if(load.Handlebar){
      delete load.Handlebar
      delete payload.Roll
      removed.push('Bar Cage and contents removed. The modeled roll is wider than the space between the hoods.')
    }
    if(drop)removed.push('Dropper reset for the fixed seatpost.')
    drop=0
  }
  estimate(load,rig.fitted,drop,payload,rig.bottleGrams,model)
  return {model,paint:model==='stigmata-m'?undefined:rig.paint,load,payload,drop,notice:removed.join(' ')}
}
