import {assemblies,estimate,type Assembly,type Payload} from './catalog.ts'
import type {Item} from './inventory.ts'
import type {Rig} from './rigFile.ts'

export type Assignment={item:string,bag:Assembly,quantity:number}

export function bagIds(rig:Rig):Assembly[]{
  const ids:Assembly[]=Object.values(rig.load).filter(id=>id!==rig.load['Down tube']&&assemblies[id].litres>0)
  if(rig.fitted==='Rear')ids.push('Rear')
  return ids
}

export function packedLoad(rig:Rig,items:Item[],assignments:Assignment[]){
  const bags=bagIds(rig).map(id=>({id,manual:rig.payload[id]??0,grams:0,ml:0,unknown:!!rig.payload[id]}))
  const remaining=new Map(items.map(item=>[item.id,item.quantity]))
  const assigned:Payload={}
  const payload={...rig.payload}
  if(!Array.isArray(assignments))throw Error('Invalid bag assignments.')
  for(const entry of assignments){
    const item=items.find(i=>i.id===entry.item)
    const bag=bags.find(b=>b.id===entry.bag)
    const n=entry.quantity
    if(!item||!bag||!Number.isSafeInteger(n)||n<=0)throw Error('Invalid bag assignment.')
    const left=remaining.get(item.id)!-n
    if(left<0)throw Error('Unassign some '+item.name+' before reducing the quantity.')
    remaining.set(item.id,left)
    bag.grams+=n*item.grams
    if(item.ml===undefined)bag.unknown=true
    else bag.ml+=n*item.ml
    assigned[bag.id]=bag.grams
    payload[bag.id]=bag.manual+bag.grams
    if(payload[bag.id]!>99999)throw Error(assemblies[bag.id].name+' exceeds the 99,999 g payload limit.')
  }
  const result=estimate(rig.load,rig.fitted,rig.drop,payload,rig.bottleGrams,rig.model)
  return {bags,remaining,assigned,result,loaded:{...rig,payload}}
}

// Shared rigs contain combined grams. Only the private history entry tracks the split.
export function manualRig(rig:Rig,assigned:Payload){
  const payload={...rig.payload}
  for(const id of bagIds(rig)){
    if(!assigned[id])continue
    const manual=(payload[id]??0)-assigned[id]!
    if(manual)payload[id]=manual
    else delete payload[id]
  }
  return {...rig,payload}
}
