// Mobilier composé en un appel : salon, salle à manger, sapin et cadeaux, plante. Les meubles sont des
// modèles photoréalistes (Poly Haven, CC0) posés à la bonne place et tournés dans le bon sens, un objet
// par meuble pour les reprendre à la main. Module pur.
// Repère de la pièce (room.js) : centre en x=0, z=0 ; baies à z = -profondeur/2 ; caméra côté +z.
// La face d'un modèle est vers +z.

const round = value => Math.round(value * 1000) / 1000 || 0;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const SOFA = { overrideMaterial: true, color: '#cbbda3', texture: 'fabric', textureRepeat: 6, roughness: .95 };
const box = (size, position, props, rotation) => ({ shape: 'box', size: size.map(round), position: position.map(round), ...props, ...(rotation ? { rotation } : {}) });
const OAK = { color: '#b98a5a', texture: 'planks', roughness: .45, bevel: .012 };
const LINEN = { color: '#d9ccb5', finish: 'boucle', roughness: 1, bevel: .08 };
const FUR = { color: '#efe8dc', finish: 'boucle', roughness: 1, bevel: .07 };

// Canapé droit à coussins, plaid et coussins d'appoint. Face vers +z.
function sofa() {
  return [
    box([2.6, .2, .98], [0, .18, 0], LINEN), box([2.6, .58, .24], [0, .55, -.38], LINEN),
    ...[-1, 1].map(side => box([.24, .5, .98], [side * 1.3, .42, 0], LINEN)),
    ...[-1, 0, 1].map(i => box([.76, .2, .74], [i * .78, .39, .1], { ...LINEN, color: '#e2d6c0' })),
    ...[-1, 0, 1].map(i => box([.74, .46, .2], [i * .78, .7, -.2], { ...LINEN, color: '#e2d6c0' }, [-10, 0, 0])),
    box([.44, .42, .14], [-.86, .68, -.02], { ...LINEN, color: '#8c7458' }, [-14, 0, 8]),
    box([.44, .42, .14], [.84, .68, -.02], { ...LINEN, color: '#f1eadc' }, [-14, 0, -8]),
    box([.5, .05, 1.02], [1.02, .54, .02], { ...LINEN, color: '#a8977e' }),
    ...[-1, 1].flatMap(side => [-.4, .4].map(z => box([.08, .08, .08], [side * 1.28, .04, z], { ...OAK, color: '#6b4a30' })))];
}

// Fauteuil de chalet : structure en bois, coussins en peau de mouton.
function armchair() {
  const wood = { ...OAK, color: '#a9764a' };
  return [
    ...[-1, 1].flatMap(side => [box([.06, .56, .06], [side * .36, .28, .32], wood), box([.06, .9, .06], [side * .36, .45, -.34], wood, [-8, 0, 0]), box([.08, .05, .74], [side * .36, .58, 0], wood)]),
    box([.72, .06, .66], [0, .3, 0], wood), box([.64, .16, .62], [0, .41, .02], FUR), box([.64, .56, .14], [0, .74, -.3], FUR, [-12, 0, 0])];
}

// Table basse en bois massif, plateau épais et étagère.
function coffeeTable() {
  return [box([1.5, .09, .78], [0, .4, 0], OAK), box([1.3, .05, .6], [0, .13, 0], OAK),
    ...[-1, 1].flatMap(x => [-1, 1].map(z => box([.1, .36, .1], [x * .66, .18, z * .3], OAK))),
    box([.3, .05, .22], [.42, .47, .08], { color: '#5d6b58', finish: 'fabric', roughness: .9, bevel: .006 }),
    { shape: 'cylinder', size: [.36, .03, .36], position: [-.3, .46, 0], color: '#6e4a2c', texture: 'planks', roughness: .5 }];
}

function diningTable() {
  return [box([3, .07, 1.1], [0, .74, 0], OAK),
    ...[-1, 1].flatMap(x => [box([.12, .7, .9], [x * 1.15, .35, 0], OAK)]), box([2.3, .1, .1], [0, .2, 0], OAK),
    box([2.2, .008, .32], [0, .779, 0], { color: '#8f2f28', finish: 'fabric', roughness: .95 }),
    ...[-1, 0, 1].flatMap(i => [{ shape: 'cylinder', size: [.07, .06, .07], position: [i * .6, .81, 0], color: '#b99246', metalness: .8, roughness: .35 },
      { shape: 'cylinder', size: [.035, .22, .035], position: [i * .6, .95, 0], color: '#f2ead8', emissive: '#ffb45c', emissiveIntensity: .25, roughness: .8 }]),
    ...[-1.1, -.55, 0, .55, 1.1].flatMap(x => [-1, 1].map(z => ({ shape: 'cylinder', size: [.26, .015, .26], position: [round(x), .785, z * .34], color: '#f4f0e8', finish: 'ceramic', roughness: .25 })))];
}

// Chaise en bois à assise paillée. Face vers +z.
function chair() {
  return [box([.46, .05, .44], [0, .47, 0], { color: '#c9a56c', finish: 'fabric', roughness: .95, bevel: .015 }),
    ...[-1, 1].flatMap(x => [box([.045, .47, .045], [x * .2, .235, .18], OAK), box([.045, .96, .045], [x * .2, .48, -.19], OAK, [-4, 0, 0])]),
    box([.44, .08, .03], [0, .9, -.22], OAK), box([.44, .06, .03], [0, .72, -.21], OAK)];
}

