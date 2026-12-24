"""Tailfin 1.7 L and 3 L Downtube Packs. Run from gear.py.

Outlines are traced from Tailfin's dimension drawings in (height, depth) mm.
Height runs up the down tube from the foot of the pack. Depth runs away from
the tube. The labelled width and depth are the packed maximum near the top,
and the product photos show the welded panels tapering towards the foot.
"""
from mathutils.geometry import tessellate_polygon
from mathutils import Matrix
from mathutils.bvhtree import BVHTree
from bisect import bisect_right

hypalon = material('Charcoal Hypalon',(.031,.0315,.033),roughness=.74)
hypalon_panel = material('Welded Hypalon panel',(.0255,.026,.027),roughness=.68)
ripstop = material('Diamond ripstop nylon',(.035,.0355,.037),roughness=.46)
ripstop_yarn = material('Ripstop grid',(.007,.007,.008),roughness=.55)
slot_web = material('Lash slot webbing',(.050,.052,.055),roughness=.84)
tpu = material('Moulded TPU strap',(.012,.012,.013),roughness=.46)
pad_rubber = material('V-Mount rubber',(.016,.016,.017),roughness=.74)
buckle_metal = material('Polished buckle latch',(.36,.37,.38),metallic=1,roughness=.18)
fin_print = material('Reflective fins',(.34,.345,.35),metallic=.15,roughness=.42)
# Matte coated cloth reflects less than the default plastic.
for cloth in (hypalon,hypalon_panel,ripstop,slot_web):
    shader=next(n for n in cloth.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    shader.inputs['Specular IOR Level'].default_value=.28

DOWNTUBE_PACKS = {
    'DownPack17':dict(
        size=(290,75,75),
        # height, near edge, far edge, near half-width, far half-width, full packed width
        rows=[(0,16,27,29,28.5,58),(1.2,11,33,29,28.5,58),(5,6.3,42,29,28,58.4),(12,2.6,54,29.3,27.5,59),
              (19,.8,63,29.5,27,60),(28,0,70,29.7,26.5,61),(45,0,74,30,26,62.5),(90,0,74.6,30,25.5,66),
              (150,0,75,30,25,70.5),(205,0,75,30.5,25,75),(228,0,74.5,31,25.5,74.5),(244,.5,71.5,31.5,26,73),
              (257,2.5,65,32,27,71),(266,5.5,57,33,29,69),(273,9,50,34,31,69)],
        roll=(8,54,268.5,74), collar=(237,213), band=((230.5,210),(207,195)),
        side_panel=(13.7,53.3,29,189), side_slots=(22,45), rows_mm=((153,182),(115,145),(35,64.5)),
        slants=((103,99),(80.6,76.2)), face_panel=(19.8,29,189), face_slots=11.5,
        logo=74, pad=(29.5,56), stations=((66,85),(167,186))),
    'DownPack30':dict(
        size=(320,120,120),
        rows=[(0,21,35,42.2,41,85),(1.2,14,45,42.8,40.1,85.8),(5,8.5,60,43.3,38.8,87),(12,4,76,43.6,37.4,88),
              (20,1.4,88,43.9,36.3,90),(30,0,97,44,35.5,92),(52,0,104,44,35,96),(100,0,109,44,35,104),
              (160,0,115,44,35,113),(212,0,120,44.5,35.5,120),(238,0,119,45,36,119),(262,.6,111,46,38,116),
              (278,3.5,98,47,41,111),(290,7.5,83,48,44,107),(299,12,72,49,46,104)],
        roll=(10,76,293,112), collar=(247,214), band=((240,211),(213,193)),
        side_panel=(29,76,46,198), side_slots=(39.5,65), rows_mm=((164,191.6),(130,158),(51,79)),
        slants=((119.7,113),(97.6,91)), face_panel=(19.5,46,198), face_slots=11,
        logo=91, pad=(35,53), stations=((65,84),(161,180))),
}


def rounded(x0,x1,y0,y1,r):
    return hull_circles([(x,y,r) for x in (x0+r,x1-r) for y in (y0+r,y1-r)],12 if r<3 else 24)


def slot(a,b,r):
    return hull_circles([(*a,r),(*b,r)],12)


def resample(points, step):
    """Even spacing round a closed outline so patches follow the surface."""
    out=[]
    for a,b in zip(points,points[1:]+points[:1]):
        n=max(1,math.ceil(math.dist(a,b)/step))
        out.extend((a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n) for i in range(n))
    return out


def applique(name, contours, place, base, thick, mat, grid=(9,9), bevel=.22):
    """Lay a flat cut-out with holes onto a surface given by place(u,v,offset)."""
    bm=bmesh.new()
    loops,tops=[],[]
    for i,contour in enumerate(contours):
        # hull_circles winds counter-clockwise. Holes run the other way.
        pts=[Vector(p) for p in (contour if not i else reversed(contour))]
        edges=[(b-a).normalized() for a,b in zip(pts,pts[1:]+pts[:1])]
        inset=[]
        for j,p in enumerate(pts):
            t=(edges[j-1]+edges[j]).normalized()
            inset.append(p+Vector((-t.y,t.x))*(bevel/max(.5,t.dot(edges[j]))))
        rings=[[bm.verts.new((*p,d)) for p in line] for line,d in [(pts,base),(pts,base+thick-bevel),(inset,base+thick)]]
        for a,b in zip(rings,rings[1:]):
            for j in range(len(a)):
                bm.faces.new((a[j-1],a[j],b[j],b[j-1]))
        loops.append([Vector((*p,0)) for p in inset])
        tops.extend(rings[-1])
    for tri in tessellate_polygon(loops):
        if len(set(tri))==3:
            bm.faces.new([tops[j] for j in tri])
    for axis_id,size in enumerate(grid):
        if size:
            values=[v.co[axis_id] for v in bm.verts]
            k=math.floor(min(values)/size)+1
            while k*size<max(values):
                normal_axis=[0,0,0]
                normal_axis[axis_id]=1
                point=[0,0,0]
                point[axis_id]=k*size
                bmesh.ops.bisect_plane(bm,geom=list(bm.verts)+list(bm.edges)+list(bm.faces),
                    plane_co=point,plane_no=normal_axis,dist=.0005)
                k+=1
    bm.verts.index_update()
    verts=[place(*v.co) for v in bm.verts]
    faces=[tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    obj=detail(name,(verts,faces),mat)
    # Thin triangles beside the cut-outs would otherwise shade as dents.
    obj.modifiers.new('Flat faces','WEIGHTED_NORMAL').keep_sharp=True
    return obj


class Shell:
    """Packed surface of one pack in (height, depth, width) coordinates."""
    def __init__(self, spec, point):
        self.point=point
        self.h_max=spec['size'][0]
        # Folds start at the collar. The welded panels below stay smooth.
        self.gather=sum(spec['collar'])/2-6
        self.rows=catmull(spec['rows'],4)
        self.heights=[r[0] for r in self.rows]
        self.bulge=[]
        for _,_,_,near,far,full in self.rows:
            # Grow the side curve until it reaches the packed width.
            lo,hi=0,60
            for _ in range(24):
                mid=(lo+hi)/2
                if max(self.curve(near,far,mid,i/40) for i in range(41))<full/2:
                    lo=mid
                else:
                    hi=mid
            self.bulge.append(lo)

    @staticmethod
    def curve(near,far,bulge,t):
        return near+(far-near)*t+bulge*sin(pi*min(1,max(0,t))**.8)

    def at(self,h):
        i=min(len(self.rows)-2,max(0,bisect_right(self.heights,h)-1))
        a,b=self.rows[i],self.rows[i+1]
        t=min(1,max(0,(h-a[0])/(b[0]-a[0])))
        return [p+(q-p)*t for p,q in zip(a[1:5],b[1:5])]+[self.bulge[i]+(self.bulge[i+1]-self.bulge[i])*t]

    def crease(self,h,across,span,phase):
        """Fabric gathers under the roll. Only cut inwards to keep the packed size."""
        t=across/span
        edge=max(0,1-abs(2*t-1)**3)
        top=self.rows[-1][0]
        rise=min(1,max(0,(h-self.gather)/(top-self.gather)))
        rise=rise*rise*(3-2*rise)
        # Uneven folds spread from the roll, with one deep pinch per panel.
        fan=(t-.5+.055*sin(9*t+phase*3))*(1+1.1*rise)*6.6+phase
        fold=(.5+.5*cos(fan*pi/1.7+.5*sin(h*.075+phase)))**2.4
        diagonal=(.5+.5*sin(h*.115+(t-.5)*5.5+phase*2))**4
        rumple=.18*(1-sin(h*.052+across*.045+phase))
        ridge=t-.36-.34*(1-rise)*(1 if phase<1 else -1)
        pinch=math.exp(-(ridge/(.055+.08*(1-rise)))**2)
        return -edge*(rumple+rise*(span*.060*fold+span*.026*diagonal*(1-rise*.6))+rise*span*.066*pinch)

    def side_width(self,h,d,sign):
        lo,hi,near,far,bulge=self.at(h)
        t=min(1,max(0,(d-lo)/(hi-lo)))
        return self.curve(near,far,bulge,t)+self.crease(h,t*(hi-lo),hi-lo,.8 if sign>0 else 2.1)

    def side(self,sign):
        return lambda d,h,off: self.point(h,sign*(self.side_width(h,d,sign)+off),d)

    def face(self,w,h,off):
        lo,hi,near,far,_=self.at(h)
        t=min(1,max(-1,w/far))
        sag=2.6*t*t
        return self.point(h,w,hi-sag+self.crease(h,(t+1)*far,2*far,.3)+off)

    def back(self,w,h,off):
        lo,hi,near,far,_=self.at(h)
        t=min(1,max(-1,w/near))
        return self.point(h,w,lo-self.crease(h,(t+1)*near,2*near,1.4)*.8-off)


def pack_body(shell, collar):
    verts,faces,panel=[],[],[]
    corners={(s,e):[] for s in (-1,1) for e in (0,1)}
    nb,ns=12,24
    for i,row in enumerate(shell.rows):
        h=row[0]
        lo,hi,near,far,_=shell.at(h)
        r=min(3.2,(hi-lo)*.2)
        ring=[shell.back(-near+r+(2*near-2*r)*j/nb,h,0) for j in range(nb+1)]
        sides={}
        for s in (1,-1):
            sides[s]=[shell.point(h,s*(shell.side_width(h,lo+r+(hi-lo-2*r)*j/ns,s)),lo+r+(hi-lo-2*r)*j/ns)
                      for j in range(ns+1)]
            for e,p in ((0,(near-r*.3,lo+r*.3)),(1,(far-r*.3,hi-2.6-r*.2))):
                corners[s,e].append(shell.point(h,s*p[0],p[1]))
        front=[shell.face(far-r-(2*far-2*r)*j/nb,h,0) for j in range(nb+1)]
        start=len(ring)
        ring+=[corners[1,0][-1],*sides[1],corners[1,1][-1],*front,corners[-1,1][-1],*reversed(sides[-1]),corners[-1,0][-1]]
        n=len(ring)
        verts.extend(ring)
        if i:
            for j in range(n):
                a,b=(i-1)*n+j,(i-1)*n+(j+1)%n
                faces.append((a,b,b+n,a+n))
                panel.append(1 if h>collar-6 and (start<=j<=start+ns+1 or n-ns-3<=j<n-1) else 0)
    faces.extend([tuple(range(n)),tuple(range(len(verts)-n,len(verts)))])
    body=detail('Pack shell',(verts,faces),hypalon)
    body.data.materials.append(ripstop)
    for poly,k in zip(body.data.polygons,panel):
        poly.material_index=k
    for s in (-1,1):
        path=corners[s,0]+corners[s,1][::-1]
        detail('Welded seam',p_tube([(*p,.85,.85) for p in path+[path[0]]],seg=5,sub=1),hypalon_panel)
    return body


def pack_panels(shell, spec):
    top=spec['rows'][-1][0]
    a,b=spec['collar']
    for s in (-1,1):
        place=shell.side(s)
        def rim(inset):
            near=[(shell.at(h)[0]+inset,h) for h in [r[0] for r in shell.rows if inset+1<r[0]<a-inset]]
            far=[(shell.at(h)[1]-inset,h) for h in [r[0] for r in shell.rows if inset+1<r[0]<b-inset]]
            lo,hi=shell.at(a)[0]+inset,shell.at(b)[1]-inset
            pts=[p for p in near+far if p[0]>=0]
            pts+=[(lo,a-inset),(hi,b-inset)]
            return hull_circles([(x,y,.01) for x,y in pts],4)
        applique('Side panel',[rim(1.2)],place,.05,.75,hypalon_panel)
        # Pressed line inside the welded border, with the reinforced collar.
        line=resample(rim(8),8)
        detail('Pressed border',p_tube([(*place(*p,.82),.42,.42) for p in line+line[:1]],seg=4,sub=1),hypalon)
        (na,fa),(nb_,fb)=spec['band']
        lo,hi=shell.at(a)[0]+8,shell.at(b)[1]-8
        applique('Collar band',[[(lo,nb_),(hi,fb),(hi,fa),(lo,na)]],place,.8,.5,hypalon_panel)
        d0,d1,h0,h1=spec['side_panel']
        slots=[slot((d,l),(d,u),2.1) for l,u in spec['rows_mm'] for d in spec['side_slots']]
        x0,x1=spec['side_slots']
        slots+=[slot((x0-1,u),(x1+1,l),2.1) for u,l in spec['slants']]
        applique('Side lash panel',[rounded(d0,d1,h0,h1,7),*slots],place,.8,1.15,hypalon_panel)
        for i,hole in enumerate(slots):
            applique('Lash webbing',[hole],place,.8,.35,slot_web,grid=(0,12),bevel=.05)
        # Woven diamond grid above the collar.
        verts,faces=[],[]
        for slope in (-1.62,1.62):
            for k in range(-80,120):
                start=k*4.7
                last=None
                h=min(a,b)-6
                while h<top:
                    d=start+(h-150)/slope
                    lo,hi=shell.at(h)[:2]
                    edge=a+(b-a)*(d-shell.at(a)[0])/(shell.at(b)[1]-shell.at(a)[0])
                    if lo+2.4<d<hi-2.4 and h>edge:
                        index=len(verts)
                        verts.extend(place(d+x,h,.13) for x in (-.21,.21))
                        if last is not None:
                            faces.append((last,last+1,index+1,index))
                        last=index
                    else:
                        last=None
                    h+=2.6
        detail('Ripstop diamonds',(verts,faces),ripstop_yarn)

    w,h0,h1=spec['face_panel']
    x=spec['face_slots']
    pairs=(spec['rows_mm'][0],spec['rows_mm'][2])
    slots=[slot((s*x,l),(s*x,u),2.1) for l,u in pairs for s in (-1,1)]
    applique('Face lash panel',[rounded(-w,w,h0,h1,7),*slots],shell.face,.03,.9,hypalon_panel)
    for hole in slots:
        applique('Lash webbing',[hole],shell.face,.03,.35,slot_web,grid=(0,12),bevel=.05)
    # Three swept fins, printed in reflective ink above the lower slots.
    for k in range(3):
        mark=[(-9+k*5,0),(-5.8+k*5,0),(-4+k*5,8.6),(-1.8+k*5,13),(2.2+k*5,15.6),(-2+k*5,15),(-5.4+k*5,12.4),(-7.4+k*5,7)]
        applique('Fin print',[mark],lambda u,v,d:shell.face(u,v+spec['logo'],d),.95,.12,fin_print,grid=(0,0),bevel=.02)
    lo=spec['collar'][0]-28
    n=shell.at(lo)[2]-5
    applique('Back weld',[rounded(-n,n,lo-3,lo+3,1)],shell.back,.02,.3,hypalon_panel)


def pack_closure(point, spec):
    d0,d1,base,width=spec['roll']
    top=spec['size'][0]
    dc,hc=(d0+d1)/2,(base+top)/2
    a,b=(d1-d0)/2,(top-base)/2
    half=width/2
    # Flattened roll, slightly fuller at its folded corners.
    def section(rows,name,mat):
        rows=catmull(rows,4)
        verts,faces=[],[]
        seg=44
        for i,(w,ka,kb,tilt) in enumerate(rows):
            for j in range(seg):
                t=2*pi*j/seg
                u=math.copysign(abs(cos(t))**.62,cos(t))
                v=math.copysign(abs(sin(t))**.62,sin(t))
                dent=1-.035*(1+sin(w*.21+3*t))*(abs(w)<half*.8)
                verts.append(point(hc+b*kb*v*dent+tilt*u,w,dc+a*ka*u))
                if i:
                    p,q=(i-1)*seg+j,(i-1)*seg+(j+1)%seg
                    faces.append((p,q,q+seg,p+seg))
        faces.extend([tuple(range(seg)),tuple(range(len(verts)-seg,len(verts)))])
        return detail(name,(verts,faces),mat)
    inner=half*.70
    section([(-inner,.98,.97,0),(-inner*.4,.95,.93,0),(inner*.4,.95,.93,0),(inner,.98,.97,0)],'Rolled closure',hypalon)
    for s in (-1,1):
        section([(s*(inner-1),.975,.965,0),(s*half*.88,1,.99,.4),(s*half*.985,.98,.97,.5),(s*half,.9,.88,.4)],'Rolled ripstop end',ripstop)
        # The visible spiral edge of the folded fabric.
        spiral=[]
        for i in range(48):
            t=i*pi/10
            k=.88-.0151*i
            u=math.copysign(abs(cos(t))**.62,cos(t))
            v=math.copysign(abs(sin(t))**.62,sin(t))
            spiral.append((*point(hc+b*k*v,s*(half+.1),dc+a*k*u),1.0,.55))
        detail('Fold edge',p_tube(spiral,seg=6,sub=1),hypalon_panel)
        verts,faces=[],[]
        for slope in (-1,1):
            for k in range(-16,17):
                last=None
                for i in range(12):
                    w=inner+1+(half*.95-inner-1)*i/11
                    u=(k*4.7+slope*(w-inner))/a
                    if abs(u)>.86:
                        last=None
                        continue
                    index=len(verts)
                    lift=b*.985*(1-abs(u)**3.2)**(1/3.2)+.35
                    verts.extend(point(hc+lift+.4*u,s*w,dc+a*u+x) for x in (-.21,.21))
                    if last is not None:
                        faces.append((last,last+1,index+1,index))
                    last=index
        detail('Ripstop diamonds',(verts,faces),ripstop_yarn)

    # Webbing runs along the far face of the roll and folds round both ends.
    path=[(-half-1.2,dc-a*.3),(-half-1.4,dc+a*.55),(-half+1.5,dc+a*.93),(-half+7,d1+.9),
          (half-7,d1+.9),(half-1.5,dc+a*.93),(half+1.4,dc+a*.55),(half+1.2,dc-a*.3)]
    band=min(8,b*.72)
    detail('Closure webbing',p_tube([(*point(hc,w,d),.8,band) for w,d in path],seg=12,sub=4,exp=6,
                                   ref=point(1,0,0)-point(0,0,0)),webbing)
    def flat(u,v,off):
        return point(hc+v,u,d1+off)
    for s in (-1,1):
        applique('Webbing stitch',[rounded(*sorted((s*(half-13),s*(half-11.6))),-band+1,band-1,.5)],flat,1.6,.35,binding,grid=(0,0),bevel=.05)
        x=sorted((s*6,s*21))
        frame=rounded(*x,-band-2,band+2,2)
        hole=rounded(*sorted((s*14.5,s*18)),-band+.4,band-.4,1)
        applique('Buckle frame',[frame,hole],flat,1.8,4.6,M_BLACK,grid=(0,0),bevel=.7)
        applique('Buckle prong',[rounded(*sorted((s*2.5,s*9)),*sorted((s*3.4,s*(band+1))),1.2)],flat,2.2,4.6,M_BLACK,grid=(0,0),bevel=.6)
    applique('Buckle latch',[hull_circles([(-5.5,-4.2,1.6),(5,-5,1.6),(-5,5,1.6),(5.5,4.2,1.6)],12)],flat,3,4.6,buckle_metal,grid=(0,0),bevel=.9)


down_packs = {}
tube_foot = Vector((0,0,0) if gravel else (172,0,100))


def strap_heights(spec, foot):
    """Slide each V-Mount within its 19 mm range so the straps miss the bottle bosses."""
    bosses=[(p-tube_foot).dot(rail)-foot for p in feet]
    # Prefer the drawn position: lower mount at the top of its range, upper at the bottom.
    choices=[range(spec['stations'][0][1],spec['stations'][0][0]-1,-1),range(spec['stations'][1][0],spec['stations'][1][1]+1)]
    return [next((h for h in options if min(abs(h-b) for b in bosses)>=18),None) for options in choices]


def pack_foot(spec):
    """Distance of the pack foot along the tube from tube_foot, in mm."""
    if not gravel:
        # As low as the frame allows, for the most room as the fork compresses.
        return -120
    # Keep 15 mm to the resting tire. Slide down towards the bracket if needed,
    # leaving the lower strap clear of the seat tube junction.
    tire=bpy.data.objects['Front '+tire_label]
    points=[(v.co.x/S-FAX[0],v.co.y/S,v.co.z/S-BB_HEIGHT-FAX[1]) for v in tire.data.vertices]
    half=max(y for _,y,_ in points)
    crown=max(hypot(x,z) for x,_,z in points)-half
    for foot in range(20,-31,-5):
        base=surface(tube_foot+rail*(foot+85),-normal)-rail*85-normal*9.5
        far=[base+rail*h-normal*d for h,_,d,*_ in spec['rows']]
        far.append(base+rail*spec['size'][0]-normal*(spec['roll'][1]+7))
        gap=min(abs(hypot(p.x-FAX[0],p.z-FAX[1])-crown) for p in far)-half
        # Straps must also miss the bottle bosses and the Stigmata's storage latch.
        lower,upper=strap_heights(spec,foot)
        if gap>=15 and lower and upper and (solo or foot+upper<149):
            break
    return foot


def down_pack(key):
    spec=DOWNTUBE_PACKS[key]
    foot=pack_foot(spec)
    stations=[h or drawn for h,drawn in zip(strap_heights(spec,foot),(spec['stations'][0][1],spec['stations'][1][0]))]
    print(key,'foot',foot,'straps',stations)
    begin(key)
    seats=[surface(tube_foot+rail*(foot+s),-normal) for s in stations]
    along_tube=(seats[1]-seats[0]).normalized()
    out=side.cross(along_tube).normalized()
    if out.dot(normal)>0:
        out=-out
    stack=9.5
    start=seats[0]-along_tube*stations[0]+out*stack
    def point(h,w,d):
        return start+along_tube*h+side*w+out*d
    shell=Shell(spec,point)
    pack_body(shell,spec['collar'][1])
    pack_panels(shell,spec)
    pack_closure(point,spec)

    pad_w,pad_l=spec['pad']
    for i,h in enumerate(stations):
        ends=[hull_circles([(sx*(pad_w/2-4.5),sy*y,4.5) for sx in (-1,1) for y in (pad_l/2-4.5,15)],12) for sy in (-1,1)]
        def carriage(u,v,off):
            return point(h+v,u,-off)
        applique('V mount carriage',[rounded(-pad_w/2,pad_w/2,-pad_l/2,pad_l/2,5)],carriage,-.4,2.6,M_BLACK,bevel=.4)
        # The pad flexes to follow the measured underside of the tube.
        def saddle(u,v,off):
            seat=surface(point(h+v,u,-stack-20),out)
            gap=(point(h+v,u,0)-seat).dot(out)
            return point(h+v,u,-(2+(gap-2-.15)*off))
        for end in ends:
            applique('V mount pad',[end],saddle,0,1,pad_rubber,grid=(5,9),bevel=.09)
        bolt=48 if i==0 else spec['stations'][1][0]-32
        detail('V mount bolt',[p_rev(point(bolt,0,.3),-out,[(0,5.6),(1.6,5.6),(2.2,4.6),(2.2,2.3),(1,2.3),(1,0)],seg=24)],M_BLACK)

        # Pull the strap taut round the tube and through the carriage slot.
        center=point(h,0,-stack-32)
        outline=[(sx*(pad_w/2-3),4.4) for sx in (-1,1)]
        for j in range(72):
            t=j*pi/36
            hit=surface(center,side*cos(t)-out*sin(t))-point(h,0,0)
            outline.append((hit.dot(side),-hit.dot(out)))
        loop=resample(hull_circles([(x,y,.35) for x,y in outline],8),2.5)
        # Start under the pad. The loop runs up the left side of the tube.
        loop=loop[min(range(len(loop)),key=lambda j:abs(loop[j][0])+(1000 if loop[j][1]>pad_w/2 else 0)):]+\
             loop[:min(range(len(loop)),key=lambda j:abs(loop[j][0])+(1000 if loop[j][1]>pad_w/2 else 0))]
        dist=[0]
        for p,q in zip(loop,loop[1:]+loop[:1]):
            dist.append(dist[-1]+math.dist(p,q))
        length=dist[-1]
        def band(s,v,off):
            s%=length
            j=min(len(loop)-1,bisect_right(dist,s)-1)
            def corner(k):
                p,q=Vector(loop[(k-1)%len(loop)]),Vector(loop[(k+1)%len(loop)])
                t=(q-p).normalized()
                return Vector((t.y,-t.x))
            t=(s-dist[j])/(dist[j+1]-dist[j])
            p=Vector(loop[j]).lerp(Vector(loop[(j+1)%len(loop)]),t)
            p+=corner(j).lerp(corner(j+1),t).normalized()*off
            return point(h+v,p.x,-p.y)
        applique('Frame band',[rounded(.02,length-.02,-9.7,9.7,.3)],band,.15,2.2,tpu,grid=(3,0),bevel=.3)
        # The buckle sits on the left shoulder and the free end returns below it.
        buckle=length*.32
        tail=length*.085
        holes=[]
        s=tail+9
        while s<buckle-12:
            holes.append(rounded(s-2.7,s+2.7,-2.1,2.1,1.2))
            s+=9.7
        free=hull_circles([(tail+5,-5.5,4),(tail+5,5.5,4),(buckle+3,-9.2,.5),(buckle+3,9.2,.5)],12)
        applique('Frame band tail',[free,*holes],band,2.45,2.1,tpu,grid=(3,0),bevel=.3)
        applique('Frame band keeper',[rounded(buckle-24,buckle-17,-11,11,1)],band,4.6,1.3,tpu,grid=(3,0),bevel=.3)
        applique('Frame band buckle',[rounded(buckle-6,buckle+10,-13,13,3.4),rounded(buckle-1.5,buckle+4.5,-9.5,9.5,1.4)],
                 band,2.4,4.6,M_BLACK,grid=(3,0),bevel=.7)
        applique('Frame band tongue',[hull_circles([(buckle-13,0,1.6),(buckle-5,0,2.4)],12)],band,4.4,2,M_BLACK,grid=(3,0),bevel=.4)
        # Printed on the drive side, reading from the front of the bike.
        print_mark('Strap print','tailfin',21,4.6,lambda u,v,d:band(length*.70+u,v,2.42+d*.02),fin_print)
    down_packs[key]=point(spec['size'][0]*.47,0,spec['size'][2]*.47)
    return spec,point


def down_pack_conflicts(meshes):
    """Rotating cranks and, on the Blur, the front wheel through its fork travel."""
    hits=[]
    cranks=[o for o in C_DRIVE.objects if o.name.startswith(('Crank','Chainring','Pedal','Power Meter'))]
    hub=Vector((0,0,BB_HEIGHT))*S
    def swept():
        for obj in cranks:
            faces=[p.vertices[:] for p in obj.data.polygons]
            for step in range(1 if obj.name.startswith('Chainring') else 72):
                turn=Matrix.Rotation(step*pi/36,3,'Y')
                # Count anything within 3 mm sideways as a rub.
                for shift in (-3,0,3):
                    offset=hub+side*shift*S
                    yield BVHTree.FromPolygons([turn@(v.co-hub)+offset for v in obj.data.vertices],faces)
    if any(a.overlap(b) for b in swept() for a in meshes.values()):
        hits.append('Cranks')
    if not gravel:
        tire='Front '+tire_label
        up_steerer=Vector((UP[0],0,UP[1]))*S
        if not collisions(tire,meshes) and any(collisions(tire,meshes,up_steerer*mm) for mm in range(10,int(TRAVEL)+1,10)):
            hits.append('Front tire under fork compression')
    return hits


for key in DOWNTUBE_PACKS:
    down_pack(key)
