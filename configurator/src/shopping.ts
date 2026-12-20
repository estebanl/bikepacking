import {assemblies,catalog,hardware,type Assembly,type Model} from './catalog.ts'

export const currencies=['CAD','USD','EUR','GBP','AUD'] as const
type Currency=typeof currencies[number]
export type Purchase={
  status?:'Needed'|'Owned'|'Included'|'Check kit'
  prices?:Partial<Record<Currency,string>>
  url?:string
}
export type Shopping={currency:Currency,entries:Record<string,Purchase>}
export function emptyShopping():Shopping{return {currency:'CAD',entries:{}}}

export function productLink(value:string){
  try{
    const url=new URL(value)
    if(['https:','http:'].includes(url.protocol))return url.href
  }catch{}
}

export const pricePattern=/^\d{0,8}([.,]\d{0,2})?$/

export function shoppingList(installed:Assembly[],model:Model,{currency,entries}:Shopping){
  function row(id:Assembly,part:boolean){
    const kit=hardware[id]
    const key=part?id+'-hardware-'+model:id
    const conditional=part&&id==='Rear'
    const name=part?kit.separate!:assemblies[id].name
    const size=part||id==='Rear'||id==='Divide'?'':catalog[id].size
    const entry=entries[key]??{}
    const status=entry.status??(conditional?'Check kit':'Needed')
    const price=entry.prices?.[currency]??''
    const needed=status==='Needed'
    const unpriced=needed&&!/\d/.test(price)
    const cents=needed&&!unpriced?Math.round(Number(price.replace(',','.'))*100):0
    return {id,key,part,conditional,name,size,entry,status,price,needed,unpriced,cents}
  }
  // Each installed mount contributes one unit. Left and right bags can be owned separately.
  const parts=installed.filter(id=>hardware[id].separate).map(id=>row(id,true))
  const rows=[...parts,...installed.map(id=>row(id,false))]
  return {rows,needed:rows.filter(r=>r.needed).length,unpriced:rows.filter(r=>r.unpriced).length,
    unresolved:rows.some(r=>r.status==='Check kit'),cents:rows.reduce((sum,r)=>sum+r.cents,0)}
}

// Ignore malformed local shopping data without losing a valid rig.
export function readShopping(raw:unknown):Shopping{
  const result=emptyShopping()
  if(!raw||typeof raw!=='object')return result
  const {currency,entries}=raw as Shopping
  if(!currencies.includes(currency)||!entries||typeof entries!=='object')return result
  result.currency=currency
  for(const [key,value] of Object.entries(entries)){
    if(!value||typeof value!=='object'||!/^\w[\w-]*$/.test(key)||key in Object.prototype)continue
    const entry:Purchase={}
    const {status,url,prices}=value
    if(status==='Needed'||status==='Owned'||(key.startsWith('Rear-hardware-')&&(status==='Included'||status==='Check kit')))entry.status=status
    if(typeof url==='string')entry.url=url.slice(0,1024)
    for(const c of currencies){
      const price=prices?.[c]
      if(typeof price==='string'&&pricePattern.test(price))entry.prices={...entry.prices,[c]:price}
    }
    result.entries[key]=entry
  }
  return result
}
