import {snapshot,subscribe} from './pairs'
import {manualRig} from './assignments'
import type {Payload} from './catalog'
import {finishes,finishFor} from './paint'
import {useEffect, useRef, useState, useSyncExternalStore} from 'react'
import {createRoot} from 'react-dom/client'
import {create} from 'zustand'
import {Mountain, Rotate3d, Plus, Minus, RotateCcw, Check, ArrowUpRight, ChevronDown, Info, Focus, X, Bike, LoaderCircle} from 'lucide-react'
import {studio,views,type ModelStatus,type Options,type Studio,type View} from './studio'
import {rearBags,clearance, parts, unavailableReason, bikeInfo, isGravel, pack, divide, type Assembly, type Rear, mounts, catalog, registry, items, estimate, assemblies, bikes, models, type Model} from './catalog'
import {CompatibilityReport} from './CompatibilityReport'
import {HardwareDetails} from './HardwareDetails'
import {GearCatalog} from './GearCatalog'
import {Library} from './Library'
import {toggleItem,changeBike,readURL,link,type Rig} from './rigFile'
import {ShoppingList} from './ShoppingList'
import {TripPlans} from './TripPlans'
import {emptyShopping,readShopping,type Shopping} from './shopping'
import './style.css'

function fromLocation(){
  const assigned:Payload=history.state?.assigned??{}
  const shopping=readShopping(history.state?.shopping)
  const url=new URL(location.href)
  const view=views.find(v=>v===url.searchParams.get('view'))??'Overview'
  try{
    const rig=readURL(url)
    return {shopping,assigned,paint:undefined,...rig,model:rig.model??'blur-m',notice:'',view,spin:false,error:''}
  }
  catch(e){
    return {shopping,assigned,paint:undefined,...readURL(new URL(url.origin)),model:'blur-m' as Model,notice:'',view,spin:false,
      error:e instanceof Error?e.message:'Invalid setup.'}
  }
}
const useRig=create<Options & Rig & {assigned:Payload,shopping:Shopping,model:Model,notice:string,error:string}>(()=>fromLocation())
let navigating=false
let editing=false
function navigate(next:ReturnType<typeof fromLocation>){
  navigating=true
  editing=false
  try{useRig.setState(next)}finally{navigating=false}
}
window.addEventListener('popstate',()=>navigate(fromLocation()))
function restore(next:Rig,shopping:Shopping=emptyShopping(),assigned:Payload={}){
  history.pushState({shopping,assigned},'',link(next,new URL(location.href)))
  navigate(fromLocation())
}
useRig.subscribe((next,prev)=>{
  if(navigating)return
  const state={shopping:next.shopping,assigned:next.assigned}
  if(next.shopping!==prev.shopping)history.replaceState(state,'')
  if(next.paint===prev.paint && next.model===prev.model && next.load===prev.load && next.fitted===prev.fitted && next.drop===prev.drop &&
    next.payload===prev.payload && next.bottleGrams===prev.bottleGrams)return
  // Keep one history entry per edit session, with the latest slider and input values.
  const url=link(next,new URL(location.href))
  if(editing)history.replaceState(state,'',url)
  else history.pushState(state,'',url)
  editing=true
  if(next.error)useRig.setState({error:''})
})
function manual(){useRig.setState({view:null,spin:false})}
function select(view:View){useRig.setState({view,spin:false})}
function kg(g:number){return (g/1000).toFixed(3)+' kg'}
function gramsInput(label:string,value:number|undefined, update:(g:number|undefined)=>void){
  return <input aria-label={label} inputMode="numeric" maxLength={5} placeholder="—" value={value??''}
    onChange={e=>{
      const v=e.target.value
      if(/^\d*$/.test(v))update(Number(v)||undefined)
    }}/>
}
function App(){
  useSyncExternalStore(subscribe,snapshot)
  const settings=useRig()
  const {model,view,spin,fitted,drop,load,payload,bottleGrams}=settings
  const manualContents=manualRig(settings,settings.assigned)
  const paint=finishFor(settings.paint)
  const bike=bikes[model]
  const gravel=isGravel(model)
  const info=bikeInfo(model)
  useEffect(()=>{document.title=info.name+' · Rig Studio'},[info.name])
  const [mount,setMount]=useState<typeof mounts[number]|null>(null)
  const result=estimate(load,fitted,drop,payload,bottleGrams,model)
  const {warnings,clash,affected,installed,missing,total,front}=result
  const tireClash=result.tireClash
  const partial=missing.length>0
  const split=front/total*100
  const count=Object.keys(load).length
  const {hoodWidth,gaps}=clearance(model,load.Handlebar)
  const selected=mount && load[mount]
  const options=mount?items.filter(i=>catalog[i].mount===mount&&(!registry[i].retired||selected===i)):[]
  const host=useRef<HTMLDivElement>(null)
  const api=useRef<Studio|null>(null)
  const [state,change]=useState<'loading'|'ready'|'error'>('loading')
  const [details,setDetails]=useState<Rear|null>(null)
  const [modelStatus,setModelStatus]=useState<ModelStatus>(null)
  function retainedAssignments(contents:Payload){
    const assigned={...useRig.getState().assigned}
    for(const id of Object.keys(assigned) as Assembly[]){
      if(!contents[id])delete assigned[id]
    }
    return assigned
  }
  function toggleGear(id:Assembly){
    api.current?.choose(id,()=>applyGear(id))
  }
  function applyGear(id:Assembly){
    const changes=toggleItem(useRig.getState(),id)
    const bar=id!=='Rear'&&id!=='Divide'&&catalog[id].mount==='Handlebar'
    useRig.setState({...changes,assigned:retainedAssignments(changes.payload),...(bar?{view:'Handlebar',spin:false}:{})})
  }
  useEffect(()=>{
    try {
      change('loading')
      setMount(null)
      setModelStatus(null)
      const viewer=studio(model,host.current!,manual,()=>change('ready'),()=>change('error'),setModelStatus)
      api.current=viewer
      viewer.update(useRig.getState())
      const unsub=useRig.subscribe(s=>{if(s.model===model)viewer.update(s,navigating);else viewer.cancelAll()})
      return ()=>{unsub();viewer.dispose()}
    } catch {change('error')}
  },[model])
  const ready=state==='ready'
  return <>
    <header>
      <div className="wordmark"><Mountain size={30} strokeWidth={2.3}/>Rig Studio</div>
      <span className="divider"/><span className="sub">Bikepacking configurator</span>
      <Library installing={modelStatus?.installing} shopping={settings.shopping} rig={settings} restore={restore}/>
      <a href="../">Route map <ArrowUpRight size={16}/></a>
    </header>
    <main>
      <section className="stage" aria-label="Bike viewer">
        <div className={'caption'+(clash||warnings.length?' warning':'')}><span className="dot"/>{clash?'Saddle overlaps pack':warnings.length?'Modeled interference':count?'Fit unverified · '+(count + Number(!!fitted))+' installed':fitted==='Divide'?'Divide installed':fitted?'AeroPack installed':'Bare bike'}</div>
        <div className="scene" ref={host}/>
        {!ready && <div className="message" role="status">{state==='loading'?<><LoaderCircle className="loader"/> Loading model…</>:<>Unable to load 3D. Check WebGL and your connection. <button onClick={()=>location.reload()}>Retry</button></>}</div>}
        {settings.error&&<div className="linkError" role="alert">Could not open this rig. {settings.error} Showing the bare bike.
          <button onClick={()=>restore({load:{},payload:{},fitted:null,drop:0})}>Start fresh</button>
        </div>}
        <div className="zoom">
          <button title="Zoom in" disabled={!ready} onClick={()=>api.current?.zoom(.82)}><Plus/></button>
          <button title="Zoom out" disabled={!ready} onClick={()=>api.current?.zoom(1/.82)}><Minus/></button>
          <button title="Reset view" disabled={!ready} onClick={()=>{select('Overview');api.current?.reset()}}><RotateCcw/></button>
        </div>
        <footer>
          <div className="views">{views.slice(0,4).map(v=><button key={v} disabled={!ready} aria-pressed={v===view} onClick={()=>select(v)}>{v}</button>)}
          <button title="Auto rotate" disabled={!ready} aria-pressed={spin} onClick={()=>useRig.setState({spin:!spin,view:null})}><Rotate3d/></button></div>
          <span>Drag to rotate · Scroll or pinch to zoom</span>
        </footer>
      </section>
      <aside>
        <div className="identity">
          <div className="eyebrow"><Bike size={17}/>Your bike</div>
          <h1>{info.name}</h1>
          <p>{info.year} · {info.build} · Size {bike.size}</p>
          {model.startsWith('solo-')?<div className="paint wine"><i/>Red Red Wine / Highway to Hell</div>:
           gravel?<div className="paint sage"><i/>Gloss Sage Luster</div>:
            <div className="palette" role="group" aria-label="Frame colour">
              <div className="finish" aria-live="polite">{paint.name}<span>{paint.years}</span></div>
              <div className="swatches">{finishes.map(f=>{
                const label=f.name+' · '+f.years
                return <button key={f.id} title={label} aria-label={label} aria-pressed={paint===f}
                  onClick={()=>useRig.setState({paint:f.id})}>
                  <i style={{backgroundColor:f.frame,borderBottomColor:f.ink}}/>
                </button>
              })}</div>
            </div>}
          <div className="bikePicker">
            <select aria-label="Bike and size" value={model} onChange={e=>{
              const target=e.target.value as Model
              editing=false
              const changes=changeBike(settings,target)
              useRig.setState({...changes,assigned:retainedAssignments(changes.payload),view:'Overview',spin:false})
            }}>
              {models.map(id=><option key={id} value={id}>{bikeInfo(id).name} · Size {bikes[id].size}
                {load.Handlebar&&unavailableReason(id,load.Handlebar)?' · Removes '+catalog[load.Handlebar].name+' and cargo':''}</option>)}
            </select>
            <p>{bike.wheelbase} mm wheelbase · {bike.reach} mm reach · {bike.stack} mm stack</p>
            {settings.notice&&<p role="status">{settings.notice}</p>}
          </div>
        </div>
        <section className="weights">
          <details>
            <summary>
              <span>{partial?'Known subtotal':'Estimated total'} <b>{kg(total)}</b></span>
              <span>{+result.usable.toFixed(2)} L usable storage <ChevronDown/></span>
            </summary>
            {result.balanceKnown?<div className="balance">
              <div><span>Rear {kg(total-Math.round(front))}</span><span>Front {kg(front)}</span></div>
              <div className="track"><i style={{width:split+'%'}}/></div>
              <p>{partial?'Known mass only · ':''}Static estimate · No rider</p>
            </div>:<p>Axle balance unknown. Missing load center.</p>}
            <dl>
              <dt>Base bike</dt><dd>{kg(bike.grams)}</dd>
              <dt>Installed gear{partial?' (known)':''}</dt><dd>{kg(result.gear)}</dd>
              <dt>Payload</dt><dd>{kg(result.cargo)}</dd>
              <dt>Nominal storage</dt><dd>{+result.capacity.toFixed(2)} L</dd>
              {result.water>0&&<><dt>Water capacity</dt><dd>{result.water*1000} ml</dd></>}
            </dl>
            <h3>Payload by item</h3>
            {!installed.length&&<p>Install gear to add contents.</p>}
            {installed.map(id=><label key={id} className={affected.has(id)?'hit':''}>
              <span>{assemblies[id].name}<small>{assemblies[id].grams??bottleGrams??'Unknown'} g dry · {assemblies[id].litres} L</small>{settings.assigned[id]&&<small>{settings.assigned[id]} g assigned · Manual extra</small>}</span>
              {gramsInput(assemblies[id].name+' payload in grams',manualContents.payload[id],g=>{
                const combined=(g??0)+(settings.assigned[id]??0)
                if(combined>99999)return
                const next={...payload}
                if(combined)next[id]=combined
                else delete next[id]
                useRig.setState({payload:next})
              })} g
            </label>)}
            {fitted==='Divide'&&<p>Only enter loose cargo on the rack. Enter each bag’s contents separately.</p>}
            {load['Down tube']&&<p>New bottles start full at 1 g per ml. Edit payload for your actual fill.</p>}
            {load['Down tube']&&<label>Bottle + cage dry mass {gramsInput('Bottle + cage dry mass in grams',bottleGrams,g=>useRig.setState({bottleGrams:g}))} g</label>}
            <h3>Clearance</h3>
            {warnings.map(w=><p className="hit" key={w}>{w}</p>)}
            <p>{!result.unresolved.size&&installed.length>0&&(!load.Handlebar||typeof gaps?.['Front tire']==='number')&&!warnings.some(w=>w.includes('tire'))?'No tire overlap detected at rest. ':''}Suspension travel and bottle removal clearance unknown. Usable volume excludes items with detected overlap or unresolved fit. Fit remains unverified.</p>
            <h3>Assumptions</h3>
            <p>Level ground, 45% of the bare bike mass on the front wheel. Contents sit at each assembly’s estimated center. Hardware is counted once per assembly. {fitted?'Replacement axle and adapter mass differences are unknown and omitted. ':''}Storage includes pockets. Water is counted separately. No load limits are inferred.</p>
          </details>
          {result.water>0&&<p>{result.usableWater*1000} of {result.water*1000} ml usable water · Removal clearance untested</p>}
          {result.provisional&&<p role="status">Provisional totals. {result.unresolved.size>0&&
            ([...result.unresolved.values()].includes('unknown')?'Fit unknown.':'Fit checks pending.')}</p>}
          {partial&&<p className="hit">Bottle and cage dry mass missing. Totals and axle estimates are partial.</p>}
        </section>
        <CompatibilityReport result={result} model={model} view={view} ready={ready} select={select}/>
        <section className="mounts">
          <TripPlans installing={modelStatus?.installing} rig={manualContents} shopping={settings.shopping} restore={restore}/>
          <ShoppingList installing={modelStatus?.installing} installed={installed} model={model} shopping={settings.shopping} update={shopping=>useRig.setState({shopping})}/>
          <GearCatalog rig={settings} ready={ready} toggle={id=>{
            toggleGear(id)
            const slot=id==='Rear'||id==='Divide'?null:mounts.find(m=>m===catalog[id].mount)??null
            setMount(slot)
            select(slot??(id==='PanLeft'?'Left side':'Drive side'))
          }}/>
          {modelStatus&&<div role="status">{modelStatus.retry?<>
            Couldn’t load the {assemblies[modelStatus.id].name} model. Your selection is unchanged.
            <button onClick={modelStatus.retry}>Retry model</button>
            {modelStatus.stale&&<button onClick={()=>location.reload()}>Reload catalog</button>}
          </>:'Loading '+assemblies[modelStatus.id].name+' model…'}</div>}
          <h2>Attachment points</h2>
          <div className="detailViews">{mounts.map(m=>
            <button className={load[m]&&affected.has(load[m])?'hit':''} key={m} disabled={!ready} aria-pressed={mount===m} onClick={()=>{
              setMount(m)
              select(m)
            }}>{load[m]?<Check/>:<Focus/>}{m}</button>)}</div>
          {mount && <div className="options">
            {options.length>24&&<p>Showing the first 24 options and your selection. Use Browse gear to search all {options.length} options.</p>}
            {options.filter((id,index)=>index<24||id===selected).map(i=>{
              const item=catalog[i]
              const reason=unavailableReason(model,i)
              const action=selected===i?'Remove':selected?'Swap to':'Install'
              return <div className="choice" key={i}>
                <div>
                  <h3>{item.name}</h3>
                  <p>{item.size}{registry[i].massSource==='estimate'&&' · '+item.grams+' g estimated'}{reason&&' · Unavailable'}</p>
                  {reason?<p>{reason}</p>:<HardwareDetails rig={settings} id={i}/>}
                </div>
                {!reason&&
                  <button disabled={!ready} aria-label={action+' '+item.size} onClick={()=>toggleGear(i)}>{action}</button>}
              </div>
            })}
          </div>}
          {mount==='Down tube'&&<p>Installing a bottle adds its full water weight. Check cage mounts and removal clearance on your bike.</p>}
          {((mount==='Handlebar'&&hoodWidth)||load.Handlebar)&&<section className="clearance" aria-label="Handlebar clearance">
            <h3>Handlebar clearance{load.Handlebar&&' · '+catalog[load.Handlebar].size}</h3>
            {hoodWidth&&!load.Handlebar&&<button disabled={!ready} aria-pressed={view==='Hoods'} onClick={()=>select('Hoods')}>
              <Focus/>Between hoods <span>{hoodWidth} mm</span></button>}
            {load.Handlebar&&<>
              {hoodWidth&&<p>{hoodWidth} mm between hoods</p>}
              {parts.map(part=>{
                const gap=gaps?.[part]
                if(gap===undefined)return <div key={part}>{part}<span>Unknown</span></div>
                return <button key={part} disabled={!ready} aria-pressed={view===part}
                  className={gap==='interference'?'hit':''} onClick={()=>select(part)}>
                  <Focus/>{part}<span>{typeof gap==='number'?(gap===0?'<1':gap)+' mm':'Interference'}</span>
                </button>
              })}
              <p>Select a part to highlight it. Gaps are measured at rest, excluding bar mounts. Steering can shift hoses and suspension compression can reduce tire clearance. Neither is simulated.</p>
            </>}
          </section>}
          {(mount||count>0)&&<div className="fit" role="status">
            {warnings.map(w=><strong key={w}>{w}</strong>)}
            <p>Fit unverified. {warnings.length?'These parts overlap in the model. ':''}Check straps, cable routing, steering and suspension travel.</p>
          </div>}
        </section>
        <section className="gear">
          <h2>Rear luggage</h2>
          {(['Rear','Divide'] as const).map(id=>{
            const rack=id==='Divide'
            const active=fitted===id
            if(registry[id].retired&&!active)return null
            const label=rack?'Divide':'AeroPack'
            const expanded=details===id
            return <div key={id}>
              <div className={'card'+(active?' active':'')+(active&&clash?' blocked':'')}>
                <div className="product">
                  <img src={'./'+registry[id].preview} alt={rack?'Black rack with low pannier rails':'Black roll-top bag and alloy arch'}/>
                  <div><h3>{assemblies[id].name}</h3>
                    {rack?<><p>Rear rack · Axle Fit Kit</p><p>{divide.grams} g · Bags sold separately</p></>:
                      <><p>{pack.variant}</p><p>{pack.capacity} L main bag + {pack.pockets} L pockets</p></>}
                  </div>
                </div>
                <HardwareDetails rig={settings} id={id}/>
                <button className="install" disabled={!ready} onClick={()=>toggleGear(id)}>
                  {active?<Minus/>:<Plus/>}{active?'Remove':fitted||load.Saddle?'Swap to':'Install'} {label}
                </button>
              </div>
              <button className="details" aria-expanded={expanded} onClick={()=>setDetails(expanded?null:id)}>
                {label} hardware &amp; dimensions {expanded?<X/>:<ChevronDown/>}
              </button>
              {expanded&&<div className="spec">{rack?<><p>Black 6061 aluminum · 266 × 100 mm deck · 13 mm tubing · 10 mm pannier rails.</p>
                <p>Rack rating is 25 kg on eyelets or 31.75 kg with the optional axle Fit Kit shown. Bike limits may be lower. Fit Kit mass excluded.</p>
                <a href={divide.url} target="_blank" rel="noreferrer">Old Man Mountain specifications <ArrowUpRight/></a></>:
                <><p>Now sold as the {pack.currentName}. The bag is {pack.length} mm long and widens from {pack.frontWidth} to {pack.rearWidth} mm. Arch height is {pack.arch} mm from the axle.</p>
                <ul>{pack.hardware.map(h=><li key={h}><Check/>{h}</li>)}</ul><a href={pack.url} target="_blank" rel="noreferrer">Tailfin specifications <ArrowUpRight/></a></>}</div>}
            </div>
          })}
          {rearBags.map(id=>{
            const item=catalog[id]
            const active=load[item.mount]===id
            if(registry[id].retired&&!active)return null
            if(id!=='SeatBag'&&unavailableReason(model,id,fitted))return null
            const action=active?'Remove':id==='SeatBag'&&fitted?'Swap to':'Install'
            return <div key={id} className="choice">
              <div><h3>{item.name}</h3><p>{item.size} · {item.grams} g estimated</p><HardwareDetails rig={settings} id={id}/></div>
              <button disabled={!ready} aria-label={action+' '+item.name} onClick={()=>toggleGear(id)}>{action}</button>
            </div>
          })}
          <p>{fitted==='Divide'?'Removing or swapping the rack removes its bags and contents.':'Install Divide to add a rack-top bag or panniers.'}</p>
        </section>
        <section className="inspect">
          <h2>Inspect fit</h2>
          <div className="detailViews">{views.slice(4,6).map(v=><button key={v} disabled={!ready} aria-pressed={view===v} onClick={()=>select(v)}><Focus/>{v}</button>)}</div>
          {gravel?<p>Fixed seatpost</p>:<><label htmlFor="drop">Dropper travel <output>{drop} mm</output></label>
          <input id="drop" type="range" min="0" max="150" step="5" disabled={!ready} value={drop} onChange={e=>useRig.setState({drop:+e.target.value})}/>
          <div className="scale"><span>Extended</span><span>Lowered</span></div></>}
          <div className={'note'+(clash||tireClash?' warning':'')} role="status"><Info/><div>
            <strong>{tireClash?'Saddle bag overlaps the rear tire':clash?'Saddle overlaps pack':'Fit unverified'}</strong>
            <p>{clash||tireClash?'Raise the post or remove the bag. ':''}Dynamic clearance unverified. Check axle fit, heel clearance and suspension travel. The rear wheel is shown at rest.</p>
          </div></div>
        </section>
      </aside>
    </main>
  </>
}
createRoot(document.getElementById('root')!).render(<App/>)
