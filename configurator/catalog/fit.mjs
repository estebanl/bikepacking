import {createHash} from 'node:crypto'
import {existsSync,readFileSync} from 'node:fs'
import {Matrix4,Vector3} from 'three'
import {asset,surface} from '../art/surface.mjs'
import {frameBag} from '../src/frameBag.ts'
import {placement} from '../src/arkel.ts'
import data from '../src/arkel.json' with {type:'json'}
import bikes from '../src/bikes.json' with {type:'json'}

const read=path=>JSON.parse(readFileSync(path,'utf8'))
const hash=value=>createHash('sha256').update(value).digest('hex')
const revision=name=>hash(readFileSync('public/'+name+'.glb'))
const algorithm=hash(['catalog/fit.mjs','art/surface.mjs','src/frameBag.ts','src/arkel.ts']
  .map(file=>readFileSync(file,'utf8')).join('\n'))

function obstacles(bike,model){
  const targets={
    Fork:/fork|carbon_blade|steerer/i,
    'Brake hose':/^Brake_hose_/, 'Front tire':/^Front_Tyre/, 'Rear tire':/^Rear_Tyre/
  }
  if(model.startsWith('blur-'))targets.Shock=/shock|rocker_link|link_sockets|link_washers|pivot_hardware|sidluxe/i
  targets.Frame=/front_triangle$/
  if(!model.startsWith('solo-'))targets.Latch=/^Glovebox_Latch$/
  return Object.entries(targets).map(([label,re])=>[label,surface(bike,name=>re.test(name))])
}

export async function generateFit(path,records){
  let previous={}
  try{previous=read(path)}catch{/* Clean build */}
  const result={}
  const racks=read('src/divide.json')
  const clearance=read('src/clearance.json')
  for(const model of Object.keys(bikes)){
    const prefix=model==='blur-m'?'':model+'/'
    const bikeName=prefix?prefix+'bike':'blur'
    const bikeRevision=revision(bikeName)
    const folder=prefix?'src/fit/'+prefix:'src/'
    const contacts=read(folder+'contacts.json')
    const centers=read(folder+'centers.json')
    let bike,targets
    const models={}
    const shells={}
    for(const [id,{model:file,attachment,loadCenterMm}] of Object.entries(records)){
      const {anchor}=attachment
      const shared=anchor||Object.hasOwn(data.mounts,id)
      const url=shared?file:prefix+file
      if(!shared&&!existsSync('public/'+url)){
        if(id==='Rear'||id==='Divide'||contacts[id])throw Error(model+' missing '+url)
        continue
      }
      models[id]={url,anchor,revision:hash(readFileSync('public/'+url))}
      if(anchor){
        // Stock hard points are in metres. Load offsets are in local mm.
        bike??=await asset(bikeName)
        const x=key=>bike.getObjectByName('Mount'+key).getWorldPosition(new Vector3()).x
        centers[id]=loadCenterMm.referenceX+1000*(x(anchor)-x('BB'))
      }
    }
    const supported=Object.keys(models).filter(id=>id!=='Rear'&&id!=='Divide')
    result[model]={contacts,centers,supported,models,shells,
      overlap:read(folder+'overlap.json'),rack:racks[model],clearance:clearance[model]}
    for(const [id,mount] of Object.entries(data.mounts)){
      const name=models[id].url.slice(0,-4)
      const key=hash(JSON.stringify([algorithm,bikeRevision,models[id].revision,data.profiles[model],mount]))
      const cached=previous[model]?.shells?.[id]
      if(cached?.key===key){shells[id]=cached;continue}
      bike??=await asset(bikeName)
      targets??=obstacles(bike,model)
      const bb=bike.getObjectByName('MountBB').getWorldPosition(new Vector3())
      const bag=frameBag(await asset(name),model,id,bb)
      bag.updateMatrixWorld()
      const full=surface(bag)
      // Only the frame interface may touch the pads and webbing by design.
      const free=surface(bag,(_,mesh)=>!['Frame_band','V_mount'].includes(mesh.name))
      const hits=[]
      for(const [label,target] of targets){
        if(!target)throw Error(model+' missing '+label)
        if((label==='Frame'?free:full).boundsTree.intersectsGeometry(target,new Matrix4()))hits.push(label)
      }
      shells[id]={key,contacts:hits,x:Math.round(placement(model,id).x)}
    }
    for(const [id,shell] of Object.entries(shells)){
      contacts[id]=shell.contacts
      centers[id]=shell.x
    }
  }
  return result
}
