// Intérieur d'une maison sur mesure : murs, sol, vitres et meubles. Module pur, lu avec le plan (plan.js).
// Un meuble : élément de scène ordinaire posé dans un volume (x, z depuis son centre, à l'étage floor).

export const FLOOR_FINISHES = {
  oak: { label: 'Parquet de chêne', pbr: 'planks', color: '#b98a5c', dyed: true },
  walnut: { label: 'Parquet de noyer', pbr: 'planks', color: '#6e4a32', dyed: true },
  stone: { label: 'Dallage de pierre', pbr: 'ashlar', color: '#d9d2c4' },
  brick: { label: 'Tomettes', pbr: 'brick', color: '#ffffff' }
};
export const WALL_LININGS = { enamel: 'Peinture lisse', planks: 'Lambris de bois', brick: 'Brique', plaster: 'Plâtre ancien' };
// Éléments de scène qui peuvent meubler une pièce.
export const INDOOR_TYPES = ['furniture', 'tree', 'tabletop', 'toy', 'present', 'fixture', 'nutcracker', 'stocking', 'wreath', 'yarddecor', 'lightdecor'];
export const PARTS = ['front', 'back', 'left', 'right', 'roof', 'floors', 'partitions'];
export const MAX_ITEMS = 120;

const HEX = /^#[0-9a-f]{6}$/i;
const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v, min, max, fallback) => Number.isFinite(v) ? Math.round(Math.max(min, Math.min(max, v)) * 100) / 100 || 0 : fallback;
const color = (v, fallback) => typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : fallback;
// Réglages d'un meuble : valeurs simples seulement (le constructeur de l'élément borne le reste).
const simple = v => ['string', 'number', 'boolean'].includes(typeof v) || (Array.isArray(v) && v.length <= 24 && v.every(x => typeof x === 'string'));
const params = v => plain(v) ? Object.fromEntries(Object.entries(v).filter(([key, value]) => /^[a-zA-Z]{1,24}$/.test(key) && simple(value)).slice(0, 24)) : {};

const piece = (type, block, floor, x, z, turn = 0, values = {}, scale = 1) => ({ type, block: block.id, floor, x, z, turn, scale, params: values });
const seat = (item, extra = {}) => ({ item, size: 1, ...extra });

