import {isShell} from './arkel.ts'
import {obstacles} from './clearance.js'
import bikes from './bikes.json' with {type:'json'}
import generated from './fit.generated.json' with {type:'json'}
import {pairKey,readPair,type PairState} from './pairs.ts'
import registry from './registry.generated.json' with {type:'json'}

export type Assembly=keyof typeof registry
export type Rear='Rear'|'Divide'
export type Item=Exclude<Assembly,Rear>
export const variants=Object.keys(registry) as Assembly[]
export const items=variants.filter((id):id is Item=>id!=='Rear'&&id!=='Divide')
export const selectable=([...items,'Rear','Divide'] as const).filter(id=>!registry[id].retired)
export {registry}
const rear=registry.Rear
export const pack={
  name:rear.name,...rear.pack,...rear.dimensionsMm,url:rear.source
}
export const divide={
  name:registry.Divide.name,grams:registry.Divide.grams,litres:registry.Divide.litres,url:registry.Divide.source
}

export const mounts = ['Top tube','Frame','Handlebar','Down tube','Under down tube','Left fork','Right fork'] as const
export const rackBags=['RackTop','PanLeft','PanRight'] as const
export const rearBags=['SeatBag',...rackBags,'CargoArchLeftSmall','CargoArchLeftLarge','CargoArchRightSmall','CargoArchRightLarge'] as const
type RearBag=typeof rearBags[number]
export type Mount = typeof mounts[number]|'Saddle'|'Rack top'|'Left rail'|'Right rail'|'Left arch'|'Right arch'
export type Loadout = Partial<Record<Mount, Item>>

// Keep saved IDs (including retired gear) separate from the browse list.
export const catalog=Object.fromEntries(items.map(id=>{
  const {attachment,name,size,grams,litres,loadCenterMm}=registry[id]
  return [id,{mount:attachment.mount,name,size,grams,litres,x:loadCenterMm.x}]
})) as Record<Item,{mount:Mount,name:string,size:string,grams:number|null,litres:number,x:number}>

export const isRearBag=(id:Assembly):id is RearBag=>rearBags.some(bag=>bag===id)
export type Payload = Partial<Record<Assembly,number>>
export const assemblies = {...catalog,Divide:divide,Rear:{
  name:pack.name,grams:rear.grams,litres:rear.litres,x:rear.loadCenterMm.x
}}

// Hardware belongs to its assembly. Separate purchases have no measured
// incremental weight and never create another payload or mass entry.
type Hardware = {
  requires:string
  supplied:string
  separate?:string
  check:string
  host?:Rear
}
export const hardware=Object.fromEntries(variants.map(id=>[id,registry[id].hardware])) as Record<Assembly,Hardware>

