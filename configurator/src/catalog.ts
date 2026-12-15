import contacts from './contacts.json'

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

export const catalog:Record<Item,{mount:Mount,name:string,size:string}> = {
  Zip08:{mount:'Top tube',name:'Tailfin Top Tube Bag · Zip',size:'0.8 L'},
  Zip11:{mount:'Top tube',name:'Tailfin Top Tube Bag · Zip',size:'1.1 L'},
  Half:{mount:'Frame',name:'Tailfin Half Frame Bag',size:'2.3 L'},
  Roll:{mount:'Handlebar',name:'Tailfin Bar Cage + Dry Bag',size:'8 L'},
  Bottle:{mount:'Down tube',name:'Bottle + cage',size:'750 ml'}
}
export const items = Object.keys(catalog) as Item[]

export function conflicts(load:Loadout) {
  const installed = Object.values(load)
  return installed.flatMap(id=>contacts[id].flatMap((other:string)=>{
    const item=items.find(i=>i===other)
    if(item && !installed.includes(item)) return []
    return [catalog[id].name.replace('Tailfin ','')+' × '+(item?catalog[item].name:other)]
  }))
}
