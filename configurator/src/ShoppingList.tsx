import {useRef,useState} from 'react'
import {ArrowUpRight,ShoppingCart,X} from 'lucide-react'
import {hardware,type Assembly,type Model} from './catalog'
import {details} from './productDetails'
import {currencies,pricePattern,productLink,shoppingList,type Shopping,type Purchase} from './shopping'

type ShoppingProps={
  installing?:boolean
  installed:Assembly[],model:Model,shopping:Shopping,update:(value:Shopping)=>void
}

export function ShoppingList(props:ShoppingProps){
  const dialog=useRef<HTMLDialogElement>(null)
  const [open,setOpen]=useState(false)
  return <>
    <button disabled={props.installing} className="browse" onClick={()=>{setOpen(true);dialog.current?.showModal()}}><ShoppingCart/>Shopping list</button>
    <dialog ref={dialog} className="shopping" aria-labelledby="shopping-title" onClose={()=>setOpen(false)}>
      <div className="row"><h2 id="shopping-title">Shopping list</h2>
        <button aria-label="Close shopping list" onClick={()=>dialog.current?.close()}><X/></button></div>
      {open&&<Purchases {...props}/>}
    </dialog>
  </>
}

function Purchases({installed,model,shopping,update}:ShoppingProps){
  const {currency,entries}=shopping
  const {rows,needed,unpriced,unresolved,cents}=shoppingList(installed,model,shopping)
  const total=(cents/100).toLocaleString(undefined,{style:'currency',currency,currencyDisplay:'code'})
  if(!rows.length)return <p>Install gear to see what you need to buy.</p>
  return <>
    <div className="budget">
      <div aria-live="polite">
        {unpriced||unresolved?'Known subtotal':'Estimated cost'}
        <strong>{total}</strong>
        {needed} needed · {unpriced} unpriced
      </div>
      <select aria-label="Currency" value={currency} onChange={e=>update({...shopping,currency:e.target.value as Shopping['currency']})}>
        {currencies.map(c=><option key={c}>{c}</option>)}
      </select>
    </div>
    <p>Prices stay separate by currency. Save the rig to keep this list in this browser. Shared links omit shopping details.</p>
    <p className="hit">Verify hardware fit before buying. {unresolved&&'Check whether the AeroPack includes the axle. It is excluded until marked needed.'}</p>
    {rows.map(({key,id,name,size,part,conditional,status,entry,price,unpriced})=>{
      function edit(change:Purchase){
        update({...shopping,entries:{...entries,[key]:{...entry,...change}}})
      }
      const url=entry.url?productLink(entry.url):details[id].url
      return <article key={key}>
        <b>1 × {name}{size&&' · '+size}</b>
        {!part&&<p>Included · {hardware[id].supplied}</p>}
        {(!hardware[id].separate||part)&&<p>Check · {hardware[id].check}</p>}
        <div className="row">
          <select aria-label={name+' status'} value={status} onChange={e=>edit({status:e.target.value as Purchase['status']})}>
            {conditional&&<option>Check kit</option>}
            <option>Needed</option><option>Owned</option>
            {conditional&&<option>Included</option>}
          </select>
          {status==='Needed'&&<input aria-label={name+' price in '+currency} inputMode="decimal"
            placeholder={unpriced?'Unpriced':'Price'} value={price} onChange={e=>{
              const value=e.target.value
              if(pricePattern.test(value))edit({prices:{...entry.prices,[currency]:value}})
            }}/>}
        </div>
        <div className="row">
          {url&&<a href={url} target="_blank" rel="noreferrer">{part&&!entry.url?'Rack details':'Product'}<ArrowUpRight/></a>}
          <input type="url" aria-label={name+' product link'} maxLength={1024} placeholder="Add product link" value={entry.url??''}
            onChange={e=>edit({url:e.target.value})}/>
        </div>
        {entry.url&&!url&&<p className="hit">Use an https:// or http:// link.</p>}
      </article>
    })}
  </>
}
