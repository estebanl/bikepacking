"""Santa Cruz Blur (5th generation, MY2027), size M - parametric Blender model.

Run:  blender --background --factory-startup --python build_blur.py -- [render_dir]

All dimensions are millimetres in a bike frame of reference:
  origin = bottom bracket centre, +X = forward, +Z = up, +Y = rider's left
  (drive side is -Y).  The scene is built in metres with the ground at Z = 0.

Reference: https://www.santacruzbicycles.com/en-ca/collections/blur/products/blur-xx-axs-fa-race-rsv-2027
Everything flagged "photo" was measured off a side-profile press photo and is
an estimate (roughly +/- 5 mm); "standard" means an industry-standard part size.
"""

import math
import sys
from math import asin, atan2, cos, degrees, hypot, pi, radians, sin, sqrt, tan
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
RENDER_DIR = Path(ARGS[0]) if ARGS else None

# =====================================================================
# GEOMETRY - published, size M
# =====================================================================
REACH = 450.0          # mm
STACK = 588.0          # mm
HEAD_ANGLE = 66.0      # deg
SEAT_ANGLE = 76.0      # deg, effective (measured at stack height)
SEAT_TUBE = 405.0      # mm, BB centre to top of seat tube
REAR_CENTER = 435.0    # mm, BB centre to rear axle
BB_HEIGHT = 334.0      # mm
STANDOVER = 743.0      # mm
HEAD_TUBE = 90.0       # mm
WHEELBASE = 1178.0     # mm
BB_DROP = 38.5         # mm
TRAVEL = 120.0         # mm front and rear

# ---- estimates / standards ------------------------------------------
SEAT_TUBE_ACTUAL = 70.5     # deg, photo: actual angle of the upper seat tube
STANDOVER_X = 65.0          # mm ahead of BB where the top tube is 743 high (photo)
SHOCK_E2E = 190.0           # mm eye-to-eye, 190x45
TIRE_W = 61.0               # 29 x 2.4 in
BSD = 622.0                 # 29 in bead seat diameter
STEM = 60.0                 # mm (Race build; Standard build is 50)
BAR_WIDTH = 760.0           # mm
CRANK = 170.0               # mm
CHAINRING_T = 34
CHAINLINE = 55.0
CASSETTE = [52, 44, 38, 32, 28, 24, 21, 18, 16, 14, 12, 10]
ROTOR_F, ROTOR_R = 180.0, 180.0

# Optional dimension record supplied by the configurator build.
spec = globals().get('geometry')
gravel = globals().get('gravel', False)
solo = globals().get('solo', False)
if spec:
    REACH, STACK, WHEELBASE = spec['reach'], spec['stack'], spec['wheelbase']
    SEAT_TUBE, SEAT_ANGLE, REAR_CENTER = spec['seat'], spec['angle'], spec['rear']
    HEAD_TUBE, HEAD_ANGLE = spec['head'], spec['steering']
    BB_DROP, BB_HEIGHT, STANDOVER = spec['drop'], spec['height'], spec['stand']
if gravel:
    SEAT_TUBE_ACTUAL, TIRE_W, STEM, CHAINRING_T = 74, 45, 80, 40
    ROTOR_F = ROTOR_R = 160
if solo:
    STANDOVER_X = 200
    SEAT_TUBE_ACTUAL, TIRE_W, CHAINRING_T = SEAT_ANGLE, 38, 42
    STEM, CRANK = spec['stem'], spec['crank']
dx = REACH - 450
dz = STACK - 588

# ---- derived hard points ---------------------------------------------
HA = radians(HEAD_ANGLE)
UP = (-cos(HA), sin(HA))            # unit vector up the steerer
FWD = (sin(HA), cos(HA))            # unit vector square to the steerer, forward
HT_TOP = (REACH, STACK)
HT_BOT = (REACH + HEAD_TUBE * cos(HA), STACK - HEAD_TUBE * sin(HA))
RAX = (-sqrt(REAR_CENTER ** 2 - BB_DROP ** 2), BB_DROP)
FAX = (RAX[0] + WHEELBASE, BB_DROP)
WHEEL_R = BB_HEIGHT + BB_DROP       # tyre outer radius so both wheels sit on the ground
_dx, _dz = FAX[0] - HT_BOT[0], FAX[1] - HT_BOT[1]
FORK_LEN = _dx * cos(HA) - _dz * sin(HA)    # crown race to axle, along the steerer
FORK_OFFSET = _dx * sin(HA) + _dz * cos(HA)  # axle offset square to the steerer

_act = radians(SEAT_TUBE_ACTUAL)
ST_UP = (-cos(_act), sin(_act))
_P = (-STACK / tan(radians(SEAT_ANGLE)), STACK)     # seat axis at stack height
_pu = _P[0] * ST_UP[0] + _P[1] * ST_UP[1]
_t = _pu - sqrt(_pu ** 2 - (_P[0] ** 2 + _P[1] ** 2 - SEAT_TUBE ** 2))
ST_TOP = (_P[0] - _t * ST_UP[0], _P[1] - _t * ST_UP[1])


def seat_axis(z):
    """Point on the upper seat-tube axis at height z."""
    return (ST_TOP[0] + (ST_TOP[1] - z) / tan(_act), z)


def fork_pt(s, f):
    """Fork-local point: s mm down the steerer from the crown race, f mm forward."""
    return (HT_BOT[0] + s * cos(HA) + f * FWD[0], HT_BOT[1] - s * sin(HA) + f * FWD[1])


def along(p, d, t):
    return (p[0] + d[0] * t, p[1] + d[1] * t)


# suspension pivots (photo)
MAIN_PIVOT = (-2.0, 70.0)
LINK_FRAME = (-38.0, 357.0)     # link pivot on the seat tube
LINK_STAY = (0.0, 262.0)        # link / seatstay pivot
SHOCK_REAR = (25.0, 293.0)      # shock eye on the link
_sd = (147.0, 119.0)
_sl = hypot(*_sd)
SHOCK_DIR = (_sd[0] / _sl, _sd[1] / _sl)
SHOCK_FRONT = along(SHOCK_REAR, SHOCK_DIR, SHOCK_E2E)

# =====================================================================
# mesh primitives - all return (verts, faces) in bike millimetres
# =====================================================================
S = 0.001


def catmull(pts, n):
    P = [pts[0]] + list(pts) + [pts[-1]]
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for k in range(n):
            t = k / n
            out.append(tuple(
                0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t
                       + (-a + 3 * b - 3 * c + d) * t ** 3)
                for a, b, c, d in zip(p0, p1, p2, p3)))
    out.append(tuple(pts[-1]))
    return out


def p_tube(stations, exp=2.0, seg=28, sub=6, ref=(0, 1, 0), caps=True):
    """Sweep a super-ellipse along stations (x, y, z, a, b).

    a = half-size in the plane square to `ref`, b = half-size along `ref`.
    """
    st = catmull(stations, sub) if sub > 1 and len(stations) > 2 else list(stations)
    n = len(st)
    refv = Vector(ref)
    verts, faces = [], []
    for i, s in enumerate(st):
        c = Vector(s[:3])
        t = (Vector(st[min(i + 1, n - 1)][:3]) - Vector(st[max(i - 1, 0)][:3])).normalized()
        u = refv.cross(t)
        if u.length < 1e-6:
            u = Vector((0, 0, 1)).cross(t)
        u.normalize()
        w = t.cross(u).normalized()
        for k in range(seg):
            th = 2 * pi * k / seg
            cu, sv = cos(th), sin(th)
            pu = s[3] * math.copysign(abs(cu) ** (2 / exp), cu)
            pw = s[4] * math.copysign(abs(sv) ** (2 / exp), sv)
            verts.append(c + u * pu + w * pw)
    for i in range(n - 1):
        for k in range(seg):
            k2 = (k + 1) % seg
            faces.append((i * seg + k, i * seg + k2, (i + 1) * seg + k2, (i + 1) * seg + k))
    if caps:
        faces.append(tuple(range(seg)))
        faces.append(tuple(range((n - 1) * seg, n * seg)))
    return verts, faces


