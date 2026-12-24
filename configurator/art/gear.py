"""Additional assemblies in the bike datum. Run from rig.py after pack export."""
gear = collection('Mount options')
items = {}
axis = Vector((cos(bike['_al']),0,sin(bike['_al'])))
up = Vector((-axis.z,0,axis.x))
side = Vector((0,1,0))
origin = Vector(v3(bike['_so']))
if solo:
    # The gear template uses a point 65 mm forward of the BB.
    origin += axis*((65-STANDOVER_X)/axis.x)
shell = frame.evaluated_get(bpy.context.evaluated_depsgraph_get())


def top(s, y, h):
    return origin + axis*s + side*y + up*h


def surface(center, direction):
    # Cast outwards from inside the tube in the evaluated, blended shell.
    hit, pt, _, _ = shell.ray_cast((center+Vector((0,0,BB_HEIGHT)))*S, direction)
    assert hit and (pt/S-Vector((0,0,BB_HEIGHT))-center).length < 80, center
    return pt/S-Vector((0,0,BB_HEIGHT))


def print_mark(name, text, w, h, project, material):
    lettering(name,text,w,h,project,material,gear)
    list(gear.objects)[-1].parent=group


def begin(name):
    global group
    group = marker(name,(0,0,-BB_HEIGHT),gear)
    items[name] = group


def detail(name, mesh, mat):
    obj = add(name,mesh,mat,gear)
    obj.parent = group
    return obj


def strap(s, sign):
    center = top(s,0,-15)
    points = []
    for i in range(33):
        t = i*pi/16
        normal = up*cos(t)+side*sin(t)
        points.append(surface(center,normal)+normal*1.4)
    detail('Frame band',tube(points,1.5,8,ref=axis),webbing)
    base = surface(center,up*sign)
    detail('V mount',p_box(base+up*sign*3,axis*15,side*14,up*3.5),M_BLACK)
    detail('Keeper',p_box(points[24]-side*3.5,axis*11,side*3,up*5),binding)


def bag(rows, sign, branded=True):
    # Sweep rounded sections in planes normal to the straight upper edge.
    verts, faces = [], []
    for i,(s,w,h,base) in enumerate(catmull(rows,5)):
        for j in range(48):
            t = j*pi/24
            a,b = [math.copysign(abs(k)**.48,k) for k in (sin(t),cos(t))]
            fold = .45*sin(.14*s+4*a)*sin(.08*s-2*a)
            verts.append(top(s,(w+fold)*b,base+sign*h*(1+a)/2))
            if i:
                k=(i-1)*48+j
                l=(i-1)*48+(j+1)%48
                faces.append((k,l,l+48,k+48))
    faces.extend([tuple(range(48)),tuple(range(len(verts)-48,len(verts)))])
    body=detail('Welded shell',(verts,faces),fabric)
    for face in (-1,1):
        seam=[top(s,face*w*.92,base+sign*h*.84) for s,w,h,base in rows]
        detail('Edge binding',tube(seam,1.2,1.4),binding)
        if not branded:
            continue
        s,w,h,base=rows[-4]
        def project(u,v,d):
            start=top(s-face*u,face*60,base+sign*h*.58+v)
            offset=Vector((0,0,BB_HEIGHT))
            hit,point,_,_=body.ray_cast((start+offset)*S,-face*side)
            assert hit
            return point/S-offset+side*face*(.35+d)
        print_mark('Brand','tailfin',39,8,project,silver)


begin('Half')
for s in (-89,38,172):
    strap(s,-1)
bag([(-144,21,27,-32),(-136,26,58,-32),(-104,27,67,-32),(-10,28,73,-33),
     (80,30,82,-34),(124,31,90,-35),(162,32,112,-36),(180,32,119,-37),
     (202,32,105,-38),(259,31,50,-41),(268,25,27,-42)],-1)
for f in (-1,1):
    track=[top(s,f*w,h) for s,w,h in [(-126,27,-55),(-50,28,-55),(84,31,-56),(190,33,-60),(249,32,-61)]]
    detail('Zip tape',tube(track,5,1.3),pocket)
    detail('Coil',tube(track,.8,1.6),alloy)
    detail('Pull cord',tube([track[-2],track[-2]+side*f*4-up*9,track[-2]-axis*10-up*24+side*f*5],1.8,2),M_BLACK)

begin('Compact')
for s in (21,165):
    strap(s,-1)
    pad=surface(top(s,0,-15),-up)-up*4
    detail('Mount tab',tube([pad,top(s,0,-55)],10,12,ref=axis),webbing)
bag([(-12,19,28,-42),(0,26,57,-42),(36,28,77,-43),(135,28,79,-46),
     (178,27,71,-48),(209,25,42,-49),(213,19,24,-49)],-1,branded=False)