// Horizontal millimetres from the bottom bracket, matching build_blur.py.
export {bikes}
export type Model=keyof typeof bikes
export const models=Object.keys(bikes) as Model[]
export const isGravel=(id:Model)=>!id.startsWith('blur-')
export function bikeInfo(id:Model){
  if(id.startsWith('solo-'))return {name:'Rocky Mountain Solo Alloy 50',year:2024,build:'SRAM Apex 1×12',key:'rocky-mountain-solo-alloy-50-2024'}
  if(id==='stigmata-m')return {name:'Santa Cruz Stigmata',year:2027,build:'Apex',key:'santa-cruz-stigmata-2027-apex'}
  return {name:'Santa Cruz Blur',year:2027,build:'XX AXS Race FA RSV',key:'santa-cruz-blur-2027-xx-axs-fa-rsv'}
}
type Fit={
  rack:{x:number,contacts:string[],overlap:number[],bags:Record<RearBag,number[]>}
  clearance?:{hoodWidth?:number}&Partial<Record<Item,Gaps>>
  supported:string[],contacts:Partial<Record<Item,string[]>>,overlap:number[],
  centers:Partial<Record<Assembly,number>>,models:Partial<Record<Assembly,{url:string,anchor?:string,revision:string}>>
}
export const fit:Record<Model,Fit>=generated
type Obstacle=keyof typeof obstacles
export const parts=Object.keys(obstacles) as Obstacle[]
type Gaps=Partial<Record<Obstacle,number|string>>
export function clearance(model:Model,id?:Item){
  const report=fit[model]?.clearance
  return {hoodWidth:report?.hoodWidth,gaps:id?report?.[id]:undefined}
}
export class MountError extends Error {}
export function unavailableReason(model:Model,id:Item,fitted:Rear|null=null){
  const {host,requires}=hardware[id]
  if(host==='Rear'&&fitted!=='Rear')return 'Install the Tailfin AeroPack with alloy arch first.'
  if(catalog[id].mount.endsWith(' fork')&&!fit[model].supported.includes(id))return 'No cargo bosses on this modeled fork.'
  if(host&&host!==fitted)return 'Install '+host+' first. Requires '+requires+'.'+
    (fitted==='Rear'?' This AeroPack has no rack deck or pannier rails.':'')
  if(id==='SeatBag'&&fitted)return 'Remove '+assemblies[fitted].name+' before fitting the saddle bag.'
  if(fit[model].supported.includes(id))return
  const {hoodWidth}=clearance(model)
  if(!hoodWidth)return 'No 3D model for this bike size.'
  if(id==='Roll')return 'The '+registry.Roll.dimensionsMm.width+' mm roll is wider than the '+hoodWidth+' mm between the hoods.'
  if(id==='Pack9'){
    const width=registry.Pack9.dimensionsMm.width
    return 'The '+width+' mm roll needs '+(width+10)+' mm between hoods with our 5 mm allowance per side. This model has '+hoodWidth+' mm.'
  }
  return 'No 3D model for this bike size.'
}
export function dimensions(model:Model){
  const b=bikes[model]
  return {rearX:-Math.sqrt(b.rear**2-b.drop**2),wheelbase:b.wheelbase}
}
export const geometry=dimensions('blur-m')
export const frontFraction=.45

export function validateRig(load:Loadout,fitted:Rear|null,drop:number,payload:Payload={},bottleGrams?:number,model:Model='blur-m') {
  if(isGravel(model) && drop!==0) throw Error('Rigid post')
  if(!Number.isInteger(drop)||drop<0||drop>150||drop%5!==0) throw Error('Invalid travel')
  const installed:Assembly[]=[]
  for(const [slot,id] of Object.entries(load)){
    if(typeof id!=='string'||!Object.hasOwn(catalog,id)||catalog[id].mount!==slot) throw Error('Invalid mount')
    const reason=unavailableReason(model,id,fitted)
    if(reason)throw new MountError(reason)
    installed.push(id)
  }
  if(fitted!==null){
    if(fitted!=='Rear'&&fitted!=='Divide')throw new MountError('Invalid rear assembly')
    installed.push(fitted)
  }
  for(const [key,value] of Object.entries(payload)){
    if(!installed.includes(key as Assembly)||!Number.isSafeInteger(value)||value<0||value>99999)
      throw Error('Invalid payload')
  }
  if(bottleGrams!==undefined && (!Number.isSafeInteger(bottleGrams)||bottleGrams<=0||bottleGrams>99999))
    throw Error('Invalid bottle mass')
  return installed
}

export function massAndBalance(installed:Assembly[],load:Loadout,drop:number,payload:Payload,bottleGrams:number|undefined,model:Model){
  const geometry=dimensions(model)
  const baseGrams=bikes[model].grams
  const report=fit[model]
  const rack=report.rack
  let balanceKnown=true
  const missing:Assembly[]=[]
  let gear=0,cargo=0,capacity=0,water=0
  let front=baseGrams*frontFraction
  for(const id of installed){
    const part=assemblies[id]
    const dry=part.grams??bottleGrams
    if(dry===undefined) missing.push(id)
    const contents=payload[id]??0
    gear+=dry??0
    cargo+=contents
    if(id===load['Down tube']) water=part.litres
    else capacity+=part.litres
    const center=report.centers[id]
    if(id!=='Divide' && center===undefined){balanceKnown=false;continue}
    let x=id==='Divide'?rack.x:assemblies[id].x+center!-registry[id].loadCenterMm.referenceX
    // Blur travel follows SEAT_TUBE_ACTUAL in build_blur.py. Fixed posts have zero drop.
    if(id==='SeatBag')x+=drop*Math.cos(70.5*Math.PI/180)
    front+=((dry??0)+contents)*(x-geometry.rearX)/geometry.wheelbase
  }
  const total=baseGrams+gear+cargo
  return {gear,cargo,total,front,rear:total-front,capacity,water,missing,balanceKnown}
}

