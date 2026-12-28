// L'éclairage de la scène, lu sur la photo : l'heure donnée par le ciel, et une source par lampe, feu ou sapin allumé.
// Module pur. Positions en unités de caméra (converties en mètres par m) ; intensités en candelas, comme l'éditeur.
import { ajusterCiel, avantAffichage, teintesCiel } from './ciel.mjs';
import { decompresser } from '../inventaire/masques.mjs';
import { centile } from '../modele/nuage.mjs';

const lin = v => { const x = v / 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; };
const lum = c => .2126 * lin(c[0]) + .7152 * lin(c[1]) + .0722 * lin(c[2]);
const hex = c => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

// Ambiances admises par settings.skyMood : night, dawn, day, blueHour, dusk.
export function heure(ciel) {
  if (!ciel) return 'blueHour'; const L = lum(ciel), chaud = ciel[0] > ciel[2] * 1.05;
  if (L < .02) return 'night'; if (chaud) return L > .35 ? 'dawn' : 'dusk'; return L > .4 ? 'day' : 'blueHour';
}

// En plein jour sans ciel visible, l'application laisserait son fond de nuit : un ciel couvert, de la teinte de la neige qu'il éclaire, le remplace.
export function cielCouvert(neige) {
  const c = [1, 3, 5].map(i => parseInt(neige.slice(i, i + 2), 16)), teinte = k => hex(c.map(v => v * k));
  return { id: 'ciel', name: 'Ciel et lointains', type: 'horizon', position: [0, 0, 0], params: { mood: 'day', mountains: false, moon: 0, light: 1.6, custom: true, zenithColor: teinte(.62), horizonColor: teinte(.82), glowColor: teinte(.82) } };
}

// Sans ciel visible (sous-bois, rue étroite), la neige dit l'heure : au crépuscule elle vire au bleu sombre, en plein jour elle reste très claire.
export function neigeDeJour(inventaire) {
  const n = inventaire.elements.filter(e => e.type === 'neige au sol').sort((a, b) => b.aire - a.aire)[0];
  return !!n && lum([1, 3, 5].map(i => parseInt(n.couleur.slice(i, i + 2), 16))) > .45;
}

// Dégradé réel du ciel : sa bande haute et sa bande basse, comparées à celles des ambiances de l'application (teinte et clarté).
const AMBIANCES = { twilight: [[.02, .065, .2], [.27, .24, .43]], blueHour: [[.012, .03, .09], [.23, .3, .51]], dusk: [[.012, .02, .07], [.96, .42, .18]], dawn: [[.045, .085, .2], [1, .65, .58]], day: [[.16, .34, .66], [.85, .99, 1]], night: [[.0025, .005, .014], [.03, .05, .09]] };
export function ambiance(photo, masque) {
  const { w, plages } = masque, l = []; for (let k = 0; k < plages.length; k += 2) for (let i = plages[k]; i < plages[k] + plages[k + 1]; i += 7) l.push(i); if (l.length < 50) return null;
  const y = l.map(i => Math.floor(i / w)), a = centile(y, .2), b = centile(y, .8), moy = f => { const q = l.filter((_, k) => f(y[k])); return [0, 1, 2].map(c => q.reduce((s, i) => s + lin(photo.data[3 * i + c]), 0) / q.length); }, haut = moy(v => v <= a), bas = moy(v => v >= b), teinte = c => { const s = c[0] + c[1] + c[2] + 1e-4; return c.map(v => v / s); };
  const ecart = (p, q) => { const [m, n] = [teinte(p), teinte(q)]; return 4 * Math.hypot(...m.map((v, k) => v - n[k])) + .35 * Math.abs(Math.log((lum2(p) + .01) / (lum2(q) + .01))); };
  // Un ciel de jour est franchement clair ; sous ce seuil, un horizon pâle est un crépuscule.
  const L = lum2(moy(() => true)), possibles = Object.entries(AMBIANCES).filter(([nom]) => nom === 'day' ? L > .4 : nom === 'dawn' ? L > .3 : nom === 'night' ? L < .05 : true);
  return possibles.map(([nom, [z, h]]) => ({ nom, e: .5 * ecart(haut, z) + ecart(bas, h) })).sort((p, q) => p.e - q.e)[0].nom;
}
const lum2 = c => .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
// Un soir sans ciel visible (la forêt le cache) reste éclairé par lui : sans horizon, seules les lampes éclairaient et la neige sortait
// deux fois trop sombre. La neige dit sa clarté, comme pour un ciel vu ; sa teinte donne celle du ciel.
export function cielCache(neige) {
  const c = [1, 3, 5].map(i => parseInt(neige.slice(i, i + 2), 16)), teinte = k => hex(c.map(v => v * k)), voute = .65 * lum(c.map(v => v * .62)) + .35, light = Math.round(Math.min(3, Math.max(2, 5.2 * lum(c) / voute)) * 10) / 10;
  return { id: 'ciel', name: 'Ciel et lointains', type: 'horizon', position: [0, 0, 0], params: { mood: 'blueHour', mountains: false, moon: 0, light, custom: true, zenithColor: teinte(.45), horizonColor: teinte(.62), glowColor: teinte(.62) } };
}

