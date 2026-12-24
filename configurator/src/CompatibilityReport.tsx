import {ChevronDown,Focus} from 'lucide-react'
import {assemblies,catalog,clearance,hardware,parts,type Mount,type estimate,type Model} from './catalog'
import {Requirements} from './HardwareDetails'
import type {View} from './studio'

const mountViews:Record<Mount,View>={
  'Top tube':'Top tube',Frame:'Frame',Handlebar:'Handlebar','Down tube':'Down tube','Under down tube':'Under down tube',
  'Left fork':'Left fork','Right fork':'Right fork','Left arch':'Left side','Right arch':'Drive side',
  Saddle:'Seatpost','Rack top':'Seatpost','Left rail':'Left side','Right rail':'Drive side'
}

type Props={
  open:boolean
  setOpen:(open:boolean)=>void
  result:ReturnType<typeof estimate>
  model:Model
  view:View|null
  ready:boolean
  select:(view:View)=>void
}

export function CompatibilityReport({open,setOpen,result,model,view,ready,select}:Props){
  const {installed,conflicts,warnings}=result
  function focus(target:View,label:string){
    return <button key={target} disabled={!ready} aria-pressed={view===target} onClick={()=>select(target)}>
      <Focus/>{label}
    </button>
  }
  return <section tabIndex={-1} className="report" aria-label="Compatibility report">
    <button className="reportToggle" aria-expanded={open} onClick={()=>setOpen(!open)}>
      Compatibility report
      <span className={warnings.length?'hit':''}>{warnings.length
        ?warnings.length+(warnings.length===1?' conflict':' conflicts')
        :installed.length?'Fit unverified':'No gear'}</span><ChevronDown/>
    </button>
    {open&&(!installed.length?<p>Install gear to review fit and mounting requirements.</p>:<>
      <p>Fit unverified. Checks use the stationary model at the selected saddle height. Verify load limits and clearance with packed bags through full suspension travel.</p>
      {installed.map(id=>{
        const rear=id==='Rear'||id==='Divide'
        const mount=rear?'Rear':catalog[id].mount
        const target=id==='Divide'?'Axle':id==='Rear'?'Seatpost':mountViews[catalog[id].mount]
        const hits=conflicts.get(id)
        const {gaps,hoodWidth}=!rear&&mount==='Handlebar'?clearance(model,id):{}
        const measured=parts.flatMap(part=>{
          const gap=gaps?.[part]
          return typeof gap==='number'?[focus(part,part+' · '+(gap===0?'<1':gap)+' mm')]:[]
        })
        const unknown=parts.filter(part=>gaps?.[part]===undefined)
        return <article key={id}>
          {focus(target,'Inspect '+mount)}
          <h3>{assemblies[id].name}{!rear&&' · '+catalog[id].size}</h3>
          <h4>Modeled conflicts</h4>
          {hits?.map(hit=><p className="hit" key={hit}>{hit}</p>)}
          {result.unresolved.has(id)?<p>{result.unresolved.get(id)==='pending'?'Fit check pending.':'Fit unknown.'}</p>
            :!hits&&<p>No overlap detected at rest.</p>}
          {parts.map(part=>gaps?.[part]==='interference'&&focus(part,'Inspect '+part))}
          <h4>Measured gaps</h4>
          {hoodWidth&&<p>{hoodWidth} mm between hoods</p>}
          {measured.length?measured
            :<p>No gap measurements available.</p>}
          {mount==='Handlebar'&&unknown.length>0&&<p>Unknown · {unknown.join(', ')}</p>}
          <h4>Required hardware</h4>
          <Requirements id={id}/>
          <h4>Check on your bike</h4>
          <p>{hardware[id].check}.{mount==='Down tube'&&assemblies[id].litres>0&&' Check bottle removal with bags installed.'}
            {mount==='Handlebar'&&' Turn the bars fully both ways and check hose movement. Bar measurements exclude mounting hardware.'}</p>
        </article>
      })}
    </>)}
  </section>
}
