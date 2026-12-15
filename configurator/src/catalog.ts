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
export type Mount = typeof mounts[number]
export type Item = keyof typeof contacts
export type Loadout = Partial<Record<Mount, Item>>

export const catalog:Record<Item,{mount:Mount,name:string,size:string,grams:number|null,litres:number,x:number}> = {
  Zip08:{mount:'Top tube',name:'Tailfin Top Tube Bag · Zip',size:'0.8 L',grams:150,litres:0.8,x:259},
  Zip11:{mount:'Top tube',name:'Tailfin Top Tube Bag · Zip',size:'1.1 L',grams:166,litres:1.1,x:248},
  Half:{mount:'Frame',name:'Tailfin Half Frame Bag',size:'2.3 L',grams:248,litres:2.3,x:144},
  Roll:{mount:'Handlebar',name:'Tailfin Bar Cage + Dry Bag',size:'8 L',grams:499,litres:8,x:615},
  Bottle:{mount:'Down tube',name:'Bottle + cage',size:'750 ml',grams:null,litres:0.75,x:136}
}
export const items = Object.keys(catalog) as Item[]

export type Assembly = Item|'Rear'
export type Payload = Partial<Record<Assembly,number>>
export const assemblies = {...catalog,Rear:{
  name:pack.name,grams:1129,litres:pack.capacity+pack.pockets,x:-417
}}

// Horizontal millimetres from the bottom bracket, matching build_blur.py.
export {bikes}
export type Model=keyof typeof bikes
export const models=Object.keys(bikes) as Model[]
type Fit={contacts:Partial<Record<Item,string[]>>,overlap:number[],centers:Partial<Record<Assembly,number>>}
export const fit:Record<Model,Fit>={
  'blur-m': {contacts,overlap,centers},
  'blur-s': {contacts:s_contacts, overlap:s_overlap, centers:s_centers},
  'blur-l': {contacts:l_contacts, overlap:l_overlap, centers:l_centers},
  'blur-xl': {contacts:xl_contacts, overlap:xl_overlap, centers:xl_centers},
  'stigmata-m': {contacts:gm_contacts, overlap:gm_overlap, centers:gm_centers}
}
export function dimensions(model:Model){
  const b=bikes[model]
  return {rearX:-Math.sqrt(b.rear**2-b.drop**2),wheelbase:b.wheelbase}
}
export const geometry=dimensions('blur-m')
export const frontFraction=.45

export function estimate(load:Loadout,fitted:boolean,drop:number,payload:Payload={},bottleGrams?:number,model:Model='blur-m') {
  const geometry=dimensions(model)
  const baseGrams=bikes[model].grams
  const report=fit[model]
  if(model==='stigmata-m' && drop!==0) throw Error('Rigid post')
  if(!Number.isInteger(drop)||drop<0||drop>150||drop%5!==0) throw Error('Invalid travel')
  const installed:Assembly[]=[]
  for(const [slot,id] of Object.entries(load)){
    if(!items.includes(id)||catalog[id].mount!==slot||!report.contacts[id]) throw Error('Invalid mount')
    installed.push(id)
  }
  if(fitted) installed.push('Rear')
  for(const [key,value] of Object.entries(payload)){
    if(!installed.includes(key as Assembly)||!Number.isSafeInteger(value)||value<0||value>99999)
      throw Error('Invalid payload')
  }
  if(bottleGrams!==undefined && (!Number.isSafeInteger(bottleGrams)||bottleGrams<=0||bottleGrams>99999))
    throw Error('Invalid bottle mass')
  const clash=fitted&&report.overlap.includes(drop)
  const warnings:string[]=[]
  const affected=new Set<Assembly>()
  const missing:Assembly[]=[]
  let gear=0,cargo=0,capacity=0,usable=0
  let front=baseGrams*frontFraction
  for(const id of installed){
    const part=assemblies[id]
    const hits:string[]=id==='Rear'?(clash?['Saddle']:[]):report.contacts[id]!
    for(const hit of hits){
      const other=items.find(i=>i===hit)
      if(other&&!installed.includes(other)) continue
      affected.add(id)
      if(other) affected.add(other)
      warnings.push(part.name.replace('Tailfin ','')+' × '+(other?catalog[other].name:hit))
    }
    const dry=part.grams??bottleGrams
    if(dry===undefined) missing.push(id)
    const contents=payload[id]??0
    gear+=dry??0
    cargo+=contents
    capacity+=part.litres
    const x=part.x+report.centers[id]!-centers[id]
    front+=((dry??0)+contents)*(x-geometry.rearX)/geometry.wheelbase
  }
  for(const id of installed) if(!affected.has(id)) usable+=assemblies[id].litres
  const total=baseGrams+gear+cargo
  return {installed,gear,cargo,total,front,rear:total-front,capacity,usable,missing,affected,warnings,clash}
}
