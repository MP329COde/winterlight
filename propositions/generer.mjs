// Propositions de scènes de Noël à valider (P001…). Les fichiers produits restent dans
// propositions/scenes/ : ils ne rejoignent content/scenes qu'une fois validés.
// Usage : node propositions/generer.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { validateSceneData, serializeSceneData } from '../src/scene-data.js';
const OUT = fileURLToPath(new URL('./scenes/', import.meta.url));
mkdirSync(OUT, { recursive: true });

let els, n, seed;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = list => list[Math.floor(rnd() * list.length)];
const r2 = v => +v.toFixed(2);
const e = (type, p, params = {}, ry = 0, scale = [1, 1, 1]) => { n[type] = (n[type] || 0) + 1; els.push({ id: `${type}-${n[type]}`, type, name: `${type}-${n[type]}`, position: p.map(r2), rotation: [0, ry, 0], scale, params }); };
const at = type => (item, p, ry = 0, x = {}) => e(type, p, { item, ...x }, ry);
const yard = at('yarddecor'), deco = at('lightdecor'), gard = at('garden'), furn = at('furniture'), table = at('tabletop'), toy = at('toy'), fix = at('fixture'), gift = at('present');
const house = (architecture, p, ry = 0, x = {}) => e('house', p, { architecture, ...x }, ry);
const fir = (x, z, h = 4) => e('conifer', [x, 0, z], { model: pick(['nordmann', 'grand-sapin-royal', 'epicea-commun', 'pin-sylvestre']), height: r2(h * (.8 + rnd() * .45)) }, Math.floor(rnd() * 360));
const xmas = (p, h = 3, x = {}) => e('tree', p, { model: pick(['nordmann', 'grand-sapin-royal', 'nordmann-royal', 'sapin-opulent']), height: h, bulbs: 260, palette: pick(['classic', 'royal', 'emerald', 'nordic']), lightColor: pick(['warm', 'gold', 'multicolor']), snow: true, ...x });
const light = (p, color, intensity, distance, motion = 'none') => e('light', p, { kind: 'point', color, intensity, distance, motion });
const drift = (x, z, w = 3, d = 1.8, h = .25) => e('snowdrift', [x, 0, z], { width: w, depth: d, height: h, seed: Math.floor(rnd() * 900) });
// Guirlande toujours portée : un poteau à chaque extrémité.
const garland = (x, y, z, length, colors = 'warm') => {
  for (const side of [-1, 1]) e('primitive', [x + side * length / 2, 0, z], { shape: 'cylinder', color: '#3b2a1e', roughness: .85 }, 0, [.09, y + .05, .09]);
  e('stringlights', [x, y, z], { length, sag: .32, swags: Math.max(2, Math.round(length / 2.6)), density: 9, colors, greenery: true, foliage: pick(['fir', 'spruce', 'mixed']), fullness: .8 });
};
const rot = (x, z, deg) => { const a = deg * Math.PI / 180; return [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)]; };