// Part d'une surface couverte de neige : ses pixels presque aussi clairs que la neige au sol.
export function enneigement(photo, masque, inventaire) {
  const n = inventaire.elements.filter(e => e.type === 'neige au sol').sort((a, b) => b.aire - a.aire)[0]; if (!n || !photo || !masque) return null; const s = .55 * lum([1, 3, 5].map(i => parseInt(n.couleur.slice(i, i + 2), 16))); let c = 0, t = 0;
  for (let k = 0; k < masque.plages.length; k += 2) for (let i = masque.plages[k]; i < masque.plages[k] + masque.plages[k + 1]; i += 3) { t++; if (lum([photo.data[3 * i], photo.data[3 * i + 1], photo.data[3 * i + 2]]) > s) c++; } return t ? c / t : null;
}

// Part du ciel que renvoie une eau ou une glace : clarté de son premier plan (le tiers bas de son masque) sur celle du ciel. null sans ciel.
export function miroir(photo, eau, ciel) {
  if (!eau || !ciel) return null; const { w, plages: P } = eau, haut = Math.floor(P[0] / w), bas = Math.floor(P.at(-2) / w), seuil = haut + (bas - haut) * .67, med = (m, garde) => { const l = []; for (let k = 0; k < m.plages.length; k += 2) { if (!garde(Math.floor(m.plages[k] / w))) continue; for (let i = m.plages[k]; i < m.plages[k] + m.plages[k + 1]; i += 7) l.push(lum([photo.data[3 * i], photo.data[3 * i + 1], photo.data[3 * i + 2]])); } return l.length > 40 ? l.sort((a, b) => a - b)[l.length >> 1] : null; };
  const e = med(eau, y => y >= seuil), c = med(ciel, () => true); return e === null || !c ? null : Math.min(1, e / c);
}
// Un toit vu par dessous ne montre sa neige que sur sa tranche : un liseré clair, plus clair que le ciel au-dessus et que la rive dessous.
export function lisere(photo, masque) {
  if (!photo || !masque) return 0; const { w, h, plages } = masque, haut = new Int32Array(w).fill(h); for (let k = 0; k < plages.length; k += 2) { const y = Math.floor(plages[k] / w), a = plages[k] % w; for (let x = a; x < Math.min(w, a + plages[k + 1]); x++) if (y < haut[x]) haut[x] = y; }
  const L = (x, y) => { const i = 3 * (Math.max(0, Math.min(h - 1, y)) * w + x); return lum2([photo.data[i], photo.data[i + 1], photo.data[i + 2]]); }, moyenne = (x, a, b) => { let t = 0; for (let y = a; y < b; y++) t += L(x, y); return t / (b - a); }, e = Math.max(2, Math.round(h * .005)); let n = 0, c = 0;
  for (let x = 0; x < w; x += 2) if (haut[x] < h) { n++; let m = 0; for (let y = haut[x] - e; y <= haut[x] + e; y++) m = Math.max(m, L(x, y)); if (m > moyenne(x, haut[x] - 5 * e, haut[x] - 2 * e) + 18 && m > moyenne(x, haut[x] + 2 * e, haut[x] + 5 * e) + 30) c++; }
  return n ? c / n : 0;
}

// Intensité de référence (cd) et portée (m) par type ; la photo la module ensuite.
// Une pièce sans « ciel » repéré à part peut quand même voir le jour : il est resté dans le masque de ses vitres, dont la part claire dit la teinte.
// Rend cette teinte seulement quand c'est franchement le jour ; une vitre sombre ou éclairée par une lampe ne dit rien.
export function jourAuxFenetres(photo, inventaire) {
  if (!photo) return null; let t = 0; const c = [0, 0, 0];
  for (const e of inventaire.elements) if (/^(fenêtre|baie)/.test(e.type) && inventaire.masques[e.id]) { const n = nuances(photo, inventaire.masques[e.id]); if (!n) continue; t += e.aire; n.clair.forEach((v, k) => c[k] += v * e.aire); }
  const teinte = t ? c.map(v => v / t) : null; return teinte && heure(teinte) === 'day' ? teinte : null;
}
const dedansSpot = 5;
const SOURCES = { suspension: [14, 12], lustre: [20, 14], spot: [dedansSpot, 9], 'lampe à poser': [10, 8], lampadaire: [16, 10], applique: [10, 8], lanterne: [10, 8], 'lampadaire extérieur': [18, 12], flammes: [18, 12], 'sapin décoré': [8, 7] };
// Les suspensions, lampes et feux natifs portent déjà leur lumière.
const DEJA = new Set(['suspension', 'flammes', 'lampadaire', 'lampe à poser']);
const NATIVES = new Set(['brasero', 'feu de camp']); // le type natif apporte déjà sa lumière

