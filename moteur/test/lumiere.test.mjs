import test from 'node:test';
import assert from 'node:assert/strict';
import { ambiance, eclairer, enneigement, heure, horsFeuillage } from '../sortie/lumiere.mjs';
import { matiere } from '../sortie/scene.mjs';

test('l’heure se lit sur la couleur du ciel', () => {
  assert.equal(heure([230, 238, 248]), 'day'); assert.equal(heure([96, 119, 166]), 'blueHour'); assert.equal(heure([8, 10, 20]), 'night');
  assert.equal(heure([190, 110, 70]), 'dusk'); assert.equal(heure([250, 200, 170]), 'dawn'); assert.equal(heure(null), 'blueHour');
});
const vol = (x, z) => ({ x, y: 1, z, l: .1, h: .1, p: .1 });
const inventaire = { elements: [{ id: 'ciel-1', type: 'ciel', couleur: '#e6eef8', aire: 5 }], masques: {} };
test('trop de spots s’unissent sans perdre de lumière, le feu garde sa source', () => {
  const objets = [...Array.from({ length: 30 }, (_, i) => ({ id: `spot-${i}`, type: 'spot', volume: vol(i % 6, -i) })), { id: 'f', type: 'flammes', volume: vol(0, -3) }], r = eclairer({ objets, inventaire, metre: 2, lieu: 'dedans', max: 8 }), l = r.elements.filter(e => e.type === 'light');
  assert.equal(l.length, 8); assert.equal(l.filter(e => e.params.motion === 'flicker').length, 1);
  const spots = l.filter(e => e.params.motion === 'none').reduce((s, e) => s + e.params.intensity, 0); assert.ok(Math.abs(spots - 150 * .65 * (2 / 2.1) ** 2) < 2, `${spots}`); // en plein jour, les lampes comptent pour .65
});
test('une lampe éteinte sur la photo n’éclaire pas', () => {
  const photo = { width: 4, height: 1, data: new Uint8Array([10, 10, 10, 10, 10, 10, 255, 230, 180, 255, 230, 180]) }, masques = { a: { w: 4, h: 1, plages: [0, 2] }, b: { w: 4, h: 1, plages: [2, 2] } };
  const r = eclairer({ objets: [{ id: 'a', type: 'suspension', volume: vol(0, -2) }, { id: 'b', type: 'suspension', volume: vol(3, -2) }], inventaire: { elements: [], masques }, photo, metre: 1, lieu: 'dedans' }).elements.filter(e => e.type === 'light');
  assert.equal(r.length, 1); assert.equal(r[0].position[0], 3);
});
test('un brasero natif apporte déjà sa lumière', () => {
  const r = eclairer({ objets: [{ id: 'f', type: 'flammes', volume: vol(0, -2), support: 'b' }], inventaire: { elements: [{ id: 'b', type: 'brasero' }], masques: {} }, metre: 1, lieu: 'dehors' });
  assert.equal(r.elements.length, 0);
});
test('la matière suit la surface et sa teinte', () => {
  assert.equal(matiere('plafond', [160, 100, 60], true)[0], 'planks'); assert.equal(matiere('plafond', [230, 230, 228], true)[0], 'plaster'); assert.equal(matiere('mur', [40, 44, 60], false)[0], 'none');
});

const ciel = (haut, bas) => { const w = 20, h = 40, data = new Uint8Array(w * h * 3); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) data[3 * (y * w + x) + k] = haut[k] + (bas[k] - haut[k]) * y / (h - 1); return [{ width: w, height: h, data }, { w, h, plages: [0, w * h] }]; };
test('le dégradé du ciel choisit l’ambiance ; un crépuscule pâle n’est pas du jour', () => {
  assert.equal(ambiance(...ciel([120, 165, 225], [215, 230, 245])), 'day'); assert.equal(ambiance(...ciel([30, 35, 75], [220, 130, 80])), 'dusk');
  assert.notEqual(ambiance(...ciel([80, 100, 150], [165, 160, 185])), 'day'); assert.equal(ambiance(...ciel([4, 8, 18], [14, 20, 34])), 'night');
});
test('la neige d’un toit se mesure sur ses pixels clairs', () => {
  const data = new Uint8Array(300); data.fill(30); data.fill(170, 0, 120); const inv = { elements: [{ type: 'neige au sol', couleur: '#aab0c0', aire: 9 }] }, n = enneigement({ width: 100, height: 1, data }, { w: 100, h: 1, plages: [0, 100] }, inv); assert.ok(Math.abs(n - .4) < .03, `${n}`);
});

test('un toit vu par dessous montre sa neige par un liseré clair', async () => {
  const { lisere } = await import('../sortie/lumiere.mjs'), w = 40, h = 200, masque = { w, h, plages: Array.from({ length: 60 }, (_, i) => [(100 + i) * w, w]).flat() };
  const photo = bord => ({ width: w, height: h, data: Uint8Array.from({ length: w * h * 3 }, (_, i) => { const y = Math.floor(i / 3 / w); return y < 100 ? 110 : y < 103 ? bord : 35; }) });
  assert.equal(lisere(photo(170), masque), 1); assert.equal(lisere(photo(35), masque), 0); assert.equal(lisere(photo(115), masque), 0);
});