// ---------- Arrière-plans (z < -5 et bords) ----------
const BACKDROPS = {
  village: ['au village', () => { house('colombage', [-7, 0, -8.5], 24, { stories: 3 }); house('brick', [-2.6, 0, -10.5], 6); house('chapel', [3, 0, -11], -8, { width: 3.6 }); house('cottage', [7.4, 0, -8.5], -26, { wallColor: pick(['#a8564a', '#d8b98a', '#56708c']) }); [[-11, -5], [11, -5], [-12, -11], [12, -11], [0, -15]].forEach(([x, z]) => fir(x, z, 4.6)); }],
  chalets: ['aux chalets', () => { house('chalet', [-6.8, 0, -8], 28, { width: 3.8 }); house('cabin', [0, 0, -11.5], 0, { width: 3.6 }); house('chalet', [6.8, 0, -8], -28, { width: 3.8 }); [[-11, -4], [-3.6, -12], [3.6, -12], [11, -4], [-10, -12], [10, -12]].forEach(([x, z]) => fir(x, z, 5)); e('logpile', [-5, 0, -5.6], { width: 1.8 }, 25); }],
  foret: ['dans la forêt', () => { for (let i = 0; i < 22; i++) { const x = -14 + i * 1.33 + rnd(); fir(x, -7 - rnd() * 8 - (Math.abs(x) < 3 ? 2 : 0), 4.4); } [[-8, -3], [8.4, -3], [-9.5, 0], [9.6, .5]].forEach(([x, z]) => fir(x, z, 4)); }],
  lac: ['au bord du lac', () => { e('icelake', [0, 0, -13], { surface: rnd() < .5 ? 'water' : 'ice', width: 40, depth: 13, reflection: .85 }); [[-10, -4], [10, -4], [-9, -7], [9.5, -7], [-12, -1], [12, -1]].forEach(([x, z]) => fir(x, z, 4.2)); house('cabin', [-8.4, 0, -5], 40, { width: 3 }); }],
  manoir: ['au manoir', () => { house('manor', [0, 0, -11], 0, { width: 7.5, depth: 4, stories: 3 }); for (const s of [-1, 1]) { gard('topiarycone', [s * 3.4, 0, -7.2], 0, { size: 2.2 }); e('fence', [s * 8, 0, -5.5], { style: 'iron', length: 4.6, height: 1.1 }, -s * 12); deco('conetree', [s * 6.4, 0, -7.6], 0, { size: 1.8 }); fir(s * 10.5, -9, 5); fir(s * 12, -3, 4); } e('icicles', [0, 3.3, -8.9], { length: 6 }); }],
  boutiques: ['rue des boutiques', () => { [-8.5, -4.6].forEach((z, i) => { house(i ? 'colombage' : 'shop', [-8, 0, z], 75, { stories: 2 + i }); house(i ? 'shop' : 'brick', [8, 0, z], -75); }); house('brick', [-2.8, 0, -11.5], 0); house('shop', [2.8, 0, -11.5], 0); for (const s of [-1, 1]) e('streetlamp', [s * 5.6, 0, -5], { style: 'crook' }, s > 0 ? 180 : 0); }],
  ferme: ['à la ferme', () => { house('stone', [-6.6, 0, -8], 24); house('cabin', [6.6, 0, -8.6], -24, { width: 3.4 }); for (const s of [-1, 1]) { e('fence', [s * 5.6, 0, -4.8], { style: 'rail', length: 4.4 }, -s * 10); e('fence', [s * 9.6, 0, -3.6], { style: 'rail', length: 3.6 }, -s * 30); } yard('hay', [-4.4, 0, -6], 20, { size: 1.6 }); yard('well', [4.4, 0, -6.2], -15, { size: 1.5 }); e('deciduous', [-10.5, 0, -6], { species: 'apple', height: 4, snow: .8 }); e('deciduous', [10.5, 0, -6.5], { species: 'oak', height: 5, snow: .8 }); [[-3, -13], [1, -14], [5, -13], [-9, -12], [11, -11]].forEach(([x, z]) => fir(x, z, 5)); }],
  feerie: ['dans le bois enchanté', () => { [[-7.5, -6, 'birch'], [-3.6, -9, 'willow'], [3.8, -9, 'birch'], [7.6, -6, 'oak'], [-10, -2, 'rowan'], [10, -2, 'beech']].forEach(([x, z, species]) => e('deciduous', [x, 0, z], { species, height: r2(3.8 + rnd() * 1.4), snow: .7, lights: true, lightColor: pick(['warm', 'gold', 'cold']), seed: Math.floor(rnd() * 900) })); for (let i = 0; i < 10; i++) fir(-13 + i * 2.9, -13 - rnd() * 3, 5); for (const x of [-5.6, 5.6]) deco('fireflies', [x, .5, -4], 0, { colors: 'gold' }); }]
};