for f in (-1,1):
    track=[top(s,f*w,h) for s,w,h in [(6,27,-63),(44,29,-65),(136,29,-68),(184,27,-70)]]
    detail('Zip tape',tube(track,5,1.3),pocket)
    detail('Coil',tube(track,.8,1.6),alloy)
    detail('Pull cord',tube([track[-1],track[-1]+side*f*5-up*17],2,2),M_BLACK)

# The dimension photos (09–11) show different rear depths and bottom curves.
# Stations are fractions of length, with depths in mm from the upper seam.
arkel_sizes={'Arkel25':(413,152,91,100),'Arkel4':(476,190,95,126),'Arkel5':(520,235,148,156)}
arkel_centers={}
sections={}
local_mounts={}
laminate=material('Black diamond laminate',(.016,.017,.021),roughness=.68)
thread=material('Ripstop yarn',(.009,.010,.013),roughness=.66)
seal=material('Coated zipper',(.027,.029,.034),roughness=.34)


def arkel_body(length,height,rear,waist):
    # Sweep a softly filled panel between two bound edges. Keep the zip
    # landing flat and let wrinkles grow below it towards the lower seam.
    # Include the end bars and lower webbing in the published dimensions.
    inset=11.5
    length-=2*inset
    height-=4
    rows=catmull([(0,24,51,17),(.012,10,rear*.80,25),(.04,2,rear*.94,30),
                  (.09,0,rear,32),(.20,0,(rear+waist)/2,32),(.37,0,waist,32),
                  (.48,0,waist+.15*(height-waist),32),(.60,0,height-14,32),
                  (.66,0,height,32),(.70,0,height-3,32),(.76,0,height*.86,32),
                  (.85,0,height*.63,32),(.93,0,64+(height-152)*.26,32),
                  (.97,3,60,30),(.992,13,45,25),(1,24,33,17)],7)
    def point(x,y,z):
        return top(pos(0)+inset+x,y,-40-z)

    def width(x,z,lo,hi,w):
        t=(z-lo)/(hi-lo)
        tension=sin(pi*t)*min(1,max(0,(z-39)/22))
        crease=.85*sin(x*.102-z*.059)+.55*sin(x*.19+z*.083)+.36*cos(x*.31-z*.18)
        return w+tension*(1.4+crease)

    verts,faces=[],[]
    edges={-1:[],1:[]}
    for i,(t,lo,hi,w) in enumerate(rows):
        x=t*length
        r=min(10,(hi-lo)*.26)
        ring=[]
        for f in (-1,1):
            panel=[(w-r,lo),(w-.3*r,lo+.28*r)]
            for j in range(25):
                z=lo+r+(hi-lo-2*r)*j/24
                panel.append((width(x,z,lo,hi,w),z))
            panel.extend([(w-.3*r,hi-.28*r),(w-r,hi)])
            edges[f].append((point(x,f*(w-2.3),lo+2.6),point(x,f*(w-2.3),hi-2.6)))
            ring.extend(point(x,f*y,z) for y,z in (panel if f<0 else reversed(panel)))
        n=len(ring)
        verts.extend(ring)
        if i:
            for j in range(n):
                a=(i-1)*n+j
                b=(i-1)*n+(j+1)%n
                faces.append((a,b,b+n,a+n))
    faces.extend([tuple(range(n)),tuple(range(len(verts)-n,len(verts)))])
    body=detail('Laminate panels',(verts,faces),laminate)
    for edge in edges.values():
        path=[a for a,b in edge]+[b for a,b in reversed(edge)]
        detail('Perimeter piping',p_tube([(*p,1.8,1.8) for p in path+[path[0]]],seg=8,sub=1),webbing)

    # Narrow diagonal yarns follow the bulge on both faces.
    verts,faces=[],[]
    samples=catmull(rows,3)
    for f in (-1,1):
        for slope in (-1.65,1.65):
            for start in range(-160,int(length)+160,22):
                last=None
                for t,lo,hi,w in samples:
                    x=t*length
                    z=(x-start)*slope
                    if not (max(lo+11,45 if f<0 else 0)<z<hi-11):
                        last=None
                        continue
                    k=len(verts)
                    for d in (-.43,.43):
                        verts.append(point(x,f*(width(x,z+d,lo,hi,w)+.42),z+d))
                    if last is not None:
                        faces.append((last,last+1,k+1,k) if f<0 else (k,k+1,last+1,last))
                    last=k
    detail('Diamond reinforcement',(verts,faces),thread)

    # Stitched webbing along the gusset, with open channels for the
    # removable lower strap. Keep the channels on the bag in every rig.
    rail=[]
    for t,lo,hi,w in rows:
        if .53<t<.96:
            lift=.35+2.6*sin((t-.53)*length*pi/31)**2
            rail.append((*point(t*length,0,hi+lift),1.35,10))
    detail('Lower strap channels',p_tube(rail,seg=12,sub=1,exp=5),webbing)
    for x,z,direction in [(0,36,-1),(length,28,1)]:
        loop=[point(x+direction*dx,y,z) for dx,y in
              [(-6,-11),(4,-11),(9,-8),(9,8),(4,11),(-6,11)]]
        detail('End anchor',tube(loop,1.6,8,ref=up,exp=5),webbing)
        detail('Anchor bar',tube([point(x+direction*9,y,z) for y in (-14,14)],
                                 2.5,2.5,ref=up),alloy)

    end=length*.875
    for name,z,h,y,b,mat in [('Zip tape',28,12,32,1.2,webbing),('Waterproof film',28,9,33,1,seal),
                              ('Coil',28,.75,34,.65,pocket),('Upper stitch',17,.35,33.3,.4,binding),
                              ('Lower stitch',39,.35,33.3,.4,binding)]:
        detail(name,tube([point(x,-y,z) for x in (.08*length,end)],h,b),mat)
    # Folded triangular zipper garage at the nose.
    flap=[point(x,-y,z) for x,y,z in [(end-31,31,4),(end+17,31,4),(end+40,27,10),
                                      (end+36,31,35),(end+22,33,54),(end,39,26)]]
    cover=detail('Zipper garage',(flap,[(0,1,5),(1,2,3,5),(3,4,5)]),pocket)
    cover.modifiers.new('Fold thickness','SOLIDIFY').thickness=.0015
    detail('Garage hem',tube([flap[0],flap[5],flap[4]],1,1),webbing)
    detail('Zip slider',tube([point(end+x,-37,29) for x in (-11,1)],3.4,2.2),M_STEEL)
    detail('Pull loop',tube([point(end+x,-y,z) for x,y,z in
           [(-6,38,29),(-12,41,34),(-12,42,46),(-9,41,66),(-4,42,46),(-3,41,34),(-6,38,29)]],1.25,1.25),binding)
    detail('Cord knot',tube([point(end+x,-42,z) for x,z in [(-13,64),(-6,65),(-12,68),(-6,70)]],2,2),pocket)
    def logo(u,v,d):
        start=point(end-57+u-.2*v,-50,56-v)
        offset=Vector((0,0,BB_HEIGHT))
        hit,p,_,_=body.ray_cast((start+offset)*S,side)
        assert hit
        return p/S-offset-side*(.65+d)
    print_mark('Brand','A R K E L',min(78,length*.16),8,logo,silver)


