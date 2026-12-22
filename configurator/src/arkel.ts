import data from './arkel.json' with {type:'json'}
import type {Model} from './catalog.ts'

export const release=data.release
export type Shell=keyof typeof data.mounts
export function isShell(id?:string):id is Shell {
  return !!id && Object.hasOwn(data.mounts,id)
}
// Millimetres from the bottom bracket, X forward, Y up, Z drive side.
export function placement(model:Model,id:Shell){
  const {origin,slope,sections}=data.profiles[model]
  const {center,straps}=data.mounts[id]
  const x=origin[0]+center[0]*Math.cos(slope)-center[1]*Math.sin(slope)
  return {origin,slope,x,straps,sections:sections as Record<string,number[]>}
}
