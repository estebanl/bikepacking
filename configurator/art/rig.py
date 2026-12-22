"""Generate GLBs from the same Blender hard points. Coordinates in mm."""
import os, json, runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parent
WORK = ROOT / 'work'
model = os.environ.get('RIG_BIKE','blur-m')
chart = json.loads((ROOT.parent/'src/bikes.json').read_text())[model]
reports = ROOT.parent/'src' if model=='blur-m' else ROOT.parent/'src/fit'/model
export_shells = os.environ.get('RIG_ARKEL_EXPORT') == '1'
reports.mkdir(exist_ok=True,parents=True)
bike = runpy.run_path(str(WORK / 'build_blur.py'),init_globals={
    'geometry':chart,'gravel':not model.startswith('blur-'),'solo':model.startswith('solo-')})
# Use the bike generator's primitives, materials and datum without duplicating them.
globals().update({k: v for k, v in bike.items() if not k.startswith('_')})


def marker(name, p, coll):
    ob = bpy.data.objects.new(name, None)
    coll.objects.link(ob)
    ob.empty_display_size = .01
    ob.location = Vector((p[0], p[1], p[2]+BB_HEIGHT))*S
    return ob


def export(name, objects):
    if export_shells and name=='blur':
        return
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(WORK / (name+'.glb')), export_format='GLB',
                              use_selection=True, export_apply=True, export_texcoords=False,
                              export_cameras=False, export_lights=False)


post = along(ST_TOP, ST_UP, 49)
mounts = {'Rear': v3(RAX), 'Left': v3(RAX, 100), 'Right': v3(RAX, -117), 'Post': v3(post)}
for key, p in {**mounts, 'Front': v3(FAX), 'Seat': v3(SADDLE_K),
               'Head':v3(HT_TOP),'BB':(0,0,0),'Collar': v3(ST_TOP), 'Bar': v3(BAR_C)}.items():
    marker('Mount'+key, p, C_FRAME)
bpy.context.view_layer.update()
tire_label = f'Tyre 700x{TIRE_W}' if gravel else 'Tyre 29x2.4'
if gravel:
    for end in ('Front','Rear'):
        bpy.data.objects[end+' Tyre 29x2.4'].name = end+' '+tire_label
    frame.name = 'Solo Alloy front triangle' if solo else 'Stigmata front triangle'
    bpy.data.objects['Stem 60mm'].name = f'Stem {STEM}mm'
    bpy.data.objects['Chainring 34T'].name = f'Chainring {CHAINRING_T}T'
export('blur', [obj for obj in bpy.context.visible_objects
                if obj.type in ('MESH','EMPTY') and obj.name != 'Floor'])

pack = collection('Tailfin CargoPack fixed alloy')
for key, p in mounts.items():
    marker('Socket'+key, p, pack)
fabric = material('Welded ripstop', (.027,.031,.036), roughness=.59)
pocket = material('Stretch pockets', (.012,.015,.019), roughness=.82)
webbing = material('Woven webbing', (.009,.010,.011), roughness=.84)
binding = material('Seam tape', (.052,.057,.061), roughness=.48)
alloy = material('Graphite alloy', (.055,.061,.068), metallic=.68, roughness=.3)
silver = material('Reflective print', (.53,.55,.56), metallic=.15, roughness=.5)
amber = material('Release tab', (.81,.19,.025), roughness=.42)


def part(name, parts, mat):
    return add(name, parts, mat, pack)


def tube(points, a, b, ref=(0,1,0), exp=3):
    return p_tube([tuple(p)+(a,b) for p in points], seg=16, sub=5, exp=exp, ref=ref)


# Shell export stops after sampling the top tube.
if export_shells:
    runpy.run_path(str(ROOT / 'gear.py'), init_globals=globals())


def block(p, x, y, z):
    return p_box(p,(x/2,0,0),(0,y/2,0),(0,0,z/2))


