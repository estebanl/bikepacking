import {copyFileSync,existsSync,mkdirSync,readFileSync,readdirSync,realpathSync,statSync} from 'node:fs'
import {dirname,join,sep} from 'node:path'

const label=value=>typeof value==='string' && !!value.trim()
const positive=value=>Number.isFinite(value)&&value>0
const mounts=['Top tube','Frame','Handlebar','Down tube','Under down tube','Saddle','Rack top','Left rail','Right rail','Left arch','Right arch','Left fork','Right fork']
const dimensions=['length','width','height','depth','diameter','frontWidth','rearWidth','arch','strapSpacing']

function check(ok,message){
  if(!ok)throw Error(message)
}
function fields(value,keys){
  check(value && typeof value==='object' && !Array.isArray(value),'expected object')
  for(const key of Object.keys(value))check(keys.includes(key),'unknown field or unit '+key)
}
function asset(base,path,extension,bikeSpecific=false){
  check(label(path)&&/^[\w-]+(?:\/[\w-]+)*\.[a-z]+$/.test(path)&&extension.test(path),'unsafe or invalid asset '+path)
  // Fork accessories can be unavailable on the default bike.
  if(bikeSpecific&&!existsSync(join(base,path))){
    const folder=readdirSync(base,{withFileTypes:true}).find(d=>d.isDirectory()&&
      existsSync(join(base,d.name,'bike.glb'))&&existsSync(join(base,d.name,path)))
    if(folder)path=folder.name+'/'+path
  }
  const target=realpathSync(join(base,path))
  check(target.startsWith(base+sep)&&statSync(target).isFile(),'unsafe asset '+path)
}

function validateVariant(v,source,base,category){
  fields(v,['id','order','name','size','variant','grams','litres','massSource','dimensionsMm',
    'attachment','hardware','loadCenterMm','model','preview','retired','pack'])
  const {id,grams,litres,massSource,attachment,hardware,dimensionsMm,loadCenterMm,pack}=v
  check(label(id)&&/^[A-Za-z][A-Za-z0-9_]*$/.test(id)&&!(id in Object.prototype),'invalid variant ID')
  check(v.order===undefined||Number.isSafeInteger(v.order),'invalid order')
  check(v.retired===undefined||typeof v.retired==='boolean','invalid retired flag')
  const rear=id==='Rear'||id==='Divide'
  check(label(v.name)&&label(v.variant)&&(rear||label(v.size)),'missing product label')
  check(grams===null?massSource==='unknown':Number.isSafeInteger(grams)&&grams>0&&
    (massSource==='estimate'||(massSource==='manufacturer'&&source)),'invalid grams or massSource')
  check((id==='Divide'||category==='Cargo cages')?litres===0:positive(litres),'invalid litres')
  fields(dimensionsMm,dimensions)
  check(Object.values(dimensionsMm).every(positive),'invalid dimensionsMm')
  if(id==='Roll'||id==='Pack9')check(positive(dimensionsMm.width),'missing width in dimensionsMm')
  fields(loadCenterMm,['x','referenceX'])
  check(Number.isFinite(loadCenterMm.x)&&Number.isFinite(loadCenterMm.referenceX),'invalid loadCenterMm')
  fields(attachment,['mount','node','anchor'])
  if(attachment.anchor!==undefined){
    const anchors={'Handlebar':'Bar','Top tube':'Head','Frame':'BB','Down tube':'BB'}
    check(attachment.anchor===anchors[attachment.mount],'invalid mount anchor')
  }
  const node=id==='Rear'?'SocketRear':id==='Divide'?'DivideSocket':id
  check(attachment.node===node&&(rear?attachment.mount==='Rear':mounts.includes(attachment.mount)),'invalid attachment')
  fields(hardware,['requires','supplied','check','host','separate'])
  check([hardware.requires,hardware.supplied,hardware.check].every(label)&&
    (hardware.separate===undefined||label(hardware.separate)),'invalid hardware')
  const rack=['Rack top','Left rail','Right rail'].includes(attachment.mount)
  check(hardware.host===(rack?'Divide':attachment.mount.endsWith(' arch')?'Rear':undefined),'invalid hardware host for mount')
  if(rear)check(source,'rear assembly requires source')
  if(id==='Rear'){
    fields(pack,['currentName','variant','capacity','pockets','hardware'])
    check(label(pack.currentName)&&label(pack.variant)&&positive(pack.capacity)&&positive(pack.pockets)&&
      pack.capacity+pack.pockets===litres&&Array.isArray(pack.hardware)&&pack.hardware.every(label)&&
      ['length','arch','frontWidth','rearWidth'].every(k=>positive(dimensionsMm[k])),'invalid pack')
  }else check(!pack,'unexpected pack')
  asset(base,v.model,/\.glb$/,attachment.anchor===undefined)
  asset(base,v.preview,/\.(png|webp)$/)
}

export function registry(root='catalog/gear',assets='public',stage=false){
  const files=readdirSync(root,{recursive:true}).filter(f=>f.split(sep).at(-1)==='product.json').sort()
  const products=new Set(), variants=new Map()
  const base=realpathSync(assets)
  for(const file of files){
    let context=join(root,file)
    try{
      const data=JSON.parse(readFileSync(context,'utf8'))
      fields(data,['schemaVersion','productId','source','category','variants'])
      const {schemaVersion,productId,source,category}=data
      check(schemaVersion===1,'unsupported schemaVersion')
      check(label(productId)&&/^[a-z][a-z0-9-]*$/.test(productId),'invalid productId')
      check(!products.has(productId),'duplicate productId '+productId)
      products.add(productId)
      check(['Bags','Racks','Hydration','Cargo cages'].includes(category),'invalid category')
      check(source===null||(label(source)&&URL.canParse(source)&&new URL(source).protocol==='https:'),'invalid source')
      check(Array.isArray(data.variants)&&data.variants.length,'expected variants')
      for(const v of data.variants){
        context=join(root,file)+' ['+v?.id+']'
        // Anchor-relative products own both files alongside their manifest.
        const local=v?.attachment?.anchor!==undefined
        const folder=local?realpathSync(dirname(join(root,file))):base
        validateVariant(v,source,folder,category)
        if(local){
          for(const key of ['model','preview']){
            const target='products/'+productId+'/'+v[key]
            if(stage){
              mkdirSync(dirname(join(base,target)),{recursive:true})
              copyFileSync(join(folder,v[key]),join(base,target))
            }
            v[key]=target
          }
        }
        const {id}=v
        check(!variants.has(id),'duplicate variant ID '+id)
        variants.set(id,{context,record:{productId,category,source,retired:false,...v}})
      }
    }catch(error){throw Error(context+': '+error.message,{cause:error})}
  }
  for(const {context,record} of variants.values()){
    const host=record.hardware.host
    if(host&&!variants.has(host))throw Error(context+': missing hardware host '+host)
  }
  if(!variants.size)throw Error(root+': empty catalog')
  const records=[...variants.values()].map(v=>v.record)
  records.sort((a,b)=>(a.order??Number.MAX_SAFE_INTEGER)-(b.order??Number.MAX_SAFE_INTEGER))
  return Object.fromEntries(records.map(v=>[v.id,v]))
}
