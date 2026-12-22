import release from './release.generated.json' with {type:'json'}
import type {Item,Model} from './catalog.ts'
import type {Shell} from './arkel.ts'
import facts from './fit.generated.json' with {type:'json'}

export type PairState='pending'|'unknown'|'overlap'|'clear'
export function pairKey(model:Model,id:Shell,other:Item,drop:number){
  const {shells,models}=facts[model]
  return JSON.stringify([release.fitAlgorithm,model,id,shells[id].key,other,(models as Record<string,unknown>)[other],drop])
}

const results=new Map<string,PairState>()
const listeners=new Set<()=>void>()
let version=0
export const snapshot=()=>version
export function subscribe(listener:()=>void){
  listeners.add(listener)
  return ()=>{listeners.delete(listener)}
}
export const readPair=(key:string)=>results.get(key)??'unknown'
function publish(key:string,state:PairState){
  results.set(key,state)
  if(results.size>128)results.delete(results.keys().next().value!)
  version++
  listeners.forEach(listener=>listener())
}

// Multiple viewers may share a pair. A late response can only resolve its own key.
export function checkPair(key:string,run:()=>Promise<boolean>){
  if(readPair(key)!=='unknown')return
  publish(key,'pending')
  void Promise.resolve().then(run).then(hit=>publish(key,hit?'overlap':'clear'),()=>publish(key,'unknown'))
}
