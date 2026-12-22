import {packedLoad} from './assignments.ts'
import {assemblies,hardware} from './catalog.ts'
import {shoppingList} from './shopping.ts'
import type {Trip} from './trips.ts'

type Task={key:string,label:string}
type Group={title:string,tasks:Task[],notes?:string[]}
function task(identity:unknown[],label:string):Task{
  return {key:JSON.stringify(identity),label}
}

export function departure({rig,packing,assignments,shopping}:Pick<Trip,'rig'|'packing'|'assignments'|'shopping'>){
  const {bags,remaining,result}=packedLoad(rig,packing,assignments)
  const model=rig.model??'blur-m'
  const groups:Group[]=[]
  const warnings=result.warnings.map(w=>'Modeled overlap · '+w)
  if(result.unresolved.size)warnings.push('Fit unresolved · Provisional totals')
  for(const id of result.missing)warnings.push('Missing weight · '+assemblies[id].name)
  function contents(bag:typeof bags[number]['id']|null){
    return packing.flatMap(item=>{
      const n=bag===null?remaining.get(item.id)!:assignments.reduce((sum,a)=>
        a.item===item.id&&a.bag===bag?sum+a.quantity:sum,0)
      return n?[task(['pack',bag,item.id,item.name,n],n+' × '+item.name+' · '+n*item.grams+' g'+
        (item.ml===undefined?' · Unknown volume':''))]:[]
    })
  }
  for(const {id,manual,grams,ml,unknown} of bags){
    const {name,litres}=assemblies[id]
    const tasks=contents(id)
    if(manual)tasks.push(task(['manual',id,manual],'Manual cargo · '+manual+' g'))
    if(ml>litres*1000)warnings.push('Over capacity · '+name)
    if(tasks.length)groups.push({title:name,tasks,notes:[
      (grams+manual)+' g · '+ml/1000+' / '+litres+' L known'+(unknown?' · Unknown volume':'')
    ]})
  }
  const loose=contents(null)
  if(loose.length)groups.push({title:'Unassigned',tasks:loose})
  const purchases=shoppingList(result.installed,model,shopping).rows.filter(r=>r.needed||r.status==='Check kit')
  if(purchases.length)groups.push({title:'Pending purchases',tasks:purchases.map(r=>
    task(['buy',r.key,r.status],r.status+' · '+r.name+(r.size?' · '+r.size:'')))})
  const fit=[model,result.installed.slice().sort(),rig.drop]
  groups.push({title:'Fit checks',notes:['Fit remains unverified. Checking a task does not clear a warning.',...warnings],
    tasks:[
      ...warnings.map(w=>task(['review',fit,w],'Review · '+w)),
      ...result.installed.map(id=>task(['hardware',fit,id],assemblies[id].name+' · '+hardware[id].check)),
      task(['routing',fit],'Check straps, cables and steering'),
      task(['clearance',fit],'Check tire and heel clearance, suspension travel and bottle removal')
    ]})
  return groups
}
