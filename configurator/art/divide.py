"""Old Man Mountain Divide rear preview. Dimensions in mm from the BB."""
rack = collection('Divide')
marker('DivideSocket', mounts['Rear'], rack)
black = material('Satin powder coat', (.024,.027,.029), metallic=.38, roughness=.42)
def piece(name, mesh, mat=black):
    return add(name,mesh,mat,rack)

z = rz + WHEEL_R + 35
x = rx - 36
piece('Divide axle',p_ydisc(RAX,-124,108,6),M_STEEL)
# A flat deck with symmetric lash slots and tubular perimeter.
piece('Deck',block((x,0,z),266,56,3))
for s in (-1,1):
    y = mounts['Left' if s>0 else 'Right'][1]
    piece('Deck edge',block((x,s*46,z),266,8,3))
    for dx in [-128,-65,0,65,128]:
        piece('Deck web',block((x+dx,s*35,z),10,14,3))
    piece('Rim',p_cyl((x-133,s*50,z-6),(x+133,s*50,z-6),6.5))
    piece('End rail',p_cyl((x+s*127,-50,z-6),(x+s*127,50,z-6),6.5))
    piece('Spacer',p_ydisc(RAX,-102 if s<0 else 90,y,9))
    piece('Foot',p_extrude(hull_circles([(rx,rz,13),(rx-17,rz+89,11)]),y-3,y+3))
    for h in [0,24,48,72,88]:
        point=(rx-h*.19,rz+h)
        piece('Adjustment',p_ydisc(point,y+s*3,y+s*7,5,seg=6),M_STEEL if h in [0,48,72] else M_DARK)
    base=(rx-15,y-s*9,rz+65)
    piece('Foot clamp',p_ydisc((rx-15,rz+65),y,y-s*10,10))
    for dx in [-121,105]:
        piece('Upright',p_cyl(base,(x+dx,s*50,z-6),6.5))
    piece('Pannier rail',tube([(x-114,s*59,z-53),(x-116,s*70,z-53),
            (x-101,s*74,z-53),(x+81,s*74,z-53),(x+90,s*70,z-53),(x+85,s*59,z-53)],5,5,ref=(0,0,1),exp=2))
    piece('Lower hook',tube([base,(rx-49,y-s*9,rz+72),(rx-60,y-s*10,rz+88),
                            Vector(base).lerp(Vector((x-121,s*50,z-6)),.62)],5,5,exp=2))
    # Pick a station on the generated stay and locate the outer face.
    stay = bpy.data.objects[('Solo seatstay' if s<0 else 'Solo seatstay.001') if solo else 'Seatstay '+('L' if s>0 else 'R')]
    ax = -245 if not solo else -275
    vertices=[v.co for v in stay.data.vertices if abs(v.co.x/S-ax)<16]
    az=(max(v.z for v in vertices)+min(v.z for v in vertices))/(2*S)-BB_HEIGHT
    hit=tree(stay).ray_cast(Vector((ax,s*120,az+BB_HEIGHT))*S,Vector((0,-s,0)))[0]
    assert hit, stay.name
    ay=hit.y/S
    piece('Puck',block((ax,ay+s*6,az),23,14,22))
    a=(ax,ay+s*15,az)
    b=(x+101,s*60,z-9)
    piece('Extender',tube([a,b],7,2.5))
    for px,py,pz in (a,b):
        piece('Stay bolt',p_ydisc((px,pz),py-s*6,py+s*6,5,seg=6),M_STEEL)

bpy.context.view_layer.update()
meshes={o.name:tree(o) for o in rack.objects if o.type=='MESH'}
contacts=[]
for obj in scene.objects:
    if obj==frame or obj.name.startswith(('Seatstay ','Solo seatstay','Rear Caliper','Derailleur','Chainstay','Gravel chainstay','Chain ','Rear '+tire_label)):
        hits=[n for n in collisions(obj.name,meshes) if not n.startswith(('Puck','Divide axle'))]
        if hits:
            print('Divide contact',obj.name,hits)
            contacts.append(obj.name)
assert 'Rear '+tire_label not in contacts
travel=[mm for mm in range(0,1 if gravel else 151,5) if any(
    collisions(name,meshes,Vector(v3(ST_UP))*(-mm*S)) for name in ['Saddle','Saddle Rails','Saddle Clamp'])]
(WORK/'divide.json').write_text(json.dumps(dict(x=round(x),contacts=contacts,overlap=travel)))
export('divide',list(rack.objects))
if model=='blur-m':
    for obj in scene.objects:
        if obj.type=='MESH':
            obj.hide_render=rack not in obj.users_collection
    cam_side.data.ortho_scale=.56
    cam_side.location=(.6,-1.6,1.34)
    aim(cam_side,(-.44,0,.59))
    scene.camera=cam_side
    scene.render.film_transparent=True
    scene.render.resolution_x=scene.render.resolution_y=440
    scene.cycles.samples=12
    scene.render.filepath=str(ROOT.parent/'public'/'divide.png')
    bpy.ops.render.render(write_still=True)
