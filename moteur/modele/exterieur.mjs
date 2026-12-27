// Un bâtiment vu de dehors : façades, pans de toit, terrasses et ouvertures, chacun sur son plan. Module pur.
// Le relief dit de quel côté regarde chaque morceau de la maison ; les morceaux d'un même plan forment une façade.
// Unité : hauteur de caméra au-dessus du sol. Les contours viennent de la photo, les plans du nuage.
import { adosse, borner, boutsVus, equarrir, longueurVraie, sousToit } from './toiture.mjs';
import { redresserPorte } from './auvent.mjs';
import { cadre, decompresser, morceaux } from '../inventaire/masques.mjs';
import { couper, fenetre, prisme } from './contours.mjs';
import { couche, deprojeter, formeOuverture, quadrillage, rgb, surMur } from './interieur.mjs';
import { ponton } from './fabriques/ponton.mjs';
import { coupes, petitsBois, teinteCadre } from './lineaires.mjs';
import { centile, mediane, plan } from './nuage.mjs';
import { percer } from './piece.mjs';
import { enveloppe } from './volume.mjs';

const BATI = new Set(['maison', 'mur', 'balcon', 'garde-corps', 'fenêtre', 'porte', 'porte vitrée', 'toit']);
const E = .06, PLATS = new Set(['terrasse', 'porche', 'balcon', 'ponton']);
// Contour d'une surface plate vue entière : le contour du détecteur ne garde que le plus grand morceau de son masque. Un masque coupé en
// plusieurs morceaux (balustrade, marches, ombre) donne alors un plancher trop étroit ; on prend l'enveloppe de tous les morceaux notables.
export function contourVu(e, masque) {
  if (!masque) return e.contour; const pieces = morceaux(masque, 1); if (pieces.length < 2) return e.contour;
  const compte = m => { let n = 0; for (let k = 1; k < m.plages.length; k += 2) n += m.plages[k]; return n; }, total = pieces.reduce((s, m) => s + compte(m), 0);
  const pts = []; for (const m of pieces) { if (compte(m) < .02 * total) continue; for (let k = 0; k < m.plages.length; k += 2) for (let i = m.plages[k]; i < m.plages[k] + m.plages[k + 1]; i++) pts.push([((i % masque.w) + .5) / masque.w * 1000, (Math.floor(i / masque.w) + .5) / masque.h * 1000]); }
  return pts.length < 3 ? e.contour : enveloppe(pts);
}
// Rayon d'un pixel ∩ plan quelconque (normale, point).
export function percerPlan(vue, [u, v], n, o) { const r = vue.rayon(u, v), d = n[0] * r[0] + n[1] * r[1] + n[2] * r[2]; if (Math.abs(d) < 1e-5) return null; const t = (n[0] * o[0] + n[1] * (o[1] - 1) + n[2] * o[2]) / d; return t > .05 && t < 200 ? [r[0] * t, r[1] * t + 1, r[2] * t] : null; }
// Une façade qui passerait à quelques centimètres de l'œil (0,15 hauteur de caméra) ne se voit que par la tranche : c'est
// un reste de points lointains, et ce qu'on y percerait s'étirerait en travers de toute la vue.
export const parLOeil = ({ valeur }) => Math.abs(valeur) < .15;
// Dalle inclinée : contour 3D plan, épaisseur vers le bas.
export function pan(points, epaisseur) {
  const o = points[0], u0 = points.reduce((m, p) => Math.hypot(...p.map((v, k) => v - o[k])) > Math.hypot(...m) ? p.map((v, k) => v - o[k]) : m, [0, 0, 0]), L = Math.hypot(...u0), u = u0.map(v => v / L); let n = [0, 0, 0];
  points.forEach((a, i) => { const b = points[(i + 1) % points.length]; n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]); }); const N = Math.hypot(...n); if (N < 1e-9) return []; n = n.map(v => v / N * Math.sign(n[1] || 1));
  const w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]], plat = points.map(p => [0, 1].map(k => (k ? w : u).reduce((s, v, i) => s + v * (p[i] - o[i]), 0)));
  return prisme(plat, epaisseur).map(t => t.map(([a, b, c]) => o.map((v, k) => v + u[k] * a + w[k] * b + n[k] * (c - epaisseur / 2))));
}

// Bout bas de la rive d'un pignon, lu sur un contour : depuis la pointe, on suit l'enveloppe convexe du côté voulu jusqu'à son premier vrai coude.
// Tout en pixels ; sens : -1 vers la gauche, 1 vers la droite. null si la pointe n'est pas sur ce contour ou si le bord n'y descend pas.
export function boutDeRive(contour, pointe, sens, taille) {
  const tri = contour.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), demi = l => { const r = []; for (const p of l) { while (r.length > 1 && (r.at(-1)[0] - r.at(-2)[0]) * (p[1] - r.at(-2)[1]) - (r.at(-1)[1] - r.at(-2)[1]) * (p[0] - r.at(-2)[0]) <= 0) r.pop(); r.push(p); } return r.slice(0, -1); }, e = [...demi(tri), ...demi(tri.reverse())], n = e.length; if (n < 3) return null;
  const loin = p => Math.hypot(p[0] - pointe[0], p[1] - pointe[1]), i0 = e.reduce((m, p, i) => loin(p) < loin(e[m]) ? i : m, 0); if (loin(e[i0]) > taille * .03) return null; let mieux = null;
  for (const pas of [1, -1]) { let i = 1; while (i < n && loin(e[(i0 + pas * i + n * i) % n]) < taille * .04) i++; if (i >= n) continue; let p = e[(i0 + pas * i + n * i) % n]; const angle = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]), a0 = angle(pointe, p), raide = (p[1] - pointe[1]) / Math.max(1e-6, Math.abs(p[0] - pointe[0])); if (Math.sign(p[0] - pointe[0]) !== sens || raide < .2) continue;
    for (i++; i < n; i++) { const q = e[(i0 + pas * i + n * i) % n], d = Math.abs(Math.atan2(Math.sin(angle(p, q) - a0), Math.cos(angle(p, q) - a0))); if (d > .3) break; p = q; } if (!mieux || raide > mieux.raide) mieux = { p, raide }; }
  return mieux?.p ?? null;
}
// Pignon porté par deux poteaux d'angle : ils donnent sa profondeur et sa largeur, la pointe vue sur la photo donne son faîte. L'image du toit n'en change pas,
// mais il se pose enfin sur ses poteaux. l : axe de la profondeur ; k : axe de la largeur ; pointe et bas : points d'image (millièmes) du faîte et du bout de pan, à l'avant ;
// pied(e) : point 3D du pied ; rayon(u, v) : direction du regard. Rend { F, T, za, cotes: [bas, haut], ids } ou null.
export function portique({ poteaux, pointe, bas, l, k, profondeur, pied, rayon }) {
  const L = poteaux.filter(e => e.boite[3] - e.boite[1] > 100 && e.boite[1] > pointe[1] + 50 && e.boite[1] < bas[1] + 260).flatMap(e => { const p = pied(e); return p && Math.abs(p[l] / profondeur - 1) < .25 ? [{ e, p }] : []; }); let b = null;
  for (const a of L) for (const c of L) { if (a.e.boite[2] > pointe[0] - 20 || c.e.boite[0] < pointe[0] + 20 || Math.abs(a.p[l] / c.p[l] - 1) > .05) continue;
    const za = (a.p[l] + c.p[l]) / 2, r = rayon(...pointe), t = za / r[l]; if (!(t > 0)) continue; const F = r[k] * t, T = 1 + r[1] * t; if (Math.abs(F) > Math.abs(za)) continue; // vu par la tranche, un pignon n'est pas encadré par ses poteaux
    const bord = (e, cote) => { const q = rayon(cote < 0 ? e.boite[0] : e.boite[2], (e.boite[1] + e.boite[3]) / 2); return q[k] * za / q[l]; }, cotes = [bord(a.e, -1), bord(c.e, 1)].sort((x, y) => x - y), demi = (cotes[1] - cotes[0]) / 2, ecart = Math.abs((cotes[0] + cotes[1]) / 2 - F) / demi;
    // Le faîte est à peu près au milieu, et le bout du pan vu tombe près d'un des deux poteaux.
    const proche = Math.min(Math.abs(bas[0] - a.e.boite[0]), Math.abs(bas[0] - c.e.boite[2])); if (ecart > .25 || proche > 80) continue; if (!b || ecart < b.ecart) b = { F, T, za, cotes, ids: [a.e.id, c.e.id], ecart }; }
  return b;
}
// Un mur dont le pied, élargi jusqu'au bout, cacherait une porte voisine reste droit : il se resserre du seul côté qui gêne, au lieu de pencher.
// c : contour [u, y] ; pied : ce qu'on voit au ras du sol ; bas : points vus de ce mur ; cache(forme) : cette forme cache-t-elle une ouverture ? Rend un contour ou null.
export function murDroit(c, { fond, pied: [g, d], bas }, cache) {
  const u = c.map(p => p[0]), y = c.map(p => p[1]), haut = Math.max(...y), l = bas.filter(p => p[1] < fond + (haut - fond) * .5).map(p => p[0]); if (l.length < 12) return null;
  const G = Math.min(g, Math.max(Math.min(...u), centile(l, .01))), D = Math.max(d, Math.min(Math.max(...u), centile(l, .99))), essais = []; for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) essais.push([G + (g - G) * i / 6, D + (d - D) * j / 6, (g - G) * i + (D - d) * j]);
  for (const [a, b] of essais.sort((p, q) => p[2] - q[2])) { const r = couper(enveloppe([...c, [Math.min(...u), fond], [Math.max(...u), fond]]), 0, a, b); if (r.length > 2 && b - a > .3 && !cache(r)) return r; } return null;
}
// Une ouverture ne suit la pente d'un pignon que si son milieu est dessous : à côté, elle appartient à un autre corps de la maison.
export function sousPignon({ faite, demi }, { a, b }) { return Math.abs((a + b) / 2 - faite) < demi; }
// Une fenêtre au milieu d'une vitre, loin de tous ses bords, est vue à travers elle : elle est au fond de la pièce, pas sur la façade.
export function derriereVitre(e, ouvertures = []) {
  const [a, b, c, d] = e.boite; return e.type !== 'porte' && ouvertures.some(o => { if (o === e || o.type === 'porte' || ouvertures.filter(q => q.parent === o.id).length > 1) return false; const [x0, y0, x1, y1] = o.boite, l = x1 - x0, h = y1 - y0; return a - x0 > .12 * l && x1 - c > .12 * l && b - y0 > .1 * h && y1 - d > .1 * h; });
}
// Hauteur du plancher quand le bas de la baie se perd derrière un garde-corps, sinon null. f : forme dépliée { a, b, bas, haut } ; niveaux : hauteurs des planchers.
export function basCache(e, f, elements, niveaux) {
  const [x0, , x1, y1] = e.boite, u = (x0 + x1) / 2; if (!elements.some(g => g.type === 'garde-corps' && g.boite[0] < u && g.boite[2] > u && y1 > g.boite[1] - 15 && y1 < g.boite[3] + 5)) return null;
  const y = Math.max(...niveaux.filter(v => v < f.bas - .02)); return Number.isFinite(y) && f.bas - y < .6 && f.haut - f.bas > .4 ? y + .03 : null;
}
// Hauteur d'un plancher d'après les pieds de ce qu'il porte : chacun la donne seul (sa distance et le bas de sa boîte) ; au moins trois, et la plupart, doivent s'accorder.
export function plancherDesPieds(hauteurs, ecart = .04) {
  if (hauteurs.length < 3) return null; const m = mediane(hauteurs), l = hauteurs.filter(h => Math.abs(h - m) <= ecart); return l.length >= 3 && l.length >= .7 * hauteurs.length ? mediane(l) : null;
}
// Un plancher plus haut que l'œil ne montre que sa tranche : son bord cache les pieds de ce qu'il porte, et tous s'arrêtent donc à la même ligne,
// celle de son dessus. pieds : bas des boîtes posées dessus ; rayon(v) : direction du regard à cette hauteur ; distance : celle de son bord avant.
export function plancherHaut({ pieds, rayon, distance, haut, bas }) {
  if (pieds.length < 2) return null; const l = pieds.slice().sort((a, b) => a - b), v = l[l.length >> 1], serres = l.filter(p => Math.abs(p - v) < 4); if (serres.length < 2 || serres.length < l.length * .5 || v < haut - 6 || v > bas) return null;
  const r = rayon(v), y = 1 + r[1] / Math.hypot(r[0], r[2]) * distance; return y > .98 ? { y, ligne: v } : null;
}
// Un balcon vu d'en bas et sa balustrade, qui a les mêmes côtés et le même haut que lui : le plancher est au pied de l'une, le dessous de la rive au bas de l'autre.
// Rend ces deux lignes au milieu, en millièmes, ou null.
export function balustradeDe(e, elements) {
  const [a, b, c, d] = e.boite, g = elements.find(o => o.type === 'garde-corps' && [0, 2].every(k => Math.abs(o.boite[k] - e.boite[k]) < .1 * (c - a)) && Math.abs(o.boite[1] - b) < .15 * (d - b) && o.boite[3] - o.boite[1] > .4 * (d - b)); if (!g) return null;
  const bas = o => { const l = [.3, .4, .5, .6, .7].flatMap(f => { const v = coupes(o.contour, 0, a + (c - a) * f); return v.length > 1 ? [Math.max(...v) - pente(o) * (f - .5)] : []; }); return l.length > 2 ? mediane(l) : null; }, pente = o => { const [p, q] = [.3, .7].map(f => coupes(o.contour, 0, a + (c - a) * f)); return p.length > 1 && q.length > 1 ? (Math.max(...q) - Math.max(...p)) / .4 : 0; };
  const pied = bas(g), rive = bas(e); return pied === null ? null : { id: g.id, pied, rive: rive !== null && rive - pied > .1 * (d - b) ? rive : null };
}
// Un pan rectangulaire épouse le contour que la photo montre : ses bornes (en coordonnées du plan) bougent, une à une, jusqu'à ce que sa projection
// touche les quatre côtés de la boîte du masque. bornes : [a, b, c, d] ; q(v, w) : point du plan.
export function rentrer(bornes, q, contour, W, H, vue) {
  const X = contour.map(p => p[0] / 1000 * W), Y = contour.map(p => p[1] / 1000 * H), [x0, x1, y0, y1] = [Math.min(...X), Math.max(...X), Math.min(...Y), Math.max(...Y)];
  const pix = p => vue.pixel([p[0], p[1] - 1, p[2]]), ecart = B => { const s = [q(B[0], B[2]), q(B[1], B[2]), q(B[1], B[3]), q(B[0], B[3])].map(pix); if (s.some(v => !v)) return Infinity; const xs = s.map(v => v[0]), ys = s.map(v => v[1]); return Math.abs(Math.min(...xs) - x0) + Math.abs(Math.max(...xs) - x1) + Math.abs(Math.min(...ys) - y0) + Math.abs(Math.max(...ys) - y1); };
  // Seul un pan qui déborde franchement de ce que la photo montre (plus d'un quart de sa boîte d'un côté) est ramené : un débord
  // moindre vient d'une rive ou d'un objet devant, et le rentrer le raccourcirait à tort.
  const vu = [q(bornes[0], bornes[2]), q(bornes[1], bornes[2]), q(bornes[1], bornes[3]), q(bornes[0], bornes[3])].map(pix);
  if (vu.every(Boolean)) { const xs = vu.map(v => v[0]), ys = vu.map(v => v[1]); if (Math.max((x0 - Math.min(...xs)) / (x1 - x0), (Math.max(...xs) - x1) / (x1 - x0), (y0 - Math.min(...ys)) / (y1 - y0), (Math.max(...ys) - y1) / (y1 - y0)) < .25) return [q(bornes[0], bornes[2]), q(bornes[1], bornes[2]), q(bornes[1], bornes[3]), q(bornes[0], bornes[3])]; }
  let B = bornes.slice(); const paire = [1, 0, 3, 2];
  for (let tour = 0; tour < 3; tour++) for (let i = 0; i < 4; i++) { const j = paire[i], span = Math.abs(B[j] - B[i]) || 1, grille = []; for (let k = -20; k <= 50; k++) { const C = B.slice(); C[i] = B[i] + k * .01 * span; grille.push({ C, v: ecart(C), k }); } const vmin = Math.min(...grille.map(g => g.v)); const g = grille.filter(g => g.v <= vmin + .5).sort((a, b) => Math.abs(a.k) - Math.abs(b.k))[0]; if (g && g.v < ecart(B)) B = g.C; }
  return [q(B[0], B[2]), q(B[1], B[2]), q(B[1], B[3]), q(B[0], B[3])];
}
// Le chapeau d'une cheminée, coiffé de neige, est lu comme un petit toit : bâti comme un pan, il dresserait une grande plaque.
export function chapeau({ boite: [x0, y0, x1, y1] }, elements) {
  return elements.some(o => { if (o.type !== 'cheminée de toit') return false; const [a, b, c, d] = o.boite; return Math.max(0, Math.min(x1, c) - Math.max(x0, a)) * Math.max(0, Math.min(y1, d) - Math.max(y0, b)) > .6 * (x1 - x0) * (y1 - y0); });
}

