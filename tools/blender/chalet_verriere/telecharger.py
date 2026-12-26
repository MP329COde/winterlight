"""Télécharge de Poly Haven (CC0) les matières et objets utilisés par la scène (1k)."""
import json, os, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
TEXTURES = {'rough_linen': 1.0, 'curly_teddy_natural': .6, 'knitted_fleece': .5, 'wool_boucle': .5,
            'concrete_floor_worn_001': 3.0, 'snow_02': 2.0, 'rock_face': 2.0}
MODELS = ['namaqualand_boulder_02', 'namaqualand_boulder_05', 'brass_candleholders', 'ceramic_vase_01',
          'ceramic_vase_02', 'potted_plant_02', 'wooden_bowl_01', 'wooden_lantern_01',
          'jug_01', 'wicker_basket_01', 'brass_pot_01']


def fetch(url, path=None):
    request = urllib.request.Request(url, headers={'User-Agent': 'generic-client'})
    with urllib.request.urlopen(request, timeout=120) as response:
        data = response.read()
    if path:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'wb') as f:
            f.write(data)
    return data


def files(asset):
    return json.loads(fetch(f'https://api.polyhaven.com/files/{asset}'))


for asset, size in TEXTURES.items():
    folder = os.path.join(ROOT, 'content', 'textures', asset)
    if os.path.exists(os.path.join(folder, 'color.jpg')):
        continue
    info = files(asset)
    for name, key in (('color', 'Diffuse'), ('normal', 'nor_gl'), ('rough', 'Rough')):
        if key in info:
            fetch(info[key]['1k']['jpg']['url'], os.path.join(folder, name + '.jpg'))
    with open(os.path.join(folder, 'texture.json'), 'w') as f:
        json.dump({'source': 'polyhaven', 'license': 'CC0', 'size': size}, f, separators=(',', ':'))
    print('texture', asset)

for asset in MODELS:
    folder = os.path.join(HERE, 'assets', asset)
    if os.path.exists(folder):
        continue
    entry = files(asset)['gltf']['1k']['gltf']
    fetch(entry['url'], os.path.join(folder, asset + '.gltf'))
    for name, extra in entry['include'].items():
        target = os.path.normpath(os.path.join(folder, name))
        if not target.startswith(folder + os.sep):
            raise ValueError('chemin refusé : ' + name)
        fetch(extra['url'], target)
    print('modèle', asset)
