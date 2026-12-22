import measurements from './clearance.json' with {type:'json'}
import {obstacles} from './clearance.js'
import divideFit from './divide.json' with {type:'json'}
import bikes from './bikes.json' with {type:'json'}
import centers from './centers.json' with {type:'json'}
import s_contacts from './fit/blur-s/contacts.json' with {type:'json'}
import s_overlap from './fit/blur-s/overlap.json' with {type:'json'}
import s_centers from './fit/blur-s/centers.json' with {type:'json'}
import l_contacts from './fit/blur-l/contacts.json' with {type:'json'}
import l_overlap from './fit/blur-l/overlap.json' with {type:'json'}
import l_centers from './fit/blur-l/centers.json' with {type:'json'}
import xl_contacts from './fit/blur-xl/contacts.json' with {type:'json'}
import xl_overlap from './fit/blur-xl/overlap.json' with {type:'json'}
import xl_centers from './fit/blur-xl/centers.json' with {type:'json'}
import gm_contacts from './fit/stigmata-m/contacts.json' with {type:'json'}
import gm_overlap from './fit/stigmata-m/overlap.json' with {type:'json'}
import gm_centers from './fit/stigmata-m/centers.json' with {type:'json'}
import solo_xs_contacts from './fit/solo-xs/contacts.json' with {type:'json'}
import solo_xs_overlap from './fit/solo-xs/overlap.json' with {type:'json'}
import solo_xs_centers from './fit/solo-xs/centers.json' with {type:'json'}
import solo_s_contacts from './fit/solo-s/contacts.json' with {type:'json'}
import solo_s_overlap from './fit/solo-s/overlap.json' with {type:'json'}
import solo_s_centers from './fit/solo-s/centers.json' with {type:'json'}
import solo_m_contacts from './fit/solo-m/contacts.json' with {type:'json'}
import solo_m_overlap from './fit/solo-m/overlap.json' with {type:'json'}
import solo_m_centers from './fit/solo-m/centers.json' with {type:'json'}
import solo_l_contacts from './fit/solo-l/contacts.json' with {type:'json'}
import solo_l_overlap from './fit/solo-l/overlap.json' with {type:'json'}
import solo_l_centers from './fit/solo-l/centers.json' with {type:'json'}
import solo_xl_contacts from './fit/solo-xl/contacts.json' with {type:'json'}
import solo_xl_overlap from './fit/solo-xl/overlap.json' with {type:'json'}
import solo_xl_centers from './fit/solo-xl/centers.json' with {type:'json'}
import contacts from './contacts.json' with {type:'json'}
import overlap from './overlap.json' with {type:'json'}

export const pack = {
  name: 'Tailfin AeroPack',
  currentName: 'CargoPack',
  variant: 'Fixed alloy · Fast Release',
  capacity: 18, pockets: 3,
  length: 430, frontWidth: 128, rearWidth: 165, arch: 447,
  hardware: ['Replacement thru-axle', 'Fast Release dropouts', 'Alloy arch without pannier mounts', '50 mm Fit Link and seatpost strap'],
  url: 'https://www.tailfin.cc/us/product/racks-rear-systems/rear-systems/cargopack-system/'
}

export const mounts = ['Top tube','Frame','Handlebar','Down tube'] as const
export const rackBags=['RackTop','PanLeft','PanRight'] as const
export const rearBags=['SeatBag',...rackBags] as const
type RearBag=typeof rearBags[number]
export type Mount = typeof mounts[number]|'Saddle'|'Rack top'|'Left rail'|'Right rail'
export type Item = keyof typeof contacts
export type Loadout = Partial<Record<Mount, Item>>