export function exterieur3d({ nuage: N, inventaire, largeur: W, hauteur: H, segments = [], photo = null }) {
  const { vue, w } = N, objets = [], niveaux = new Map(), els = inventaire.elements.filter(e => !e.vu_par_vitre), ajoute = o => { objets.push(o); return o; }, par = new Map(els.map(e => [e.id, e]));
  const point = i => { const r = vue.rayon((i % w + .5) / w * W, (Math.floor(i / w) + .5) / N.h * H), d = N.distance(i); return [r[0] * d, r[1] * d + 1, r[2] * d]; }, pixel = i => [(i % w + .5) / w * W, (Math.floor(i / w) + .5) / N.h * H];

  // 1. Surfaces plates : hauteur au nuage, contour de la photo.
  const tranches = [], voisins = [], marches = els.filter(e => e.type === 'escalier'), touche = (a, b, m = 25) => a[0] < b[2] + m && a[2] > b[0] - m && a[1] < b[3] + m && a[3] > b[1] - m;
  for (const e of els.filter(e => PLATS.has(e.type)).sort((a, b) => b.aire - a.aire)) {
    const P = N.points(e.id); if (P.length < 8) continue; const ys = P.map(p => p[1]); let y = mediane(ys);
    // Un masque qui déborde sur la façade ou le garde-corps s'étale en hauteur : le plancher est alors au sommet des marches qui y mènent, sinon dans le bas du nuage.
    if (centile(ys, .9) - centile(ys, .1) > .25) { const m = marches.filter(m => touche(m.boite, e.boite)).map(m => N.points(m.id).map(p => p[1])).filter(l => l.length > 30).sort((a, b) => b.length - a.length)[0]; y = Math.min(y, m ? centile(m, .92) : centile(ys, .35)); }
    let sommet = null; const avant = centile(P.map(p => Math.hypot(p[0], p[2])), .3), portes = els.filter(o => o.pose_sur && PLATS.has(par.get(o.pose_sur)?.type) && touche(par.get(o.pose_sur).boite, e.boite, 0) && !o.hors_champ?.length && o.boite[0] > e.boite[0] - 5 && o.boite[2] < e.boite[2] + 5); sommet = plancherHaut({ pieds: portes.map(o => o.boite[3]), rayon: v => vue.rayon((e.boite[0] + e.boite[2]) / 2000 * W, v / 1000 * H), distance: avant, haut: e.boite[1], bas: e.boite[3] });
    // Dans un balcon vu d'en bas, sa balustrade dit où est le plancher mieux que ce qu'on devine derrière ses barreaux.
    const garde = e.type === 'balcon' && y > 1 ? balustradeDe(e, els) : null, zs = P.map(p => p[2]), z0 = centile(zs, .97) + (centile(zs, .97) - centile(zs, .03)) * .06;
    // À la distance du bord avant, lue sur sa rive, qui est pleine : entre les barreaux, le relief lit le mur du fond.
    const hauteurDe = v => { const r = vue.rayon((e.boite[0] + e.boite[2]) / 2000 * W, v / 1000 * H); return 1 + r[1] / r[2] * z0; };
    if (garde && hauteurDe(garde.pied) > 1) sommet = { y: hauteurDe(garde.pied), ligne: garde.pied, ...(garde.rive ? { ep: hauteurDe(garde.pied) - hauteurDe(garde.rive) } : {}) };
    const poses = sommet ? null : plancherDesPieds(portes.flatMap(o => { const q = N.points(o.id); if (q.length < 4) return []; const r = vue.rayon((o.boite[0] + o.boite[2]) / 2000 * W, o.boite[3] / 1000 * H); return [1 + r[1] / Math.hypot(r[0], r[2]) * mediane(q.map(p => Math.hypot(p[0], p[2])))]; }));
    y = Math.max(0, sommet?.y ?? (poses !== null && Math.abs(poses - y) > .04 ? poses : y)); const bords = [0, 2].map(k => { const [a, b] = [centile(P.map(p => p[k]), .03), centile(P.map(p => p[k]), .97)], m = (b - a) * .06; return [a - m, b + m]; });
    if (e.type === 'porche') { const zm = (bords[1][0] + bords[1][1]) / 2; for (const [i, u] of [[0, e.boite[0]], [1, e.boite[2]]]) { const r = vue.rayon(u / 1000 * W, (e.boite[1] + e.boite[3]) / 2000 * H), x = r[0] / r[2] * zm; bords[0][i] = i ? Math.max(bords[0][i], x) : Math.min(bords[0][i], x); } }
    if (garde) for (const [i, u] of [[0, e.boite[0]], [1, e.boite[2]]]) { const r = vue.rayon(u / 1000 * W, garde.pied / 1000 * H), x = r[0] / r[2] * bords[1][1]; bords[0][i] = i ? Math.max(bords[0][i], x) : Math.min(bords[0][i], x); } const rase = Math.abs(y - 1) < .15 || y > 1;
    // Le contour de la photo donne la forme, le relief borne son étendue ; vu par la tranche, seul le relief compte.
    let c = rase ? [[bords[0][0], -bords[1][1]], [bords[0][1], -bords[1][1]], [bords[0][1], -bords[1][0]], [bords[0][0], -bords[1][0]]] : enveloppe(deprojeter(vue, contourVu(e, inventaire.masques[e.id]), 1, y, W, H).map(p => [p[0], -p[2]])); if (c.length < 3) continue;
    c = couper(couper(c, 0, ...bords[0]), 1, -bords[1][1], -bords[1][0]); if (c.length < 3) continue;
    // Le bas du masque est le dessous de la planche de rive, pas le plancher : un escalier de face, posé au sol, dit où est vraiment le bord.
    if (!rase) { const k = suivre(c, y, voisins.filter(v => touche(v.boite, e.boite))) ?? reculer(c, marches.filter(m => touche(m.boite, e.boite)), vue, y, W, H); if (k !== 1) { c = couper(c.map(p => p.map(v => v * k)), 1, -1e3, -bords[1][0]); if (c.length < 3) continue; } }
    c = entreRayons(c, vue, e.boite, W, H); if (c.length < 3) continue;
    if (!rase) voisins.push({ boite: e.boite, y, avant: Math.min(...c.map(p => p[1])) });
    niveaux.set(e.id, y); if (sommet) tranches.push(e.id); if (objets.some(o => o.volumeDe && Math.abs(o.dalle.y - y) < .12 && recouvre(o.dalle.contour, c) > .6)) continue;
    // Le dessous d'un plancher vu par la tranche est là où commencent les poteaux qui le portent.
    const tetes = sommet ? els.filter(o => o.type === 'poteau' && o.boite[0] > e.boite[0] - 5 && o.boite[2] < e.boite[2] + 5 && o.boite[1] > sommet.ligne + 8 && o.boite[1] < e.boite[3] + 8 && o.boite[3] - o.boite[1] < 60).map(o => o.boite[1]) : [], q = tetes.length > 1 ? vue.rayon((e.boite[0] + e.boite[2]) / 2000 * W, mediane(tetes) / 1000 * H) : null;
    const ep = sommet?.ep ? Math.max(.05, Math.min(.45, sommet.ep)) : q ? Math.max(.08, Math.min(.45, y - 1 - q[1] / Math.hypot(q[0], q[2]) * avant)) : Math.max(.05, Math.min(.18, y || .05)); // Un ponton : planches, longerons, pieux et neige fine (fabriques/ponton.mjs) ; la dalle reste pour la géométrie, sans être dessinée.
    if (e.type === 'ponton') ajoute({ id: e.id, type: e.type, volumeDe: true, plateau: true, dalle: { contour: c, y, epaisseur: ep }, pieces: ponton({ contour: c, y, eau: y - .8, metre: 1 }) });
    else ajoute({ id: e.id, type: e.type, volumeDe: true, dalle: { contour: c, y, epaisseur: ep }, pieces: [{ couleur: rgb(e.couleur), rugosite: .75, triangles: couche(c, y - ep, ep) }] });
  }
  // La tranche d'un plancher plus haut que l'œil cache le pied des murs : le peu qu'on croit voir plus bas est un débord du masque.
  const socle = niveaux.size ? Math.min(...niveaux.values()) : 0, jeu = tranches.some(id => niveaux.get(id) === socle) ? .4 : .02;

  // 2. Pans de toit : le plan le mieux tenu par le nuage ; une pente presque dans un axe y est ramenée.
  const cielId = els.find(e => e.type === 'ciel' && inventaire.masques[e.id])?.id, cielVu = cielId ? decompresser(inventaire.masques[cielId]) : null;
  const toits = []; for (const e of els.filter(e => e.type === 'toit' && !chapeau(e, els))) {
    const r = plan(N.points(e.id)); if (!r || r.part < .4) continue; let n = r.normale.map(v => v * Math.sign(r.normale[1] || 1)); if (n[1] < .15) continue;
    if (n[1] > .985) n = [0, 1, 0]; else if (Math.abs(n[0]) < Math.abs(n[2]) * .4) n = [0, n[1], n[2]]; else if (Math.abs(n[2]) < Math.abs(n[0]) * .4) n = [n[0], n[1], 0]; const L = Math.hypot(...n); n = n.map(v => v / L);
    const pts = e.contour.map(([x, y]) => percerPlan(vue, [x / 1000 * W, y / 1000 * H], n, r.centre)).filter(Boolean); if (pts.length < 3) continue;
    const loin = centile(pts.map(p => Math.hypot(p[0], p[2])), .5) * 1.8, dedans = p => Math.hypot(p[0], p[2]) < loin; let utiles = pts.filter(dedans); if (utiles.length < 3) continue; const rampe = n[1] < .93 && (n[0] === 0 || n[2] === 0) ? (n[2] === 0 ? 0 : 2) : null;
    if (rampe !== null && inventaire.masques[e.id]) { const l = 2 - rampe, { plages } = inventaire.masques[e.id], q = [], saut = Math.max(2, Math.round(W / 500)); for (let k = 0; k < plages.length; k += 2) { const v = Math.floor(plages[k] / W); if (v % saut) continue; for (let i = plages[k]; i < plages[k] + plages[k + 1]; i += saut) { const p = percerPlan(vue, [i % W + .5, v + .5], n, r.centre); if (p && dedans(p)) q.push([p[rampe], p[l]]); } }
      const b = longueurVraie(q); if (b) { const g = utiles.filter(p => p[l] >= b[0] && p[l] <= b[1]); if (g.length > 2) utiles = g; } }
    // Un vrai pan est un rectangle entre faîte et égout : ce qui le cache sur la photo (une aile, un arbre) n'y fait pas de trou.
    const bo = k => [centile(utiles.map(p => p[k]), .004), centile(utiles.map(p => p[k]), .996)], c = rampe === null ? convexe3(utiles, n) : (() => { const l = 2 - rampe, [a, b] = bo(rampe), [c, d] = bo(l), y = v => r.centre[1] - n[rampe] / n[1] * (v - r.centre[rampe]), q = (v, w) => { const p = [0, y(v), 0]; p[rampe] = v; p[l] = w; return p; }; // Un toit fait de plusieurs pans qui se rejoignent garde ses bornes : raccourcir l'un d'eux ouvrirait la maison.
      return els.filter(o => o.type === 'toit').length === 1 ? rentrer([a, b, c, d], q, e.contour, W, H, vue) : [q(a, c), q(b, c), q(b, d), q(a, d)]; })();
    if (n[1] === 1 && els.filter(o => o.type === 'toit').length === 1 && cielVu) c.splice(0, c.length, ...borner(equarrir(c, p => { const q = vue.pixel([p[0], p[1] - 1, p[2]]); return !!q && q[0] >= 0 && q[1] >= 0 && q[0] < W && q[1] < H && !!cielVu[Math.floor(q[1]) * W + Math.floor(q[0])]; }), p => vue.pixel([p[0], p[1] - 1, p[2]])?.[0] ?? null, boutsVus(e, els).map(x => x / 1000 * W)));
    toits.push({ id: e.id, n, centre: r.centre, points: c, rampe, vu: rampe === 0 ? convexe3(utiles, n) : null }); ajoute({ id: e.id, type: 'toit', pan: { points: c, epaisseur: .07 }, pieces: [{ couleur: rgb(e.couleur), rugosite: .5, triangles: pan(c, .07) }] });
  }

  // Un versant seul dont l'autre côté serait invisible d'ici : le toit a deux pans, le second est déduit par symétrie autour du faîte.
  const bati = new Map(), corps = sauf => { if (!bati.has(sauf)) { const b = new Uint8Array(W * H); for (const e of els) if (e.id !== sauf && BATI.has(e.type) && inventaire.masques[e.id]) { const m = decompresser(inventaire.masques[e.id]); for (let i = 0; i < b.length; i++) if (m[i]) b[i] = 1; } bati.set(sauf, b); } return bati.get(sauf); };
  const porteurs = new Map(); for (const t of toits.slice()) {
    const k = t.rampe; if (k === null) continue; const l = 2 - k, haut = Math.max(...t.points.map(p => p[1])), bas = Math.min(...t.points.map(p => p[1])), faite = t.points.find(p => p[1] === haut)[k], s = Math.sign(t.n[k]), pente = Math.abs(t.n[k] / t.n[1]), w = t.points.map(p => p[l]), [c, d] = [Math.min(...w), Math.max(...w)], demi = (haut - bas) / pente;
    t.pignon = { axe: l, faite, haut, pente, demi, z0: c, z1: d };
    if (toits.some(o => o !== t && o.rampe === k && Math.sign(o.n[k]) === -s && Math.abs(Math.max(...o.points.map(p => p[1])) - haut) < .8)) continue;
    const cache = -s * t.n[1] * pente * (0 - faite) + t.n[1] * (1 - haut) < 0; if (!cache) continue;
    const q = (v, y, w) => { const p = [0, y, 0]; p[k] = v; p[l] = w; return p; }, g = [q(faite, haut, c), q(faite - s * demi, bas, c), q(faite - s * demi, bas, d), q(faite, haut, d)], o = objets.find(o => o.id === t.id);
    const za0 = Math.abs(c) < Math.abs(d) ? c : d; if (k === 0 && adosse([q(faite, haut - 1, za0), q(faite - s * demi, bas - 1, za0)].map(p => vue.pixel(p)), corps(t.id), W, H)) { delete t.pignon; t.rampe = null; if (t.vu) { t.points = t.vu; o.pan.points = t.vu; o.pieces[0].triangles = pan(t.vu, .07); } continue; } const bout = vue.pixel(q(faite + s * demi, bas - 1, za0)), sols = [...niveaux.values()].filter(y => y < .95), sommet = els.find(e => e.id === t.id)?.contour?.reduce((a, b) => b[1] < a[1] ? b : a);
    const cadre = bout && sommet ? portique({ poteaux: els.filter(e => e.type === 'poteau'), pointe: sommet, bas: [bout[0] / W * 1000, bout[1] / H * 1000], l, k, profondeur: za0, rayon: (u, v) => vue.rayon(u / 1000 * W, v / 1000 * H), pied: e => sols.map(y => percer(vue, [(e.boite[0] + e.boite[2]) / 2000 * W, e.boite[3] / 1000 * H], 1, y)).filter(Boolean).sort((a, b) => Math.abs(a[l] - za0) - Math.abs(b[l] - za0))[0] }) : null;
    if (cadre) {
      const { F, T, za, cotes } = cadre, maison = els.filter(e => e.type === 'maison' && e.contour).sort((a, b) => b.aire - a.aire)[0], px = c => c.map(p => [p[0] / 1000 * W, p[1] / 1000 * H]);
      // Chaque rive a sa pente, lue sur la photo : celle du pan vu dans son contour, celle de l'autre dans le contour de la maison.
      const penteVue = (contour, cote) => { const b = contour && boutDeRive(px(contour), px([sommet])[0], Math.sign(vue.pixel(q(cote, T - pente * Math.abs(cote - F) - 1, za))?.[0] - sommet[0] / 1000 * W), W); if (!b) return pente; const r = vue.rayon(...b), t = za / r[l], v = (T - 1 - r[1] * t) / Math.abs(r[k] * t - F); return t > 0 && v > pente * .6 && v < pente * 1.6 && Math.abs(r[k] * t - F) > Math.abs(cote - F) * .5 ? v : pente; };
      const [iv, ic] = s > 0 ? [1, 0] : [0, 1], pv = penteVue(els.find(e => e.id === t.id)?.contour, cotes[iv]), pc = penteVue(maison?.contour, cotes[ic]), r = za / za0, [z0, z1] = [c, d].map(z => z === za0 ? za - Math.sign(za) * .06 : z * r), pan2 = (x, pente) => { const y = T - pente * Math.abs(x - F); return [q(F, T, z0), q(x, y, z0), q(x, y, z1), q(F, T, z1)]; };
      for (const id of cadre.ids) porteurs.set(id, t.id); t.points = pan2(cotes[iv], pv); g.splice(0, 4, ...pan2(cotes[ic], pc)); t.pignon = { ...t.pignon, pente: (pv + pc) / 2, faite: F, haut: T, demi: Math.max(F - cotes[0], cotes[1] - F), z0, z1 }; o.pan.points = t.points; o.pieces[0].triangles = pan(t.points, .07);
    }
    ajoute({ id: `revers-${t.id}`, type: 'toit', deduit: true, symetrique: t.id, pan: { points: g, epaisseur: .07 }, pieces: [{ ...o.pieces[0], triangles: pan(g, .07) }] });
  }

  // 3. Façades : cellules de la maison classées par leur normale, puis par position.
  const cache = new Set(els.filter(e => !['maison', 'mur', 'ciel', 'forêt'].includes(e.type)).flatMap(e => N.dans(e.id))), maison = new Set(els.filter(e => e.type === 'maison' || e.type === 'mur').flatMap(e => N.dans(e.id))), faces = { 0: [], 2: [] };
  for (const i of maison) { if (cache.has(i)) continue; const v = [i - 2, i + 2, i - 2 * w, i + 2 * w]; if (!v.every(j => maison.has(j) && !cache.has(j))) continue; const [a, b, c, d] = v.map(point), s = b.map((x, k) => x - a[k]), t = c.map((x, k) => x - d[k]), q = [s[1] * t[2] - s[2] * t[1], s[2] * t[0] - s[0] * t[2], s[0] * t[1] - s[1] * t[0]], L = Math.hypot(...q) || 1; if (Math.abs(q[1] / L) > .45) continue; const p = point(i), axe = Math.abs(q[0]) > Math.abs(q[2]) ? 0 : 2; faces[axe].push({ i, v: p[axe] }); }
  const plans = [];
  for (const axe of [0, 2]) { let l = faces[axe].slice(); while (l.length > 24) { const t = l.map(f => f.v).sort((a, b) => a - b); let m = 0, mieux = t[0]; for (const v of t.filter((_, i) => i % 4 === 0)) { const tol = Math.max(.12, Math.abs(v) * .04), n = t.filter(x => Math.abs(x - v) < tol).length; if (n > m) { m = n; mieux = v; } } if (m < 24) break; const tol = Math.max(.2, Math.abs(mieux) * .07), g = l.filter(f => Math.abs(f.v - mieux) < tol); plans.push({ axe, valeur: mediane(g.map(f => f.v)), cellules: g.map(f => f.i), n: g.length }); l = l.filter(f => Math.abs(f.v - mieux) >= tol); } }

  for (let i = plans.length - 1; i >= 0; i--) if (plans[i].axe === 0 && enfilade(plans[i].cellules.map(c => vue.rayon(...pixel(c))))) plans.splice(i, 1);

  // 4. Ouvertures : leur axe vient de leurs arêtes fuyantes, leur plan de la façade qui les entoure.
  const axeDe = (bits, e) => { const n = { 0: 0, 2: 0 }; for (const s of segments) { const m = [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2]; if (!bits[Math.min(H - 1, Math.floor(m[1])) * W + Math.min(W - 1, Math.floor(m[0]))]) continue; for (const axe of [0, 2]) { const k = axe === 0 ? 2 : 0, P = percer(vue, s.a, axe, axe === 0 ? Math.sign(vue.rayon(...m)[0]) * 4 : -5), Q = percer(vue, s.b, axe, axe === 0 ? Math.sign(vue.rayon(...m)[0]) * 4 : -5); if (P && Q && Math.abs(P[1] - Q[1]) < Math.abs(P[k] - Q[k]) * .06) n[axe] += s.longueur; } } return n; };
  // Des vitres voisines (une baie, un pignon vitré) forment un groupe et partagent un seul plan.
  // Une fenêtre et ses volets ouverts sont souvent vus aussi comme une seule grande fenêtre : la vitre est au milieu, les volets de chaque côté.
  const toutes = els.filter(e => e.famille === 'ouverture'), volets = voletsDe(toutes), vitreDe = new Map([...volets].map(([id, e]) => [e.id, toutes.find(o => o.id === id)])), ouvertures = sansDoubles(toutes.filter(e => !volets.has(e.id))), groupes = [];
  // Une vitre éclairée se juge sur sa part claire : ses croisillons et ses rideaux assombrissent sa teinte moyenne.
  const nuit = e => !!(photo && inventaire.masques[e.id] && vitreDeNuit(photo, inventaire.masques[e.id]));
  const allumee = e => { const q = photo && inventaire.masques[e.id] && !nuit(e) ? partClaire(photo, inventaire.masques[e.id]) : null; return q && q[0] > 135 && q[0] > q[2] * 1.45 ? q : null; };
  for (const e of ouvertures.slice().sort((a, b) => b.aire - a.aire)) {
    const [x0, y0, x1, y1] = e.boite, touche = o => { const [a, b, c, d] = o.boite, m = 16; return x0 < c + m && x1 > a - m && y0 < d + 2.2 * m && y1 > b - 2.2 * m; }, l = groupes.filter(g => g.some(touche)); const n = [e, ...l.flat()]; for (const g of l) groupes.splice(groupes.indexOf(g), 1); groupes.push(n);
  }
  for (const g of groupes) {
    const voix = { 0: 0, 2: 0 }, tour = new Set(), cel = new Set(g.flatMap(e => N.dans(e.id))); for (const e of g) { const v = axeDe(decompresser(inventaire.masques[e.id]), e); voix[0] += v[0]; voix[2] += v[2]; }
    for (const i of cel) for (const d of [-2, 2, -3, 3, -2 * w, 2 * w, -3 * w, 3 * w, -2 - 2 * w, 2 + 2 * w]) if (!cel.has(i + d) && maison.has(i + d)) tour.add(i + d);
    const P = [...tour].map(point), etend = k => centile(P.map(p => p[k]), .8) - centile(P.map(p => p[k]), .2), lu = voix[0] > voix[2] * 1.3 ? 0 : voix[2] > voix[0] * 1.3 ? 2 : P.length > 8 && etend(0) < etend(2) ? 0 : 2, axe = lu === 0 && enfilade([...cel].map(c => vue.rayon(...pixel(c)))) ? 2 : lu; if (P.length < 4) continue;
    const v = mediane(P.map(p => p[axe])), note = plans.filter(p => p.axe === axe).map(p => ({ p, n: p.cellules.filter(i => tour.has(i)).length * (Math.abs(p.valeur / v - 1) < .15 ? 1 : .3) })).sort((a, b) => b.n - a.n)[0]; let plan3 = note?.n >= Math.max(4, tour.size * .12) ? note.p : null;
    if (!plan3) plan3 = plans.filter(p => p.axe === axe && Math.abs(p.valeur / v - 1) < .1).sort((a, b) => b.n - a.n)[0]; // presque confondus : une seule façade, sinon le mur cacherait ses propres fenêtres
    if (!plan3) plans.push(plan3 = { axe, valeur: v, cellules: [], n: 0, deduit: true }); (plan3.ouvertures ??= []).push(...g);
  }

  // Un balcon coupe un même mur en deux sur la photo : ses deux moitiés, et leurs portes et fenêtres, sont à la même distance, celle de la plus éloignée.
  const forces = new Map(), dansMur = (m, e) => { const [a, b, c, d] = m.boite, x = (e.boite[0] + e.boite[2]) / 2, y = (e.boite[1] + e.boite[3]) / 2; return x > a && x < c && y > b && y < d; };
  for (const [haut, bas] of murSousBalcon(els)) {
    const p = [haut, bas].map(m => plans.find(p => p.ouvertures?.some(e => dansMur(m, e)))); if (!p[0] || !p[1] || p[0] === p[1] || p[0].axe !== p[1].axe) continue; const loin = Math.abs(p[0].valeur) > Math.abs(p[1].valeur) ? p[0] : p[1], pres = loin === p[0] ? p[1] : p[0]; if (loin.valeur / pres.valeur > 1.35 || loin.valeur * pres.valeur < 0) continue;
    for (const m of [haut, bas]) { const l = pres.ouvertures.filter(e => dansMur(m, e)); pres.ouvertures = pres.ouvertures.filter(e => !l.includes(e)); loin.ouvertures.push(...l); for (const i of N.dans(m.id)) forces.set(i, loin); } loin.uni = true;
    for (const q of plans) if (q !== loin) q.cellules = q.cellules.filter(i => !forces.has(i));
  }

  // Des ouvertures percées dans un même mur sont sur le même plan : celle que le relief lit un peu en retrait rejoint la façade de ses voisines.
  for (const m of els.filter(e => e.type === 'mur' && e.aire > .8)) {
    const l = plans.map(p => ({ p, o: (p.ouvertures ?? []).filter(e => dansMur(m, e)) })).filter(x => x.o.length).sort((a, b) => b.o.length - a.o.length || b.p.n - a.p.n), { p } = l[0] ?? {}; if (l.length < 2 || l[0].o.length < 2) continue;
    for (const { p: q, o } of l.slice(1)) if (q.axe === p.axe && o.length < l[0].o.length && Math.abs(Math.log(q.valeur / p.valeur)) < .25 && q.valeur * p.valeur > 0) { q.ouvertures = q.ouvertures.filter(e => !o.includes(e)); p.ouvertures.push(...o); }
  }

  // Un garde-corps vu devant une baie reste devant elle : la façade ne s'avance pas au-delà de lui.
  const devantures = p => els.filter(e => e.type === 'garde-corps' && p.ouvertures.some(o => Math.min(e.boite[2], o.boite[2]) - Math.max(e.boite[0], o.boite[0]) > 20 && Math.min(e.boite[3], o.boite[3]) - Math.max(e.boite[1], o.boite[1]) > 5)).map(e => { const P = N.points(e.id); return P.length > 8 ? centile(P.map(q => q[p.axe]), .9) - .1 : Infinity; }).filter(v => v < 0); // ses barreaux laissent voir le fond : seuls ses points les plus proches sont à lui
  // Une baie de pignon est centrée sous le faîte. Le relief la lit souvent trop loin, à travers la vitre : la distance qui la recentre est la bonne.
  for (const p of plans) { const g = p.ouvertures?.length ? toits.map(t => t.pignon).find(g => g && g.axe === p.axe && p.valeur > g.z0 - .5 && p.valeur < g.z1 + .6) : null; if (!g) continue; const k = 2 - p.axe, u = p.ouvertures.flatMap(e => { const f = formeOuverture(deprojeter(vue, e.contour, p.axe, p.valeur, W, H), p.axe); return [f.a, f.b]; }), a = Math.min(...u), b = Math.max(...u), r = g.faite / ((a + b) / 2); if (k === 0 && b - a > g.demi * 1.2 && Math.abs(r - 1) < .22 && p.valeur * r < g.z1 + .05) p.valeur = Math.min(p.valeur * r, Math.max(p.valeur, Math.min(...devantures(p)))); }
  // Chaque point de la maison rejoint la façade qui passe à sa distance ; derrière un objet, la première façade plus loin que lui.
  // Une façade couvre ainsi ce que cachent plantes, poteaux et guirlandes, au lieu de s'arrêter autour.
  const etendues = plans.map(p => { const k = p.axe === 0 ? 2 : 0, u = [...p.cellules.map(i => percer(vue, pixel(i), p.axe, p.valeur)).filter(Boolean).map(r => r[k]), ...(p.ouvertures ?? []).flatMap(e => deprojeter(vue, e.contour, p.axe, p.valeur, W, H).map(r => r[k]))]; return u.length ? [centile(u, .02) - .25, centile(u, .98) + .25] : null; });
  const pleins = new Set(els.filter(e => ['toit', 'ciel', ...PLATS].includes(e.type)).flatMap(e => N.dans(e.id))), vitres = new Set(ouvertures.flatMap(e => N.dans(e.id))), siennes = plans.map(() => []);
  for (const i of new Set([...maison, ...vitres])) {
    if (pleins.has(i) || vitres.has(i)) continue; if (forces.has(i)) { siennes[plans.indexOf(forces.get(i))].push(i); continue; } const devant = cache.has(i) && !vitres.has(i), D = N.distance(i), r = vue.rayon(...pixel(i)), DD = D * Math.hypot(r[0], r[2]); let b = null;
    plans.forEach((p, j) => { if (!etendues[j]) return; const q = percer(vue, pixel(i), p.axe, p.valeur); if (!q) return; const k = p.axe === 0 ? 2 : 0; if (q[k] < etendues[j][0] || q[k] > etendues[j][1] || q[1] < socle - .1) return; const d = Math.hypot(q[0], q[2]), e = Math.log(d / DD); if (devant ? e < -.05 : Math.abs(e) > .22) return; if (!b || Math.abs(e) < b.e) b = { j, e: Math.abs(e) }; });
    if (b) siennes[b.j].push(i);
  }
  plans.forEach((p, j) => { p.teinte = p.cellules; p.cellules = [...new Set([...p.cellules, ...siennes[j]])]; });

  // Ce que la photo montre dans une vitre : ses carreaux et leur lumière, la teinte de son cadre. barres : celles d'une grande baie, déjà dessinées à part.
  function habits(e, f, p, barres = null) {
    const masque = photo && inventaire.masques[e.id]; if (!masque) return {};
    const u = f.contour.map(c => c[0]), y = f.contour.map(c => c[1]), forme = { contour: f.contour, a: Math.min(...u), b: Math.max(...u), bas: Math.min(...y), haut: Math.max(...y) }, commun = { forme, axe: p.axe, valeur: p.valeur, vue, W, H }, bits = decompresser(masque);
    const traits = barres ? axesDe(barres) : petitsBois({ photo, segments, bits, ...commun }), carreaux = lireCarreaux({ photo, bits, ...commun, ...traits, dessinees: !!barres }), cadre = teinteCadre({ photo, ...commun });
    // Devant le verre opaque et derrière les barres : ce qu'on voit dedans, en petits volumes à part, qu'on peut déplacer ou retirer.
    if (!nuit(e) && (allumee(e) || rgb(e.couleur).reduce((s, v) => s + v) > 210)) {
      const { lampes, meubles } = lireDedans({ photo, bits, ...commun }), dev = p.valeur + .04 * (p.axe === 2 ? 1 : -Math.sign(p.valeur)), poser = (nom, type, contour, couleur, retrait, plus) => ajoute({ id: `${e.id}-${nom}`, type, deduit: true, plan: { axe: p.axe, valeur: p.valeur }, pieces: [{ couleur, rugosite: .9, ...plus, triangles: surMur(prisme(contour, .004), p.axe, dev + retrait * (p.axe === 2 ? 1 : -Math.sign(p.valeur))) }] });
      lampes.forEach((l, i) => poser(`lampe-${i + 1}`, 'lampe d’intérieur', Array.from({ length: 8 }, (_, k) => [l.u + l.rayon * Math.cos(k * Math.PI / 4), l.y + l.rayon * Math.sin(k * Math.PI / 4)]), l.couleur, .012, { emission: .35 }));
      meubles.forEach((q, i) => { const d = Math.min(.04, (q.u1 - q.u0) * .2, (q.y1 - q.y0) * .4); poser(`meuble-${i + 1}`, 'meuble derrière la vitre', [[q.u0, q.y0], [q.u1, q.y0], [q.u1, q.y1 - d], [q.u1 - d, q.y1], [q.u0 + d, q.y1], [q.u0, q.y1 - d]], q.couleur, .009); });
    }
    return { ...(carreaux ? { carreaux } : {}), ...(cadre ? { cadre } : {}), ...(nuit(e) ? { bois: [traits?.montants?.length ?? 0, traits?.traverses?.length ?? 0] } : {}) };
  }
  // 5. Murs et ouvertures en objets.
  plans.sort((a, b) => b.n - a.n).forEach((p, j) => {
    if (parLOeil(p)) return; // vu par la tranche : ni mur ni fenêtres
    const k = p.axe === 0 ? 2 : 0, cadres = [];
    for (const e of p.ouvertures ?? []) { let f = formeOuverture(deprojeter(vue, e.type === 'porte' ? contourVu(e, inventaire.masques[e.id]) : e.contour, p.axe, p.valeur, W, H), p.axe); if (e.type === 'porte') f = redresserPorte(f); // une porte coupée en deux par sa couronne est vue en entier if (!(f.b - f.a > .02) || !(f.haut - f.bas > .02) || f.b - f.a > 12) continue; if (derriereVitre(e, p.ouvertures)) continue;
      // Un garde-corps cache le bas d'une baie : elle descend jusqu'au plancher qui le porte.
      const sol = e.type === 'porte' ? null : basCache(e, f, els, [...niveaux.values()]); if (sol !== null) { for (const c of f.contour) if (c[1] <= f.bas + 1e-6) c[1] = sol; f.bas = sol; }
      const enfant = (p.ouvertures ?? []).some(o => o.id === e.parent), ep = Math.min(.045, (f.b - f.a) * .1, (f.haut - f.bas) * .1), porte = e.type === 'porte', av = p.valeur + .04 * (p.axe === 2 ? 1 : -Math.sign(p.valeur)); cadres.push(f);
      // La grande fenêtre place le mur ; la vitre et ses deux volets sont dessinés dedans.
      const v = vitreDe.get(e.id), g = v && formeOuverture(deprojeter(vue, v.contour, p.axe, p.valeur, W, H), p.axe); if (g && g.a > f.a && g.b < f.b && g.haut - g.bas > .02) {
        const m = photo ? inventaire.masques[e.id] : null, c = m ? teinteHors(photo, m, v.boite) : null, b = Math.min(.045, (g.b - g.a) * .1), cadre = fenetre(g.contour, { cadre: b, profondeur: E }), feu = allumee(v), dev = av + .015 * (p.axe === 2 ? 1 : -Math.sign(p.valeur));
        ajoute({ id: v.id, type: v.type, plan: { axe: p.axe, valeur: p.valeur }, baie: { contour: g.contour, axe: p.axe, valeur: av, ...(feu ? { allumee: feu } : {}), ...(nuit(v) ? { nuit: true } : {}), ...habits(v, g, p) }, pieces: [{ couleur: c ?? [30, 30, 33], rugosite: .6, triangles: surMur(cadre.cadre, p.axe, av) }, { couleur: rgb(v.couleur), rugosite: .1, emission: .55, triangles: surMur(prisme(g.contour, .012), p.axe, av) }] });
        ajoute({ id: e.id, type: 'volet', plan: { axe: p.axe, valeur: p.valeur }, pieces: [{ couleur: c ?? rgb(e.couleur), rugosite: .8, triangles: surMur([[f.a, g.a], [g.b, f.b]].flatMap(([x, y]) => prisme([[x, g.bas], [y, g.bas], [y, g.haut], [x, g.haut]], .035)), p.axe, dev) }] }); continue;
      }
      // Les vitres d'une grande baie n'en font pas d'autres par-dessus : elles disent où passent ses barres.
      const vitresDe = id => (p.ouvertures ?? []).filter(o => o.parent === id && o.type !== 'porte'), vitres = porte ? [] : vitresDe(e.id).map(o => formeOuverture(deprojeter(vue, o.contour, p.axe, p.valeur, W, H), p.axe)).filter(o => o.b - o.a > .02 && o.haut - o.bas > .02), grille = vitres.length > 1; if (enfant && !porte && vitresDe(e.parent).length > 1) continue;
      // Sous un pignon, une vitre suit la pente : coupée au faîte en deux trapèzes quand elle le traverse.
      const pg = porte ? null : toits.map(t => t.pignon).find(g => g && g.axe === p.axe && p.valeur > g.z0 - .3 && p.valeur < g.z1 + .6 && sousPignon(g, f)), sous = x => pg.haut - .1 - pg.pente * Math.abs(x - pg.faite); let formes = [f.contour];
      if (pg && f.contour.some(([x, y]) => y > sous(x))) { const [a, b] = [Math.max(f.a, pg.faite - pg.demi), Math.min(f.b, pg.faite + pg.demi)], bords = a < pg.faite - .05 && b > pg.faite + .05 ? [[a, pg.faite], [pg.faite, b]] : [[a, b]]; formes = bords.map(([g, d]) => [[g, f.bas], [d, f.bas], [d, Math.min(f.haut + (bords.length > 1 ? .3 : 0), sous(d))], [g, Math.min(f.haut + (bords.length > 1 ? .3 : 0), sous(g))]]).filter(c => c[1][0] - c[0][0] > .03 && c[2][1] - f.bas > .03 && c[3][1] - f.bas > .03); f.contour = formes[0] ? enveloppe(formes.flat()) : f.contour; }
      // Une porte dont une zone est éclairée reçoit un vitrage émissif sur cette zone seulement ; le reste du vantail reste du bois.
      const lueur = porte && photo && inventaire.masques[e.id] ? zoneLumineuse(photo, inventaire.masques[e.id]) : null, vitreLueur = lueur ? formeOuverture(deprojeter(vue, [[lueur.boite[0], lueur.boite[1]], [lueur.boite[2], lueur.boite[1]], [lueur.boite[2], lueur.boite[3]], [lueur.boite[0], lueur.boite[3]]], p.axe, p.valeur, W, H), p.axe) : null;
      const vitreVue = vitreLueur && vitreLueur.b - vitreLueur.a > .02 && vitreLueur.haut - vitreLueur.bas > .02 ? vitreLueur : null;
      for (const [n, forme] of formes.entries()) { const barres =!porte && !grille && formes.length === 1 && inventaire.masques[e.id] ? petitsBois({ photo, segments, forme: f, axe: p.axe, valeur: p.valeur, vue, bits: decompresser(inventaire.masques[e.id]), W, H }) : {}; const g = fenetre(forme, { cadre: ep, profondeur: E, ...barres }); ajoute({ id: n ? `${e.id}-${n + 1}` : e.id, type: e.type, plan: { axe: p.axe, valeur: p.valeur }, baie: { contour: forme, axe: p.axe, valeur: av, ...(grille ? { grille } : {}), ...(!porte && allumee(e) ? { allumee: allumee(e) } : {}), ...(!porte && nuit(e) ? { nuit: true } : {}), ...(porte ? {} : habits(e, { ...f, contour: forme }, p, grille ? quadrillage(f, vitres) : null)) }, ...(enfant ? { parent: e.parent } : {}), pieces: [{ couleur: porte ? rgb(e.couleur) : [30, 30, 33], rugosite: .5, triangles: surMur(g.cadre, p.axe, av) }, { couleur: rgb(e.couleur), rugosite: porte ? .6 : .1, emission: porte ? 0 : .55, triangles: surMur(prisme(forme, .012), p.axe, av) }, ...(vitreVue ? [{ couleur: lueur.couleur, rugosite: .1, emission: .55, triangles: surMur(prisme(vitreVue.contour, .02), p.axe, av) }] : [])] }); }
      if (grille) { const masque = inventaire.masques[e.id], t = quadrillage(f, vitres, masque ? petitsBois({ photo, segments, forme: f, axe: p.axe, valeur: p.valeur, vue, bits: decompresser(masque), W, H }) : {}).flatMap(([u0, u1, v0, v1]) => formes.flatMap(forme => { const c = couper(couper(forme, 0, u0, u1), 1, v0, v1); return c.length > 2 ? prisme(c, E * .7) : []; })); if (t.length) ajoute({ id: `${e.id}-barres`, type: 'barres de fenêtre', deduit: true, plan: { axe: p.axe, valeur: p.valeur }, pieces: [{ couleur: [30, 30, 33], rugosite: .5, triangles: surMur(t, p.axe, av + .02 * (p.axe === 2 ? 1 : -Math.sign(p.valeur))) }] }); } }
    // Un mur par morceau visible : deux morceaux séparés par un renfoncement ne se rejoignent pas.
    const libre = new Set(p.cellules), morceaux = []; while (libre.size) { const d = [libre.values().next().value], m = []; libre.delete(d[0]); while (d.length) { const i = d.pop(); m.push(i); for (const a of [1, 2, 3]) for (const j of [i - a, i + a, i - a * w, i + a * w]) if (libre.delete(j)) d.push(j); } if (m.length >= 14) morceaux.push({ cel: m, cadres: [] }); }
    for (const f of cadres) { const c = [(f.a + f.b) / 2, (f.bas + f.haut) / 2], dist = m => Math.min(...m.cel.map(i => { const r = percer(vue, pixel(i), p.axe, p.valeur); return r ? Math.hypot(Math.max(0, f.a - r[k], r[k] - f.b), Math.max(0, f.bas - r[1], r[1] - f.haut)) : 99; })), t = morceaux.map(m => ({ m, d: dist(m) })).sort((a, b) => a.d - b.d)[0]; const v = morceaux.find(m => m.cadres.some(o => Math.hypot(Math.max(0, f.a - o.b, o.a - f.b), Math.max(0, f.bas - o.haut, o.bas - f.haut)) < .45)); if (v) v.cadres.push(f); else if (t && t.d < .35) t.m.cadres.push(f); else morceaux.push({ cel: [], cadres: [f] }); void c; }
    // Le mur coupé par un balcon est d'un seul tenant derrière lui.
    if (p.uni) { const l = morceaux.filter(m => m.cadres.length || m.cel.some(i => forces.get(i) === p)); if (l.length > 1) { for (const m of l) morceaux.splice(morceaux.indexOf(m), 1); morceaux.push({ cel: l.flatMap(m => m.cel), cadres: l.flatMap(m => m.cadres) }); } }
    // Une tranche de façade plus fine que la main, sans fenêtre, est un bord mal lu : la façade voisine la couvre.
    for (let i = morceaux.length - 1; i >= 0; i--) { const m = morceaux[i]; if (m.cadres.length || m.cel.length >= 40) continue; const q = m.cel.map(i => percer(vue, pixel(i), p.axe, p.valeur)).filter(Boolean), l = Math.max(...q.map(r => r[k])) - Math.min(...q.map(r => r[k])); if (l < .3) morceaux.splice(i, 1); }
    // Un mur ne cache jamais une ouverture vue sur la photo : on regarde où tombe chaque ouverture des autres façades.
    const masquees = forme => plans.some(o => o !== p && (o.ouvertures ?? []).some(e => { let n = 0; const [x0, y0, x1, y1] = e.boite; for (const a of [.2, .5, .8]) for (const b of [.2, .5, .8]) { const px = [(x0 + (x1 - x0) * a) / 1000 * W, (y0 + (y1 - y0) * b) / 1000 * H], r = percer(vue, px, p.axe, p.valeur), d = percer(vue, px, o.axe, o.valeur); if (r && d && Math.hypot(...r.map((v, i) => i === 1 ? v - 1 : v)) < Math.hypot(...d.map((v, i) => i === 1 ? v - 1 : v)) - .03 && dedansConvexe(forme, [r[k], r[1]])) n++; } return n >= 1; }));
    const vues = new Set(p.teinte), liste = morceaux.flatMap(m => { const c = l => enveloppe(l.map(i => percer(vue, pixel(i), p.axe, p.valeur)).filter(Boolean).map(r => [r[k], r[1]])); if (m.cadres.length || m.cel.length < 3 || !masquees(c(m.cel))) return [m]; const g = m.cel.filter(i => vues.has(i)); return g.length >= 14 && !masquees(c(g)) ? [{ ...m, cel: g }] : []; });
    for (const [n, m] of liste.entries()) {
      const q = [...m.cel.map(i => percer(vue, pixel(i), p.axe, p.valeur)).filter(Boolean).map(r => [r[k], r[1]]), ...m.cadres.flatMap(f => { const e = .05; return f.contour.map(([x, y], i) => [x + (x < (f.a + f.b) / 2 ? -e : e), y + (y < (f.bas + f.haut) / 2 ? -e : e)]); })]; if (q.length < 4) continue;
      // Un mur de côté s'arrête au coin de la façade vitrée qu'il rejoint : ce qui dépasse devant est le débord du toit.
      if (p.axe === 0 && !m.cadres.length) { const r = jusquAuCoin(q, p.valeur, plans.filter(o => o !== p && o.axe === 2 && o.ouvertures?.length).map(o => { const u = o.ouvertures.flatMap(e => deprojeter(vue, e.contour, 2, o.valeur, W, H).map(r => r[0])); return { valeur: o.valeur, etendue: [centile(u, .02), centile(u, .98)] }; })); q.splice(0, q.length, ...r); }
      const pg = m.cadres.length ? toits.map(t => t.pignon).find(g => g && g.axe === p.axe && p.valeur > g.z0 - .3 && p.valeur < g.z1 + .6 && m.cadres.some(f => f.b > g.faite - g.demi && f.a < g.faite + g.demi)) : null; if (pg) { const y = x => pg.haut - .04 - pg.pente * Math.abs(x - pg.faite), b = Math.max(pg.demi * .88, ...m.cadres.flatMap(f => [Math.abs(f.a - pg.faite), Math.abs(f.b - pg.faite)]).filter(v => v < pg.demi * 1.3)); q.splice(0, q.length, ...m.cadres.flatMap(f => f.contour.filter(([x, h]) => h < y(x))), [pg.faite, pg.haut - .04], [pg.faite - b, y(pg.faite - b)], [pg.faite + b, y(pg.faite + b)], [pg.faite - b, socle], [pg.faite + b, socle]); }
      const c = enveloppe(q), bas = Math.min(...c.map(x => x[1])), pres = c.filter(x => x[1] < bas + .25), g = Math.min(...pres.map(x => x[0])), d = Math.max(...pres.map(x => x[0])), fond = bas < socle + .6 ? (bas < socle - jeu ? 0 : socle) : bas, long = enveloppe([...c, ...(fond < bas ? [[g, fond], [d, fond]] : [])]), large = fond < socle + .1 ? enveloppe([...c, [Math.min(...c.map(x => x[0])), fond], [Math.max(...c.map(x => x[0])), fond]]) : long, brut = !masquees(large) ? large : (fond < socle + .1 ? murDroit(c, { fond, pied: [g, d], bas: m.cel.map(i => percer(vue, pixel(i), p.axe, p.valeur)).filter(Boolean).map(r => [r[k], r[1]]) }, masquees) : null) ?? (masquees(long) ? c : long), bx = [0, 1].map(i => [Math.min(...brut.map(p => p[i])), Math.max(...brut.map(p => p[i]))]), droit = [[bx[0][0], bx[1][0]], [bx[0][1], bx[1][0]], [bx[0][1], bx[1][1]], [bx[0][0], bx[1][1]]];
      // Un mur est droit : si le morceau remplit presque son rectangle, ses coins rognés viennent de ce qui le cachait.
      const plein = !pg && aireDe(brut) > .68 * aireDe(droit) && !masquees(droit) ? droit : brut, forme = pg ? plein : sousToit(plein, p, toits, { vues: m.cel.filter(i => vues.has(i)).map(i => percer(vue, pixel(i), p.axe, p.valeur)).filter(Boolean).map(r => [r[k], r[1]]), plancher: Math.max(-1e9, ...m.cadres.flatMap(f => f.contour.map(q => q[1]))) - .15 }); if (!m.cadres.length && Math.min(bx[0][1] - bx[0][0], bx[1][1] - bx[1][0]) < .32) continue; const mur = els.filter(e => e.type === 'mur')[0] ?? els.find(e => e.type === 'maison');
      const t = couleurDe(m.cel.filter(i => vues.has(i))) ?? rgb(mur?.couleur ?? '#8a6a4a'); ajoute({ id: `facade-${j + 1}${n ? `-${n + 1}` : ''}`, type: 'mur', deduit: true, ...(pg ? { pignon: true } : {}), ...(m.cadres.length ? { ouvert: true } : {}), plan: { axe: p.axe, valeur: p.valeur }, panneau: { axe: p.axe, valeur: p.valeur, contour: forme, epaisseur: E }, pieces: [{ couleur: t, rugosite: .8, triangles: surMur(prisme(forme, E), p.axe, p.valeur + (p.axe === 2 ? -1 : Math.sign(p.valeur)) * E / 2) }] });
    }
  });
  decoller(objets);
  // Éclats : un petit pan sans ouverture (moins de 3 % des murs), ou caché dans le plan d'un pignon déjà fermé, est une erreur de lecture.
  const murs = objets.filter(o => o.panneau), surface = o => aireDe(o.panneau.contour), total = murs.reduce((s, o) => s + surface(o), 0), pignons = murs.filter(o => o.pignon);
  for (const o of murs) if (!o.pignon && !o.ouvert && (surface(o) < total * .03 || pignons.some(p => { const [q, v] = [p, o].map(x => { const u = x.panneau.contour.map(c => c[0]); return [Math.min(...u), Math.max(...u)]; }); return p.panneau.axe === o.panneau.axe && Math.abs(p.panneau.valeur / o.panneau.valeur - 1) < .08 && (v[0] + v[1]) / 2 > q[0] && (v[0] + v[1]) / 2 < q[1]; }))) objets.splice(objets.indexOf(o), 1);
  // Un mur plein ne cache pas ce que la photo montre plus loin que lui : là où elle voit à travers, c'est un porche ouvert.
  for (const o of murs) { if (o.ouvert || o.pignon || !objets.includes(o)) continue; const { axe, valeur, contour } = o.panneau, k = axe === 0 ? 2 : 0; let n = 0, loin = 0; for (let i = 0; i < N.w * N.h; i++) { const r = percer(vue, pixel(i), axe, valeur); if (!r || !dedansConvexe(contour, [r[k], r[1]])) continue; const D = N.distance(i), q = vue.rayon(...pixel(i)); if (!(D > 0)) continue; n++; if (Math.hypot(q[0], q[2]) * D > 1.08 * Math.hypot(r[0], r[2])) loin++; } if (n > 40 && loin / n > .4) objets.splice(objets.indexOf(o), 1); }
  // Un bas de mur d'une autre matière (la pierre sous le bois d'un chalet) est un mur à part, plaqué sur la façade qu'il porte.
  for (const e of els.filter(e => e.type === 'mur' && inventaire.masques[e.id] && !objets.some(o => o.id === e.id))) {
    let mieux = null; for (const o of objets.filter(o => o.panneau && !o.bas && !objets.some(b => b.bas === o.id))) { const { axe, valeur, contour } = o.panneau, k = 2 - axe, P = []; dansMasque(inventaire.masques[e.id], 7, (x, y) => { const r = percer(vue, [x + .5, y + .5], axe, valeur); if (r) P.push([r[k], r[1]]); }); if (P.length < 60) continue; const q = P.filter(p => dedansConvexe(contour, p)); if (q.length > P.length * .6 && (!mieux || q.length > mieux.q.length)) mieux = { o, q }; }
    const niveau = mieux && hautDuBas(mieux.o.panneau.contour, mieux.q); if (!niveau) continue; const { axe, valeur, contour, epaisseur } = mieux.o.panneau, k = 2 - axe, dessus = photo ? teinteCellules(photo, [...maison].map(i => [i, percer(vue, pixel(i), axe, valeur)]).filter(([i, r]) => r && !cache.has(i) && r[1] > niveau + .08 && dedansConvexe(contour, [r[k], r[1]])).map(([i]) => pixel(i))) : null, teinte = rgb(e.couleur);
    if (!dessus || Math.hypot(...dessus.map((v, i) => v - teinte[i])) < 14) continue; const c = couper(contour, 1, -99, niveau); if (c.length < 3) continue; const v = valeur + .02 * (axe === 2 ? 1 : -Math.sign(valeur));
    ajoute({ id: e.id, type: 'mur', bas: mieux.o.id, ouvert: true, plan: { axe, valeur: v }, panneau: { axe, valeur: v, contour: c, epaisseur }, pieces: [{ couleur: teinte, rugosite: .9, triangles: surMur(prisme(c, epaisseur), axe, v + (axe === 2 ? -1 : Math.sign(v)) * epaisseur / 2) }] });
  }
  // La teinte d'un mur est relue là où il se voit : sur la maison, hors des autres éléments, et devant tous les autres murs. Les cases
  // qui ont servi à trouver son plan sont peu nombreuses et mêlent poteaux, lampes et boiseries d'un autre mur.
  const panneaux = objets.filter(o => o.panneau), vus = panneaux.map(() => []);
  if (photo) for (const i of maison) { if (cache.has(i)) continue; const q = pixel(i), k = devantQui(vue, q, panneaux.map(o => o.panneau)); if (k >= 0) vus[k].push(q); }
  panneaux.forEach((o, k) => { if (vus[k].length >= 30) o.pieces[0].couleur = teinteCellules(photo, vus[k], 0); });
  function couleurDe(cellules) { return photo ? teinteCellules(photo, cellules.map(pixel)) : null; }
  // Une grande baie écartée au profit de ses vitres est déjà construite : elle ne redevient pas un meuble posé devant la façade.
  const ecartees = els.filter(e => e.famille === 'ouverture' && !ouvertures.includes(e) && !objets.some(o => o.id === e.id)).map(e => e.id);
  return { objets, porteurs, niveaux, ecartees, toits, plans, socle, etendue: [[-40, 40], null, [-60, 0]], haut: 3 };
}
const aireDe = c => Math.abs(c.reduce((s, [x, y], i) => { const [u, v] = c[(i + 1) % c.length]; return s + (x * v - u * y) / 2; }, 0));
// Indice du panneau { axe, valeur, contour } que le regard rencontre en premier à ce pixel, ou −1.
export function devantQui(vue, pixel, panneaux) {
  let k = -1, loin = 1e9; panneaux.forEach(({ axe, valeur, contour }, i) => { const r = percer(vue, pixel, axe, valeur); if (!r || !dedansConvexe(contour, [r[2 - axe], r[1]])) return; const d = Math.hypot(r[0], r[1] - 1, r[2]); if (d < loin) { loin = d; k = i; } }); return k;
}
function dedansConvexe(c, [x, y]) { let s = 0; for (let i = 0; i < c.length; i++) { const a = c[i], b = c[(i + 1) % c.length], v = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]); if (Math.abs(v) < 1e-9) continue; if (s && Math.sign(v) !== s) return false; s = Math.sign(v); } return c.length > 2; }
function convexe3(points, n) { const u = Math.abs(n[1]) > .99 ? [1, 0, 0] : (() => { const v = [n[2], 0, -n[0]], L = Math.hypot(...v); return v.map(x => x / L); })(), v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]], o = points[0], f = p => [u, v].map(a => a.reduce((s, x, k) => s + x * (p[k] - o[k]), 0)); return enveloppe(points.map(f)).map(([a, b]) => o.map((x, k) => x + u[k] * a + v[k] * b)); }
function recouvre(a, b) { const c = l => [0, 1].map(k => [Math.min(...l.map(p => p[k])), Math.max(...l.map(p => p[k]))]), [p, q] = [c(a), c(b)], s = [0, 1].map(k => Math.max(0, Math.min(p[k][1], q[k][1]) - Math.max(p[k][0], q[k][0]))); return s[0] * s[1] / Math.max(1e-6, (q[0][1] - q[0][0]) * (q[1][1] - q[1][0])); }
// Un mur qui file droit devant l'appareil serait vu par la tranche : la photo ne peut pas en montrer la face.
// Ce qu'on lui attribuait est le fond de la rue. rayons : [x, y, z] vers les points qu'il devrait couvrir, dans le repère du bâti.
export function enfilade(rayons, limite = .06) { const s = rayons.map(r => Math.abs(r[0]) / Math.hypot(r[0], r[2])).sort((a, b) => a - b); return s.length > 0 && s[s.length >> 1] < limite; }