# Fast Release thru-axle, dropouts and a continuous bent arch.
rx, rz = RAX
deck = rz+447
arch_x = rx-109
part('Replacement axle', p_ydisc(RAX,-128,111,6), M_STEEL)
arch_points = {}
for sign in (-1,1):
    y = mounts["Left" if sign > 0 else "Right"][1]
    extension = abs(y)-100
    part('Adapter',p_yprof(RAX,[(sign*d,r) for d,r in
         [(87+extension,10),(89+extension,11),(93+extension,8),(102+extension,8),
          (105+extension,12),(109+extension,12),(112+extension,8)]]),alloy)
    part('Hex insert',p_ydisc(RAX,sign*(112+extension),sign*(113+extension),5,seg=6),M_DARK)
    part('Dropout',p_extrude(hull_circles([(rx,rz,15),(rx-10,rz+39,13)]),y-7,y+7),M_BLACK)
    part('Fast release lever',tube([(rx+10,y+sign*8,rz+7),(rx+6,y+sign*9,rz+25),
                                    (rx-4,y+sign*9,rz+47)],4,3),alloy)
    part('Release catch',p_ydisc((rx+7,rz+20),y+sign*9,y+sign*13,3),amber)
    part('Arch leg',p_tube([(rx-8,y,rz+30,13,7),(rx-24,sign*(95+extension*.8),rz+101,15,7),
                            (arch_x+18,sign*67,deck-98,17,7),(arch_x,sign*62,deck-48,16,7),
                            (arch_x,sign*59,deck-34,13,7)],exp=2.6),alloy)
    pitch = 64 / Vector((-99,-37-extension,378)).length
    arch_points[sign] = []
    for t in (.52-pitch,.52,.52+pitch):
        arch_points[sign].append(Vector((rx-9-99*t,sign*(109-37*t+extension*(1-t)),rz+33+378*t)))
        part('Threaded boss',p_ydisc((rx-9-99*t,rz+33+378*t),
                                     sign*(95-37*t+extension*(1-t)),sign*(109-37*t+extension*(1-t)),4.5),M_BLACK)
    part('Platform bolt',p_ydisc((arch_x,deck-26),sign*53,sign*70,6),M_STEEL)
    part('Platform socket',p_ydisc((arch_x,deck-26),sign*70,sign*71,3,seg=6),M_DARK)
part('Arch crown',tube([(arch_x,y,deck+dz) for y,dz in
                        [(-60,-42),(-57,-21),(-44,-12),(0,-10),(44,-12),(57,-21),(60,-42)]],
                       9,13,ref=(1,0,0)),alloy)

# Connector is fixed around the lower post, below the moving stanchion.
px,pz = post
part('Post strap',p_rev(v3(post),(ST_UP[0],0,ST_UP[1]),
    [(-12,15.8),(-12,18),(-10,19),(10,19),(12,18),(12,15.8)],closed=True),webbing)
part('Clamp buckle',block((px-10,-21,pz),22,9,21),M_BLACK)
part('Strap tongue',block((px-21,0,pz-5),12,37,16),M_BLACK)
part('Clamp pivot',p_ydisc((px-23,pz-5),-24,21,5),M_GUN)
part('50 mm fit link',tube([(px-20,0,pz-4),(px-40,0,pz+2),(px-63,0,pz+13)],8,12),alloy)
part('Adjustable joint',p_ydisc((px-63,pz+13),-16,16,10),M_BLACK)
part('Link pin',p_ydisc((px-63,pz+13),-17,17,5,seg=6),M_STEEL)
nose = min(-202,px-82)
tail = nose-430
part('Front receiver',tube([(px-63,0,pz+13),(nose+13,0,deck-10),(nose-36,0,deck-4)],7,14),M_BLACK)
part('Internal base',tube([(tail+7,0,deck+4),(arch_x,0,deck+2),(nose-6,0,deck+4)],6,54,exp=5),M_BLACK)

# Tapered textile shell. The 430 mm length and 128/165 mm widths are
# catalogue dimensions. The strapped height and creases are illustrative.
stations = [(0,51,133),(9,72,167),(38,81,189),(94,82.5,196),(157,80,190),
            (215,77,184),(275,74,180),(324,70,168),(370,67,140),(409,64,95),(430,49,52)]


def textile(rows, side=0):
    verts,faces=[],[]
    seg=64
    for i,(x,w,h) in enumerate(catmull(rows,5)):
        for j in range(seg):
            angle=j*2*pi/seg
            v=math.copysign(abs(sin(angle))**.49,sin(angle))
            u=math.copysign(abs(cos(angle))**.49,cos(angle))
            t=(1+v)/2
            fold=(2.1*sin(.064*x+9*t)+1.6*sin(.11*x-13*t)+sin(.18*x+24*t))*t
            y=(w+fold)*u
            z=deck+5+h*t+fold
            if side:
                y=side*(w-6+13*u+fold*.4)
                z=deck+17+(h-36)*t+fold
            verts.append((tail+x,y,z))
            if i:
                k=(i-1)*seg+j
                l=(i-1)*seg+(j+1)%seg
                faces.append((k,l,l+seg,k+seg))
    faces += [tuple(range(seg)),tuple(range(len(verts)-seg,len(verts)))]
    return verts,faces


