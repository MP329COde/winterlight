"""Pont Winterlight ↔ Blender.

Sans interface (lancé par Winterlight) :
    blender -b --factory-startup --python winterlight_bridge.py -- job.json
Blender ouvert : Édition > Préférences > Extensions > Installer depuis le disque, puis activer
« Winterlight Bridge ». Les modèles demandés par l'IA s'y construisent sous vos yeux, et le panneau
« Winterlight » (barre latérale N) renvoie la sélection vers l'éditeur.

Coordonnées des pièces : celles de Winterlight (mètres, y vers le haut).
"""
import ast
import builtins
import json
import math
import os
import queue
import secrets
import sys
import tempfile
import threading
import traceback
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

bl_info = {
    "name": "Winterlight Bridge",
    "author": "Winterlight",
    "version": (1, 2, 0),
    "blender": (4, 2, 0),
    "location": "Vue 3D > barre latérale > Winterlight",
    "description": "Modélisation pilotée par Winterlight et envoi des modèles vers son éditeur",
    "category": "Import-Export",
}

PORT = 9877
FEATURES = 5  # 3 : construction visible, scripts filtrés ; 4 : maison superposée à la photo
STEP = 0.12  # pause entre deux pièces dans Blender ouvert : on voit l'objet se monter
STATE = os.path.join(os.path.expanduser("~"), ".winterlight", "blender-bridge.json")
Y_UP = Matrix.Rotation(math.radians(90), 4, "X")  # l'export glTF annule exactement cette rotation


def _linear(channel):
    return channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4


def _color(value, fallback=(0.8, 0.8, 0.8)):
    try:
        text = str(value).lstrip("#")
        return tuple(_linear(int(text[i:i + 2], 16) / 255) for i in (0, 2, 4))
    except (ValueError, IndexError):
        return fallback


