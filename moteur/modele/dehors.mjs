// Le paysage : sol enneigé, eau plus basse, arbres un par un et lisières. Module pur.
// Chaque arbre est planté là où son pied touche le sol sur la photo ; pied caché : le nuage de points le place.
import { cadre, decompresser, union } from '../inventaire/masques.mjs';
import { couche, rgb } from './interieur.mjs';
import { centile, mediane } from './nuage.mjs';
import { percer } from './piece.mjs';
import { EFFILES, TAILLES } from './tailles.mjs';
import { ajusterVolume, grille, recouvrement, silhouette } from './volume.mjs';

export const ARBRES = new Set(['conifère', 'arbre nu', 'bouleau', 'feuillu', 'buisson', 'sapin décoré']);
const LOIN = 60;
// Hauteur au-dessus du sol d'une cime vue sur le rayon de pente donnée, à la distance D (caméra à la hauteur 1).
export function hauteurVue({ pente, D, sol }) { return 1 + pente * D - sol; }

// Le bas d'un masque : le milieu de sa dernière tranche, là où passe le tronc.
export function pied(masque) {
  const [, y0, , y1] = cadre(masque), { w, plages } = masque, seuil = y1 - Math.max(2, (y1 - y0) * .04), xs = [];
  for (let k = 0; k < plages.length; k += 2) { const y = Math.floor(plages[k] / w); if (y >= seuil) xs.push([plages[k] % w, plages[k + 1]]); }
  const n = xs.reduce((s, [, l]) => s + l, 0); return [xs.reduce((s, [x, l]) => s + (x + l / 2) * l, 0) / (n || 1), y1];
}

// Arbre coupé par le bord gauche ou droit de la photo : son pied n'est pas vu en entier.
export function coupeAuBord(masque) { const [x0, , x1] = cadre(masque); return x0 <= 2 || x1 >= masque.w - 2; }

// Grand arbre coupé par un seul bord, dont la colonne la plus pleine est sur ce bord : le tronc est au bord et la photo ne montre qu'une
// moitié de la couronne. u : colonne du tronc ; dedans : colonne où s'arrêtent les branches. Sinon null (l'axe de l'arbre est dans l'image).
export function axeAuBord(masque) {
  const [x0, y0, x1, y1] = cadre(masque), { w, h } = masque, g = x0 <= 2, d = x1 >= w - 2; if (g === d || y1 - y0 < h * .4) return null;
  const bits = decompresser(masque), n = Math.ceil(x1 - x0), col = Array.from({ length: n }, (_, i) => { const x = g ? Math.floor(x0) + i : Math.ceil(x1) - 1 - i; let s = 0; for (let y = 0; y < h; y++) s += bits[y * w + x] ?? 0; return s; });
  const max = Math.max(...col), tiers = col.slice(0, Math.max(1, Math.round(n * .15))); if (Math.max(...tiers) < max * .95) return null;
  // Le tronc va jusqu'au bord intérieur de la bande la plus pleine : posé sur le bord même, il sortirait de l'image.
  let tronc = col.indexOf(Math.max(...tiers)); while (tronc + 1 < n && col[tronc + 1] >= max * .95) tronc++; let fin = n - 1; while (fin > tronc && col[fin] < max * .08) fin--;
  return { u: g ? x0 + tronc : x1 - tronc, dedans: g ? x0 + fin + 1 : x1 - fin - 1 };
}

// Colonnes d'une large bande sans ciel (moins de 2 % de la hauteur par colonne, sur au moins 12 % de l'image d'un tenant) : le bois y ferme
// la vue, et ce qui s'y détache le fait sur lui, pas sur le ciel. Une bande étroite n'est qu'un tronc ou une couronne devant le ciel.
export function sansCiel(ciels, W, H) {
  const vide = Array.from({ length: W }, (_, u) => { let n = 0; for (const c of ciels) for (let y = 0; y < H; y++) n += c[y * W + u]; return n < H * .02; }), out = new Uint8Array(W);
  for (let a = 0, b = 0; a < W; a = b + 1) { b = a; while (b < W && vide[b]) b++; if (b - a >= W * .12) out.fill(1, a, b); }
  return out;
}

// niveau : hauteur du sol dehors ; eau : hauteur de l'eau. Unité : hauteur de caméra.
// Hauteur d'un arbre : coupé par le haut de l'image, il ne dépasse que d'un peu ce qu'on en voit ; plus haut que tout arbre réel,
// c'est qu'il est plus près qu'on ne le croyait.
export function bornerArbre(b, { coupe, visible, usuelle, max, large = .9 }) {
  // Une cime vue sur la photo est la vraie cime, même si un autre arbre touche celui-ci.
  let h = Math.min(b.h, coupe ? Math.max(visible * 1.15, usuelle) : visible > 0 ? visible * 1.08 : Infinity); if (h <= max) return { ...b, h, l: Math.min(b.l, h * large), p: Math.min(b.p, h * large) };
  const k = max / h; return { ...b, x: b.x * k, z: b.z * k, h: max, l: Math.min(b.l * k, max * large), p: Math.min(b.p * k, max * large) };
}

