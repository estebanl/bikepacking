import {useEffect,useRef,useState} from 'react'

type Turnstile={
  render:(element:HTMLElement,options:Record<string,unknown>)=>string
  remove:(id:string)=>void
}

let loading:Promise<Turnstile>|undefined
function loadTurnstile(){
  return loading??=new Promise<Turnstile>((resolve,reject)=>{
    const script=document.createElement('script')
    script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    script.referrerPolicy='no-referrer'
    script.onload=()=>{
      const api=(window as Window & {turnstile?:Turnstile}).turnstile
      if(api)resolve(api)
      else reject()
    }
    script.onerror=()=>reject()
    document.head.append(script)
  }).catch(error=>{
    loading=undefined
    throw error
  })
}

export function GearVerification({sitekey,onToken}:{sitekey:string,onToken:(value:string)=>void}){
  const container=useRef<HTMLDivElement>(null)
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    if(failed)return
    let active=true
    let remove:(()=>void)|undefined
    function fail(){
      if(active){
        onToken('')
        setFailed(true)
      }
    }
    loadTurnstile().then(api=>{
      if(!active||!container.current)return
      const id=api.render(container.current,{
        sitekey,action:'gear_request',size:'compact','response-field':false,
        callback:(value:string)=>{if(active)onToken(value)},
        'expired-callback':()=>{if(active)onToken('')},
        'error-callback':fail,'timeout-callback':fail
      })
      remove=()=>api.remove(id)
    }).catch(fail)
    return ()=>{active=false;remove?.()}
  },[failed,onToken,sitekey])
  return <>
    <div ref={container}/>
    {failed&&<button type="button" onClick={()=>setFailed(false)}>Retry spam check</button>}
  </>
}