def _material(part, name, finishes=None):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    # Par type : dans un Blender traduit, le nœud ne s'appelle pas « Principled BSDF ».
    shader = next(node for node in material.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
    shader.inputs["Base Color"].default_value = (*_color(part.get("color", "#cccccc")), 1)
    shader.inputs["Roughness"].default_value = float(part.get("roughness", 0.6))
    shader.inputs["Metallic"].default_value = float(part.get("metalness", 0))
    if part.get("emissive"):
        shader.inputs["Emission Color"].default_value = (*_color(part["emissive"], (0, 0, 0)), 1)
        shader.inputs["Emission Strength"].default_value = float(part.get("emissiveIntensity", 1))
    opacity = float(part.get("opacity", 1))
    if opacity < 1:
        shader.inputs["Alpha"].default_value = opacity
        material.surface_render_method = "BLENDED"
    finish = (finishes or {}).get(part.get("finish"))
    if finish:
        tree = material.node_tree

        def picture(path, data=False):
            node = tree.nodes.new("ShaderNodeTexImage")
            image = bpy.data.images.load(path, check_existing=True)
            if data:
                image.colorspace_settings.name = "Non-Color"
            image.pack()  # le fichier temporaire disparaît après l'export
            node.image = image
            return node

        mix = tree.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs[0].default_value = 1.0
        tree.links.new(picture(finish["color"]).outputs["Color"], mix.inputs[6])
        mix.inputs[7].default_value = shader.inputs["Base Color"].default_value
        tree.links.new(mix.outputs[2], shader.inputs["Base Color"])
        bumps = tree.nodes.new("ShaderNodeNormalMap")
        tree.links.new(picture(finish["normal"], True).outputs["Color"], bumps.inputs["Color"])
        tree.links.new(bumps.outputs["Normal"], shader.inputs["Normal"])
    return material


def _box_uv(bm, size):
    """Uv en mètres par face dominante (mêmes veines et mailles que dans l'éditeur)."""
    layer = bm.loops.layers.uv.verify()
    extent = [max(v.co[k] for v in bm.verts) - min(v.co[k] for v in bm.verts) for k in range(3)]
    grain = extent.index(max(extent))  # le fil suit la plus grande dimension
    size *= min(3, max(1, extent[grain] / 2.5))  # pas de moiré sur les grandes surfaces
    for face in bm.faces:
        n = face.normal
        nx, ny, nz = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = loop.vert.co
            a, b = (0, 2) if ny >= nx and ny >= nz else (2, 1) if nx >= nz else (0, 1)
            if b == grain:
                a, b = b, a
            u, v = co[a], co[b]
            loop[layer].uv = (u / size, 1 - v / size)


def _rings(bm, rings, closed_ring=True):
    """Relie des anneaux successifs de même taille."""
    verts = [[bm.verts.new(point) for point in ring] for ring in rings]
    for low, high in zip(verts, verts[1:]):
        count = len(low)
        for i in range(count if closed_ring else count - 1):
            j = (i + 1) % count
            bm.faces.new((low[i], low[j], high[j], high[i]))
    return verts


def _prism(bm, outline, height):
    """Prisme droit d'un contour [x, z], centré sur y = 0."""
    if len(outline) < 3:
        raise ValueError("extrude : outline demande au moins trois points [x,z]")
    low = [bm.verts.new((x, -height / 2, z)) for x, z in outline]
    high = [bm.verts.new((x, height / 2, z)) for x, z in outline]
    bm.faces.new(low)
    bm.faces.new(list(reversed(high)))
    for i in range(len(outline)):
        j = (i + 1) % len(outline)
        bm.faces.new((low[i], low[j], high[j], high[i]))


def _geometry(bm, part):
    shape = part.get("shape", "box")
    size = [float(v) for v in part.get("size", (1, 1, 1))]
    segments = max(3, min(128, int(part.get("segments", 32))))
    if shape == "box":
        bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Diagonal((*size, 1)))
    elif shape == "sphere":
        bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=max(3, segments // 2), radius=0.5,
                                  matrix=Matrix.Diagonal((*size, 1)) @ Matrix.Rotation(math.radians(-90), 4, "X"))
    elif shape in ("cylinder", "cone"):
        bmesh.ops.create_cone(bm, cap_ends=True, segments=segments, radius1=0.5, radius2=0.0 if shape == "cone" else 0.5, depth=1,
                              matrix=Matrix.Diagonal((*size, 1)) @ Matrix.Rotation(math.radians(-90), 4, "X"))
    elif shape == "plane":
        w, d = size[0] / 2, size[2] / 2
        bm.faces.new([bm.verts.new(p) for p in ((-w, 0, d), (w, 0, d), (w, 0, -d), (-w, 0, -d))])
    elif shape == "torus":
        outer, tube = size[0] / 2, max(0.002, size[1] / 2)
        major = max(outer - tube, tube)
        rings = []
        for i in range(segments):
            a = 2 * math.pi * i / segments
            rings.append([((major + tube * math.cos(b)) * math.cos(a), tube * math.sin(b), -(major + tube * math.cos(b)) * math.sin(a))
                          for b in (2 * math.pi * k / 16 for k in range(16))])
        _rings(bm, rings + rings[:1])
    elif shape == "lathe":
        profile = [(max(0.0, float(r)), float(y)) for r, y in part.get("profile", [])][:200]
        if len(profile) < 2:
            raise ValueError("lathe : profile demande au moins deux points [rayon, hauteur]")
        _rings(bm, [[(r * math.cos(a), y, -r * math.sin(a)) for a in (2 * math.pi * i / segments for i in range(segments))]
                    for r, y in profile])
    elif shape == "tube":
        points = [Vector([float(v) for v in p]) for p in part.get("points", [])][:200]
        if len(points) < 2:
            raise ValueError("tube : points demande au moins deux points [x,y,z]")
        radius = float(part.get("radius", 0.02))
        rings, side = [], None
        for i, point in enumerate(points):
            direction = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
            reference = side or (Vector((0, 1, 0)) if abs(direction.y) < 0.9 else Vector((1, 0, 0)))
            side = (reference - direction * reference.dot(direction)).normalized()
            other = direction.cross(side)
            rings.append([point + (side * math.cos(a) + other * math.sin(a)) * radius for a in (2 * math.pi * k / 12 for k in range(12))])
        verts = _rings(bm, rings)
        bm.faces.new(list(reversed(verts[0])))
        bm.faces.new(verts[-1])
    elif shape == "star":
        sides = max(3, min(32, int(part.get("sides", 5))))
        inner = float(part.get("inner", 0.45))
        _prism(bm, [(math.sin(math.pi * i / sides) * (inner if i % 2 else 1) * size[0] / 2,
                     -math.cos(math.pi * i / sides) * (inner if i % 2 else 1) * size[2] / 2) for i in range(sides * 2)], size[1])
    elif shape == "extrude":
        _prism(bm, [(float(x), float(z)) for x, z in part.get("outline", [])][:200], size[1])
    else:
        raise ValueError("forme inconnue : %s" % shape)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bevel = float(part.get("bevel", 0))
    if bevel > 0 and shape in ("box", "cylinder", "cone"):
        sharp = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(35)]
        bmesh.ops.bevel(bm, geom=sharp, offset=min(bevel, min(size) * 0.45), segments=3, affect="EDGES", profile=0.5, clamp_overlap=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)