// Éclat d'un élément sur la photo : le quart le plus clair de son masque, et sa teinte.
export function eclat(photo, masque) {
  const p = []; for (let k = 0; k < masque.plages.length; k += 2) for (let i = masque.plages[k]; i < masque.plages[k] + masque.plages[k + 1]; i++) p.push(i);
  if (!p.length) return null; const pas = Math.max(1, Math.floor(p.length / 2000)), l = p.filter((_, i) => i % pas === 0).map(i => [photo.data[3 * i], photo.data[3 * i + 1], photo.data[3 * i + 2]]), s = centile(l.map(lum), .75), h = l.filter(c => lum(c) >= s), couleur = [0, 1, 2].map(k => h.reduce((t, c) => t + c[k], 0) / h.length);
  return { valeur: lum(couleur), couleur };
}
// Étoffe d'un siège : sa part éclairée porte des reflets gris qui la violaceraient. Elle ne donne que la clarté (à mi-chemin de la
// médiane) ; la teinte reste celle de la médiane, lue sans ombres ni reflets.
export function etoffeDe(mediane, vif) { const k = Math.min((lum2(mediane) + lum2(vif)) / 2 / Math.max(1, lum2(mediane)), 255 / Math.max(1, ...mediane)); return mediane.map(v => v * k); }
// Couleur du corps d'une lampe : moyenne de la moitié médiane de son masque, sans le reflet blanc de son tiers le plus clair.
export function couleurCorps(photo, masque) {
  const l = []; for (let k = 0; k < masque.plages.length; k += 2) for (let i = masque.plages[k]; i < masque.plages[k] + masque.plages[k + 1]; i++) l.push([photo.data[3 * i], photo.data[3 * i + 1], photo.data[3 * i + 2]]);
  if (l.length < 6) return null; l.sort((a, b) => lum(a) - lum(b)); const h = l.slice(Math.floor(l.length * .25), Math.ceil(l.length * .75));
  return [0, 1, 2].map(k => h.reduce((t, c) => t + c[k], 0) / h.length);
}
// Les deux teintes d'un objet fait de deux matières : sa part la plus sombre et sa part la plus claire.
export function nuances(photo, masque) {
  const l = []; for (let k = 0; k < masque.plages.length; k += 2) for (let i = masque.plages[k]; i < masque.plages[k] + masque.plages[k + 1]; i++) l.push([photo.data[3 * i], photo.data[3 * i + 1], photo.data[3 * i + 2]]);
  if (l.length < 20) return null; l.sort((a, b) => lum(a) - lum(b)); const moyenne = p => [0, 1, 2].map(k => p.reduce((t, c) => t + c[k], 0) / p.length); return { sombre: moyenne(l.slice(0, Math.ceil(l.length * .25))), clair: moyenne(l.slice(Math.floor(l.length * .6), Math.ceil(l.length * .9))) };
}
// Teinte des marches d'un escalier ouvert : sans le limon ni la rampe, et sans le mur clair vu entre elles, moins coloré que le bois.
export function teinteMarches(photo, masque, retires) {
  const non = new Set(retires.flatMap(({ plages }) => { const r = []; for (let k = 0; k < plages.length; k += 2) for (let i = plages[k]; i < plages[k] + plages[k + 1]; i++) r.push(i); return r; })), l = [];
  for (let k = 0; k < masque.plages.length; k += 2) for (let i = masque.plages[k]; i < masque.plages[k] + masque.plages[k + 1]; i++) if (!non.has(i)) l.push([photo.data[3 * i], photo.data[3 * i + 1], photo.data[3 * i + 2]]);
  if (l.length < 40) return null; l.sort((a, b) => lum(a) - lum(b)); const vus = l.slice(Math.floor(l.length * .25)), sat = c => 1 - Math.min(...c) / Math.max(1, ...c), S = vus.map(sat), s = (centile(S, .1) + centile(S, .9)) / 2, bois = vus.filter(c => sat(c) >= s); return [0, 1, 2].map(k => bois.reduce((t, c) => t + c[k], 0) / bois.length);
}
// Part d'un arbre couverte de neige : aussi claire qu'elle, et distincte du fond vu entre les branches (à l'ombre, la neige a presque la teinte du ciel).
export function givre(photo, masque, neige, ciel = null) {
  const L = lum2(neige); let n = 0, t = 0; const d = (j, c) => Math.hypot(photo.data[j] - c[0], photo.data[j + 1] - c[1], photo.data[j + 2] - c[2]);
  for (let k = 0; k < masque.plages.length; k += 2) for (let i = masque.plages[k]; i < masque.plages[k] + masque.plages[k + 1]; i++) { const j = 3 * i; t++; if (lum2([photo.data[j], photo.data[j + 1], photo.data[j + 2]]) > .6 * L && (!ciel || d(j, ciel) > 25)) n++; }
  return t ? n / t : 0;
}
// Teinte médiane du fond juste autour de la moitié haute d'un objet, dans sa boîte (en millièmes).
export function fond(photo, masque, [x0, y0, x1, y1]) {
  const { width: w, height: h, data } = photo, dans = new Uint8Array(w * h), l = []; for (let k = 0; k < masque.plages.length; k += 2) dans.fill(1, masque.plages[k], masque.plages[k] + masque.plages[k + 1]);
  const a = Math.max(0, Math.floor(x0 / 1000 * w) - 6), b = Math.min(w, Math.ceil(x1 / 1000 * w) + 6), c = Math.max(0, Math.floor(y0 / 1000 * h)), d = Math.min(h, Math.ceil((y0 + y1) / 2000 * h)), pas = Math.max(1, Math.floor(Math.sqrt((b - a) * (d - c) / 4000)));
  for (let y = c; y < d; y += pas) for (let x = a; x < b; x += pas) if (!dans[y * w + x]) l.push(3 * (y * w + x)); return l.length < 8 ? null : [0, 1, 2].map(k => l.map(j => data[j + k]).sort((p, q) => p - q)[l.length >> 1]);
}
// Un nœud rouge pend-il au bas d'une couronne ? Il dépasse de son contour : on regarde au milieu, de son dernier tiers jusqu'un peu plus bas.
export function noeudRouge(photo, [x0, y0, x1, y1]) {
  const { width: w, height: h, data } = photo, l = x1 - x0, t = y1 - y0, X = [x0 + .25 * l, x1 - .25 * l].map(v => Math.round(v / 1000 * w)), Y = [y0 + .66 * t, y1 + .4 * t].map(v => Math.round(v / 1000 * h)); let n = 0, k = 0;
  for (let y = Math.max(0, Y[0]); y < Math.min(h, Y[1]); y++) for (let x = Math.max(0, X[0]); x < Math.min(w, X[1]); x++) { const j = 3 * (y * w + x), r = data[j]; k++; if (r > 60 && r > 2.2 * data[j + 1] && r > 2 * data[j + 2]) n++; }
  return k > 0 && n > k * .06;
}
// Des boules rouges se voient-elles dans ce sapin ? Sans elles, ses décorations sont claires.
export function rougeoie(photo, masque) {
  let n = 0, t = 0; for (let k = 0; k < masque.plages.length; k += 2) for (let i = masque.plages[k]; i < masque.plages[k] + masque.plages[k + 1]; i++) { const j = 3 * i, r = photo.data[j]; t++; if (r > 80 && r > 2.2 * photo.data[j + 1] && r > 2 * photo.data[j + 2]) n++; }
  return n > t * .012;
}
// Teinte d'une source : saturée au plus comme une ampoule chaude, toujours claire.
const teinte = c => { const M = Math.max(...c, 1); return c.map(v => Math.max(120, v / M * 255)); };

