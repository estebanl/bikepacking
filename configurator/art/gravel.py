"""Stigmata and Solo rigid chassis and drop cockpit, using the shared component library."""
for coll in [C_SUS,C_REAR,C_FORK,C_FRAME,C_COCKPIT,C_BRAKES,C_DRIVE]:
    for obj in list(coll.objects):
        if (coll in [C_SUS,C_FORK] or
            (coll==C_REAR and obj.name!='Rear Axle') or
            (coll==C_FRAME and obj.name not in ['Head Tube','BB Shell','Seat Collar']) or
            (coll==C_COCKPIT and not obj.name.startswith(('Headset','Stem','Saddle'))) or
            obj.name.startswith(('Brake hose','Rear brake hose','Caliper mounts','AXS','XX crank','Chain guide'))):
            bpy.data.objects.remove(obj,do_unlink=True)

if solo:
    paint=material('Red Red Wine',(.034,.001,.0065),metallic=.32,roughness=.24,coat=.6)
    accent=material('Highway to Hell',(.36,.0007,.002),roughness=.28,coat=.5)
else:
    paint=material('Gloss Sage Luster',(.19,.30,.235),metallic=.28,roughness=.26,coat=.56)
head_tube.data.materials[0]=bb_shell.data.materials[0]=paint
top_tube=add('Top Tube',p_tube([tt_station(x,h,w) for x,h,w in
    ([(ST_TOP[0],13,15),(-60,12,16),(65,12,16),(200,12,16),(REACH-40,14,18),(REACH,16,19)]
     if solo else [(-130,15,16),(-90,13,17),(65,12,18),(270,14,19),(363,19,22),(397,21,22)])],exp=2.5,seg=36),paint,C_FRAME)
add('Seat Tube',p_tube([st2(*along((0,0),ST_UP,d),h,w) for d,h,w in
    [(0,24,25),(130,20,19),(350,17,17),(SEAT_TUBE,17,17)]],seg=32),paint,C_FRAME)
tip=along(HT_BOT,UP,32)
length=hypot(*tip)
_gd=(tip[0]/length,tip[1]/length)
_gn=(-_gd[1],_gd[0])
down_tube=add('Down Tube',p_tube([st2(*along((0,0),_gd,d),h,w) for d,h,w in
    ([(0,23,27),(95,24,24),(260,24,23),(length-80,25,24),(length,25,24)]
     if solo else [(0,28,34),(95,33,30),(260,34,29),(length-80,35,30),(length,29,25)])],exp=2.5,seg=36),paint,C_FRAME)
if not solo:
    add('Glovebox Latch',p_tube([st2(*along(along((0,0),_gd,d),_gn,34),h,11)
        for d,h in [(159,2),(195,3),(319,3),(335,1)]],exp=3),M_MATTE,C_FRAME)
def ink(u,w,d):
    x,z=along(along((0,0),_gd,334-sg*u),_gn,w)
    hit,p,_,_=down_tube.ray_cast((x*S,sg*.08,(z+BB_HEIGHT)*S),(0,-sg,0))
    assert hit
    return x,p.y/S+sg*(.55+d),z