def build_steps(name, parts, collection, objects, finishes=None):
    """Construit les pièces une à une dans la collection ; rend la main après chacune."""
    for index, part in enumerate(parts[:200]):
        mesh = bpy.data.meshes.new("%s-%d" % (name, index))
        bm = bmesh.new()
        try:
            _geometry(bm, part)
            finish = (finishes or {}).get(part.get("finish"))
            if finish:
                bm.normal_update()
                _box_uv(bm, float(finish.get("size", 1)))
            bm.to_mesh(mesh)
        finally:
            bm.free()
        smooth = part.get("smooth", part.get("shape") in ("sphere", "torus", "lathe", "tube"))
        for polygon in mesh.polygons:
            polygon.use_smooth = bool(smooth)
        mesh.materials.append(_material(part, mesh.name, finishes))
        repeat = part.get("repeat") or {}
        count = max(1, min(64, int(repeat.get("count", 1))))
        position = Vector([float(v) for v in part.get("position", (0, 0, 0))])
        rotation = Euler([math.radians(float(v)) for v in part.get("rotation", (0, 0, 0))], "ZYX").to_matrix().to_4x4()
        for copy in range(count):
            obj = bpy.data.objects.new("%s-%d-%d" % (name, index, copy), mesh)
            local = Matrix.Translation(position) @ rotation
            if repeat.get("around"):
                local = Matrix.Rotation(2 * math.pi * copy / count, 4, "Y") @ local
            elif repeat.get("offset"):
                local = Matrix.Translation(Vector([float(v) for v in repeat["offset"]]) * copy) @ local
            obj.matrix_world = Y_UP @ local
            collection.objects.link(obj)
            objects.append(obj)
        yield "%s : pièce %d/%d (%s)" % (name, index + 1, min(len(parts), 200), part.get("name") or part.get("shape", "box"))
    if not objects:
        raise ValueError("aucune pièce à construire")


def build(name, parts, collection, finishes=None):
    objects = []
    for _ in build_steps(name, parts, collection, objects, finishes):
        pass
    return objects


def export(objects, path):
    for obj in bpy.context.view_layer.objects:
        obj.select_set(False)
    for obj in objects:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_apply=True)


