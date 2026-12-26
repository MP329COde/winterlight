// Objets nouveaux décrits par leur genre, leurs dimensions, leur couleur et leur matière : un petit modèle
// n'a pas à écrire des dizaines de pièces. Recettes ordinaires (atelier 3D, Blender, .glb). Module pur.
import { PIECES } from './furnish.js';
import { bareTree, birch, pine } from './tree-models.js';

const round = value => Math.round(value * 1000) / 1000 || 0;
const box = (size, position, props) => ({ shape: 'box', size: size.map(v => round(Math.max(.004, v))), position: position.map(round), ...props });
const rod = (diameter, height, position, props) => ({ shape: 'cylinder', size: [diameter, height, diameter].map(v => round(Math.max(.004, v))), position: position.map(round), ...props });
const ball = (size, position, props) => ({ shape: 'sphere', size: size.map(round), position: position.map(round), ...props });
const legs = (w, h, d, t, props) => [-1, 1].flatMap(x => [-1, 1].map(z => box([t, h, t], [x * (w / 2 - t), h / 2, z * (d / 2 - t)], props)));

// Matière nommée (toutes formes d'écriture) → aspect des pièces.
const MATERIALS = [
  [/bois|wood|ch[êe]ne|oak|pin\b|pine|noyer|walnut|holz|madera|legno|木/i, { texture: 'planks', roughness: .5 }],
  [/bouclette|boucle|mouton|sheep|fourrure|fur|laine|wool|peluche/i, { finish: 'boucle', roughness: 1 }],
  [/tissu|fabric|lin\b|linen|coton|cotton|velours|velvet|stoff|tela|布/i, { finish: 'fabric', roughness: .92 }],
  [/cuir|leather|leder|cuero/i, { finish: 'leather', roughness: .55 }],
  [/pierre|stone|marbre|marble|ardoise|granit/i, { finish: 'stone', roughness: .7 }],
  [/b[ée]ton|concrete/i, { finish: 'concrete', roughness: .8 }],
  [/m[ée]tal|metal|acier|steel|fer\b|iron|laiton|brass|cuivre|copper|chrome/i, { finish: 'metal', metalness: .85, roughness: .35 }],
  [/c[ée]ramique|ceramic|porcelaine|porcelain|fa[ïi]ence/i, { finish: 'ceramic', roughness: .22 }],
  [/verre|glass|cristal|crystal/i, { finish: 'none', opacity: .28, roughness: .05 }],
  [/pl[âa]tre|plaster|enduit|peint|paint/i, { finish: 'plaster', roughness: .9 }],
  [/brique|brick/i, { texture: 'brick', roughness: .85 }],
  [/osier|wicker|rotin|rattan|paille|straw/i, { texture: 'wicker', roughness: .85 }],
  [/papier|paper|carton/i, { texture: 'paper', roughness: .9 }]
];
export const materialProps = (material, fallback) => ({ ...(MATERIALS.find(([pattern]) => pattern.test(material ?? ''))?.[1] ?? MATERIALS.find(([pattern]) => pattern.test(fallback))?.[1]) });