// Ampoules d'un sapin : jamais plus blanches qu'une guirlande chaude.
const doree = c => [c[0], Math.min(c[1], 222), Math.min(c[2], 165)];
// Sort un point du feuillage { x, z, r }, du côté de la caméra placée à l'origine, à d de ses branches.
export function horsFeuillage([x, y, z], { x: ax, z: az, r }, d) { if (Math.hypot(x - ax, z - az) >= r + d) return [x, y, z]; const D = Math.hypot(ax, az) || 1, k = Math.min(r + d, D * .6); return [ax - ax / D * k, y, az - az / D * k]; }

// Écarte un point des murs { axe, valeur, contour } plus proches que d, vers la caméra placée à l'origine.
export function ecarter(p, murs, d) {
  const q = p.slice(); for (const { axe, valeur, contour } of murs) { const k = axe === 0 ? 2 : 0, u = contour.map(c => c[0]), y = contour.map(c => c[1]); if (Math.abs(q[axe] - valeur) >= d || q[k] < Math.min(...u) || q[k] > Math.max(...u) || q[1] < Math.min(...y) || q[1] > Math.max(...y)) continue; q[axe] = valeur - Math.sign(valeur) * d; }
  return q;
}
// Chaleur visible sous un point accroché : 1 quand le bois y est franchement doré, presque 0 quand rien n'y est éclairé.
export function chaleurSous(p, photo, vue, m) {
  if (!photo || !vue) return .5; let t = 0, n = 0;
  for (const dx of [-.8, -.4, 0, .4, .8]) for (const dy of [.4, .7, 1, 1.4]) { const q = vue.pixel([p[0] + dx / m, p[1] - dy / m - 1, p[2]]); if (!q || q[0] < 0 || q[1] < 0 || q[0] >= photo.width || q[1] >= photo.height) continue; const i = 3 * (Math.floor(q[1]) * photo.width + Math.floor(q[0])); t += Math.max(0, photo.data[i] - photo.data[i + 2]); n++; }
  return n ? Math.max(.08, Math.min(1, t / n / 70)) : .3;
}