def p_rev(origin, direction, prof, seg=40, closed=False):
    """Revolve a profile [(s, r)] about the axis origin + direction * s."""
    o = Vector(origin)
    t = Vector(direction).normalized()
    u = Vector((0, 1, 0)).cross(t)
    if u.length < 1e-4:
        u = Vector((0, 0, 1)).cross(t)
    u.normalize()
    w = t.cross(u)
    n = len(prof)
    verts, faces = [], []
    for s, r in prof:
        for k in range(seg):
            th = 2 * pi * k / seg
            verts.append(o + t * s + u * (r * cos(th)) + w * (r * sin(th)))
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        for k in range(seg):
            k2 = (k + 1) % seg
            faces.append((i * seg + k, i * seg + k2, j * seg + k2, j * seg + k))
    if not closed:
        faces.append(tuple(range(seg)))
        faces.append(tuple(range((n - 1) * seg, n * seg)))
    return verts, faces


def p_cyl(p0, p1, r0, r1=None, seg=32):
    d = Vector(p1) - Vector(p0)
    return p_rev(p0, d, [(0, r0), (d.length, r0 if r1 is None else r1)], seg)


def p_ydisc(c, y0, y1, r, seg=40):
    """Cylinder along Y centred on the 2D point c = (x, z)."""
    return p_cyl((c[0], y0, c[1]), (c[0], y1, c[1]), r, seg=seg)


def p_yprof(c, prof, seg=48, closed=False):
    """Lathe about the Y axis through c = (x, z); prof = [(y, r)]."""
    return p_rev((c[0], 0, c[1]), (0, 1, 0), prof, seg, closed)


def p_extrude(poly, y0, y1):
    n = len(poly)
    verts = [(x, y0, z) for x, z in poly] + [(x, y1, z) for x, z in poly]
    faces = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    faces += [tuple(range(n)), tuple(range(n, 2 * n))]
    return verts, faces


def p_box(c, a1, a2, a3):
    c, a1, a2, a3 = Vector(c), Vector(a1), Vector(a2), Vector(a3)
    verts = [c + a1 * i + a2 * j + a3 * k for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)]
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    return verts, faces


def pitch_r(teeth):
    return 12.7 / (2 * sin(pi / teeth))


def p_gear(c, y, teeth, thick, r_in):
    rp = pitch_r(teeth)
    root, tip = rp - 3.2, rp + 3.0
    hp = pi / teeth
    ring = []
    for i in range(teeth):
        base = 2 * pi * i / teeth
        ring += [(base - 0.62 * hp, root), (base - 0.26 * hp, tip),
                 (base + 0.26 * hp, tip), (base + 0.62 * hp, root)]
    n = len(ring)
    verts = []
    for yy in (y - thick / 2, y + thick / 2):
        for a, r in ring:
            verts.append((c[0] + r * cos(a), yy, c[1] + r * sin(a)))
        for a, r in ring:
            verts.append((c[0] + r_in * cos(a), yy, c[1] + r_in * sin(a)))
    faces = []
    for j in range(n):
        j2 = (j + 1) % n
        o0, i0, o1, i1 = j, n + j, 2 * n + j, 3 * n + j
        o0b, i0b, o1b, i1b = j2, n + j2, 2 * n + j2, 3 * n + j2
        faces += [(o0, o0b, i0b, i0), (o1, i1, i1b, o1b), (o0, o1, o1b, o0b), (i0, i0b, i1b, i1)]
    return verts, faces


def hull_circles(circles, n=24):
    pts = []
    for cx, cz, r in circles:
        for k in range(n):
            a = 2 * pi * k / n
            pts.append((cx + r * cos(a), cz + r * sin(a)))
    pts = sorted(set(pts))

    def cross(o, a, b):
        return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lower, upper = [], []
    for p in pts:
        while len(lower) >= 2 and cross(lower[-2], lower[-1], p) <= 0:
            lower.pop()
        lower.append(p)
    for p in reversed(pts):
        while len(upper) >= 2 and cross(upper[-2], upper[-1], p) <= 0:
            upper.pop()
        upper.append(p)
    return lower[:-1] + upper[:-1]


def belt(circles):
    """Closed chain path round [(cx, cz, r, sense, y)]; sense +1 = CCW seen from the drive side."""
    n = len(circles)
    tang = []
    for i in range(n):
        c1, c2 = circles[i], circles[(i + 1) % n]
        dx, dz = c2[0] - c1[0], c2[1] - c1[1]
        r1, r2 = c1[2] * c1[3], c2[2] * c2[3]
        th = atan2(dz, dx) + asin((r1 - r2) / hypot(dx, dz))
        e = (sin(th), -cos(th))
        tang.append(((c1[0] + r1 * e[0], c1[1] + r1 * e[1]), (c2[0] + r2 * e[0], c2[1] + r2 * e[1])))
    pts = []
    for i in range(n):
        c = circles[i]
        p_in, p_out = tang[i - 1][1], tang[i][0]
        a0 = atan2(p_in[1] - c[1], p_in[0] - c[0])
        a1 = atan2(p_out[1] - c[1], p_out[0] - c[0])
        if c[3] > 0:
            while a1 < a0:
                a1 += 2 * pi
        else:
            while a1 > a0:
                a1 -= 2 * pi
        steps = max(2, int(abs(a1 - a0) / radians(6)))
        for k in range(steps + 1):
            a = a0 + (a1 - a0) * k / steps
            pts.append((c[0] + c[2] * cos(a), c[4], c[1] + c[2] * sin(a)))
        nxt = circles[(i + 1) % n]
        q0, q1 = tang[i]
        for k in range(1, 10):
            f = k / 10
            pts.append((q0[0] + (q1[0] - q0[0]) * f, c[4] + (nxt[4] - c[4]) * f,
                        q0[1] + (q1[1] - q0[1]) * f))
    pts.append(pts[0])
    return pts


# =====================================================================
# scene plumbing
# =====================================================================
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob, do_unlink=True)
for coll in list(bpy.data.collections):
    bpy.data.collections.remove(coll)

scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
scene.unit_settings.length_unit = "MILLIMETERS"


def collection(name):
    c = bpy.data.collections.new(name)
    scene.collection.children.link(c)
    return c


C_FRAME = collection("Frame")
C_REAR = collection("Rear Triangle")
C_SUS = collection("Shock and Link")
C_FORK = collection("Fork")
C_WHEELS = collection("Wheels")
C_DRIVE = collection("Drivetrain")
C_BRAKES = collection("Brakes")
C_COCKPIT = collection("Cockpit and Saddle")
C_STAGE = collection("Stage")


def material(name, color, metallic=0.0, roughness=0.5, coat=0.0):
    mat = bpy.data.materials.new(name)
    try:
        mat.use_nodes = True
    except Exception:
        pass
    bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        mat.node_tree.nodes.clear()
        bsdf = mat.node_tree.nodes.new("ShaderNodeBsdfPrincipled")
        out = mat.node_tree.nodes.new("ShaderNodeOutputMaterial")
        mat.node_tree.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    rgba = (*color, 1.0)
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if coat and "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
        bsdf.inputs["Coat Roughness"].default_value = 0.05
    mat.diffuse_color = rgba
    mat.metallic = metallic
    mat.roughness = roughness
    return mat


M_FRAME = material("Frame - Gloss Tart Cherry", (0.105, 0.001, 0.002), roughness=0.24, coat=0.36)
M_BLACK = material("Black anodised", (0.02, 0.02, 0.022), metallic=0.6, roughness=0.4)
M_MATTE = material("Matte black", (0.025, 0.025, 0.027), roughness=0.65)
M_CARBON = material("Carbon", (0.012, 0.012, 0.014), roughness=0.38, coat=0.6)
M_RUBBER = material("Tyre rubber", (0.009, 0.009, 0.010), roughness=0.92)
M_STEEL = material("Steel", (0.4, 0.41, 0.43), metallic=1.0, roughness=0.3)
M_ALU = material("Aluminium", (0.78, 0.79, 0.8), metallic=1.0, roughness=0.22)
M_STANCHION = material("Stanchion", (0.03, 0.03, 0.035), metallic=0.9, roughness=0.12)
M_GRIP = material("Grip foam", (0.026, 0.026, 0.028), roughness=0.95)
M_DECAL = material("Decal", (0.86, 0.065, 0.032), roughness=0.4)


def add(name, parts, mat, coll, smooth=True, sharp=40.0):
    if isinstance(parts, tuple):
        parts = [parts]
    verts, faces = [], []
    for pv, pf in parts:
        o = len(verts)
        verts.extend((v[0] * S, v[1] * S, (v[2] + BB_HEIGHT) * S) for v in pv)
        faces.extend(tuple(i + o for i in f) for f in pf)
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    if smooth:
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        try:
            me.set_sharp_from_angle(angle=radians(sharp))
        except Exception:
            pass
    me.materials.append(mat)
    me.update()
    ob = bpy.data.objects.new(name, me)
    coll.objects.link(ob)
    return ob