def arkel_strap(s):
    strap(s,-1)
    pad=surface(top(s,0,-15),-up)-up*4
    detail('Mount tab',tube([pad,top(s,0,-54)],10,12,ref=axis),webbing)


def preview_arkel(key):
    for obj in scene.objects:
        if obj.type=='MESH':
            obj.hide_render=obj.parent!=items[key]
    target=(arkel_centers[key]+Vector((0,0,BB_HEIGHT)))*S
    cam_side.data.ortho_scale=arkel_sizes[key][0]*.00122
    cam_side.location=target+Vector((.5,-1.6,.28))
    aim(cam_side,target)
    scene.render.filepath=str(ROOT.parent/'public'/(key+'.webp'))
    bpy.ops.render.render(write_still=True)


for key,(length,height,rear,waist) in arkel_sizes.items():
    begin(key)
    def pos(t):
        return 65+(t-.5)*length
    strap_positions=(.16,.51,.78)
    for t in strap_positions:
        s=pos(t)
        if export_shells:
            center=top(s,0,-15)
            radii = []
            for i in range(32):
                angle=i*pi/16
                hit=surface(center,up*cos(angle)+side*sin(angle))
                radii.append(round((hit-center).length,3))
            sections[str(round(s-65,3))]=radii
            continue
        arkel_strap(s)
    if export_shells and model!='blur-m':
        continue
    arkel_body(length,height,rear,waist)
    arkel_centers[key]=top(65,0,-40-height*.36)

    if export_shells:
        from mathutils import Matrix
        anchor=top(65,0,0)+Vector((0,0,BB_HEIGHT))
        original=group.matrix_world.copy()
        group.matrix_world=Matrix.Rotation(bike['_al'],4,'Y') @ Matrix.Translation(-anchor*S)
        bpy.context.view_layer.update()
        export(key,[group,*group.children])
        # Render in the bike datum with the same mounts used by the viewer.
        group.matrix_world=original
        for t in strap_positions:
            arkel_strap(pos(t))
        scene.camera=cam_side
        scene.render.film_transparent=True
        scene.render.resolution_x=scene.render.resolution_y=440
        scene.cycles.samples=16
        scene.render.image_settings.file_format='WEBP'
        preview_arkel(key)
        local_mounts[key]=dict(straps=[round(pos(t)-65,3) for t in strap_positions],
                               center=[0,round(-40-height*.36,3),0])

