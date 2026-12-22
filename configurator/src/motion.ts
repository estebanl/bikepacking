// Wall-clock linear transition so sparse frames skip intermediate positions
// instead of stretching bounded animations.
export function motion(speed:number){
  let from=0, target=0, value=0, startedAt=0
  const at=(time:number,instant=false)=>{
    const distance=target-from
    const travel=Math.max(0,time-startedAt)*speed/1000
    return instant||travel>=Math.abs(distance)
      ? target
      : from+Math.sign(distance)*travel
  }
  return {
    get value(){return value},
    get done(){return value===target},
    snap(next:number){from=target=value=next},
    to(next:number,now:number,instant=false){
      if(next===target)return
      // Advance from the virtual position at `now` so rapid updates before
      // the next frame preserve elapsed travel time.
      from=at(now,instant)
      target=next
      startedAt=now
    },
    step(time:number,instant=false){
      value=at(time,instant)
      return value
    }
  }
}