def open_model(path):
    """Importe un .glb dans le fichier ouvert, dans sa propre collection."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    objects = [o for o in bpy.data.objects if o not in before]
    for obj in bpy.context.view_layer.objects:
        obj.select_set(obj in objects)
    return objects


# --- Scripts : filtre pour l'exécution sans confirmation --------------------------------------
# Un filtre, pas une isolation étanche : il refuse tout ce qui touche aux fichiers, au réseau et au système.
SAFE_MODULES = {"bpy", "bmesh", "math", "mathutils", "random"}
BANNED_NAMES = {"open", "exec", "eval", "compile", "getattr", "setattr", "delattr", "globals", "locals", "vars", "input",
                "breakpoint", "memoryview", "help", "exit", "quit", "object", "type", "super", "dir"}
BANNED_ATTRS = {"app", "utils", "path", "libraries", "texts", "text", "wm", "script", "preferences", "extensions", "file",
                "image", "images", "sound", "sounds", "render", "movieclips", "fonts", "cache_files", "window_manager",
                "handlers", "timers", "msgbus", "driver", "drivers", "driver_add", "driver_namespace", "expression",
                "filepath", "filepath_raw", "directory", "load", "open", "save", "save_render", "export", "export_scene",
                "export_mesh", "export_anim", "import_scene", "import_mesh", "import_curve", "run", "format", "format_map",
                "register_class", "types", "props", "ui_units_x"}
BANNED_PREFIXES = ("_", "gi_", "cr_", "ag_", "f_", "tb_", "co_", "func_", "export_", "import_")
SAFE_BUILTINS = ("abs all any bool chr dict divmod enumerate filter float hash int isinstance iter len list map max min "
                 "next ord pow print range repr reversed round set slice sorted str sum tuple zip None True False "
                 "Exception ValueError TypeError KeyError IndexError ZeroDivisionError StopIteration").split()


def check_script(code):
    """Lève ValueError avec la ligne fautive si le script sort du cadre autorisé."""
    def refuse(node, what):
        raise ValueError("script refusé ligne %d : %s. Utilisez part({...}), bpy.data.meshes/objects, bmesh, bpy.ops.mesh/object/transform." % (getattr(node, "lineno", 0), what))

    def banned(name):
        return name in BANNED_ATTRS or name.startswith(BANNED_PREFIXES)

    for node in ast.walk(ast.parse(code)):
        if isinstance(node, ast.Import):
            for alias in node.names:
                if alias.name not in SAFE_MODULES or (alias.asname or "").startswith("_"):
                    refuse(node, "import de « %s »" % alias.name)
        elif isinstance(node, ast.ImportFrom):
            parts = (node.module or "").split(".")
            if node.level or parts[0] not in SAFE_MODULES or any(banned(p) for p in parts[1:]):
                refuse(node, "import de « %s »" % node.module)
            for alias in node.names:
                if alias.name == "*" or banned(alias.name):
                    refuse(node, "import de « %s »" % alias.name)
        elif isinstance(node, ast.Attribute):
            if banned(node.attr):
                refuse(node, "accès à « .%s »" % node.attr)
        elif isinstance(node, ast.Name):
            if node.id in BANNED_NAMES or node.id.startswith("__"):
                refuse(node, "usage de « %s »" % node.id)
        elif isinstance(node, ast.Constant) and isinstance(node.value, str) and "__" in node.value:
            refuse(node, "chaîne contenant « __ »")
        elif isinstance(node, (ast.AsyncFunctionDef, ast.Await, ast.ClassDef)):
            refuse(node, "construction non autorisée")


def _safe_import(name, *args, **kwargs):
    if name.split(".")[0] not in SAFE_MODULES:
        raise ImportError("module non autorisé : %s" % name)
    return builtins.__import__(name, *args, **kwargs)


def run_script(job, collection):
    code = job["code"]
    if job.get("strict"):
        check_script(code)

    def part(spec=None, **more):
        """Ajoute une pièce décrite comme pour build_model (coordonnées Winterlight, y vers le haut)."""
        return build(str(job.get("name") or "piece"), [dict(spec or {}, **more)], collection, job.get("finishes"))

    scope = {"bpy": bpy, "bmesh": bmesh, "math": math, "Vector": Vector, "Matrix": Matrix, "Euler": Euler,
             "part": part, "OUTPUT": job["output"]}
    if job.get("strict"):
        safe = {name: getattr(builtins, name) for name in SAFE_BUILTINS if hasattr(builtins, name)}
        safe["__import__"] = _safe_import
        scope["__builtins__"] = safe
    before = set(bpy.data.objects)
    # Les IA écrivent les noms anglais (« Principled BSDF ») : pas de traduction pendant le script.
    view = bpy.context.preferences.view
    translate = view.use_translate_new_dataname
    view.use_translate_new_dataname = False
    try:
        exec(compile(code, "<winterlight>", "exec"), scope)
    except Exception as error:  # la ligne fautive est rendue à l'IA pour qu'elle corrige
        lines = [frame.lineno for frame in traceback.extract_tb(error.__traceback__) if frame.filename == "<winterlight>"]
        where = ""
        if lines:
            source = code.splitlines()
            where = " (ligne %d : %s)" % (lines[-1], source[lines[-1] - 1].strip()[:160])
        raise ValueError("%s : %s%s" % (type(error).__name__, error, where)) from None
    finally:
        view.use_translate_new_dataname = translate
    objects = [o for o in bpy.data.objects if o not in before and o.type in ("MESH", "CURVE", "FONT")]
    if not objects:
        raise ValueError("le script n'a créé aucun objet")
    return objects


def _collection(name):
    """Collection de l'objet ; une version précédente du même objet est remplacée."""
    title = "Winterlight %s" % name
    old = bpy.data.collections.get(title)
    if old:
        for obj in list(old.objects):
            bpy.data.objects.remove(obj)
        bpy.data.collections.remove(old)
    collection = bpy.data.collections.new(title)
    bpy.context.scene.collection.children.link(collection)
    return collection