// Hauteur d'un arbre à la distance D : du sol au rayon de la première rangée de son masque.
export function cimeVue({ vue, masque, D, niveau = 0 }) {
  const { w, plages: P } = masque, y = Math.floor(P[0] / w); let a = w, b = 0; for (let k = 0; k < P.length && Math.floor(P[k] / w) === y; k += 2) { a = Math.min(a, P[k] % w); b = Math.max(b, P[k] % w + P[k + 1]); }
  const r = vue.rayon((a + b) / 2, y); return 1 + r[1] / Math.hypot(r[0], r[2]) * D - niveau;
}
// Hauteur, au-dessus du sol, des branches les plus basses d'un arbre dont on voit le sol dessous : 0 si son pied est caché ou si elles touchent terre.
// ouvert(u, v) : la photo montre-t-elle là du sol, ou quelque chose de plus loin que l'arbre ?
export function basDuFeuillage({ vue, masque, D, niveau = 0, ouvert }) {
  const { w, plages: P } = masque, bas = new Map(), [, y0, , y1] = cadre(masque); for (let k = 0; k < P.length; k += 2) { const y = Math.floor(P[k] / w), a = P[k] % w; for (let x = a; x < a + P[k + 1]; x++) bas.set(x, y); }
  const l = [...bas].filter(([, y]) => y > y1 - (y1 - y0) * .35); if (l.length < 6 || l.filter(([x, y]) => ouvert(x, y + 4)).length < l.length * .7) return 0;
  const r = vue.rayon(l.reduce((s, [x]) => s + x, 0) / l.length, y1); return Math.max(0, 1 + r[1] / Math.hypot(r[0], r[2]) * D - niveau);
}
// Berge du fond : sous des arbres posés plus haut que l'eau, une bande de neige descend de leur pied jusqu'au bord de l'eau vu sur la photo.
// pieds : [{ x, y, z, rive }] (rive : pente du rayon qui touche le bord de l'eau). Rend des triangles, faces vers le haut et vers l'œil.
export function berge(pieds, metre) {
  const l = pieds.map(p => ({ ...p, a: Math.atan2(p.x, -p.z), d: Math.hypot(p.x, p.z) })).sort((p, q) => p.a - q.a), t = [], ecart = .07; if (!l.length) return t;
  const suites = []; for (const p of l) { const s = suites.at(-1); if (s && p.a - s.at(-1).a < ecart) s.push(p); else suites.push([p]); }
  for (const s of suites) { const bout = .02, pts = [{ ...s[0], a: s[0].a - bout, y: 1 + s[0].rive * s[0].d }, ...s, { ...s.at(-1), a: s.at(-1).a + bout, y: 1 + s.at(-1).rive * s.at(-1).d }].map(p => [[.94, 1 + p.rive * p.d * .94], [1, p.y], [1.1, p.y + .02 * metre]].map(([k, y]) => [Math.sin(p.a) * p.d * k, y, -Math.cos(p.a) * p.d * k]));
    for (let i = 0; i + 1 < pts.length; i++) for (let j = 0; j < 2; j++) { const [p, q, r, u] = [pts[i][j], pts[i][j + 1], pts[i + 1][j], pts[i + 1][j + 1]]; t.push([p, r, u], [p, u, q]); } }
  return t;
}
// Vasque posée au sol (brasero) : son pied est au bas du masque, son bord à la rangée la plus large ; les flammes au-dessus ne sont pas elle. Un cylindre ajusté dessus remonterait, car le pied est plus étroit que le bord.
export function vasqueAuSol({ masque, vue, niveau = 0 }) {
  const { w, plages: P } = masque, rang = new Map(); for (let k = 0; k < P.length; k += 2) { const y = Math.floor(P[k] / w), a = P[k] % w, b = a + P[k + 1], r = rang.get(y); if (r) { r[0] = Math.min(r[0], a); r[1] = Math.max(r[1], b); } else rang.set(y, [a, b]); }
  const ys = [...rang.keys()].sort((a, b) => a - b), y1 = ys.at(-1), max = Math.max(...[...rang.values()].map(([a, b]) => b - a)), larges = ys.filter(y => rang.get(y)[1] - rang.get(y)[0] > max * .96), yb = larges[larges.length >> 1], [a, b] = rang.get(yb), u = (a + b) / 2, q = percer(vue, [u, y1], 1, niveau); if (!q) return null;
  const au = (x, y, D) => { const r = vue.rayon(x, y), h = Math.hypot(r[0], r[2]); return [r[0] / h * D, 1 + r[1] / h * D, r[2] / h * D]; }, d = Math.hypot(q[0], q[2]); let D = d, l = 0; for (let i = 0; i < 3; i++) { const p = au(a, yb, D), s = au(b, yb, D); l = Math.hypot(p[0] - s[0], p[2] - s[2]); D = d + l * .29; }
  const c = au(u, yb, D), h = c[1] - niveau; return h > .15 * l && h < 1.6 * l ? { x: c[0], y: niveau, z: c[2], l, h, p: l } : null;
}
// Flammes vues au-dessus d'un brasero : à sa distance, du fond de sa vasque jusqu'à la pointe vue. boite en pixels ; b : volume du brasero.
export function flammesSur(b, [x0, y0, x1, y1], vue) {
  const D = Math.hypot(b.x, b.z), au = (u, v) => { const r = vue.rayon(u, v), h = Math.hypot(r[0], r[2]); return [r[0] / h * D, 1 + r[1] / h * D, r[2] / h * D]; }, haut = au((x0 + x1) / 2, y0), p = au(x0, y1), q = au(x1, y1), l = Math.hypot(p[0] - q[0], p[2] - q[2]), y = b.y + b.h * .85, h = haut[1] - y;
  return h > .1 * b.h ? { x: b.x, y, z: b.z, l: Math.min(l, b.l), h, p: Math.min(l, b.l) } : null;
}
// Pierre posée au sol d'après sa boîte (en pixels) : son pied touche le sol, sa largeur et son sommet sont sur les rayons vus. dehors(x, z) : ce point est-il de l'autre côté de la vitre ?
export function pierreAuSol({ boite: [x0, y0, x1, y1], vue, niveau, dehors = () => true, max = Infinity }) {
  const au = (u, v, D) => { const r = vue.rayon(u, v), h = Math.hypot(r[0], r[2]); return [r[0] / h * D, 1 + r[1] / h * D, r[2] / h * D]; }, u = (x0 + x1) / 2, q = percer(vue, [u, y1], 1, niveau); if (!q || !dehors(q[0], q[2])) return null;
  // Le bas vu est le bord avant de la pierre ; son milieu est une demi-profondeur plus loin.
  const d = Math.hypot(q[0], q[2]); if (d > max) return null; const a = au(x0, y1, d), b = au(x1, y1, d), l = Math.hypot(a[0] - b[0], a[2] - b[2]), p = l * .7, D = d + p / 2, haut = au(u, y0, D), h = haut[1] - niveau; if (!(l > 0) || !(h > 0)) return null;
  return { x: haut[0], y: niveau, z: haut[2], l: l * D / d, h: Math.min(h, l * 1.2), p, lacet: Math.atan2(-haut[0], -haut[2]) * 180 / Math.PI, recouvrement: 1, fixe: true };
}
// Un arbre dont un bâtiment cache tout le bas : la photo ne montre que sa cime. Construit garni jusqu'au sol, il ressortirait de l'autre côté du bâtiment, là où elle ne le montre pas.
// Son feuillage s'arrête donc un peu sous le bord qui le cache, et sa largeur est celle qu'on voit. bati(u, v) : un bâtiment est-il là ? Rend { degage, l } ou null.
export function cimeSeule({ vue, masque, D, niveau = 0, h, bati }) {
  const { w, plages: P } = masque, [, y0, , y1] = cadre(masque), bas = new Map(), rang = new Map(); for (let k = 0; k < P.length; k += 2) { const y = Math.floor(P[k] / w), a = P[k] % w, b = a + P[k + 1], r = rang.get(y); for (let x = a; x < b; x++) bas.set(x, y); if (r) { r[0] = Math.min(r[0], a); r[1] = Math.max(r[1], b); } else rang.set(y, [a, b]); }
  const l = [...bas].filter(([, y]) => y > y0 + (y1 - y0) * .4); if (l.length < 4 || l.filter(([x, y]) => bati(x, y + 3) || bati(x, y + 7)).length < .6 * l.length) return null;
  const en = (u, v) => { const r = vue.rayon(u, v), q = Math.hypot(r[0], r[2]); return [r[0] / q * D, 1 + r[1] / q * D, r[2] / q * D]; }, u = l.reduce((s, [x]) => s + x, 0) / l.length, vu = en(u, y0)[1] - en(u, y1)[1], degage = en(u, y1)[1] - niveau - .25 * vu; if (!(degage > .15 * h)) return null;
  const large = Math.max(...[...rang].map(([y, [a, b]]) => { const p = en(a, y), q = en(b, y); return Math.hypot(p[0] - q[0], p[2] - q[2]); })); return { degage: Math.min(degage, h * .85), l: large * 1.15 };
}
const PIED_NU = .06;
// Ce qui, en 3D, ne passe jamais devant un arbre reconnu : le sol, le ciel et les fonds (la forêt et le relief sont posés derrière lui).
export const FONDS = new Set(['neige au sol', 'terrain', 'herbe', 'chemin', 'eau', 'ciel', 'forêt', 'relief', 'colline', 'montagne']);
// Bas vu d'un arbre quand rien ne le cache en 3D : descendu jusqu'au sol, il montrerait un tronc et des branches que la photo n'a pas.
// cache(u, v) : un élément qui passera devant l'arbre est là (un arbre voisin à la même distance, ajouré, ne cache pas un tronc). Rend la hauteur où l'arbre commence, ou null si son pied est à sa place.
export function basVu({ vue, masque, D, niveau = 0, h, cache }) {
  const { w, plages: P } = masque, [, y0, , y1] = cadre(masque), bas = new Map(); for (let k = 0; k < P.length; k += 2) { const y = Math.floor(P[k] / w), a = P[k] % w; for (let x = a; x < a + P[k + 1]; x++) bas.set(x, y); }
  const l = [...bas].filter(([, y]) => y > y1 - (y1 - y0) * .35); if (l.length < 4 || l.filter(([x, y]) => cache(x, y + 3) || cache(x, y + 7)).length >= .4 * l.length) return null;
  // La ramure d'un conifère de l'application commence un peu au-dessus de sa base (PIED_NU de sa hauteur) : la base passe d'autant sous le bas vu.
  const r = vue.rayon(l.reduce((s, [x]) => s + x, 0) / l.length, y1), vuBas = 1 + r[1] / Math.hypot(r[0], r[2]) * D, sommet = niveau + h, y = (vuBas - PIED_NU * sommet) / (1 - PIED_NU); return y - niveau > .15 * h && sommet - vuBas > 0 ? y : null;
}
// Buisson petit sur la photo (moins de 8 % de sa hauteur) dont le bas vu passe au-dessus de son pied de plus de la moitié de sa hauteur vue : il commence à ce bas. Rend { y, h, l }, ou null.
export function buissonPose({ vue, masque, D, niveau = 0 }) {
  const [x0, y0, x1, y1] = cadre(masque); if (y1 - y0 > .08 * masque.h) return null; const au = (u, v) => { const r = vue.rayon(u, v), k = D / Math.hypot(r[0], r[2]); return [r[0] * k, 1 + r[1] * k, r[2] * k]; }, u = (x0 + x1) / 2, y = au(u, y1)[1], h = au(u, y0)[1] - y, a = au(x0, y1), b = au(x1, y1);
  return h > 0 && y - niveau > .5 * h ? { y, h, l: Math.hypot(a[0] - b[0], a[2] - b[2]) } : null;
}
// Arbre d'après son masque seul, à une distance donnée : sa cime est sur le rayon du sommet, son pied au sol même s'il est caché.
export function arbreDirect({ vue, masque, D, niveau = 0, type }) {
  const { w, plages } = masque, [, y0, , y1] = cadre(masque), rang = new Map(); for (let k = 0; k < plages.length; k += 2) { const y = Math.floor(plages[k] / w), a = plages[k] % w, b = a + plages[k + 1], r = rang.get(y); if (r) { r[0] = Math.min(r[0], a); r[1] = Math.max(r[1], b); } else rang.set(y, [a, b]); }
  const cime = [...rang].filter(([y]) => y <= y0 + Math.max(2, (y1 - y0) * .15)).map(([, [a, b]]) => (a + b) / 2), u = cime.reduce((s, v) => s + v, 0) / cime.length, sol = (u, v) => { const r = vue.rayon(u, v), h = Math.hypot(r[0], r[2]); return [r[0] / h * D, 1 + r[1] / h * D, r[2] / h * D]; };
  const haut = sol(u, y0), h = haut[1] - niveau; if (h < (type === 'buisson' ? .08 : .3)) return null; let l = 0, t = 1; for (const [y, [a, b]] of rang) { const p = sol(a, y), q = sol(b, y), d = Math.hypot(p[0] - q[0], p[2] - q[2]); if (d > l) { l = d; t = Math.max(.12, (haut[1] - p[1]) / h); } }
  // Seule la cime dépasse d'un toit : la largeur vue n'est que celle de cette hauteur-là.
  const large = Math.max(h * .16, Math.min(h * (type === 'buisson' ? 3 : (EFFILES[type] ?? 1) < .5 ? .7 : 1.1), t < .8 && (EFFILES[type] ?? 1) < .5 ? l / t * .85 : l)); return { x: haut[0], y: niveau, z: haut[2], l: large, h, p: large, lacet: 0, rond: true, effile: EFFILES[type] ?? 1 };
}

