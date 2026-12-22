import {useEffect,useRef,useState,type ReactNode} from 'react'
import {ArrowLeftRight,X} from 'lucide-react'
import {assemblies,bikeInfo,bikes,catalog,estimate,isGravel,type Mount} from './catalog'
import {finishFor} from './paint'
import type {Rig} from './rigFile'
import {studio,type ModelStatus} from './studio'

function snapshot(slot:number,name:string,rig:Rig){
  return {slot,name,rig,model:rig.model??'blur-m'}
}
type Snapshot=ReturnType<typeof snapshot>

function Preview({setup}:{setup:Snapshot}){
  const host=useRef<HTMLDivElement>(null)
  const [modelStatus,setModelStatus]=useState<ModelStatus>(null)
  const [status,setStatus]=useState('Loading model…')
  useEffect(()=>{
    const fail=()=>setStatus('Unable to load 3D.')
    try{
      const viewer=studio(setup.model,host.current!,()=>{},()=>setStatus(''),fail,setModelStatus)
      viewer.update({...setup.rig,view:'Overview',spin:false})
      return ()=>viewer.dispose()
    }catch{fail()}
  },[setup])
  return <div className="preview">
    <div className="scene" ref={host}/>
    {modelStatus?.retry&&<span role="status">Couldn’t load {assemblies[modelStatus.id].name}. <button onClick={modelStatus.retry}>Retry model</button></span>}
    {status&&<span role="status">{status}</span>}
  </div>
}

function equipment({rig}:Snapshot,mount:Mount|'Rear'){
  const id=mount==='Rear'?rig.fitted:rig.load[mount]
  if(!id)return '—'
  const item=assemblies[id]
  const size=id==='Rear'||id==='Divide'?'':' · '+catalog[id].size
  const dry=item.grams??rig.bottleGrams
  return item.name+size+' · '+(dry===undefined?'Unknown dry weight':dry+' g dry')+
    (rig.payload[id]?' + '+rig.payload[id]+' g cargo':'')
}

function Details({setups}:{setups:Snapshot[]}){
  const sides=setups.map(setup=>{
    const {load,fitted,drop,payload,bottleGrams}=setup.rig
    return {...setup,result:estimate(load,fitted,drop,payload,bottleGrams,setup.model)}
  })
  const mounts=new Set<Mount|'Rear'>()
  for(const {rig} of sides){
    if(rig.fitted)mounts.add('Rear')
    for(const id of Object.values(rig.load))mounts.add(catalog[id].mount)
  }
  function row(label:string,value:(s:typeof sides[number])=>ReactNode,different=false){
    return <div key={label} className={'metric'+(different?' different':'')}>
      <h4>{label}{different&&' · Different'}</h4>
      {sides.map((s,i)=><div key={i}>{value(s)}</div>)}
    </div>
  }
  const kg=(grams:number)=>(grams/1000).toFixed(3)+' kg'
  return <>
    {row('Bike',({model,rig})=><>{bikeInfo(model).name} · Size {bikes[model].size}
      {!isGravel(model)&&<> · {finishFor(rig.paint).name} · {rig.drop} mm drop</>}</>)}
    {row('Weight including payload',({result:r})=><><strong>{kg(r.total)}</strong>
      {r.missing.length?' known subtotal':' estimated total'}{r.provisional&&' · Provisional'}<br/>{kg(r.cargo)} payload</>)}
    {sides.some(s=>s.result.missing.length>0)&&row('Missing dry weights',({result:r})=>
      r.missing.map(id=>assemblies[id].name).join(', ')||'None')}
    {row('Nominal storage',s=>+s.result.capacity.toFixed(2)+' L')}
    {row('Estimated usable storage',s=>+s.result.usable.toFixed(2)+' L')}
    {sides.some(s=>s.result.water>0)&&row('Water · nominal / estimated usable',({result:r})=>
      r.water*1000+' / '+r.usableWater*1000+' ml')}
    {row('Compatibility',({result:r})=>r.warnings.length
      ?r.warnings.map(w=><div className="conflict" key={w}>{w}</div>)
      :r.unresolved.size?'Fit unresolved.':r.installed.length?'No overlap detected at rest.':'No gear')}
    <p>Fit unverified. Usable estimates exclude gear with modeled conflicts. Check clearance and hardware on your bike.</p>
    <h3>Equipment by mount</h3>
    {!mounts.size&&<p>Both bikes are bare.</p>}
    {[...mounts].map(m=>row(m,s=>equipment(s,m),equipment(sides[0],m)!==equipment(sides[1],m)))}
  </>
}

type Props={current:Rig,saved:Rig,name:string,names:string[],readSaved:(name:string)=>Rig,close:()=>void}

export function Comparison({current,saved,name,names,readSaved,close}:Props){
  const dialog=useRef<HTMLDialogElement>(null)
  const [sides,setSides]=useState(()=>[snapshot(0,'',current),snapshot(1,name,saved)])
  const [active,setActive]=useState(0)
  const [error,setError]=useState('')
  const [mobile,setMobile]=useState(()=>matchMedia('(max-width: 800px)').matches)
  useEffect(()=>{
    dialog.current?.showModal()
    const media=matchMedia('(max-width: 800px)')
    const resize=()=>setMobile(media.matches)
    media.addEventListener('change',resize)
    return ()=>media.removeEventListener('change',resize)
  },[])
  function choose(index:number,key:string){
    try{
      const next=snapshot(sides[index].slot,key,key?readSaved(key):current)
      setSides(sides.map((s,i)=>i===index?next:s))
      setActive(index)
      setError('')
    }catch{setError('Could not read this saved rig. Both selections are unchanged.')}
  }
  return <dialog className="comparison" ref={dialog} onClose={close} aria-labelledby="compare-title">
    <div className="row">
      <h2 id="compare-title">Compare rigs</h2>
      <button aria-label="Swap sides" onClick={()=>setSides([sides[1],sides[0]])}><ArrowLeftRight/>Swap</button>
      <button aria-label="Close comparison" onClick={()=>dialog.current?.close()}><X/></button>
    </div>
    <div className="sources">
      {sides.map((s,i)=><label key={i}>{i?'B':'A'}
        <select aria-label={'Setup '+(i?'B':'A')} value={s.name} onChange={e=>choose(i,e.target.value)}>
          <option value="">Current rig</option>
          <optgroup label="Saved rigs">{names.map(n=><option key={n} value={n}>{n}</option>)}</optgroup>
        </select>
      </label>)}
    </div>
    {error&&<p role="alert">{error}</p>}
    {mobile&&<div className="switch">{['A','B'].map((letter,i)=>
      <button key={i} aria-pressed={active===i} onClick={()=>setActive(i)}>View {letter}</button>)}</div>}
    <div className="previews">
      {sides.map((s,i)=>(!mobile||active===i)&&<Preview key={s.slot+':'+s.name} setup={s}/>)}
    </div>
    <Details setups={sides}/>
  </dialog>
}
