// Maisons de départ de l'atelier : chacune est un plan complet, à peaufiner ensuite. Module pur.
import { BAY_MODELS, spreadWindows, styleFacade } from './plan.js';
import { bay, block, chimney, dress, feature, gableWindow, make } from './templates-kit.js';
import { moreTemplates } from './templates-more.js';
import { lifesize } from './lifesize.js';

function templates() {
  const out = [];
  const add = (id, label, text, plan) => out.push({ id, label, text, plan: make(label, plan) });

  let v = block('v1', 4.6, 3.6, { floors: 1, height: 2, pitch: 44, cover: 'slate' });
  add('cottage', 'Cottage enduit', 'Petite maison de plain-pied, volets et cheminée.', { blocks: [v],
    openings: [...dress(v, { shutters: true, width: .65 }), gableWindow(v, 2.25)], features: [chimney()], decor: { eaves: true, frames: false } });

  v = block('v1', 6, 4.4, { floors: 2, wall: 'planks', wallColor: '#8a5a38', pitch: 28, overhang: .75, cover: 'planks', axis: 'z' });
  add('chalet', 'Chalet à balcon', 'Grand toit débordant, balcon de bois et soubassement de pierre.', { blocks: [v], base: { height: .9, finish: 'stone' },
    openings: [...dress(v, { shutters: true, width: .7, front: { count: 3 } }), gableWindow(v, 3.4, { shape: 'classic', width: .7, height: .6 })],
    features: [feature('balcony', { width: 5.4, y: 1.65 }), chimney('v1', .6, -.2)], decor: { eaves: true, gables: true } });

  v = block('v1', 5.4, 4, { floors: 2, wall: 'timbered', pitch: 52, cover: 'tile', axis: 'z' });
  add('colombage', 'Maison alsacienne', 'Colombages, toit pentu de tuiles et fenêtres à petits carreaux.', { blocks: [v], trim: '#4c2f20',
    openings: [...dress(v, { shape: 'georgian', width: .6 }), gableWindow(v, 3.5, { shape: 'georgian', width: .6, height: .7 })],
    features: [chimney()], decor: { frames: true, gables: true, colors: 'warm' } });

  v = block('v1', 9, 3.6, { floors: 1, height: 2.2, wall: 'drystone', pitch: 36, cover: 'tile' });
  add('longere', 'Longère de pierre', 'Longue maison basse en pierre, lucarnes au toit.', { blocks: [v], trim: '#5a4a3a',
    openings: dress(v, { width: .65, height: .85, front: { count: 6 }, frame: '#d8d0c0' }),
    features: [feature('dormer', { x: -2.2 }), feature('dormer', { x: 2.2 }), chimney('v1', .8, 0), chimney('v1', -.8, 0)], decor: { eaves: true } });

  v = block('v1', 7, 4.6, { floors: 2, height: 3.5, wall: 'brick', roof: 'hip', pitch: 36, cover: 'slate' });
  add('manoir', 'Manoir de brique', 'Façade symétrique, toit à quatre pans et auvent d’entrée.', { blocks: [v], base: { height: .7, finish: 'ashlar' }, trim: '#e9e2d0',
    openings: dress(v, { shape: 'arched', width: .7, height: 1.05, front: { count: 5 }, decor: 'wreath' }),
    features: [feature('porch', { width: 2, y: 1.85, depth: .9 }), chimney('v1', .55, 0), chimney('v1', -.55, 0)], decor: { eaves: true } });

  v = block('v1', 4.2, 3.4, { floors: 1, height: 1.9, wall: 'logs', pitch: 34, overhang: .5, cover: 'planks', axis: 'z' });
  add('cabane', 'Cabane en rondins', 'Refuge de rondins sous une épaisse neige.', { blocks: [v], snow: 1,
    openings: [...dress(v, { width: .6, height: .7, sides: { count: 1 }, front: { count: 3 } })], features: [chimney('v1', .5, -.4)], decor: { eaves: true, icicles: true } });

  v = block('v1', 5.6, 4, { floors: 2, wall: 'siding', wallColor: '#8e2a22', pitch: 46, cover: 'metal' });
  add('nordique', 'Maison nordique', 'Bardage rouge, encadrements blancs.', { blocks: [v], trim: '#f4f0e6',
    openings: [...dress(v, { shape: 'georgian', width: .65, frame: '#ffffff' }), gableWindow(v, 3.5)], features: [chimney()], decor: { eaves: true, gables: true, colors: 'cold' } });

  const main = block('v1', 5.5, 4, { x: -1.6, floors: 2, height: 3.2, wall: 'plaster', wallColor: '#e9e4d8', roof: 'flat' });
  const wing = block('v2', 3.6, 4.6, { x: 2.95, z: .5, height: 2.2, wall: 'siding', wallColor: '#4a3a2e', roof: 'flat' });
  add('moderne', 'Villa moderne', 'Deux volumes à toit plat et grandes baies vitrées.', { blocks: [main, wing], trim: '#22252a', base: { height: .15, finish: 'ashlar' },
    openings: [{ kind: 'bay', block: 'v1', face: 'front', x: -.8, y: 0, width: 3, height: 1.55, cols: 4, frame: '#1d1f24' },
      { kind: 'bay', block: 'v1', face: 'front', x: 0, y: 1.8, width: 4.6, height: 1.1, cols: 5, frame: '#1d1f24' },
      { kind: 'bay', block: 'v2', face: 'front', x: 0, y: 0, width: 3, height: 1.9, cols: 3, frame: '#1d1f24' },
      { kind: 'door', block: 'v1', face: 'front', x: 1.9, width: 1, height: 2, color: '#2a2e33', wreath: true },
      { kind: 'window', block: 'v1', face: 'left', x: 0, y: 1.8, width: 1.6, height: 1, frame: '#1d1f24' },
      { kind: 'window', block: 'v2', face: 'right', x: 0, y: .7, width: 1.6, height: 1, frame: '#1d1f24' }],
    decor: { eaves: true, colors: 'cold' } });

  v = block('v1', 5, 4.4, { height: 1, floors: 1, wall: 'planks', wallColor: '#6a4228', pitch: 62, overhang: .2, cover: 'slate', axis: 'z' });
  add('triangle', 'Chalet en A', 'Deux grands pans jusqu’au sol et pignon vitré.', { blocks: [v],
    openings: [{ kind: 'bay', block: 'v1', face: 'front', x: 0, y: .2, width: 2.6, height: 2.4, cols: 3, rows: 2, frame: '#2a1c12' },
      { kind: 'window', block: 'v1', face: 'front', x: 0, y: 2.9, width: .8, height: .8, shape: 'round', sill: false }], decor: { gables: true, eaves: true } });

  const barn = block('v1', 6.5, 4.5, { x: -1, floors: 2, height: 2.8, wall: 'paint', wallColor: '#9b2f2a', roof: 'gambrel', axis: 'z', pitch: 48, cover: 'metal' });
  const shed = block('v2', 3, 3.4, { x: 3.75, z: .3, height: 2, wall: 'planks', roof: 'shed', axis: 'z', pitch: 30, cover: 'planks' });
  add('grange', 'Grange et appentis', 'Toit brisé, grandes portes et remise accolée.', { blocks: [barn, shed], trim: '#f2ece0',
    openings: [{ kind: 'garage', block: 'v1', face: 'front', x: 0, width: 2.4, height: 2.2, color: '#efe6d4' },
      ...spreadWindows(barn, 'front', 1, { count: 3, width: .6, height: .7 }),
      ...dress(barn, { front: false, door: null, width: .6 }),
      ...spreadWindows(shed, 'front', 0, { count: 2, width: .6, height: .7, door: true })], decor: { eaves: true, gables: true, colors: 'multicolor' } });

  const house = block('v1', 4.6, 3.8, { x: -1.4, floors: 2, height: 3.1, wall: 'render', wallColor: '#d9b98c', pitch: 44, cover: 'tile', axis: 'z' });
  const annex = block('v2', 4, 3.2, { x: 2.9, z: -.3, height: 1.9, wall: 'render', wallColor: '#d9b98c', pitch: 36, cover: 'tile' });
  add('ferme', 'Ferme en L', 'Corps de logis à étage et aile basse avec garage.', { blocks: [house, annex],
    openings: [...dress(house, { shutters: true, width: .65, sides: false }), ...spreadWindows(house, 'left', 0, {}), ...spreadWindows(house, 'left', 1, {}),
      { kind: 'garage', block: 'v2', face: 'front', x: .5, width: 2, height: 1.7 }, { kind: 'window', block: 'v2', face: 'front', x: -1.3, y: .7, width: .6, height: .7 }],
    features: [chimney('v1', .4, -.3)], decor: { eaves: true } });

  const nave = block('v1', 4, 5.5, { height: 3, wall: 'stone', pitch: 56, cover: 'slate', axis: 'z' });
  const tower = block('v2', 1.7, 1.7, { x: 0, z: 2.9, height: 5.6, floors: 3, wall: 'stone', roof: 'hip', pitch: 68, cover: 'slate' });
  add('chapelle', 'Chapelle', 'Nef de pierre, clocher et vitraux en ogive.', { blocks: [nave, tower], trim: '#4a4038',
    openings: [{ kind: 'door', block: 'v2', face: 'front', x: 0, width: .95, height: 2, color: '#5a2f1e' },
      { kind: 'window', block: 'v2', face: 'front', x: 0, y: 3.9, width: .55, height: 1, shape: 'gothic', sill: false },
      ...['left', 'right'].flatMap(face => [-1.6, 0, 1.6].map(x => ({ kind: 'window', block: 'v1', face, x, y: .8, width: .6, height: 1.5, shape: 'gothic' })))],
    decor: { eaves: true, icicles: true } });

  v = block('v1', 3.4, 2.8, { height: 2.3, wall: 'paint', wallColor: '#2f5d46', roof: 'shed', axis: 'x', pitch: 28, cover: 'metal' });
  add('mini', 'Mini-maison', 'Petit volume à toit en appentis.', { blocks: [v], trim: '#d8b98a',
    openings: [{ kind: 'bay', block: 'v1', face: 'front', x: -.6, y: 0, width: 1.6, height: 1.9, cols: 2 }, { kind: 'door', block: 'v1', face: 'front', x: 1, width: .85, height: 1.9, color: '#c9932e' },
      { kind: 'window', block: 'v1', face: 'right', x: 0, y: .8, width: 1, height: .8 }, { kind: 'window', block: 'v1', face: 'left', x: 0, y: .8, width: .8, height: .8, shape: 'round', sill: false }],
    decor: { eaves: true, colors: 'multicolor' } });

  v = block('v1', 5.5, 3.6, { floors: 2, wall: 'paint', wallColor: '#27435c', roof: 'hip', pitch: 30, cover: 'tile' });
  add('boutique', 'Boutique à auvent', 'Grandes vitrines en bas, logement à l’étage.', { blocks: [v], trim: '#e9dcc0',
    openings: [{ kind: 'bay', block: 'v1', face: 'front', x: -1.6, y: .3, width: 1.8, height: 1.05, cols: 3 }, { kind: 'bay', block: 'v1', face: 'front', x: 1.6, y: .3, width: 1.8, height: 1.05, cols: 3 },
      { kind: 'door', block: 'v1', face: 'front', x: 0, width: .95, height: 1.55, color: '#8c1d26' }, ...spreadWindows({ ...v, height: 3.1 }, 'front', 1, { count: 4, width: .6, height: .8 })],
    features: [feature('porch', { width: 5.2, y: 1.6, depth: .6 })], decor: { eaves: true, frames: true, colors: 'multicolor' } });

  add('vide', 'Partir de zéro', 'Un seul volume sans ouverture : tout est à composer.', { blocks: [block('v1', 5, 4, { height: 2.6 })], decor: {} });
  v = block('v1', 4.6, 4, { floors: 3, wall: 'brick', pitch: 46, cover: 'tile', axis: 'z' });
  add('maisonville', 'Maison de ville', 'Trois étages de briques sous un toit de tuiles.', { blocks: [v], trim: '#e9e2d0',
    openings: [...dress(v, { width: .65, height: .85, front: { count: 3 } }), gableWindow(v, 5, { width: .6, height: .6 })], features: [chimney()], decor: { frames: true } });

  v = block('v1', 6.4, 4.4, { floors: 2, wall: 'plaster', wallColor: '#e9dcc0', roof: 'gambrel', pitch: 55, cover: 'slate', axis: 'z' });
  add('mansarde', 'Maison mansardée', 'Toit brisé qui ouvre de grandes pièces sous les combles.', { blocks: [v], base: { height: .5, finish: 'ashlar' },
    openings: dress(v, { shutters: true, width: .65, front: { count: 4 } }), features: [chimney('v1', .6, 0), chimney('v1', -.6, 0)], decor: { eaves: true, gables: true } });

  v = block('v1', 6, 4.4, { floors: 2, wall: 'siding', wallColor: '#2f5a7a', pitch: 40, cover: 'slate' });
  add('pecheur', 'Maison bleue du port', 'Bardage bleu, volets blancs et auvent d’entrée.', { blocks: [v], trim: '#f2ead8',
    openings: dress(v, { shutters: true, width: .65, shutterColor: '#e8ecee', front: { count: 3 } }), features: [feature('porch', { width: 1.8, y: 1.75 }), chimney()], decor: { eaves: true, colors: 'cold' } });

  v = block('v1', 7, 4.6, { floors: 2, wall: 'planks', wallColor: '#6b5a48', roof: 'shed', pitch: 16, overhang: .5, cover: 'metal' });
  add('loft', 'Loft à toit incliné', 'Grandes baies et toit d’un seul pan.', { blocks: [v],
    openings: [bay('v1', 'front', -1.7, 0, 2.4, 1.3), bay('v1', 'front', 1.6, 0, 1.8, 1.3), bay('v1', 'front', 0, 1.7, 5.4, 1), ...spreadWindows(v, 'left', 0, {}), ...spreadWindows(v, 'right', 1, {}),
      { kind: 'door', block: 'v1', face: 'front', x: .1, width: .9, height: 1.35, color: '#2a2c30' }], decor: { eaves: true, colors: 'cold' } });

  v = block('v1', 7.4, 4.4, { floors: 4, height: 6, wall: 'plaster', wallColor: '#d9c3a0', roof: 'flat', cover: 'metal', overhang: .15 });
  add('immeuble', 'Petit immeuble', 'Quatre étages de fenêtres alignées et toit plat.', { blocks: [v], trim: '#efe8d8',
    openings: dress(v, { width: .65, height: .85, front: { count: 5 }, sides: { count: 2 } }), decor: { frames: false, eaves: true } });

  const inn = block('v1', 6.6, 4.4, { floors: 2, wall: 'timbered', pitch: 45, cover: 'tile' });
  const innWing = block('v2', 4, 3.8, { x: 5.3, z: .3, floors: 1, height: 2.1, wall: 'drystone', pitch: 40, cover: 'tile' });
  add('auberge', 'Auberge et son aile', 'Grande salle à colombages et aile de pierre.', { blocks: [inn, innWing], trim: '#4c2f20',
    openings: [...dress(inn, { shape: 'georgian', width: .65, front: { count: 4 }, sides: { count: 2 } }), ...spreadWindows(innWing, 'front', 0, { count: 2, width: .65, door: true })],
    features: [chimney('v1', .6, 0), chimney('v2', .5, -.3)], decor: { eaves: true, frames: true } });

  const hall = block('v1', 6, 4, { floors: 2, wall: 'render', wallColor: '#e8d0a8', roof: 'hip', pitch: 30, cover: 'tile' });
  const wingLeft = block('v2', 3.2, 4.6, { x: -4.6, z: 1.6, floors: 1, height: 2, roof: 'hip', pitch: 30, cover: 'tile', wallColor: '#e8d0a8' });
  const wingRight = block('v3', 3.2, 4.6, { x: 4.6, z: 1.6, floors: 1, height: 2, roof: 'hip', pitch: 30, cover: 'tile', wallColor: '#e8d0a8' });
  add('mas', 'Mas en U', 'Corps de logis à étage encadré de deux ailes.', { blocks: [hall, wingLeft, wingRight],
    openings: [...dress(hall, { shutters: true, width: .65, front: { count: 4 }, sides: false }), ...spreadWindows(wingLeft, 'front', 0, { count: 2, width: .6 }), ...spreadWindows(wingRight, 'front', 0, { count: 2, width: .6 })],
    features: [chimney()], decor: { eaves: true } });

  v = block('v1', 10, 6, { floors: 2, wall: 'ashlar', roof: 'hip', pitch: 34, cover: 'slate' });
  add('chateau', 'Grande demeure', 'Vaste maison de pierre taillée aux hautes fenêtres.', { blocks: [v], base: { height: .6, finish: 'stone' }, trim: '#efe8d8',
    openings: dress(v, { shape: 'french', width: .7, height: 1.1, front: { count: 6 }, sides: { count: 3 } }),
    features: [feature('porch', { width: 2.4, y: 1.75, depth: 1 }), chimney('v1', .65, 0), chimney('v1', -.65, 0)], decor: { eaves: true, frames: true } });

  return out;
}