def _views():
    for window in getattr(bpy.context.window_manager, "windows", []):
        for area in window.screen.areas:
            if area.type == "VIEW_3D":
                yield window, area


def show(objects, message):
    """Cadre l'objet en cours, affiche les matériaux et l'étape dans la vue 3D."""
    for obj in bpy.context.view_layer.objects:
        obj.select_set(obj in objects)
    for window, area in _views():
        area.header_text_set("Winterlight — %s" % message if message else None)
        space = area.spaces.active
        if space.shading.type == "SOLID":
            space.shading.type = "MATERIAL"
        region = next((r for r in area.regions if r.type == "WINDOW"), None)
        if region and objects:
            with bpy.context.temp_override(window=window, area=area, region=region):
                bpy.ops.view3d.view_selected()
        area.tag_redraw()


# --- Maison d'après photo : maillages nommés, caméra de la photo, photo en fond, rendu superposable ---

def _to_blender(point):
    return Vector((point[0], -point[2], point[1]))


def _mesh(name, verts, faces):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([_to_blender(v) for v in verts], [], faces)
    mesh.validate()
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    return mesh


def _camera(spec, photo, collection):
    """La caméra de la photo, avec la photo affichée devant à moitié : on voit la superposition."""
    data = bpy.data.cameras.new("Caméra photo")
    data.sensor_fit = "VERTICAL"
    data.angle_y = math.radians(spec["fov"])
    camera = bpy.data.objects.new("Caméra photo", data)
    camera.location = _to_blender(spec["position"])
    camera.rotation_euler = (_to_blender(spec["target"]) - camera.location).to_track_quat("-Z", "Y").to_euler()
    collection.objects.link(camera)
    if photo:
        data.show_background_images = True
        background = data.background_images.new()
        background.image = bpy.data.images.load(photo, check_existing=False)
        background.alpha = 0.45
        background.display_depth = "FRONT"
    scene = bpy.context.scene
    scene.camera = camera
    scene.render.resolution_x = int(spec.get("width", 1344))
    scene.render.resolution_y = int(round(spec.get("width", 1344) / spec.get("aspect", 16 / 9)))
    scene.render.resolution_percentage = 100
    return camera


def _light(collection):
    data = bpy.data.lights.new("Soleil", "SUN")
    data.energy = 2.5
    data.color = (0.85, 0.9, 1.0)
    sun = bpy.data.objects.new("Soleil", data)
    sun.rotation_euler = (math.radians(50), 0, math.radians(25))
    collection.objects.link(sun)
    world = bpy.context.scene.world or bpy.data.worlds.new("Ciel")
    bpy.context.scene.world = world
    world.use_nodes = True
    node = next((n for n in world.node_tree.nodes if n.type == "BACKGROUND"), None)
    if node:
        node.inputs["Color"].default_value = (0.25, 0.3, 0.42, 1)
        node.inputs["Strength"].default_value = 1.0


def _look_through():
    for window, area in _views():
        space = area.spaces.active
        space.shading.type = "MATERIAL"
        space.region_3d.view_perspective = "CAMERA"
        space.overlay.show_floor = False
        area.tag_redraw()


