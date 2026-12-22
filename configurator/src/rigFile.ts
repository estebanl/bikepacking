import {finishes,type Paint} from './paint.ts'
import {MountError,assemblies,type Assembly,unavailableReason,catalog,bikeInfo,isGravel,validateRig,bikes,models,type Model,type Loadout,type Rear,type Payload} from './catalog.ts'

export type Rig = {
  model?:Model
  paint?:Paint
  load:Loadout
  fitted:Rear|null
  drop:number
  payload:Payload
  bottleGrams?:number
}
const packId='tailfin-fixed-alloy-fast-release'
const divideId='old-man-mountain-divide'
const invalid='Invalid rig data. Check the link or saved setup.'

export function serialize({model='blur-m',paint,load,fitted,drop,payload,bottleGrams}:Rig){
  return JSON.stringify({v:1,paint,bike:bikeInfo(model).key,size:bikes[model].size,rear:fitted==='Divide'?divideId:fitted?packId:null,load,drop,payload,bottleGrams})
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
  const model=models.find(id=>bikeInfo(id).key===data.bike&&bikes[id].size===data.size)
  if(!model)throw Error('This bike or size is unavailable.')
  if(data.rear!==null&&data.rear!==packId&&data.rear!==divideId)throw Error('This rear assembly is unavailable.')
  const {load,drop,payload,bottleGrams}=data
  if(Object.keys(data).some(k=>!['v','paint','bike','size','rear','load','drop','payload','bottleGrams'].includes(k))||
    !record(load)||!record(payload)||typeof drop!=='number'||
    (bottleGrams!==undefined&&typeof bottleGrams!=='number'))throw Error(invalid)
  const paint=finishes.find(f=>f.id===data.paint)?.id
  if(data.paint!==undefined&&(!paint||isGravel(model)))throw Error(invalid)
  const rig:Rig={...(paint?{paint}:{}),load:load as Loadout,drop,payload:payload as Payload,bottleGrams,fitted:data.rear===packId?'Rear':data.rear===divideId?'Divide':null}
  // Run the same catalog, mount, travel and mass checks before changing any state.
  try{validateRig(rig.load,rig.fitted,drop,rig.payload,bottleGrams,model)}
  catch(error){
    if(error instanceof MountError)throw Error('Unavailable gear. '+error.message)
    throw Error('Unavailable gear, incompatible mount, or invalid travel or payload.')
  }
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
  if(params.has('gear')&&!unavailableReason(model,'Roll'))load.Handlebar='Roll'
  return {...(model==='blur-m'?{}:{model}),load,
    fitted:params.has('divide')?'Divide':params.has('pack')?'Rear':null,payload:{},drop:0,bottleGrams:undefined}
}

export function changeBike(rig:Rig,model:Model){
  const load={...rig.load}, payload={...rig.payload}
  const removed:string[]=[]
  let drop=rig.drop
  for(const id of Object.values(load)){
    const reason=unavailableReason(model,id,rig.fitted)
    if(!reason)continue
    delete load[catalog[id].mount]
    delete payload[id]
    removed.push((id==='Roll'?'Bar Cage':catalog[id].name)+' and contents removed. '+reason)
  }
  if(isGravel(model)){
    if(drop)removed.push('Dropper reset for the fixed seatpost.')
    drop=0
  }
  validateRig(load,rig.fitted,drop,payload,rig.bottleGrams,model)
  return {model,paint:isGravel(model)?undefined:rig.paint,load,payload,drop,notice:removed.join(' ')}
}

export function toggleItem({model='blur-m',load,fitted,payload,bottleGrams}:Rig,id:Assembly){
  const contents={...payload}
  const next={...load}
  if(id==='Rear'||id==='Divide'||id==='SeatBag'){
    const host=id==='SeatBag'||fitted===id?null:id
    if(fitted)delete contents[fitted]
    for(const bag of Object.values(load)){
      if(unavailableReason(model,bag,host)||bag==='SeatBag'){
        delete next[catalog[bag].mount]
        delete contents[bag]
      }
    }
    if(id==='SeatBag'&&!load.Saddle)next.Saddle=id
    return {load:next,fitted:host,payload:contents}
  }
  const reason=unavailableReason(model,id,fitted)
  if(reason)throw new MountError(reason)
  const slot=catalog[id].mount
  const previous=load[slot]
  const reposition=slot==='Down tube'&&previous&&previous!==id&&catalog[previous].litres===catalog[id].litres
  if(previous)delete contents[previous]
  if(previous===id)delete next[slot]
  else {
    next[slot]=id
    if(reposition){
      if(payload[previous])contents[id]=payload[previous]
    }else if(slot==='Down tube'&&catalog[id].litres>0)contents[id]=catalog[id].litres*1000
  }
  return {load:next,fitted,payload:contents,bottleGrams:slot==='Down tube'&&!reposition?undefined:bottleGrams}
}

// Derive the preview from the same transition that commits the swap.
export function removalPreview(rig:Rig,id:Assembly){
  if(id!=='Rear'&&id!=='Divide'&&id!=='SeatBag'&&catalog[id].mount!=='Handlebar')return ''
  const next=toggleItem(rig,id)
  const removed:Assembly[]=Object.values(rig.load).filter(item=>next.load[catalog[item].mount]!==item)
  if(rig.fitted&&next.fitted!==rig.fitted)removed.unshift(rig.fitted)
  if(removed.length===1&&removed[0]===id&&!rig.payload[id])return ''
  return removed.map(item=>assemblies[item].name+(rig.payload[item]?' + '+rig.payload[item]+' g cargo':'')).join(', ')
}
