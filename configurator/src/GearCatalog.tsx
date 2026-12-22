import {useRef,useState} from 'react'
import {ArrowUpRight,Search,X} from 'lucide-react'
import {hardware,isRearBag,assemblies,bikeInfo,bikes,catalog,fit,unavailableReason,registry,selectable as variants,mounts,pack,type Assembly,type Model} from './catalog'
import {GearRequest} from './GearRequest'
import {HardwareDetails} from './HardwareDetails'
import type {Rig} from './rigFile'
import {details} from './productDetails'

const categories=[...new Set(variants.map(id=>details[id].category))]
const capacities=[...new Set(variants.map(id=>assemblies[id].litres))].sort((a,b)=>a-b)
const volume=(litres:number)=>litres?litres+' L':'No storage'
const pageSize=24
const empty={search:'',category:'',mount:'',capacity:''}

export function GearCatalog({trigger,rig,ready,toggle}:{trigger:React.Ref<HTMLButtonElement>,rig:Rig & {model:Model},ready:boolean,toggle:(id:Assembly)=>void}){
  const dialog=useRef<HTMLDialogElement>(null)
  const [open,setOpen]=useState(false)
  const [requesting,setRequesting]=useState(false)
  const [filters,setFilters]=useState(empty)
  const [page,setPage]=useState(0)
  function set(next:typeof empty){
    setPage(0)
    setFilters(next)
  }
  const {model,load,fitted}=rig
  const results=open?variants.filter(id=>{
    const {category,variant}=details[id]
    const {name,litres}=assemblies[id]
    const mount=id==='Rear'||id==='Divide'||isRearBag(id)?'Rear':catalog[id].mount
    const {requires,supplied,separate}=hardware[id]
    const terms=[name,variant,requires,supplied,separate,volume(litres),id==='Rear'||id==='Divide'?'':catalog[id].size].join(' ').toLowerCase()
    return filters.search.toLowerCase().trim().split(/\s+/).every(word=>terms.includes(word))
      && (!filters.category||category===filters.category)
      && (!filters.mount||mount===filters.mount)
      && (!filters.capacity||litres===Number(filters.capacity))
  }):[]
  function filter(key:'category'|'mount'|'capacity',label:string,options:readonly string[]){
    return <select aria-label={label} value={filters[key]} onChange={e=>set({...filters,[key]:e.target.value})}>
      <option value="">{label}</option>
      {options.map(value=><option key={value} value={value}>{key==='capacity'?volume(Number(value)):value}</option>)}
    </select>
  }
  const request=<button className="requestGear" onClick={()=>setRequesting(true)}>Request gear</button>
  return <>
    <button ref={trigger} className="browse" onClick={()=>{setOpen(true);dialog.current?.showModal();dialog.current?.scrollTo(0,0)}}><Search/>Browse gear</button>
    <dialog onClose={()=>setOpen(false)} className="catalog" ref={dialog} aria-labelledby="catalog-title">
      <div className="row"><h2 id="catalog-title">Gear catalog</h2>
        {!!results.length&&request}
        <button aria-label="Close catalog" onClick={()=>dialog.current?.close()}><X/></button></div>
      {open&&<>
        <p>{bikeInfo(model).name} · Size {bikes[model].size} · Fit unverified</p>
        <input type="search" aria-label="Search gear" placeholder="Search brand or product" value={filters.search}
          onChange={e=>set({...filters,search:e.target.value})}/>
        <div className="filters">
          {filter('category','Category',categories)}
          {filter('mount','Mount',[...mounts,'Rear'])}
          {filter('capacity','Capacity',capacities.map(String))}
        </div>
        <div className="row"><span role="status">{results.length} of {variants.length} variants</span>
          <button onClick={()=>set(empty)}>Clear filters</button></div>
        {!results.length&&<div className="emptyGear"><p>No gear matches. Try another brand or clear filters to see all gear.</p>{request}</div>}
        {results.length>pageSize&&<div className="row">
          <button disabled={!page} onClick={()=>setPage(page-1)}>Previous page</button>
          <span>{page+1} / {Math.ceil(results.length/pageSize)}</span>
          <button disabled={(page+1)*pageSize>=results.length} onClick={()=>setPage(page+1)}>Next page</button>
        </div>}
        {results.slice(page*pageSize,(page+1)*pageSize).map(id=>{
          const {category,variant,url}=details[id]
          const {name,grams,litres}=assemblies[id]
          const rear=id==='Rear'||id==='Divide'
          const mount=rear||isRearBag(id)?'Rear':catalog[id].mount
          const current=rear||id==='SeatBag'?fitted??load.Saddle:load[catalog[id].mount]
          const action=current===id?'Remove':current?'Swap to':'Install'
          const reason=rear?undefined:unavailableReason(model,id,id==='SeatBag'?null:fitted)
          const available=!reason
          const conflict=available&&!rear&&fit[model].contacts[id]?.some(hit=>!Object.hasOwn(catalog,hit))
          const size=id==='Rear'?pack.capacity+' L + '+pack.pockets+' L pockets':rear?volume(litres):catalog[id].size
          return <article key={id}>
            <img loading="lazy" onError={e=>{e.currentTarget.hidden=true}} src={'./'+registry[id].preview} alt=""/>
            <div>
              <small>{category} · {mount}</small>
              <h3>{name}</h3>
              <p>{variant}</p>
              <p>{size}{category==='Cargo cages'&&' · No storage'} · {grams===null?'Dry weight unknown':grams+' g'}</p>
              {available&&<HardwareDetails rig={rig} id={id}/>}
              {url&&<a href={url} target="_blank" rel="noreferrer">Manufacturer specs <ArrowUpRight/></a>}
              <p className={conflict?'hit':''}>{!available?'Unavailable · '+reason:
                conflict?'3D preview · Modeled overlap':'3D preview available'}</p>
            </div>
            {available&&<button className="install" disabled={!ready} aria-label={action+' '+name+' '+size}
              onClick={()=>{toggle(id);dialog.current?.close()}}>{action}</button>}
          </article>
        })}
      </>}
    </dialog>
    {requesting&&<GearRequest model={model} search={filters.search} category={filters.category}
      categories={categories} onClose={()=>setRequesting(false)}/>}
  </>
}
