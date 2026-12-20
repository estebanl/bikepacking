import {departure} from './departure.ts'
import {packedLoad,type Assignment} from './assignments.ts'
import {readItems,type Item} from './inventory.ts'
import {deserialize,serialize,type Rig} from './rigFile.ts'
import {readShopping,type Shopping} from './shopping.ts'

export type Details={name:string,start:string,end:string,terrain:string,conditions:string}
export type Trip=Details & {id:string,checked:string[],days:number,rig:Rig,shopping:Shopping,packing:Item[],assignments:Assignment[]}
const prefix='bikepacking:trip:'

// Use calendar days, including both riding dates, independent of daylight saving.
export function duration(start:string,end:string){
  function day(value:string){
    const time=Date.parse(value+'T00:00:00Z')
    return /^\d{4}-\d\d-\d\d$/.test(value)&&Number.isFinite(time)&&
      new Date(time).toISOString().slice(0,10)===value?time/86400000:NaN
  }
  return day(end)-day(start)+1
}

function details({name,start,end,terrain,conditions}:Details){
  if(typeof name!=='string'||!name.trim()||typeof terrain!=='string'||typeof conditions!=='string')
    throw Error('Enter a trip name.')
  const days=duration(start,end)
  if(!Number.isFinite(days))throw Error('Enter both trip dates.')
  if(days<1)throw Error('End date must be on or after the start date.')
  return {name:name.trim(),start,end,days,terrain,conditions}
}

export function saveTrip(fields:Details,rig:Rig,shopping:Shopping,id:string=crypto.randomUUID(),packing:Item[]=[],assignments:Assignment[]=[],checked:string[]=[]){
  const data={v:1,...details(fields),rig:serialize(rig),shopping,packing:readItems(packing),assignments}
  const keys=new Set(departure({...data,rig}).flatMap(group=>group.tasks.map(t=>t.key)))
  const progress=checked.filter(key=>keys.has(key))
  try{localStorage.setItem(prefix+id,JSON.stringify({...data,checked:progress}))}
  catch{throw Error('Trip not saved. Check browser storage permissions and available space, then try again.')}
}

// A tick must never overwrite newer trip details from another tab.
export function saveChecked(id:string,checked:string[]){
  try{
    const key=prefix+id
    const data=JSON.parse(localStorage.getItem(key)??'null')
    if(data?.v!==1)throw Error()
    localStorage.setItem(key,JSON.stringify({...data,checked}))
  }catch{throw Error('Checklist not saved. Check browser storage and reopen the trip.')}
}

export function loadTrips(){
  const trips:Trip[]=[]
  let unreadable=0
  try{
    for(const key of Object.keys(localStorage)){
      if(!key.startsWith(prefix))continue
      const raw=localStorage.getItem(key)
      if(raw===null)continue
      try{
        const data=JSON.parse(raw)
        if(data.v!==1)throw Error()
        const trip={id:key.slice(prefix.length),...details(data),rig:deserialize(data.rig),shopping:readShopping(data.shopping),
          checked:Array.isArray(data.checked)?data.checked.filter((k:unknown)=>typeof k==='string'):[],
          packing:readItems(data.packing===undefined?[]:data.packing),assignments:data.assignments===undefined?[]:data.assignments}
        packedLoad(trip.rig,trip.packing,trip.assignments)
        trips.push(trip)
      }catch{unreadable++}
    }
  }catch{throw Error('Cannot access trip plans. Allow browser storage and reopen Trip plans.')}
  trips.sort((a,b)=>a.start.localeCompare(b.start)||a.name.localeCompare(b.name))
  return {trips,unreadable}
}