// ---------- Sujets principaux (z de -4 à 3) ----------
const SUBJECTS = {
  creche: ['La crèche', () => { gard('nativity', [0, 0, -1.6], 0, { size: 2.6 }); e('lightstar', [0, 3.6, -1.9], { size: 1, points: 8, glow: 2.2, stake: 0 }); e('primitive', [0, 0, -2.6], { shape: 'cylinder', color: '#3b2a1e' }, 0, [.07, 3.3, .07]); yard('hay', [-2.2, 0, -1], 20, { size: 1.3 }); yard('hay', [2.3, 0, -1.3], -15, { size: 1.1 }); e('reindeer', [-3.2, 0, .2], { finish: 'wood' }, 45); e('lantern', [-1.3, 0, .1], { height: .55 }); e('lantern', [1.3, 0, .1], { height: .55 }); xmas([3.8, 0, -2], 3); }],
  marche: ['Le marché de Noël', () => { e('marketstall', [-3.3, 0, -1.6], { awning: '#a5141f' }, 24); e('marketstall', [0, 0, -2.8], { awning: '#24503a' }); e('marketstall', [3.3, 0, -1.6], { awning: '#1b2a55' }, -24); gard('barreltable', [-1.7, 0, .7], 20, { size: 1.3 }); gard('barreltable', [1.9, 0, 1], -20, { size: 1.3 }); gard('cocoacart', [-4.4, 0, 1.2], 35, { size: 1.3 }); xmas([4.6, 0, .6], 3); garland(0, 3.5, .1, 7.6, 'multicolor'); }],
  traineau: ['Le traîneau du Père Noël', () => { e('santasleigh', [1.4, 0, -.6], { size: 1.4 }, -60); [[-.5, .5], [-1.7, 1.2], [-2.9, 1.9]].forEach(([x, z], i) => e('reindeer', [x, 0, z], { height: 1.4, redNose: i === 2 }, -60)); yard('santasack', [3.4, 0, -.2], -20, { size: 1.6 }); yard('giftpile', [4, 0, 1], 10, { size: 1.4 }); gift('stack', [3, 0, 1.7], 25, { size: 1.5, snow: true }); yard('signpost', [-3.8, 0, -.6], 20, { size: 1.4 }); e('tracks', [2.6, 0, 3.6], { kind: 'sled', length: 6, curve: 55 }, 40); xmas([-2.4, 0, -3.4], 3.4); }],
  sucres: ['L’allée des sucres d’orge', () => { e('lightarch', [0, 0, .8], { width: 2.6, height: 2.8, colors: 'candy' }); e('lightarch', [0, 0, -2], { width: 2.6, height: 2.8, colors: 'candy' }); for (const z of [-3.2, -1, 1.6, 3]) { e('candycane', [-1.7, 0, z], { height: 1.1, lit: true }); e('candycane', [1.7, 0, z], { height: 1.1, lit: true }, 180); } e('cobblepath', [0, 0, 0], { length: 8, width: 1.5, curve: 0 }); deco('lightgifts', [-3.4, 0, .6], 20, { size: 1.4, colors: 'multicolor' }); e('snowman', [3.3, 0, 1], { scarf: 'red' }, -25); xmas([3.6, 0, -2.4], 3); e('mailbox', [-3.4, 0, -1.6], {}, 25); }],
  igloos: ['Le camp des igloos', () => { gard('igloo', [-3.2, 0, -2.4], 25, { size: 2.4 }); gard('igloo', [3.3, 0, -3], -30, { size: 2 }); gard('snowfort', [4.2, 0, .4], -40, { size: 1.4 }); e('campfire', [0, 0, -.8], { size: 1.2, benches: 3 }); yard('penguin', [-1.8, 0, 1.2], 30, { size: 1.3 }); yard('penguin', [-2.5, 0, 1.8], 60, { size: 1 }); yard('penguin', [1.8, 0, 1.5], -35, { size: 1.15 }); e('icesculpture', [-4.6, 0, .4], { shape: 'star', glow: 1.5 }); e('sled', [2.6, 0, 2.4], { snow: true }, -30); }],
  rennes: ['Les rennes lumineux', () => { xmas([0, 0, -2.6], 4.2, { lightColor: 'ice', palette: 'nordic' }); deco('wiredeer', [-2.6, 0, -.4], 30, { size: 1.8, colors: 'warm' }); deco('wiredeer', [2.4, 0, .2], -40, { size: 1.6, colors: 'warm' }); deco('wiredeer', [3.8, 0, -1.6], -20, { size: 1.2, colors: 'cold' }); e('reindeer', [-3.9, 0, 1], { finish: 'wood' }, 45); yard('fawn', [-1.4, 0, 1.4], 20, { size: 1.4 }); yard('owl', [3.8, 0, 1.6], -25, { size: 1.2 }); yard('rabbit', [1.4, 0, 2], -15, { size: 1.3 }); gift('stack', [.4, 0, -.9], 10, { size: 1.3, snow: true }); }],
  fontaine: ['La fontaine gelée', () => { e('frozenfountain', [0, 0, -1], { size: 1.7 }); for (const s of [-1, 1]) { gard('urn', [s * 2.4, 0, 0], 0, { size: 1.6 }); gard('topiarycone', [s * 3.2, 0, -2.2], 0, { size: 1.9 }); e('bench', [s * 3.8, 0, .6], {}, -s * 55); e('streetlamp', [s * 2.2, 0, -2.8], { style: 'globe' }); deco('conetree', [s * 5, 0, -1], 0, { size: 1.5 }); } e('cobblepath', [0, 0, 2.4], { length: 3.4, width: 1.8, curve: 0 }); }],
  kiosque: ['Le kiosque à musique', () => { e('bandstand', [0, 0, -3], { width: 4.4 }); toy('harp', [-1, .55, -2.7], 25, { size: 1.9 }); toy('violin', [1, .55, -2.5], -20, { size: 1.9 }); toy('trumpet', [.1, .55, -2.3], 0, { size: 1.9 }); for (const x of [-2.8, -1, 1, 2.8]) e('bench', [x, 0, 1.4], { width: 1.3 }, 180); e('streetlamp', [-4.2, 0, -.8]); e('streetlamp', [4.2, 0, -.8]); xmas([4.8, 0, 1], 2.8); yard('drum', [3, 0, -.6], 0, { size: 1.4 }); e('snowman', [-4.8, 0, 1.2], { headwear: 'beanie' }, 30); }],
  pont: ['Le pont sur l’étang', () => { e('icepond', [0, 0, -1], { width: 9.5, depth: 4.8, seed: Math.floor(rnd() * 90) + 1 }); e('woodbridge', [0, 0, -1], { length: 5.4, width: 1.4, arch: .7 }, 90); for (const s of [-1, 1]) { e('streetlamp', [s * 2, 0, 2], { style: 'crook' }, s > 0 ? 180 : 0); e('lantern', [s * 1.2, 0, 2.3], { height: .6, glow: 1.6 }); deco('globes', [s * 5.4, 0, .4], 0, { size: 1.4 }); } xmas([4.6, 0, -3], 3); }],
  bonshommes: ['La ronde des bonshommes', () => { [[-3.2, -1.6, 1.7, 'red', 'tophat'], [-1.1, -2.6, 2.2, 'green', 'beanie'], [1.3, -2, 1.4, 'blue', 'bucket'], [3.3, -1, 1.8, 'plaid', 'tophat'], [2.1, 1, 1, 'red', 'beanie'], [-2.2, 1, 1.2, 'blue', 'none']].forEach(([x, z, h, scarf, headwear], i) => e('snowman', [x, 0, z], { height: h, scarf, headwear, seed: i * 7 + 2, lean: (i % 3 - 1) * 4, buttons: 4 }, -x * 8)); gard('snowfort', [-4.8, 0, .2], 35, { size: 1.4 }); e('sled', [.2, 0, 2], { snow: true, runners: 'wood' }, 25); yard('shovel', [3.8, 0, 1], -10); gard('kennel', [4.8, 0, -1], -30, { size: 1.3 }); }],
  foire: ['La fête foraine', () => { e('carousel', [-2.2, 0, -2.4], { size: 1.4 }); e('marketstall', [3.2, 0, -2], { awning: '#a5141f' }, -30); e('lightarch', [1.3, 0, 1], { width: 2.6, height: 2.8, colors: 'multicolor', greenery: true }); yard('train', [-3.8, 0, 1.4], 35, { size: 2 }); yard('rockinghorse', [-1.4, 0, 1.6], -20, { size: 1.3 }); deco('globes', [3.6, 0, 1.6], 0, { size: 1.2 }); e('brazier', [4.8, 0, -.4], { style: 'cage' }); e('bench', [3.4, 0, .2], {}, -35); }],
  lutins: ['Le campement des lutins', () => { gard('teepee', [-3, 0, -2], 25, { size: 2.2 }); gard('gnome', [-1.5, 0, .2], 20, { size: 1.8 }); gard('gnome', [1.8, 0, -.2], -30, { size: 1.5 }); gard('gnome', [2.6, 0, 1], -50, { size: 1.2 }); gard('woodshed', [3.8, 0, -2.4], -30, { size: 1.7 }); e('campfire', [.2, 0, .4], { size: .9, benches: 3 }); gift('stack', [-3.3, 0, .8], 30, { size: 1.8, snow: true }); gift('cube', [-2.4, 0, 1.7], -15, { paper: 'flakes', color: '#24503a', size: 1.6, snow: true }); gift('hatbox', [3.4, 0, 1.6], 10, { paper: 'dots', size: 1.6, snow: true }); xmas([.4, 0, -3.4], 3.2); }],
  glace: ['Les sculptures de glace', () => { e('icepond', [0, 0, -.2], { width: 6.6, depth: 4, seed: 5, reeds: false }); e('icesculpture', [0, 0, -2.8], { shape: 'castle', size: 2, glow: 1.8 }); e('icesculpture', [-3.6, 0, -.8], { shape: 'swan', size: 1.4, glow: 1.4 }); e('icesculpture', [3.6, 0, -.8], { shape: 'heart', size: 1.4, glow: 1.4, color: '#c8a8ff' }); e('icesculpture', [-2.6, 0, 1.8], { shape: 'tree', size: 1, glow: 1.3 }); e('icesculpture', [2.6, 0, 1.8], { shape: 'star', size: 1, glow: 1.3 }); for (const s of [-1, 1]) deco('bush', [s * 4.8, 0, 1], 0, { colors: 'ice', size: 1.4 }); }],
  patinoire: ['La patinoire', () => { e('icepond', [0, 0, -.4], { width: 10, depth: 5.6, seed: 11, scratches: .9, reeds: false }); yard('penguin', [-1.6, 0, -.2], 30, { size: 1.5 }); yard('penguin', [.6, 0, -1.2], -50, { size: 1.3 }); yard('penguin', [2.2, 0, .4], -20, { size: 1.1 }); e('bench', [-4.6, 0, 1.8], {}, 55); yard('skates', [-3.6, 0, 2.4], 20, { size: 1.4 }); e('brazier', [4.6, 0, 1.8], { style: 'bowl' }); xmas([0, 0, -4.2], 3.8); garland(0, 3.4, -3.3, 8.4); }],
  sapin: ['Le grand sapin', () => { xmas([0, 0, -1.8], 5.2, { bulbs: 400 }); [['stack', -1.6, .2], ['cube', -.8, .6], ['cylinder', .9, .5], ['star', 1.7, 0], ['long', .2, 1], ['bag', -2.3, -.4], ['hatbox', 2.4, -.6]].forEach(([i, x, z], k) => gift(i === 'cylinder' ? 'round' : i, [x, 0, z], (k * 47) % 60 - 30, { paper: pick(['stripes', 'flakes', 'stars', 'plaid', 'firs']), color: pick(['#a3131d', '#24503a', '#1b2a55']), size: 1.7, snow: true })); e('nutcracker', [-3, 0, -.6], { height: 1.4 }, 20); e('nutcracker', [3, 0, -.6], { height: 1.4, coatColor: '#24503a' }, -20); for (const s of [-1, 1]) { e('streetlamp', [s * 4.4, 0, -1], { style: 'globe' }); e('bench', [s * 3.8, 0, 1.6], {}, -s * 40); } }],
  chocolat: ['La halte chocolat chaud', () => { gard('cocoacart', [-1.4, 0, -1], 15, { size: 2 }); gard('barreltable', [1.4, 0, -.4], -10, { size: 1.6 }); gard('barreltable', [3, 0, .8], 25, { size: 1.3 }); e('brazier', [.2, 0, .9], { style: 'drum', size: .8 }); e('bench', [-3.6, 0, .8], { style: 'log' }, 45); e('bench', [3.6, 0, -1.6], {}, -35); garland(0, 3.3, -2, 7); e('streetlamp', [-4.6, 0, -1.6]); xmas([4.8, 0, -2.4], 3); e('snowman', [-3, 0, -2.8], { scarf: 'plaid' }, 20); }],
  porte: ['Devant la maison décorée', () => { house('cottage', [0, 0, -3.2], 0, { width: 5, depth: 3, wallColor: pick(['#8c2f2a', '#e8d3b0', '#3f5a48', '#56708c']) }); e('icicles', [0, 2.9, -1.55], { length: 4.6 }); for (const s of [-1, 1]) { gard('sentry', [s * 1.5, 0, -1], 0, { size: 1.4 }); deco('conetree', [s * 3.8, 0, -1.6], 0, { size: 1.7 }); e('candycane', [s * .9, 0, 1.2], { height: .9, lit: true }, s > 0 ? 180 : 0); gard('windowbox', [s * 1.6, 0, -1.4], 0, { size: 1.3 }); e('fence', [s * 3.4, 0, 2], { length: 3.4, height: .7 }); } e('cobblepath', [0, 0, 1], { length: 4.6, width: 1.2, curve: 0 }); e('mailbox', [-2.4, 0, 2.4], {}, 15); yard('giftpile', [2.6, 0, .4], -20, { size: 1.2 }); }],
  luge: ['La colline aux luges', () => { drift(0, -4.5, 12, 6, 1.5); e('sled', [-2.2, 0, -.4], { snow: true, runners: 'wood', length: 1.5 }, 30); e('sled', [1.6, 0, .6], { length: 1.3 }, -25); e('sled', [3.4, 0, -1.2], { snow: true }, -60); gard('skirack', [-4, 0, -.8], 25, { size: 1.6 }); yard('skis', [4.4, 0, .6], -20, { size: 1.4 }); e('tracks', [-1, 0, 1.8], { kind: 'sled', length: 7, curve: 35 }, 15); e('tracks', [1.4, 0, 2], { kind: 'ski', length: 8, curve: -30 }, -10); e('snowman', [.4, 0, -1.4], { height: 1.6 }, 0); e('brazier', [3, 0, 1.8], {}); xmas([-4.6, 0, -3], 3); }],
  feu: ['La veillée autour du feu', () => { e('campfire', [0, 0, -.4], { size: 1.7, benches: 4, kettle: true }); e('logpile', [-3.4, 0, -1.4], { width: 1.8, snow: true }, 30); gard('woodshed', [3.6, 0, -2], -30, { size: 1.6 }); for (const s of [-1, 1]) { e('lantern', [s * 2.4, 0, 1.4], { height: .65, glow: 1.6 }); yard('pottedfir', [s * 4.2, 0, .4], 0, { size: 1.5 }); } yard('cocoa', [1.4, 0, 1.2], 0, { size: 1.3 }); yard('boots', [-1.5, 0, 1.4], 30, { size: 1.3 }); xmas([0, 0, -3.8], 3.6); }]
};