def st2(x, z, a, b):
    return (x, 0.0, z, a, b)


def v3(p, y=0.0):
    return (p[0], y, p[1])


# =====================================================================
# FRONT TRIANGLE
# =====================================================================
HT_R_TOP, HT_R_BOT = 23.5, 29.0
head_tube = add("Head Tube", p_cyl(v3(HT_TOP), v3(HT_BOT), HT_R_TOP, HT_R_BOT, seg=48), M_FRAME, C_FRAME)

# top tube: its upper edge is a straight line through the standover point
_so = (STANDOVER_X, STANDOVER - BB_HEIGHT)
_c = along((HT_TOP[0] - HT_R_TOP * FWD[0], HT_TOP[1] - HT_R_TOP * FWD[1]), (cos(HA), -sin(HA)), 6.0)
_m = (_c[1] - _so[1]) / (_c[0] - _so[0])
_al = math.atan(_m)
TT_DOWN = (sin(_al), -cos(_al))


def tt_station(x, a, b):
    up = (x, _so[1] + _m * (x - _so[0]))
    return st2(up[0] + TT_DOWN[0] * a, up[1] + TT_DOWN[1] * a, a, b)


top_tube = add("Top Tube", p_tube([
    tt_station(min(-80, ST_TOP[0]+8), 13, 19), tt_station(-20, 13, 21), tt_station(STANDOVER_X, 13, 23),
    tt_station(200, 13.5, 25), tt_station(320+dx*.5, 17, 27), tt_station(400+dx, 21, 27),
    tt_station(428+dx, 22, 24), tt_station(443+dx, 23, 21)], exp=2.6, seg=36), M_FRAME, C_FRAME)

down_tube = add("Down Tube", p_tube([
    st2(-6, 0, 30, 36), st2(55, 8, 35, 36), st2(100, 22, 34, 34), st2(140, 55, 37, 32),
    st2(172, 100, 38, 31), st2(265, 269, 39, 31), st2(358+dx*.6, 438, 43, 31),
    st2(408+dx*.9, 503, 40, 29), st2(452+dx, 540, 35, 26), st2(473+dx, 544, 29, 23)], exp=2.8, seg=40), M_FRAME, C_FRAME)

seat_tube = add("Seat Tube", p_tube([
    st2(4, 12, 27, 27), st2(5, 80, 29, 25), st2(-5.5, 140, 28, 24), st2(-17, 200, 25, 22.5),
    st2(-33, 245, 21.5, 21), st2(*seat_axis(282), 19.5, 19.5), st2(*seat_axis(335), 19.5, 19.5),
    st2(*ST_TOP, 19.5, 19.5)], exp=2.3, seg=36), M_FRAME, C_FRAME)

bb_shell = add("BB Shell", p_ydisc((0, 0), -36.5, 36.5, 24.0), M_FRAME, C_FRAME)

# shock mount under the top tube and link pivot boss on the seat tube
_tab = hull_circles([(SHOCK_FRONT[0], SHOCK_FRONT[1], 9.5),
                     (SHOCK_FRONT[0] - 22, SHOCK_FRONT[1] + 20, 6),
                     (SHOCK_FRONT[0] + 30, SHOCK_FRONT[1] + 32, 6)])
add("Shock Mount", [p_extrude(_tab, 11.5, 17.5), p_extrude(_tab, -17.5, -11.5)], M_FRAME, C_FRAME)
_sa = seat_axis(LINK_FRAME[1] - 6)
add("Link Pivot Boss", [p_ydisc(LINK_FRAME, -22, 22, 10.5),
                        p_tube([st2(_sa[0], _sa[1], 12, 19), st2(LINK_FRAME[0], LINK_FRAME[1], 10, 21)],
                               sub=1)], M_FRAME, C_FRAME)
add("Main Pivot Boss", p_ydisc(MAIN_PIVOT, -27, 27, 15), M_FRAME, C_FRAME)

# Glovebox latch on top of the down tube, and seat collar
_gd = (cos(radians(61.2)), sin(radians(61.2)))
_gn = (-sin(radians(61.2)), cos(radians(61.2)))
_g0 = (205 + _gn[0] * 39.5, 160 + _gn[1] * 39.5)
add("Glovebox Latch", p_tube([st2(*along(_g0, _gd, 0), 2.5, 9), st2(*along(_g0, _gd, 60), 5, 15),
                              st2(*along(_g0, _gd, 150), 3, 12), st2(*along(_g0, _gd, 165), 2.5, 9)],
                             exp=4, sub=2), M_MATTE, C_FRAME)
seat_collar = add("Seat Collar", p_cyl(v3(along(ST_TOP, ST_UP, -14)), v3(along(ST_TOP, ST_UP, 0)), 22.0),
                  M_BLACK, C_FRAME)

# Convert lettering to self-contained geometry and wrap it onto the component.
M_INK = material("Warm white ink", (.72, .69, .64), roughness=.46)
M_YELLOW = material("Sidewall yellow", (.95, .66, .012))
M_RED = material("Red adjusters", (.55, .015, .006), metallic=.4)
M_DARK = material("Recesses", (.003, .003, .004))
M_GUN = material("Gunmetal", (.115, .12, .13), metallic=.86, roughness=.27)


def lettering(name, body, width, height, project, mat, coll, outline=False):
    font = bpy.data.curves.new(name, "FONT")
    font.body, font.shear, font.resolution_u = body, .22, 5
    font.offset = .018
    if outline:
        font.fill_mode = 'NONE'
        font.bevel_depth, font.bevel_resolution = .016, 2
    tmp = bpy.data.objects.new(name, font)
    coll.objects.link(tmp)
    bpy.context.view_layer.update()
    mesh = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(tmp, do_unlink=True)
    bpy.data.curves.remove(font)
    # Subdivide long strokes so flat triangles cannot disappear into curved surfaces.
    bm = bmesh.new()
    bm.from_mesh(mesh)
    for _ in range(3):
        edges = [e for e in bm.edges if e.calc_length() > .16]
        if edges:
            bmesh.ops.subdivide_edges(bm, edges=edges, cuts=1, use_grid_fill=True)
    bm.to_mesh(mesh)
    bm.free()
    xs, ys = zip(*[(v.co.x, v.co.y) for v in mesh.vertices])
    x0, y0, dx, dy = min(xs), min(ys), max(xs)-min(xs), max(ys)-min(ys)
    for v in mesh.vertices:
        x, y, depth = v.co
        u = width * ((x-x0)/dx - .5)
        w = height * ((y-y0)/dy - .5)
        px, py, pz = project(u, w, depth * height)
        v.co = (px*S, py*S, (pz+BB_HEIGHT)*S)
    mesh.update()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    coll.objects.link(obj)


def frame_print(u, w, depth):
    x, z = along(along((265, 269), _gd, -sg*u), _gn, w)
    hit, pt, normal, _ = down_tube.ray_cast((x*S, sg*.08, (z+BB_HEIGHT)*S), (0, -sg, 0))
    assert hit, "Letter outside down tube"
    return (x, pt.y/S + sg*(.28+depth), z)


if not gravel:
    for sg, side in ((-1, "R"), (1, "L")):
        lettering("Down Tube Wordmark " + side, "SANTA CRUZ", 348, 34, frame_print, M_DECAL, C_FRAME, True)

# =====================================================================
# REAR TRIANGLE (flex-stay swingarm)
# =====================================================================
_slope = (LINK_STAY[1] - 105.0) / 385.0


def ss_z(x):
    return LINK_STAY[1] + _slope * x


for sg, side in ((1, "L"), (-1, "R")):
    add(f"Seatstay {side}", p_tube([
        (0, sg * 34, LINK_STAY[1], 12, 6), (-60, sg * 35, ss_z(-60), 12, 7),
        (-135, sg * 45, ss_z(-135), 12.5, 7), (-300, sg * 62, ss_z(-300), 12, 7),
        (-385, sg * 71, ss_z(-385), 11, 7), (-420, sg * 76, 82, 11, 7),
        (RAX[0], sg * 78, 52, 12, 6)], exp=2.6, seg=24), M_FRAME, C_REAR)
    add(f"Chainstay {side}", p_tube([
        (MAIN_PIVOT[0], sg * 38, MAIN_PIVOT[1], 13, 7), (-45, sg * 40, 48, 15, 7),
        (-75, sg * 43, 37, 17, 6.5), (-140, sg * 56, 26, 21, 8), (-300, sg * 68, 25, 22, 9),
        (-395, sg * 74, 31, 15, 8), (RAX[0], sg * 78, RAX[1], 13, 6)], exp=3.0, seg=24), M_FRAME, C_REAR)
    add(f"Dropout {side}", [p_ydisc(RAX, sg * 74, sg * 83, 17.5),
                            p_ydisc(MAIN_PIVOT, sg * 28, sg * 46, 14),
                            p_ydisc(LINK_STAY, sg * 28.5, sg * 41, 13)], M_FRAME, C_REAR)
