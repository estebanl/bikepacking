import expected from './release.generated.json' with {type:'json'}

export class StaleCatalog extends Error {}
let checked:Promise<void>|undefined

async function checkRelease(){
  for(const cache of ['default','reload'] as const){
    try{
      const response=await fetch('./catalog.json',{cache})
      if(response.ok&&(await response.json()).release===expected.release)return
    }catch{/* Retry a missing or unreadable pointer once. */}
  }
  throw new StaleCatalog('Catalog release changed')
}

export async function modelBytes(spec:{url:string,revision:string},signal:AbortSignal,retry:boolean){
  // Share one check across concurrent restores. Never adopt new geometry
  // while the running bundle still contains the previous fit index.
  checked??=checkRelease().catch(error=>{checked=undefined;throw error})
  await checked
  const base=import.meta.env.VITE_GEAR_BASE_URL || '.'
  const url=new URL(base.replace(/\/+$/,'')+'/'+spec.url,document.baseURI)
  const attempts:RequestCache[]=retry?['reload']:['default','reload']
  for(const cache of attempts){
    const response=await fetch(url,{signal,cache})
    if(!response.ok)throw Error(String(response.status))
    const bytes=await response.arrayBuffer()
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
    if(Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('')===spec.revision)return bytes
  }
  throw Error('Model revision mismatch')
}