// Bâtiments et maisons vitrées, dessinés directement à taille réelle (étages d'environ 2,8 m à 3,5 m).
function buildings() {
  const out = [];
  const add = (id, label, category, text, plan) => out.push({ id, label, category, text, plan: make(label, plan) });
  const vol = (id, width, depth, floors, level, options = {}) => block(id, width, depth, { ...options, floors, height: floors * level });
  const rows = (volume, face, floor, options) => spreadWindows(volume, face, floor, options);
  const around = (volume, faces, floors, options) => faces.flatMap(face => floors.flatMap(floor => rows(volume, face, floor, options)));
  const styled = (volume, faces, style) => faces.flatMap(face => styleFacade(volume, face, style));
  const window = { width: 1.05, height: 1.55 };
  const bayAt = (name, block, face, x, extra = {}) => { const { label, ...model } = BAY_MODELS[name]; return { kind: 'bay', block, face, x, ...model, ...extra }; };

  let v = vol('v1', 10, 8, 2, 2.9, { wall: 'plaster', wallColor: '#ece7dc', roof: 'flat', cover: 'metal', overhang: .5 });
  add('architecte', 'Maison d’architecte vitrée', 'house', 'Deux niveaux largement vitrés, terrasse et toit plat.', { blocks: [v], trim: '#2a2c30', base: { height: .15, finish: 'ashlar' },
    openings: [...styled(v, ['front', 'right'], 'glass'), ...around(v, ['left', 'back'], [0, 1], { ...window, frame: '#1d1f24' })],
    features: [{ kind: 'terrace', block: 'v1', face: 'right', width: 6, depth: 2.6, height: .2 }], decor: { eaves: true, colors: 'warm' } });

  v = vol('v1', 8, 7, 2, 2.8, { wall: 'siding', wallColor: '#2f3b40', pitch: 42, cover: 'slate', axis: 'z' });
  add('verriere', 'Maison à verrière', 'house', 'Grande verrière d’atelier au rez-de-chaussée et pignon de face.', { blocks: [v], trim: '#d8b98a',
    openings: [...styled(v, ['front'], 'atelier'), ...around(v, ['left', 'right'], [0, 1], window), bayAt('panorama', 'v1', 'back', 0)], features: [chimney()], decor: { eaves: true, gables: true } });

  v = vol('v1', 9, 7, 2, 2.8, { wall: 'render', wallColor: '#e8d3b0', roof: 'hip', pitch: 32, cover: 'tile' });
  add('bowwindow', 'Villa à bow-windows', 'house', 'Deux avancées vitrées encadrant l’entrée, terrasse à l’arrière.', { blocks: [v],
    openings: [{ kind: 'door', block: 'v1', face: 'front', x: 0, width: 1.1, height: 2.2 }, ...rows(v, 'front', 1, { ...window, count: 4 }), ...around(v, ['left', 'right'], [0, 1], window),
      bayAt('sliding', 'v1', 'back', 0)],
    features: [{ kind: 'bow', block: 'v1', face: 'front', x: -2.8, y: .5, width: 2.6, height: 1.8, depth: .7 }, { kind: 'bow', block: 'v1', face: 'front', x: 2.8, y: .5, width: 2.6, height: 1.8, depth: .7 },
      { kind: 'porch', block: 'v1', face: 'front', y: 2.5, width: 1.9, depth: .9 }, { kind: 'terrace', block: 'v1', face: 'back', width: 7, depth: 2.8, height: .2 }, chimney()], decor: { eaves: true } });

  v = vol('v1', 14, 10, 5, 3, { wall: 'ashlar', roof: 'gambrel', pitch: 52, cover: 'slate', overhang: .15 });
  add('haussmann', 'Immeuble haussmannien', 'building', 'Cinq étages de pierre, balcons filants et commerce en bas.', { blocks: [v], trim: '#3a3e46', base: { height: .3, finish: 'stone' },
    openings: [...[-4.9, -2.1, 2.1, 4.9].map(x => bayAt('shopfront', 'v1', 'front', x, { width: 2.3, height: 2.1, y: .35 })), { kind: 'door', block: 'v1', face: 'front', x: 0, width: 1.3, height: 2.35, color: '#27435c' },
      ...[1, 2, 3, 4].flatMap(floor => rows(v, 'front', floor, { count: 6, width: 1.1, height: 1.9 })), ...around(v, ['left', 'right', 'back'], [1, 2, 3, 4], { width: 1, height: 1.7 })],
    features: [{ kind: 'balcony', block: 'v1', face: 'front', y: 6.1, width: 13, depth: .6 }, { kind: 'balcony', block: 'v1', face: 'front', y: 12.1, width: 13, depth: .6 }, chimney('v1', .7, 0), chimney('v1', -.7, 0)],
    decor: { eaves: true, frames: false } });

  v = vol('v1', 16, 10, 6, 3, { wall: 'plaster', wallColor: '#d5dade', roof: 'flat', cover: 'metal', overhang: .2 });
  add('residence', 'Résidence vitrée', 'building', 'Six étages à façade entièrement vitrée.', { blocks: [v], trim: '#22252a', base: { height: .2, finish: 'ashlar' },
    openings: [...styled(v, ['front'], 'glass'), ...around(v, ['left', 'right', 'back'], [0, 1, 2, 3, 4, 5], { width: 1.4, height: 1.8, frame: '#1d1f24' })], decor: { eaves: true, colors: 'cold' } });

  v = vol('v1', 10, 7.5, 2, 3, { wall: 'paint', wallColor: '#6e2430', roof: 'hip', pitch: 28, cover: 'slate' });
  add('cafe', 'Café-restaurant', 'building', 'Salle vitrée sur la rue, terrasse et logement à l’étage.', { blocks: [v], trim: '#e9dcc0',
    openings: [...styled(v, ['front'], 'shop'), ...around(v, ['left', 'right'], [0, 1], window)],
    features: [{ kind: 'porch', block: 'v1', face: 'front', y: 2.75, width: 9.6, depth: 1.4 }, { kind: 'terrace', block: 'v1', face: 'front', width: 9.6, depth: 2.8, height: .12 }, chimney()], decor: { eaves: true, frames: true, colors: 'multicolor' } });

  v = vol('v1', 12, 8, 2, 3.2, { wall: 'brick', roof: 'hip', pitch: 36, cover: 'slate' });
  const belfry = vol('v2', 3, 3, 3, 3.6, { z: 3, wall: 'ashlar', roof: 'hip', pitch: 60, cover: 'slate' });
  add('mairie', 'Mairie à campanile', 'building', 'Façade symétrique de brique et tour centrale.', { blocks: [v, belfry], trim: '#efe8d8', base: { height: .6, finish: 'ashlar' },
    openings: [...around(v, ['front', 'back'], [0, 1], { count: 6, width: 1, height: 1.9, shape: 'arched' }).filter(o => o.face === 'back' || Math.abs(o.x) > 1.6), ...around(v, ['left', 'right'], [0, 1], { ...window, shape: 'arched' }),
      { kind: 'door', block: 'v2', face: 'front', x: 0, width: 1.6, height: 2.5, color: '#27435c' }, { kind: 'window', block: 'v2', face: 'front', x: 0, y: 8.2, width: 1.3, height: 1.3, shape: 'round', sill: false }], decor: { eaves: true, frames: true } });

  v = vol('v1', 18, 8, 2, 3.2, { wall: 'render', wallColor: '#d9b98c', pitch: 34, cover: 'tile' });
  add('ecole', 'École', 'building', 'Long bâtiment aux grandes fenêtres de classe.', { blocks: [v], trim: '#7d1f24', base: { height: .5, finish: 'stone' },
    openings: [{ kind: 'door', block: 'v1', face: 'front', x: 0, width: 1.3, height: 2.4 }, ...[0, 1].flatMap(floor => [-7, -4.6, -2.2, 2.2, 4.6, 7].map(x => ({ kind: 'window', block: 'v1', face: 'front', x, y: floor * 3.2 + .9, width: 1.6, height: 1.8, shape: 'georgian' }))),
      ...around(v, ['left', 'right', 'back'], [0, 1], { width: 1.2, height: 1.7, shape: 'georgian' })], features: [{ kind: 'porch', block: 'v1', face: 'front', y: 2.8, width: 2.6, depth: 1.1 }, chimney('v1', .7, 0)], decor: { eaves: true } });

  v = vol('v1', 16, 7, 1, 4.2, { wall: 'brick', pitch: 30, overhang: 1, cover: 'metal' });
  const clock = vol('v2', 4, 7.6, 2, 3.2, { wall: 'ashlar', pitch: 46, cover: 'slate', axis: 'z' });
  add('gare', 'Gare de village', 'building', 'Halle aux grandes arches et pavillon à horloge.', { blocks: [v, clock], trim: '#27435c',
    openings: [...[-6.2, -3.9, 3.9, 6.2].map(x => ({ kind: 'window', block: 'v1', face: 'front', x, y: .4, width: 1.6, height: 3, shape: 'arched', frame: '#f2ead8' })),
      { kind: 'door', block: 'v2', face: 'front', x: 0, width: 1.3, height: 2.35, color: '#27435c' }, { kind: 'window', block: 'v2', face: 'front', x: 0, y: 4.6, width: 1.1, height: 1.1, shape: 'round', sill: false },
      ...around(v, ['back'], [0], { width: 1.4, height: 2, shape: 'arched' })], features: [{ kind: 'porch', block: 'v1', face: 'back', y: 3.4, width: 14, depth: 2 }], decor: { eaves: true, gables: true } });

  v = vol('v1', 15, 9, 3, 2.9, { wall: 'logs', pitch: 30, overhang: .9, cover: 'planks' });
  add('hotel', 'Hôtel de montagne', 'building', 'Grand chalet à trois niveaux, balcons et terrasse.', { blocks: [v], trim: '#5a3a26', base: { height: .8, finish: 'stone' }, snow: 1,
    openings: [...styled(v, ['front'], 'shop').filter(o => o.y < 2.9), ...[1, 2].flatMap(floor => rows(v, 'front', floor, { count: 7, ...window, shutters: true })), ...around(v, ['left', 'right', 'back'], [0, 1, 2], { ...window, shutters: true })],
    features: [{ kind: 'balcony', block: 'v1', face: 'front', y: 3.05, width: 14.2, depth: .9 }, { kind: 'balcony', block: 'v1', face: 'front', y: 5.95, width: 14.2, depth: .9 }, chimney('v1', .6, 0), chimney('v1', -.6, 0)], decor: { eaves: true, gables: true, icicles: true } });

  v = vol('v1', 9, 8, 1, 4, { wall: 'planks', wallColor: '#4a3a2e', roof: 'shed', pitch: 14, cover: 'metal', overhang: .6 });
  add('salon', 'Pavillon à grandes baies', 'house', 'Une vaste pièce de vie ouverte sur trois côtés, idéale vue de l’intérieur.', { blocks: [v],
    openings: [...styled(v, ['front'], 'glass'), bayAt('sliding', 'v1', 'left', 0, { width: 4 }), bayAt('panorama', 'v1', 'right', 0, { width: 4 }), ...rows(v, 'back', 0, { count: 2, ...window })],
    features: [{ kind: 'terrace', block: 'v1', face: 'front', width: 8.6, depth: 3, height: .15 }], decor: { eaves: true } });

  return out;
}

// Dessinées en maquette, livrées à taille réelle.
const BUILDINGS = new Set(['immeuble', 'boutique', 'chapelle']);
const SHELF = { boutique: 'shop', cafe: 'shop', chapelle: 'monument', mairie: 'monument', grange: 'rural', ferme: 'rural', cabane: 'rural', auberge: 'shop' };
export const HOUSE_TEMPLATES = [
  ...templates().map(item => ({ ...item, category: BUILDINGS.has(item.id) ? 'building' : 'house', plan: item.id === 'vide' ? item.plan : lifesize(item.plan) })),
  ...buildings(),
  ...moreTemplates()
].map(item => SHELF[item.id] ? { ...item, category: SHELF[item.id] } : item);
export const TEMPLATE_CATEGORIES = { house: 'Maisons', building: 'Immeubles', shop: 'Commerces', monument: 'Monuments', rural: 'Campagne' };
export const DEFAULT_TEMPLATE = 'cottage';
export const templatePlan = id => structuredClone((HOUSE_TEMPLATES.find(item => item.id === id) ?? HOUSE_TEMPLATES[0]).plan);