add("Seatstay Bridge", p_tube([(-82, -37, ss_z(-82), 11, 8), (-82, 37, ss_z(-82), 11, 8)],
                              sub=1, ref=(1, 0, 0)), M_FRAME, C_REAR)
add("Chainstay Protector", p_tube([(-110, -52, 51, 3, 9), (-200, -62, 49, 3, 10),
                                   (-330, -70, 49, 3, 10), (-385, -73.5, 47, 2.5, 8)], exp=4, sub=3),
    M_MATTE, C_REAR)
add("Pivot Hardware", [p_ydisc(MAIN_PIVOT, -48, 48, 7), p_ydisc(LINK_STAY, -43, 43, 6),
                       p_ydisc(LINK_FRAME, -29.5, 29.5, 6), p_ydisc(SHOCK_REAR, -29.5, 29.5, 5),
                       p_ydisc(SHOCK_FRONT, -19.5, 19.5, 5)], M_BLACK, C_SUS)
add("Rear Axle", p_ydisc(RAX, -87, 85, 6.0), M_BLACK, C_REAR)

# =====================================================================
# LINK AND SHOCK
# =====================================================================
# Paired, open rocker plates with thicker bearing bosses.
rocker = []
for sg in (-1, 1):
    for p, q in ((LINK_FRAME, LINK_STAY), (LINK_STAY, SHOCK_REAR), (SHOCK_REAR, LINK_FRAME)):
        rocker.append(p_extrude(hull_circles([(*p,6),(*q,6)]),sg*23,sg*28))
    for p in (LINK_FRAME, LINK_STAY, SHOCK_REAR):
        rocker.append(p_ydisc(p,sg*22,sg*28.5,10))
add("Rocker Link", rocker, M_BLACK, C_SUS)
_sdir = (-SHOCK_DIR[0], 0, -SHOCK_DIR[1])       # from the front eye toward the link
add("Shock Body", [
    p_rev(v3(SHOCK_FRONT), _sdir, [(9, 11), (13, 16), (20, 26), (24, 27.5), (98, 27.5), (103, 25),
                                   (107, 18), (148, 18), (151, 12)], seg=40),
    p_ydisc(SHOCK_FRONT, -11, 11, 10.5), p_ydisc(SHOCK_REAR, -11, 11, 10.5),
    p_rev(v3(SHOCK_FRONT), _sdir, [(174, 9), (182, 9)], seg=24)], M_BLACK, C_SUS)
add("Shock Shaft", p_rev(v3(SHOCK_FRONT), _sdir, [(150, 6.5), (175, 6.5)], seg=24), M_ALU, C_SUS)

# =====================================================================
# FORK (120 mm, 35 mm stanchions)
# =====================================================================
LEG_Y, LEG_F = 65.0, 12.0
_ax = (cos(HA), 0, -sin(HA))        # down the steerer


def fp3(s, f, y=0.0):
    p = fork_pt(s, f)
    return (p[0], y, p[1])


add("Steerer", p_cyl(v3(HT_BOT), v3(along(HT_TOP, UP, 58)), 14.3), M_BLACK, C_FORK)
crown = [p_cyl(fp3(0.5, 0), fp3(38, 0), 28, 30)]
for sg in (1, -1):
    crown.append(p_cyl(fp3(4, LEG_F, sg * LEG_Y), fp3(38, LEG_F, sg * LEG_Y), 24))
crown.append(p_tube([fp3(20, LEG_F, -LEG_Y) + (15, 21), fp3(18, 4, -30) + (16, 24),
                     fp3(18, 0, 0) + (17, 26), fp3(18, 4, 30) + (16, 24),
                     fp3(20, LEG_F, LEG_Y) + (15, 21)], ref=(1, 0, 0), sub=4))
add("Fork Crown", crown, M_BLACK, C_FORK)
SEAL_S = 160.0
add("Fork Stanchions", [p_cyl(fp3(30, LEG_F, sg * LEG_Y), fp3(SEAL_S + 6, LEG_F, sg * LEG_Y), 17.5)
                        for sg in (1, -1)], M_STANCHION, C_FORK)
lowers = []
for sg in (1, -1):
    lowers.append(p_rev(fp3(0, LEG_F, sg * LEG_Y), _ax,
                        [(SEAL_S - 4, 19), (SEAL_S, 24.5), (SEAL_S + 14, 24.5), (SEAL_S + 20, 22.5),
                         (FORK_LEN - 40, 21.5), (FORK_LEN + 6, 19), (FORK_LEN + 14, 14)], seg=36))
    lowers.append(p_cyl(fp3(FORK_LEN - 30, LEG_F, sg * 62), (FAX[0], sg * 62, FAX[1]), 16, 15))
    lowers.append(p_ydisc(FAX, sg * 55, sg * 71, 15.5))
lowers.append(p_tube([fp3(186, 22, -LEG_Y) + (11, 9), fp3(160, 34, -52) + (10, 9),
                      fp3(147, 43, -28) + (10, 9), fp3(142, 46, 0) + (10.5, 9),
                      fp3(147, 43, 28) + (10, 9), fp3(160, 34, 52) + (10, 9),
                      fp3(186, 22, LEG_Y) + (11, 9)], ref=(1, 0, 0), sub=5, exp=2.6))
add("Fork Lowers", lowers, M_BLACK, C_FORK)
add("Front Axle", p_ydisc(FAX, -72, 72, 7.5), M_BLACK, C_FORK)

# =====================================================================
# WHEELS
# =====================================================================
TIRE_R = TIRE_W / 2
KNOB = 1.7 if gravel else 3.5
CASING_R = WHEEL_R - KNOB
RC_T = CASING_R - TIRE_R
BEAD_R = BSD / 2


def tire_parts(c):
    prof = []
    for k in range(25):
        b = radians(-138 + 276 * k / 24)
        prof.append((TIRE_R * sin(b), RC_T + TIRE_R * cos(b)))
    prof += [(15.5, BEAD_R + 1.0), (-15.5, BEAD_R + 1.0)]
    parts = [p_yprof(c, prof, seg=128, closed=True)]
    n = 110 if gravel else 80
    for i in range(n):
        for beta, wc, wl, stag in ((-55, 13, 8, .5), (-32, 10, 8, 0), (-11, 10, 9, .35),
                                   (11, 10, 9, .65), (32, 10, 8, 0), (55, 13, 8, .5)):
            if gravel: wc, wl = 6, 5
            ang = 2 * pi * (i + stag) / n
            b = radians(beta)
            er = Vector((cos(ang), 0, sin(ang)))
            tau = Vector((-sin(ang), 0, cos(ang)))
            nrm = er * cos(b) + Vector((0, 1, 0)) * sin(b)
            lat = -er * sin(b) + Vector((0, 1, 0)) * cos(b)
            h = ((WHEEL_R - RC_T - (wl / 2) * abs(sin(b)) - 0.03) / cos(b) - TIRE_R) if abs(beta) < 20 else KNOB + 0.5
            base = Vector((c[0], 0, c[1])) + er * (RC_T + TIRE_R * cos(b)) + Vector((0, 1, 0)) * (TIRE_R * sin(b))
            parts.append(p_box(base + nrm * (h / 2 - 0.6), (tau + lat * (.24 if beta > 0 else -.24)) * (wc / 2), nrm * (h / 2 + 0.6), lat * (wl / 2)))
    # Seat the lowest tread block on the ground at the specified axle height.
    correction = WHEEL_R + min(v[2]-c[1] for vs, _ in parts for v in vs)
    for vs, _ in parts[1:]:
        for v in vs:
            v.z += (v.z-c[1]) * correction / (WHEEL_R-correction)
    return parts


RIM_PROF = [(17, 317.5), (14, 317.5), (14, 309), (0, 307), (-14, 309), (-14, 317.5), (-17, 317.5),
            (-16.5, 303), (-9, 296), (0, 293.5), (9, 296), (16.5, 303)]


