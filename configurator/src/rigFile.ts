import {estimate,type Loadout,type Payload} from './catalog.ts'

export type Rig = {
  load:Loadout
  fitted:boolean
  drop:number
  payload:Payload
  bottleGrams?:number
}
const bike='santa-cruz-blur-2027-xx-axs-fa-rsv'
const packId='tailfin-fixed-alloy-fast-release'
const invalid='Invalid rig data. Check the link or saved setup.'

export function serialize({load,fitted,drop,payload,bottleGrams}:Rig){
  return JSON.stringify({v:1,bike,size:'M',rear:fitted?packId:null,load,drop,payload,bottleGrams})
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
  if(data.bike!==bike||data.size!=='M')throw Error('This bike or size is unavailable.')
  if(data.rear!==null&&data.rear!==packId)throw Error('This rear assembly is unavailable.')
  const {load,drop,payload,bottleGrams}=data
  if(Object.keys(data).some(k=>!['v','bike','size','rear','load','drop','payload','bottleGrams'].includes(k))||
    !record(load)||!record(payload)||typeof drop!=='number'||
    (bottleGrams!==undefined&&typeof bottleGrams!=='number'))throw Error(invalid)
  const rig={load:load as Loadout,drop,payload:payload as Payload,bottleGrams,fitted:data.rear===packId}
  // Run the same catalog, mount, travel and mass checks before changing any state.
  try{estimate(rig.load,rig.fitted,drop,rig.payload,bottleGrams)}
  catch{throw Error('Unavailable gear, incompatible mount, or invalid travel or payload.')}
  return rig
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
  return {load:params.has('gear')?{Frame:'Half','Top tube':'Zip08',Handlebar:'Roll','Down tube':'Bottle'}:{},
    fitted:params.has('pack'),payload:{},drop:0,bottleGrams:undefined}
}