// size : [largeur, hauteur, profondeur] ; a : matière principale ; color : couleur principale.
const BUILDERS = {
  table: ([w, h, d], m) => [box([w, .06, d], [0, h - .03, 0], { ...m, bevel: .012 }), ...legs(w, h - .06, d, Math.min(.09, w * .08), m), box([w - .12, .06, .03], [0, h - .11, d / 2 - .08], m), box([w - .12, .06, .03], [0, h - .11, -d / 2 + .08], m)],
  chair: ([w, h, d], m) => [box([w, .05, d], [0, h * .5, 0], { ...m, bevel: .014 }), ...legs(w, h * .5, d, .045, m), ...[-1, 1].map(x => box([.045, h * .5, .045], [x * (w / 2 - .045), h * .75, -d / 2 + .045], m)), box([w - .09, h * .14, .03], [0, h * .9, -d / 2 + .045], m), box([w - .09, h * .08, .03], [0, h * .68, -d / 2 + .045], m)],
  stool: ([w, h, d], m) => [rod(Math.min(w, d), .06, [0, h - .03, 0], { ...m, bevel: .012 }), ...legs(w * .8, h - .06, d * .8, .04, m), { shape: 'torus', size: [round(w * .65), .03, round(d * .65)], position: [0, round(h * .35), 0], ...m }],
  shelf: ([w, h, d], m) => [...[-1, 1].map(x => box([.035, h, d], [x * (w / 2 - .018), h / 2, 0], m)), box([w, h, .015], [0, h / 2, -d / 2 + .008], m),
    ...Array.from({ length: Math.max(3, Math.round(h / .38) + 1) }, (_, i, all) => box([w - .06, .03, d], [0, .015 + i * (h - .03) / (Math.max(3, Math.round(h / .38) + 1) - 1), 0], m)),
    ...Array.from({ length: 9 }, (_, i) => box([.035 + (i % 3) * .012, .2 + (i % 4) * .025, d * .7], [-w / 2 + .1 + i * (w - .2) / 9, .13 + (i % 4) * .012 + (i % 2) * Math.max(0, h * .5 - .2), 0], { color: ['#7d2b23', '#27493a', '#2f3f66', '#b08a3e', '#d8d0c0'][i % 5], finish: 'fabric', roughness: .85, bevel: .004 }))],
  cabinet: ([w, h, d], m) => [box([w, h - .08, d], [0, h / 2 + .04, 0], { ...m, bevel: .012 }), box([w + .04, .04, d + .03], [0, h + .02, 0], { ...m, bevel: .01 }), ...legs(w, .08, d, .06, m),
    ...[-1, 1].flatMap(x => [box([w / 2 - .06, h - .2, .02], [x * w / 4, h / 2 + .04, d / 2 + .008], { ...m, bevel: .006 }), ball([.035, .035, .035], [x * .05, h * .55, d / 2 + .035], { color: '#c8a45a', finish: 'metal', metalness: .85, roughness: .3 })])],
  lamp: ([w, h], m) => [rod(w * .55, .03, [0, .015, 0], m), rod(.025, h * .7, [0, h * .36, 0], m), { shape: 'lathe', size: [1, 1, 1], position: [0, round(h * .66), 0], profile: [[w / 2, 0], [w * .42, h * .17], [w * .24, h * .34]].map(p => p.map(round)), color: '#f4dfb8', emissive: '#ffb45c', emissiveIntensity: .9, roughness: .8, finish: 'fabric' }, ball([w * .16, w * .16, w * .16], [0, h * .74, 0], { color: '#ffe2a8', emissive: '#ffb45c', emissiveIntensity: 3 })],
  vase: ([w, h], m) => [{ shape: 'lathe', size: [1, 1, 1], position: [0, 0, 0], profile: [[0, 0], [w * .3, 0], [w * .5, h * .28], [w * .42, h * .55], [w * .18, h * .8], [w * .24, h]].map(p => p.map(round)), ...m, smooth: true }],
  plant: ([w, h], m) => [{ shape: 'lathe', size: [1, 1, 1], position: [0, 0, 0], profile: [[0, 0], [w * .28, 0], [w * .38, h * .3], [w * .34, h * .32]].map(p => p.map(round)), ...m },
    ...Array.from({ length: 22 }, (_, i) => ball([w * .28, h * .1, w * .2], [Math.cos(i * 2.4) * w * .3 * (1 - i / 30), h * .36 + i * h * .028, Math.sin(i * 2.4) * w * .3 * (1 - i / 30)], { color: i % 2 ? '#2f5c3a' : '#3f7048', finish: 'fabric', roughness: .8 }))],
  cushion: ([w, h, d], m) => [box([w, h, d], [0, h / 2, 0], { ...m, bevel: Math.min(w, h, d) * .42 }), box([w * .92, h * .12, d * 1.04], [0, h / 2, 0], { ...m, bevel: .01 })],
  blanket: ([w, h, d], m) => [box([w, h * .5, d], [0, h * .25, 0], { ...m, bevel: h * .2 }), box([w * .96, h * .45, d * .55], [0, h * .72, -d * .1], { ...m, bevel: h * .2 }), ...Array.from({ length: 14 }, (_, i) => rod(.012, h * .5, [-w / 2 + w * (i + .5) / 14, h * .2, d / 2 + .02], m))],
  frame: ([w, h], m) => [box([w, h, .03], [0, h / 2, 0], { ...m, bevel: .008 }), box([w * .84, h * .84, .012], [0, h / 2, .018], { color: '#e9e4d8', finish: 'plaster', roughness: .9 }), box([w * .7, h * .34, .004], [0, h * .34, .027], { color: '#5b7590', finish: 'fabric', roughness: .9 }), box([w * .7, h * .3, .004], [0, h * .66, .027], { color: '#c6d3de', finish: 'fabric', roughness: .9 })],
  mirror: ([w, h], m) => [box([w, h, .03], [0, h / 2, 0], { ...m, bevel: .01 }), box([w * .86, h * .86, .006], [0, h / 2, .019], { color: '#cfd8de', metalness: 1, roughness: .03, finish: 'none' })],
  rug: ([w, , d], m) => [box([w, .016, d], [0, .008, 0], { ...m, bevel: .005 }), box([w * .86, .004, d * .82], [0, .018, 0], { ...m, color: '#d8cbb0' }), box([w * .74, .005, d * .66], [0, .019, 0], m)],
  books: ([w, h, d]) => Array.from({ length: 4 }, (_, i) => box([w * (1 - i * .08), h / 4 - .004, d * (1 - i * .05)], [i % 2 * .02, h / 4 * (i + .5), 0], { color: ['#7d2b23', '#27493a', '#2f3f66', '#b08a3e'][i], finish: 'fabric', roughness: .85, bevel: .006 })),
  basket: ([w, h], m) => [{ shape: 'lathe', size: [1, 1, 1], position: [0, 0, 0], profile: [[0, 0], [w * .38, 0], [w * .46, h * .5], [w * .5, h]].map(p => p.map(round)), ...m }, ...[.2, .45, .7, 1].map(k => ({ shape: 'torus', size: [round(w * (.82 + k * .18)), .025, round(w * (.82 + k * .18))], position: [0, round(h * k), 0], ...m }))],
  crate: ([w, h, d], m) => [...[0, 1, 2].flatMap(i => [box([w, h * .26, .02], [0, h * (.17 + i * .32), d / 2], m), box([w, h * .26, .02], [0, h * (.17 + i * .32), -d / 2], m), box([.02, h * .26, d], [-w / 2, h * (.17 + i * .32), 0], m), box([.02, h * .26, d], [w / 2, h * (.17 + i * .32), 0], m)]), box([w, .02, d], [0, .01, 0], m)],
  fireplace: ([w, h, d], m) => [box([w, h * .1, d], [0, h * .05, 0], m), ...[-1, 1].map(x => box([w * .18, h * .72, d], [x * w * .41, h * .46, 0], m)), box([w, h * .14, d], [0, h * .89, 0], m), box([w * 1.12, .06, d * 1.2], [0, h - .03, 0], { texture: 'planks', color: '#8a5a33', roughness: .5, bevel: .012 }),
    box([w * .64, h * .72, .04], [0, h * .46, -d / 2 + .05], { color: '#17120f', finish: 'stone', roughness: .9 }), ...[-1, 1].map(s => rod(w * .08, w * .46, [s * .04, h * .15, 0], { color: '#3a2416', finish: 'wood', rotation: [0, s * 20, 90] })),
    ...[[-.14, .3], [-.05, .44], [.05, .36], [.14, .24]].map(([x, k]) => ({ shape: 'cone', size: [round(w * .09), round(h * k), round(d * .18)], position: [round(w * x), round(h * (.18 + k / 2)), 0], color: '#ff8a1f', emissive: '#ff6a14', emissiveIntensity: 2.6 }))],
  pine: size => pine(size), birch: size => birch(size), baretree: size => bareTree(size),
  // Brasero : vasque sur pieds, bûches et flammes.
  firepit: ([w, h], m) => [{ shape: 'lathe', size: [1, 1, 1], position: [0, round(h * .2), 0], profile: [[0, 0], [w * .3, h * .02], [w * .46, h * .14], [w * .5, h * .3], [w * .44, h * .3]].map(p => p.map(round)), ...m },
    ...[0, 1, 2].map(i => rod(w * .05, h * .22, [Math.cos(i * 2.1) * w * .3, h * .11, Math.sin(i * 2.1) * w * .3], m)),
    ...[0, 1, 2].map(i => ({ ...rod(w * .1, w * .66, [0, h * .46, 0], { color: '#3a2416', finish: 'wood', roughness: .95 }), rotation: [0, i * 60, 90] })),
    ...[[0, .5, 1], [-.14, .34, .7], [.13, .3, .75]].map(([x, k, a]) => ({ shape: 'cone', size: [round(w * .24 * a), round(h * k), round(w * .2 * a)], position: [round(w * x), round(h * (.48 + k / 2)), 0], color: '#ff9a2e', emissive: '#ff7a1a', emissiveIntensity: 2.6 }))],
  logpile: ([w, h, d]) => {
    const across = Math.max(3, Math.round(w / .2)), size = w / across, rows = Math.max(1, Math.round(h / size));
    return Array.from({ length: rows }, (_, r) => Array.from({ length: across - r % 2 }, (_, i) => {
      const x = -w / 2 + size * (i + .5 + (r % 2) / 2), y = size * (r + .5) * .92;
      return [{ ...rod(size * .96, d, [x, y, 0], { color: '#5a3d28', finish: 'wood', roughness: .95 }), rotation: [90, 0, 0] },
        { ...rod(size * .72, .02, [x, y, d / 2], { color: '#c89a68', finish: 'wood', roughness: .8 }), rotation: [90, 0, 0] }];
    }).flat()).flat().concat([box([w, .04, d], [0, rows * size * .92 + .02, 0], { color: '#eef2f8', finish: 'plaster', roughness: .9 })]);
  },
  lantern: ([w, h], m) => [box([w, h * .06, w], [0, h * .03, 0], m), ...legs(w, h * .72, w, w * .08, m), box([w * 1.05, h * .06, w * 1.05], [0, h * .75, 0], m),
    { shape: 'cone', size: [round(w * 1.1), round(h * .16), round(w * 1.1)], position: [0, round(h * .86), 0], ...m }, { shape: 'torus', size: [round(w * .35), .012, round(w * .35)], position: [0, round(h * .96), 0], rotation: [90, 0, 0], ...m },
    box([w * .62, h * .6, w * .62], [0, h * .39, 0], { color: '#ffd9a0', emissive: '#ffb45a', emissiveIntensity: 1.4, opacity: .55 }), rod(w * .2, h * .24, [0, h * .18, 0], { color: '#f4ead2', emissive: '#ffcf80', emissiveIntensity: 1.8 })],
  // Couronne verte, à plat contre un mur, avec son nœud rouge.
  wreath: ([w]) => [...Array.from({ length: 28 }, (_, i) => ball([w * .2, w * .2, w * .12], [Math.cos(i / 28 * Math.PI * 2) * w * .39, w / 2 + Math.sin(i / 28 * Math.PI * 2) * w * .39, i % 2 * .02], { color: i % 3 ? '#24492c' : '#33603a', finish: 'fabric', roughness: 1 })),
    ...Array.from({ length: 10 }, (_, i) => ball([w * .04, w * .04, w * .04], [Math.cos(i * .63) * w * .39, w / 2 + Math.sin(i * .63) * w * .39, w * .08], { color: '#ffd9a0', emissive: '#ffc070', emissiveIntensity: 2.2 })),
    ...[-1, 1].map(x => ({ ...box([w * .17, w * .09, w * .05], [x * w * .08, w * .12, w * .09], { color: '#a8231f', finish: 'fabric', roughness: .8, bevel: .012 }), rotation: [0, 0, x * -22] })), box([w * .07, w * .07, w * .06], [0, w * .11, w * .1], { color: '#8d1c19', bevel: .012 })],
  // Billot : rondin debout, écorce et coupe claire.
  stump: ([w, h]) => [rod(w, h, [0, h / 2, 0], { color: '#5a3d28', finish: 'wood', roughness: .95 }), rod(w * .86, .02, [0, h + .008, 0], { color: '#c89a68', finish: 'wood', roughness: .8 }), rod(w * .9, .03, [0, h + .03, 0], { color: '#eef2f8', finish: 'plaster', roughness: .9, opacity: .7 })],
  // Fauteuil de jardin en lattes, dossier incliné et larges accoudoirs.
  adirondack: ([w, h, d], m) => [...[0, 1, 2, 3].map(i => box([w * .66, .025, d * .15], [0, h * (.38 - i * .025), d * (.3 - i * .17)], { ...m, bevel: .006 })),
    ...[-2, -1, 0, 1, 2].map(i => ({ ...box([w * .12, h * (.72 - Math.abs(i) * .04), .025], [i * w * .135, h * (.62 - Math.abs(i) * .015), -d * .34], { ...m, bevel: .008 }), rotation: [-22, 0, 0] })),
    ...[-1, 1].flatMap(x => [box([w * .18, .03, d * .85], [x * w * .42, h * .52, 0], { ...m, bevel: .008 }), box([.06, h * .52, .08], [x * w * .42, h * .26, d * .32], m), box([.06, h * .34, .08], [x * w * .42, h * .17, -d * .32], m)])],
  panel: ([w, h, d], m) => [box([w, h, d], [0, h / 2, 0], { ...m, bevel: Math.min(.012, d / 3) })]
};
// Meubles composés existants : adoptés tels quels, redimensionnés ensuite.
const COMPOSED = { sofa: PIECES.sofa, armchair: PIECES.armchair, coffeetable: PIECES.coffeeTable, diningtable: PIECES.diningTable };
const DEFAULT_SIZE = { table: [1.4, .75, .8], chair: [.46, .95, .46], stool: [.4, .65, .4], shelf: [1.1, 1.8, .34], cabinet: [1.2, .9, .45], lamp: [.42, 1.5, .42], vase: [.2, .35, .2],
  plant: [.5, .9, .5], cushion: [.45, .42, .14], blanket: [.7, .14, .5], frame: [.6, .8, .03], mirror: [.7, 1.1, .03], rug: [2.4, .02, 1.6], books: [.3, .16, .22], basket: [.45, .34, .45],
  crate: [.5, .34, .36], firepit: [.9, .6, .9], logpile: [1.4, .8, .5], lantern: [.22, .45, .22], wreath: [.6, .6, .12], adirondack: [.8, .95, .85], stump: [.4, .45, .4], pine: [3.4, 9, 3.4], birch: [3, 7, 3], baretree: [3, 5, 3], fireplace: [1.6, 1.25, .45], panel: [1, 1, .05] };