export function paysage({ inventaire, nuage, largeur: W, hauteur: H, metre, niveau = 0, eau = -.35, dehors = e => true, cache, vitre = false, mini = 0 }) {
  const { vue } = nuage, objets = [], els = inventaire.elements.filter(dehors), m = metre;
  const zone = (types, id, type, y, couleur, epaisseur) => { const e = els.filter(e => types.includes(e.type)).sort((a, b) => b.aire - a.aire)[0]; if (!e && !couleur) return null; return { e, id: e?.id ?? id, type, y, couleur: e ? rgb(e.couleur) : couleur, epaisseur }; };
  const horizonV = vue.pixel([...vue.rayon(W / 2, H / 2).map((v, k) => k === 1 ? 0 : v * 1000)])?.[1] ?? H / 2;

  // Un « arbre » plus large que haut est une rangée lointaine : il est planté comme une lisière.
  const etale = e => { const [x0, y0, x1, y1] = cadre(inventaire.masques[e.id]); return e.type !== 'buisson' && x1 - x0 > (y1 - y0) * 1.35; };
  // Un arbre dont le pied touche l'eau sur la photo pousse sur la rive, à la hauteur de l'eau et non du terrain.
  const eauE = els.filter(e => e.type === 'eau').sort((a, b) => b.aire - a.aire)[0], eauB = eauE ? decompresser(inventaire.masques[eauE.id]) : null, surRive = (u, v) => !!eauB && [4, 8, 12].some(d => { const y = Math.round(v + d); return y < H && eauB[y * W + Math.max(0, Math.min(W - 1, Math.round(u)))]; });
  // Ce que la photo montre à un pixel : le sol ou l'eau, ou un élément plus loin que la distance donnée.
  const cartes = new Map(), carte = e => cartes.get(e.id) ?? cartes.set(e.id, { bits: decompresser(inventaire.masques[e.id]), d: (p => p.length ? mediane(p.map(p => Math.hypot(p[0], p[2]))) : Infinity)(nuage.points(e.id)) }).get(e.id), SOL = new Set(['neige au sol', 'terrain', 'herbe', 'eau', 'ciel']);
  const ouvertA = (id, D) => (u, v) => v < H && inventaire.elements.every(e => e.id === id || !inventaire.masques[e.id] || SOL.has(e.type) || !carte(e).bits[v * W + u] || carte(e).d > D * 1.15);
  const BATI = new Set(['toit', 'mur', 'maison', 'balcon', 'cheminée de toit']), batis = inventaire.elements.filter(e => BATI.has(e.type) && inventaire.masques[e.id]), bati = (u, v) => v < H && batis.some(e => carte(e).bits[v * W + u]);
  const devant = (id, D) => (u, v) => v >= H || inventaire.elements.some(e => e.id !== id && inventaire.masques[e.id] && !FONDS.has(e.type) && carte(e).bits[v * W + u] && !(carte(e).d > D * (ARBRES.has(e.type) ? .8 : 1.15)));
  const perches = [];
  // Arbres seuls.
  for (const e of els.filter(e => ARBRES.has(e.type) && !etale(e))) {
    const masque = inventaire.masques[e.id], [u, v] = pied(masque), P = nuage.points(e.id), loinSol = (q => !q || Math.hypot(q[0], q[2]) > 25 * m)(percer(vue, [u, v], 1, niveau)), rive = !vitre && loinSol && surRive(u, v), y0 = rive ? eau : niveau, sol = v < H - 2 && v > horizonV + 3 ? percer(vue, [u, v], 1, y0) : null;
    // Distance d'après la taille habituelle : à travers une vitre, le réseau mesure la vitre et non l'arbre.
    const [, hb] = TAILLES[e.type].map(t => t * m), haut = vue.rayon(u, cadre(masque)[1]), basR = vue.rayon(u, v), pente = r => r[1] / Math.hypot(r[0], r[2]), tD = hb / Math.max(.02, pente(haut) - pente(basR));
    const nD = vitre ? Math.max(mini, tD) : P.length ? mediane(P.map(p => Math.hypot(p[0], p[2]))) : null, sD = sol ? Math.hypot(sol[0], sol[2]) : null, r = vue.rayon(u, v), rh = Math.hypot(r[0], r[2]);
    // Pied visible : on le croit, sauf s'il place l'arbre bien plus loin que tout ce que montre le nuage (pied caché par une butte ou un mur).
    const D = Math.min(LOIN, Math.max(vitre && sD && e.type === 'buisson' ? 0 : mini, sD && (!nD || sD < nD * 1.8) && (!e.masque_par || vitre) ? sD : nD ?? sD ?? 20)), x = r[0] / rh * D, z = r[2] / rh * D, [l, h] = TAILLES[e.type].map(t => t * m);
    const coupeHaut = cadre(masque)[1] <= 2, b = ajusterVolume({ vue, g: grille(masque, cache(e.id)), depart: { x, y: y0, z, l, h, p: l, rond: true, effile: EFFILES[e.type] ?? 1 }, fixes: ['y'], distance: D, poidsDistance: 1.2, poidsTaille: .02, attendu: { l, h } });
    // Seconde lecture, directe : la cime vue donne la hauteur, la plus large rangée donne la largeur. La meilleure des deux est gardée.
    const g = grille(masque, cache(e.id)), dr = coupeHaut ? null : arbreDirect({ vue, masque, D, niveau: y0, type: e.type }), note = v => { const q = silhouette(vue, v); return q ? recouvrement(g, q) : 0; }; if (dr && (e.type === 'buisson' || note(dr) > note(b))) Object.assign(b, dr, { recouvrement: note(dr) });
    // Vu par une baie avec son pied visible, l'arbre a la hauteur que la photo montre à cette distance : sa cime est sur le rayon vu, son pied sur le sol.
    if (vitre && sD && pente(haut) > .02) { const hT = hauteurVue({ pente: pente(haut), D, sol: y0 }); if (hT > .3 * m) { b.x = r[0] / rh * D; b.z = r[2] / rh * D; b.y = y0; b.h = hT; } }
    // Pied au-dessus de l'horizon du sol (sur une crête lointaine) : il n'y a pas de sol à ce point. Le pied est posé sur son rayon, à la distance retenue, et la cime est sur le rayon vu.
    else if (vitre && !sD && pente(haut) > .02) { const yb = 1 + pente(basR) * D, hT = hauteurVue({ pente: pente(haut), D, sol: yb }); if (hT > .3 * m) { b.x = r[0] / rh * D; b.z = r[2] / rh * D; b.y = yb; b.h = hT; } }
    // Un cône étire sa pointe pour couvrir des branches larges : quand la cime se voit, c'est elle qui donne la hauteur.
    if (!coupeHaut && e.type !== 'buisson') { const s = cimeVue({ vue, masque, D: Math.hypot(b.x, b.z), niveau: b.y }); if (s > .3 * m && s < b.h) {
      // La hauteur est fixée ; la largeur est reprise pour couvrir au mieux les branches vues.
      const l0 = b.l; let mieux = -1; b.h = s; for (const k of [.7, .8, .9, 1, 1.1, 1.2, 1.35, 1.5]) { const l = Math.min(l0 * k, s * .8), n = note({ ...b, l, p: l }); if (n > mieux) { mieux = n; b.l = b.p = l; } } b.recouvrement = mieux;
    } }
    objets.push({ id: e.id, type: e.type, volume: bornerArbre(b, { coupe: cadre(masque)[1] <= 2, visible: 1 + pente(haut) * Math.hypot(b.x, b.z) - y0, usuelle: h, max: 30 * m, large: e.type === 'buisson' ? 3 : .9 }), couleur: rgb(e.couleur), dehors: true });
    // Plus loin que la limite du moteur, un arbre est rapproché : posé au niveau de l'eau, son pied tomberait trop bas sur l'image. Il est posé sur le rayon de son pied, sur la berge.
    if (D >= LOIN && !coupeHaut && !e.masque_par && !vitre) { const o = objets.at(-1), q = o.volume, d = Math.hypot(q.x, q.z), y = 1 + pente(basR) * d, t = q.y + q.h; if (y > q.y + .3 * m && t - y > .5 * m) { q.y = y; q.h = t - y; let w = Math.round(v); while (eauB && w < H - 1 && !eauB[w * W + Math.round(u)]) w++; perches.push({ x: q.x, y, z: q.z, rive: Math.min(pente(basR) - .001, pente(vue.rayon(u, w < H - 1 ? w : v + .012 * H))) }); } }
    // Un petit buisson dont le bas vu est loin au-dessus du sol est dans un pot, sur un banc ou sur une terrasse : descendu jusqu'au sol, il serait deux à trois fois trop haut.
    if (e.type === 'buisson' && !vitre && !coupeAuBord(masque)) { const o = objets.at(-1), q = o.volume, y = buissonPose({ vue, masque, D: Math.hypot(q.x, q.z), niveau: q.y }); if (y !== null) { q.h = y.h; q.y = y.y; q.l = q.p = Math.min(q.l, Math.max(y.l, y.h)); } }
    // Au loin, la distance est trop incertaine pour juger de la hauteur des branches.
    if (e.type === 'conifère' && !vitre && D < 40 * m) { const o = objets.at(-1), d = basDuFeuillage({ vue, masque, D: Math.hypot(o.volume.x, o.volume.z), niveau: y0, ouvert: ouvertA(e.id, D) }); if (d > .5 * m && d > .08 * o.volume.h) { o.degage = Math.min(d, o.volume.h * .5); if (coupeAuBord(masque)) o.sansTronc = true; } }
    // Un conifère ne dépasse pas la largeur qu'il occupe sur la photo, à sa distance (une marge de 15 %) ; coupé par le bord, sa largeur vue est partielle et n'est pas retenue.
    if (e.type === 'conifère' && !vitre && !coupeAuBord(masque)) { const o = objets.at(-1), D2 = Math.hypot(o.volume.x, o.volume.z), [bx0, by0, bx1, by1] = cadre(masque), yc = Math.round((by0 + by1) / 2), rr = u => { const r = vue.rayon(u, yc), q = Math.hypot(r[0], r[2]); return [r[0] / q * D2, r[2] / q * D2]; }, a = rr(bx0), c = rr(bx1), vue1 = Math.hypot(a[0] - c[0], a[1] - c[1]); if (vue1 > 0 && vue1 * 1.15 < o.volume.l) o.volume.l = o.volume.p = vue1 * 1.15; }
    if (e.type === 'conifère' && !vitre) { const o = objets.at(-1), c = cimeSeule({ vue, masque, D: Math.hypot(o.volume.x, o.volume.z), niveau: y0, h: o.volume.h, bati }); if (c) { o.degage = c.degage; o.volume.l = o.volume.p = Math.min(o.volume.l, c.l); } }
    // Coupé par le bord sur son tronc : la couronne entière fait deux fois la moitié vue, centrée sur le tronc, à la même distance.
    if (e.type === 'conifère' && !vitre) { const o = objets.at(-1), q = o.volume, d = Math.hypot(q.x, q.z), axe = d < 40 * m && axeAuBord(masque); if (axe) { const [, by0, , by1] = cadre(masque), au = (u, y = Math.round((by0 + by1) / 2)) => { const r = vue.rayon(u, y), k = d / Math.hypot(r[0], r[2]); return [r[0] * k, r[2] * k]; }, f = au(axe.dedans),
      // La caméra penchée fait fuir les verticales : la direction du tronc est prise à la rangée où il reste dans l'image.
      t = [au(axe.u, by0), au(axe.u, by1 - 1)].sort((a, b) => Math.hypot(a[0] - f[0], a[1] - f[1]) - Math.hypot(b[0] - f[0], b[1] - f[1]))[0], l = Math.min(2 * Math.hypot(t[0] - f[0], t[1] - f[1]), q.h * .9); if (l > q.l) { [q.x, q.z] = t; q.l = q.p = l; } } }
    // Pied caché par un fond seul : l'arbre commence là où la photo le montre, sa cime ne bouge pas.
    if (e.type === 'conifère' && !vitre && !coupeAuBord(masque)) { const o = objets.at(-1), q = o.volume, d = Math.hypot(q.x, q.z); const y = o.degage ? null : basVu({ vue, masque, D: d, niveau: q.y, h: q.h, cache: devant(e.id, d) }); if (y !== null) { q.h -= y - q.y; q.y = y; q.l = q.p = Math.min(q.l, q.h * .9); } }
  }
  // Des arbres lointains côte à côte sont le devant d'un bois : d'autres poussent derrière eux et entre eux.
  // Là où une forêt est déjà reconnue, elle s'en charge.
  const bois = els.filter(e => e.type === 'forêt').map(e => cadre(inventaire.masques[e.id])), boise = o => { const [a, , b] = cadre(inventaire.masques[o.id]); return bois.some(q => (a + b) / 2 > q[0] && (a + b) / 2 < q[2]); };
  if (!vitre) for (const [i, o] of rangees(objets.filter(o => o.type === 'conifère' && !boise(o)).map(o => { const [x0, , x1] = cadre(inventaire.masques[o.id]); return { o, x0, x1, d: Math.hypot(o.volume.x, o.volume.z) }; }), 50 * m).entries()) objets.push({ id: `bois-arbre-${i + 1}`, type: 'conifère', parent: 'bois', deduit: true, volume: o, couleur: [70, 82, 100], dehors: true });
  // Lisière : une rangée d'arbres dont les cimes suivent le haut du masque, sans doubler les arbres déjà posés.
  // Elle passe derrière tout arbre reconnu un par un : c'est parce qu'il se détache devant elle qu'on l'a reconnu.
  // Un arbre caché par une forêt (sa base est dans la masse) : c'est la forêt qui est devant lui, et non l'inverse.
  const sousForet = new Set(els.filter(a => els.some(f => f.id === a.masque_par && f.type === 'forêt')).map(a => a.id));
  const vus = objets.filter(o => o.volume && ARBRES.has(o.type) && !o.parent).map(o => { const [a, , b] = cadre(inventaire.masques[o.id]); return { a: a - 6, b: b + 6, d: Math.hypot(o.volume.x, o.volume.z) }; });
  const masquees = objets.filter(o => sousForet.has(o.id) && o.volume).map(o => { const [a, y, b] = cadre(inventaire.masques[o.id]); return { a: a, b: b, y: y, d: Math.hypot(o.volume.x, o.volume.z) }; });
  const ciels = els.filter(e => e.type === 'ciel').map(e => decompresser(inventaire.masques[e.id])), clos = sansCiel(ciels, W, H);
  for (const e of els.filter(e => e.type === 'forêt' || ARBRES.has(e.type) && etale(e))) {
    const masque = inventaire.masques[e.id], bits = decompresser(masque), [x0, , x1] = cadre(masque), P = nuage.points(e.id), seuls = e.type === 'forêt' ? els.filter(a => ARBRES.has(a.type) && !etale(a)).map(a => inventaire.masques[a.id]) : [], D = Math.min(LOIN, Math.max(12, mini * 2.5, P.length && !vitre ? centile(P.map(p => Math.hypot(p[0], p[2])), .6) : 26)), pas = Math.max(5, (x1 - x0) / 46); let n = 0;
    // Les arbres reconnus un par un, et leurs branches au premier plan, ne donnent pas les cimes de la forêt derrière eux.
    // Sauf là où la colonne ne montre pas de ciel : le bois y monte au moins aussi haut que les arbres qui se détachent devant lui.
    const ferme = e.type === 'forêt' && !vitre && ciels.length ? bits.slice() : null; if (ferme) for (const { plages } of seuls) for (let k = 0; k < plages.length; k += 2) ferme.fill(1, plages[k], plages[k] + plages[k + 1]);
    for (const { plages } of seuls) for (let k = 0; k < plages.length; k += 2) bits.fill(0, plages[k], plages[k] + plages[k + 1]);
    for (let x = x0 + pas / 2; x < x1; x += pas) {
      const u = Math.floor(x + Math.sin(x * 12.9) * pas * .3); const c = Math.min(W - 1, Math.max(0, u)), [haut, bas] = colonne(ferme && clos[c] ? ferme : bits, W, H, c, H * .025);
      if (haut < 0 || bas - haut < 4) continue; const r = vue.rayon(u, haut), rh = Math.hypot(r[0], r[2]), devant = masquees.filter(m => u > m.a && u < m.b && haut > m.y + H * .03 && m.d > D * .7).map(m => m.d), d = Math.min(Math.max(D * (1 + .12 * Math.sin(x * 7.1)), 1.12 * Math.max(0, ...vus.filter(v => u > v.a && u < v.b).map(v => v.d))), devant.length ? .85 * Math.min(...devant) : Infinity), h = 1 + r[1] / rh * d - niveau; if (h < .3) continue;
      const l = Math.max(pas * 1.9 / W * d, h * .32); objets.push({ id: `${e.id}-arbre-${++n}`, type: 'conifère', parent: e.id, deduit: true, volume: { x: r[0] / rh * d, y: niveau, z: r[2] / rh * d, l, h, p: l, rond: true, lacet: 0, recouvrement: null }, couleur: rgb(e.couleur), dehors: true });
    }
  }
  // Sol et eau : la neige est une dalle épaisse, l'eau est plus bas. Le contour de l'eau vient de la photo.
  const neige = zone(['neige au sol', 'terrain', 'herbe'], 'terrain', 'terrain', niveau, null, .5), lac = zone(['eau'], 'eau', 'eau', eau, null, .05);
  return { objets, neige, lac, horizonV, berge: berge(perches, m) };
}