// Ce que chaque source ajoute aux murs voisins ne dépasse pas la clarté que la photo y montre.
// points : [{ p, axe, cote, clair (albédo), vu (clarté attendue des lampes, celle du ciel déjà retirée) }] ; sources : [{ p, cd }]. Réduit cd sur place, jamais ne l'augmente.
export function mesurer(sources, points, { m, pose = 1, rayon = 2.5, mini = 6, plus = 1 }) {
  const k = (s, q) => { const d = s.p.map((v, i) => (v - q.p[i]) * m), r2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, face = d[q.axe] * q.cote; return face <= 0 || r2 > (q.rayon ?? rayon) ** 2 || q.axe === 1 && q.cote < 0 && s.type === 'spot' ? 0 : pose * q.clair * face / Math.sqrt(r2) / (Math.PI * Math.max(.09, r2)); };
  for (let tour = 0; tour < 6; tour++) { const f = sources.map(s => { let n = 0, a = 0, b = 0; for (const q of points) { const w = k(s, q); if (!w) continue; n++; a += w * q.vu; b += w * sources.reduce((t, o) => t + o.cd * k(o, q), 0); } return n < mini || !b ? 1 : Math.min(plus, a / b); }); sources.forEach((s, i) => { s.cd *= Math.sqrt(f[i]); }); }
  return sources;
}
// Points de murs nus vus sur la photo, tous les 30 cm : ni fenêtre, ni guirlande, ni garde-corps devant. Dedans, le sol et le plafond comptent aussi :
// une suspension est souvent loin des murs, mais jamais loin de l'un des deux. Un spot éclaire vers le bas, le plafond ne dit rien de lui.
// Dedans, une cloison ne compte que là où son propre masque la montre : un autre mur peut passer devant elle.
export function mursVus({ objets, inventaire, photo, vue, m, lieu, sources = [] }) {
  const pris = new Uint8Array(photo.width * photo.height), teinter = blancs(inventaire, lieu), avant = avantAffichage(.9), l = [];
  // Le ciel éclaire déjà ces murs : la neige, blanche, dit de combien.
  const neige = inventaire.elements.filter(e => e.type === 'neige au sol' && !e.vu_par_vitre).sort((a, b) => b.aire - a.aire)[0], ciel = neige ? Math.min(1, lum2(avant([1, 3, 5].map(i => parseInt(neige.couleur.slice(i, i + 2), 16)))) / .8) : lieu === 'dedans' ? 0 : .3;
  for (const e of inventaire.elements) if (!(lieu === 'dedans' ? ['mur', 'sol', 'plafond'] : ['maison', 'mur', 'ciel', 'forêt']).includes(e.type) && inventaire.masques[e.id]) { const { plages } = inventaire.masques[e.id]; for (let k = 0; k < plages.length; k += 2) pris.fill(1, plages[k], plages[k] + plages[k + 1]); }
  for (const brut of objets) { let o = brut, sien = null;
    if (lieu === 'dedans') { const w = brut.paroi, plat = ['sol', 'plafond'].includes(brut.type) && brut.dalle, M = (w || plat) && inventaire.masques[brut.id]; if (!M || M.w !== photo.width) continue; sien = decompresser(M); o = plat ? { ...brut, type: 'mur', cote: brut.type === 'sol' ? 1 : -1, panneau: { axe: 1, valeur: brut.plan?.valeur ?? plat.y, contour: plat.contour.map(([x, z]) => [x, -z]) } } : { ...brut, panneau: { axe: w.axe, valeur: w.valeur, contour: [[w.long[0], w.vert[0]], [w.long[1], w.vert[0]], [w.long[1], w.vert[1]], [w.long[0], w.vert[1]]] } }; }
    if (!o.panneau || o.type !== 'mur' && o.type !== 'maison' && !/^facade/.test(o.id) || !o.pieces?.[0]?.couleur) continue; const { axe, valeur, contour: c } = o.panneau, clair = lum(teinter(o.pieces[0].couleur)), u = c.map(p => p[0]), y = c.map(p => p[1]), pas = .3 / m;
    for (let a = Math.min(...u) + pas / 2; a < Math.max(...u); a += pas) for (let b = Math.min(...y) + pas / 2; b < Math.max(...y); b += pas) {
      let d = false; for (let i = 0, j = c.length - 1; i < c.length; j = i++) if (c[i][1] > b !== c[j][1] > b && a < (c[j][0] - c[i][0]) * (b - c[i][1]) / (c[j][1] - c[i][1]) + c[i][0]) d = !d; if (!d) continue;
      const p = axe === 0 ? [valeur, b, a] : axe === 1 ? [a, valeur, b] : [a, b, valeur], q = vue.pixel([p[0], p[1] - 1, p[2]]); if (!q) continue; const x = Math.floor(q[0]), z = Math.floor(q[1]); if (x < 0 || z < 0 || x >= photo.width || z >= photo.height || pris[z * photo.width + x] || sien && !sien[z * photo.width + x]) continue;
      const i = 3 * (z * photo.width + x); l.push({ p, axe, cote: o.cote ?? -Math.sign(valeur), ...(axe === 1 ? { rayon: 3.5 } : {}), clair, vu: (v => Math.max(.1 * v, v - clair * ciel))(lum2(avant([0, 1, 2].map(k => photo.data[i + k])))) });
    } }
  // Dehors, la neige ou la terre sous une lampe basse dit sa force mieux que tout : une lanterne de jardin est souvent loin des murs.
  if (lieu !== 'dedans' && sources.length) for (const e of inventaire.elements.filter(e => ['neige au sol', 'terrain'].includes(e.type) && !e.vu_par_vitre && inventaire.masques[e.id]?.w === photo.width)) {
    const sien = decompresser(inventaire.masques[e.id]), clair = e.type === 'neige au sol' ? .85 : lum(teinter([1, 3, 5].map(i => parseInt(e.couleur.slice(i, i + 2), 16)))), pas = .25 / m;
    for (const s of sources) if (s.p[1] < 3 / m) for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) { const p = [s.p[0] + i * pas, 0, s.p[2] + j * pas], q = vue.pixel([p[0], -1, p[2]]); if (!q) continue; const x = Math.floor(q[0]), z = Math.floor(q[1]); if (x < 0 || z < 0 || x >= photo.width || z >= photo.height || !sien[z * photo.width + x]) continue;
      const k = 3 * (z * photo.width + x), v = lum2(avant([photo.data[k], photo.data[k + 1], photo.data[k + 2]])); l.push({ p, axe: 1, cote: 1, clair, vu: Math.max(.1 * v, v - clair * ciel) }); }
  }
  return l;
}