export function evaluateFit(installed:Assembly[],load:Loadout,fitted:Rear|null,drop:number,model:Model,lookup:(key:string)=>PairState=readPair){
  const report=fit[model]
  const rack=report.rack
  const travel=fitted==='Divide'?rack.overlap:report.overlap
  const rackClash=!!fitted&&!!travel?.includes(drop)
  const tireClash=!!load.Saddle&&!!rack.bags?.SeatBag?.includes(drop)
  let clash=rackClash
  const warnings:string[]=[]
  const conflicts=new Map<Assembly,string[]>()
  function recordConflict(id:Assembly,warning:string){
    const list=conflicts.get(id)??[]
    list.push(warning)
    conflicts.set(id,list)
  }
  const unresolved=new Map<Assembly,'pending'|'unknown'>()
  function mark(id:Assembly,state:'pending'|'unknown'){
    if(unresolved.get(id)!=='unknown')unresolved.set(id,state)
  }
  for(const id of installed){
    const part=assemblies[id]
    const defaults=id==='Divide'?rack.contacts:id==='Rear'?[]:
      report.contacts[id]
    if(!defaults)mark(id,'unknown')
    if((id===fitted&&!travel)||(isRearBag(id)&&!rack.bags?.[id]))mark(id,'unknown')
    const hits=[...(defaults??[])]
    if(isShell(load.Frame)&&(id===load['Down tube']||id===load['Under down tube']||id===load['Top tube'])){
      const frame=load.Frame
      const index=hits.indexOf(frame)
      if(index>=0)hits.splice(index,1)
      const state=lookup(pairKey(model,frame,id,drop))
      if(state==='overlap')hits.push(frame)
      if(state==='pending'||state==='unknown'){mark(id,state);mark(frame,state)}
    }
    if((id==='Divide'||id==='Rear')&&rackClash)hits.push('Saddle')
    if(id==='SeatBag'&&tireClash)hits.push('Rear tire')
    if(isRearBag(id)&&id!=='SeatBag'&&rack.bags?.[id]?.includes(drop)){
      hits.push('Saddle')
      clash=true
    }
    const gaps=id===load.Handlebar?clearance(model,id).gaps:undefined
    if(id===load.Handlebar && parts.some(p=>p!==(isGravel(model)?'Grips':'Hoods') && gaps?.[p]===undefined))mark(id,'unknown')
    for(const hit of new Set([...hits,...parts.filter(p=>gaps?.[p]==='interference')])){
      const other=Object.hasOwn(catalog,hit)?hit as Item:undefined
      if(other&&!installed.includes(other)) continue
      const warning=part.name.replace('Tailfin ','')+' × '+(other?catalog[other].name:hit)
      warnings.push(warning)
      recordConflict(id,warning)
      if(other)recordConflict(other,warning)
    }
  }
  let usable=0,usableWater=0
  const affected=new Set(conflicts.keys())
  for(const id of installed){
    if(affected.has(id)||unresolved.has(id))continue
    if(id===load['Down tube']) usableWater=assemblies[id].litres
    else usable+=assemblies[id].litres
  }
  return {usable,usableWater,affected,conflicts,warnings,clash,tireClash,unresolved}
}

export function estimate(load:Loadout,fitted:Rear|null,drop:number,payload:Payload={},bottleGrams?:number,model:Model='blur-m') {
  const installed=validateRig(load,fitted,drop,payload,bottleGrams,model)
  const mass=massAndBalance(installed,load,drop,payload,bottleGrams,model)
  const checks=evaluateFit(installed,load,fitted,drop,model)
  const provisional=!!(checks.unresolved.size||mass.missing.length||!mass.balanceKnown)
  return {installed,...mass,...checks,provisional}
}
