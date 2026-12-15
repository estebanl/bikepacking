import * as T from 'three'

// A continuous valley around the viewer. Bake the lighting into two meshes so
// the distant scenery doesn't need textures, shadow maps or extra lights.
export function rockies() {
  let seed=782
  const random=()=> (seed=seed*16807%2147483647)/2147483647
  const positions:number[]=[], colors:number[]=[]
  const tau=2*Math.PI
  const point=(angle:number,r:number,y:number)=>new T.Vector3(Math.sin(angle)*r,y,Math.cos(angle)*r)
  const normal=new T.Vector3(), edge=new T.Vector3()
  function face(a:T.Vector3,b:T.Vector3,c:T.Vector3,color:T.Color,shade=1) {
    for(const p of [a,b,c]){
      positions.push(p.x,p.y,p.z)
      colors.push(color.r*shade,color.g*shade,color.b*shade)
    }
  }

  const sky=new T.SphereGeometry(110,48,48)
  const skyColors:number[]=[]
  const horizon=new T.Color(0xfff6df), zenith=new T.Color(0x87bad9), skyColor=new T.Color()
  for(let i=0;i<sky.attributes.position.count;i++){
    const y=sky.attributes.position.getY(i)/110
    skyColor.copy(horizon).lerp(zenith,T.MathUtils.smoothstep(y,-.03,.24))
    skyColors.push(skyColor.r,skyColor.g,skyColor.b)
  }
  sky.setAttribute('color',new T.Float32BufferAttribute(skyColors,3))
  const skyDome=new T.Mesh(sky,new T.MeshBasicMaterial({vertexColors:true,side:T.BackSide,toneMapped:false,depthWrite:false}))

  function ridge(radius:number,base:number,amplitude:number,count:number,rock:string,light:string,snowLine:number){
    const dark=new T.Color(rock),sun=new T.Color(light),snow=new T.Color(0xfffcf5)
    const peaks=Array.from({length:count},()=>.45+.55*random())
    const segments=count*16
    const rows=Array.from({length:9},(_,j)=>Array.from({length:segments},(_,i)=>{
      const a=tau*i/segments
      const t=j/8
      const summit=peaks[Math.floor(i/16)]*(1-Math.abs(i%16-8)/9)
      const height=base+amplitude*(summit+.12*Math.sin(a*61)+.09*random())
      return point(a+.026*t*Math.sin(a*23)+.003*random(),
        radius*(1-.36*t+.035*Math.sin(a*74)+.025*random()),height*(1-t)-2.3*t)
    }))
    function facet(a:T.Vector3,b:T.Vector3,c:T.Vector3){
      normal.subVectors(b,a).cross(edge.subVectors(c,a)).normalize()
      const brightness=T.MathUtils.clamp(.48+normal.x*.53+random()*.15,0,1)
      const color=dark.clone().lerp(sun,brightness)
      if((a.y+b.y+c.y)/3>snowLine+random()*.65)
        color.lerp(snow,.38+.62*brightness)
      face(a,b,c,color)
    }
    for(let j=1;j<rows.length;j++){
      const top=rows[j-1],bottom=rows[j]
      for(let i=0;i<segments;i++){
        const k=(i+1)%segments
        facet(top[i],top[k],bottom[i])
        facet(bottom[i],top[k],bottom[k])
      }
    }
  }
  ridge(77,2,6,25,'#a5bed1','#e1e9ea',2.6)
  ridge(44,.4,4.6,19,'#7190ac','#c1d0d9',1.65)
  ridge(28,-.28,1.8,13,'#789eaa','#adc4c4',10)

  const shore=(a:number)=>17+2*Math.sin(a*7)+Math.sin(a*13)
  const pine=new T.Color(0x507e80)
  const water=new T.Color(0x90d3d4)
  const level=-.65
  const origin=new T.Vector3(0,level,0)
  for(let i=0;i<2400;i++){
    const a=tau*i/2400,r=shore(a)+random()*1.1
    const h=.22+random()**3*.78
    const w=h*.19/r
    const shade=.85+.55*random()
    for(let j=0;j<3;j++){
      const width=w*(1-j*.21)
      const base=level+h*(j*.25-.04)
      face(point(a-width,r,base),point(a+width,r,base),point(a,r,level+h*(.47+.265*j)),pine,shade)
    }
    face(point(a-w,r,level+.02),point(a+w,r,level+.02),point(a,r-h*2,level+.02),water,.78)
  }
  for(let i=0;i<180;i++){
    const a=tau*i/180,b=tau*(i+1)/180
    face(origin,point(a,25,level),point(b,25,level),water)
  }
  for(let i=0;i<3200;i++){
    const a=random()*tau,r=3.8+random()*13.2
    face(point(a-.026,r,level+.01),point(a+.026,r,level+.01),point(a,r+.09,level+.01),water,.86+random()*.4)
  }
  const sand=new T.Color(0xe6e2d9)
  const center=new T.Vector3(0,-.004,0)
  function rim(a:number){
    return point(a,2.2+.21*Math.sin(9*a)+.12*Math.cos(17*a),center.y)
  }
  for(let i=0;i<160;i++){
    const a=rim(tau*i/160),b=rim(tau*(i+1)/160)
    const lowA=a.clone().multiplyScalar(1.45).setY(level)
    const lowB=b.clone().multiplyScalar(1.45).setY(level)
    face(center,a,b,sand)
    face(a,b,lowA,sand,.72+.15*random())
    face(lowA,lowB,b,sand,.62+.15*random())
  }
  for(let i=0;i<1800;i++){
    const a=tau*random(),r=1.84*Math.sqrt(random()),size=.002+random()**4*.022
    const p=point(a,r,-.002)
    face(p,new T.Vector3(p.x+size,p.y,p.z-size*.4),new T.Vector3(p.x-size,p.y,p.z-size),sand,.8+.35*random())
  }

  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  const terrain=new T.Mesh(geometry,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,toneMapped:false}))

  return {skyDome,terrain}
}
