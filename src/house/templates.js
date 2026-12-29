// Maisons de départ de l'atelier : chacune est un plan complet, à peaufiner ensuite. Module pur.
import { cleanPlan, spreadWindows } from './plan.js';
import { lifesize } from './lifesize.js';

const block = (id, width, depth, options = {}) => {
  const { x = 0, z = 0, floors = 1, height, wall = 'render', wallColor, roof = 'gable', axis = 'x', pitch = 40, overhang = .3, cover = 'slate', coverColor } = options;
  return { id, x, z, width, depth, floors, ...(height ? { height } : {}), wall: { finish: wall, color: wallColor },
    roof: { type: roof, axis, pitch, overhang, finish: cover, color: coverColor } };
};

// Fenêtres régulières sur les quatre façades, porte au rez-de-chaussée de la façade choisie.
function dress(volume, { front = {}, sides = {}, back = {}, door = 'front', floors = volume.floors, ...all } = {}) {
  const height = volume.height ?? volume.floors * 1.45 + .2;
  const whole = { ...volume, height };
  return ['front', 'right', 'back', 'left'].flatMap(face => {
    const own = face === 'front' ? front : face === 'back' ? back : sides;
    if (own === false) return [];
    return Array.from({ length: floors }, (_, floor) =>
      spreadWindows(whole, face, floor, { ...all, ...own, door: door === face })).flat();
  });
}

const chimney = (block = 'v1', x = .5, z = -.3) => ({ kind: 'chimney', block, x, z });
const feature = (kind, options = {}) => ({ kind, block: 'v1', face: 'front', ...options });
const gableWindow = (volume, y, options = {}) => ({ kind: 'window', block: volume.id, face: volume.roof.axis === 'x' ? 'left' : 'front', x: 0, y, width: .55, height: .55, shape: 'round', sill: false, ...options });

const bay = (block, face, x, y, width, height) => ({ kind: 'bay', block, face, x, y, width, height, cols: Math.max(2, Math.round(width / .8)), frame: '#1d1f24' });
const make = (name, plan) => cleanPlan({ name, ...plan });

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

// Dessinées en maquette, livrées à taille réelle.
export const HOUSE_TEMPLATES = templates().map(item => ({ ...item, plan: item.id === 'vide' ? item.plan : lifesize(item.plan) }));
export const DEFAULT_TEMPLATE = 'cottage';
export const templatePlan = id => structuredClone((HOUSE_TEMPLATES.find(item => item.id === id) ?? HOUSE_TEMPLATES[0]).plan);