// Ameublement de départ : salon au rez-de-chaussée (avec le sapin), chambres et bureau au-dessus.
export function furnish(blocks) {
  const out = [];
  blocks.forEach((block, index) => {
    const w = block.width / 2 - .25, d = block.depth / 2 - .25;
    if (w < .5 || d < .5) return;
    for (let floor = 0; floor < block.floors; floor++) {
      const room = floor ? (floor % 2 ? 'bedroom' : 'study') : index ? 'dining' : 'living';
      const add = (type, x, z, turn, values, scale) => out.push(piece(type, block, floor,
        num(x, -block.width / 2, block.width / 2, 0), num(z, -block.depth / 2, block.depth / 2, 0), turn, values, scale));
      // Les meubles hauts au fond, les autres avancés vers les fenêtres pour être vus de la rue.
      const wide = block.width > 7.5;
      if (room === 'living') {
        add('tree', w - .7, d * .15, 0, { height: Math.min(2.3, block.height / block.floors - .5) });
        add('furniture', wide ? w * .25 : -w * .2, -d * .45, 0, seat(w > 1.6 ? 'sofa3' : 'sofa2'));
        add('furniture', wide ? w * .25 : -w * .2, d * .2, 0, seat('coffeetable'));
        add('furniture', -w + .45, d * .35, 90, seat('armchair'));
        add('furniture', -w + .3, -d + .3, 0, seat('floorlamp'));
        add('present', w - 1.05, d * .45, 20, { item: 'cube', size: .3 });
        add('present', w - .3, d * .55, -15, { item: 'flat', size: .3, color: '#2f5d46' });
        if (wide) {
          add('furniture', -w * .5, -d * .2, 0, seat('diningset'));
          add('furniture', w - .55, -d + .25, 0, seat('bookshelf'));
          add('furniture', -w * .15, -d + .2, 0, seat('clock'));
        }
        // Cuisine le long du mur du fond, quand la pièce en a la place.
        if (block.width > 8.5 && !index) {
          add('furniture', -w + 2, -d + .34, 0, seat('kitchencounter'));
          add('furniture', -w + 3.5, -d + .34, 0, seat('cooker'));
          add('furniture', -w + 4.3, -d + .36, 0, seat('fridge'));
        }
      } else if (room === 'dining') {
        add('furniture', 0, d * .1, 0, seat('diningset'));
        add('furniture', -w + .5, -d + .25, 0, seat('dresser'));
        add('furniture', w - .3, -d + .3, 0, seat('floorlamp'));
      } else if (room === 'bedroom') {
        add('furniture', -w + .75, -d * .2, 0, seat('bed'));
        add('furniture', -w + 1.6, -d + .3, 0, seat('nightstand'));
        add('toy', w - .45, d * .55, -30, { item: 'teddy', size: .8 });
        add('furniture', w - .35, -d * .1, -90, seat('chest'));
        // Coin salle de bains, au devant de la chambre.
        if (block.width > 6 && block.depth > 4.5) {
          add('furniture', -w + 1, d - .45, 180, seat('bathtub'));
          add('furniture', -w + 2.3, d - .3, 180, seat('toilet'));
          add('furniture', -w + 3.2, d - .28, 180, seat('washbasin'));
        }
        add('furniture', w * .2, -d + .25, 0, seat('dresser'));
        if (wide) {
          add('furniture', w * .45, d * .1, -35, seat('armchair'));
          add('furniture', w - .6, -d + .25, 0, seat('bookshelf'));
          add('furniture', 0, d * .3, 25, seat('floorlamp'));
        }
      } else {
        add('furniture', -w * .3, -d + .3, 0, seat('bookshelf'));
        add('furniture', w - .7, -d * .1, 0, seat('desk'));
        add('furniture', -w + .5, d * .25, 90, seat('rocking'));
        add('furniture', w - .3, d * .4, 0, seat('floorlamp'));
      }
    }
  });
  return out.slice(0, MAX_ITEMS).map((item, i) => ({ id: `i${i + 1}`, ...item }));
}

export function cleanInterior(input, blocks) {
  const source = plain(input) ? input : {};
  const used = new Set();
  const items = Array.isArray(source.items) ? source.items.slice(0, MAX_ITEMS).filter(v => plain(v) && INDOOR_TYPES.includes(v.type)).map((v, i) => {
    const block = blocks.find(b => b.id === v.block) ?? blocks[0];
    let id = typeof v.id === 'string' && /^[a-z0-9-]{1,32}$/.test(v.id) && !used.has(v.id) ? v.id : `i${i + 1}`;
    while (used.has(id)) id += 'b';
    used.add(id);
    return { id, type: v.type, block: block.id, floor: Math.round(num(v.floor, 0, block.floors - 1, 0)),
      x: num(v.x, -block.width / 2, block.width / 2, 0), z: num(v.z, -block.depth / 2, block.depth / 2, 0),
      turn: num(v.turn, -180, 180, 0), scale: num(v.scale, .2, 3, 1), params: params(v.params) };
  }) : furnish(blocks);
  return {
    // Faux : maison fermée, aux vitres peintes (l'ancien rendu), pour les décors très lointains.
    // Murs, toit, plafonds ou cloisons retirés, pour voir et faire passer la caméra.
    removed: PARTS.filter(part => Array.isArray(source.removed) && source.removed.includes(part)),
    open: source.open !== false,
    wall: color(source.wall, '#efe2cc'),
    lining: Object.hasOwn(WALL_LININGS, source.lining) ? source.lining : 'enamel',
    floor: Object.hasOwn(FLOOR_FINISHES, source.floor) ? source.floor : 'oak',
    glass: color(source.glass, '#cfe2f2'),
    tint: num(source.tint, 0, .85, .1),
    light: color(source.light, '#ffc98a'),
    // Cloisons par étage, qui partagent la largeur d'un volume ; les grandes maisons en ont une d'office.
    partitions: Math.round(num(source.partitions, 0, 3, blocks.some(b => b.width > 9.5) ? 1 : 0)),
    items
  };
}
