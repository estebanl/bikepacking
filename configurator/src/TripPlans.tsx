import {bagIds,packedLoad,type Assignment} from './assignments'
import type {Payload} from './catalog'
import {Inventory,Packing,Summary} from './Packing'
import {useRef,useState} from 'react'
import {CalendarDays,X} from 'lucide-react'
import {bikeInfo,bikes} from './catalog'
import type {Rig} from './rigFile'
import type {Shopping} from './shopping'
import {duration,loadTrips,saveTrip,type Details,type Trip} from './trips'

type Props={rig:Rig,shopping:Shopping,restore:(rig:Rig,shopping:Shopping,assigned:Payload)=>void}
type Draft={rig:Rig,assignments:Assignment[],fields:Details,packing:Trip['packing'],source?:Trip,duplicate:boolean}
function bike({model='blur-m'}:Rig){return bikeInfo(model).name+' · '+bikes[model].size}
function lengthLabel(days:number){return days+' day'+(days===1?'':'s')}

export function TripPlans({rig,shopping,restore}:Props){
  const dialog=useRef<HTMLDialogElement>(null)
  const [plans,setPlans]=useState<ReturnType<typeof loadTrips>>()
  const [draft,setDraft]=useState<Draft>()
  const [replace,setReplace]=useState(false)
  const [error,setError]=useState('')
  function list(){
    setDraft(undefined)
    setError('')
    try{setPlans(loadTrips())}
    catch(e){setPlans(undefined);setError((e as Error).message)}
  }
  function edit(source?:Trip,duplicate=false){
    setReplace(false)
    setError('')
    const fields=source?{...source,name:source.name+(duplicate?' (copy)':'')}:
      {name:'',start:'',end:'',terrain:'',conditions:''}
    setDraft({fields,source,duplicate,rig:source?.rig??rig,assignments:source?.assignments??[],packing:source?.packing??[]})
  }
  const fields=draft?.fields
  const days=fields?duration(fields.start,fields.end):NaN
  const snapshot=replace?undefined:draft?.source
  const target=draft?.rig??rig
  const assignments=draft?.assignments??[]
  function switchRig(current:boolean){
    if(!draft?.source)return
    const next=current?rig:draft.source.rig
    const bags=bagIds(next)
    const kept=assignments.filter(a=>bags.includes(a.bag))
    try{
      packedLoad(next,draft.packing,kept)
      setDraft({...draft,rig:next,assignments:kept})
      setReplace(current)
      setError('')
    }catch(e){setError((e as Error).message)}
  }
  function input(label:string,key:keyof Details,type='text',placeholder?:string){
    if(!draft)return null
    return <label>{label}<input type={type} placeholder={placeholder} required={key==='name'||type==='date'}
      value={draft.fields[key]} onChange={e=>{
        setError('')
        setDraft({...draft,fields:{...draft.fields,[key]:e.target.value}})
      }}/></label>
  }
  return <>
    <button className="browse" onClick={()=>{list();dialog.current?.showModal()}}><CalendarDays/>Trip plans</button>
    <dialog className="trips" ref={dialog} aria-labelledby="trips-title">
      <div className="row"><h2 id="trips-title">{!draft?'Trip plans':draft.duplicate?'Duplicate trip':draft.source?'Edit trip':'New trip'}</h2>
        <button aria-label="Close trip plans" onClick={()=>dialog.current?.close()}><X/></button></div>
      {draft&&fields?<form onSubmit={e=>{
        e.preventDefault()
        try{
          saveTrip(fields,target,snapshot?.shopping??shopping,draft.duplicate?undefined:draft.source?.id,draft.packing,assignments)
          list()
        }catch(e){setError((e as Error).message)}
      }}>
        {input('Trip name','name')}
        <div className="dates">{input('Start date','start','date')}{input('End date','end','date')}</div>
        {days>0&&<p>{lengthLabel(days)}</p>}
        {input('Terrain','terrain','text','Gravel, singletrack…')}
        {input('Expected conditions','conditions','text','Cool nights, afternoon rain…')}
        <p>{snapshot?'Saved':'Current'} rig and shopping list<br/>{bike(snapshot?.rig??rig)}</p>
        {draft.source&&<label className="replace"><input type="checkbox" checked={replace} onChange={e=>switchRig(e.target.checked)}/>
          Use current rig and shopping list instead</label>}
        <Packing rig={target} items={draft.packing} assignments={assignments}
          update={(packing,next,payload=target.payload)=>{
            const updated={...target,payload}
            packedLoad(updated,packing,next)
            setDraft({...draft,rig:updated,packing,assignments:next})
            setError('')
          }}/>
        {error&&<p role="alert">{error}</p>}
        <div className="row"><button type="button" onClick={list}>Cancel</button><button className="install">Save trip</button></div>
      </form>:<>
        <p>Plans stay in this browser. Opening a trip restores its rig and shopping list. Shared links omit trip and shopping details.</p>
        {error&&<p role="alert">{error}</p>}
        {plans&&<>
          <button className="install" onClick={()=>edit()}>New trip</button>
          <Inventory/>
          {!!plans.unreadable&&<p role="alert">Some plans are damaged or use an unsupported version. They were left untouched.</p>}
          {plans.trips.map(trip=><article key={trip.id}>
            <h3>{trip.name}</h3>
            <p>{trip.start} – {trip.end} · {lengthLabel(trip.days)}</p>
            <p>{bike(trip.rig)}</p>
            {!!trip.packing.length&&<Summary items={trip.packing}/>}
            {(trip.terrain||trip.conditions)&&<p>{[trip.terrain,trip.conditions].filter(Boolean).join(' · ')}</p>}
            <div className="row">
              <button aria-label={'Open '+trip.name} onClick={()=>{
                const {loaded,assigned}=packedLoad(trip.rig,trip.packing,trip.assignments)
                restore(loaded,trip.shopping,assigned)
                dialog.current?.close()
              }}>Open</button>
              <button aria-label={'Edit '+trip.name} onClick={()=>edit(trip)}>Edit</button>
              <button aria-label={'Duplicate '+trip.name} onClick={()=>edit(trip,true)}>Duplicate</button>
            </div>
          </article>)}
        </>}
      </>}
    </dialog>
  </>
}
