import {assemblies,type Payload} from './catalog'
import {packedLoad,type Assignment} from './assignments'
import type {Rig} from './rigFile'
import {useEffect,useRef,useState,type ReactNode} from 'react'
import {createPortal} from 'react-dom'
import {X} from 'lucide-react'
import {loadInventory,readItems,saveInventory,totals,type Item} from './inventory'

function volume(ml?:number){return ml===undefined?'Volume unknown':ml/1000+' L'}

export function Summary({items}:{items:Item[]}){
  const {quantity,grams,ml}=totals(items)
  return <p><strong>{quantity} {quantity===1?'item':'items'} · {grams} g</strong> · {volume(ml)}</p>
}

function Entry({item,children}:{item:Item,children:ReactNode}){
  return <article>
    <h3>{item.name}</h3>
    <p>{item.category} · {item.quantity} × {item.grams} g · {volume(item.ml)}{item.ml!==undefined?' each':''}</p>
    <div className="row">{children}</div>
  </article>
}

// Keep item forms outside the trip form and let Escape dismiss only the top dialog.
function Modal({title,close,children}:{title:string,close:()=>void,children:ReactNode}){
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{ref.current?.showModal()},[])
  return createPortal(<dialog ref={ref} className="trips" aria-label={title} onCancel={close}>
    <div className="row"><h2>{title}</h2><button aria-label={'Close '+title} onClick={close}><X/></button></div>
    {children}
  </dialog>,document.body)
}

function Editor({item,save,close}:{item?:Item,save:(item:Item)=>void,close:()=>void}){
  const [error,setError]=useState('')
  return <Modal title={item?'Edit item':'Add item'} close={close}>
    <form onSubmit={e=>{
      e.preventDefault()
      e.stopPropagation()
      const data=new FormData(e.currentTarget)
      const litres=data.get('litres')
      try{
        const [next]=readItems([{id:item?.id??crypto.randomUUID(),name:data.get('name'),category:data.get('category'),
          quantity:Number(data.get('quantity')),grams:Number(data.get('grams')),
          ml:litres?Math.round(Number(litres)*1000):undefined}])
        save(next)
        close()
      }catch(e){setError((e as Error).message)}
    }}>
      <label>Item name<input name="name" required defaultValue={item?.name}/></label>
      <label>Category<input name="category" required defaultValue={item?.category} placeholder="Camping, food, clothing, repair…"/></label>
      <label>Quantity<input name="quantity" type="number" min="1" required defaultValue={item?.quantity??1}/></label>
      <label>Unit weight (g)<input name="grams" type="number" min="1" required defaultValue={item?.grams}/></label>
      <label>Packed volume per item (L, optional)<input name="litres" type="number" min="0.001" step="0.001"
        defaultValue={item?.ml===undefined?'':item.ml/1000}/></label>
      {error&&<p role="alert">{error}</p>}
      <div className="row"><button type="button" onClick={close}>Cancel</button><button className="install">Save item</button></div>
    </form>
  </Modal>
}

type PackingProps={items:Item[],change:(items:Item[])=>void}

export function Inventory({trip}:{trip?:PackingProps}){
  const [items,setItems]=useState<Item[]>()
  const [selected,setSelected]=useState<string[]>([])
  const [editing,setEditing]=useState<Item|'new'>()
  const [error,setError]=useState('')
  const [open,setOpen]=useState(false)
  function update(next:Item[]){
    saveInventory(next)
    setItems(next)
    setError('')
  }
  return <>
    <button type="button" className="copy" onClick={()=>{
      setSelected([])
      setError('')
      try{setItems(loadInventory())}
      catch(e){setItems(undefined);setError((e as Error).message)}
      setOpen(true)
    }}>{trip?'Add from inventory':'Packing inventory'}</button>
    {open&&<Modal title="Packing inventory" close={()=>setOpen(false)}>
      <p>Saved in this browser. Changes here leave trip copies untouched.</p>
      {items&&<>
        <div className="row">
          <button className="install" onClick={()=>setEditing('new')}>Add item</button>
          {trip&&<button disabled={!selected.length} onClick={()=>{
            try{
              const copies=items.filter(i=>selected.includes(i.id)).map(i=>({...i,id:crypto.randomUUID()}))
              trip.change(readItems([...trip.items,...copies]))
              setOpen(false)
            }catch(e){setError((e as Error).message)}
          }}>Copy to trip ({selected.length})</button>}
        </div>
        {!!items.length&&<Summary items={items}/>}
        {items.map(item=><Entry key={item.id} item={item}>
          {trip&&<label className="replace"><input type="checkbox" aria-label={'Select '+item.name}
            checked={selected.includes(item.id)} onChange={e=>setSelected(e.target.checked?[...selected,item.id]:selected.filter(id=>id!==item.id))}/>Select</label>}
          <button aria-label={'Edit '+item.name} onClick={()=>setEditing(item)}>Edit</button>
          <button aria-label={'Remove '+item.name} onClick={()=>{
            try{
              update(items.filter(i=>i.id!==item.id))
              setSelected(selected.filter(id=>id!==item.id))
            }catch(e){setError((e as Error).message)}
          }}>Remove</button>
        </Entry>)}
        {editing&&<Editor item={editing==='new'?undefined:editing} close={()=>setEditing(undefined)}
          save={next=>update(editing==='new'?[...items,next]:items.map(i=>i===editing?next:i))}/>}
      </>}
      {error&&<p role="alert">{error}</p>}
    </Modal>}
  </>
}