test('une guirlande lumineuse éclaire le mur qu’elle longe', () => {
  const g = { id: 'g', type: 'guirlande lumineuse', ligne: { points: [[0, 2, -4], [3, 2, -4], [6, 2, -4]] } }, r = eclairer({ objets: [g], inventaire: { elements: [{ id: 'g', type: 'guirlande lumineuse' }], masques: {} }, metre: 1, lieu: 'dehors' }), l = r.elements.filter(e => e.type === 'light');
  assert.equal(l.length, 2); assert.ok(l.every(e => e.position[1] < 2 && e.position[1] > 1.4)); assert.ok(l[0].position[0] < 3 && l[1].position[0] > 3);
});

test('une guirlande devant un mur noir éclaire à peine, devant un bois doré elle éclaire franchement', async () => {
  const { chaleurSous } = await import('../sortie/lumiere.mjs'), { viseur } = await import('../modele/nuage.mjs'), vue = viseur({ champ: 60, inclinaison: 0, roulis: 0, cap: 0 }, 100, 100), ph = c => ({ width: 100, height: 100, data: Uint8Array.from({ length: 30000 }, (_, i) => c[i % 3]) });
  assert.ok(chaleurSous([0, 1.5, -5], ph([12, 14, 21]), vue, 1) < .1); assert.equal(chaleurSous([0, 1.5, -5], ph([130, 70, 35]), vue, 1), 1);
});

test('un petit sapin éclaire moins qu’un grand', () => {
  const f = h => eclairer({ objets: [{ id: 's', type: 'sapin décoré', volume: { x: 0, y: 0, z: -4, l: 1, h, p: 1 } }], inventaire: { elements: [{ id: 's', type: 'sapin décoré' }], masques: {} }, metre: 1, lieu: 'dehors' }).elements.find(e => e.type === 'light').params.intensity;
  assert.ok(f(.8) < f(2.4) * .5); assert.ok(f(9) <= f(2.4) * 1.11);
});

test('une source collée à un mur s’en écarte vers la caméra, une source libre ne bouge pas', async () => {
  const { ecarter } = await import('../sortie/lumiere.mjs'), mur = { axe: 2, valeur: -5, contour: [[-2, 0], [2, 0], [2, 3], [-2, 3]] };
  assert.deepEqual(ecarter([0, 2, -4.9], [mur], .9), [0, 2, -4.1]); assert.deepEqual(ecarter([0, 2, -3], [mur], .9), [0, 2, -3]); assert.deepEqual(ecarter([4, 2, -4.9], [mur], .9), [4, 2, -4.9]);
});

test('la neige d’un arbre ne se confond pas avec le ciel vu entre ses branches', async () => {
  const { givre } = await import('../sortie/lumiere.mjs'), ph = l => ({ width: l.length, height: 1, data: Uint8Array.from(l.flat()) }), N = [160, 165, 185], C = [130, 140, 190], V = [30, 40, 35], M = n => ({ w: n, h: 1, plages: [0, n] });
  assert.equal(givre(ph([N, V, V, V]), M(4), N, C), .25); assert.equal(givre(ph([C, V, V, V]), M(4), N, C), 0); assert.equal(givre(ph([V, V]), M(2), N), 0);
});

test('le fond d’un arbre se lit autour de lui, pas dans son masque', async () => {
  const { fond } = await import('../sortie/lumiere.mjs'), w = 20, h = 20, data = new Uint8Array(w * h * 3).fill(90), plages = []; for (let y = 5; y < 20; y++) { plages.push(y * w + 6, 8); for (let x = 6; x < 14; x++) data.fill(10, 3 * (y * w + x), 3 * (y * w + x) + 3); }
  assert.deepEqual(fond({ width: w, height: h, data }, { w, h, plages }, [300, 250, 700, 1000]), [90, 90, 90]);
});

test('la même pièce vue à une autre échelle reçoit la même clarté', () => {
  const f = metre => { const l = eclairer({ objets: [{ id: 's', type: 'spot', volume: vol(1, -3) }], inventaire: { elements: [{ id: 's', type: 'spot' }], masques: {} }, metre, lieu: 'dedans' }).elements.find(e => e.type === 'light'); return l.params.intensity / Math.hypot(...l.position.map((v, i) => i === 1 ? v - metre : v)) ** 2; };
  assert.ok(Math.abs(f(1.8) / f(2.3) - 1) < .06, `${f(1.8)} ${f(2.3)}`);
});