// ---------- Détails : petits objets semés au premier plan, sans chevauchement ----------
function details() {
  const taken = els.filter(x => !['horizon', 'light', 'stringlights', 'snowdrift', 'cobblepath', 'tracks', 'icepond', 'icelake'].includes(x.type))
    .map(x => [x.position[0], x.position[2], { house: 3, bandstand: 2.8, carousel: 2.4, marketstall: 1.4, santasleigh: 1.5, campfire: 1.6, conifer: 1.1, tree: 1.2 }[x.type] ?? .7]);
  const water = els.filter(x => x.type === 'icepond').map(x => [x.position[0], x.position[2], x.params.width / 2 + .3, x.params.depth / 2 + .3]);
  const free = (x, z, r) => taken.every(([a, b, s]) => Math.hypot(x - a, z - b) > r + s) && water.every(([a, b, w, d]) => ((x - a) / w) ** 2 + ((z - b) / d) ** 2 > 1);
  const small = [
    p => e('lantern', p, { height: r2(.3 + rnd() * .3), glow: 1.3 }),
    p => yard('pottedfir', p, rnd() * 360, { size: r2(.8 + rnd() * .6) }),
    p => gift(pick(['cube', 'flat', 'tall', 'round', 'hexagon']), p, rnd() * 360, { paper: pick(['stripes', 'flakes', 'stars', 'plaid', 'kraft']), color: pick(['#a3131d', '#24503a', '#1b2a55', '#8a6a2a']), size: r2(.7 + rnd() * .5), snow: true }),
    p => deco('luminaries', p, rnd() * 40 - 20, { size: .8 }),
    p => yard(pick(['pinecones', 'mushrooms', 'crate', 'firewood', 'birdhouse', 'rabbit', 'tit', 'squirrel', 'hedgehog', 'bells']), p, rnd() * 360, { size: r2(.8 + rnd() * .5) }),
    p => deco('stakes', p, rnd() * 360, { size: .8, colors: pick(['warm', 'gold']) }),
    p => e('candycane', p, { height: r2(.5 + rnd() * .35), lit: rnd() < .6 }, rnd() * 360)
  ];
  let placed = 0;
  for (let i = 0; i < 500 && placed < 22; i++) {
    const z = -3.5 + rnd() * 7.8, x = (rnd() - .5) * (z > 2 ? 11 : 14);
    if (Math.abs(x) < 2.4 && z > 0) continue; // l'axe de vue reste dégagé
    if (!free(x, z, .45)) continue;
    pick(small)([x, 0, z]); taken.push([x, z, .45]); placed++;
  }
  for (const [x, z] of [[-8, 3], [8.2, 2.6], [-10, -2], [10.4, -2.4], [-6, 5.6], [6.4, 5.4]]) drift(x, z, 4.2, 2.4, .3);
  e('tracks', [r2((rnd() - .5) * 2), 0, 4], { kind: pick(['boots', 'boots', 'fox', 'deer', 'hare']), length: 6, curve: Math.floor(rnd() * 60 - 30), density: 3, seed: Math.floor(rnd() * 900) }, Math.floor(rnd() * 30 - 15));
}
function motivate() {
  const found = [];
  for (const x of [...els]) {
    const [px, , pz] = x.position, ry = x.rotation[1], add = (rank, ...a) => found.push([rank, a]);
    if (x.type === 'house') { const [dx, dz] = rot(0, (x.params.depth ?? 2.4) / 2 + .9, ry); add(1, [px + dx, 1.3, pz + dz], '#ffab5c', 9, 7); }
    if (x.type === 'campfire') add(0, [px, .8, pz], '#ff7a2a', 20, 9, 'flicker');
    if (x.type === 'brazier') add(0, [px, .9, pz], '#ff8a3a', 10, 6, 'flicker');
    if (x.type === 'streetlamp') add(2, [px, 2.4, pz + .25], '#ffbe72', 8, 7);
    if (x.type === 'marketstall') add(1, [px, 1.6, pz + .7], '#ffc485', 8, 5);
    if (x.type === 'tree') add(1, [px, (x.params.height ?? 3) * .45, pz + 1.3], '#ffc27b', 6, 5);
    if (x.type === 'garden' && ['nativity', 'igloo', 'teepee', 'cocoacart'].includes(x.params.item)) add(0, [px, 1.1, pz + 1], '#ffb469', 7, 5);
    if (['icesculpture', 'bandstand', 'carousel'].includes(x.type)) add(1, [px, 1.8, pz + 1.4], '#cfe0ff', 6, 5);
  }
  found.sort((a, b) => a[0] - b[0]).slice(0, 12).forEach(([, a]) => light(...a));
}