for sg in (-1,1):
    if solo:
        lettering('Solo wordmark','ROCKY MOUNTAIN',326,23,ink,accent,C_FRAME)
        joint=seat_axis(ST_TOP[1]-102)
        add('Solo seatstay',p_tube([(*v3(joint,sg*10),10,7),
            (joint[0]-39,sg*33,joint[1]-39,9,7),(-308,sg*57,BB_DROP+(joint[1]-BB_DROP)*.38,8,6),
            (*v3(RAX,sg*75),13,7)]),paint,C_REAR)
    else:
        lettering('Sage wordmark','SANTA CRUZ',310,28,ink,M_BLACK,C_FRAME)
        add('Seatstay '+('R' if sg<0 else 'L'),p_tube([
            (*v3(seat_axis(377),sg*10),11,7),(-165,sg*29,328,10,7),(-254,sg*41,247,9,6),
            (-368,sg*65,131,10,7),(*v3(RAX,sg*78),14,7)]),paint,C_REAR)
    add('Gravel chainstay',p_tube([(-4,sg*26,1,15,10),(-82,sg*39,9,15,8),
        (-168,sg*51,25,13,8),(-350,sg*69,60,11,7),(*v3(RAX,sg*78),14,7)]),paint,C_REAR)
    add('Gravel dropout',p_ydisc(RAX,sg*73,sg*83,16),paint,C_REAR)
    blade=[(*v3(HT_BOT,sg*9),26,17),fp3(28,2,sg*28)+(24,15),
           fp3(85,9,sg*40)+(23,12),fp3(280,29,sg*49)+(18,10),(*v3(FAX,sg*61),13,8)]
    if solo:
        blade[-2]=fp3(265,FORK_OFFSET*.69,sg*52)+(17,10)
        add('Red fork tip',p_tube(blade[-2:],exp=2.5),accent,C_FORK)
        blade=blade[:-1]
        for d in (143,207,271):
            x,y,z=fp3(d,FORK_OFFSET*d/FORK_LEN,sg*(40+(d-85)*.067))
            add('Fork boss',p_ydisc((x,z),y+sg*8,y+sg*13,5),M_GUN,C_FORK)
    add('Carbon blade',p_tube(blade,exp=2.5),paint,C_FORK)
    add('Fork eye',p_ydisc(FAX,sg*55,sg*69,14),accent if solo else paint,C_FORK)
    x,z=BAR_C
    def grip(dx,y,dz):
        if solo:
            y += (spec['bar']/2-212)*min(y/199,1)
        return (x+dx,y*sg,z+dz)
    bend=[(-6,129,0),(-5,173,0),(8,199,-1),(43,208,-4),(69,212,-13),
          (80,214,-36),(70,219,-75),(35,227,-104),(-18,235,-118),(-58,240,-121)]
    add('Wrapped drop',p_tube([grip(*p)+(14,14) for p in bend],ref=(0,0,1),seg=28),M_GRIP,C_COCKPIT)
    for i,p in enumerate(bend[1:-1],1):
        t=(Vector(grip(*bend[i+1]))-Vector(grip(*bend[i-1]))).normalized()
        add('Tape edge',p_rev(grip(*p),t,[(0,14.2),(1,14.2)]),M_MATTE,C_COCKPIT)
    add('Hood',p_tube([grip(*p)+(h,15) for p,h in [((42,208,-3),14),((75,212,2),21),
        ((95,212,13),21),((106,212,33),13)]],exp=2.7),M_RUBBER,C_COCKPIT)
    add('Apex lever',p_tube([grip(*p)+(h,7) for p,h in [((96,212,4),11),((108,215,-35),7),
        ((100,221,-75),5),((89,224,-88),5)]]),M_GUN,C_COCKPIT)
    hose=[grip(46,202,-10),grip(22,148,-38),grip(-33,70,-64),v3(HT_TOP,sg*22)]
    add('Brake hose '+str(sg),p_tube([p+(2,2) for p in hose]),M_RUBBER,C_BRAKES)
add('Bar tops',p_tube([grip(-6 if abs(y)>90 else 0,y,0)+(r,r)
    for y,r in [(-146,12),(-65,15),(0,16),(65,15),(146,12)]],ref=(1,0,0)),M_BLACK,C_COCKPIT)
add('Rigid Post',p_cyl(v3(ST_TOP),v3(along(SADDLE_K,ST_UP,-19)),13.6),M_CARBON,C_COCKPIT)
add('Caliper mounts',[p_cyl(v3(_fc,50),fp3(FORK_LEN-42,37,55),9),
                      p_cyl(v3(_rc,63),(-337,66,59),9)],M_BLACK,C_BRAKES)