def _project(obj, photo, materials):
    """La photo projetée sur la pièce depuis la caméra : à ce point de vue, le rendu est la photo."""
    from bpy_extras.object_utils import world_to_camera_view

    if "photo" not in materials:
        material = bpy.data.materials.new("Photo projetée")
        material.use_nodes = True
        nodes, links = material.node_tree.nodes, material.node_tree.links
        shader = next(node for node in nodes if node.type == "BSDF_PRINCIPLED")
        image = nodes.new("ShaderNodeTexImage")
        image.image = bpy.data.images.load(photo, check_existing=True)
        image.extension = "EXTEND"
        shader.inputs["Base Color"].default_value = (0, 0, 0, 1)
        shader.inputs["Specular IOR Level"].default_value = 0
        shader.inputs["Roughness"].default_value = 1
        links.new(image.outputs["Color"], shader.inputs["Emission Color"])
        shader.inputs["Emission Strength"].default_value = 1
        materials["photo"] = material
    scene, view = bpy.context.scene, bpy.context.scene.camera
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    # Assez de sommets pour que la projection ne se déforme pas sur les grandes faces.
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=5, use_grid_fill=True)
    layer = bm.loops.layers.uv.verify()
    bpy.context.view_layer.update()
    for face in bm.faces:
        for loop in face.loops:
            spot = world_to_camera_view(scene, view, obj.matrix_world @ loop.vert.co)
            loop[layer].uv = (spot.x, spot.y)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.materials.clear()
    obj.data.materials.append(materials["photo"])


def house_steps(job, collection, objects):
    spec = job["house"]
    for obj in list(bpy.context.scene.collection.objects):
        bpy.data.objects.remove(obj)
    _camera(spec["camera"], spec.get("photo"), collection)
    _light(collection)
    _look_through()
    materials = {}
    meshes = spec["meshes"][:900]
    for index, item in enumerate(meshes):
        name = str(item.get("name") or item.get("kind"))[:50]
        mesh = _mesh(name, item["verts"], item["faces"])
        obj = bpy.data.objects.new(name, mesh)
        collection.objects.link(obj)
        for i, cut in enumerate(item.get("cuts") or []):
            cutter = bpy.data.objects.new("Découpe", _mesh("Découpe", cut["verts"], cut["faces"]))
            collection.objects.link(cutter)
            modifier = obj.modifiers.new("Trou %d" % i, "BOOLEAN")
            modifier.operation = "DIFFERENCE"
            modifier.solver = "EXACT"
            modifier.object = cutter
            with bpy.context.temp_override(object=obj, active_object=obj):
                bpy.ops.object.modifier_apply(modifier=modifier.name)
            bpy.data.objects.remove(cutter)
        key = json.dumps(item.get("material") or {}, sort_keys=True)
        if key not in materials:
            materials[key] = _material(item.get("material") or {}, "Matière %d" % len(materials), job.get("finishes"))
        obj.data.materials.clear()
        obj.data.materials.append(materials[key])
        finish = (job.get("finishes") or {}).get((item.get("material") or {}).get("finish"))
        if finish:
            bm = bmesh.new()
            bm.from_mesh(obj.data)
            bm.normal_update()
            # Uv en mètres, sans étirement : les lames et le crépi gardent leur grain.
            layer = bm.loops.layers.uv.verify()
            size = float(finish.get("size", 1))
            for face in bm.faces:
                n = face.normal
                for loop in face.loops:
                    co = loop.vert.co
                    u, v = (co.x, co.z) if abs(n.y) >= max(abs(n.x), abs(n.z)) else (co.y, co.z) if abs(n.x) >= abs(n.z) else (co.x, co.y)
                    loop[layer].uv = (u / size, v / size)
            bm.to_mesh(obj.data)
            bm.free()
        if spec.get("project") and spec.get("photo"):
            _project(obj, spec["photo"], materials)
        objects.append(obj)
        # Les petites pièces (lames, joints) arrivent par paquets, les grandes une à une.
        if item.get("kind") not in ("trim",) or index % 12 == 0:
            _look_through()
            yield "Maison : %d/%d — %s" % (index + 1, len(meshes), name)
    if spec.get("render"):
        scene = bpy.context.scene
        scene.render.engine = "BLENDER_EEVEE"
        scene.render.film_transparent = True
        scene.render.image_settings.file_format = "PNG"
        scene.render.image_settings.color_mode = "RGBA"
        scene.view_settings.view_transform = "Standard"
        scene.render.filepath = spec["render"]
        yield "Maison : rendu de comparaison"
        bpy.ops.render.render(write_still=True)