const COLORS = { lamp: '#2b2b30', firepit: '#3a2c24', lantern: '#24242a', vase: '#d9d4c8', plant: '#a85d3c', cushion: '#c9b79a', blanket: '#9c3b30', rug: '#8d5a4a', frame: '#4a3524', mirror: '#a8884f', fireplace: '#8d857a', basket: '#a87d4c' };
const DEFAULT_MATERIAL = { firepit: 'metal', lantern: 'metal', lamp: 'metal', vase: 'ceramic', plant: 'ceramic', cushion: 'tissu', blanket: 'laine', rug: 'laine', basket: 'osier', fireplace: 'pierre', sofa: 'tissu', armchair: 'tissu' };

export const OBJECT_KINDS = [...Object.keys(BUILDERS), ...Object.keys(COMPOSED)];

// Genre reconnu d'après un nom en français ou en anglais ; les plus précis d'abord.
const KINDS = [
  ['stump', /billot|souche|stump|log seat|rondin/i], ['firepit', /bras[ée]ro|fire ?pit|brazier|feu de camp|campfire/i], ['logpile', /b[ûu]cher|b[ûu]ches?|log ?pile|firewood|woodpile/i], ['lantern', /lanterne|lantern/i], ['wreath', /couronne|wreath/i], ['adirondack', /adirondack|fauteuil de jardin|deck ?chair|chaise de jardin/i],
  ['birch', /bouleau|birch/i], ['baretree', /arbre (nu|mort|d[ée]pouill[ée])|bare tree|dead tree/i], ['pine', /\bpins?\b|pine tree|\bpine\b/i],
  ['coffeetable', /table basse|coffee table/i], ['diningtable', /table [àa] manger|dining table/i], ['sofa', /canap[ée]|sofa|couch/i], ['armchair', /fauteuil|armchair/i],
  ['stool', /tabouret|stool/i], ['chair', /chaise|chair/i], ['table', /table|bureau|desk|console/i], ['shelf', /[ée]tag[èe]re|biblioth[èe]que|shelf|bookcase/i],
  ['cabinet', /buffet|commode|armoire|meuble|cabinet|dresser|sideboard/i], ['fireplace', /chemin[ée]e|fireplace/i], ['lamp', /lampe|lampadaire|lamp\b/i], ['vase', /vase|pichet|jug/i],
  ['plant', /plante|plant\b/i], ['cushion', /coussin|cushion|pillow/i], ['blanket', /plaid|couverture|blanket|throw/i], ['mirror', /miroir|mirror/i], ['frame', /cadre|tableau|poster|painting|picture/i],
  ['rug', /tapis|rug|carpet/i], ['books', /livres?|books?\b/i], ['basket', /panier|corbeille|basket/i], ['crate', /caisse|coffre|crate|chest/i]
];
// Le mot principal vient en premier (« lampe de table » est une lampe) : la correspondance la plus à gauche l'emporte.
export function kindMatch(name) {
  const found = KINDS.map(([kind, pattern]) => ({ kind, at: String(name ?? '').search(pattern) })).filter(item => item.at >= 0).sort((a, b) => a.at - b.at)[0];
  return found ?? null;
}
export const kindOf = name => kindMatch(name)?.kind ?? null;