type TripPacking={rig:Rig,items:Item[],assignments:Assignment[],update:(items:Item[],assignments:Assignment[],payload?:Payload)=>void}

export function Packing({rig,items,assignments,update}:TripPacking){
  const [editing,setEditing]=useState<Item>()
  const [error,setError]=useState('')
  const {bags,remaining,result}=packedLoad(rig,items,assignments)
  const unassigned=items.filter(i=>remaining.get(i.id))
  return <section>
    <h3>Trip packing list</h3>
    {!!items.length&&<Summary items={items}/>}
    <Inventory trip={{items,change:next=>update(next,assignments)}}/>
    {!!items.length&&<>
      <h3>Loaded bike</h3>
      <p aria-live="polite"><strong>{(result.total/1000).toFixed(3)} kg{result.missing.length?' known':''}{result.provisional&&' · Provisional'}</strong> · {result.cargo} g payload<br/>
        {result.balanceKnown?<>Front {Math.round(result.front)} g · Rear {Math.round(result.rear)} g</>:"Axle balance unknown"}</p>
      {!bags.length&&<p>Install a bag on the rig to assign items.</p>}
      {!!bags.length&&<p>Manual grams include existing payload. Subtract anything you assign below that was already counted.</p>}
      {bags.map(({id,grams,manual,ml,unknown})=>{
        const {name,litres}=assemblies[id]
        return <div key={id}>
          <label className="allocation"><span><strong>{name}</strong><br/>{grams} g assigned · Manual (g)</span>
            <input type="number" aria-label={name+' manual grams'} min="0" max={99999-grams}
              placeholder="0" value={manual||''} onChange={e=>{
                const value=Number(e.target.value)
                if(!Number.isSafeInteger(value)||value<0||value>99999-grams)return
                const payload={...rig.payload}
                if(value)payload[id]=value
                else delete payload[id]
                update(items,assignments,payload)
              }}/>
          </label>
          <p>
            {ml/1000} / {litres} L known
            {ml>litres*1000&&<strong className="hit"> · Over capacity</strong>}
            {unknown&&<span className="hit"> · Unknown volume</span>}</p>
        </div>
      })}
      <h3>Unassigned</h3>
      <p>{unassigned.map(i=>remaining.get(i.id)+' × '+i.name).join(' · ')||'All items assigned'}</p>
    </>}
    {items.map(item=><Entry key={item.id} item={item}>
      <button type="button" aria-label={'Edit '+item.name} onClick={()=>setEditing(item)}>Edit</button>
      <button type="button" aria-label={'Remove '+item.name} onClick={()=>update(items.filter(i=>i!==item),assignments.filter(a=>a.item!==item.id))}>Remove</button>
      {bags.map(({id})=>{
        const matches=(a:Assignment)=>a.item===item.id&&a.bag===id
        const count=assignments.filter(matches).reduce((sum,a)=>sum+a.quantity,0)
        const max=count+remaining.get(item.id)!
        return <label className="allocation" key={id}>{assemblies[id].name}
          <input aria-label={item.name+' in '+assemblies[id].name} type="number" min="0" max={max}
            placeholder="0" value={count||''} onChange={e=>{
              const quantity=Number(e.target.value)
              if(!Number.isSafeInteger(quantity)||quantity<0||quantity>max)return
              const next=assignments.filter(a=>!matches(a))
              if(quantity)next.push({item:item.id,bag:id,quantity})
              try{update(items,next);setError('')}
              catch(e){setError((e as Error).message)}
            }}/>
        </label>
      })}
    </Entry>)}
    {error&&<p role="alert">{error}</p>}
    {editing&&<Editor item={editing} close={()=>setEditing(undefined)}
      save={next=>update(readItems(items.map(i=>i===editing?next:i)),assignments)}/>}
  </section>
}
