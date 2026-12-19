import {useEffect,useRef,useState} from 'react'
import {X} from 'lucide-react'
import {bikeInfo,bikes,type Model} from './catalog'

type Props={model:Model,search:string,category:string,categories:string[],onClose:()=>void}

// Local preview only. Replace this adapter when private delivery is configured.
function mockDelivery(_request:FormData){
  return 'Delivery is unavailable. Nothing was sent.'
}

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
  function field(name:string,label:string,type='text',value='',required=true){
    const props={name,defaultValue:value,required,'aria-invalid':!!errors[name],
      'aria-describedby':errors[name]?'error-'+name:undefined}
    return <div>
      <label htmlFor={'request-'+name}>{label}{!required&&' (optional)'}</label>
      {type==='select'?<select {...props} id={'request-'+name}>
        <option value="">Choose a category</option>
        {[...categories,'Other'].map(item=><option key={item}>{item}</option>)}
      </select>:<input {...props} id={'request-'+name} type={type}/>}
      {errors[name]&&<small id={'error-'+name}>{errors[name]}</small>}
    </div>
  }
  const bike=bikeInfo(model).name
  const size=bikes[model].size
  return <dialog className="gearRequest" ref={dialog} onClose={onClose} aria-labelledby="request-title">
    <div className="row"><h2 id="request-title">Request gear</h2>
      <button aria-label="Close request" onClick={()=>dialog.current?.close()}><X/></button></div>
    <p>{bike} · Size {size}</p>
    <p className="preview">Preview only. Delivery is unavailable. Closing clears this draft.</p>
    <p>Once enabled, requests will go privately to the maintainer for manual review. Add an email if you’d like to hear when the model is available.</p>
    <form method="dialog" autoComplete="off" noValidate onChange={e=>{
      setStatus('')
      if(Object.keys(errors).length)validate(e.currentTarget)
    }} onSubmit={e=>{
      e.preventDefault()
      const form=e.currentTarget
      const first=validate(form)
      if(first)form.querySelector<HTMLElement>('[name="'+first+'"]')?.focus()
      else setStatus(mockDelivery(new FormData(form)))
    }}>
      <input type="hidden" name="bike" value={bike}/>
      <input type="hidden" name="size" value={size}/>
      {field('brand','Brand')}
      {field('product','Product name','text',search.trim())}
      {field('url','Manufacturer URL','url')}
      {field('category','Category','select',category)}
      {field('variant','Variant','text','',false)}
      <div><label htmlFor="request-notes">Notes (optional)</label>
        <textarea name="notes" id="request-notes" rows={2}/></div>
      {field('email','Notification email','email','',false)}
      <button className="install">Check details</button>
      <span role="status">{status}</span>
    </form>
  </dialog>
}
