"""Géométrie en coordonnées three.js (Y en haut), exportée en GLB par Blender."""
import math, os, random
import bpy
from mathutils import Vector, noise as fractal

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
TEX = os.path.join(ROOT, 'content', 'textures')
TAU = math.pi * 2
buffers = {}
materials = {}
rng = random.Random(12)


def lin(h):
    def c(v):
        v /= 255
        return v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4
    return (c(int(h[1:3], 16)), c(int(h[3:5], 16)), c(int(h[5:7], 16)), 1)


def image(path, noncolor=False, size=1024):
    img = bpy.data.images.load(path)
    if max(img.size) > size:
        img.scale(size, size)
        img.pack()
    if noncolor:
        img.colorspace_settings.name = 'Non-Color'
    return img


def neutral(img, name):
    """Trame en gris clair : la teinte vient alors entièrement du matériau."""
    import numpy as np
    px = np.empty(len(img.pixels), np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(-1, 4)
    lum = px[:, :3] @ np.array((.3, .59, .11), np.float32)
    px[:, :3] = np.clip(.86 + (lum - lum.mean()) * .9, 0, 1)[:, None]
    out = bpy.data.images.new(name + '-neutre', img.size[0], img.size[1])
    out.pixels.foreach_set(px.ravel())
    out.pack()
    return out


def mat(name, color='#ffffff', rough=.7, metal=0, emit=None, strength=0, alpha=1,
        tex=None, tile=1, tint=None, img=None, gray=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    bsdf = nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = lin(color)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    if emit:
        bsdf.inputs['Emission Color'].default_value = lin(emit)
        bsdf.inputs['Emission Strength'].default_value = strength
    if alpha < 1:
        bsdf.inputs['Alpha'].default_value = alpha
        m.surface_render_method = 'BLENDED'
    if img is not None:
        node = nodes.new('ShaderNodeTexImage')
        node.image = img
        links.new(node.outputs['Color'], bsdf.inputs['Emission Color'])
    if tex:
        folder = os.path.join(TEX, tex)
        ext = 'jpg' if os.path.exists(os.path.join(folder, 'color.jpg')) else 'png'
        color_node = nodes.new('ShaderNodeTexImage')
        color_node.image = image(os.path.join(folder, 'color.' + ext))
        if gray:
            color_node.image = neutral(color_node.image, tex)
        if tint:
            mix = nodes.new('ShaderNodeMix')
            mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
            mix.inputs[0].default_value = 1
            links.new(color_node.outputs['Color'], mix.inputs[6])
            mix.inputs[7].default_value = lin(tint)
            links.new(mix.outputs[2], bsdf.inputs['Base Color'])
        else:
            links.new(color_node.outputs['Color'], bsdf.inputs['Base Color'])
        normal = os.path.join(folder, 'normal.' + ext)
        if os.path.exists(normal):
            tn = nodes.new('ShaderNodeTexImage')
            tn.image = image(normal, True, 512)
            nm = nodes.new('ShaderNodeNormalMap')
            nm.inputs['Strength'].default_value = .6
            links.new(tn.outputs['Color'], nm.inputs['Color'])
            links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    m.use_backface_culling = False
    materials[name] = (m, tile)
    return name


# --- primitives -------------------------------------------------------------
def face(group, m, pts, uv=None, smooth=False):
    buf = buffers.setdefault((group, m, smooth), {'v': [], 'f': [], 'uv': []})
    n = len(buf['v'])
    buf['v'].extend(pts)
    buf['f'].append(tuple(range(n, n + len(pts))))
    if uv is None:
        a, b, c = pts[0], pts[1], pts[2]
        u = [b[i] - a[i] for i in range(3)]
        w = [c[i] - a[i] for i in range(3)]
        nx = abs(u[1] * w[2] - u[2] * w[1])
        ny = abs(u[2] * w[0] - u[0] * w[2])
        nz = abs(u[0] * w[1] - u[1] * w[0])
        t = materials[m][1]
        if ny >= nx and ny >= nz:
            uv = [(p[0] / t, p[2] / t) for p in pts]
        elif nx >= nz:
            uv = [(p[2] / t, p[1] / t) for p in pts]
        else:
            uv = [(p[0] / t, p[1] / t) for p in pts]
    buf['uv'].extend(uv)


def place(p, pos, yaw):
    a = math.radians(yaw)
    x, y, z = p
    return (pos[0] + x * math.cos(a) + z * math.sin(a), pos[1] + y,
            pos[2] - x * math.sin(a) + z * math.cos(a))


class Local:
    """Repère local : position au sol + lacet (degrés) ; l'avant est +Z."""
    def __init__(self, group, pos=(0, 0, 0), yaw=0):
        self.g, self.pos, self.yaw = group, pos, yaw

    def at(self, p):
        return place(p, self.pos, self.yaw)

    def face(self, m, pts, smooth=False, uv=None):
        face(self.g, m, [self.at(p) for p in pts], uv, smooth)

    def box(self, m, c, s, yaw=0, pitch=0, roll=0):
        hx, hy, hz = s[0] / 2, s[1] / 2, s[2] / 2

        def t(x, y, z):
            for ang, i, j in ((roll, 0, 1), (pitch, 1, 2)):
                if ang:
                    a = math.radians(ang)
                    v = [x, y, z]
                    v[i], v[j] = (v[i] * math.cos(a) - v[j] * math.sin(a),
                                  v[i] * math.sin(a) + v[j] * math.cos(a))
                    x, y, z = v
            return place((x, y, z), c, yaw)
        p = [t(sx * hx, sy * hy, sz * hz) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
        for q in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)):
            self.face(m, [p[i] for i in q])

    def beam(self, m, a, b, w, h=None):
        h = h or w
        d = [b[i] - a[i] for i in range(3)]
        length = math.sqrt(sum(v * v for v in d))
        yaw = math.degrees(math.atan2(d[0], d[2]))
        pitch = -math.degrees(math.asin(d[1] / length))
        mid = tuple((a[i] + b[i]) / 2 for i in range(3))
        self.box(m, mid, (w, h, length), yaw=yaw, pitch=pitch)

    def soft(self, m, c, s, r=.08, yaw=0, pitch=0, roll=0, n=10, noise=0, puff=0):
        """Boîte arrondie (coussins, assises) ; puff gonfle les grandes faces."""
        h = [s[0] / 2, s[1] / 2, s[2] / 2]
        r = min(r, min(h) * .99)
        phase = rng.random() * 9

        def point(p):
            core = [max(-(h[i] - r), min(h[i] - r, p[i])) for i in range(3)]
            d = [p[i] - core[i] for i in range(3)]
            ln = math.sqrt(sum(v * v for v in d)) or 1
            q = [core[i] + d[i] / ln * r for i in range(3)]
            if m.startswith(('lin', 'taupe', 'gris', 'plaid')):
                w = fractal.noise(Vector((q[0] * 5 + phase, q[1] * 5, q[2] * 5))) * .013
                w += fractal.noise(Vector((q[0] * 14, q[1] * 14 + phase, q[2] * 14))) * .004
                q = [q[i] + d[i] / ln * w for i in range(3)]
            if puff:
                k = min(range(3), key=lambda i: h[i])
                o = [i for i in range(3) if i != k]
                f = max(0, 1 - (q[o[0]] / h[o[0]]) ** 2) * max(0, 1 - (q[o[1]] / h[o[1]]) ** 2)
                q[k] *= 1 + puff * f
            if noise:
                w = noise * (math.sin(q[0] * 23 + phase) * math.sin(q[1] * 31 + phase) + math.sin(q[2] * 27 + q[0] * 11))
                q = [q[i] + d[i] / ln * w for i in range(3)]
            x, y, z = q
            for ang, i, j in ((roll, 0, 1), (pitch, 1, 2)):
                if ang:
                    a = math.radians(ang)
                    v = [x, y, z]
                    v[i], v[j] = (v[i] * math.cos(a) - v[j] * math.sin(a),
                                  v[i] * math.sin(a) + v[j] * math.cos(a))
                    x, y, z = v
            return self.at(place((x, y, z), c, yaw))

        def grid(i):
            seg = max(2, int(n * min(1, s[i] * 1.4)))
            edge = [-h[i], -h[i] + r * .15, -h[i] + r * .45, -h[i] + r]
            inner = [-h[i] + r + (2 * (h[i] - r)) * k / seg for k in range(1, seg)]
            return edge + inner + [-v for v in reversed(edge)]
        g = [grid(0), grid(1), grid(2)]
        for axis in range(3):
            u, v = (axis + 1) % 3, (axis + 2) % 3
            for sign in (-1, 1):
                for i in range(len(g[u]) - 1):
                    for j in range(len(g[v]) - 1):
                        quad = []
                        for a, b in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)):
                            p = [0, 0, 0]
                            p[axis], p[u], p[v] = sign * h[axis], g[u][a], g[v][b]
                            quad.append(p)
                        if sign < 0:
                            quad.reverse()
                        t = materials[m][1]
                        face(self.g, m, [point(p) for p in quad], [(p[u] / t, p[v] / t) for p in quad], True)

    def lathe(self, m, c, profile, seg=32, a0=0, a1=360, smooth=True):
        """Profil [(rayon, y)] tourné autour de Y ; angle 0 vers +Z."""
        for k in range(seg):
            t0 = math.radians(a0 + (a1 - a0) * k / seg)
            t1 = math.radians(a0 + (a1 - a0) * (k + 1) / seg)
            for (r0, y0), (r1, y1) in zip(profile, profile[1:]):
                pts = [(c[0] + math.sin(t) * r, c[1] + y, c[2] + math.cos(t) * r)
                       for t, r, y in ((t0, r0, y0), (t1, r0, y0), (t1, r1, y1), (t0, r1, y1))]
                self.face(m, pts, smooth)

    def cyl(self, m, c, r, h, seg=20, r1=None):
        r1 = r if r1 is None else r1
        self.lathe(m, c, [(0.001, 0), (r, 0)], seg, smooth=False)
        self.lathe(m, c, [(r, 0), (r1, h)], seg)
        self.lathe(m, c, [(r1, h), (0.001, h)], seg, smooth=False)

    def tube(self, m, pts, r, seg=8):
        rings = []
        for i, p in enumerate(pts):
            a, b = pts[max(0, i - 1)], pts[min(len(pts) - 1, i + 1)]
            d = [b[k] - a[k] for k in range(3)]
            ln = math.sqrt(sum(v * v for v in d)) or 1
            d = [v / ln for v in d]
            up = (0, 1, 0) if abs(d[1]) < .9 else (1, 0, 0)
            s = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]]
            ln = math.sqrt(sum(v * v for v in s)) or 1
            s = [v / ln for v in s]
            t = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]]
            rings.append([tuple(p[k] + r * (s[k] * math.cos(j * TAU / seg) + t[k] * math.sin(j * TAU / seg))
                                for k in range(3)) for j in range(seg)])
        for a, b in zip(rings, rings[1:]):
            for j in range(seg):
                self.face(m, [a[j], a[(j + 1) % seg], b[(j + 1) % seg], b[j]], True)

    def blob(self, m, c, rx, ry, rz, noise=.15, seg=14, smooth=True):
        ph = rng.random() * 20
        rows = max(6, seg // 2 + 2)

        def p(i, j):
            th, fi = math.pi * j / rows, TAU * (i % seg) / seg
            d = (math.sin(th) * math.cos(fi), math.cos(th), math.sin(th) * math.sin(fi))
            k = 1 + noise * (math.sin(d[0] * 5 + ph) * math.sin(d[1] * 4 + ph) + .5 * math.sin(d[2] * 9 + ph * 2))
            return (c[0] + d[0] * rx * k, c[1] + d[1] * ry * k, c[2] + d[2] * rz * k)
        for i in range(seg):
            for j in range(rows):
                self.face(m, [p(i, j), p(i, j + 1), p(i + 1, j + 1), p(i + 1, j)], smooth)

    def sphere(self, m, c, r, seg=10):
        self.blob(m, c, r, r, r, 0, seg)


# --- export -------------------------------------------------------------------
def export(group, path, extra=()):
    bpy.ops.object.select_all(action='DESELECT')
    objects = []
    for (g, m, smooth), buf in buffers.items():
        if g != group:
            continue
        mesh = bpy.data.meshes.new(f'{g}-{m}')
        mesh.from_pydata([(x, -z, y) for x, y, z in buf['v']], [], buf['f'])
        layer = mesh.uv_layers.new()
        for loop, uv in zip(layer.data, buf['uv']):
            loop.uv = uv
        if smooth:
            mesh.shade_smooth()
        mesh.materials.append(materials[m][0])
        obj = bpy.data.objects.new(f'{g}-{m}' + ('-s' if smooth else ''), mesh)
        bpy.context.scene.collection.objects.link(obj)
        if smooth:
            import bmesh
            bm = bmesh.new()
            bm.from_mesh(mesh)
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=.0005)
            bm.to_mesh(mesh)
            bm.free()
        obj.select_set(True)
        objects.append(obj)
    for obj in extra:
        obj.select_set(True)
        objects.append(obj)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True,
                              export_image_format='AUTO', export_yup=True)
    print('EXPORT', group, path, len(objects), os.path.getsize(path))