// Sous la neige, des conifères autour d'une maison et un horizon que le ciel n'atteint pas : le bois continue derrière, même non reconnu.
// Sa place est tout ce que ni le ciel ni un autre élément n'occupe au-dessus du milieu de l'image. null s'il n'y a pas de quoi le dire.
export function boisDeduit(elements, masques, W, H) {
  const l = elements.filter(e => masques[e.id]), sapins = l.filter(e => e.type === 'conifère'), ciels = l.filter(e => e.type === 'ciel');
  if (sapins.length < 3 || !ciels.length || !l.some(e => e.type === 'neige au sol') || !l.some(e => e.type === 'maison')) return null;
  const pris = new Uint8Array(W * H); for (const e of l) { if (ARBRES.has(e.type)) continue; const { plages } = masques[e.id]; for (let k = 0; k < plages.length; k += 2) pris.fill(1, plages[k], plages[k] + plages[k + 1]); }
  const plages = [], fin = Math.floor(H * .6); let n = 0; for (let i = 0; i < W * fin;) { if (pris[i]) { i++; continue; } let j = i; while (j < W * fin && !pris[j] && Math.floor(j / W) === Math.floor(i / W)) j++; plages.push(i, j - i); n += j - i; i = j; }
  return n < .03 * W * H ? null : { masque: { w: W, h: H, plages }, couleur: sapins.sort((a, b) => b.aire - a.aire)[0].couleur };
}

