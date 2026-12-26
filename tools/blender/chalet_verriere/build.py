"""Construit la scène « chalet à la verrière » : modèles GLB puis content/scenes/<id>.json.

    blender --background --factory-startup --python tools/blender/chalet_verriere/build.py
"""
import json, math, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import lib, materials, architecture, mobilier, exterieur, extras, details, finitions

SCENE = 'chalet-verriere-lac'

bpy.ops.wm.read_factory_settings(use_empty=True)
materials.make()
extras.make_cards()
architecture.build()
mobilier.build()
exterieur.build()
details.build()
finitions.build()

models = []
for group in ('arch', 'mobilier', 'exterieur', 'ciel', 'decor'):
    path = f'content/models/verriere-{group}.glb'
    lib.export(group, os.path.join(lib.ROOT, path), extras.imported.get(group, ()))
    models.append((group, path))

elements = []


def add(id, type, position, params=None, name=None, rotation=(0, 0, 0), **extra):
    elements.append({'id': id, 'type': type, 'position': [round(v, 3) for v in position], 'rotation': list(rotation),
                     'scale': [1, 1, 1], 'params': params or {}, **({'name': name} if name else {}), **extra})


names = {'arch': 'Architecture', 'mobilier': 'Mobilier', 'exterieur': 'Lac et forêt', 'ciel': 'Ciel', 'decor': 'Guirlandes'}
for group, path in models:
    add(group, 'model', (0, 0, 0), {'castShadow': group not in ('ciel', 'exterieur', 'decor')}, names[group], model=path)
# La neige tombe dehors seulement : un repère invisible déclare la pièce (abri).
add('abri', 'model', (5.2, -.5, -8.5), {'castShadow': False, 'shelterWidth': 25, 'shelterHeight': 9, 'shelterDepth': 22},
    'Abri contre la neige', model='content/models/verriere-ciel.glb')
elements[-1]['scale'] = [.001, .001, .001]

add('sapin', 'tree', (0, 0, -13.6), {'model': 'fraser', 'height': 5.75, 'palette': 'nordic', 'lightColor': 'warm', 'bulbs': 400, 'lights': False}, 'Grand sapin')
add('petit-sapin', 'tree', (-6.15, .25, -7.9), {'model': 'nordmann', 'height': 1.55, 'palette': 'classic', 'bulbs': 130, 'ornaments': False}, 'Petit sapin')

for i, (x, z, h, r) in enumerate(((-.82, -7.92, .3, .065), (-.62, -8.1, .22, .06), (-.6, -7.85, .15, .06))):
    add(f'bougie-{i + 1}', 'candle', (x, .5, z), {'height': h, 'radius': r}, f'Bougie {i + 1}')
add('feu', 'brazier', (1.93, .58, -10.45), {'size': .72, 'lit': True, 'glow': .2, 'smoke': False}, 'Feu de la cheminée')


def light(id, position, color, intensity, distance, name, **extra):
    add(id, 'light', position, {'color': color, 'intensity': intensity, 'distance': distance, **extra}, name)


light('lueur-feu', (1.9, 1.4, -9.4), '#ff8a3a', 9, 7, 'Lueur du feu', motion='flicker')
light('lueur-sapin', (0, 2.4, -11.6), '#ffbe72', 5, 6, 'Lueur du sapin')
light('salon', (.2, 5.6, -6.5), '#ffe6cc', 40, 16, 'Salon', kind='spot', angle=1.15, penumbra=.9, castShadow=True)
light('salon-fond', (-.5, 6.5, -11.5), '#e8edff', 30, 14, 'Volume')
light('plafond-g', (-3.6, 6.6, -10), '#ffdcb4', 10, 8, 'Spots gauche')
light('plafond-d', (5, 6.6, -8), '#ffdcb4', 14, 9, 'Spots droite')
light('mezzanine', (8, 6.6, -15), '#ffd6a8', 18, 9, 'Étage')
for i, x in enumerate((5.35, 6.8, 8.1)):
    light(f'suspension-{i + 1}', (x, 2.3, -15), '#ffb765', 6, 6, f'Suspension {i + 1}')
light('cuisine', (10.5, 2.9, -17.6), '#ffd09a', 12, 7, 'Cuisine')
light('entree', (3.0, 3.0, -16), '#ffc485', 7, 6, 'Escalier')
light('etage-mur', (9, 7.4, -15.5), '#ffdcae', 9, 7, 'Mur de l’étage')
light('jour-baie', (-4.2, 3.4, -10.5), '#d5e4ff', 22, 10, 'Jour de la baie')
light('jour-fond', (-2.6, 4.5, -15.5), '#d5e4ff', 16, 9, 'Jour du fond')
light('droite', (10, 3.0, -8), '#ffcf9c', 14, 9, 'Parquet')

doc = {
    'format': 1, 'id': SCENE, 'base': 'empty', 'label': {'fr': 'Chalet à la verrière sur le lac', 'en': 'Lakeside glass chalet'},
    'camera': {'position': [0, 2.8, 0], 'target': [0, 2.8, -10], 'fov': 50},
    'settings': {'skyMood': 'dusk', 'look': 'natural', 'exposure': 1.5, 'envIntensity': 1.25, 'colorTemperature': -.07, 'saturation': 1.0, 'contrast': 1.04, 'snow': True, 'fog': False,
                 'particles': 900, 'snowSpeed': .5, 'wind': 0, 'lightColor': 'warm', 'lightAnimation': 'steady', 'treeGarlandModel': 'none', 'treeTrimModel': 'none', 'treeTopperModel': 'none', 'bloomStrength': .2},
    'elements': elements, 'remove': ['studio-ground']
}
with open(os.path.join(lib.ROOT, 'content', 'scenes', SCENE + '.json'), 'w') as f:
    json.dump(doc, f, ensure_ascii=False, indent=2)
print('SCENE', len(elements))