if export_shells:
    anchor=top(65,0,0)
    profile=dict(origin=[round(anchor.x,4),round(anchor.z,4),0],
                 slope=round(bike['_al'],8),sections=sections)
    (WORK/'profile.json').write_text(json.dumps(profile))
    if local_mounts:
        (WORK/'mounts.json').write_text(json.dumps(local_mounts))
    raise SystemExit(0)

frame_bags={'Half','Compact',*arkel_sizes}


# Leave room for the headset on the shorter Solo top tubes.
zip_end = (REACH-65)/axis.x-55 if solo else 330
for name,length,width,height,shoulder in [('Zip08',224,65,100,83),('Zip11',249,75,104,89)]:
    begin(name)
    for s in (zip_end-201,zip_end-67):
        strap(s,1)
    rows=[(zip_end-length+x,w,h,6) for x,w,h in
          [(0,16,9),(7,20,24),(48,24,68),(72,26,shoulder),(length-96,width/2-3,height-6),
           (length-53,width/2,height),(length-23,width/2-3,height-10),(length-10,23,68),(length,18,19)]]
    bag(rows,1)
    track=[top(s,0,h+base) for s,w,h,base in rows[1:-1]]
    detail('Waterproof zip',tube(track,1.6,6),pocket)
    detail('Zip teeth',tube(track,2,1),alloy)
    detail('Zip slider',p_box(track[-3]+up*2,axis*6,side*4,up*2),M_BLACK)
    detail('Loop',tube([track[-3]+axis*x+side*y+up*z for x,y,z in
          [(0,0,4),(-22,-4,5),(-32,0,5),(-22,4,5),(0,0,4)]],1.4,1.5),binding)

if not gravel:
    begin('Roll')
    x,z=BAR_C
    for f in (-1,1):
        y=f*36
        detail('Split clamp',p_rev(bar_pt(y),side,[(-5.5,15.9),(-5.5,20),(5.5,20),(5.5,15.9)],closed=True),alloy)
        detail('Cage arm',tube([(x+16,y,z),(x+35,y,z),(x+50,y,z)],9,5.5),alloy)
        detail('Clamp bolt',p_ydisc((x+50,z),y-7,y+7,6),M_STEEL)
        detail('Carrier',tube([(x+dx,f*92,z+dz) for dx,dz in [(87,24),(63,11),(50,0),(50,-36),(66,-76),(96,-92)]],3,12),M_BLACK)
    for dx,dz in [(50,0),(51,-28),(94,-91)]:
        detail('Bridge',tube([(x+dx,y,z+dz) for y in (-120,120)],9,3,ref=(1,0,0)),alloy)
    cx,cz=x+123,z-25
    detail('Dry bag',p_tube([(cx,y,cz,r,r) for y,r in
           [(-212,25),(-202,46),(-184,62),(-157,68),(-92,65),(0,68),(92,65),(157,68),(184,62),(202,46),(212,25)]],
           ref=(1,0,0),seg=48,exp=2.15),fabric)
    for f in (-1,1):
        for y,r,half,mat in [(92,67,10,webbing),(160,68,1.4,binding),(198,53,4,pocket)]:
            detail('Compression band',p_rev((cx,y*f,cz),side,[(-half,r-3),(-half,r),(half,r),(half,r-3)],closed=True),mat)
        detail('Cam buckle',block((cx+65,92*f,cz),10,26,23),M_BLACK)
        detail('Lock',block((cx+71,92*f,cz),3,16,5),amber)
        detail('Rolled end',tube([(cx,y*f,cz+h) for y,h in [(185,42),(212,29),(217,0),(212,-29),(185,-42)]],7,9,ref=(1,0,0)),pocket)
    print_mark('Dry bag print','tailfin',76,15,lambda u,v,d:(cx+69+d,u,cz+v),silver)

# Compare the packed envelope with the inside faces of the modeled hoods.
x,z=BAR_C
hood_half_gap=min((abs(v.co.y)/S for o in C_COCKPIT.objects
                   if o.name.startswith('Hood') for v in o.data.vertices),default=float('inf'))
print('Inside hood gap',hood_half_gap*2)
# Allow 5 mm per side for packing variation (model assumption).
if hood_half_gap>=205:
    begin('Pack9')
    cx,cz=x+115,z-24
    detail('Double roll',p_tube([(cx,y,cz,r,r) for y,r in
        [(-193,28),(-178,60),(-145,78),(-68,77),(0,80),(68,77),(145,78),(178,60),(193,28)]],
        ref=(1,0,0),seg=48),fabric)
    for f in (-1,1):
        y=f*67.5
        anchor=(x,y,z) if gravel else bar_pt(y)
        detail('Bar strap',p_rev(anchor,side,[(-10,15),(-10,18),(10,18),(10,15)],closed=True),webbing)
        detail('Foam spacer',block((x+26,y,z-5),28,32,32),M_RUBBER)
        detail('Roll strap',p_rev((cx,y,cz),side,[(-10,76),(-10,79),(10,79),(10,76)],closed=True),webbing)
        detail('Cam lock',block((cx+71,y,cz+27),13,25,16),M_BLACK)
        detail('Roll seam',p_rev((cx,f*145,cz),side,[(-2,76),(-2,79),(2,79),(2,76)],closed=True),binding)
        detail('End fold',p_ydisc((cx,cz),f*190,f*200,31),pocket)
    print_mark('Pack print','ORTLIEB',78,13,lambda u,v,d:(cx+81+d,u,cz+v),silver)