// Étendue d'une liste de pièces, pour mettre un meuble composé aux dimensions demandées.
function extent(parts) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const part of parts) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], part.position[k] - part.size[k] / 2); max[k] = Math.max(max[k], part.position[k] + part.size[k] / 2); }
  return max.map((v, k) => v - min[k]);
}

export function buildObject({ kind, size, color, material, name } = {}) {
  const type = OBJECT_KINDS.includes(kind) ? kind : kindOf(kind) ?? kindOf(name);
  if (!type) throw Object.assign(new Error(`Genre d’objet inconnu « ${kind ?? name} » (${OBJECT_KINDS.join(', ')}). Pour autre chose, décris ses pièces avec build_model.`), { status: 400 });
  const tint = /^#[0-9a-f]{6}$/i.test(color ?? '') ? color.toLowerCase() : null;
  const valid = Array.isArray(size) && size.length === 3 && size.every(v => Number(v) > 0 && Number(v) <= 12);
  if (COMPOSED[type]) {
    const parts = COMPOSED[type]().map(part => ({ ...part }));
    // La matière principale est celle de la première pièce : les autres pièces de même matière la suivent.
    const main = parts[0].color;
    if (tint || material) for (const part of parts) if (part.color === main) {
      if (material) { delete part.texture; delete part.finish; Object.assign(part, materialProps(material, DEFAULT_MATERIAL[type] ?? 'bois')); }
      if (tint) part.color = tint;
    }
    const natural = extent(parts);
    return { kind: type, parts, size: valid ? size.map(Number) : natural.map(round), scale: valid ? size.map((v, k) => round(Math.max(.35, Math.min(2.8, Number(v) / natural[k])))) : [1, 1, 1] };
  }
  const dims = valid ? size.map(Number) : DEFAULT_SIZE[type];
  const skin = { ...materialProps(material, DEFAULT_MATERIAL[type] ?? 'bois'), color: tint ?? COLORS[type] ?? '#9a6b42' };
  return { kind: type, parts: BUILDERS[type](dims, skin).slice(0, 190), size: dims, scale: [1, 1, 1] };
}