def spokes(c, fl_l, fl_r, fl_rad, count=24):
    parts = []
    for i in range(count):
        ang = 2 * pi * i / count
        left = i % 2 == 0
        lead = radians(58) * (1 if (i // 2) % 2 == 0 else -1)
        y_h = fl_l if left else fl_r
        hub = (c[0] + fl_rad * cos(ang + lead), y_h, c[1] + fl_rad * sin(ang + lead))
        rim = (c[0] + 295.5 * cos(ang), 2.0 if left else -2.0, c[1] + 295.5 * sin(ang))
        parts.append(p_cyl(hub, rim, 0.95, seg=6))
    return parts


def wheel(tag, c, hub_prof, fl_l, fl_r, fl_rad):
    add(f"{tag} Tyre 29x2.4", tire_parts(c), M_RUBBER, C_WHEELS, sharp=35)
    add(f"{tag} Rim", p_yprof(c, RIM_PROF, seg=128, closed=True), M_CARBON, C_WHEELS)
    hub = add(f"{tag} Hub", p_yprof(c, hub_prof, seg=40), M_BLACK, C_WHEELS)
    add(f"{tag} Spokes", spokes(c, fl_l, fl_r, fl_rad), M_MATTE, C_WHEELS)
    add(f"{tag} Valve", p_cyl((c[0], 0, c[1] - 294), (c[0], 0, c[1] - 262), 3.0, 2.2, seg=12), M_BLACK, C_WHEELS)
    return hub


REAR_HUB = [(-74, 9), (-74, 13), (-69, 13), (-69, 18), (-24, 18), (-23, 28.5), (-19, 28.5), (-16, 20),
            (31, 18), (34, 28.5), (37.5, 28.5), (40, 17), (58, 17), (59.5, 24), (63, 24), (65, 13),
            (74, 13), (74, 9)]
FRONT_HUB = [(-55, 9), (-55, 13), (-50, 13), (-37, 15), (-34.5, 26.5), (-31, 26.5), (-28, 16),
             (21, 16), (24, 26.5), (27.5, 26.5), (30, 15), (44, 15), (45.5, 24), (48.5, 24), (50, 13),
             (55, 13), (55, 9)]
rear_hub = wheel("Rear", RAX, REAR_HUB, 35.5, -21, 26.5)
front_hub = wheel("Front", FAX, FRONT_HUB, 25.5, -32.5, 24.5)

# =====================================================================
# BRAKES
# =====================================================================


def rotor(tag, c, y, dia):
    r = dia / 2
    add(f"{tag} Rotor {int(dia)}", [
        p_yprof(c, [(y - 0.9, r), (y + 0.9, r), (y + 0.9, r - 4), (y - 0.9, r - 4)], seg=144, closed=True),
        p_yprof(c, [(y-.9,r-10),(y+.9,r-10),(y+.9,r-15),(y-.9,r-15)], seg=144, closed=True),
        p_yprof(c, [(y - 0.8, 30), (y + 0.8, 30), (y + 0.8, 14), (y - 0.8, 14)], seg=48, closed=True)]
        + [p_extrude([(c[0]+rad*cos(a+b), c[1]+rad*sin(a+b))
                      for rad,b in [(r-11,0),(r-3,.035),(r-3,.077),(r-11,.042)]],
                     y-.9,y+.9) for a in (i*pi/36 for i in range(72))]
        + [p_box((c[0] + (r + 12) / 2 * cos(a + 0.25), y, c[1] + (r + 12) / 2 * sin(a + 0.25)),
                 ((r - 42) / 2 * cos(a), 0, (r - 42) / 2 * sin(a)), (0, 0.8, 0),
                 (-5 * sin(a), 0, 5 * cos(a))) for a in [2 * pi * i / 6 for i in range(6)]],
        M_STEEL, C_BRAKES, sharp=25)


rotor("Front", FAX, 44.5, ROTOR_F)
rotor("Rear", RAX, 58.5, ROTOR_R)
_fc = (FAX[0] - 76 * FWD[0] + 45 * UP[0], FAX[1] - 76 * FWD[1] + 45 * UP[1])
add("Front Caliper", p_extrude(hull_circles([(_fc[0], _fc[1], 14), (_fc[0] + 22 * UP[0], _fc[1] + 22 * UP[1], 13),
                                             (_fc[0] - 24 * UP[0], _fc[1] - 24 * UP[1], 12)]), 31, 58),
    M_ALU, C_BRAKES)
_rc = (RAX[0] + 67, RAX[1] + 57)
add("Rear Caliper", p_extrude(hull_circles([(_rc[0], _rc[1], 14), (_rc[0] + 24, _rc[1] - 14, 12),
                                            (_rc[0] - 20, _rc[1] + 16, 12)]), 45, 72), M_ALU, C_BRAKES)

# =====================================================================
# DRIVETRAIN
# =====================================================================
RING_Y = -CHAINLINE
cogs = []
COG_Y = [-(27.0 + 3.65 * k) for k in range(len(CASSETTE))]
for k, teeth in enumerate(CASSETTE):
    nxt = CASSETTE[k + 1] if k + 1 < len(CASSETTE) else None
    r_in = max(11, pitch_r(teeth) - 10)
    for i in range(8):
        a = i * pi / 4 + .045 * k
        def spoke_point(r, t):
            return (RAX[0] + r*cos(a) - t*sin(a), RAX[1] + r*sin(a) + t*cos(a))
        if r_in > 12:
            cogs.append(p_extrude([spoke_point(10,-3), spoke_point(r_in+2,1),
                                   spoke_point(r_in+2,7), spoke_point(10,3)], COG_Y[k]-1, COG_Y[k]+1))
    cogs.append(p_gear(RAX, COG_Y[k], teeth, 1.9, r_in))
cogs.append(p_ydisc(RAX, COG_Y[-1] - 3, COG_Y[0] + 1, 12.0))
add("Cassette 10-52", cogs, material("Nickel", (.245,.24,.23), metallic=.95, roughness=.26), C_DRIVE, sharp=25)

add("Chainring 34T", p_gear((0, 0), RING_Y, CHAINRING_T, 3.6, 50.0), M_STEEL, C_DRIVE)
add("Power Meter", [
                      p_yprof((0, 0), [(RING_Y - 3, 52), (RING_Y + 3, 52), (RING_Y + 5, 24), (RING_Y - 5, 24)],
                              seg=48, closed=True)], M_BLACK, C_DRIVE, sharp=25)
add("BB Cups and Spindle", [p_ydisc((0, 0), -46, -36.5, 22), p_ydisc((0, 0), 36.5, 46, 22),
                            p_ydisc((0, 0), -84, 84, 14.5)], M_BLACK, C_DRIVE)
_ca = radians(-4.0)
for sg, side in ((-1, "R"), (1, "L")):
    d = (cos(_ca) * (1 if sg < 0 else -1), sin(_ca) * (1 if sg < 0 else -1))
    add(f"Crank Arm {side}", [
        p_tube([(0, sg * 73, 0, 20, 9), (d[0] * 55, sg * 75, d[1] * 55, 16, 7.5),
                (d[0] * 140, sg * 78, d[1] * 140, 13.5, 6.5), (d[0]*CRANK, sg*79, d[1]*CRANK, 13, 6.5),
                (d[0]*(CRANK+10), sg*79, d[1]*(CRANK+10), 9, 6),
                (d[0]*(CRANK+13), sg*79, d[1]*(CRANK+13), 3, 5)],
               exp=3.0, sub=4),
        p_ydisc((0, 0), sg * 62, sg * 84, 21)], M_BLACK, C_DRIVE)
    pedal = (d[0] * CRANK, d[1] * CRANK)
    add(f"Pedal Thread {side}", p_ydisc(pedal, sg*71, sg*86.5, 8), M_STEEL, C_DRIVE)
    add(f"Pedal socket {side}", p_ydisc(pedal, sg*86.5, sg*86.8, 6.2), M_DARK, C_DRIVE)

CHAIN_COG = 6       # 21T: close to a straight chainline
_cog_y = COG_Y[CHAIN_COG]
PULLEY_U = (RAX[0] + 60, RAX[1] - 110)
PULLEY_L = (RAX[0] - 15, RAX[1] - 177)
chain_pts = belt([(0, 0, pitch_r(CHAINRING_T), -1, RING_Y),
                  (*PULLEY_L, pitch_r(14), -1, _cog_y),
                  (*PULLEY_U, pitch_r(12), 1, _cog_y),
                  (*RAX, pitch_r(CASSETTE[CHAIN_COG]), -1, _cog_y)])
# Equally spaced pins around the full return path. Use an even link count
# so outer and inner plates alternate through the closing link.
path = list(map(Vector, chain_pts))
dist = [0.]
for a, b in zip(path, path[1:]):
    dist.append(dist[-1] + (b-a).length)
count = 2 * round(dist[-1] / 25.4)
pins = []
j = 0
for i in range(count):
    d = dist[-1] * i / count
    while dist[j+1] < d:
        j += 1
    pins.append(path[j].lerp(path[j+1], (d-dist[j])/(dist[j+1]-dist[j])))
plates, rollers, rivets = [], [], []
for i, a in enumerate(pins):
    b = pins[(i+1) % count]
    axis = Vector((0, 1, 0))
    rollers.append(p_cyl(a-axis*1.7, a+axis*1.7, 3.75, seg=12))
    rivets.append(p_cyl(a-axis*3, a+axis*3, 1.85, seg=12))
    for sg in (-1, 1):
        edge = axis * sg * (2.48 if i%2 else 1.76)
        plates.append(p_tube([tuple(a+(a-b).normalized()*3+edge)+(3.6,.36),
                              tuple(a.lerp(b,.5)+edge)+(2.7,.36),
                              tuple(b+(b-a).normalized()*3+edge)+(3.6,.36)],
                             exp=4, sub=2, seg=8))
add("Chain", plates, M_STEEL, C_DRIVE)
add("Chain rollers", rollers, M_GUN, C_DRIVE)
add("Chain rivets", rivets, M_BLACK, C_DRIVE)

add("Derailleur", [
    p_gear(PULLEY_U, _cog_y, 12, 2.2, 5), p_gear(PULLEY_L, _cog_y, 14, 2.2, 5),
    p_extrude(hull_circles([(*PULLEY_U, 11), (*PULLEY_L, 13)]), _cog_y - 9, _cog_y - 6.5),
    p_extrude(hull_circles([(*PULLEY_U, 11), (*PULLEY_L, 13)]), _cog_y + 6.5, _cog_y + 8.5),
    p_extrude(hull_circles([(RAX[0], RAX[1], 17), (RAX[0] + 20, RAX[1] - 46, 19)]), -101, -84),
    p_extrude(hull_circles([(RAX[0] + 20, RAX[1] - 46, 17), (PULLEY_U[0], PULLEY_U[1], 13)]), -86, _cog_y - 9),
], M_BLACK, C_DRIVE, sharp=25)

# =====================================================================
# COCKPIT, SEATPOST, SADDLE
# =====================================================================
S0 = along(HT_TOP, UP, 17)                      # headset cover + 10 mm spacer
STEM_C = along(S0, UP, 20)
_sang = radians(90 - HEAD_ANGLE - 6)            # -6 degree stem
STEM_DIR = (cos(_sang), sin(_sang))
BAR_C = along(STEM_C, STEM_DIR, STEM)
add("Headset and Spacers", [p_cyl(v3(HT_TOP), v3(along(HT_TOP, UP, 7)), HT_R_TOP, 18.5),
                            p_cyl(v3(along(HT_TOP, UP, 7)), v3(S0), 18.0),
                            p_cyl(v3(HT_BOT), v3(along(HT_BOT, UP, -0.5)), HT_R_BOT)], M_BLACK, C_COCKPIT)
add("Stem 60mm", [p_cyl(v3(S0), v3(along(S0, UP, 40)), 20.0),
                  p_cyl(v3(along(S0, UP, 40)), v3(along(S0, UP, 43)), 17.0, 15.0),
                  p_tube([st2(*STEM_C, 17, 17), st2(*along(STEM_C, STEM_DIR, STEM * 0.5), 15, 16),
                          st2(*BAR_C, 17, 19)], sub=4, exp=2.6),
                  p_ydisc(BAR_C, -23, 23, 22)], M_BLACK, C_COCKPIT)


def bar_pt(y):
    o = max(0.0, abs(y) - 50.0)
    return (BAR_C[0] - tan(radians(9)) * o, y, BAR_C[1] + 7.0 * min(o / 130, 1.0))


_half = BAR_WIDTH / 2
_bar = []
for y in (-_half, -300, -200, -120, -50, 0, 50, 120, 200, 300, _half):
    r = 15.9 if abs(y) <= 50 else (11.1 if abs(y) >= 120 else 13.0)
    _bar.append(bar_pt(y) + (r, r))
add("Handlebar 760mm", p_tube(_bar, ref=(1, 0, 0), sub=6, seg=24), M_CARBON, C_COCKPIT)
grips, levers = [], []
for sg in (1, -1):
    grips.append(p_tube([bar_pt(sg * (_half - 132)) + (16, 16), bar_pt(sg * (_half + 1)) + (16, 16)],
                        ref=(1, 0, 0), sub=1, seg=24))
    b0, b1 = bar_pt(sg * (_half - 160)), bar_pt(sg * (_half - 60))
    levers.append(p_ydisc((b0[0], b0[2]), b0[1] - 7, b0[1] + 7, 16))
    levers.append(p_tube([(b0[0] + 22, b0[1], b0[2] - 12, 9, 11), (b0[0] + 30, b0[1] + sg * 22, b0[2] - 14, 7, 9)],
                         ref=(1, 0, 0), sub=1, seg=16))
    levers.append(p_tube([(b0[0] + 34, b0[1] + sg * 10, b0[2] - 16, 5, 4),
                          (b0[0] + 52, b0[1] + sg * 55, b0[2] - 20, 5, 3.5),
                          (b1[0] + 48, b1[1], b1[2] - 22, 4.5, 3)], ref=(1, 0, 0), sub=4, seg=12))
add("Grips", grips, M_GRIP, C_COCKPIT)
add("Brake Levers", levers, M_ALU, C_COCKPIT)

SADDLE_K = along(ST_TOP, ST_UP, 282)            # saddle clamp centre (rider adjustable)
add("Dropper Post", [p_cyl(v3(ST_TOP), v3(along(ST_TOP, ST_UP, 82)), 15.8),
                     p_cyl(v3(along(ST_TOP, ST_UP, 82)), v3(along(ST_TOP, ST_UP, 106)), 18.5)], M_BLACK, C_COCKPIT)
add("Saddle Clamp", [p_cyl(v3(along(SADDLE_K, ST_UP, -26)), v3(along(SADDLE_K, ST_UP, -6)), 15),
                     p_ydisc(SADDLE_K, -24, 24, 11)], M_BLACK, C_COCKPIT)
add("Dropper Stanchion", p_cyl(v3(along(ST_TOP, ST_UP, 106)), v3(along(SADDLE_K, ST_UP, -26)), 12.5),
    M_STANCHION, C_COCKPIT)
kx, kz = SADDLE_K
zs = kz + 36
add("Saddle", p_tube([(kx - 131, 0, zs + 5, 4, 30), (kx - 112, 0, zs + 4, 10, 65), (kx - 62, 0, zs - 2, 14, 71),
                      (kx - 5, 0, zs - 5, 15, 50), (kx + 55, 0, zs - 1, 8, 27), (kx + 112, 0, zs - 1, 8, 21),
                      (kx + 135, 0, zs - 4, 4, 10)], exp=2.6, seg=32, sub=6), M_RUBBER, C_COCKPIT)
add("Saddle Rails", [p_tube([(kx - 78, sg * 30, zs - 8, 3.5, 3.5), (kx - 45, sg * 22, kz, 3.5, 3.5),
                             (kx + 35, sg * 22, kz, 3.5, 3.5), (kx + 82, sg * 9, zs - 7, 3.5, 3.5)],
                            sub=5, seg=10) for sg in (1, -1)], M_STEEL, C_COCKPIT)

# =====================================================================
# Component graphics and hardware. All lettering is generated locally.
for tag, c in (("Rear", RAX), ("Front", FAX)):
    for sg in (-1, 1):
        def sidewall(u, w, depth):
            r = RC_T + w
            a = angle + sg*u/RC_T
            y = sqrt(TIRE_R**2 - w**2) + .45
            return (c[0]+r*cos(a), sg*y, c[1]+r*sin(a))

        for body, angle, width, height, ink in (
                ("GRAVEL" if gravel else "MAXXIS", -pi/2, 166, 15, M_YELLOW),
                ("TUBELESS" if gravel else "REKON RACE", pi/2 - sg*.23, 157, 13, M_INK),
                (f"700 x {TIRE_W} C" if gravel else "29 x 2.40    EXO    TR", pi/2 + sg*.32, 132, 8, M_INK)):
            lettering(f"{tag} {body} {sg}", body, width, height, sidewall, M_MATTE if solo else ink, C_WHEELS)
    add(tag + " rim valve patch", [p_box((c[0], sg*16.9, c[1]-309), (15,0,0),
                                          (0,.36,0), (0,0,7)) for sg in (-1,1)], M_RED, C_WHEELS)

for sg in (-1, 1):
    def fork_print(u, w, depth):
        s = 323 - sg*u
        r = 22.5 - (s-180)/(FORK_LEN-220)
        return fp3(s, LEG_F+w, sg*(LEG_Y+sqrt(r*r-w*w)+.35))

    lettering(f"SID graphic {sg}", "SID", 161, 32, fork_print, M_INK, C_FORK)
    for offset, body in ((207, "ROCK"), (220, "SHOX")):
        lettering(f"{body} {sg}", body, 34, 11,
                  lambda u,w,d: fp3(offset-w, LEG_F-sg*u, sg*(LEG_Y+sqrt(22.5**2-u*u)+.4)),
                  M_INK, C_FORK)
    add(f"Wiper and air cap {sg}", [
        p_rev(fp3(0, LEG_F, sg*LEG_Y), _ax, [(151,18),(152,21),(156,23),(161,23)]),
        p_cyl(fp3(-3, LEG_F, sg*LEG_Y), fp3(5, LEG_F, sg*LEG_Y), 15, seg=12)], M_GUN, C_FORK)
    end = Vector(bar_pt(sg*_half))
    axis = (end-Vector(bar_pt(sg*(_half-10)))).normalized()
    add(f"Bar plug {sg}", p_cyl(end, end+axis*3, 14.5, 13), M_BLACK, C_COCKPIT)
    add(f"Plug inset {sg}", p_cyl(end+axis*3, end+axis*3.4, 7), M_YELLOW, C_COCKPIT)
    add(f"Lever clamp {sg}", p_cyl(bar_pt(sg*235), bar_pt(sg*248), 14), M_BLACK, C_COCKPIT)
    # Hydraulic housings run from the lever bodies to fork guide and frame port.
    x, y, z = bar_pt(sg*220)
    hose = [(x+26,y,z-14),(x+65,sg*168,z-32),(550+dx,sg*84,586+dz)]
    if sg > 0:
        hose += [(547+dx,60,510),fp3(125,46,65),fp3(173,41,68),
                 fp3(242,-5,82),fp3(410,-11,78),(_fc[0]+10,49,_fc[1]+14)]
    else:
        hose += [(518+dx,-43,549),(463+dx,-24,533)]
    add(f"Brake hose {sg}", p_tube([p+(2.55,2.55) for p in hose], seg=10, sub=8), M_RUBBER, C_BRAKES)

add("Caliper mounts", [
    p_cyl(v3(_fc,54),fp3(FORK_LEN-38,LEG_F,61),10),
    p_cyl(v3(_rc,65),(-337,69,34),10)], M_BLACK, C_BRAKES)
add("Rear brake hose", p_tube([(-280,70,36,2.5,2.5),(-326,73,56,2.5,2.5),
                               (_rc[0]+10,63,_rc[1],2.5,2.5)],seg=10), M_RUBBER, C_BRAKES)
add("Sag indicator", p_cyl(fp3(148,LEG_F,-65),fp3(151,LEG_F,-65),18.4), M_RED,C_FORK)
add("Shock seals", [p_rev(v3(SHOCK_FRONT), _sdir, [(a,r),(a+3,r)]) for a,r in
                    [(24,28),(32,28),(96,28),(110,18.7),(143,18.8)]], M_BLACK,C_SUS)
add("Shock travel ring", p_rev(v3(SHOCK_FRONT), _sdir, [(116,19),(118,19)]), M_RED,C_SUS)
for sg in (-1,1):
    def shock_print(u,w,depth):
        p = along(SHOCK_FRONT, SHOCK_DIR, -61-sg*u)
        return v3(along(p, (-SHOCK_DIR[1],SHOCK_DIR[0]), w), sg*(sqrt(27.5**2-w*w)+.3))
    lettering(f"SIDLuxe {sg}", "SIDLUXE", 60, 11, shock_print, M_INK, C_SUS)


def housing(name, a, b, radius, width, coll):
    # Rounded rectangular electronic housings with a separate end cap.
    def station(t, scale):
        return tuple(Vector(a).lerp(Vector(b),t)) + (radius*scale,width*scale)
    add(name, p_tube([station(0,.72),station(.12,1),station(.88,1),station(1,.72)],
                     exp=4, sub=3), M_BLACK, coll)
    add(name+" cover", p_tube([station(.76,1.04),station(.87,1.03)],exp=4), M_GUN,coll)


housing("Flight Attendant damper",fp3(9,-5,-65),fp3(56,-24,-65),16,19,C_FORK)
housing("Flight Attendant shock", (116,0,322),(172,0,365),16,19,C_SUS)
housing("Reverb AXS", v3(along(ST_TOP,ST_UP,94)),(-74,0,505+SEAT_TUBE-405),15,18,C_COCKPIT)
housing("AXS battery",(-468,-94,13),(-433,-94,-31),16,14,C_DRIVE)
housing("AXS controller",bar_pt(-206),(463+dx,-214,596+dz),12,14,C_COCKPIT)
housing("Chain guide",(-38,-55,76),(0,-55,84),8,9,C_DRIVE)

# Counterbores, socket heads and captive pivot washers.
for group, hardware, coll in [
        ("Link", [(LINK_FRAME,29.5,8),(LINK_STAY,43,8),(MAIN_PIVOT,48,10),
                  (SHOCK_FRONT,19.5,5),(SHOCK_REAR,29.5,6)], C_SUS),
        ("Axle", [(FAX,72,10),(RAX,85,10)], C_WHEELS),
        ("Crank", [((0,0),84,15)], C_DRIVE),
        ("Cage", [(PULLEY_U,abs(_cog_y)+9,7),(PULLEY_L,abs(_cog_y)+9,7),
                  (RAX,101,12),((RAX[0]+20,RAX[1]-46),101,8)], C_DRIVE)]:
    signs = [-1] if group == "Cage" else [-1,1]
    add(group+" washers", [p_yprof(p,[(sg*y,r),(sg*(y+1),r),(sg*(y+2),r*.8),
                                      (sg*(y+2),r*.6),(sg*y,r*.6)],closed=True)
                           for p,y,r in hardware for sg in signs],M_GUN,coll)
    add(group+" sockets", [p_ydisc(p,sg*y,sg*(y+1.7),r*.53,seg=6)
                           for p,y,r in hardware for sg in signs],M_DARK,coll)

add("Chainstay armour", p_tube([(-102,-50,32,13,10),(-142,-57,30,17,11),
                                 (-285,-69,31,14,11),(-364,-73,32,11,10)],exp=3.5), M_RUBBER,C_REAR)
add("Protector ribs", [p_box((-124-18*i,-54-1.5*i,50), (2,0,0),(0,10,0),(2,0,4))
                       for i in range(13)], M_RUBBER,C_REAR)
add("Bash guard", p_tube([(34,0,-26,4,24),(99,0,-9,5,26),(139,0,17,4,25),
                            (166,0,50,3,19)],exp=3), M_RUBBER,C_FRAME)
lettering("XX crank mark","XX",29,12,lambda u,w,d:(36+u,-83, w-2),M_INK,C_DRIVE)

# STAGE

M_FLOOR = material("Floor", (0.72, 0.72, 0.72), roughness=0.55)
bpy.ops.mesh.primitive_plane_add(size=200)
floor = bpy.context.object
floor.name = "Floor"
floor.data.materials.append(M_FLOOR)
for c in list(floor.users_collection):
    c.objects.unlink(floor)
C_STAGE.objects.link(floor)

CENTER = Vector(((RAX[0] + FAX[0]) / 2 * S, 0, 0.52))


def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat("-Z", "Y").to_euler()


def light(name, loc, energy, size, color=(1, 1, 1)):
    data = bpy.data.lights.new(name, "AREA")
    data.energy, data.size, data.color = energy, size, color
    ob = bpy.data.objects.new(name, data)
    C_STAGE.objects.link(ob)
    ob.location = loc
    aim(ob, CENTER)


light("Key", (2.2, -3.2, 3.2), 420, 3.0, (1.0, 0.97, 0.92))
light("Fill", (-2.8, -2.6, 1.6), 110, 4.0, (0.85, 0.92, 1.0))
light("Rim", (-1.0, 3.2, 2.6), 260, 3.0)
light("Top", (0.2, 0.0, 3.6), 110, 4.0)

world = bpy.data.worlds.new("World")
try:
    world.use_nodes = True
except Exception:
    pass
bg = next((n for n in world.node_tree.nodes if n.type == "BACKGROUND"), None)
if bg:
    bg.inputs["Color"].default_value = (0.64, 0.66, 0.71, 1.0)
    bg.inputs["Strength"].default_value = 0.45
scene.world = world


def camera(name, loc, ortho=None, lens=60):
    data = bpy.data.cameras.new(name)
    if ortho:
        data.type = "ORTHO"
        data.ortho_scale = ortho
    else:
        data.lens = lens
    ob = bpy.data.objects.new(name, data)
    C_STAGE.objects.link(ob)
    ob.location = loc
    aim(ob, CENTER)
    return ob


cam_side = camera("Camera Side (ortho)", (CENTER.x, -6.0, CENTER.z), ortho=2.15)
cam_hero = camera("Camera Hero", (2.55, -3.1, 1.25), lens=58)
aim(cam_hero, CENTER - Vector((0, 0, .04)))
scene.camera = cam_hero

scene.render.engine = 'CYCLES'
scene.view_settings.look = "AgX - Medium High Contrast"
scene.cycles.samples = 32
scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = 2160, 1215
scene.render.resolution_percentage = 100
# Light the background independently of the glossy parts.
nodes, links = world.node_tree.nodes, world.node_tree.links
ray = nodes.new("ShaderNodeLightPath")
mix = nodes.new("ShaderNodeMixRGB")
mix.inputs[1].default_value = (.15, .16, .18, 1)
mix.inputs[2].default_value = (2.5, 2.5, 2.5, 1)
links.new(ray.outputs["Is Camera Ray"], mix.inputs[0])
links.new(mix.outputs[0], bg.inputs["Color"])
bg.inputs["Strength"].default_value = 1
light("Strip", (-.35, -1.2, 2.4), 75, 2.8)
strip = bpy.data.lights["Strip"]
strip.shape, strip.size_y = 'RECTANGLE', .13

for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type == "VIEW_3D":
            for space in area.spaces:
                if space.type == "VIEW_3D":
                    try:
                        space.shading.type = "MATERIAL"
                        space.region_3d.view_location = CENTER
                        space.region_3d.view_rotation = cam_hero.rotation_euler.to_quaternion()
                        space.region_3d.view_distance = 2.85
                        space.overlay.show_overlays = False
                        space.clip_start, space.clip_end = 0.01, 100
                    except Exception:
                        pass

# =====================================================================
if gravel:
    import runpy
    gravel_parts = runpy.run_path(str(HERE.parent/'gravel.py'), init_globals=globals())
    top_tube = gravel_parts['top_tube']
    down_tube = gravel_parts['down_tube']
    _gd, _gn = gravel_parts['_gd'], gravel_parts['_gn']
    M_FRAME = gravel_parts["paint"]

# VERIFY: measure the built meshes against the published chart
# =====================================================================


def world_pts(ob):
    return [ob.matrix_world @ v.co for v in ob.data.vertices]


def centre(pts):
    return sum(pts, Vector()) / len(pts)


def bbox_centre(ob):
    p = world_pts(ob)
    return Vector(((min(v.x for v in p) + max(v.x for v in p)) / 2, 0,
                   (min(v.z for v in p) + max(v.z for v in p)) / 2))


bb = bbox_centre(bb_shell)
ra, fa = bbox_centre(rear_hub), bbox_centre(front_hub)
hp = world_pts(head_tube)
ht_top, ht_bot = centre(hp[:48]), centre(hp[48:96])
st_top = centre(world_pts(seat_collar)[32:64])
ground = min(v.z for o in bpy.data.objects if o.type == "MESH" and o.name.endswith("Tyre 29x2.4") for v in world_pts(o))
tt = world_pts(top_tube)
so_x = bb.x + STANDOVER_X * S
standover = max(v.z for v in tt if abs(v.x - so_x) < 0.004) - ground
mm = 1000.0
axis = ht_top - ht_bot
seat_dir = Vector((ST_UP[0], 0, ST_UP[1]))
k = (ht_top.z - st_top.z) / seat_dir.z
seat_at_stack = st_top + seat_dir * k
rows = [
    ("Reach", REACH, (ht_top.x - bb.x) * mm, "mm"),
    ("Stack", STACK, (ht_top.z - bb.z) * mm, "mm"),
    ("Head tube angle", HEAD_ANGLE, degrees(atan2(axis.z, -axis.x)), "deg"),
    ("Head tube length", HEAD_TUBE, axis.length * mm, "mm"),
    ("Seat tube angle (effective)", SEAT_ANGLE, degrees(atan2(seat_at_stack.z - bb.z, bb.x - seat_at_stack.x)), "deg"),
    ("Seat tube length", SEAT_TUBE, (st_top - bb).length * mm, "mm"),
    ("Rear center", REAR_CENTER, (ra - bb).length * mm, "mm"),
    ("Wheelbase", WHEELBASE, (fa.x - ra.x) * mm, "mm"),
    ("BB height", BB_HEIGHT, (bb.z - ground) * mm, "mm"),
    ("BB drop", BB_DROP, (ra.z - bb.z) * mm, "mm"),
    ("Standover", STANDOVER, standover * mm, "mm"),
]
print("\nGEOMETRY CHECK - published vs measured on the model")
for name, pub, got, unit in rows:
    assert abs(got - pub) < .1, f"{name} out of tolerance: {got}"
    print(f"  {name:<30}{pub:>9.1f}{got:>10.2f} {unit}   diff {got - pub:+.2f}")
print(f"  derived: fork length {FORK_LEN:.1f} mm, fork offset {FORK_OFFSET:.1f} mm, "
      f"horizontal front centre {FAX[0]:.1f} mm, tyre OD {2 * WHEEL_R:.0f} mm, "
      f"seat tube top {ST_TOP[0]:.1f},{ST_TOP[1]:.1f}, effective top tube {REACH + STACK / tan(radians(SEAT_ANGLE)):.1f} mm")


# Unite the tube intersections into a continuous carbon shell. Keep the
# dimensioned construction meshes available for inspection and editing.
guides = collection("Frame construction (hidden)")
guides.hide_render = guides.hide_viewport = True
bm = bmesh.new()
for obj in list(C_FRAME.objects):
    if obj.active_material == M_FRAME:
        bm.from_mesh(obj.data)
        guides.objects.link(obj)
        C_FRAME.objects.unlink(obj)
shell = bpy.data.meshes.new("Moulded carbon")
bm.to_mesh(shell)
bm.free()
shell.materials.append(M_FRAME)
frame = bpy.data.objects.new("Blur CC front triangle", shell)
C_FRAME.objects.link(frame)
remesh = frame.modifiers.new("Blend tube junctions", 'REMESH')
remesh.mode = 'VOXEL'
remesh.voxel_size = .0015
remesh.use_smooth_shade = True
smooth = frame.modifiers.new("Carbon fillets", 'SMOOTH')
smooth.factor, smooth.iterations = .75, 12

# Check the evaluated shell as well as the dimensioned guide tubes.
bpy.context.view_layer.update()
skin = frame.evaluated_get(bpy.context.evaluated_depsgraph_get())
height = max(v.co.z - _m * (v.co.x - so_x) for v in skin.data.vertices
             if abs(v.co.x - so_x) < .002) * mm
print(f"  Finished shell standover: {height:.2f} mm")
assert abs(height - STANDOVER) < 1.0
print(f"  objects: {len(bpy.data.objects)}")
out = HERE / "santa_cruz_blur_M.blend"
scene.render.image_settings.file_format = "PNG"
bpy.ops.wm.save_as_mainfile(filepath=str(out))
print("saved", out)

if RENDER_DIR:
    RENDER_DIR.mkdir(parents=True, exist_ok=True)
    for cam, fname in ((cam_side, "blur_side.png"), (cam_hero, "blur_hero.png")):
        scene.camera = cam
        scene.render.filepath = str(RENDER_DIR / fname)
        bpy.ops.render.render(write_still=True)
        print("rendered", scene.render.filepath)