# Bar-Lock adapter and tapered roll-top. Depth including adapter is 240 mm.
begin('PackQR')
cx,cz=x+132,z-46
detail('Bar Lock plate',block((x+44,0,z-20),12,124,76),M_BLACK)
for f in (-1,1):
    y=f*42
    detail('Bar Lock loop',p_rev((x,y,z),side,[(-6,15.9),(-6,18),(6,18),(6,15.9)],closed=True),webbing)
    detail('Bar Lock arm',block((x+28,y,z),30,20,22),alloy)
    detail('Release tab',block((x+35,y,z+12),12,17,6),amber)
detail('QR body',p_tube([(cx,0,cz+h,b,a) for h,a,b in
       [(-110,71,111),(-99,87,130),(-30,90,139),(40,87,150),(78,65,157),(99,18,156)]],
       ref=(1,0,0),exp=3.6,seg=48),fabric)
detail('QR closure',tube([(cx,y,cz+99) for y in (-160,160)],11,16,ref=(1,0,0)),binding)
detail('Mesh pocket',p_tube([(cx,0,cz+h,b,a) for h,a,b in
        [(-96,85,133),(-26,89,146),(14,89,151)]],ref=(1,0,0),exp=3.6),pocket)
for f in (-1,1):
    detail('QR webbing',tube([(cx+dx,92*f,cz+h) for dx,h in
        [(0,108),(58,78),(85,36),(87,-32),(81,-94),(48,-108)]],2,9),webbing)
    detail('QR buckle',block((cx+82,f*92,cz+35),12,23,24),M_BLACK)
print_mark('QR print','ORTLIEB',85,14,lambda u,v,d:(cx+91+d,u,cz+4+v),silver)

rail = Vector(v3(bike['_gd']))
normal = Vector(v3(bike['_gn']))
datum = rail*165 if gravel else Vector((205,0,160))-rail*36
feet = [surface(datum+rail*s,normal) for s in (0,64)]
white=material('Frosted polymer',(.63,.67,.62),roughness=.42)
bottles={'Bottle':(750,0),'Short':(500,0),'Raised':(750,35),'ShortRaised':(500,35)}
bottle_centers={}
for key,(ml,offset) in bottles.items():
    begin(key)
    scale=1 if ml==750 else 170/230
    def profile(rows):
        return p_rev(bottom,rail,[(h*scale,r) for h,r in rows])
    bottom = feet[0]-rail*(54-offset)+normal*49
    for foot in feet:
        detail('Cage boss',p_cyl(foot,foot+normal*11,6),alloy)
        detail('Socket cap',p_cyl(foot+normal*10,foot+normal*12,4,seg=6),M_STEEL)
    detail('Spine',tube([bottom-normal*40+rail*s for s in (0,max(125,155*scale))],3,11),M_BLACK)
    detail('Heel',tube([bottom-normal*40,bottom-rail*4-normal*31,bottom-rail*4+normal*18],3,10),M_BLACK)
    for f in (-1,1):
        detail('Retention arm',tube([bottom+rail*(h*scale)+normal*d+side*y*f for h,d,y in
              [(22,-40,6),(35,-29,28),(60,-4,40),(79,26,30),(95,39,10),(115,32,23),
               (132,5,40),(142,-26,31),(148,-39,5)]],3,4,ref=rail),alloy)
    detail(str(ml)+' ml',profile([(0,32),(2,36),(6,37),(137,37),(143,36),(149,31),
           (155,30),(161,32),(168,37),(184,37),(193,32),(199,29)]),white)
    detail('Twist cap',profile([(196,31),(197,34),(211,34),(215,29),(218,12)]),M_BLACK)
    detail('Safety ring',profile([(196,33),(199,35)]),amber)
    detail('Valve',profile([(217,9),(226,9),(227,12),(230,11)]),M_RUBBER)

    bottle_centers[key]=bottom+rail*(115*scale)

# Generic soft luggage. Positive Blender Y is rider left (negative glTF Z).
sx,sz=SADDLE_K
dx,dz=divide_deck
rear_centers={'SeatBag':Vector((sx-195,0,sz-83)), 'RackTop':Vector((dx,0,dz+90))}
begin('SeatBag')
detail('Tapered shell',p_tube([(sx-x,0,sz+h,a,b) for x,h,a,b in
    [(20,-55,28,30),(75,-83,67,53),(180,-93,85,71),(305,-66,84,79),(365,-43,32,72)]],exp=3),fabric)
