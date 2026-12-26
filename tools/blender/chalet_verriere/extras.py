"""Cartes de branches (alpha), ciel nuageux et import des objets Poly Haven."""
import math, os
import bpy
import numpy as np
from lib import materials, rng, TAU, lin

HERE = os.path.dirname(os.path.abspath(__file__))
imported = {}          # groupe -> objets à exporter en plus de la géométrie
_library = {}


def _picture(name, rgba):
    h, w = rgba.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=True)
    img.pixels.foreach_set(rgba.astype(np.float32).ravel())
    img.pack()
    return img


def branch_image(name, seed, snow=0.0, size=512, shade=1.0, width=4):
    """Rameau vu de dessus : tige, ramilles et aiguilles ; la neige blanchit le cœur."""
    r = np.random.default_rng(seed)
    img = np.zeros((size, size, 4))
    img[..., :3] = (.10, .17, .09)

    def stroke(x0, y0, x1, y1, color, width):
        n = int(max(abs(x1 - x0), abs(y1 - y0))) * 2 + 2
        t = np.linspace(0, 1, n)
        for o in range(width):
            xs = (x0 + (x1 - x0) * t).astype(int)
            ys = (y0 + (y1 - y0) * t + o - width // 2).astype(int)
            ok = (xs >= 0) & (xs < size) & (ys >= 0) & (ys < size)
            img[ys[ok], xs[ok], :3] = color
            img[ys[ok], xs[ok], 3] = 1

    def twig(x0, y0, angle, length, count):
        x1, y1 = x0 + math.cos(angle) * length, y0 + math.sin(angle) * length
        stroke(x0, y0, x1, y1, (.20, .13, .08), 3)
        for _ in range(count):
            t = r.random()
            px, py = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
            a = angle + r.choice((-1, 1)) * r.uniform(.45, 1.25)
            ln = r.uniform(.05, .095) * size * (1 - t * .35)
            g = r.uniform(.7, 1.45)
            stroke(px, py, px + math.cos(a) * ln, py + math.sin(a) * ln, (.14 * g * shade, .27 * g * shade, .15 * g * shade), width)
    mid = size / 2
    twig(4, mid, 0, size * .9, 420)
    for i in range(9):
        t = .06 + i * .095
        for side in (-1, 1):
            twig(4 + size * .9 * t, mid, side * r.uniform(.6, 1.0), size * .36 * (1 - t * .65), int(220 * (1 - t * .5)))
    if snow:
        yy, xx = np.mgrid[0:size, 0:size]
        for _ in range(int(110 * snow)):
            cx = r.uniform(.08, .82) * size
            cy = mid + r.uniform(-.22, .22) * size * (1 - cx / size)
            rad = r.uniform(.02, .055) * size
            spot = ((xx - cx) ** 2 + ((yy - cy) * 1.4) ** 2 < rad ** 2) & (img[..., 3] > 0)
            img[spot, :3] = np.array((.86, .90, .95)) * r.uniform(.92, 1.06)
    return _picture(name, np.clip(img, 0, 1))


def card_material(name, img, rough=.9, tint=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    bsdf = nodes['Principled BSDF']
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = img
    links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    cut = nodes.new('ShaderNodeMath')
    cut.operation = 'GREATER_THAN'
    cut.inputs[1].default_value = .5
    links.new(tex.outputs['Alpha'], cut.inputs[0])
    links.new(cut.outputs[0], bsdf.inputs['Alpha'])
    bsdf.inputs['Roughness'].default_value = rough
    m.use_backface_culling = False
    materials[name] = (m, 1)


def make_cards():
    card_material('rameau', branch_image('rameau', 3))
    card_material('rameau-clair', branch_image('rameau-clair', 9))
    card_material('rameau-sapin', branch_image('rameau-sapin', 21, shade=.62, width=3))
    card_material('rameau-neige', branch_image('rameau-neige', 5, snow=1.0))


def card(g, m, root, direction, length, width, droop=0, roll=0):
    """Rameau : deux quadrilatères en long, la pointe retombant de droop."""
    d = np.array(direction, float)
    d /= np.linalg.norm(d) or 1
    side = np.cross((0, 1, 0), d)
    if np.linalg.norm(side) < .1:
        side = np.cross((1, 0, 0), d)
    side /= np.linalg.norm(side)
    up = np.cross(d, side)
    side = side * math.cos(roll) + up * math.sin(roll)
    root = np.array(root, float)
    pts = [root + d * length * t - np.array((0, droop * t * t, 0)) for t in (0, .5, 1)]
    for i, (u0, u1) in enumerate(((0, .5), (.5, 1))):
        a, b = pts[i], pts[i + 1]
        quad = [tuple(a - side * width / 2), tuple(b - side * width / 2), tuple(b + side * width / 2), tuple(a + side * width / 2)]
        g.face(m, quad, False, [(u0, 0), (u1, 0), (u1, 1), (u0, 1)])


def cloud_sky(name='ciel-nuages', w=1024, h=256):
    u = np.linspace(0, TAU, w, endpoint=False)[None, :]
    v = np.linspace(0, 1, h)[:, None]
    stops = [0, .05, .14, .35, 1]
    colors = np.array([(.78, .82, .89), (.97, .87, .83), (.90, .87, .90), (.68, .77, .91), (.40, .52, .76)])
    sky = np.stack([np.interp(v[:, 0], stops, colors[:, i]) for i in range(3)], -1)[:, None, :].repeat(w, 1)
    r = np.random.default_rng(4)
    noise = np.zeros((h, w))
    amp = 1.0
    for k in (3, 5, 9, 17, 31, 57):
        noise += amp * np.sin(u * k + r.uniform(0, 6) + 3 * np.sin(v * k * 1.3 + r.uniform(0, 6))) \
            * np.sin(v * k * 3.1 + r.uniform(0, 6) + np.sin(u * max(1, k // 2)))
        amp *= .68
    cloud = np.clip((noise - .15) * .75, 0, 1) * np.clip(1 - v * 1.5, 0, 1)
    sky += cloud[..., None] * (np.array((1.0, .92, .90)) - sky) * .85
    rgba = np.ones((h, w, 4))
    rgba[..., :3] = np.clip(sky, 0, 1)
    return _picture(name, rgba)


def _load(asset, faces):
    bpy.ops.object.select_all(action='DESELECT')
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(HERE, 'assets', asset, asset + '.gltf'))
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == 'MESH']
    for o in meshes:
        world = o.matrix_world.copy()
        o.parent = None
        o.data = o.data.copy()
        o.data.transform(world)
        o.matrix_world.identity()
    for o in new:
        if o.type != 'MESH':
            bpy.data.objects.remove(o)
    total = sum(len(o.data.polygons) for o in meshes)
    for o in meshes:
        if total > faces:
            mod = o.modifiers.new('allege', 'DECIMATE')
            mod.ratio = faces / total
            depsgraph = bpy.context.evaluated_depsgraph_get()
            data = bpy.data.meshes.new_from_object(o.evaluated_get(depsgraph))
            o.modifiers.clear()
            o.data = data
    pts = [v.co for o in meshes for v in o.data.vertices]
    lo = [min(p[i] for p in pts) for i in range(3)]
    hi = [max(p[i] for p in pts) for i in range(3)]
    for o in meshes:
        for v in o.data.vertices:
            v.co.x -= (lo[0] + hi[0]) / 2
            v.co.y -= (lo[1] + hi[1]) / 2
            v.co.z -= lo[2]
        for m in o.data.materials:
            for node in m.node_tree.nodes:
                if node.type == 'TEX_IMAGE' and node.image and max(node.image.size) > 512:
                    node.image.scale(512, 512)
                    node.image.pack()
    meshes_data = [o.data for o in meshes]
    for o in meshes:
        bpy.data.objects.remove(o)
    return meshes_data, [hi[i] - lo[i] for i in range(3)]


def prop(group, asset, pos, height=None, width=None, yaw=0, faces=5000):
    """Pose un objet scanné (pied à pos, taille par hauteur ou largeur) ; maillage partagé."""
    if asset not in _library:
        _library[asset] = _load(asset, faces)
    datas, size = _library[asset]
    k = height / size[2] if height else width / max(size[0], size[1])
    for data in datas:
        o = bpy.data.objects.new(f'{group}-{asset}', data)
        bpy.context.scene.collection.objects.link(o)
        o.location = (pos[0], -pos[2], pos[1])
        o.scale = (k, k, k)
        o.rotation_euler = (0, 0, math.radians(yaw))
        imported.setdefault(group, []).append(o)
