import {registry,variants,type Assembly} from './catalog.ts'

export const details=Object.fromEntries(variants.map(id=>{
  const {category,variant,source}=registry[id]
  return [id,{category,variant,url:source}]
})) as Record<Assembly,{category:string,variant:string,url:string|null}>
