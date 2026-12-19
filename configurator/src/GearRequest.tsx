import {useEffect,useRef,useState} from 'react'
import {GearVerification} from './GearVerification'
import {X} from 'lucide-react'
import {bikeInfo,bikes,type Model} from './catalog'

type Props={model:Model,search:string,category:string,categories:string[],onClose:()=>void}

const deployment=import.meta.env.VITE_GEAR_SCRIPT_ID?.trim()
const sitekey=import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim()
const endpoint=sitekey&&deployment&&/^[a-z0-9_-]+$/i.test(deployment)?'https://script.google.com/macros/s/'+deployment+'/exec':null

function isProductLink(value:string){
  if(!/^https?:\/\//i.test(value))return false
  try{
    const url=new URL(value)
    return !url.username&&!url.password
  }catch{
    return false
  }
}

export function GearRequest({model,search,category,categories,onClose}:Props){
  const dialog=useRef<HTMLDialogElement>(null)
  const [errors,setErrors]=useState<Record<string,string>>({})
  const [status,setStatus]=useState('')
  const [sending,setSending]=useState(false)
  const [accepted,setAccepted]=useState(false)
  const [token,setToken]=useState('')
  const [attempt,setAttempt]=useState(0)
  const requestId=useRef('')
  const submitted=useRef(false)
  useEffect(()=>{dialog.current?.showModal()},[])

  function validate(form:HTMLFormElement){
    const next:Record<string,string>={}
    for(const field of form.elements){
      if(!(field instanceof HTMLInputElement||field instanceof HTMLSelectElement))continue
      if(field.required&&!field.value.trim())next[field.name]='Required'
      else if(field.type==='url'&&!isProductLink(field.value))
        next[field.name]='Enter a manufacturer link starting with https:// or http://.'
      else if(field.type==='email'&&!field.validity.valid)next[field.name]='Enter a valid email address.'
    }
    setErrors(next)
    return Object.keys(next)[0]
  }
  async function submit(form:HTMLFormElement){
    if(submitted.current)return
    const first=validate(form)
    if(first){
      form.querySelector<HTMLElement>('[name="'+first+'"]')?.focus()
      return
    }
    if(!endpoint){
      setStatus('Delivery is unavailable. Nothing was sent.')
      return
    }

    if(!token){
      setStatus('Complete the spam check to send your request.')
      return
    }
    requestId.current ||= crypto.randomUUID()
    const body=JSON.stringify({...Object.fromEntries(new FormData(form)),id:requestId.current,token})
    submitted.current=true
    setSending(true)
    setStatus('Sending…')
    try{
      const response=await fetch(endpoint,{
        method:'POST',body,headers:{Accept:'application/json'},credentials:'omit',
        referrerPolicy:'no-referrer',signal:AbortSignal.timeout(20000)
      })
      const result=response.ok?await response.json():null
      if(result?.accepted===true){
        setSending(false)
        setAccepted(true)
        return
      }
      if(response.status===429||result?.error==='limited')setStatus('Too many requests. Try again later.')
      else if(result?.error==='verification')setStatus('Verification failed. Complete the new spam check and retry.')
      else if(result?.error==='invalid')setStatus('Check the product link and email address, then try again.')
      else setStatus('Could not confirm delivery. Please try again.')
    }catch{
      setStatus('Could not confirm delivery. Check your connection and try again.')
    }
    // Turnstile tokens are single use. Keep the request ID for unchanged retries.
    setToken('')
    setAttempt(n=>n+1)
    submitted.current=false
    setSending(false)
  }

  function field(name:string,label:string,type='text',value='',required=true){
    const props={name,defaultValue:value,required,'aria-invalid':!!errors[name],
      'aria-describedby':errors[name]?'error-'+name:undefined}
    return <div>
      <label htmlFor={'request-'+name}>{label}{!required&&' (optional)'}</label>
      {type==='select'?<select {...props} id={'request-'+name}>
        <option value="">Choose a category</option>
        {[...categories,'Other'].map(item=><option key={item}>{item}</option>)}
      </select>:<input {...props} id={'request-'+name} type={type} maxLength={type==='url'?2048:254}/>}
      {errors[name]&&<small id={'error-'+name}>{errors[name]}</small>}
    </div>
  }
  const bike=bikeInfo(model).name
  const size=bikes[model].size
  return <dialog className="gearRequest" ref={dialog} onCancel={e=>{if(sending)e.preventDefault()}} onClose={onClose} aria-labelledby="request-title">
    <div className="row"><h2 id="request-title">Request gear</h2>
      <button aria-label="Close request" disabled={sending} onClick={()=>dialog.current?.close()}><X/></button></div>
    <p>{bike} · Size {size}</p>
    {accepted?<p role="status">Request accepted for manual review. Adding a model may take time.</p>:<>
    {!endpoint&&<p className="preview">Preview only. Delivery is unavailable.</p>}
    <p>{endpoint?'Cloudflare checks for spam. Your request goes privately to the maintainer via Google for manual review. ':''}
      Add an email if you’d like to hear when the model is available. Closing clears this draft.</p>
    <form method="dialog" autoComplete="off" noValidate onChange={e=>{
      requestId.current=''
      setStatus('')
      if(Object.keys(errors).length)validate(e.currentTarget)
    }} onSubmit={e=>{
      e.preventDefault()
      void submit(e.currentTarget)
    }}>
      <fieldset disabled={sending}>
        <input type="text" name="website" hidden tabIndex={-1}/>
        <input type="hidden" name="bike" value={bike}/>
        <input type="hidden" name="size" value={size}/>
        {field('brand','Brand')}
        {field('product','Product name','text',search.trim())}
        {field('url','Manufacturer URL','url')}
        {field('category','Category','select',category)}
        {field('variant','Variant','text','',false)}
        <div><label htmlFor="request-notes">Notes (optional)</label>
          <textarea name="notes" id="request-notes" rows={2} maxLength={2000}/></div>
        {field('email','Notification email','email','',false)}
        {endpoint&&<GearVerification key={attempt} sitekey={sitekey} onToken={setToken}/>}
        <button className="install" disabled={!!endpoint&&!token}>{endpoint?'Send request':'Check details'}</button>
      </fieldset>
      <span role="status">{status}</span>
    </form>
    </>}
  </dialog>
}
