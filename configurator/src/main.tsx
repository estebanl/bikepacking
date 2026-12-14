import {useEffect, useRef, useState} from 'react'
import {createRoot} from 'react-dom/client'
import {create} from 'zustand'
import {Mountain, Rotate3d, Plus, Minus, RotateCcw, Check, ArrowUpRight, ChevronDown, Info, Focus, X, Bike, LoaderCircle} from 'lucide-react'
import {studio,views,type Options,type Studio,type View} from './studio'
import {pack} from './catalog'
import overlap from './overlap.json'
import './style.css'

const params=new URLSearchParams(location.search)
const view=views.find(v=>v===params.get('view'))??'Overview'
const useRig=create<Options>(()=>({view,spin:false,fitted:params.has('pack'),drop:0}))
function manual(){useRig.setState({view:null,spin:false})}
function select(view:View){useRig.setState({view,spin:false})}
function App(){
  const settings=useRig()
  const {view,spin,fitted,drop}=settings
  const clash=fitted && overlap.includes(drop)
  const host=useRef<HTMLDivElement>(null)
  const api=useRef<Studio|null>(null)
  const [state,change]=useState<'loading'|'ready'|'error'>('loading')
  const [details,setDetails]=useState(false)
  useEffect(()=>{
    try {
      const viewer=studio(host.current!,manual,()=>change('ready'),()=>change('error'))
      api.current=viewer
      viewer.update(useRig.getState())
      const unsub=useRig.subscribe(s=>viewer.update(s))
      return ()=>{unsub();viewer.dispose()}
    } catch {change('error')}
  },[])
  const ready=state==='ready'
  return <>
    <header>
      <div className="wordmark"><Mountain size={30} strokeWidth={2.3}/>Rig Studio</div>
      <span className="divider"/><span className="sub">Bikepacking configurator</span>
      <a href="../">Route map <ArrowUpRight size={16}/></a>
    </header>
    <main>
      <section className="stage" aria-label="Bike viewer">
        <div className={'caption'+(clash?' warning':'')}><span className="dot"/>{clash?'Saddle overlaps pack':fitted?'AeroPack installed':'Bare bike'}</div>
        <div className="scene" ref={host}/>
        {!ready && <div className="message" role="status">{state==='loading'?<><LoaderCircle className="loader"/> Loading model…</>:<>Unable to load 3D. Check WebGL and your connection. <button onClick={()=>location.reload()}>Retry</button></>}</div>}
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
          <h1>Santa Cruz Blur</h1>
          <p>2027 · XX AXS Race FA RSV · Size M</p>
          <div className="paint"><i/>Gloss Tart Cherry</div>
        </div>
        <section className="gear">
          <h2>Rear luggage</h2>
          <div className={'card'+(fitted?' active':'')}>
            <div className="product">
              <img src="./pack.png" alt="Black roll-top bag and alloy arch"/>
              <div><h3>{pack.name}</h3><p>{pack.variant}</p><p>{pack.capacity} L main bag + {pack.pockets} L pockets</p></div>
            </div>
            <button className="install" disabled={!ready} onClick={()=>useRig.setState({fitted:!fitted})}>
            {fitted?<><Minus/>Remove AeroPack</>:<><Plus/>Install AeroPack</>}</button>
          </div>
          <button className="details" aria-expanded={details} onClick={()=>setDetails(!details)}>Hardware &amp; dimensions {details?<X/>:<ChevronDown/>}</button>
          {details&&<div className="spec"><p>Now sold as the {pack.currentName}. The bag is {pack.length} mm long and widens from {pack.frontWidth} to {pack.rearWidth} mm. Arch height is {pack.arch} mm from the axle.</p>
          <ul>{pack.hardware.map(h=><li key={h}><Check/>{h}</li>)}</ul><a href={pack.url} target="_blank" rel="noreferrer">Tailfin specifications <ArrowUpRight/></a></div>}
        </section>
        <section className="inspect">
          <h2>Inspect fit</h2>
          <div className="detailViews">{views.slice(4).map(v=><button key={v} disabled={!ready} aria-pressed={view===v} onClick={()=>select(v)}><Focus/>{v}</button>)}</div>
          <label htmlFor="drop">Dropper travel <output>{drop} mm</output></label>
          <input id="drop" type="range" min="0" max="150" step="5" disabled={!ready} value={drop} onChange={e=>useRig.setState({drop:+e.target.value})}/>
          <div className="scale"><span>Extended</span><span>Lowered</span></div>
          <div className={'note'+(clash?' warning':'')} role="status"><Info/><div><strong>{clash?'Saddle overlaps pack':'Fit unverified'}</strong><p>{clash?'The modeled saddle intersects this load. Raise the post or remove the bag. ':''}Confirm axle thread, post clearance and full suspension travel before riding. The rear wheel is shown at rest.</p></div></div>
        </section>
      </aside>
    </main>
  </>
}
createRoot(document.getElementById('root')!).render(<App/>)