const MOODS = { night: ['de nuit', 1.25, 1.2, -.05], blueHour: ['à l’heure bleue', 1.1, 1, 0], twilight: ['au crépuscule', 1.1, .95, .03], dusk: ['au couchant', 1.05, .85, .04], day: ['de jour', .9, 1, 0] };
const CAMERAS = [
  [[0, 2.1, 10.4], [0, 1.4, -1.5], 41], [[-4.6, 2.3, 9.4], [.3, 1.3, -1.6], 41], [[4.6, 2.3, 9.4], [-.3, 1.3, -1.6], 41],
  [[1.6, 1.25, 8.8], [-.2, 1.7, -2], 46], [[0, 4.4, 11.2], [0, .7, -1.6], 40], [[2.4, 1.8, 7.8], [-.4, 1.2, -1.4], 40], [[-1.8, 2.7, 12], [0, 1.4, -2], 46]
];

const list = [];
const add = (label, base, camera, settings, build) => list.push({ label, base, camera, settings, build });

Object.values(SUBJECTS).forEach(([subject, buildSubject], i) => Object.values(BACKDROPS).forEach(([backdrop, buildBackdrop], j) => {
  const mood = Object.keys(MOODS)[(i + j * 2) % 5], [when, exposure, moonLight, colorTemperature] = MOODS[mood], [position, target, fov] = CAMERAS[(i * 3 + j) % CAMERAS.length];
  add(`${subject} ${backdrop}, ${when}`, 'empty', { position, target, fov },
    { skyMood: mood === 'twilight' ? 'blueHour' : mood, look: mood === 'day' ? 'natural' : 'cinematic', exposure, moonLight, colorTemperature, envIntensity: 1.12, contrast: 1.06, vignette: .25, grain: .05, chromaticAberration: 0, bloom: true, bloomStrength: .2, snow: true, snowSize: .6, snowSpeed: .45, wind: .08, fog: false },
    () => { e('horizon', [0, 0, 0], { mood, mountains: true, moon: .7, light: 1.15 }); buildSubject(); buildBackdrop(); details(); motivate(); });
}));