// La teinte d'une façade est celle de ses parties éclairées : la médiane de sa moitié la plus claire. Une médiane sur toute la surface
// mêle l'ombre de l'avant-toit et des coins, et la façade sort plus sombre que sur la photo.
export function teinteCellules(photo, pixels, part = .5) {
  if (!pixels.length) return null;
  const lum = c => .3 * c[0] + .59 * c[1] + .11 * c[2], tous = pixels.map(([u, v]) => { const i = 3 * (Math.floor(v) * photo.width + Math.floor(u)); return [photo.data[i], photo.data[i + 1], photo.data[i + 2]]; }).sort((a, b) => lum(a) - lum(b)), claires = tous.slice(Math.floor(tous.length * part));
  return [0, 1, 2].map(k => mediane(claires.map(c => c[k])));
}

// Un plancher reste entre les deux rayons qui bordent son masque (contour en [x, −z]) ; un côté coupé par le cadre n'est pas borné.
export function entreRayons(contour, vue, [x0, y0, x1, y1], W, H) {
  const v = (y0 + y1) / 2000 * H, pente = u => { const r = vue.rayon(u / 1000 * W, v); return r[2] < -1e-3 ? r[0] / -r[2] : null; };
  for (const [k, sens] of [[x0 > 5 ? pente(x0 - 8) : null, 1], [x1 < 995 ? pente(x1 + 8) : null, -1]]) {
    if (k === null) continue; const f = ([x, d]) => sens * (x - k * d), r = [];
    contour.forEach((a, i) => { const b = contour[(i + 1) % contour.length], p = f(a), q = f(b); if (p >= 0) r.push(a); if (p * q < 0) r.push(a.map((c, j) => c + (b[j] - c) * p / (p - q))); }); contour = r; if (r.length < 3) return [];
  }
  return contour;
}

