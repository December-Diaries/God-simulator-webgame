"""
Small Gods — The Kindly Watcher (hero idol)
===========================================
Procedurally sculpts the village idol in Blender and exports it as GLB for the
three.js scene. The GLB carries geometry only, split into three named objects:

    IdolStone   plinth, robe, sleeves, hands, hood, face, halo, bowl, offering bowls
    IdolEmber   the ember in the cupped bowl + four small offering embers
    IdolRunes   gold rune inlays on the plinth band and the halo

All PBR shading (triplanar stone, moss, molten ember, glowing runes) is done in
three.js, so the Blender materials are just placeholders with the right names.

Run inside Blender:  exec(open("tools/blender/build_idol.py").read())
"""

import bpy
import bmesh
import math
import random
from mathutils import Vector, Matrix, noise

random.seed(11)
TAU = math.tau

import os
import tempfile

OUT_DIR = os.path.join(tempfile.gettempdir(), "smallgods_idol")
os.makedirs(OUT_DIR, exist_ok=True)
OUT_GLB = os.path.join(OUT_DIR, "idol.glb")
OUT_BLEND = os.path.join(OUT_DIR, "idol.blend")
OUT_PREVIEW = os.path.join(OUT_DIR, "idol_preview.png")

# --------------------------------------------------------------------------- #
#  Scene helpers
# --------------------------------------------------------------------------- #

def build_in_fresh_scene(scene_name="IdolBuild"):
    """Run in a throw-away scene so the user's open file is left untouched."""
    win = bpy.context.window
    prev_scene = win.scene
    scene = bpy.data.scenes.new(scene_name)
    win.scene = scene
    return win, prev_scene, scene


def cleanup_scene(win, prev_scene, scene):
    for ob in list(scene.objects):
        data = ob.data
        bpy.data.objects.remove(ob, do_unlink=True)
        if data and data.users == 0:
            if isinstance(data, bpy.types.Mesh):
                bpy.data.meshes.remove(data)
            elif isinstance(data, bpy.types.Camera):
                bpy.data.cameras.remove(data)
            elif isinstance(data, bpy.types.Light):
                bpy.data.lights.remove(data)
    bpy.data.scenes.remove(scene)
    win.scene = prev_scene