detail('Seat roll',tube([(sx-362,y,sz-38) for y in (-79,79)],12,15),binding)
for sign in (-1,1):
    detail('Rail loop',tube([(sx-x,sign*y,sz+h) for x,y,h in
        [(105,50,-65),(62,27,22),(47,22,7),(57,46,-84)]],3,8),webbing)
    detail('Side cinch',tube([(sx-x,sign*y,sz+h) for x,y,h in
        [(52,40,-62),(176,72,-90),(300,80,-65),(364,72,-40)]],2,9),webbing)
    detail('Seat buckle',block((sx-255,sign*80,sz-76),26,8,22),amber)

begin('RackTop')
detail('Deck bag',p_tube([(dx,0,dz+h,a,b) for h,a,b in
    [(2,118,64),(18,139,79),(126,150,85),(161,139,64),(178,131,12)]],ref=(0,1,0),exp=4),fabric)
detail('Deck roll',tube([(dx-142,0,dz+178),(dx+142,0,dz+178)],12,14),binding)
for sign in (-1,1):
    detail('Deck strap',tube([(dx+sign*84,y,dz+h) for y,h in
        [(-46,-8),(-80,23),(-84,124),(0,190),(84,124),(80,23),(46,-8)]],2,9,ref=(1,0,0)),webbing)
    detail('Deck buckle',block((dx+sign*84,-86,dz+89),23,9,29),amber)

for key,sign in [('PanLeft',1),('PanRight',-1)]:
    begin(key)
    cx,cy=dx-14,sign*179
    rear_centers[key]=Vector((cx,cy,dz-165))
    detail('Pannier body',p_tube([(cx,cy,dz+h,a,b) for h,a,b in
        [(-325,89,53),(-300,104,65),(-114,130,70),(-51,126,68),(-18,112,15)]],exp=3.6),fabric)
    detail('Pannier roll',tube([(cx-124,cy,dz-18),(cx+124,cy,dz-18)],12,14),binding)
    for offset in (-65,65):
        detail('Rail hook',tube([(cx+offset,sign*y,dz+h) for y,h in
            [(66,-63),(70,-45),(84,-46),(115,-86)]],4,10,ref=(1,0,0)),alloy)
        detail('Compression strap',tube([(cx+offset,sign*y,dz+h) for y,h in
            [(179,-12),(241,-48),(249,-120),(240,-280),(210,-319)]],2,8,ref=(1,0,0)),webbing)
        detail('Latch buckle',block((cx+offset,sign*250,dz-103),23,10,30),amber)
    detail('Reflector',block((cx,sign*248,dz-201),77,4,12),silver)

# Machine both sizes from the same 64 mm repeating pattern. Work flat in
# (width, height) mm, then fold the strap wings along the long edges.
from mathutils.geometry import tessellate_polygon
from functools import lru_cache

cage_finish = material('Satin black anodized aluminium',(.023,.021,.020),metallic=.76,roughness=.29)
bolt_finish = material('Black socket screws',(.009,.009,.011),metallic=.76,roughness=.21)
cage_ink = material('Cage print',(.88,.88,.86),roughness=.42)

@lru_cache(None)
def cradle(large):
    rows = 3 if large else 2
    end = rows*32+14.5
    # Rounded corners, clipped shoulders and a narrower heel.
    outline = [(s*w,h,5) for s in (-1,1) for w,h in
               [(14,end-5),(31,end-22),(31,26-end),(18,5-end)]]
    contours = [hull_circles(outline)]
    for s in (-1,1):
        for i in range(rows):
            h = 64*i-32*(rows-1)
            window = [(s*w,h+y,4.5) for w in (13,18.5) for y in (-25,25)]
            if i==0:
                window.extend([(s*13,h-35,4.5),(s*16,h-35,4.5)])
            if i==rows-1:
                window.extend([(s*13,h+36,4.5),(s*15,h+36,4.5)])
            contours.append(hull_circles(window))
            for offset in (-12.5,12.5):
                contours.append(hull_circles([(s*30,h+offset+y,3.1) for y in (-8.6,8.6)],16))
    for i in range(rows+1):
        contours.append(hull_circles([(0,i*64-rows*32,5.6)]))

    # Four matching rings give the cut edges a narrow machined chamfer.
    bm = bmesh.new()
    loops = []
    caps = []
    for i, contour in enumerate(contours):
        pts = [Vector(p) for p in (contour if not i else reversed(contour))]
        edges = [(b-a).normalized() for a,b in zip(pts,pts[1:]+pts[:1])]
        inset = []
        for j,p in enumerate(pts):
            t = (edges[j-1]+edges[j]).normalized()
            inset.append(p+Vector((-t.y,t.x))*(.42/t.dot(edges[j])))
        loops.append(inset)
        rings = [[bm.verts.new((p.x,p.y,d)) for p in line]
                 for line,d in [(inset,0),(pts,.42),(pts,3.58),(inset,4)]]
        caps.extend(zip(rings[0],rings[-1]))
        for a,b in zip(rings,rings[1:]):
            for j in range(len(a)):
                bm.faces.new((a[j-1],a[j],b[j],b[j-1]))
    for tri in tessellate_polygon(loops):
        for layer in (0,1):
            bm.faces.new([caps[j][layer] for j in tri])
    # Split triangles before bending so the webs stay flat across each fold.
    for x in (-26,-23,23,26):
        bmesh.ops.bisect_plane(bm,geom=list(bm.edges)+list(bm.faces),
            plane_co=(x,0,0),plane_no=(1,0,0),dist=.00001)
    assert all(edge.is_manifold for edge in bm.edges), 'Open cage contour'
    bm.verts.index_update()
    vertices = [(y,x,z+max(0,abs(x)-23)*.52+max(0,abs(x)-26)*.524)
                for x,y,z in (v.co for v in bm.verts)]
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return vertices,faces

