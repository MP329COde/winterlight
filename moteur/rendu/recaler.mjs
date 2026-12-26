// Boucle de recalage : la scène construite est rendue, chaque objet comparé à la photo, puis déplacé ou redimensionné. Une correction n'est
// gardée que si elle rapproche vraiment l'objet de son image. Les objets restent sur leur support et proches de leur taille réelle. Module pur.
import { garnir } from '../modele/garnir.mjs';
import { boites } from './positions.mjs';
import { aplatir, identifier } from './triangles.mjs';
import { cacheDeduit } from '../modele/cache-deduit.mjs';

const FIXES = new Set(['spot', 'applique', 'poteau', 'poutre', 'conduit', 'cheminée', 'flammes', 'coussin', 'plaid', 'plan de travail', 'fenêtre', 'porte', 'tapis']);
// Dessinés dans l'application par un modèle vivant natif, d'une autre silhouette que celle d'ici : leur taille est déjà lue ailleurs, seule leur place se corrige.
// Buissons et rochers sont toujours bâtis par le moteur (GLB) : leur silhouette est la sienne, ils se recalent comme les autres objets.
const VIVANTS = new Set(['conifère', 'arbre nu', 'brasero', 'sapin décoré']), PLACES = new Set(['côté']);
const PENDUS = new Set(['suspension', 'lustre']);
const borne = (v, a, b) => Math.max(a, Math.min(b, v));

// Écart d'un objet à son image : centre, taille, et part commune des deux silhouettes ; les tailles et distances changées coûtent un peu.
export function ecart(vue, rendue, commun, etat) {
  if (!rendue) return 9; const l = [0, 1].map(k => Math.max(8, vue[k + 2] - vue[k])), L = [0, 1].map(k => Math.max(1, rendue[k + 2] - rendue[k])); let e = .6 * (1 - commun);
  for (const k of [0, 1]) e += Math.abs(rendue[k] + rendue[k + 2] - vue[k] - vue[k + 2]) / 2 / l[k] + .5 * Math.abs(Math.log(L[k] / l[k]));
  return e + .2 * (Math.abs(Math.log(etat.kl)) + Math.abs(Math.log(etat.kh))) + .15 * Math.abs(Math.log(etat.kd));
}
// Triangles d'un objet quand son volume passe de v à n : même forme, étirée dans son propre repère.
export function transformer(triangles, v, n) {
  const a = (v.lacet ?? 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), kl = n.l / v.l, kh = n.h / v.h, kp = n.p / v.p;
  return triangles.map(t => t.map(([x, y, z]) => { const dx = x - v.x, dz = z - v.z, u = (dx * c - dz * s) * kl, w = (dx * s + dz * c) * kp; return [n.x + u * c + w * s, n.y + (y - v.y) * kh, n.z - u * s + w * c]; }));
}

// essais : corrections proposées, d'après la boîte vue b et la boîte rendue r (millièmes), pour un volume v.
function proposer(genre, v, b, r, pixel, pendu, siege = null) {
  const D = Math.hypot(v.x, v.z), t = [-v.z / D, v.x / D], o = pixel([v.x, v.y, v.z]); if (!o) return null; const pas = .01 * D, mi = i => (b[i] + b[i + 2] - r[i] - r[i + 2]) / 2;
  // Un coussin glisse le long de son canapé, contre le dossier : ailleurs, il traverserait le meuble.
  if (siege) {
    const a = (siege.lacet ?? 0) * Math.PI / 180, e = [Math.cos(a), -Math.sin(a)], x = (v.x - siege.x) * e[0] + (v.z - siege.z) * e[1], glisser = (n, vers) => { const max = Math.max(0, siege.l * .4 - n.l / 2 * Math.abs(Math.cos(((n.lacet ?? 0) - (siege.lacet ?? 0)) * Math.PI / 180))), d = borne(vers, -max, max) - x; return { ...n, x: v.x + e[0] * d, z: v.z + e[1] * d }; };
    if (genre === 'taille') { const k = borne(Math.sqrt((b[2] - b[0]) * (b[3] - b[1]) / Math.max(1, (r[2] - r[0]) * (r[3] - r[1]))), .8, 1.25); return glisser({ ...v, l: v.l * k, h: v.h * k }, x); }
    const q = genre === 'côté' && pixel([v.x + e[0] * pas, v.y, v.z + e[1] * pas]), k = q && (q[0] - o[0]) / pas; return k ? glisser(v, x + mi(0) / k) : null;
  }
  if (genre === 'côté') { const q = pixel([v.x + t[0] * pas, v.y, v.z + t[1] * pas]), k = q && (q[0] - o[0]) / pas; return k ? { ...v, x: v.x + t[0] * mi(0) / k, z: v.z + t[1] * mi(0) / k } : null; }
  if (genre === 'hauteur') return { ...v, h: v.h * borne((b[3] - b[1]) / Math.max(1, r[3] - r[1]), .7, 1.4) };
  if (genre === 'sommet') { const h = pixel([v.x, v.y + v.h, v.z]), k = h && (h[1] - o[1]) / v.h; return k ? { ...v, h: Math.max(.3 * v.h, v.h + (b[1] - r[1]) / k) } : null; }
  if (genre === 'largeur') { const k = borne((b[2] - b[0]) / Math.max(1, r[2] - r[0]), .7, 1.4); return { ...v, l: v.l * k, p: v.p * k }; }
  if (genre === 'taille') { const k = borne(Math.sqrt((b[2] - b[0]) * (b[3] - b[1]) / Math.max(1, (r[2] - r[0]) * (r[3] - r[1]))), .7, 1.4); return { ...v, l: v.l * k, p: v.p * k, h: v.h * k }; }
  if (genre === 'montée') { const h = pixel([v.x, v.y + pas, v.z]), k = h && (h[1] - o[1]) / pas; return pendu && k ? { ...v, y: v.y + mi(1) / k } : null; }
  // Profondeur : le pied, puis le sommet, dit de combien reculer ou avancer sur le support.
  const f = 1 + (genre === 'recul' ? .06 : genre === 'avance' ? -.06 : .01), base = genre === 'cime' ? v.y + v.h : v.y; if (genre === 'recul' || genre === 'avance') return { ...v, x: v.x * f, z: v.z * f };
  const p = pixel([v.x, base, v.z]), q = pixel([v.x * f, base, v.z * f]), k = p && q && (q[1] - p[1]) / .01, i = genre === 'cime' ? 1 : 3; if (!k || Math.abs(k) < 15) return null; const g = 1 + borne((b[i] - r[i]) / k, -.2, .2); return { ...v, x: v.x * g, z: v.z * g };
}
const GENRES = ['côté', 'pied', 'taille', 'montée', 'hauteur', 'largeur', 'cime', 'sommet', 'recul', 'avance'];