// Points [z, y] d'un mur de côté situé en x, limités aux façades de face ({ valeur: z, etendue: [x0, x1] }) dont un bout touche ce mur.
export function jusquAuCoin(points, x, facades) {
  for (const f of facades) { if (Math.min(...f.etendue.map(b => Math.abs(b - x))) > .35) continue; const r = points.filter(([z]) => z <= f.valeur + .02); if (r.length < points.length && r.length >= points.length * .5) points = r; }
  return points;
}

// Facteur d'éloignement d'un plancher (contour [x, −z], hauteur y) d'après l'escalier qui en descend vers l'œil : son pied est au sol,
// son sommet au bord du plancher, une marche avançant de 29 cm pour 17 cm de haut. 1 si rien ne le dit ou si l'écart est invraisemblable.
export function reculer(c, marches, vue, y, W, H) {
  const xs = c.map(p => p[0]), avant = Math.min(...c.map(p => p[1])), [g, d] = [Math.min(...xs), Math.max(...xs)], l = [];
  for (const m of marches) {
    const [x0, , x1, y1] = m.boite, pied = y1 < 990 && percer(vue, [(x0 + x1) / 2000 * W, y1 / 1000 * H], 1, 0); if (!pied || (m.hors_champ ?? []).includes('bas')) continue;
    const z = -pied[2]; if (Math.abs(z - avant) > Math.min(pied[0] - g, d - pied[0])) continue; // un escalier de côté ne dit rien du bord avant
    l.push((z + y * .29 / .17) / avant);
  }
  const k = mediane(l); return l.length && k > 1.03 && k < 1.5 ? k : 1;
}