// Un bois est profond : là où la photo montre des arbres, on ne voit pas le ciel entre ceux qu'elle a reconnus. Deux rangs suivent le haut de
// tout ce qui est arbre (forêt et arbres un par un), derrière ceux déjà posés qu'ils recouvrent : le second, décalé et plus bas, ferme les
// creux entre les cimes. Sans forêt reconnue, rien n'est ajouté. Les cimes restent sous celles de la photo : la silhouette ne change pas.
// À appeler une fois tous les arbres à leur place définitive. niveau : le sol ; par défaut, le pied médian des arbres posés.
export function arrierePlan({ elements, masques, objets, vue, W, H, niveau = null, colonnes = 34 }) {
  let forets = elements.filter(e => e.type === 'forêt' && masques[e.id]); const deduite = !forets.length ? boisDeduit(elements, masques, W, H) : null;
  if (deduite) { forets = [{ id: 'bois', couleur: deduite.couleur, type: 'forêt' }]; masques = { ...masques, bois: deduite.masque }; elements = [...elements, forets[0]]; }
  if (!forets.length) return [];
  const arbres = elements.filter(e => (e.type === 'forêt' || ARBRES.has(e.type) && e.type !== 'arbre nu') && masques[e.id]), bits = decompresser(arbres.map(e => masques[e.id]).reduce(union));
  const loin = o => Math.hypot(o.volume.x, o.volume.z), poses = objets.filter(o => o.volume && ARBRES.has(o.type));
  // La place que chaque arbre déjà posé prend en largeur sur l'image : un arbre du fond ne passe devant aucun de ceux qu'il recouvre.
  const vus = poses.flatMap(o => { const { x, z, l } = o.volume, d = loin(o), [a, b] = [-1, 1].map(s => vue.pixel([x - s * z / d * l / 2, 1, z + s * x / d * l / 2])); return a && b ? [{ a: Math.min(a[0], b[0]), b: Math.max(a[0], b[0]), d: d + l / 2 }] : []; });
  const base = poses.length ? mediane(poses.map(loin)) : 26, pas = W / colonnes, out = [];
  niveau ??= poses.length ? mediane(poses.map(o => o.volume.y)) : 0;
  for (const [rang, { decale, recul, part }] of [{ decale: .5, recul: 1.1, part: .96 }, { decale: 0, recul: 1.25, part: .84 }].entries())
    for (let x = pas * decale; x < W; x += pas) {
      const u = Math.min(W - 1, Math.max(0, Math.floor(x + Math.sin(x * 9.7 + rang) * pas * .2))), [haut, bas] = colonne(bits, W, H, u, H * .025); if (haut < 0 || bas - haut < H * .03) continue;
      // Sa largeur à l'image dit qui il recouvre : deux passes, la première mesure cette largeur, la seconde le recule derrière tous ceux-là.
      const r = vue.rayon(u, haut), rh = Math.hypot(r[0], r[2]); let d = recul * base, h, l, demi = pas;
      for (let k = 0; k < 2; k++) {
        d = Math.min(1.6 * LOIN, recul * Math.max(base, ...vus.filter(v => u + demi >= v.a && u - demi <= v.b).map(v => v.d))); h = (1 + r[1] / rh * d - niveau) * part; l = Math.max(pas * 2.2 / W * d, h * .36);
        const p = vue.pixel([r[0] / rh * d - r[2] / rh * l, 1, r[2] / rh * d + r[0] / rh * l]); demi = Math.max(pas * 1.6, p ? Math.abs(p[0] - u) : pas * 1.6);
      }
      if (!(h > .8)) continue;
      out.push({ id: `${forets[0].id}-fond-${out.length + 1}`, type: 'conifère', parent: forets[0].id, deduit: true, volume: { x: r[0] / rh * d, y: niveau, z: r[2] / rh * d, l, h, p: l, rond: true, lacet: 0, recouvrement: null }, couleur: rgb(forets[0].couleur), dehors: true });
    }
  return out;
}