def live_steps(job):
    """Comme run_job, en montrant le montage ; rend la main à Blender entre deux pièces."""
    name = str(job.get("name") or "modele")[:60]
    collection = _collection(name)
    if job.get("house"):
        objects = []
        for message in house_steps(job, collection, objects):
            for window, area in _views():
                area.header_text_set("Winterlight — %s" % message)
            yield
        export(objects, job["output"])
        return {"ok": True, "objects": len(objects)}
    if job.get("code"):
        objects = run_script(job, collection)
    else:
        objects = []
        for message in build_steps(name, job.get("parts") or [], collection, objects, job.get("finishes")):
            show(objects, message)
            yield
    show(objects, "")
    export(objects, job["output"])
    return {"ok": True, "objects": len(objects)}


def run_job(job, live=False):
    """job : {name, parts}, {name, code}, {open: chemin} ou {pull: true} ; output : .glb à écrire."""
    if job.get("open"):
        return {"ok": True, "objects": len(open_model(job["open"]))}
    if job.get("pull"):
        objects = list(bpy.context.selected_objects)
        if not objects:
            raise ValueError("aucun objet sélectionné dans Blender")
        export(objects, job["output"])
        return {"ok": True, "objects": len(objects)}
    name = str(job.get("name") or "modele")[:60]
    collection = _collection(name)
    if job.get("house"):
        objects = []
        for _ in house_steps(job, collection, objects):
            pass
    else:
        objects = run_script(job, collection) if job.get("code") else build(name, job.get("parts") or [], collection, job.get("finishes"))
    export(objects, job["output"])
    return {"ok": True, "objects": len(objects)}


# --- Blender ouvert : serveur local, travail exécuté sur le fil principal --------------------------

_jobs = queue.Queue()
_server = None
_token = None


_current = None  # (générateur, réponse) du montage en cours


def _pump():
    global _current
    if _current is None:
        if _jobs.empty():
            return 0.2
        job, done = _jobs.get()
        if job.get("open") or job.get("pull"):
            try:
                done["result"] = run_job(job, live=True)
            except Exception as error:  # rapporté au demandeur
                traceback.print_exc()
                done["result"] = {"ok": False, "error": str(error)}
            done["event"].set()
            return 0.05
        _current = (live_steps(job), done)
    steps, done = _current
    try:
        next(steps)
        return STEP
    except StopIteration as end:
        done["result"] = end.value
    except Exception as error:
        traceback.print_exc()
        done["result"] = {"ok": False, "error": str(error)}
    _current = None
    done["event"].set()
    return 0.05


class _Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def _send(self, status, body):
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        # Le jeton (fichier lisible par le seul utilisateur) interdit tout appel depuis une page web.
        if not secrets.compare_digest(self.headers.get("X-Winterlight-Token", ""), _token or ""):
            return self._send(403, {"ok": False, "error": "jeton refusé"})
        job = json.loads(self.rfile.read(min(int(self.headers.get("Content-Length", 0)), 4 << 20)) or b"{}")
        if job.get("ping"):
            return self._send(200, {"ok": True, "blender": bpy.app.version_string, "features": FEATURES})
        done = {"event": threading.Event()}
        _jobs.put((job, done))
        if not done["event"].wait(180):
            return self._send(504, {"ok": False, "error": "Blender ne répond pas"})
        self._send(200, done["result"])


class WINTERLIGHT_OT_send(bpy.types.Operator):
    bl_idname = "winterlight.send"
    bl_label = "Envoyer la sélection à Winterlight"
    model_name: bpy.props.StringProperty(name="Nom", default="modele")
    port: bpy.props.IntProperty(name="Port de l'éditeur", default=5174)

    def invoke(self, context, event):
        if context.active_object:
            self.model_name = context.active_object.name
        return context.window_manager.invoke_props_dialog(self)

    def execute(self, context):
        objects = list(context.selected_objects)
        if not objects:
            self.report({"ERROR"}, "Sélectionnez au moins un objet")
            return {"CANCELLED"}
        path = os.path.join(tempfile.mkdtemp(), "modele.glb")
        export(objects, path)
        with open(path, "rb") as handle:
            data = handle.read()
        url = "http://127.0.0.1:%d/__editor/models?name=%s.glb" % (self.port, urllib.request.quote(self.model_name))
        request = urllib.request.Request(url, data=data, method="POST",
                                         headers={"Content-Type": "application/octet-stream", "X-Winterlight-Editor": "1"})
        try:
            urllib.request.urlopen(request, timeout=30).close()
        except Exception as error:
            self.report({"ERROR"}, "Éditeur injoignable (npm run editor) : %s" % error)
            return {"CANCELLED"}
        self.report({"INFO"}, "Modèle envoyé : il apparaît dans la bibliothèque de l'éditeur")
        return {"FINISHED"}