cages = {}
def cage(slot, points, outward, large=False):
    key = 'Cargo' + slot + ('Large' if large else 'Small')
    begin(key)
    center = (points[0]+points[-1])/2
    along_axis = (points[-1]-points[0]).normalized()
    across = along_axis.cross(outward).normalized()
    face = across.cross(along_axis)
    # With one unused hole, fit the lower row first.
    if large or slot=='Down':
        center += along_axis*32
    if slot=='Down':
        center += outward*3
    elif slot.startswith('Fork'):
        # A shallow land clears the outer lip of the angled fork bosses.
        center += face*.6
    def at(h,w=0,d=0):
        return center + along_axis*h + across*w + face*d
    vertices,faces = cradle(large)
    detail('Machined cradle',([at(*p) for p in vertices],faces),cage_finish)
    for h in range(-96 if large else -64,97 if large else 65,64):
        detail('Counterbore',p_rev(at(h),face,[(0,5.65),(1.4,5.65),(1.4,3),(0,3)],closed=True),cage_finish)
    for point in points:
        h = round((point-center).dot(along_axis))
        if slot=='Down':
            detail('Cage boss',p_cyl(point-face*.5,at(h,0,.1),6),cage_finish)
        elif slot.startswith('Fork'):
            detail('Cage boss',p_cyl(point,at(h,0,.15),4.8),cage_finish)
        head = p_rev(at(h),face,[(1.4,4.7),(3,4.7),(3.8,4),(4,3.1),(4,2.4),
                                 (3.8,2.2),(2,2.2),(1.4,2.2)],seg=24,closed=True)
        socket = p_rev(at(h),face,[(2,2.55),(3.78,2.55),(3.78,2.12),(2,2.12)],
                       seg=6,closed=True)
        detail('Socket screw',[head,socket,p_cyl(at(h,0,1.5),at(h,0,2),2.3)],bolt_finish)
    # Small white three-fin mark above the lowest bolt.
    for k in range(3):
        mark = [(-5+k*2.8,0),(-3+k*2.8,0),(-1.6+k*2.8,5.3),(.4+k*2.8,8),
                (-1.4+k*2.8,7.5),(-3.6+k*2.8,5)]
        detail('Cage print',([at((-79 if large else -47)+y,x,4.06) for x,y in mark],
                              [tuple(range(len(mark)))]),cage_ink)
    cages[key] = (slot,center)

cage('Down',feet,normal)
for sign, label in [(1,'Left'),(-1,'Right')]:
    for large in (False,True):
        cage('Arch'+label,arch_points[sign],side*sign,large)
        if solo:
            points = [Vector(fp3(d,FORK_OFFSET*d/FORK_LEN,sign*(53+(d-85)*.067))) for d in (271,207,143)]
            cage('Fork'+label,points,side*sign,large)

under = runpy.run_path(str(ROOT/'downtube.py'),init_globals=globals())
down_packs = under['down_packs']

bpy.context.view_layer.update()
targets = {'Shock':list(C_SUS.objects), 'Fork':list(C_FORK.objects),
           'Brake hose':[o for o in scene.objects if o.name.startswith('Brake hose')],
           'Rear tire':[bpy.data.objects['Rear '+tire_label]],
           'Front tire':[bpy.data.objects['Front '+tire_label]], 'Frame':[frame]}
if not solo:
    targets['Latch']=[bpy.data.objects['Glovebox Latch']]