export const catalog:Record<Item,{mount:Mount,name:string,size:string,grams:number|null,litres:number,x:number}> = {
  SeatBag:{mount:'Saddle',name:'Saddle bag',size:'6 L',grams:350,litres:6,x:-368},
  RackTop:{mount:'Rack top',name:'Rack-top bag',size:'7 L',grams:420,litres:7,x:-469},
  PanLeft:{mount:'Left rail',name:'Left pannier',size:'9 L',grams:510,litres:9,x:-483},
  PanRight:{mount:'Right rail',name:'Right pannier',size:'9 L',grams:510,litres:9,x:-483},
  Zip08:{mount:'Top tube',name:'Tailfin Top Tube Bag · Zip',size:'0.8 L',grams:150,litres:0.8,x:259},
  Zip11:{mount:'Top tube',name:'Tailfin Top Tube Bag · Zip',size:'1.1 L',grams:166,litres:1.1,x:248},
  Half:{mount:'Frame',name:'Tailfin Half Frame Bag',size:'2.3 L',grams:248,litres:2.3,x:144},
  Compact:{mount:'Frame',name:'Compact Frame Bag',size:'1 L',grams:140,litres:1,x:189},
  Arkel25:{mount:'Frame',name:'Arkel Water Resistant Frame Bag',size:'2.5 L',grams:160,litres:2.5,x:centers.Arkel25},
  Arkel4:{mount:'Frame',name:'Arkel Water Resistant Frame Bag',size:'4 L',grams:180,litres:4,x:centers.Arkel4},
  Arkel5:{mount:'Frame',name:'Arkel Water Resistant Frame Bag',size:'5 L',grams:220,litres:5,x:centers.Arkel5},
  Roll:{mount:'Handlebar',name:'Tailfin Bar Cage + Dry Bag',size:'8 L',grams:499,litres:8,x:615},
  Pack9:{mount:'Handlebar',name:'ORTLIEB Handlebar-Pack',size:'9 L',grams:375,litres:9,x:607},
  PackQR:{mount:'Handlebar',name:'ORTLIEB Handlebar-Pack QR',size:'11 L',grams:530,litres:11,x:624},
  Bottle:{mount:'Down tube',name:'Bottle + cage',size:'750 ml',grams:null,litres:0.75,x:136},
  Short:{mount:'Down tube',name:'Bottle + cage',size:'500 ml',grams:null,litres:0.5,x:122},
  Raised:{mount:'Down tube',name:'Bottle + cage',size:'750 ml · raised 35 mm',grams:null,litres:0.75,x:153},
  ShortRaised:{mount:'Down tube',name:'Bottle + cage',size:'500 ml · raised 35 mm',grams:null,litres:0.5,x:138}
}
export const items = Object.keys(catalog) as Item[]