def make_material(name, base, rough=0.85, metallic=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*base, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metallic
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    mat.diffuse_color = (*base, 1.0)
    return mat


def obj_from_pydata(name, verts, faces, mat, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    for p in me.polygons:
        p.use_smooth = smooth
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    me.materials.append(mat)
    return ob


def sample_catmull(ctrl, samples, closed=False):
    """Uniform Catmull-Rom through control points (tuples of any dimension)."""
    pts = [Vector(p) if not isinstance(p, Vector) else p for p in ctrl]
    n = len(pts) - 1
    out = []
    for i in range(samples):
        t = i / (samples - 1) * n
        k = min(int(t), n - 1)
        f = t - k
        p0 = pts[max(k - 1, 0)]
        p1 = pts[k]
        p2 = pts[k + 1]
        p3 = pts[min(k + 2, n)]
        f2, f3 = f * f, f * f * f
        out.append(0.5 * ((2 * p1) + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f2
                          + (-p0 + 3 * p1 - 3 * p2 + p3) * f3))
    return out


def n3(x, y, z):
    return noise.noise(Vector((x, y, z)))


# --------------------------------------------------------------------------- #
#  Primitive builders
# --------------------------------------------------------------------------- #

def lathe(name, rings, seg, mat, mod=None, cap_bottom=True, cap_top=True, origin=(0.0, 0.0, 0.0)):
    """Surface of revolution around Z. rings: [(r, z), ...] bottom to top (r > 0).
    mod(theta, z, r, ring_index) -> (r_multiplier, dx, dy)."""
    ox, oy, oz = origin
    verts, faces = [], []
    for ri, (r, z) in enumerate(rings):
        for j in range(seg):
            th = TAU * j / seg
            rm, dx, dy = (1.0, 0.0, 0.0) if mod is None else mod(th, z, r, ri)
            rr = r * rm
            verts.append((ox + dx + rr * math.cos(th), oy + dy + rr * math.sin(th), oz + z))
    nr = len(rings)
    for i in range(nr - 1):
        for j in range(seg):
            a = i * seg + j
            b = i * seg + (j + 1) % seg
            c = (i + 1) * seg + (j + 1) % seg
            d = (i + 1) * seg + j
            faces.append((a, b, c, d))
    if cap_bottom:
        ci = len(verts)
        verts.append((ox, oy, oz + rings[0][1]))
        for j in range(seg):
            faces.append((ci, (j + 1) % seg, j))
    if cap_top:
        ci = len(verts)
        base = (nr - 1) * seg
        verts.append((ox, oy, oz + rings[-1][1]))
        for j in range(seg):
            faces.append((ci, base + j, base + (j + 1) % seg))
    return obj_from_pydata(name, verts, faces, mat)


def rounded_tier(name, r, z0, z1, bev, mat, seg=128, wobble=0.02, seed=0.0):
    """A stone plinth step: cylinder with rounded edges, gently weathered."""
    rings = []
    # bottom bevel (arc from underside to wall)
    steps = 5
    for i in range(steps + 1):
        a = (math.pi / 2) * i / steps
        rings.append((r - bev + bev * math.sin(a), z0 + bev * (1 - math.cos(a))))
    # straight wall (add a mid ring so the wall can bow very slightly)
    rings.append((r, (z0 + z1) * 0.5))
    # top bevel
    for i in range(steps + 1):
        a = (math.pi / 2) * i / steps
        rings.append((r - bev + bev * math.cos(a), z1 - bev + bev * math.sin(a)))

    def mod(th, z, rr, ri):
        wob = n3(math.cos(th) * 2.3 + seed, math.sin(th) * 2.3, z * 2.6 + seed * 1.7)
        chip = max(0.0, n3(math.cos(th) * 7.0 + seed, math.sin(th) * 7.0, 0.3)) ** 2
        return 1.0 + wobble * wob + 0.03 * chip, 0.0, 0.0

    return lathe(name, rings, seg, mat, mod=mod)


def ellipsoid(name, center, radii, mat, rot=(0.0, 0.0, 0.0), seg=48, rings=28, lump=0.0):
    """UV ellipsoid with optional gentle stone lumpiness."""
    cx, cy, cz = center
    rx, ry, rz = radii
    rotm = (Matrix.Rotation(rot[2], 3, "Z") @ Matrix.Rotation(rot[1], 3, "Y")
            @ Matrix.Rotation(rot[0], 3, "X"))
    verts, faces = [], []
    verts.append((cx, cy, cz - rz))
    for i in range(1, rings):
        phi = math.pi * i / rings
        for j in range(seg):
            th = TAU * j / seg
            x = math.sin(phi) * math.cos(th)
            y = math.sin(phi) * math.sin(th)
            z = -math.cos(phi)
            if lump:
                k = 1.0 + lump * n3(x * 2.1 + cx, y * 2.1 + cy, z * 2.1 + cz)
                x, y, z = x * k, y * k, z * k
            p = rotm @ Vector((x * rx, y * ry, z * rz))
            verts.append((cx + p.x, cy + p.y, cz + p.z))
    verts.append((cx, cy, cz + rz))
    nr = rings - 1
    for j in range(seg):
        faces.append((0, 1 + (j + 1) % seg, 1 + j))
    for i in range(nr - 1):
        for j in range(seg):
            a = 1 + i * seg + j
            b = 1 + i * seg + (j + 1) % seg
            c = 1 + (i + 1) * seg + (j + 1) % seg
            d = 1 + (i + 1) * seg + j
            faces.append((a, b, c, d))
    top = len(verts) - 1
    base = 1 + (nr - 1) * seg
    for j in range(seg):
        faces.append((top, base + j, base + (j + 1) % seg))
    return obj_from_pydata(name, verts, faces, mat)


def torus(name, center, major, minor, mat, rot=(0.0, 0.0, 0.0), scale=(1.0, 1.0, 1.0),
          major_seg=128, minor_seg=20):
    cx, cy, cz = center
    rotm = (Matrix.Rotation(rot[2], 3, "Z") @ Matrix.Rotation(rot[1], 3, "Y")
            @ Matrix.Rotation(rot[0], 3, "X"))
    verts, faces = [], []
    for i in range(major_seg):
        u = TAU * i / major_seg
        for j in range(minor_seg):
            v = TAU * j / minor_seg
            x = (major + minor * math.cos(v)) * math.cos(u)
            y = (major + minor * math.cos(v)) * math.sin(u)
            z = minor * math.sin(v)
            p = rotm @ Vector((x * scale[0], y * scale[1], z * scale[2]))
            verts.append((cx + p.x, cy + p.y, cz + p.z))
    for i in range(major_seg):
        for j in range(minor_seg):
            a = i * minor_seg + j
            b = ((i + 1) % major_seg) * minor_seg + j
            c = ((i + 1) % major_seg) * minor_seg + (j + 1) % minor_seg
            d = i * minor_seg + (j + 1) % minor_seg
            faces.append((a, b, c, d))
    return obj_from_pydata(name, verts, faces, mat)


def tube(name, ctrl_pts, ctrl_radii, mat, samples=56, ring=28, ripple=0.0, ripple_n=5, flatten=1.0):
    """Swept tube along a Catmull-Rom path with parallel-transport frames."""
    centers = sample_catmull([Vector(p) for p in ctrl_pts], samples)
    rparam = sample_catmull([(r, 0.0, 0.0, 0.0) for r in ctrl_radii], samples) if False else None
    # radii: smooth interpolation
    radii = []
    n = len(ctrl_radii) - 1
    for i in range(samples):
        t = i / (samples - 1) * n
        k = min(int(t), n - 1)
        f = t - k
        f = f * f * (3 - 2 * f)
        radii.append(ctrl_radii[k] * (1 - f) + ctrl_radii[k + 1] * f)

    tangents = []
    for i in range(samples):
        if i == 0:
            t = centers[1] - centers[0]
        elif i == samples - 1:
            t = centers[-1] - centers[-2]
        else:
            t = centers[i + 1] - centers[i - 1]
        tangents.append(t.normalized())

    # initial normal perpendicular to tangent
    t0 = tangents[0]
    ref = Vector((0.0, 0.0, 1.0)) if abs(t0.z) < 0.85 else Vector((1.0, 0.0, 0.0))
    nrm = (ref - t0 * ref.dot(t0)).normalized()
    normals = [nrm]
    for i in range(1, samples):
        prev_t, cur_t = tangents[i - 1], tangents[i]
        axis = prev_t.cross(cur_t)
        if axis.length > 1e-8:
            ang = prev_t.angle(cur_t)
            q = Matrix.Rotation(ang, 3, axis.normalized())
            nrm = (q @ nrm)
        nrm = (nrm - cur_t * nrm.dot(cur_t)).normalized()
        normals.append(nrm)

    verts, faces = [], []
    for i in range(samples):
        c, t, N = centers[i], tangents[i], normals[i]
        B = t.cross(N).normalized()
        for j in range(ring):
            a = TAU * j / ring
            rr = radii[i] * (1.0 + ripple * math.sin(ripple_n * a + i * 0.35))
            p = c + (math.cos(a) * N + math.sin(a) * B * flatten) * rr
            verts.append((p.x, p.y, p.z))
    for i in range(samples - 1):
        for j in range(ring):
            a = i * ring + j
            b = i * ring + (j + 1) % ring
            c = (i + 1) * ring + (j + 1) % ring
            d = (i + 1) * ring + j
            faces.append((a, b, c, d))
    # end caps
    c0 = len(verts)
    verts.append(tuple(centers[0]))
    for j in range(ring):
        faces.append((c0, (j + 1) % ring, j))
    c1 = len(verts)
    base = (samples - 1) * ring
    verts.append(tuple(centers[-1]))
    for j in range(ring):
        faces.append((c1, base + j, base + (j + 1) % ring))
    return obj_from_pydata(name, verts, faces, mat)


def box_between(name, p1, p2, width, thick, mat, up_hint=None, bevel=0.0):
    """Rectangular bar from p1 to p2, `thick` along up_hint-ish, `width` sideways."""
    p1, p2 = Vector(p1), Vector(p2)
    d = p2 - p1
    L = d.length
    if L < 1e-6:
        return None
    t = d / L
    hint = Vector(up_hint) if up_hint is not None else Vector((0, 0, 1))
    if abs(t.dot(hint)) > 0.97:
        hint = Vector((0, 1, 0))
    side = t.cross(hint).normalized()
    up = side.cross(t).normalized()
    verts = []
    for s in (-1, 1):
        for u in (-1, 1):
            for w in (-1, 1):
                p = p1 + t * (L * 0.5 + s * L * 0.5) + side * (u * width * 0.5) + up * (w * thick * 0.5)
                verts.append(tuple(p))
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    ob = obj_from_pydata(name, verts, faces, mat, smooth=False)
    if bevel > 0:
        m = ob.modifiers.new("Bevel", "BEVEL")
        m.width = bevel
        m.segments = 1
        m.limit_method = "ANGLE"
        apply_modifiers(ob)
    return ob


def apply_modifiers(ob):
    bpy.context.view_layer.objects.active = ob
    for m in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


def join(objs, name):
    objs = [o for o in objs if o is not None]
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    objs[0].name = name
    objs[0].data.name = name
    return objs[0]


def icosphere(name, center, radii, mat, subdiv=3, lump=0.0, teardrop=0.0):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
    cx, cy, cz = center
    rx, ry, rz = radii
    for v in bm.verts:
        x, y, z = v.co
        # teardrop: pinch the bottom and the top into a soft flame/seed shape
        s = 1.0 - teardrop * max(0.0, z) ** 1.4 - teardrop * 0.9 * max(0.0, -z) ** 1.4
        x, y = x * s, y * s
        if lump:
            k = 1.0 + lump * n3(x * 3.0 + 4.2, y * 3.0, z * 3.0 + 1.3)
            x, y, z = x * k, y * k, z * k
        v.co = Vector((cx + x * rx, cy + y * ry, cz + z * rz))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    me.materials.append(mat)
    return ob


# --------------------------------------------------------------------------- #
#  The idol
# --------------------------------------------------------------------------- #

def build_idol():
    stone = make_material("IdolStone", (0.62, 0.58, 0.50), rough=0.9)
    ember = make_material("IdolEmber", (1.0, 0.45, 0.12), rough=0.4, emission=(1.0, 0.45, 0.12), emission_strength=6.0)
    rune = make_material("IdolRune", (0.95, 0.72, 0.28), rough=0.35, metallic=0.8, emission=(1.0, 0.72, 0.3), emission_strength=3.0)

    stone_parts = []
    ember_parts = []
    rune_parts = []

    # ---------------- plinth ----------------
    stone_parts.append(rounded_tier("Tier1", 2.46, 0.00, 0.24, 0.075, stone, seed=1.0, wobble=0.022))
    stone_parts.append(rounded_tier("Tier2", 2.02, 0.24, 0.46, 0.065, stone, seed=2.3, wobble=0.018))
    stone_parts.append(rounded_tier("Tier3", 1.66, 0.46, 0.78, 0.060, stone, seed=3.7, wobble=0.014))
    stone_parts.append(rounded_tier("TierTop", 1.46, 0.78, 0.885, 0.045, stone, seed=5.1, wobble=0.010))

    # ---------------- robe (lathe with carved drapery folds) ----------------
    robe_ctrl = [
        (1.12, 0.80), (1.17, 0.92), (1.13, 1.16), (1.03, 1.52), (0.93, 1.92),
        (0.83, 2.34), (0.755, 2.70), (0.735, 2.94), (0.79, 3.14), (0.845, 3.27),
        (0.76, 3.39), (0.58, 3.47), (0.40, 3.52),
    ]
    robe_rings = sample_catmull(robe_ctrl, 84)
    robe_rings = [(max(0.05, p.x), p.y) for p in robe_rings]

    def amp_at(z):
        if z < 1.2:
            return 0.108
        if z < 2.5:
            return 0.108 + (0.052 - 0.108) * (z - 1.2) / 1.3
        if z < 3.0:
            return 0.052 + (0.034 - 0.052) * (z - 2.5) / 0.5
        if z < 3.25:
            return 0.034 + (0.028 - 0.034) * (z - 3.0) / 0.25
        return max(0.0, 0.028 * (3.52 - z) / 0.27)

    def robe_mod(th, z, r, ri):
        amp = amp_at(z)
        f = (0.52 * math.sin(7 * th + 0.9 * math.sin(2 * th + z * 1.25) + 0.4)
             + 0.30 * math.sin(11 * th - z * 1.1 + 1.7)
             + 0.18 * math.sin(4 * th + 0.65 * z + 0.5))
        # big soft asymmetry: cloth pools slightly heavier at the front-left hem
        asym = 0.024 * math.sin(th + 0.7) * max(0.0, (2.2 - z) / 1.4)
        # hem scallop at the very bottom
        hem = 0.02 * math.sin(9 * th + 0.3) * max(0.0, 1.0 - (z - 0.80) / 0.22)
        return 1.0 + amp * f + asym + hem, 0.0, 0.0

    stone_parts.append(lathe("Robe", robe_rings, 160, stone, mod=robe_mod))

    # shoulder mantle / collar draped over the top of the robe
    collar_ctrl = [
        (0.82, 3.19), (0.885, 3.275), (0.85, 3.37), (0.71, 3.46), (0.54, 3.535), (0.44, 3.595),
    ]
    collar_rings = sample_catmull(collar_ctrl, 26)

    def collar_mod(th, z, r, ri):
        fade = max(0.0, 1.0 - (z - 3.18) / 0.36)
        f = 0.65 * math.sin(6 * th + 0.4) + 0.35 * math.sin(9 * th + 1.9 + z * 2.0)
        return 1.0 + 0.036 * f * fade, 0.0, 0.0

    stone_parts.append(lathe("Collar", collar_rings, 128, stone, mod=collar_mod))

    # ---------------- hood ----------------
    hood_ctrl = [
        (0.54, 3.30), (0.62, 3.44), (0.665, 3.64), (0.675, 3.86), (0.655, 4.06),
        (0.60, 4.24), (0.52, 4.40), (0.405, 4.54), (0.27, 4.66), (0.12, 4.75), (0.03, 4.80),
    ]
    hood_rings = sample_catmull(hood_ctrl, 56)
    hood_rings = [(max(0.02, p.x), p.y) for p in hood_rings]
    HOOD_Z0, HOOD_Z1 = 3.30, 4.80

    def hood_center_y(z):
        t = min(1.0, max(0.0, (z - HOOD_Z0) / (HOOD_Z1 - HOOD_Z0)))
        return -0.02 - 0.11 * math.sin(math.pi * t)

    def hood_mod(th, z, r, ri):
        t = (z - HOOD_Z0) / (HOOD_Z1 - HOOD_Z0)
        fade = math.sin(math.pi * min(1.0, max(0.0, t * 1.15))) ** 0.6
        f = 0.62 * math.sin(5 * th + z * 1.35 + 0.4 * math.sin(3 * th)) + 0.38 * math.sin(8 * th - z * 0.7 + 1.1)
        # a soft centre crease at the back of the cowl
        sway = 0.045 * max(0.0, (z - 4.1) / 0.7) ** 1.4 * math.sin(z * 2.2 + 0.6)
        return 1.0 + 0.024 * f * fade, sway, hood_center_y(z)

    stone_parts.append(lathe("Hood", hood_rings, 128, stone, mod=hood_mod, cap_bottom=True, cap_top=True))

    # ---------------- face in the hood ----------------
    FACE_Z = 3.93
    FACE_Y = -0.66
    face_pitch = math.radians(-7.0)
    stone_parts.append(ellipsoid("Face", (0.0, FACE_Y, FACE_Z), (0.238, 0.205, 0.305), stone,
                                 rot=(face_pitch, 0.0, 0.0), seg=56, rings=32))
    # rolled rim of the cowl framing the face (torus in the XZ plane, taller than wide)
    stone_parts.append(torus("CowlRim", (0.0, -0.755, FACE_Z), 0.305, 0.062, stone,
                             rot=(math.radians(90.0) + face_pitch, 0.0, 0.0),
                             scale=(1.0, 1.0, 1.30), major_seg=120, minor_seg=24))
    # serene carved features -------------------------------------------------
    ry = -0.012
    # brow ridge: two soft arcs
    stone_parts.append(ellipsoid("BrowL", (0.092, FACE_Y - 0.176 + ry, FACE_Z + 0.105), (0.098, 0.036, 0.027), stone,
                                 rot=(face_pitch, 0.0, math.radians(9.0)), seg=32, rings=18))
    stone_parts.append(ellipsoid("BrowR", (-0.092, FACE_Y - 0.176 + ry, FACE_Z + 0.105), (0.098, 0.036, 0.027), stone,
                                 rot=(face_pitch, 0.0, math.radians(-9.0)), seg=32, rings=18))
    # closed eyelids: thin soft lenses
    stone_parts.append(ellipsoid("LidL", (0.090, FACE_Y - 0.186 + ry, FACE_Z + 0.040), (0.062, 0.022, 0.019), stone,
                                 rot=(face_pitch, 0.0, math.radians(5.0)), seg=28, rings=14))
    stone_parts.append(ellipsoid("LidR", (-0.090, FACE_Y - 0.186 + ry, FACE_Z + 0.040), (0.062, 0.022, 0.019), stone,
                                 rot=(face_pitch, 0.0, math.radians(-5.0)), seg=28, rings=14))
    # nose: bridge + tip
    stone_parts.append(ellipsoid("NoseBridge", (0.0, FACE_Y - 0.195 + ry, FACE_Z + 0.045), (0.038, 0.045, 0.092), stone,
                                 rot=(face_pitch, 0.0, 0.0), seg=28, rings=16))
    stone_parts.append(ellipsoid("NoseTip", (0.0, FACE_Y - 0.218 + ry, FACE_Z - 0.045), (0.052, 0.050, 0.044), stone,
                                 rot=(face_pitch, 0.0, 0.0), seg=28, rings=16))
    # lips: gentle closed smile
    stone_parts.append(ellipsoid("Lips", (0.0, FACE_Y - 0.180 + ry, FACE_Z - 0.140), (0.068, 0.030, 0.023), stone,
                                 rot=(face_pitch, 0.0, 0.0), seg=28, rings=14))

    # ---------------- sleeves, hands ----------------
    sleeve_L = [(-0.40, 0.00, 3.245), (-0.68, -0.03, 3.13), (-0.83, -0.20, 2.99),
                (-0.79, -0.50, 2.88), (-0.61, -0.72, 2.865), (-0.40, -0.82, 2.94)]
    sleeve_R = [(-x, y, z) for (x, y, z) in sleeve_L]
    sleeve_r = [0.200, 0.212, 0.204, 0.184, 0.168, 0.192]
    for tag, pts in (("L", sleeve_L), ("R", sleeve_R)):
        stone_parts.append(tube("Sleeve" + tag, pts, sleeve_r, stone, samples=56, ring=32,
                                ripple=0.040, ripple_n=5, flatten=0.94))
    # cupped palms under the bowl
    for sx, tag in ((1.0, "L"), (-1.0, "R")):
        stone_parts.append(ellipsoid("Palm" + tag, (sx * 0.335, -0.865, 2.92), (0.180, 0.230, 0.080), stone,
                                     rot=(math.radians(8.0), 0.0, math.radians(sx * 14.0)), seg=40, rings=20, lump=0.03))
        stone_parts.append(ellipsoid("Thumb" + tag, (sx * 0.195, -0.975, 2.95), (0.072, 0.112, 0.058), stone,
                                     rot=(0.0, 0.0, math.radians(sx * 32.0)), seg=28, rings=14))

    # ---------------- offering bowl ----------------
    bowl_ctrl = [
        (0.105, 0.000), (0.20, 0.020), (0.30, 0.085), (0.365, 0.165), (0.408, 0.255),
        (0.425, 0.305), (0.412, 0.328), (0.384, 0.305), (0.335, 0.235), (0.26, 0.165),
        (0.16, 0.125), (0.055, 0.112),
    ]
    bowl_rings = [(max(0.03, p.x), p.y) for p in sample_catmull(bowl_ctrl, 48)]
    bowl_origin = (0.0, -0.865, 2.88)
    stone_parts.append(lathe("Bowl", bowl_rings, 96, stone, origin=bowl_origin, cap_bottom=True, cap_top=True))

    # ---------------- rope belt, knot, tassels, and a rune-marked stole ----------------
    stone_parts.append(torus("Belt", (0.0, 0.0, 2.735), 0.795, 0.052, stone, scale=(1.0, 1.0, 1.15),
                             major_seg=160, minor_seg=20))
    stone_parts.append(torus("BeltCord", (0.0, 0.0, 2.648), 0.806, 0.030, stone, scale=(1.0, 1.0, 1.1),
                             major_seg=160, minor_seg=16))

    def robe_radius_at(z):
        zs = [p[1] for p in robe_rings]
        if z <= zs[0]:
            return robe_rings[0][0]
        for i in range(len(zs) - 1):
            if zs[i] <= z <= zs[i + 1]:
                f = (z - zs[i]) / max(1e-9, zs[i + 1] - zs[i])
                return robe_rings[i][0] * (1 - f) + robe_rings[i + 1][0] * f
        return robe_rings[-1][0]

    def robe_surface_point(z, theta_off):
        R = robe_radius_at(z)
        th = -math.pi / 2 + theta_off
        rm, _, _ = robe_mod(th, z, R, 0)
        r = R * rm
        return Vector((r * math.cos(th), r * math.sin(th), z))

    # stole half-width (metres) down the front, ending in a point
    stole_w_ctrl = [(0.150, 2.705), (0.170, 2.30), (0.190, 1.80), (0.200, 1.35), (0.170, 1.08),
                    (0.095, 0.98), (0.030, 0.925)]
    stole_w = sample_catmull([(w, z, 0.0, 0.0) for w, z in stole_w_ctrl], 40)
    STOLE_SEG = 12
    sv, sf = [], []
    for ri, q in enumerate(stole_w):
        half_w, z = q.x, q.y
        for j in range(STOLE_SEG + 1):
            u = -1.0 + 2.0 * j / STOLE_SEG
            R = robe_radius_at(z)
            theta_off = (u * half_w) / R
            p = robe_surface_point(z, theta_off)
            lift = 0.006 + 0.038 * math.sqrt(max(0.0, 1.0 - u * u)) * min(1.0, half_w / 0.10 + 0.25)
            out = Vector((p.x, p.y, 0.0)).normalized()
            p = p + out * lift
            sv.append((p.x, p.y, p.z))
    ncol = STOLE_SEG + 1
    for ri in range(len(stole_w) - 1):
        for j in range(STOLE_SEG):
            a = ri * ncol + j
            b = ri * ncol + j + 1
            c = (ri + 1) * ncol + j + 1
            d = (ri + 1) * ncol + j
            sf.append((a, b, c, d))
    stole_ob = obj_from_pydata("Stole", sv, sf, stone)
    # make sure the stole faces outward (towards -Y at the front)
    bm = bmesh.new(); bm.from_mesh(stole_ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    avg_ny = sum(f.normal.y for f in bm.faces) / max(1, len(bm.faces))
    if avg_ny > 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(stole_ob.data); bm.free()
    for p in stole_ob.data.polygons:
        p.use_smooth = True
    stone_parts.append(stole_ob)

    # tassels hanging from the belt either side of the stole
    for sx, tag in ((1.0, "L"), (-1.0, "R")):
        top = Vector((sx * 0.185, -0.735, 2.64))
        mid = Vector((sx * 0.215, -0.865, 2.46))
        end = Vector((sx * 0.200, -0.955, 2.26))
        stone_parts.append(tube("Tassel" + tag, [top, mid, end], [0.034, 0.040, 0.052], stone,
                                samples=18, ring=14, ripple=0.10, ripple_n=7))
        stone_parts.append(ellipsoid("TasselKnob" + tag, (end.x, end.y, end.z - 0.035), (0.062, 0.062, 0.072), stone,
                                     seg=24, rings=14))

    # ---------------- halo ----------------
    HALO_C = (0.0, 0.345, 4.24)
    HALO_R = 0.95
    HALO_TILT = math.radians(-7.0)  # top of the ring leans back (+Y)
    halo_rot = (math.radians(90.0) + HALO_TILT, 0.0, 0.0)
    stone_parts.append(torus("HaloRing", HALO_C, HALO_R, 0.068, stone, rot=halo_rot, major_seg=160, minor_seg=24))
    # sunburst rays around the halo
    rot_halo = Matrix.Rotation(HALO_TILT, 3, "X")
    n_rays = 16
    for k in range(n_rays):
        a = TAU * (k + 0.5) / n_rays
        if a > math.pi * 0.86 and a < math.pi * 1.14:
            continue  # leave the bottom clear where the halo meets the shoulders
        ux, uz = math.cos(a), math.sin(a)
        long_ray = (k % 2 == 0)
        r0 = HALO_R + 0.045
        r1 = HALO_R + (0.27 if long_ray else 0.17)
        p1 = Vector((HALO_C[0] + ux * r0, 0.0, 0.0)) + Vector((0, 0, 0))  # placeholder
        # points in halo plane (XZ), then tilt about X around the halo centre
        p1_local = Vector((ux * r0, 0.0, uz * r0))
        p2_local = Vector((ux * r1, 0.0, uz * r1))
        # ray as a box: tangent is along radial dir (ux,0,uz); thickness along Y
        mid = (p1_local + p2_local) * 0.5
        length = r1 - r0
        # build box in halo-local coordinates with radial along Z of the box helper
        w_side = 0.075 if long_ray else 0.058
        w_rad = 0.060 if long_ray else 0.046
        corners = []
        for sr in (-1, 1):
            for ss in (-1, 1):
                for sy in (-1, 1):
                    q = Vector((ux * (mid.length + sr * length * 0.5) + (-uz) * ss * w_side * 0.5,
                                sy * w_rad * 0.5,
                                uz * (mid.length + sr * length * 0.5) + (ux) * ss * w_side * 0.5))
                    corners.append(q)
        cw = [rot_halo @ c + Vector(HALO_C) for c in corners]
        idx = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
        vs = [tuple(c) for c in cw]
        fs = [tuple(idx[i]) for i in range(6)]
        stone_parts.append(obj_from_pydata(f"HaloRay{k}", vs, fs, stone, smooth=False))

    # ---------------- small offering bowls on the lower step ----------------
    offering_spots = [(1.44, -1.60), (-1.44, -1.60), (1.44, 1.60), (-1.44, 1.60)]
    mini_ctrl = [(0.085, 0.0), (0.125, 0.015), (0.16, 0.055), (0.172, 0.095), (0.156, 0.098),
                 (0.13, 0.06), (0.05, 0.035)]
    mini_rings = [(max(0.02, p.x), p.y) for p in sample_catmull(mini_ctrl, 22)]
    for i, (x, y) in enumerate(offering_spots):
        stone_parts.append(lathe(f"OfferBowl{i}", mini_rings, 40, stone, origin=(x, y, 0.235)))
        ember_parts.append(icosphere(f"OfferEmber{i}", (x, y, 0.235 + 0.075), (0.058, 0.058, 0.066),
                                     ember, subdiv=2, lump=0.10))

    # ---------------- ember in the bowl ----------------
    ember_parts.append(icosphere("EmberMain", (0.0, -0.865, 3.225), (0.150, 0.150, 0.235), ember,
                                 subdiv=4, lump=0.075, teardrop=0.58))
    ember_parts.append(icosphere("EmberCore", (0.0, -0.865, 3.20), (0.085, 0.085, 0.135), ember, subdiv=3))

    # ---------------- runes ----------------
    # (a) rune band around the third plinth tier
    glyphs = [
        [((0.0, 0.0), (0.0, 1.0)), ((0.0, 0.55), (0.62, 0.95)), ((0.0, 0.28), (0.62, 0.55))],
        [((0.5, 0.0), (0.5, 0.42)), ((0.5, 0.58), (0.5, 1.0)), ((0.12, 0.70), (0.88, 0.30))],
        [((0.0, 0.0), (0.6, 0.5)), ((0.6, 0.5), (0.0, 1.0)), ((0.62, 0.5), (1.0, 0.5))],
        [((0.0, 0.0), (0.0, 1.0)), ((0.0, 1.0), (0.66, 0.72)), ((0.0, 0.42), (0.66, 0.14))],
        [((0.0, 1.0), (0.42, 0.52)), ((0.42, 0.52), (0.84, 1.0)), ((0.42, 0.52), (0.42, 0.0))],
        [((0.0, 0.0), (0.0, 1.0)), ((0.0, 0.5), (0.68, 0.5)), ((0.68, 0.0), (0.68, 1.0))],
        [((0.08, 0.0), (0.58, 0.5)), ((0.58, 0.5), (0.08, 1.0)), ((0.58, 0.5), (0.95, 1.0))],
        [((0.0, 0.25), (0.5, 0.75)), ((0.5, 0.25), (0.0, 0.75)), ((0.5, 0.0), (0.5, 1.0))],
    ]
    RUNE_R = 1.662
    RUNE_Z = 0.62
    RUNE_H = 0.168
    n_glyphs = 12
    for k in range(n_glyphs):
        a = -math.pi + TAU * (k + 0.5) / n_glyphs
        rad = Vector((math.sin(a), -math.cos(a), 0.0))
        tan = Vector((math.cos(a), math.sin(a), 0.0))
        glyph = glyphs[k % len(glyphs)]
        for (ua, va), (ub, vb) in glyph:
            ua, va, ub, vb = ua - 0.42, va - 0.5, ub - 0.42, vb - 0.5
            p1 = rad * (RUNE_R + 0.012) + tan * (ua * RUNE_H * 0.78) + Vector((0, 0, RUNE_Z + va * RUNE_H))
            p2 = rad * (RUNE_R + 0.012) + tan * (ub * RUNE_H * 0.78) + Vector((0, 0, RUNE_Z + vb * RUNE_H))
            rune_parts.append(box_between(f"Rune{k}", p1, p2, 0.029, 0.030, rune, up_hint=rad, bevel=0.004))

    # (b) glowing inlays on the halo ring, facing outward along the tangent of the ring
    for k in range(8):
        a = TAU * (k + 0.5) / 8
        ux, uz = math.cos(a), math.sin(a)
        center_local = Vector((ux * HALO_R, -0.070, uz * HALO_R))
        # small diamond: two bars crossing
        for rot_sign in (1, -1):
            d1 = Vector((ux, 0.0, uz))
            d2 = Vector((-uz, 0.0, ux)) * rot_sign
            # bars laid tangentially on the front face of the torus (facing -Y in halo local)
            c_local = center_local + d1 * 0.0
            half = 0.048
            a_local = c_local - (d1 + d2).normalized() * half * 0.9
            b_local = c_local + (d1 + d2).normalized() * half * 0.9
            p1 = rot_halo @ a_local + Vector(HALO_C)
            p2 = rot_halo @ b_local + Vector(HALO_C)
            rune_parts.append(box_between(f"HaloRune{k}_{rot_sign}", p1, p2, 0.034, 0.022, rune,
                                          up_hint=rot_halo @ Vector((0.0, -1.0, 0.0)), bevel=0.003))

    # (c) three diamond sigils running down the front stole
    for i, (zc, hh, lift) in enumerate(((2.36, 0.060, 0.054), (1.94, 0.054, 0.050), (1.52, 0.047, 0.044))):
        Rc = robe_radius_at(zc)
        hth = hh / Rc
        pts = {
            "L": robe_surface_point(zc, -hth) + Vector((0, -lift, 0)),
            "R": robe_surface_point(zc, hth) + Vector((0, -lift, 0)),
            "T": robe_surface_point(zc + hh, 0.0) + Vector((0, -lift, 0)),
            "B": robe_surface_point(zc - hh, 0.0) + Vector((0, -lift, 0)),
        }
        for j, (a, b) in enumerate((("L", "T"), ("T", "R"), ("R", "B"), ("B", "L"))):
            p1, p2 = pts[a], pts[b]
            outn = Vector((0.0, -1.0, 0.0))
            rune_parts.append(box_between(f"StoleRune{i}_{j}", p1, p2, 0.026, 0.024, rune, up_hint=outn, bevel=0.004))

    idol_stone = join(stone_parts, "IdolStone")
    idol_ember = join(ember_parts, "IdolEmber")
    idol_runes = join(rune_parts, "IdolRunes")
    return idol_stone, idol_ember, idol_runes


# --------------------------------------------------------------------------- #
#  Preview render (Blender EEVEE, for quick sculpt checks)
# --------------------------------------------------------------------------- #

def render_preview(scene, path=OUT_PREVIEW, cam_loc=(3.2, -10.8, 4.0), target=(0.0, 0.0, 2.78), lens=56):
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 900
    scene.render.resolution_y = 1100
    scene.render.film_transparent = False
    world = bpy.data.worlds.new("IdolPreviewWorld")
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (0.34, 0.36, 0.38, 1.0)
    bg.inputs[1].default_value = 1.0
    scene.world = world

    cam_data = bpy.data.cameras.new("IdolPreviewCam")
    cam = bpy.data.objects.new("IdolPreviewCam", cam_data)
    scene.collection.objects.link(cam)
    cam.location = cam_loc
    direction = Vector(target) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    cam_data.lens = lens
    scene.camera = cam

    sun_data = bpy.data.lights.new("IdolPreviewSun", "SUN")
    sun_data.energy = 4.0
    sun_data.color = (1.0, 0.86, 0.68)
    sun = bpy.data.objects.new("IdolPreviewSun", sun_data)
    scene.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(55), 0.0, math.radians(-35))

    fill_data = bpy.data.lights.new("IdolPreviewFill", "SUN")
    fill_data.energy = 1.2
    fill_data.color = (0.65, 0.78, 1.0)
    fill = bpy.data.objects.new("IdolPreviewFill", fill_data)
    scene.collection.objects.link(fill)
    fill.rotation_euler = (math.radians(65), 0.0, math.radians(130))

    scene.render.filepath = path
    scene.render.image_settings.file_format = "PNG"
    bpy.ops.render.render(write_still=True)


# --------------------------------------------------------------------------- #
#  Main
# --------------------------------------------------------------------------- #

def main(do_preview=True):
    win, prev_scene, scene = build_in_fresh_scene()
    try:
        bpy.context.view_layer.update()
        idol_stone, idol_ember, idol_runes = build_idol()
        tris = sum(sum(len(p.vertices) - 2 for p in ob.data.polygons) for ob in (idol_stone, idol_ember, idol_runes))
        print(f"[idol] built: {tris} triangles total")
        if do_preview:
            try:
                render_preview(scene)
                print("[idol] preview rendered:", OUT_PREVIEW)
                render_preview(scene, path=os.path.join(OUT_DIR, "idol_closeup.png"),
                               cam_loc=(1.4, -6.4, 4.35), target=(0.0, -0.3, 3.62), lens=70)
                print("[idol] closeup rendered")
            except Exception as exc:  # preview is optional
                print("[idol] preview render failed:", exc)

        # export only the three idol objects
        bpy.ops.object.select_all(action="DESELECT")
        for ob in (idol_stone, idol_ember, idol_runes):
            ob.select_set(True)
        bpy.context.view_layer.objects.active = idol_stone
        bpy.ops.export_scene.gltf(
            filepath=OUT_GLB,
            export_format="GLB",
            use_selection=True,
            export_apply=True,
            export_yup=True,
            export_materials="EXPORT",
            export_cameras=False,
            export_lights=False,
            export_animations=False,
            export_texcoords=False,
            export_normals=True,
            export_extras=False,
        )
        print("[idol] exported:", OUT_GLB)

        # save a copy of the build scene for reference (copy=True keeps the user's open file untouched)
        bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND, copy=True)
        print("[idol] saved:", OUT_BLEND)
    finally:
        cleanup_scene(win, prev_scene, scene)


main()
