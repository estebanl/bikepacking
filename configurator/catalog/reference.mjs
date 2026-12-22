import {evaluateFit,fit,estimate,isGravel,unavailableReason} from '../src/catalog.ts'

export function reference(model){
  const reason=id=>unavailableReason(model,id)??null
  const frames={}
  for(const Frame of ['Arkel25','Arkel4','Arkel5']){
    const r=estimate({Frame,'Down tube':'Bottle'},null,0,{Bottle:750},100,model)
    const {affected,warnings}=evaluateFit(r.installed,{Frame,'Down tube':'Bottle'},null,0,model,
      ()=>fit[model].contacts.Bottle.includes(Frame)?'overlap':'clear')
    frames[Frame]={total:r.total,front:+r.front.toFixed(3),affected:[...affected],warnings}
  }
  const drops=Array.from({length:isGravel(model)?1:31},(_,i)=>i*5)
  const firstHit=(load,rear)=>drops.find(d=>estimate(load,rear,d,{},undefined,model).warnings.length)??null
  return {handlebar:[reason('Roll'),reason('Pack9'),reason('PackQR')],frames,
    rail:[reason('PanLeft'),unavailableReason(model,'PanLeft','Divide')??null],
    firstHitMm:{saddleBag:firstHit({Saddle:'SeatBag'},null),pack:firstHit({},'Rear'),
      rack:firstHit({'Rack top':'RackTop','Left rail':'PanLeft','Right rail':'PanRight'},'Divide')}}
}