test('la lumière d’un sapin est devant ses branches et reste chaude', () => {
  const v = { x: 1, y: 0, z: -4, l: 1.2, h: 2, p: 1.2 }, s = eclairer({ objets: [{ id: 's', type: 'sapin décoré', volume: v }], inventaire: { elements: [{ id: 's', type: 'sapin décoré' }], masques: {} }, metre: 1, lieu: 'dedans' }).elements.find(e => e.type === 'light');
  const d = Math.hypot(s.position[0] - v.x, s.position[2] - v.z); assert.ok(d > .9 && d < 1.1, String(d)); assert.ok(Math.hypot(s.position[0], s.position[2]) < Math.hypot(v.x, v.z), 'du côté de la caméra'); assert.ok(parseInt(s.params.color.slice(5), 16) <= 165);
  assert.deepEqual(horsFeuillage([5, 1, -4], { x: 1, z: -4, r: .6 }, .35), [5, 1, -4]);
});

test('une lampe n’éclaire pas un mur plus que la photo ne le montre', async () => {
  const { mesurer } = await import('../sortie/lumiere.mjs'), mur = vu => Array.from({ length: 25 }, (_, i) => ({ p: [(i % 5 - 2) * .3, 1 + Math.floor(i / 5) * .3, -5], axe: 2, cote: 1, clair: .1, vu })), l = () => [{ p: [0, 1.6, -4], cd: 5 }];
  const sombre = mesurer(l(), mur(.01), { m: 1 })[0].cd, clair = mesurer(l(), mur(1), { m: 1 })[0].cd; assert.equal(clair, 5); assert.ok(sombre < .8 && sombre > .2, String(sombre));
  assert.equal(mesurer([{ p: [0, 1.6, -6], cd: 5 }], mur(.01), { m: 1 })[0].cd, 5, 'derrière le mur'); assert.equal(mesurer([{ p: [9, 1.6, -4], cd: 5 }], mur(.01), { m: 1 })[0].cd, 5, 'trop loin');
});

test('une glace sombre au premier plan reflète peu le ciel', async () => {
  const { miroir } = await import('../sortie/lumiere.mjs'), W = 60, H = 60, ph = v => { const data = new Uint8Array(W * H * 3); for (let y = 0; y < H; y++) data.fill(y < 30 ? 150 : y < 45 ? 140 : v, 3 * y * W, 3 * (y + 1) * W); return { width: W, height: H, data }; }, m = (a, b) => ({ w: W, h: H, plages: Array.from({ length: b - a }, (_, y) => [(y + a) * W, W]).flat() });
  assert.ok(miroir(ph(50), m(30, 60), m(0, 30)) < .15); assert.ok(miroir(ph(145), m(30, 60), m(0, 30)) > .85); assert.equal(miroir(ph(50), m(30, 60), null), null);
});

test('dedans, une cloison donne des points là où son masque la montre, et seulement là', async () => {
  const { mursVus } = await import('../sortie/lumiere.mjs'), W = 100, H = 100, data = new Uint8Array(W * H * 3).fill(120), vue = { pixel: ([x, y, z]) => [50 + 50 * x / -z, 50 - 50 * y / -z] };
  const base = { objets: [{ id: 'mur-1', type: 'mur', paroi: { axe: 2, valeur: -4, long: [-2, 2], vert: [0, 2] }, pieces: [{ couleur: [200, 180, 150] }] }], photo: { width: W, height: H, data }, vue, m: 1, lieu: 'dedans' }, masque = (a, b) => ({ w: W, h: H, plages: Array.from({ length: H }, (_, y) => [y * W + a, b - a]).flat() });
  const tout = mursVus({ ...base, inventaire: { elements: [], masques: { 'mur-1': masque(0, W) } } }), moitie = mursVus({ ...base, inventaire: { elements: [], masques: { 'mur-1': masque(0, 50) } } }); assert.ok(tout.length > 40); assert.ok(moitie.length < tout.length * .6 && moitie.every(q => q.p[0] < 0)); assert.equal(mursVus({ ...base, inventaire: { elements: [], masques: {} } }).length, 0);
});
test('une suspension loin des murs est limitée par le sol qu’elle éclaire, un spot n’est pas jugé sur le plafond', async () => { const { mesurer } = await import('../sortie/lumiere.mjs');
  const sol = [], plafond = []; for (let x = -1; x <= 1; x += .3) for (let z = -1; z <= 1; z += .3) { sol.push({ p: [x, 0, z], axe: 1, cote: 1, rayon: 3.5, clair: .5, vu: .2 }); plafond.push({ p: [x, 3, z], axe: 1, cote: -1, rayon: 3.5, clair: .5, vu: .01 }); }
  const s = { type: 'suspension', p: [0, 1.7, 0], cd: 45 }; mesurer([s], sol, { m: 1 }); assert.ok(s.cd < 10 && s.cd > 1, `${s.cd}`);
  const t = { type: 'spot', p: [0, 2.9, 0], cd: 5 }; mesurer([t], plafond, { m: 1 }); assert.equal(t.cd, 5);
});