// Dehors, aucun mur ne renvoie la lumière et l'application ajoute déjà le halo des ampoules : à la force des pièces, les lampes brûlent
// un intérieur vu du jardin. Facteur choisi en mesurant douze photos d'extérieur.
const DEHORS = .35;
export function eclairer({ objets, inventaire, photo, metre: m, lieu, vue = null, max = 14, natifs = false }) {
  const dedans = lieu === 'dedans', par = new Map(inventaire.elements.map(e => [e.id, e])), ciel = inventaire.elements.filter(e => e.type === 'ciel').sort((a, b) => b.aire - a.aire)[0], cc = ciel ? [1, 3, 5].map(i => parseInt(ciel.couleur.slice(i, i + 2), 16)) : dedans ? jourAuxFenetres(photo, inventaire) : null, vu = ciel && photo && inventaire.masques[ciel.id] ? ambiance(photo, inventaire.masques[ciel.id]) : null, mood = dedans && heure(cc) === 'day' ? 'day' : vu ?? (cc ? heure(cc) : neigeDeJour(inventaire) ? 'day' : heure(null));
  const l = []; for (const o of objets) {
    const s = (dedans && o.type === 'lanterne' ? undefined : SOURCES[o.type]), v = o.volume; if (!s || !v || o.dehors && dedans || NATIVES.has(par.get(o.support)?.type)) continue;
    const e = photo && inventaire.masques[o.id] ? eclat(photo, inventaire.masques[o.id]) : null; if (e && e.valeur < .06 && o.type !== 'sapin décoré') continue; // éteinte sur la photo
    const pend = ['suspension', 'lustre', 'spot'].includes(o.type), sousToit = !dedans && o.type === 'spot', y = sousToit ? v.y - .4 / m : pend ? v.y - .06 : v.y + v.h * .6; // sous un avant-toit, une lumière collée au bois y ferait une tache blanche
    l.push({ de: [o.id], type: o.type, ...(o.abat ? { propre: true } : {}), p: [v.x, o.abat ? v.y - .25 * v.l : y, v.z], cd: s[0] * (sousToit ? .6 : 1) * (o.type === 'sapin décoré' ? Math.max(.3, Math.min(1.1, v.h * m / 2.4)) : 1) * (e ? Math.max(.5, Math.min(1.5, .5 + e.valeur * 1.4)) : 1), portee: s[1], couleur: o.type === 'sapin décoré' ? doree(e ? teinte(e.couleur) : [255, 208, 160]) : o.type === 'lanterne' && e && couleurCorps(photo, inventaire.masques[o.id]) ? teinte(couleurCorps(photo, inventaire.masques[o.id])) : e ? teinte(e.couleur) : [255, 208, 160], feu: o.type === 'flammes', ...(o.type === 'sapin décoré' ? { arbre: { x: v.x, z: v.z, r: Math.max(v.l, v.p) / 2 } } : {}) });
  }
  // Sa force est celle que la photo montre juste sous elle.
  // Une guirlande lumineuse éclaire ce qu'elle longe : ses ampoules sont réunies en une source tous les trois mètres environ, un peu plus bas qu'elle.
  for (const o of objets) {
    if (o.type !== 'guirlande lumineuse' || o.dehors && dedans || !(o.ligne?.points?.length > 1)) continue; const e = photo && inventaire.masques[o.id] ? eclat(photo, inventaire.masques[o.id]) : null; if (e && e.valeur < .06) continue;
    const P = o.ligne.points, d = [0]; for (let i = 1; i < P.length; i++) d.push(d[i - 1] + Math.hypot(...P[i].map((v, k) => v - P[i - 1][k]))); const L = d.at(-1) * m, n = Math.max(1, Math.min(4, Math.round(L / 3)));
    for (let j = 0; j < n; j++) { const t = d.at(-1) * (j + .5) / n, i = Math.max(1, d.findIndex(v => v >= t)), f = (t - d[i - 1]) / Math.max(1e-9, d[i] - d[i - 1]), p = P[i - 1].map((v, k) => v + (P[i][k] - v) * f); l.push({ de: [o.id], type: o.type, p: [p[0], p[1] - .3 / m, p[2]], cd: Math.min(8, L / n * 2.4) * chaleurSous(p, photo, vue, m), portee: 7, couleur: e ? teinte(e.couleur) : [255, 200, 140], feu: false }); }
  }
  // Collée à un mur, une source y ferait une tache blanche : elle s'en écarte, du côté de la caméra.
  if (!dedans) for (const s of l) if (!s.feu) s.p = ecarter(s.p, objets.filter(o => o.panneau).map(o => o.panneau), .9 / m);
  // Dans les branches, une source blanchirait les aiguilles qui la touchent : celle d'un sapin se tient devant lui, hors du feuillage.
  for (const s of l) if (s.arbre) s.p = horsFeuillage(s.p, s.arbre, .35 / m);
  // Trop de petites sources coûtent cher à afficher : les deux plus proches de même type s'unissent, sans perdre de lumière.
  while (l.length > max) { let b = null; for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { if (l[i].feu || l[j].feu) continue; const d = Math.hypot(...l[i].p.map((v, k) => v - l[j].p[k])) * (l[i].type === l[j].type ? 1 : 4); if (!b || d < b.d) b = { d, i, j }; } if (!b) break; const [x, y] = [l[b.i], l[b.j]], t = x.cd + y.cd; l.splice(b.j, 1); l[b.i] = { ...x, de: [...x.de, ...y.de], p: x.p.map((v, k) => (v * x.cd + y.p[k] * y.cd) / t), cd: t, portee: Math.max(x.portee, y.portee), couleur: x.couleur.map((v, k) => (v * x.cd + y.couleur[k] * y.cd) / t) }; }
  // Le jour entre par chaque grande baie : une source juste devant la vitre, à la mesure du ciel et de la surface. Elle est neutre,
  // car les couleurs de la pièce viennent de la photo et portent déjà la teinte de la lumière. De jour, les lampes comptent moins.
  if (dedans && mood === 'day') for (const s of l) if (!s.feu && s.type !== 'sapin décoré') s.cd *= .65;
  if (dedans && cc) for (const o of objets.filter(o => o.type === 'fenêtre' && o.contour && !o.parent && o.plan)) {
    const x = o.contour.map(p => p[0]), y = o.contour.map(p => p[1]), a = Math.min(...x), b = Math.max(...x), bas = Math.min(...y), haut = Math.max(...y), aire = (b - a) * (haut - bas) * m * m; if (aire < 1.5) continue;
    const { axe, valeur } = o.plan, d = valeur - Math.sign(valeur) * .5, n = b - a > 2 * (haut - bas) ? 2 : 1; for (let i = 0; i < n; i++) { const u = a + (b - a) * (i + .5) / n, h = bas + (haut - bas) * .55; l.push({ de: [o.id], type: 'jour', p: axe === 0 ? [d, h, u] : [u, h, d], cd: Math.min(mood === 'day' ? 55 : 16, aire * (2.1 / m) ** 2 * (mood === 'day' ? 1.2 : .35) * lum(cc)) / n, portee: 20, couleur: mood === 'day' ? [255, 250, 244] : cc.map((v, k) => k === 2 ? 255 : v / Math.max(...cc) * 245) }); }
  }
  // La clarté d'une pièce ne dépend pas de l'échelle trouvée : deux fois plus grande, elle demande quatre fois plus de lumière. Les forces ci-dessus valent pour des yeux à 2,1 m.
  const ech = Math.max(.6, Math.min(1.6, m / 2.1)); for (const s of l) { s.cd *= ech * ech; s.portee = Math.round(s.portee * ech * 10) / 10; }
  const noms = { jour: 'Lumière du jour', flammes: 'Lumière du feu', 'sapin décoré': 'Lueur du sapin' }, n = {};
  // Chaleur générale : rapport rouge / bleu de la photo hors du ciel et des vitres, reporté sur l'étalonnage de la scène.
  let chaleurDehors = 0; if (photo && !dedans) { const murs = new Uint8Array(photo.width * photo.height); for (const e of inventaire.elements) if (/^(maison|porche|mur|porte)/.test(e.type) && inventaire.masques[e.id]) { const { plages } = inventaire.masques[e.id]; for (let k = 0; k < plages.length; k += 2) murs.fill(1, plages[k], plages[k] + plages[k + 1]); } let r = 0, b = 0; for (let i = 0; i < murs.length; i += 11) if (murs[i]) { const L = photo.data[3 * i] + photo.data[3 * i + 1] + photo.data[3 * i + 2]; if (L > 120) { r += photo.data[3 * i]; b += photo.data[3 * i + 2]; } } chaleurDehors = Math.round(Math.max(0, Math.min(.6, (r / Math.max(1, b) - 1) * .8)) * 100) / 100; }
  let chaleur = 0; if (photo && dedans) { const hors = new Uint8Array(photo.width * photo.height); for (const e of inventaire.elements) if ((e.vu_par_vitre || e.type === 'ciel') && inventaire.masques[e.id]) { const { plages } = inventaire.masques[e.id]; for (let k = 0; k < plages.length; k += 2) hors.fill(1, plages[k], plages[k] + plages[k + 1]); } let r = 0, b = 0; for (let i = 0; i < hors.length; i += 37) if (!hors[i]) { r += photo.data[3 * i]; b += photo.data[3 * i + 2]; } chaleur = Math.round(Math.max(-.4, Math.min(.6, (r / Math.max(1, b) - 1) * .8)) * 100) / 100; }
  if (!dedans && chaleurDehors) chaleur = chaleurDehors;
  // Le ciel visible : le studio vide reste noir sans lui. Dedans, il ne fait qu'habiller les vitres.
  const vuCiel = ciel && photo && inventaire.masques[ciel.id], teintes = vuCiel ? (vue && ajusterCiel(photo, vuCiel, vue, avantAffichage(dedans ? 1 : .9, chaleur))) || teintesCiel(photo, vuCiel) : null;
  // La neige dit combien de lumière tombe du ciel : elle est blanche, donc sa clarté sur la photo est celle de l'éclairage.
  const rvb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), blanche = inventaire.elements.filter(e => e.type === 'neige au sol' && !e.vu_par_vitre).sort((a, b) => b.aire - a.aire)[0], voute = teintes ? .65 * lum(rvb(teintes.horizon)) + .35 : null;
  // Ces forces sont réglées sur l'heure bleue ; le ciel de jour de l'application éclaire plus de trois fois plus à force égale : dehors de jour,
  // la force baisse d'autant, sinon la neige brûle, et son halo voile toute l'image.
  const pleinJour = !dedans && mood === 'day' && !!cc;
  const besoin = dedans ? mood === 'day' ? .8 : .4 : (blanche && voute ? Math.max(2, Math.min(5, 5.2 * lum(rvb(blanche.couleur)) / voute)) : 2.5) * (pleinJour ? .8 / 2.6 : 1), jourCiel = Math.round(Math.min(3, besoin) * 10) / 10;
  // Au-delà du maximum de la lumière du ciel, c'est l'exposition qui monte ; les teintes du ciel baissent d'autant pour rester celles de la photo.
  const pose = dedans ? Math.round((mood === 'day' ? 1.22 : 1.5) * suivre(photo) * 100) / 100 : Math.round(Math.max(1, besoin / 3.25) * 100) / 100, voile = h => pose === 1 ? h : hex(rvb(h).map(v => { const x = lin(v) / pose; return 255 * (x <= .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055); }));
  const horizon = cc ? [{ id: 'ciel', name: 'Ciel et lointains', type: 'horizon', position: [0, 0, 0], params: { mood, mountains: inventaire.elements.some(e => e.type === 'montagne' || e.type === 'colline'), moon: 0, light: jourCiel, ...(teintes ? { custom: true, zenithColor: voile(teintes.zenith), horizonColor: voile(teintes.horizon), glowColor: voile(teintes.lueur) } : {}) } }] : mood === 'day' && blanche ? [cielCouvert(blanche.couleur)] : !dedans && blanche ? [cielCache(blanche.couleur)] : [];
  if (photo && vue) mesurer(l.filter(s => !s.feu && s.type !== 'jour'), mursVus({ objets, inventaire, photo, vue, m, lieu, sources: l.filter(s => !s.feu) }), { m, pose });
  // Dedans, le sapin natif porte déjà ses lumières : une lueur en plus blanchit la table et le sol autour de lui.
  const double = s => natifs && (DEJA.has(s.type) && !s.propre || dedans && s.type === 'sapin décoré');
  const elements = l.filter(s => s.cd > (dedans ? .4 : .15) && !double(s)).map(s => { const nom = noms[s.type] ?? `Lumière ${s.type}`; n[nom] = (n[nom] ?? 0) + 1; return { id: `lumiere-${s.type.normalize('NFD').replace(/[^a-zA-Z]+/g, '-').toLowerCase().replace(/^-+|-+$/g, '')}-${n[nom]}`, name: `${nom} ${n[nom]}`, type: 'light', position: s.p.map(v => Math.round(v * m * 1000) / 1000), params: { kind: 'point', color: hex(s.couleur), intensity: Math.max(.1, Math.round(Math.min(200, s.cd) * (dedans ? 1 : DEHORS) * 10) / 10), distance: s.portee, motion: s.feu ? 'flicker' : 'none', ...(s.type === 'spot' ? { kind: 'spot', angle: 1.05, penumbra: .9 } : {}) } }; }); // un spot encastré éclaire vers le bas, jamais son propre plafond
  // Dedans, les couleurs lues sur une photo chaude portent déjà la teinte des lampes, que le rendu éclaire une seconde fois : la saturation baisse d'autant (au plus d'un cinquième). Dehors, rien ne change.
  return { retirer: dedans || mood !== 'day' || !cc && blanche ? ['studio-key', 'studio-sky'] : [], elements: [...horizon, ...elements], reglages: { ...(inventaire?.elements.some(e => e.type === 'sapin décoré') ? { treeGarlandModel: 'none' } : {}), skyMood: mood === 'twilight' ? 'blueHour' : mood, snow: false, aurora: false, stars: mood === 'night', fog: false, look: 'natural', toneMapping: 'neutral', exposure: pose, saturation: dedans && chaleur > 0 ? Math.round(100 - chaleur * 100 / 3) / 100 : 1, contrast: !cc && mood === 'day' ? 1 : .9, vignette: 0, ...(pleinJour ? REFLET_DE_JOUR : {}), ...(!cc && mood === 'day' ? { exposure: .8, bloomStrength: .08 } : {}), ...(pleinJour ? { bloomStrength: .08 } : {}), ...(chaleur ? { colorTemperature: Math.round(chaleur * 45) / 100 } : {}), ...(dedans ? { envIntensity: .35, ...(mood === 'day' ? { bloomStrength: .08 } : {}) } : {}) } };
}

