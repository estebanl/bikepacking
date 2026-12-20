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

export function Packing(props:PackingProps){
  const {items,change}=props
  const [editing,setEditing]=useState<Item>()
  return <section>
    <h3>Trip packing list</h3>
    {!!items.length&&<Summary items={items}/>}
    <Inventory trip={props}/>
    {items.map(item=><Entry key={item.id} item={item}>
      <button type="button" aria-label={'Edit '+item.name} onClick={()=>setEditing(item)}>Edit</button>
      <button type="button" aria-label={'Remove '+item.name} onClick={()=>change(items.filter(i=>i!==item))}>Remove</button>
    </Entry>)}
    {editing&&<Editor item={editing} close={()=>setEditing(undefined)}
      save={next=>change(readItems(items.map(i=>i===editing?next:i)))}/>}
  </section>
}