// Contour d'une zone au sol → polygone 3D [x, -z], borné au loin : au ras de l'horizon un pixel vaut des kilomètres.
export function polygoneAuSol(vue, contour, y, W, H, max = 80) {
  const l = []; for (const [cx, cy] of contour) { const r = vue.rayon(cx / 1000 * W, cy / 1000 * H), rh = Math.hypot(r[0], r[2]), d = r[1] < -1e-4 ? Math.min(max, (y - 1) / r[1] * rh) : max; l.push([r[0] / rh * d, -r[2] / rh * d]); }
  return l.filter((p, i) => Math.hypot(p[0] - l[(i + 1) % l.length][0], p[1] - l[(i + 1) % l.length][1]) > 1e-3);
}
// La terre ferme vue d'en face : colonne par colonne, du premier plan (ou de la rive) jusqu'au loin (ou à l'eau qui la borde derrière).
// eau et terre : pixels allumés. Ce qui cache le sol (maison, arbres, meubles) ne le troue pas. Retourne des contours [x, -z].
// Sur un lac gelé, la neige posée sur la glace fait des îlots et des éclats : relevés en berge, ils flotteraient. La terre lue est d'abord
// refermée sur ses trous minuscules (r pixels), puis seuls restent les morceaux vastes ou ceux qui portent des arbres ou un bâtiment (racines).
export function rivage({ terre, eau, racines, W, H, r = Math.max(2, Math.round(H / 120)) }) {
  const seuil = (src, part) => { const S = new Int32Array((W + 1) * (H + 1)), out = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0, l = 0; x < W; x++) { l += src[y * W + x]; S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + l; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = Math.max(0, x - r), b = Math.max(0, y - r), c = Math.min(W, x + r + 1), d = Math.min(H, y + r + 1), n = S[d * (W + 1) + c] - S[b * (W + 1) + c] - S[d * (W + 1) + a] + S[b * (W + 1) + a]; out[y * W + x] = part(n, (c - a) * (d - b)) ? 1 : 0; } return out; };
  const nue = new Uint8Array(W * H); for (let i = 0; i < W * H; i++) nue[i] = terre[i] && !eau[i] ? 1 : 0;
  const ferme = seuil(seuil(nue, n => n > 0), (n, aire) => n === aire), vu = new Uint8Array(W * H), garde = new Uint8Array(W * H), pile = new Int32Array(W * H);
  for (let debut = 0; debut < W * H; debut++) {
    if (!ferme[debut] || vu[debut]) continue; let fin = 0, racine = false; pile[fin++] = debut; vu[debut] = 1;
    for (let k = 0; k < fin; k++) { const i = pile[k], x = i % W; if (racines[i]) racine = true; for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < W * H && ferme[j] && !vu[j]) { vu[j] = 1; pile[fin++] = j; } }
    if (fin > .08 * W * H || racine && fin > .004 * W * H) for (let k = 0; k < fin; k++) garde[pile[k]] = 1;
  }
  return garde;
}
// gue : hauteur d'eau, en pixels, qu'il faut pour borner la terre ; un filet plus mince est enjambé.
export function terreFerme({ vue, eau, terre, W, H, y = 0, max = 45, pas = 90, gue = 4 }) {
  // Un bras d'eau sépare deux terres : chacune a son contour.
  const suites = [[]], sol = (u, v) => { const r = vue.rayon(u, v), rh = Math.hypot(r[0], r[2]), d = r[1] < -1e-4 ? Math.min(max, (y - 1) / r[1] * rh) : max; return [r[0] / rh * d, -r[2] / rh * d]; };
  // Au-delà du cadre, la rive continue comme au bord de la photo.
  const marge = Math.round(pas * .4); for (let i = -marge; i <= pas + marge; i++) {
    const x = i / pas * (W - 1), u = Math.max(0, Math.min(W - 1, Math.round(x))); let bas = -1; for (let v = H - 1; v >= 0; v--) if (terre[v * W + u] && !eau[v * W + u]) { let n = 0; for (let k = 0; k < 5 && v - k >= 0; k++) n += terre[(v - k) * W + u] && !eau[(v - k) * W + u] ? 1 : 0; if (n >= 4) { bas = v; break; } }
    if (bas < 0) { if (suites.at(-1).length) suites.push([]); continue; } let haut = -1, n = 0; for (let v = bas; v >= 0; v--) { n = eau[v * W + u] ? n + 1 : 0; if (n >= gue) { haut = v + gue; break; } }
    const p = sol(x, bas >= H - 3 ? H - 1 : bas), q = haut < 0 ? (() => { const r = vue.rayon(x, H / 2), rh = Math.hypot(r[0], r[2]); return [r[0] / rh * max, -r[2] / rh * max]; })() : sol(x, haut); if (Math.hypot(...q) - Math.hypot(...p) < .15) continue;
    const avant = suites.at(-1).at(-1); if (avant && Math.abs(Math.log(Math.hypot(...p) / Math.hypot(...avant.p))) > .9) suites.push([]); suites.at(-1).push({ p, q, bord: bas >= H - 3 });
  }
  return suites.filter(l => l.length > 2).map(l => {
  // Devant l'image, le sol continue sous la caméra ; de côté, il dépasse du cadre.
  const c = l.map(p => p.p); if (l[0].bord) c.unshift([c[0][0] - 1.5, -4]); if (l.at(-1).bord) c.push([c.at(-1)[0] + 1.5, -4]);
  return [...c, ...l.map(p => p.q).reverse()];
  });
}
export { couche };