class WINTERLIGHT_PT_panel(bpy.types.Panel):
    bl_label = "Winterlight"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "Winterlight"

    def draw(self, context):
        self.layout.label(text="Pont actif sur le port %d" % PORT if _server else "Pont inactif")
        self.layout.operator(WINTERLIGHT_OT_send.bl_idname)


def register():
    global _server, _token
    for cls in (WINTERLIGHT_OT_send, WINTERLIGHT_PT_panel):
        bpy.utils.register_class(cls)
    _token = secrets.token_hex(24)
    try:
        _server = ThreadingHTTPServer(("127.0.0.1", PORT), _Handler)
    except OSError:
        traceback.print_exc()
        return
    os.makedirs(os.path.dirname(STATE), mode=0o700, exist_ok=True)
    with os.fdopen(os.open(STATE, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w") as handle:
        json.dump({"port": PORT, "token": _token}, handle)
    threading.Thread(target=_server.serve_forever, daemon=True).start()
    bpy.app.timers.register(_pump, persistent=True)


def unregister():
    global _server
    if _server:
        _server.shutdown()
        _server.server_close()
        _server = None
        if os.path.exists(STATE):
            os.remove(STATE)
    if bpy.app.timers.is_registered(_pump):
        bpy.app.timers.unregister(_pump)
    for cls in (WINTERLIGHT_PT_panel, WINTERLIGHT_OT_send):
        bpy.utils.unregister_class(cls)


def serve(path=None):
    """Blender lancé par Winterlight : active le pont (à la place d'une extension plus ancienne) et ouvre le modèle."""
    installed = sys.modules.get("winterlight_bridge")
    if installed and getattr(installed, "FEATURES", 1) < FEATURES:
        installed.unregister()
        register()
    elif not hasattr(bpy.types, "WINTERLIGHT_PT_panel"):
        register()
    # L'écran d'accueil cacherait le montage : masqué pour ce lancement, réglage rétabli ensuite.
    view = bpy.context.preferences.view
    splash = view.show_splash
    view.show_splash = False
    def later():
        view.show_splash = splash
        cube = bpy.data.objects.get("Cube")
        if cube and not bpy.data.filepath:
            bpy.data.objects.remove(cube)
        if path:
            open_model(path)
        return None
    bpy.app.timers.register(later, first_interval=0.5)


def install():
    """Installe et active l'extension dans les préférences de l'utilisateur."""
    bpy.ops.preferences.addon_install(overwrite=True, filepath=os.path.abspath(__file__))
    bpy.ops.preferences.addon_enable(module="winterlight_bridge")
    bpy.ops.wm.save_userpref()


if __name__ == "__main__" and "--" in sys.argv and "--serve" in sys.argv:
    index = sys.argv.index("--serve")
    serve(sys.argv[index + 1] if len(sys.argv) > index + 1 else None)
elif __name__ == "__main__" and "--" in sys.argv and "--install" in sys.argv:
    install()
    print("WINTERLIGHT_RESULT " + json.dumps({"ok": True}))
elif __name__ == "__main__" and "--" in sys.argv:
    try:
        with open(sys.argv[sys.argv.index("--") + 1], encoding="utf-8") as source:
            job_file = json.load(source)
        bpy.ops.wm.read_factory_settings(use_empty=True)
        print("WINTERLIGHT_RESULT " + json.dumps(run_job(job_file)))
    except Exception as failure:  # rapporté à Winterlight
        traceback.print_exc()
        print("WINTERLIGHT_RESULT " + json.dumps({"ok": False, "error": str(failure)}))
