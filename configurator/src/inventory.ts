export type Item={id:string,name:string,category:string,quantity:number,grams:number,ml?:number}
const key='bikepacking:inventory'

function positive(value:number){
  if(!Number.isSafeInteger(value)||value<1)throw Error('Use positive whole numbers for quantity, grams and millilitres.')
  return value
}

export function totals(items:Item[]){
  let quantity=0,grams=0,ml=0,unknown=false
  for(const item of items){
    quantity+=positive(item.quantity)
    grams+=positive(item.grams)*item.quantity
    if(item.ml===undefined)unknown=true
    else ml+=positive(item.ml)*item.quantity
    if(![quantity,grams,ml].every(Number.isSafeInteger))throw Error('Packing totals are too large.')
  }
  return {quantity,grams,ml:unknown?undefined:ml}
}

export function readItems(value:unknown):Item[]{
  if(!Array.isArray(value))throw Error('Invalid packing list.')
  const ids=new Set<string>()
  const items=value.map(({id,name,category,quantity,grams,ml})=>{
    if(typeof id!=='string'||!id||ids.has(id))throw Error('Invalid item ID.')
    ids.add(id)
    if(typeof name!=='string'||!name.trim()||typeof category!=='string'||!category.trim())
      throw Error('Enter an item name and category.')
    return {id,name:name.trim(),category:category.trim(),quantity,grams,ml}
  })
  totals(items)
  return items
}

export function loadInventory():Item[]{
  try{
    const raw=localStorage.getItem(key)
    if(raw===null)return []
    const data=JSON.parse(raw)
    if(data.v!==1)throw Error()
    return readItems(data.items)
  }catch{throw Error('Cannot read inventory. Check browser storage or restore your data.')}
}

export function saveInventory(items:Item[]){
  const data={v:1,items:readItems(items)}
  try{localStorage.setItem(key,JSON.stringify(data))}
  catch{throw Error('Inventory not saved. Check browser storage permissions and available space.')}
}