// Meubles composés, réutilisés par les objets sur mesure (objects.js).
export const PIECES = { sofa, armchair, coffeeTable, diningTable, chair };
export const GROUPS = ['living', 'dining', 'tree', 'plant', 'decor'];
export function planFurnish(args = {}, room = {}) {
  const width = Number(room.width) || 12, depth = Number(room.depth) || 10, height = Number(room.height) || 6;
  const groups = Array.isArray(args.groups) && args.groups.length ? args.groups.filter(group => GROUPS.includes(group)) : GROUPS;
  // Emplacement demandé [x, z], sinon celui d'un salon de chalet type ; toujours dans la pièce.
  const spot = (value, fallback, margin = .5) => {
    const [x, z] = Array.isArray(value) && value.length >= 2 ? [Number(value[0]), Number(value.at(-1))] : fallback;
    return [clamp(Number.isFinite(x) ? x : fallback[0], -width / 2 + margin, width / 2 - margin), clamp(Number.isFinite(z) ? z : fallback[1], -depth / 2 + margin, depth / 2 - margin)];
  };
  const rugs = [], elements = [], pieces = [];
  const compose = (key, name, parts, x, z, yaw) => pieces.push({ key, name, parts, position: [round(x), 0, round(z)], rotation: [0, yaw, 0] });

  if (groups.includes('living')) {
    const [x, z] = spot(args.living, [0, depth * .2], 2.2);
    rugs.push({ name: 'Tapis du salon', position: [round(x), .025, round(z)], size: [round(Math.min(4.2, width - 1)), .02, 3], color: '#8d7a60' });
    compose('table-basse', 'Table basse', coffeeTable(), x, z, 0);
    compose('canape', 'Canapé gauche', sofa(), x - 2.05, z + .3, 90);
    compose('canape', 'Canapé droit', sofa(), x + 2.05, z + .3, -90);
    compose('fauteuil', 'Fauteuil gauche', armchair(), x - .75, z - 1.5, 18);
    compose('fauteuil', 'Fauteuil droit', armchair(), x + .75, z - 1.5, -18);
    for (const [dx, h] of [[-.18, .2], [0, .28], [.17, .16]]) elements.push({ type: 'candle', name: 'Bougie de table', position: [round(x + dx), .47, round(z)], params: { height: h } });
  }
  if (groups.includes('dining')) {
    let [x, z] = spot(args.dining, [width * .29, -depth / 2 + 5.6], 1.6);
    // La cuisine occupe le fond droit : la table passe de l'autre côté plutôt que de la traverser.
    if (room.kitchen && x > width / 2 - 3.6 && z < -depth / 2 + Math.min(3.6, depth * .5) + 1.2) z = Math.min(depth / 2 - 2, -depth / 2 + Math.min(3.6, depth * .5) + 1.8);
    compose('table-manger', 'Table à manger', diningTable(), x, z, 0);
    const chairs = clamp(Math.round(Number(args.chairs) || 8), 2, 8);
    const seats = [[-.65, .85, 180], [0, .85, 180], [.65, .85, 180], [-.65, -.85, 0], [0, -.85, 0], [.65, -.85, 0], [-1.35, 0, 90], [1.35, 0, -90]];
    seats.slice(0, chairs).forEach(([dx, dz, yaw], i) => compose('chaise', `Chaise ${i + 1}`, chair(), x + dx, z + dz, yaw));
  }
  if (groups.includes('tree')) {
    const tall = round(clamp(Number(args.tree_height) || height * .72, height * .65, Math.min(6.5, height - .25)));
    const [x, z] = spot(args.tree, [-width * .02, -depth / 2 + 1.5], 1);
    elements.push({ type: 'tree', name: 'Grand sapin', position: [round(x), 0, round(z)], params: { height: tall, bulbs: 320, lights: true, ornaments: true } });
    const gifts = [[-.95, .45, .5, .34, 15], [-.5, .85, .34, .26, -25], [.15, .95, .44, .2, 40], [.75, .7, .3, .36, -10], [1.05, .15, .4, .28, 30], [-1.1, -.15, .3, .22, -35], [.5, 1.3, .24, .18, 5]];
    gifts.forEach(([dx, dz, size, h, yaw], i) => elements.push({ type: 'gift', name: `Cadeau ${i + 1}`, position: [round(x + dx), 0, round(z + dz)], rotation: [0, yaw, 0], params: { width: size, depth: size * .85, height: h, paper: i % 4 } }));
    elements.push({ type: 'light', name: 'Lueur du sapin', position: [round(x), round(tall * .55), round(z + .9)], params: { color: '#ffc58a', intensity: 8, distance: 5 } });
  }
  if (groups.includes('plant')) {
    const [x, z] = spot(args.plant, [-width / 2 + .8, -depth * .05], .5);
    elements.push({ type: 'tree', name: 'Petit sapin en panier', position: [round(x), 0, round(z)], params: { height: 1.5, bulbs: 90, ornaments: false } });
  }
  if (groups.includes('decor')) {
    const garland = (name, position, length, yaw, swags) => elements.push({ type: 'stringlights', name, position: position.map(round), rotation: [0, yaw, 0], params: { length: round(length), sag: .22, swags, density: 14, greenery: true } });
    const { mezzanine } = room;
    if (mezzanine) garland('Guirlande de la mezzanine', [mezzanine.side * (width / 2 - mezzanine.run), mezzanine.level + 1.1, 0], depth - .6, 90, 4);
    garland('Guirlande des baies', [0, height - .35, -depth / 2 + .18], width - .8, 0, 5);
  }
  return { items: [], rugs, elements, pieces };
}