// ---------- Intérieurs ----------
const PALETTES = [
  { name: 'rouge et or', main: '#a3131d', second: '#24503a', accent: '#c9932e', fabric: 'velvet', wood: 'walnut', wreath: 'berries' },
  { name: 'blanc nordique', main: '#e6dfd2', second: '#7d93a8', accent: '#c7ccd1', fabric: 'knit', wood: 'white', wreath: 'eucalyptus' }
];
const paper = () => pick(['stripes', 'flakes', 'stars', 'plaid', 'firs', 'dots', 'chevron', 'gingham', 'kraft']);
const gifts = (spots, P) => spots.forEach(([x, z]) => gift(pick(['cube', 'flat', 'tall', 'long', 'round', 'hexagon', 'hatbox', 'star', 'bag', 'stack']), [x, 0, z], rnd() * 60 - 30, { paper: paper(), color: pick([P.main, P.second]), accent: '#f4ead2', ribbon: P.accent, size: r2(1 + rnd() * .5) }));
const ROOMS = {
  lecture: ['Veillée de lecture', P => { furn('wingchair', [-2.9, 0, .6], 50, { color: P.main, fabric: P.fabric }); furn('footbench', [-1.8, 0, 1.3], 50, { color: P.main }); furn('sidetable', [-4, 0, 1.2], 0, { wood: P.wood }); table('teapot', [-4, .9, 1.2], 20); table('stackedbooks', [-1.6, 0, 2.2], 30); furn('floorlamp', [-4.4, 0, -1], 0); furn('bookshelf', [-5, 0, -2.3], 0, { wood: P.wood }); furn('pouf', [2.4, 0, 1.7], 0, { color: P.second, fabric: 'knit' }); }],
  pain: ['Goûter au pain d’épices', P => { furn('diningtable', [-3.2, 0, 1], 18, { wood: P.wood }); table('gingerhouse', [-3.2, 1.18, 1], 10); table('cookies', [-2.6, 1.18, 1.2], 0); table('cupcakes', [-3.8, 1.18, .8], -10); table('milk', [-3, 1.18, 1.4], 0); table('candyjar', [-3.6, 1.18, 1.2], 0); furn('chair', [-4, 0, 2.1], 40, { wood: P.wood }); furn('chair', [-2.2, 0, 2.2], -20, { wood: P.wood }); toy('teddy', [2.6, 0, 1.6], -30, { size: 1.5, color: P.main }); }],
  lettres: ['Lettres au Père Noël', P => { furn('desk', [-3.3, 0, .5], 30, { wood: P.wood }); table('letters', [-3.3, 1.02, .5], 30); table('milk', [-2.8, 1.02, .3], 0); fix('banker', [-3.8, 1.02, .7], 30); furn('chair', [-2.8, 0, 1.4], 210, { wood: P.wood }); e('mailbox', [-4.6, 0, -1], { style: 'pillar', height: 1.3, snow: false }, 20); toy('plane', [2.4, 0, 1.6], -30, { size: 1.3 }); gift('bag', [3, 0, .9], 0, { color: P.main }); }],
  musique: ['Récital au salon', P => { toy('piano', [-3.6, 0, -1.3], 30, { size: 1.9, wood: P.wood }); furn('stool', [-2.9, 0, -.1], 30); toy('harp', [3.3, 0, 1], -25, { size: 1.9 }); toy('guitar', [2.2, 0, 1.6], -15, { size: 1.6 }); toy('violin', [-2, 0, 1.9], 30, { size: 1.8 }); table('musicbox', [-1.3, 0, 2.3], 15, { size: 2 }); furn('armchair', [-4, 0, 1.4], 65, { color: P.second, fabric: P.fabric }); }],
  jouets: ['La nuit des jouets', P => { yard('rockinghorse', [-3, 0, 1], 45, { size: 1.3 }); yard('train', [0, 0, 2.3], 0, { size: 1.3 }); yard('drum', [2.2, 0, 1.9], 0); toy('dollhouse', [-4.2, 0, -.6], 40, { size: 1.6 }); toy('jackbox', [-2, 0, 1.9], 20, { size: 1.8 }); toy('marble', [3.4, 0, .6], -25, { size: 1.6 }); toy('robot', [1.4, 0, 2.4], -20); toy('blocks', [-1.3, 0, 2.5], 15); e('nutcracker', [-1.7, 0, .9], { height: 1, coatColor: P.main }, 15); e('nutcracker', [1.7, 0, .9], { height: 1, coatColor: P.second }, -15); }],
  emballage: ['L’atelier d’emballage', P => { furn('diningtable', [-3, 0, .8], 15, { festive: false, wood: P.wood }); gift('flat', [-3.5, 1.18, .9], 15, { size: .9, paper: 'kraft', bow: 'twine' }); gift('tall', [-2.6, 1.18, .6], -10, { size: .8, color: P.main }); table('letters', [-3, 1.18, 1.1], 0); furn('stool', [-2.2, 0, 1.9], 0); gifts([[-1.6, 1.8], [-.6, 2.3], [.6, 2.4], [1.6, 1.8], [2.6, 1.3], [3.3, .3]], P); }],
  diner: ['La table du réveillon', P => { furn('diningset', [-3, 0, 1], 12, { wood: P.wood }); table('centerpiece', [-3, 1.23, 1], 12); table('candelabra', [-3.8, 1.23, .8], 10); table('champagne', [-2.3, 1.23, 1.1], 0); table('placesetting', [-3.4, 1.23, 1.5], 12); table('placesetting', [-2.6, 1.23, .5], 190); table('wine', [-2.8, 1.23, 1.5], 0); furn('console', [3.6, 0, -1.6], -20, { wood: P.wood }); table('yulelog', [3.6, 1.12, -1.6], -20); }],
  cocoa: ['Chocolats chauds en famille', P => { furn('sofa3', [-3.6, 0, .9], 70, { color: P.main, fabric: P.fabric }); furn('coffeetable', [-1.9, 0, 1.6], 70, { wood: P.wood }); table('cocoa', [-1.9, .5, 1.5], 0); table('cookies', [-1.9, .5, 2], 0); table('candles3', [-1.9, .5, 1.1], 0, { wax: '#f3e8d2' }); furn('pouf', [2.3, 0, 1.6], 0, { color: P.second, fabric: 'knit' }); furn('tablelamp', [-4.6, 0, -1.2], 0); }]
};
Object.values(ROOMS).forEach(([theme, build], i) => ['fireplace', 'tree', 'fireplace'].forEach((base, v) => PALETTES.forEach((P, k) => {
  const camera = [[[0, 2.6, 8.2], [0, 1.6, -1.6], 41], [[-2.6, 2.4, 7.8], [0, 1.4, -1.4], 40], [[2.6, 2.9, 7.8], [-.6, 1.3, -1.2], 41]][v === 2 ? 2 : (i + k + v) % 2];
  add(`${theme} ${base === 'fireplace' ? (v ? 'devant la cheminée, vue de côté' : 'à la cheminée') : 'au pied du sapin'}, ${P.name}`, base, { position: camera[0], target: camera[1], fov: camera[2] },
    { look: 'cozy', exposure: 1.18, envIntensity: 1.15, contrast: 1.04, bloom: true, bloomStrength: .22, chromaticAberration: 0, grain: .05, snowSize: .7, snowSpeed: .5, fog: false, ornamentPalette: k ? 'nordic' : 'classic' },
    () => {
      build(P);
      light([-1.3, 4.8, 6.8], '#ffcf9a', 80, 0); light([3.6, 2.6, 1.8], '#ffb469', 9, 8); light([-3.8, 2.4, .8], '#b9ccff', 2.5, 7);
      if (base === 'fireplace') { [-1.4, -.5, .5, 1.4].forEach((x, s) => e('stocking', [x, 3.28, -1.72], { color: s % 2 ? P.second : P.main, pattern: ['striped', 'flake', 'dotted', 'plain'][(s + i) % 4] })); e('wreath', [0, 4.7, -2.5], { style: P.wreath, diameter: 1.15, frost: k ? .6 : 0, bowColor: P.main }); fix('sconce', [3.3, 2.5, -2.55], 0, { size: 1.4 }); }
      else { fix(k ? 'moravian' : 'globes', [1.9, 4.5, .5], 0, { size: 1.4 }); e('wreath', [-3.9, 2.7, -2.55], { style: P.wreath, diameter: .9, bowColor: P.main }); }
      gifts([[2.2, .6], [3, 1.5], [1.6, 1.3], [3.6, -.4]], P);
      e('candle', [2.5, 0, 2.1], { height: .42, radius: .06 }); e('candle', [2.75, 0, 2.25], { height: .3, radius: .06 }); e('lantern', [3.7, 0, 1], { height: .55 });
    });
})));