// scene : sortie de construire(). Modifie objets[].volume et objets[].pieces sur place. Rend { essais, corriges }.
export function recaler(scene, { inventaire, camera, largeur: W, hauteur: H, vue, tours = 3, types = null }) {
  const { objets } = scene, par = new Map(inventaire.elements.map(e => [e.id, e])), num = new Map(objets.map((o, i) => [o.id, i])), pixel = ([x, y, z]) => { const q = vue.pixel([x, y - 1, z]); return q && [q[0] / W * 1000, q[1] / H * 1000]; };
  const libres = objets.filter(o => o.volume && !o.volume.bas && !o.volume.fixe && !o.baie && !o.ligne && !o.panneau && (types ? types.has(o.type) : !FIXES.has(o.type)) && inventaire.masques[o.id] && par.get(o.id)?.boite), etat = new Map(libres.map(o => [o.id, { kl: 1, kh: 1, kd: 1, depart: { ...o.volume } }]));
  const enfants = o => objets.filter(e => e.support === o.id && e.volume), rang = o => { let n = 0, s = o.support; while (s && num.has(s) && n < 4) { n++; s = objets[num.get(s)].support; } return objets[num.get(o.support)]?.volume ? n : 0; };
  // Seuls les objets qui ont bougé sont recalculés.
  const cache = new Map(), faces = (o, id) => { const c = cache.get(id); if (c?.pieces === o.pieces) return c.l; const l = { c: aplatir(o.pieces.filter(p => !(p.opacite < .5)).flatMap(p => p.triangles)), id }; for (let i = 1; i < l.c.length; i += 3) l.c[i] -= 1; cache.set(id, { pieces: o.pieces, l }); return l; };
  const photographier = () => { const ids = identifier(objets.map(faces), camera, W, H), b = boites(ids, W, H, i => etat.has(objets[i].id)), n = new Map(); for (let k = 0; k < ids.length; k++) if (ids[k] >= 0) n.set(ids[k], (n.get(ids[k]) ?? 0) + 1); return { ids, b, n }; };
  const noter = (o, { ids, b, n }) => { const i = num.get(o.id), { plages } = inventaire.masques[o.id]; let c = 0, a = 0; for (let k = 0; k < plages.length; k += 2) { a += plages[k + 1]; for (let j = plages[k], f = j + plages[k + 1]; j < f; j++) if (ids[j] === i) c++; } return ecart(par.get(o.id).boite, b.get(i), c / Math.max(1, a + (n.get(i) ?? 0) - c), etat.get(o.id)); };
  const suivre = (o, v, n) => { for (const e of enfants(o)) { const w = e.volume, dy = o.volume && w.y >= v.y + v.h * .6 ? n.h - v.h : 0, m = { ...w, x: w.x + n.x - v.x, y: w.y + n.y - v.y + dy, z: w.z + n.z - v.z }; poserVolume(e, m); } };
  const poserVolume = (o, n) => { const v = o.volume; o.pieces = o.pieces.map(p => ({ ...p, triangles: transformer(p.triangles, v, n) })); o.volume = n; suivre(o, v, n); };
  const garder = o => ({ volume: o.volume, pieces: o.pieces, enfants: enfants(o).map(e => [e, garder(e)]) }), rendreA = (o, g) => { o.volume = g.volume; o.pieces = g.pieces; for (const [e, q] of g.enfants) rendreA(e, q); };
  const temoins = objets.filter(o => inventaire.masques[o.id]), rangs = [...new Set(libres.map(rang))].sort((a, b) => a - b); let image = photographier(), essais = 0; const corriges = new Set(), debut = new Map(libres.map(o => [o.id, noter(o, image)]));
  for (let t = 0; t < tours; t++) for (const g of rangs) { let gagne = 0; for (const genre of GENRES) {
    const lot = []; for (const o of libres.filter(o => rang(o) === g)) {
      const e = etat.get(o.id), v = o.volume, r = image.b.get(num.get(o.id)); if (!r || VIVANTS.has(o.type) && !PLACES.has(genre)) continue; const n = proposer(genre, v, par.get(o.id).boite, r, pixel, PENDUS.has(o.type) || !o.support && v.y > .05 && !v.appui, o.type === 'coussin' ? objets[num.get(o.support)]?.volume : null); if (!n) continue; const d = e.depart;
      const kl = n.l / d.l, kh = n.h / d.h, kd = Math.hypot(n.x, n.z) / Math.hypot(d.x, d.z); const large = o.type === 'coussin' ? 1.4 : 1.8; if (kl < .55 || kl > large || kh < .55 || kh > large || kd < .7 || kd > 1.45) continue;
      const avant = noter(o, image), sauve = garder(o), vieux = { ...e }; Object.assign(e, { kl, kh, kd }); poserVolume(o, n); lot.push({ o, avant, sauve, vieux });
    }
    if (!lot.length) continue; const apres = photographier(); essais++; let refus = 0; const genants = new Set();
    // Une correction qui cache un autre objet est refusée, même si elle arrange le sien.
    for (const o of temoins) { const i = num.get(o.id), n0 = image.n.get(i) ?? 0, n1 = apres.n.get(i) ?? 0; if (n0 < 4 || n1 > .6 * n0) continue; const c = new Map(); for (let k = 0; k < image.ids.length; k++) if (image.ids[k] === i && apres.ids[k] >= 0 && apres.ids[k] !== i) c.set(apres.ids[k], (c.get(apres.ids[k]) ?? 0) + 1); for (const [q, m] of c) if (m > .15 * n0) genants.add(objets[q].id); }
    for (const { o, avant, sauve, vieux } of lot) if (!genants.has(o.id) && noter(o, apres) < avant - .01) { corriges.add(o.id); gagne++; } else { rendreA(o, sauve); Object.assign(etat.get(o.id), vieux); refus++; }
    image = refus ? photographier() : apres;
  } if (!gagne && t) break; }
  // Relecture : chaque pas était bon seul, mais un voisin déplacé ensuite a pu le gâcher. Un objet qui a perdu, lui ou ce qu'il porte, reprend sa place
  // de départ si toute la scène y gagne.
  const somme = im => libres.reduce((n, o) => n + noter(o, im), 0), perte = o => [o, ...enfants(o)].reduce((n, q) => n + (debut.has(q.id) ? noter(q, image) - debut.get(q.id) : 0), 0), enPlace = o => { const e = etat.get(o.id); return !e || ['x', 'y', 'z', 'l', 'h', 'p'].every(k => Math.abs(o.volume[k] - e.depart[k]) < 1e-9); };
  let total = somme(image); for (const o of [...libres].sort((a, b) => rang(a) - rang(b) || perte(b) - perte(a))) {
    const porteur = objets[num.get(o.support)]; if (enPlace(o) || perte(o) < .02 || porteur?.volume && !enPlace(porteur)) continue;
    const e = etat.get(o.id), sauve = garder(o), vieux = { ...e }; poserVolume(o, { ...e.depart }); Object.assign(e, { kl: 1, kh: 1, kd: 1 }); const apres = photographier(), n = somme(apres); essais++;
    if (n < total - .01) { image = apres; total = n; corriges.delete(o.id); } else { rendreA(o, sauve); Object.assign(e, vieux); }
  }
  return { essais, corriges: [...corriges] };
}

// Recalage complet : les meubles, puis les coussins et plaids, rangés de nouveau sur leur canapé à sa vraie place avant d'être ajustés à leur tour.
// rapide : un seul passage au lieu de trois.
export function recalerScene(scene, { rapide = false, ...reste }) {
  const o = { ...reste, ...(rapide ? { tours: 1 } : {}) }, a = recaler(scene, o); if (!scene.objets.some(q => q.type === 'canapé' && q.volume)) return a;
  garnir(scene.objets, { inventaire: o.inventaire, vue: o.vue, W: o.largeur, H: o.hauteur, metre: 1 / scene.metre }); const b = recaler(scene, { ...o, tours: rapide ? 1 : 2, types: new Set(['coussin']) });
  // Le second garnissage repose les coussins inventés : ils ne doivent toujours pas cacher un objet vu.
  cacheDeduit(scene.objets, { elements: o.inventaire.elements, vue: o.vue, W: o.largeur, H: o.hauteur });
  return { essais: a.essais + b.essais, corriges: [...new Set([...a.corriges, ...b.corriges])] };
}