// Deux planchers voisins au même niveau n'en font qu'un : le second ne dépasse pas le bord avant du premier. null s'il n'a pas de voisin.
export function suivre(c, y, voisins) {
  const avant = Math.min(...c.map(p => p[1])), l = voisins.filter(v => Math.abs(v.y - y) < .12).map(v => v.avant / avant).filter(k => k > .97 && k < 1.5); if (!l.length) return null;
  const k = Math.max(...l); return k > 1.03 ? k : 1;
}

// Paires de murs [haut, bas] que seul un balcon sépare : même largeur, l'un au-dessus de l'autre, le balcon ou son garde-corps entre les deux.
export function murSousBalcon(els) {
  const murs = els.filter(e => e.type === 'mur'), commun = (a, b) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]), r = [];
  for (const h of murs) for (const b of murs) { if (h === b || h.boite[3] > b.boite[1]) continue; const c = commun(h.boite, b.boite); if (c < .7 * Math.max(h.boite[2] - h.boite[0], b.boite[2] - b.boite[0])) continue;
    if (els.some(e => (e.type === 'balcon' || e.type === 'garde-corps') && commun(e.boite, h.boite) > .7 * c && e.boite[1] < b.boite[1] && e.boite[3] > h.boite[3] - 10 && (e.boite[1] + e.boite[3]) / 2 > h.boite[3] - 10)) r.push([h, b]); }
  return r;
}
// Hauteur où finit un bas de mur, ou null s'il ne court pas sur plus de la moitié du mur, entre un cinquième et quatre cinquièmes de sa hauteur. contour, points : [u, y].
export function hautDuBas(contour, points) {
  const bo = k => { const l = contour.map(p => p[k]); return [Math.min(...l), Math.max(...l)]; }, [a, b] = bo(0), [c, d] = bo(1), n = 24, hauts = Array(n).fill(null); for (const [u, y] of points) { const i = Math.min(n - 1, Math.max(0, Math.floor((u - a) / (b - a) * n))); (hauts[i] ??= []).push(y); }
  const l = hauts.filter(h => h?.length > 2).map(h => centile(h, .97)); if (l.length < n * .5) return null; if (centile(l, .85) - centile(l, .15) > .16 * (d - c)) return null; const y = centile(l, .6), part = (y - c) / (d - c); return part > .2 && part < .8 ? y : null;
}
// Fenêtres à volets : { vitre → la grande fenêtre qui contient la vitre et ses deux volets }. Une seule vitre dedans, presque aussi haute, avec une bande libre de chaque côté.
export function voletsDe(ouvertures) {
  const r = new Map(); for (const e of ouvertures.filter(e => e.type === 'fenêtre')) { const [x0, y0, x1, y1] = e.boite, l = x1 - x0, h = y1 - y0, dans = ouvertures.filter(o => o !== e && o.boite[0] > x0 - 3 && o.boite[2] < x1 + 3 && o.boite[1] > y0 - 3 && o.boite[3] < y1 + 3); if (dans.length !== 1) continue;
    const [a, b, c, d] = dans[0].boite, g = (a - x0) / l, s = (x1 - c) / l; if (dans[0].type === 'fenêtre' && !r.has(dans[0].id) && d - b > h * .68 && g > .08 && s > .08 && g < .4 && s < .4 && Math.max(g, s) < Math.min(g, s) * 3.2) r.set(dans[0].id, e); }
  return r;
}
const dansMasque = (masque, pas, f) => { const { w, plages } = masque; for (let k = 0; k < plages.length; k += 2) for (let i = plages[k]; i < plages[k] + plages[k + 1]; i += pas) f(i % w, Math.floor(i / w), w); };
const lireA = (photo, x, y, w) => { const u = Math.min(photo.width - 1, Math.floor((x + .5) / w * photo.width)), v = Math.min(photo.height - 1, Math.floor((y + .5) / w * photo.width)), i = 3 * (v * photo.width + u); return [photo.data[i], photo.data[i + 1], photo.data[i + 2]]; };
// Teinte du tiers le plus clair d'un masque.
// Une vitre qui ne renvoie presque rien de chaud et beaucoup de bleu montre la nuit (ciel reflété, dehors vu à
// travers) : ses cadres de bois éclairés ne font pas d'elle une fenêtre allumée.
export function vitreDeNuit(photo, masque) {
  let n = 0, chaud = 0, froid = 0; dansMasque(masque, 2, (x, y, w) => { const [r, , b] = lireA(photo, x, y, w); n++; if (r > 135 && r > b * 1.45) chaud++; if (b >= r * .95) froid++; });
  return n >= 12 && chaud < .08 * n && froid > .2 * n;
}
function partClaire(photo, masque) { const l = []; dansMasque(masque, 2, (x, y, w) => l.push(lireA(photo, x, y, w))); if (l.length < 12) return null; const s = c => c[0] + c[1] + c[2], t = l.sort((a, b) => s(b) - s(a)).slice(0, Math.ceil(l.length / 3)); return [0, 1, 2].map(k => mediane(t.map(c => c[k]))); }
// Une porte dont une part du vantail est nettement plus claire et plus chaude que le reste (vitrage éclairé) : sa boîte en millièmes et sa teinte. Une porte sombre, ou éclairée d'un bout à l'autre par une lampe, n'en a pas.
export function zoneLumineuse(photo, masque) {
  const px = []; dansMasque(masque, 2, (x, y, w) => { const c = lireA(photo, x, y, w); px.push({ u: x / w * 1000, v: y / masque.h * 1000, c, l: (c[0] + c[1] + c[2]) / 3 }); });
  if (px.length < 40) return null;
  const m = mediane(px.map(p => p.l)), vive = px.filter(p => p.l >= m + 40 && p.c[0] > p.c[2] * 1.3);
  if (vive.length < .04 * px.length || vive.length > .6 * px.length) return null;
  const [x0, x1] = [.03, .97].map(q => centile(vive.map(p => p.u), q)), [y0, y1] = [.03, .97].map(q => centile(vive.map(p => p.v), q));
  const dedans = p => p.u >= x0 && p.u <= x1 && p.v >= y0 && p.v <= y1, dans = px.filter(dedans);
  // La zone claire doit former un bloc : la moitié au moins de sa boîte est claire (des vitres à petits carreaux, un bois par endroits), sinon ce sont des reflets épars.
  if (vive.filter(dedans).length < .5 * dans.length) return null;
  return { boite: [x0, y0, x1, y1], couleur: [0, 1, 2].map(k => Math.round(mediane(vive.map(p => p.c[k])))) };
}
// Deux vitres l'une sur l'autre dans le même plan se disputeraient les mêmes points : la petite passe un cheveu devant, vers la caméra.
export function decoller(objets) {
  const cadre = o => [0, 1].flatMap(k => { const l = o.baie.contour.map(c => c[k]); return [Math.min(...l), Math.max(...l)]; }), aire = ([a, b, c, d]) => (b - a) * (d - c), posees = [];
  for (const o of objets.filter(o => o.baie).sort((p, q) => aire(cadre(q)) - aire(cadre(p)))) { const [a, b, c, d] = cadre(o), { axe, valeur } = o.baie; let v = valeur;
    for (const q of posees) if (q.axe === axe && Math.abs(q.v - v) < .002 && Math.min(b, q.b) - Math.max(a, q.a) > .02 && Math.min(d, q.d) - Math.max(c, q.c) > .02) v = q.v + .003 * (axe === 2 ? 1 : -Math.sign(valeur));
    o.baie.valeur = v; posees.push({ axe, v, a, b, c, d }); }
}
// Les axes des barres d'un quadrillage ([u0, u1, y0, y1]) : debout, des montants ; couchées, des traverses.
function axesDe(rectangles) {
  const uniques = l => l.sort((a, b) => a - b).filter((v, i, t) => !i || v - t[i - 1] > .05), montants = [], traverses = [];
  for (const [u0, u1, y0, y1] of rectangles) if (y1 - y0 > u1 - u0) montants.push((u0 + u1) / 2); else traverses.push((y0 + y1) / 2);
  return { montants: uniques(montants), traverses: uniques(traverses) };
}
const clarteLineaire = v => { const x = v / 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; };
// Les points d'une vitre redressée dans son plan, sur une grille de N × N : { i, j, u, y, clarte (linéaire), rgb }. Seuls ceux du masque comptent.
function lireVitre({ photo, forme, axe, valeur, vue, bits, W, H, N = 96 }) {
  const { a, b, bas, contour } = forme, sommet = forme.haut, pas = photo.data.length / (W * H), lus = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = a + (i + .5) / N * (b - a), y = bas + (j + .5) / N * (sommet - bas); if (contour && !dedansConvexe(contour, [u, y])) continue;
    const p = vue.pixel(axe === 0 ? [valeur, y - 1, u] : [u, y - 1, valeur]); if (!p) continue; const x = Math.floor(p[0]), v = Math.floor(p[1]); if (x < 0 || x >= W || v < 0 || v >= H || !bits[v * W + x]) continue;
    const o = (v * W + x) * pas, rgb = [photo.data[o], photo.data[o + 1], photo.data[o + 2]]; lus.push({ i, j, u, y, rgb, clarte: .3 * clarteLineaire(rgb[0]) + .59 * clarteLineaire(rgb[1]) + .11 * clarteLineaire(rgb[2]) });
  }
  return lus;
}
const teinteDes = l => [0, 1, 2].map(k => Math.round(mediane(l.map(p => p.rgb[k]))));
// Une vitre éclairée n'a pas la même lumière partout. Elle est découpée en carreaux, chacun avec sa clarté (le 65e centile, linéaire : la médiane
// oublie les lampes). Les coupes tombent sur les barres vues ; sans barre, la vitre n'est coupée que si la lumière change vraiment d'un morceau à
// l'autre. large, haut : taille d'un carreau (unité : hauteur de caméra). dessinees : les barres existent déjà, les carreaux n'en ajoutent pas.
export function lireCarreaux({ montants = [], traverses = [], dessinees = false, large = .55, haut = .8, ...vitre }) {
  const { a, b, bas } = vitre.forme, sommet = vitre.forme.haut, lus = lireVitre(vitre);
  if (lus.length < 30) return null;
  const tout = centile(lus.map(l => l.clarte), .65), clarte = (u0, u1, y0, y1) => { const l = lus.filter(p => p.u >= u0 && p.u < u1 && p.y >= y0 && p.y < y1); return l.length < 12 ? tout : centile(l.map(p => p.clarte), .65); };
  // Les bords des carreaux d'un sens : les barres vues les plus proches d'un découpage égal, sinon des parts égales.
  const couper1 = (d, f, barres, taille, max) => {
    const vues = barres.filter(x => x > d + .04 && x < f - .04), n = Math.min(max, Math.max(1, Math.ceil((f - d) / taille - .15)));
    if (!vues.length) return { bords: Array.from({ length: n + 1 }, (_, i) => d + i / n * (f - d)), parts: Array(n).fill(1), libre: true };
    // Barres en parts égales : des carreaux égaux, autant de barres dans chacun.
    const tous = [d, ...vues, f]; let k = Math.min(n, tous.length - 1); while (!dessinees && k > 1 && (tous.length - 1) % k) k--; const rangs = [0]; for (let q = 1; q < k; q++) { const x = d + q / k * (f - d); let r = rangs.at(-1) + 1; for (let i = r + 1; i <= tous.length - 1 - (k - q); i++) if (Math.abs(tous[i] - x) < Math.abs(tous[r] - x)) r = i; rangs.push(r); }
    rangs.push(tous.length - 1); return { bords: rangs.map(r => tous[r]), parts: rangs.slice(1).map((r, i) => r - rangs[i]), libre: false };
  };
  let C = couper1(a, b, montants, large, 4), R = couper1(bas, sommet, traverses, haut, 3);
  const uni = l => Math.max(...l) < 1.35 * Math.max(.02, Math.min(...l)), tranche = (B, i, debout) => debout ? clarte(B[i], B[i + 1], bas - 1, sommet + 1) : clarte(a - 1, b + 1, B[i], B[i + 1]);
  if (C.libre && uni(C.parts.map((_, i) => tranche(C.bords, i, true)))) C = { bords: [a, b], parts: [1] };
  if (R.libre && uni(R.parts.map((_, i) => tranche(R.bords, i, false)))) R = { bords: [bas, sommet], parts: [1] };
  return R.parts.flatMap((rows, j) => C.parts.map((cols, i) => { const [u0, u1, y0, y1] = [C.bords[i], C.bords[i + 1], R.bords[j], R.bords[j + 1]]; return { u0, u1, y0, y1, cols: dessinees ? 1 : cols, rows: dessinees ? 1 : rows, clarte: clarte(u0, u1, y0, y1) }; }));
}
// Ce qu'on devine dans une pièce éclairée. Des lampes : petits amas ronds bien plus clairs que le reste. Des meubles : des masses sombres et
// pleines dans le bas de la vitre ; une barre, trop mince pour avoir un intérieur, n'en est pas une.
export function lireDedans({ N = 96, ...vitre }) {
  const lus = lireVitre({ ...vitre, N }), rien = { lampes: [], meubles: [] }; if (lus.length < 200) return rien;
  const { a, b, bas } = vitre.forme, sommet = vitre.forme.haut, du = (b - a) / N, dy = (sommet - bas) / N, tout = mediane(lus.map(p => p.clarte)), grille = new Map(lus.map(p => [p.j * N + p.i, p]));
  const amas = choisi => { const reste = new Set(lus.filter(choisi).map(p => p.j * N + p.i)), r = [];
    while (reste.size) { const file = [reste.values().next().value], l = []; reste.delete(file[0]); while (file.length) { const c = file.pop(); l.push(grille.get(c)); for (const v of [c - 1, c + 1, c - N, c + N]) if (reste.delete(v)) file.push(v); }
      const i = l.map(p => p.i), j = l.map(p => p.j), [i0, i1, j0, j1] = [Math.min(...i), Math.max(...i) + 1, Math.min(...j), Math.max(...j) + 1]; r.push({ l, i0, i1, j0, j1, large: (i1 - i0) * du, haut: (j1 - j0) * dy, plein: l.length / ((i1 - i0) * (j1 - j0)) }); }
    return r.sort((p, q) => q.l.length - p.l.length); };
  const lampes = amas(p => p.clarte > Math.max(.45, Math.min(.8, 3.5 * tout))).filter(c => c.l.length >= 6 && c.large < .2 && c.haut < .2 && c.large < 2.2 * c.haut && c.haut < 2.2 * c.large && c.plein > .5).slice(0, 2)
    .map(c => ({ u: c.l.reduce((s, p) => s + p.u, 0) / c.l.length, y: c.l.reduce((s, p) => s + p.y, 0) / c.l.length, rayon: Math.min(.04, .8 * Math.sqrt(c.l.length * du * dy / Math.PI)), couleur: teinteDes(c.l) }));
  const sombre = (i, j) => { const p = grille.get(j * N + i); return !p || p.clarte < .55 * tout; };
  const meubles = amas(p => sombre(p.i, p.j) && sombre(p.i - 2, p.j) && sombre(p.i + 2, p.j) && sombre(p.i, p.j - 2) && sombre(p.i, p.j + 2) && p.j < .65 * N)
    .filter(c => c.large >= .1 && c.haut >= .07 && c.haut < 3 * c.large && c.plein > .45 && c.large < .9 * (b - a)).slice(0, 3)
    .map(c => ({ u0: a + c.i0 * du, u1: a + c.i1 * du, y0: bas + c.j0 * dy, y1: bas + c.j0 * dy + Math.max(.07, c.l.length / (c.i1 - c.i0) * dy), couleur: teinteDes(c.l) }));
  return { lampes, meubles };
}
// Teinte d'un masque hors d'une boîte en millièmes : celle des volets, sans la vitre.
function teinteHors(photo, masque, [x0, y0, x1, y1]) { const l = [], { h } = masque; dansMasque(masque, 2, (x, y, w) => { const u = x / w * 1000, v = y / h * 1000; if (u < x0 || u > x1 || v < y0 || v > y1) l.push(lireA(photo, x, y, w)); }); return l.length < 12 ? null : [0, 1, 2].map(k => mediane(l.map(c => c[k]))); }
// Une grande baie dont chaque vitre est aussi reconnue à part serait construite deux fois : ses vitres suffisent.
export function sansDoubles(ouvertures) {
  const a = b => (b[2] - b[0]) * (b[3] - b[1]);
  // Un vantail plein (porte) posé au milieu d'une porte vitrée n'est pas une vitre : il ne compte pas pour couvrir la baie.
  return ouvertures.filter(e => { const b = e.boite, l = ouvertures.filter(o => o !== e && o.type !== 'porte' && a(o.boite) < a(b) * .7 && o.boite[0] > b[0] - 6 && o.boite[2] < b[2] + 6 && o.boite[1] > b[1] - 6 && o.boite[3] < b[3] + 6); if (l.length < 2) return true;
    let n = 0; for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) { const x = b[0] + (i + .5) / 20 * (b[2] - b[0]), y = b[1] + (j + .5) / 20 * (b[3] - b[1]); if (l.some(({ boite: q }) => x > q[0] && x < q[2] && y > q[1] && y < q[3])) n++; }
    return n < 400 * .72; });
}