// ---------- Scènes à modèles 3D : chalet à la verrière ----------
const { readFileSync } = await import('node:fs');
const glass = JSON.parse(readFileSync(new URL('../content/scenes/chalet-verriere-lac.json', import.meta.url)));
const VIEWS = [['grand angle', [0, 2.8, 0], [0, 2.8, -10], 52], ['coin du poêle', [-.8, 2, -5.2], [1.4, 1.6, -10], 46], ['face au lac', [2.2, 2.4, -4.5], [-6, 2, -14], 52], ['grande tablée', [2.2, 2.6, -6.5], [7.5, 1.3, -14.5], 48], ['grand sapin', [.8, 2.4, -5], [-1.8, 2.8, -12.5], 46], ['depuis les canapés', [-2.4, 1.6, -4], [2, 2, -13], 55]];
[['dawn', 'à l’aube', 1.45], ['day', 'en plein jour', 1.2], ['blueHour', 'à l’heure bleue', 1.4], ['night', 'la nuit', 1.3]].forEach(([skyMood, when, exposure]) => VIEWS.forEach(([view, position, target, fov]) =>
  list.push({ label: `La verrière, ${view}, ${when}`, from: glass, camera: { position, target, fov }, settings: { ...glass.settings, skyMood, exposure, fog: false }, build: () => {} })));

const index = [];
list.forEach((item, i) => {
  const id = `p${String(i + 1).padStart(3, '0')}`;
  els = []; n = {}; seed = 1000 + i * 7919; item.build();
  const source = item.from ? { ...item.from, id, label: { fr: item.label }, camera: item.camera, settings: item.settings, elements: [...item.from.elements, ...els] }
    : { format: 1, id, base: item.base, label: { fr: item.label }, camera: item.camera, settings: item.settings, elements: els };
  writeFileSync(`${OUT}${id}.json`, serializeSceneData(validateSceneData(source)));
  index.push(`${id.toUpperCase()}\t${item.label}`);
});
writeFileSync(`${OUT}../index.tsv`, index.join('\n') + '\n');
console.log(index.length, 'propositions');
