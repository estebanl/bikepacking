import {useEffect,useState} from 'react'
import {Backpack,Bike,Bookmark,Box,ChevronRight,Menu,Moon,Plus,Route,Sun,TriangleAlert,Weight} from 'lucide-react'
import type {estimate} from './catalog'

const themeKey='rig-studio:theme'
export function ThemeButton(){
  const [choice,setChoice]=useState(()=>{
    try{return localStorage.getItem(themeKey)}catch{return null}
  })
  const [system,setSystem]=useState(()=>matchMedia('(prefers-color-scheme: dark)').matches)
  const dark=choice?choice==='dark':system
  useEffect(()=>{
    const media=matchMedia('(prefers-color-scheme: dark)')
    const update=()=>setSystem(media.matches)
    media.addEventListener('change',update)
    return ()=>media.removeEventListener('change',update)
  },[])
  useEffect(()=>{
    document.documentElement.dataset.theme=dark?'dark':'light'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',dark?'#101412':'#F6F8F6')
  },[dark])
  const next=dark?'light':'dark'
  return <button title={'Switch to '+next+' mode'} onClick={()=>{
    setChoice(next)
    try{localStorage.setItem(themeKey,next)}catch{/* Private browsing can disable storage. */}
  }}>{dark?<Sun/>:<Moon/>}</button>
}

type Actions={build:()=>void,gear:()=>void,trips:()=>void,saved:()=>void,installing?:boolean}
export function Navigation({build,gear,trips,saved,installing}:Actions){
  return <nav aria-label="Rig Studio">
    <button className="menuButton" popoverTarget="tools" title="Studio menu"><Menu/></button>
    <button className="fab" onClick={gear} title="Open gear catalog"><Plus/></button>
    <button aria-current="page" onClick={build}><Bike/>Build</button>
    <button onClick={gear}><Backpack/>Gear</button>
    <button disabled={installing} onClick={trips}><Route/>Trips</button>
    <button disabled={installing} onClick={saved}><Bookmark/>Saved</button>
  </nav>
}

type Totals={result:ReturnType<typeof estimate>,weight:()=>void,report:()=>void}
export function TotalsBar({result,weight,report}:Totals){
  const {total,missing,usable,capacity,warnings,installed,provisional}=result
  const n=warnings.length
  return <section className="totals" aria-label="Build summary">
    <button onClick={weight}><span><Weight/>{missing.length?'Known subtotal':provisional?'Provisional':'Packed est.'}</span>
      <strong>{+(total/1000).toFixed(3)} kg</strong><ChevronRight/></button>
    <button onClick={weight}><span><Box/>Usable{provisional?' est.':''}</span>
      <strong>{+usable.toFixed(2)} / {+capacity.toFixed(2)} L</strong><ChevronRight/></button>
    <button onClick={report} className={n?'warning':''}><span><TriangleAlert/>Fit</span>
      <strong>{n?n+(n===1?' warning':' warnings'):result.unresolved.size?'Unknown':installed.length?'Unverified':'Bare bike'}</strong><ChevronRight/></button>
  </section>
}