checks = {key:[tree(o) for o in objs if o.type=='MESH'] for key,objs in targets.items()}
contacts = {}
rear_hits = {}
for key,obj in items.items():
    meshes = {child.name:tree(child) for child in obj.children if child.type=='MESH'}
    contacts[key]=[]
    if key.startswith('CargoArch'):
        rear_hits[key]=travel_hits(meshes,saddle_parts)
    if key in rear_centers:
        # The seat bag moves with the saddle. Move the tire oppositely for the same relative test.
        rear_hits[key]=(travel_hits(meshes,['Rear '+tire_label],1) if key=='SeatBag'
                        else travel_hits(meshes,saddle_parts))
    if key in cages:
        brakes = [o for o in C_BRAKES.objects if o.name.startswith(('Front Caliper','Rear Caliper','Caliper mounts','Front Rotor','Rear Rotor'))]
        if any(collisions(o.name,meshes) for o in brakes):
            contacts[key].append('Brake')
        if key.startswith('CargoArch') and any(a.overlap(b) for a in meshes.values() for name,b in shapes.items() if not name.startswith('Threaded boss')):
            contacts[key].append('AeroPack')
    if key in down_packs:
        contacts[key].extend(under['down_pack_conflicts'](meshes))
    for name,other in checks.items():
        if key in down_packs and name in down_packs:
            continue
        if key in cages:
            slot = cages[key][0]
            if (name in cages and cages[name][0]==slot) or (slot=='Down' and name in bottles):
                continue
            if slot.startswith('Arch') and name in rear_centers:
                continue
        if name=='SeatBag' or (key=='SeatBag' and name=='Rear tire'):
            continue
        if key in ('Pack9','PackQR') and name in ('Roll','Pack9'):
            continue
        if (key in bottles and name in bottles) or (key in frame_bags and name in frame_bags):
            continue
        if key=='Zip11' and name=='Zip08':
            continue
        for part_name,a in meshes.items():
            # Only the 0.75 mm bolt seat touches the fork by design.
            if name=='Fork' and key.startswith('CargoFork') and part_name.startswith('Cage boss'):
                continue
            if name=='Frame' and part_name.startswith(('Frame band','V mount','Cage boss')):
                continue  # Contact pads sit on the frame by design.
            if any(a.overlap(b) for b in other):
                print('Intersection',key,part_name,name)
                contacts[key].append(name)
                break
    checks[key]=list(meshes.values())
print('Gear contact',contacts)
(reports/'contacts.json').write_text(json.dumps(contacts,indent=2)+'\n')
exports = [key for key in items if key not in arkel_sizes]
for key in exports:
    obj = items[key]
    export(key, [obj, *obj.children])
(WORK/'assemblies.json').write_text(json.dumps(exports))

# Record estimated horizontal load centers in the same datum as the frame.
centers = {'Rear': round(nose-215),'Roll': round(BAR_C[0]+123),
           'Compact': round(top(100,0,-80).x),'Half':round(top(62,0,-82).x),
           'Zip08':round(top(zip_end-112,0,53).x),'Zip11':round(top(zip_end-124.5,0,55).x)}
centers.update({key:round(point.x) for key,point in {**arkel_centers,**bottle_centers,**rear_centers}.items()})
centers.update({key:round(point.x) for key,(_,point) in cages.items()})
centers.update({key:round(point.x) for key,point in down_packs.items()})
if gravel:
    del centers['Roll']
if 'Pack9' in items:
    centers['Pack9']=round(BAR_C[0]+115)
centers['PackQR']=round(BAR_C[0]+132)
(reports/'centers.json').write_text(json.dumps(centers)+'\n')

if model=='blur-m':
    scene.render.image_settings.file_format='WEBP'
    for key in arkel_sizes:
        preview_arkel(key)
    previews={'Pack9':Vector((BAR_C[0]+115,0,BAR_C[1]-35)),
              'PackQR':Vector((BAR_C[0]+132,0,BAR_C[1]-35)),
              'Compact':top(100,0,-80),**bottle_centers,**rear_centers}
    previews.update({key:point for key,(_,point) in cages.items() if key.startswith('CargoArchRight')})
    previews.update(down_packs)
    for key,point in previews.items():
        for obj in scene.objects:
            if obj.type=='MESH':
                obj.hide_render=obj.parent!=items[key]
        target=(point+Vector((0,0,BB_HEIGHT)))*S
        cam_side.data.ortho_scale=.49 if key.startswith("Pack") or key in rear_centers else .31
        cam_side.location=target+Vector((1.5,-.9,.55) if key.startswith("Pack") else (.4,-1.6,.25))
        if key.startswith('Cargo'):
            cam_side.data.ortho_scale=.26 if key.endswith('Large') else .20
        aim(cam_side,target)
        if key in down_packs:
            # Three-quarter view of the far face, as in the product photos.
            cam_side.data.ortho_scale=.37
            cam_side.location=target+(-normal*.9-side*.75+rail*.45)
            aim(cam_side,target)
        scene.render.filepath=str(ROOT.parent/'public'/(key+'.webp'))
        bpy.ops.render.render(write_still=True)
    scene.render.image_settings.file_format='PNG'