part('Roll top shell',textile(stations),fabric)
for sign in (-1,1):
    rows=[(30,73,96),(49,80,142),(123,82,161),(213,78,151),(313,70,140),(385,64,96),(398,59,60)]
    part('Side stretch pocket', textile(rows,sign),pocket)
    part('Bound pocket hem',tube([(tail+x,sign*(w-5),deck+h-19) for x,w,h in rows],2.1,2.6),binding)
    part('Welded base seam',tube([(tail+x,sign*(w-3),deck+17) for x,w,h in stations],1.7,2),binding)
    part('Reflector',block((tail+19,sign*76,deck+68),8,2,66),silver)
    part('Side logo panel',block((tail+100,sign*90,deck+70),94,2,24),pocket)
    lettering('Tailfin print','tailfin',68,13,
              lambda u,w,d:(tail+100-sign*u,sign*91.4,deck+70+w),silver,pack)
for z in [45,82,119]:
    part('Light loop',tube([(tail-1,-25,deck+z),(tail-7,0,deck+z),(tail-1,25,deck+z)],
                           5,2,ref=(1,0,0)),webbing)
for x,h,w in [(102,196,82),(259,181,75)]:
    xx=tail+x
    part('Compression strap',tube([(xx,w*side,deck+5+h*height) for side,height in
         [(-1,.63),(-.94,.85),(-.74,.98),(0,1.06),(.74,.98),(.94,.85),(1,.63)]],
         2.5,11,ref=(1,0,0)),webbing)
    for sign in (-1,1):
        part('Glide buckle',block((xx,sign*(w-4),deck+h*.81),29,9,21),M_BLACK)
        part('Buckle bar',block((xx,sign*w,deck+h*.81),19,3,5),binding)
part('Rolled closure',tube([(tail+x,0,deck+z) for x,z in
     [(18,163),(48,194),(100,197),(165,191),(258,182),(331,168),(380,128)]],11,29),fabric)

bpy.context.view_layer.update()
from mathutils.bvhtree import BVHTree


def tree(obj, delta=Vector((0,0,0))):
    mesh = obj.evaluated_get(bpy.context.evaluated_depsgraph_get()).data
    return BVHTree.FromPolygons([v.co+delta for v in mesh.vertices], [p.vertices[:] for p in mesh.polygons])


def collisions(target, parts, delta=Vector((0,0,0))):
    ref = tree(bpy.data.objects[target],delta)
    return [name for name,part_tree in parts.items() if ref.overlap(part_tree)]


shapes = {o.name:tree(o) for o in pack.objects if o.type=='MESH'}
for name in ['Rear '+tire_label,'Derailleur','Cage washers','Cage sockets','Seatstay R','Seatstay L',
             'Rear Caliper','Dropper Post','Reverb AXS','Saddle','Rear Hub','Chain']:
    if name in bpy.data.objects: print('contact',name,collisions(name,shapes))
# Contact inside the simplified solid hub and the axle bore is expected.
assert not collisions('Rear '+tire_label,shapes)
assert not collisions('Front '+tire_label,shapes)
assert not any(name.startswith('Dropout') for name in collisions('Derailleur',shapes))
def travel_hits(meshes,targets,direction=-1):
    return [mm for mm in range(0,1 if gravel else 151,5) if any(
        collisions(name,meshes,Vector(v3(ST_UP))*(direction*mm*S)) for name in targets)]

saddle_parts=['Saddle','Saddle Rails','Saddle Clamp']
overlap=travel_hits(shapes,saddle_parts)
print('Saddle contact at',overlap)
(reports/'overlap.json').write_text(json.dumps(overlap)+'\n')

export('pack', list(pack.objects))
if model=='blur-m':
    # A transparent catalog thumbnail from the same geometry.
    for obj in list(scene.objects):
        if obj.type=='MESH' and pack not in obj.users_collection:
            obj.hide_render=True
    cam_side.data.ortho_scale=.78
    cam_side.location=(.24,-1.6,1.19)
    aim(cam_side,(-.415,0,.675))
    scene.camera=cam_side
    scene.render.film_transparent=True
    scene.render.resolution_x=scene.render.resolution_y=440
    scene.cycles.samples=12
    scene.render.filepath=str(ROOT.parent/'public'/'pack.png')
    bpy.ops.render.render(write_still=True)

divide_deck=(rx-36,rz+WHEEL_R+35)
rear_hits=runpy.run_path(str(ROOT / 'gear.py'), init_globals=globals())['rear_hits']

runpy.run_path(str(ROOT / 'divide.py'), init_globals=globals())