// Dehors en plein jour, l'application reflète tout son ciel sur chaque matière : un voile bleu qui délave le bois et la pierre. Le reflet
// baisse de moitié ; l’exposition ne monte pas, pour que la neige ne brûle pas.
const REFLET_DE_JOUR = { envIntensity: .5 };
// Une pièce sombre sur la photo ne doit pas sortir claire : l'exposition baisse avec la clarté moyenne de la photo (jusqu'à 20 %), sans jamais monter.
export function suivre(photo) {
  if (!photo) return 1; const d = photo.data; let y = 0, n = 0; for (let i = 0; i < d.length; i += 3 * 37, n++) y += .3 * d[i] + .59 * d[i + 1] + .11 * d[i + 2];
  return Math.max(.8, Math.min(1, y / Math.max(1, n) / 105));
}

const srgb = v => 255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055);
// Couleur d'un matériau à partir de sa couleur sur la photo : la neige y sert de blanc de référence. À l'heure bleue elle
// paraît sombre et bleutée ; ce qui la ramène au blanc (au plus ×2,6) rend aussi leur teinte aux murs et aux toits.
export function blancs(inventaire, lieu) {
  // Le rendu « neutral » assombrit surtout les teintes sombres : pierre, souche ou toit seraient noirs. On part de la couleur avant affichage.
  const avant = avantAffichage(lieu === 'dehors' ? .9 : 1), sans = lieu === 'dehors' ? c => avant(c).map(v => Math.min(250, srgb(v))) : c => c;
  const n = lieu === 'dehors' ? inventaire?.elements.filter(e => e.type === 'neige au sol' || e.type === 'terrain' && /^#([8-f].){3}$/.test(e.couleur)).sort((a, b) => b.aire - a.aire)[0] : null; if (!n) return sans;
  // En plein jour (ciel clair, ou neige elle-même très claire), la photo montre déjà les vraies teintes : les éclaircir délaverait le bois et la pierre.
  const c = inventaire.elements.filter(e => e.type === 'ciel').sort((a, b) => b.aire - a.aire)[0], teinteDe = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  if (lum(teinteDe(n.couleur)) > .45 || c?.couleur && heure(teinteDe(c.couleur)) === 'day' && lum(teinteDe(n.couleur)) > .35) return sans;
  const g = avant(teinteDe(n.couleur)).map(v => Math.max(1, Math.min(2.6, .8 / Math.max(v, .05)))); // Une surface très chaude est éclairée par des lampes, pas par le ciel : la lumière du soir ne l'a ni bleuie ni assombrie.
  return c => { const w = Math.max(0, Math.min(1, ((c[0] - c[2]) / Math.max(1, c[0]) - .4) / .3)); return avant(c).map((v, k) => Math.min(250, srgb(v * (1 + (g[k] - 1) * (1 - w))))); };
}