// Rangées d'au moins quatre arbres voisins sur la photo ([{ o, x0, x1, d }], d = distance) : volumes des arbres à ajouter entre eux et derrière.
export function rangees(arbres, loin) {
  const l = arbres.filter(a => a.d > loin).sort((a, b) => a.x0 + a.x1 - b.x0 - b.x1), groupes = [], r = [];
  for (const a of l) { const g = groupes.at(-1), p = g?.at(-1); if (p && a.x0 - p.x1 < Math.max(a.x1 - a.x0, p.x1 - p.x0) * .8 && Math.abs(Math.log(a.d / p.d)) < .5) g.push(a); else groupes.push([a]); }
  for (const g of groupes.filter(g => g.length >= 4)) for (let i = 0; i + 1 < g.length; i++) for (const [t, k] of [[.33, 1.06], [.6, 1.14], [.85, 1.24]]) {
    const [a, b] = [g[i].o.volume, g[i + 1].o.volume], v = c => a[c] + (b[c] - a[c]) * t, h = v('h') * (.68 + .24 * Math.abs(Math.sin(i * 5.3 + t * 17))); r.push({ x: v('x') * k, y: v('y'), z: v('z') * k, l: h * .36, h: h * k, p: h * .36, rond: true, lacet: 0, recouvrement: null });
  }
  return r;
}

// Haut et bas du morceau le plus bas d'une colonne de masque : on remonte depuis le pied tant que les trous restent courts. [-1, -1] si vide.
export function colonne(bits, W, H, u, trou) {
  let bas = -1, haut = -1; for (let y = H - 1; y >= 0; y--) { if (bits[y * W + u]) { if (bas < 0) bas = y; haut = y; } else if (haut >= 0 && haut - y > trou) break; } return [haut, bas];
}