export type Rear = 'Rear'|'Divide'
export type Assembly = Item|Rear
export const isRearBag=(id:Assembly):id is RearBag=>rearBags.some(bag=>bag===id)
export const divide = {
  name:'Old Man Mountain Divide', grams:960, litres:0,
  url:'https://oldmanmountain.com/products/divide'
}
export type Payload = Partial<Record<Assembly,number>>
export const assemblies = {...catalog,Divide:divide,Rear:{
  name:pack.name,grams:1129,litres:pack.capacity+pack.pockets,x:-417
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
const pannier:Hardware={host:'Divide',requires:'Divide · 10 mm rail',supplied:'Pannier hooks',check:'Hook fit and heel clearance'}
const cage={requires:'64 mm down-tube bosses',supplied:'Bottle cage',check:'Boss location and bolt clearance'}
const raised={...cage,supplied:'Cage with 35 mm offset'}
const zip={requires:'Top tube',supplied:'Bag straps',check:'Strap clearance'}
const frame={requires:'Frame triangle',supplied:'Bag straps',check:'Strap routing'}
export const hardware:Record<Assembly,Hardware>={
  Zip08:zip, Zip11:zip, Half:frame, Compact:frame, Arkel25:frame, Arkel4:frame, Arkel5:frame,
  Bottle:cage, Short:cage, Raised:raised, ShortRaised:raised,
  Roll:{requires:'31.8 mm bar',supplied:'Bar Cage and clamps',check:'Clamp space and cable routing'},
  Pack9:{requires:'Handlebar',supplied:'Straps and foam spacers',check:'Strap space and cable routing'},
  PackQR:{requires:'Handlebar',supplied:'Bar-Lock mount',check:'Cord routing and bar shape'},
  Rear:{requires:'Rear thru-axle and seatpost',supplied:'Fast Release arch, Fit Link and strap',
    separate:'Matching replacement axle if absent from kit',check:'Axle thread, derailleur adapter and post clearance'},
  Divide:{requires:'Rear axle and seatstays',supplied:'Rack hardware and extenders',
    separate:'Axle Fit Kit with seatstay pucks (mass excluded)',check:'Axle thread and puck placement'},
  SeatBag:{requires:'Saddle rails and post',supplied:'Bag straps',check:'Rail and post clearance'},
  RackTop:{host:'Divide',requires:'Divide deck',supplied:'Deck straps',check:'Strap reach'},
  PanLeft:pannier, PanRight:pannier
}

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
type Fit={contacts:Partial<Record<Item,string[]>>,overlap:number[],centers:Partial<Record<Assembly,number>>}
export const fit:Record<Model,Fit>={
  'blur-m': {contacts,overlap,centers},
  'blur-s': {contacts:s_contacts, overlap:s_overlap, centers:s_centers},
  'blur-l': {contacts:l_contacts, overlap:l_overlap, centers:l_centers},
  'blur-xl': {contacts:xl_contacts, overlap:xl_overlap, centers:xl_centers},
  'stigmata-m': {contacts:gm_contacts, overlap:gm_overlap, centers:gm_centers},
  'solo-xs': {contacts:solo_xs_contacts, overlap:solo_xs_overlap, centers:solo_xs_centers},
  'solo-s': {contacts:solo_s_contacts, overlap:solo_s_overlap, centers:solo_s_centers},
  'solo-m': {contacts:solo_m_contacts, overlap:solo_m_overlap, centers:solo_m_centers},
  'solo-l': {contacts:solo_l_contacts, overlap:solo_l_overlap, centers:solo_l_centers},
  'solo-xl': {contacts:solo_xl_contacts, overlap:solo_xl_overlap, centers:solo_xl_centers}
}
type Obstacle=keyof typeof obstacles
export const parts=Object.keys(obstacles) as Obstacle[]
type Gaps=Partial<Record<Obstacle,number|string>>
const checks:Partial<Record<Model,{hoodWidth?:number}&Partial<Record<Item,Gaps>>>>=measurements
export function clearance(model:Model,id?:Item){
  const report=checks[model]
  return {hoodWidth:report?.hoodWidth,gaps:id?report?.[id]:undefined}
}
export class MountError extends Error {}
export function unavailableReason(model:Model,id:Item,fitted:Rear|null=null){
  const {host,requires}=hardware[id]
  if(host&&host!==fitted)return 'Install '+host+' first. Requires '+requires+'.'+
    (fitted==='Rear'?' This AeroPack has no rack deck or pannier rails.':'')
  if(id==='SeatBag'&&fitted)return 'Remove '+assemblies[fitted].name+' before fitting the saddle bag.'
  if(fit[model].contacts[id])return
  const {hoodWidth}=clearance(model)
  if(!hoodWidth)return 'No 3D model for this bike size.'
  if(id==='Roll')return 'The 448 mm roll is wider than the '+hoodWidth+' mm between the hoods.'
  if(id==='Pack9')return 'The 400 mm roll needs 410 mm between hoods with our 5 mm allowance per side. This model has '+hoodWidth+' mm.'
  return 'No 3D model for this bike size.'
}
export function dimensions(model:Model){
  const b=bikes[model]
  return {rearX:-Math.sqrt(b.rear**2-b.drop**2),wheelbase:b.wheelbase}
}
export const geometry=dimensions('blur-m')
export const frontFraction=.45

export function estimate(load:Loadout,fitted:Rear|null,drop:number,payload:Payload={},bottleGrams?:number,model:Model='blur-m') {
  const geometry=dimensions(model)
  const baseGrams=bikes[model].grams
  const report=fit[model]
  if(isGravel(model) && drop!==0) throw Error('Rigid post')
  if(!Number.isInteger(drop)||drop<0||drop>150||drop%5!==0) throw Error('Invalid travel')
  const installed:Assembly[]=[]
  for(const [slot,id] of Object.entries(load)){
    if(!items.includes(id)||catalog[id].mount!==slot) throw Error('Invalid mount')
    const reason=unavailableReason(model,id,fitted)
    if(reason)throw new MountError(reason)
    installed.push(id)
  }
  if(fitted) installed.push(fitted)
  for(const [key,value] of Object.entries(payload)){
    if(!installed.includes(key as Assembly)||!Number.isSafeInteger(value)||value<0||value>99999)
      throw Error('Invalid payload')
  }
  if(bottleGrams!==undefined && (!Number.isSafeInteger(bottleGrams)||bottleGrams<=0||bottleGrams>99999))
    throw Error('Invalid bottle mass')
  const rack: {x:number,contacts:string[],overlap:number[],bags:Record<RearBag,number[]>}=divideFit[model]
  const rackClash=!!fitted&&(fitted==='Divide'?rack:report).overlap.includes(drop)
  const tireClash=!!load.Saddle&&rack.bags.SeatBag.includes(drop)
  let clash=rackClash
  const warnings:string[]=[]
  const conflicts=new Map<Assembly,string[]>()
  function recordConflict(id:Assembly,warning:string){
    const list=conflicts.get(id)??[]
    list.push(warning)
    conflicts.set(id,list)
  }
  const missing:Assembly[]=[]
  let gear=0,cargo=0,capacity=0,usable=0,water=0,usableWater=0
  let front=baseGrams*frontFraction
  for(const id of installed){
    const part=assemblies[id]
    const hits:string[]=id==='Divide'?[...rack.contacts]:id==='Rear'?[]:[...report.contacts[id]!]
    if((id==='Divide'||id==='Rear')&&rackClash)hits.push('Saddle')
    if(id==='SeatBag'&&tireClash)hits.push('Rear tire')
    if(isRearBag(id)&&id!=='SeatBag'&&rack.bags[id].includes(drop)){
      hits.push('Saddle')
      clash=true
    }
    const gaps=id===load.Handlebar?clearance(model,id).gaps:undefined
    for(const hit of new Set([...hits,...parts.filter(p=>gaps?.[p]==='interference')])){
      const other=items.find(i=>i===hit)
      if(other&&!installed.includes(other)) continue
      const warning=part.name.replace('Tailfin ','')+' × '+(other?catalog[other].name:hit)
      warnings.push(warning)
      recordConflict(id,warning)
      if(other)recordConflict(other,warning)
    }
    const dry=part.grams??bottleGrams
    if(dry===undefined) missing.push(id)
    const contents=payload[id]??0
    gear+=dry??0
    cargo+=contents
    if(id===load['Down tube']) water=part.litres
    else capacity+=part.litres
    let x=id==='Divide'?rack.x:assemblies[id].x+report.centers[id]!-centers[id]
    // Blur travel follows SEAT_TUBE_ACTUAL in build_blur.py. Fixed posts have zero drop.
    if(id==='SeatBag')x+=drop*Math.cos(70.5*Math.PI/180)
    front+=((dry??0)+contents)*(x-geometry.rearX)/geometry.wheelbase
  }
  const affected=new Set(conflicts.keys())
  for(const id of installed){
    if(affected.has(id))continue
    if(id===load['Down tube']) usableWater=water
    else usable+=assemblies[id].litres
  }
  const total=baseGrams+gear+cargo
  return {installed,gear,cargo,total,front,rear:total-front,capacity,usable,water,usableWater,missing,affected,conflicts,warnings,clash,tireClash}
}
