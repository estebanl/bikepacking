import {useRef,useState} from 'react'
import {ArrowUpRight,Search,X} from 'lucide-react'
import {hardware,isRearBag,assemblies,bikeInfo,bikes,catalog,divide,estimate,unavailableReason,items,mounts,pack,type Assembly,type Model} from './catalog'
import {GearRequest} from './GearRequest'
import {HardwareDetails} from './HardwareDetails'
import {toggleItem,type Rig} from './rigFile'

const zip={category:'Bags',variant:'Strap mount',url:'https://www.tailfin.cc/ca/product/top-tube-cockpit/top-tube-bag/'}
const bottle={category:'Hydration',variant:'Generic · Standard cage position',url:null}
const raised={...bottle,variant:'Generic · Raised cage position'}
const accessory={category:'Bags',variant:'Generic · Requires Divide · Estimated dry mass',url:null}
const details={
  SeatBag:{category:'Bags',variant:'Generic · Saddle rails · Estimated dry mass',url:null},
  PanLeft:accessory,PanRight:accessory,RackTop:accessory,
  Zip08:zip, Zip11:zip,
  Half:{category:'Bags',variant:'With straps',url:'https://www.tailfin.cc/ca/product/frame-bags/half-frame-bag/'},
  Roll:{category:'Bags',variant:'Small · 448 mm',url:'https://www.tailfin.cc/ca/product/bar-systems/bar-cage/'},
  Pack9:{category:'Bags',variant:'Straps and spacers · 400 mm',url:'https://downloads.ortlieb.com/datasheet/en/handlebar_pack.pdf'},
  PackQR:{category:'Bags',variant:'Bar-Lock · 320 mm',url:'https://downloads.ortlieb.com/datasheet/en/handlebar_pack_qr.pdf'},
  Compact:{category:'Bags',variant:'Generic · Estimated dry mass',url:null},
  Bottle:bottle, Short:bottle, Raised:raised, ShortRaised:raised,
  Rear:{category:'Bags',variant:pack.currentName+' · '+pack.variant,url:pack.url},
  Divide:{category:'Racks',variant:'Axle Fit Kit · Bags sold separately',url:divide.url}
}
const variants=[...items,'Rear','Divide'] as const
const categories=[...new Set(variants.map(id=>details[id].category))]
const capacities=[...new Set(variants.map(id=>assemblies[id].litres))].sort((a,b)=>a-b)
const volume=(litres:number)=>litres?litres+' L':'No storage'
const empty={search:'',category:'',mount:'',capacity:''}

export function GearCatalog({rig,ready,toggle}:{rig:Rig & {model:Model},ready:boolean,toggle:(id:Assembly)=>void}){
  const dialog=useRef<HTMLDialogElement>(null)
  const [open,setOpen]=useState(false)
  const [requesting,setRequesting]=useState(false)
  const [filters,set]=useState(empty)
  const {model,load,fitted,drop}=rig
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
    <button className="browse" onClick={()=>{setOpen(true);dialog.current?.showModal();dialog.current?.scrollTo(0,0)}}><Search/>Browse gear</button>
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
        {results.map(id=>{
          const {category,variant,url}=details[id]
          const {name,grams,litres}=assemblies[id]
          const rear=id==='Rear'||id==='Divide'
          const mount=rear||isRearBag(id)?'Rear':catalog[id].mount
          const current=rear||id==='SeatBag'?fitted??load.Saddle:load[catalog[id].mount]
          const action=current===id?'Remove':current?'Swap to':'Install'
          const reason=rear?undefined:unavailableReason(model,id,id==='SeatBag'?null:fitted)
          const available=!reason
          const preview=available&&current!==id?toggleItem(rig,id):rig
          const conflict=available&&estimate(preview.load,preview.fitted,drop,{},undefined,model).affected.has(id)
          const size=id==='Rear'?pack.capacity+' L + '+pack.pockets+' L pockets':rear?volume(litres):catalog[id].size
          return <article key={id}>
            <img src={id==='Rear'?'./pack.png':id==='Divide'?'./divide.png':'./'+id+'.webp'} alt=""/>
            <div>
              <small>{category} · {mount}</small>
              <h3>{name}</h3>
              <p>{variant}</p>
              <p>{size} · {grams===null?'Dry weight unknown':grams+' g'}</p>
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
