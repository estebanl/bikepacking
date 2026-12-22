import {useRef,useState} from 'react'
import {Bookmark,Copy,Trash2,X} from 'lucide-react'
import {serialize,deserialize,link,type Rig} from './rigFile'
import {Comparison} from './Comparison'
import {readShopping,type Shopping} from './shopping'

const prefix='bikepacking:blur:rig:'
function snapshot(name:string){
  const raw=localStorage.getItem(prefix+name)??''
  const data=JSON.parse(raw)
  return {rig:deserialize(typeof data?.rig==='string'?data.rig:raw),shopping:readShopping(data?.shopping)}
}
function readSaved(name:string){
  return snapshot(name).rig
}

export function Library({trigger,rig,shopping,restore,installing}:{trigger:React.Ref<HTMLButtonElement>,installing?:boolean,rig:Rig,shopping:Shopping,restore:(next:Rig,shopping:Shopping)=>void}){
  const dialog=useRef<HTMLDialogElement>(null)
  const [names,setNames]=useState<string[]>([])
  const [name,setName]=useState('')
  const [message,notify]=useState('')
  const [manual,setManual]=useState('')
  const [pending,confirm]=useState<string|null>(null)
  const [comparison,setComparison]=useState<{current:Rig,saved:Rig,name:string}|null>(null)
  const key=name.trim()
  function refresh(){
    try{
      setNames(Object.keys(localStorage).filter(k=>k.startsWith(prefix)).map(k=>k.slice(prefix.length)).sort())
    }catch{notify('Local storage unavailable. You can still copy a link.')}
  }
  function save(){
    if(!key)return
    try{
      if(localStorage.getItem(prefix+key)!==null){
        refresh()
        notify('That name is already in use. Choose a different name.')
        return
      }
      localStorage.setItem(prefix+key,JSON.stringify({rig:serialize(rig),shopping}))
      refresh()
      notify('Saved “'+key+'” in this browser.')
      setName('')
    }catch{notify('Unable to save. Check available browser storage.')}
  }
  function open(saved:string,compare=false){
    try{
      const {rig:next,shopping:list}=snapshot(saved)
      if(compare)setComparison({current:deserialize(serialize(rig)),saved:next,name:saved})
      else restore(next,list)
      dialog.current?.close()
    }catch(e){notify((compare?'Could not compare. ':'Could not restore. ')+(e instanceof Error?e.message:''))}
  }
  async function copy(){
    const url=link(rig,new URL(location.href))
    try{
      await navigator.clipboard.writeText(url)
      notify('Link copied.')
      setManual('')
    }catch{
      setManual(url)
      notify('Select and copy the link below.')
    }
  }
  return <>
    <button ref={trigger} disabled={installing} className="library" aria-label="Save & share" title="Save & share" onClick={()=>{
      notify('');confirm(null);setManual('');refresh();dialog.current?.showModal()
    }}><Bookmark/><span>Save rig</span></button>
    <dialog ref={dialog} aria-labelledby="library-title">
      <div className="row"><h2 id="library-title">Save &amp; share</h2>
        <button aria-label="Close" onClick={()=>dialog.current?.close()}><X/></button></div>
      <p>Saved rigs stay in this browser. A link includes the current gear, payload and dropper position. Your saved name and shopping list stay private.</p>
      <form className="row" onSubmit={e=>{e.preventDefault();save()}}>
        <input autoFocus aria-label="Rig name" value={name} maxLength={60} placeholder="Rig name" onChange={e=>setName(e.target.value)}/>
        <button className="install" disabled={!key}>Save rig</button>
      </form>
      <button className="copy" onClick={copy}><Copy/>Copy current link</button>
      <p role="status">{message}</p>
      {manual&&<input aria-label="Share link" readOnly value={manual} onFocus={e=>e.target.select()}/>}
      <h3>Saved rigs</h3>
      {!names.length&&<p>No rigs saved here yet.</p>}
      {names.map(n=><div className="row saved" key={n}>
        <span>{n}</span>
        {pending===n?<>
          <button onClick={()=>confirm(null)}>Cancel</button>
          <button className="hit" onClick={()=>{
            try{localStorage.removeItem(prefix+n);refresh();confirm(null);notify('Rig deleted.')}
            catch{notify('Unable to delete this rig.')}
          }}>Delete</button>
        </>:<>
          <button aria-label={'Compare '+n} onClick={()=>open(n,true)}>Compare</button>
          <button aria-label={'Restore '+n} onClick={()=>open(n)}>Restore</button>
          <button aria-label={'Delete '+n} onClick={()=>confirm(n)}><Trash2/></button>
        </>}
      </div>)}
    </dialog>
    {comparison&&<Comparison {...comparison} names={names} readSaved={readSaved} close={()=>setComparison(null)}/>}
  </>
}
