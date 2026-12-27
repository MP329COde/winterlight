// L'enveloppe d'une pièce, en objets 3D : sol, murs percés, plafonds, baies avec leur cadre, poutres. Module pur.
// Unité : la hauteur de la caméra (sol à y = 0, caméra à y = 1). L'échelle en mètres est appliquée à la fin.
import { couper, fenetre, prisme } from './contours.mjs';
import { pave, poser } from './formes.mjs';
import { centile, mediane } from './nuage.mjs';
import { percer } from './piece.mjs';
import { petitsBois, plafondsDesEscaliers, teinteCadre, cadreBois } from './lineaires.mjs';
import { aire, commun, contour, decompresser, morceaux as composantes } from '../inventaire/masques.mjs';
import { ajusterVolume, enveloppe, grille } from './volume.mjs';
import { solive } from './solives.mjs';
import { chevron } from './chevrons.mjs';
import { faiteVitre, largeurComble, lireComble, murSousToit, penteDeComble, sousComble, souslaPente } from './comble.mjs';

export const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const bornes = (l, k, q = .015) => [centile(l.map(p => p[k]), q), centile(l.map(p => p[k]), 1 - q)];

// Contour d'un élément (millièmes d'image) → points 3D sur le plan axe = valeur.
export function deprojeter(vue, contour, axe, valeur, W, H) { return contour.map(([x, y]) => percer(vue, [x / 1000 * W, y / 1000 * H], axe, valeur)).filter(Boolean); }

// Forme d'une ouverture dans son mur : rectangle, ou trapèze quand son haut suit une pente (pignon vitré).
export function formeOuverture(points, axe) {
  const k = axe === 0 ? 2 : 0, [a, b] = bornes(points, k), [bas, haut] = bornes(points, 1), l = b - a, h = haut - bas;
  // Hauteur du bord supérieur, tranche par tranche ; droite passant par ces hauteurs.
  const t = Array.from({ length: 8 }, (_, i) => { const m = a + (i + .5) / 8 * l, q = points.flatMap((p, j) => { const r = points[(j + 1) % points.length], d = r[k] - p[k]; return (p[k] - m) * (r[k] - m) <= 0 && Math.abs(d) > 1e-9 ? [p[1] + (r[1] - p[1]) * (m - p[k]) / d] : []; }); return q.length ? [m, Math.max(...q)] : null; }).filter(Boolean);
  let pente = 0; if (t.length > 4) { const s = []; for (let i = 0; i < t.length; i++) for (let j = i + 2; j < t.length; j++) s.push((t[j][1] - t[i][1]) / (t[j][0] - t[i][0])); pente = mediane(s); }
  if (Math.abs(pente) > 1.6) pente = 0; // plus raide que tout toit habitable : un objet cache le coin de la vitre
  const milieu = mediane(t.map(([m, y]) => y - pente * (m - (a + b) / 2)));
  if (Math.abs(pente) * l < h * .18) return { k, contour: [[a, bas], [b, bas], [b, haut], [a, haut]], pente: 0, a, b, bas, haut };
  return { k, contour: [[a, bas], [b, bas], [b, Math.max(bas + h * .05, milieu + pente * l / 2)], [a, Math.max(bas + h * .05, milieu - pente * l / 2)]], pente: Math.atan(pente) * 180 / Math.PI, a, b, bas, haut };
}

// Des triangles dessinés dans le plan (coordonnée du mur, hauteur, épaisseur) vers leur vraie place.
export function surMur(tris, axe, valeur) { return tris.map(t => { const r = t.map(([u, y, e]) => axe === 0 ? [valeur + e, y, u] : [u, y, valeur + e]); return axe === 0 ? [r[0], r[2], r[1]] : r; }); }

// Mur plein moins ses ouvertures : bandes verticales entre les bords des trous.
export function murPerce([a, b], [bas, haut], trous, epaisseur) {
  const x = [...new Set([a, b, ...trous.flatMap(t => [t.a, t.b])].filter(v => v >= a && v <= b))].sort((p, q) => p - q), tris = [];
  for (let i = 0; i + 1 < x.length; i++) {
    const [g, d] = [x[i], x[i + 1]], m = (g + d) / 2; if (d - g < 1e-4) continue; let y = bas;
    for (const t of trous.filter(t => t.a < m && t.b > m).sort((p, q) => p.bas - q.bas)) { if (t.bas > y + 1e-4) tris.push(...prisme([[g, y], [d, y], [d, t.bas], [g, t.bas]], epaisseur)); y = Math.max(y, t.haut); }
    if (haut > y + 1e-4) tris.push(...prisme([[g, y], [d, y], [d, haut], [g, haut]], epaisseur));
  }
  return tris;
}

// Une baie coupée par un pan de mur (un trumeau, souvent orné d'une couronne) fait deux baies : les colonnes où le mur se voit, ou
// porte un objet accroché, sur plus de la moitié de la hauteur séparent les cases vues au travers.
export function trumeaux(cases, dans, accroche, gw) {
  const xs = cases.map(c => c % gw), ys = cases.map(c => (c - c % gw) / gw), a = Math.min(...xs), b = Math.max(...xs), haut = Math.min(...ys), bas = Math.max(...ys), parts = [[]];
  for (let x = a; x <= b; x++) { let n = 0; for (let y = haut; y <= bas; y++) if (dans[y * gw + x] || accroche[y * gw + x]) n++; if (n > (bas - haut + 1) / 2) parts.push([]); else parts.at(-1).push(...cases.filter(c => c % gw === x)); }
  return parts.filter(p => p.length >= 30);
}

// Un mur dont la silhouette a un trou rempli par des objets situés derrière lui : c'est une baie de passage (une cuisine vue par une
// ouverture), qu'on perce. Un trou rempli par des objets devant le mur (chaise, meuble) ne l'est pas. Rend des trous { a, b, bas, haut }.
export function passages(m, { inventaire, nuage, vue, W, H }) {
  const S = 4, gw = Math.ceil(W / S), gh = Math.ceil(H / S), dans = new Uint8Array(gw * gh), k = m.axe, vu = new Set(m.faces.map(f => f.e.id));
  const cellule = (b, x, y) => b[Math.min(H - 1, y * S) * W + Math.min(W - 1, x * S)];
  const murs = m.faces.map(f => inventaire.masques[f.e.id]).filter(Boolean).map(decompresser);
  let x0 = gw, y0 = gh, x1 = -1, y1 = -1;
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) if (murs.some(b => cellule(b, x, y))) { dans[y * gw + x] = 1; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < 0) return [];
  // Ce qui remplit le trou : 2 derrière le mur, 1 devant ou dans son plan.
  const etat = new Uint8Array(gw * gh), prof = new Float32Array(gw * gh), exclu = new Set(['mur', 'sol', 'plafond', 'tapis', 'zone']);
  for (const e of inventaire.elements) {
    if (vu.has(e.id) || e.vu_par_vitre || exclu.has(e.type) || !inventaire.masques[e.id]) continue;
    const P = nuage.points(e.id); if (P.length < 6) continue; const dmax = Math.max(...P.map(p => Math.abs(p[k]))), d = mediane(P.map(p => p[k])), derriere = Math.sign(d) === Math.sign(m.valeur) && Math.abs(d) > Math.abs(m.valeur) * 1.05, b = decompresser(inventaire.masques[e.id]);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const c = y * gw + x; if (dans[c] || !cellule(b, x, y)) continue; if (derriere) { etat[c] = 2; prof[c] = Math.max(prof[c], dmax); } else if (!etat[c]) etat[c] = 1; }
  }
  // Ce qui est accroché à ce mur (une couronne, un cadre) prouve qu'il y a du mur à cet endroit.
  const accroche = new Uint8Array(gw * gh);
  for (const e of inventaire.elements) if ((vu.has(e.fixe_a) || vu.has(e.pose_sur)) && ['couronne', 'cadre', 'miroir', 'applique', 'horloge'].includes(e.type) && inventaire.masques[e.id]) { const b = decompresser(inventaire.masques[e.id]); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (cellule(b, x, y)) accroche[y * gw + x] = 1; }
  // Chaque trou connexe de la silhouette est une baie si la plupart de ce qu'on voit au travers est derrière le mur.
  const vu2 = new Uint8Array(gw * gh), trous = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const c0 = y * gw + x; if (dans[c0] || vu2[c0]) continue;
    const pile = [c0], cases = []; vu2[c0] = 1; let bx0 = x, bx1 = x, by0 = y, by1 = y;
    while (pile.length) { const c = pile.pop(), cx = c % gw, cy = (c - cx) / gw; cases.push(c); bx0 = Math.min(bx0, cx); bx1 = Math.max(bx1, cx); by0 = Math.min(by0, cy); by1 = Math.max(by1, cy);
      for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) { if (nx < x0 || nx > x1 || ny < y0 || ny > y1) continue; const n = ny * gw + nx; if (dans[n] || vu2[n]) continue; vu2[n] = 1; pile.push(n); } }
    // Le trou ne s'arrête pas toujours au bord du mur : le plafond ou le sol qui le touchent en font partie. On garde ce que les objets derrière le mur remplissent.
    const derriere = cases.filter(c => etat[c] === 2), devant = cases.filter(c => etat[c] === 1).length;
    if (derriere.length >= 30 && derriere.length > 2 * devant) for (const part of trumeaux(derriere, dans, accroche, gw)) { const xs = part.map(c => c % gw), ys = part.map(c => (c - c % gw) / gw); trous.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), Math.max(...part.map(c => prof[c]))]); }
  }
  return trous.flatMap(([a, b, c, d, fond]) => {
    const pts = [[a * S, b * S], [Math.min(W, (c + 1) * S), b * S], [Math.min(W, (c + 1) * S), Math.min(H, (d + 1) * S)], [a * S, Math.min(H, (d + 1) * S)]].map(([px, py]) => [px / W * 1000, py / H * 1000]);
    const f = formeOuverture(deprojeter(vue, pts, k, m.valeur, W, H), k); if (!(f.b - f.a > 1e-3) || !(f.haut - f.bas > 1e-3)) return [];
    if (f.bas < .06) f.bas = 0; return [{ a: f.a, b: f.b, bas: f.bas, haut: f.haut, fond }];
  });
}

// Derrière une baie percée, l'annexe se ferme : un fond juste derrière l'objet le plus lointain vu par la baie, et des côtés, un plafond et un sol
// qui suivent le cône des rayons passant par la baie, arrêtés au niveau du sol, pour qu'on ne voie jamais le dehors. Rend les triangles, par couleur : { mur, sol }.
export function annexe(m, t, { mur, sol }) {
  const v = m.valeur, dep = Math.sign(v) * (Math.abs(t.fond ?? 0) + .05), r = dep / v, point = (u, y, d) => m.axe === 0 ? [d, y, u] : [u, y, d];
  // Jamais à hauteur 0 : le paysage peint dehors y est, et les deux surfaces se disputeraient l'affichage.
  const C = [[t.a, t.bas], [t.b, t.bas], [t.b, t.haut], [t.a, t.haut]].map(([u, y]) => point(u, Math.max(.025, y), v)), B = [[t.a, t.bas], [t.b, t.bas], [t.b, t.haut], [t.a, t.haut]].map(([u, y]) => point(u * r, Math.max(.025, 1 + (y - 1) * r), dep));
  const quad = (p, q, s2, w) => [[p, q, s2], [p, s2, w]].flatMap(([a, b, c]) => [[a, b, c], [c, b, a]]), faces = { mur: [], sol: [] };
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; (i === 0 ? faces.sol : faces.mur).push(...quad(C[i], C[j], B[j], B[i])); }
  faces.mur.push(...quad(B[0], B[1], B[2], B[3]));
  return [{ couleur: mur, rugosite: .75, triangles: faces.mur }, { couleur: sol ?? mur, rugosite: .6, triangles: faces.sol }];
}

// Ce qui sort de l'image continue au-delà : le contour est prolongé hors du cadre, pour que son bord ne se voie pas.
export const horsCadre = (points, de = 60) => points.map(p => p.map(v => v <= 1.5 ? v - de : v >= 998.5 ? v + de : v));
// Deux morceaux d'un même plafond, séparés par une poutre : la limite est au milieu de l'espace qui les sépare. l : [[points u], …] le long d'un axe. Rend les bornes de chacun, ou null s'ils se chevauchent.
export function partager(l, [u0, u1]) {
  const r = l.map((u, i) => ({ i, a: centile(u, .1), b: centile(u, .9) })).sort((p, q) => p.a - q.a); if (r.some((p, i) => i && p.a < r[i - 1].b - .02 * (u1 - u0))) return null;
  const out = []; r.forEach((p, i) => { out[p.i] = [i ? (r[i - 1].b + p.a) / 2 : u0, i < r.length - 1 ? (p.b + r[i + 1].a) / 2 : u1]; }); return out;
}
// Points à ajouter au contour [x, -z] d'un plafond bas dont un côté est caché par un objet, à moins de 1,2 unité d'un mur latéral.
const PORTEURS = new Set(['plafond', 'mur', 'poutre', 'fenêtre', 'poteau', 'porte', 'porte vitrée']);
export function jusquAuMur(e, q, elements, etendue) {
  const u = e.contour.map(p => p[0]), z = q.map(p => p[1]), r = [];
  for (const [i, bord] of [[0, Math.min(...u)], [1, Math.max(...u)]]) {
    const cote = e.contour.filter(p => Math.abs(p[0] - bord) < 6).map(p => p[1]), mur = etendue[0][i], x = q.map(p => p[0]), pres = i ? Math.max(...x) : Math.min(...x); if (Math.abs(mur - pres) > 1.2 || Math.abs(mur - pres) < .02) continue;
    if (cote.some(v => elements.some(o => o !== e && !PORTEURS.has(o.type) && !o.vu_par_vitre && (i ? o.boite[0] > bord - 12 && o.boite[0] < bord + 12 : o.boite[2] > bord - 12 && o.boite[2] < bord + 12) && v > o.boite[1] - 5 && v < o.boite[3] + 5))) r.push([mur, Math.min(...z)], [mur, Math.max(...z)]);
  }
  return r;
}
// Hauteur d'un plafond abaissée au point le plus bas où on le voit devant un mur ; null si rien ne l'impose, ou si l'écart est trop grand pour être une simple erreur de relief.
export function sousLeMur(valeur, hauteurs) { const l = hauteurs.filter(y => y > 1); if (l.length < 3) return null; const y = centile(l, .03); return y < valeur * .98 && y > valeur * .75 ? y : null; }
// Contour d'un plafond avec tous ses morceaux, en millièmes : un poteau ou un conduit qui passe devant le coupe, il continue de l'autre côté.
export function contourEntier(e, masque) {
  if (!masque) return e.contour; const l = composantes(masque, aire(masque) * .06); return l.length < 2 ? e.contour : l.flatMap(m => contour(m, 1.5).map(([x, y]) => [x / masque.w * 1000, y / masque.h * 1000]));
}

// Les fenêtres posées sur un mur plus loin, dans le pan du mur m (dans sa boîte), que m cacherait : il doit les percer.
export function baiesDerriere(m, murs, elements, ouvertures) {
  const pan = m.faces.map(f => f.e.boite); if (!pan.length) return [];
  const bx = [Math.min(...pan.map(b => b[0])), Math.min(...pan.map(b => b[1])), Math.max(...pan.map(b => b[2])), Math.max(...pan.map(b => b[3]))];
  return elements.filter(e => e.type === 'fenêtre' && !e.parent && !ouvertures.some(o => o.id === e.id)).filter(e => { const hote = murs.find(w => w !== m && w.faces.some(g => g.e.id === e.id)), b = e.boite; return !!hote && hote.axe === m.axe && Math.abs(hote.valeur) > Math.abs(m.valeur) * 1.02 && b[0] >= bx[0] - 10 && b[1] >= bx[1] - 10 && b[2] <= bx[2] + 10 && b[3] <= bx[3] + 10; });
}
// Une fenêtre coupée par une guirlande ou une main courante garde tous ses morceaux : son tour est leur enveloppe.
const enveloppeImage = (points, seul) => points === seul ? seul : enveloppe(points);
// Hauteur de la pièce : ses plafonds ; si aucun n'est reconnu, elle monte au moins jusqu'en haut des baies et des poutres qu'on y voit.
export function hauteurDePiece({ piece, grands, inventaire, nuage, W, H }) {
  if (piece.plafonds.length) return Math.max(1.5, ...piece.plafonds.map(p => p.valeur));
  const l = [1.5]; for (const m of grands) for (const f of m.faces) if (f.e.type !== 'mur') { const q = deprojeter(nuage.vue, f.e.contour, m.axe, m.valeur, W, H).map(p => p[1]); if (q.length > 3) l.push(centile(q, .95) + .06); }
  for (const e of inventaire.elements) if (e.type === 'poutre' && !e.vu_par_vitre) { const y = nuage.points(e.id).map(p => p[1]); if (y.length > 3) l.push(centile(y, .9) + .06); }
  return Math.min(6, Math.max(...l));
}
export function enveloppe3d({ piece, nuage, inventaire, largeur: W, hauteur: H, cache, segments = [], photo = null }) {
  const { vue } = nuage, objets = [], par = new Map(inventaire.elements.map(e => [e.id, e])), E = .035, ajoute = o => { objets.push(o); return o; };
  const points = e => deprojeter(vue, e.contour, ...(e._plan ?? [1, 0]), W, H);

  // Étendue de la pièce : tous les murs, plus ce que montrent le sol et les plafonds.
  const etendue = [[-.5, .5], null, [-1, 0]];
  for (const id of piece.sols) for (const p of nuage.points(id)) for (const k of [0, 2]) { etendue[k][0] = Math.min(etendue[k][0], p[k]); etendue[k][1] = Math.max(etendue[k][1], p[k]); }
  const bords = new Map(piece.plafonds.map(p => [p.id, horsCadre(contourEntier(p.e, inventaire.masques[p.e.id]))]));
  for (const p of piece.plafonds) for (const q of deprojeter(vue, bords.get(p.id), 1, p.valeur, W, H)) for (const k of [0, 2]) if (Math.abs(q[k]) < 15) { etendue[k][0] = Math.min(etendue[k][0], q[k]); etendue[k][1] = Math.max(etendue[k][1], q[k]); }
  const part = m => m.faces.reduce((s, f) => s + f.e.aire, 0), grands = piece.murs.filter(m => m.sur && part(m) > 4);
  // Un canapé peut cacher tout le pied d'un grand mur : sans mur sûr de ce côté, le plus grand mur vu ferme quand même la pièce.
  for (const [axe, cote] of [[2, -1], [0, -1], [0, 1]]) { if (grands.some(m => m.axe === axe && Math.sign(m.valeur) === cote)) continue; const m = piece.murs.filter(m => m.axe === axe && Math.sign(m.valeur) === cote && !m.faces[0]?.seul && part(m) > 8).sort((a, b) => part(b) - part(a))[0]; if (m) grands.push(m); }
  const comble = lireComble({ plafonds: piece.plafonds, murs: piece.murs, nuage });
  const haut = comble ? comble.faite : hauteurDePiece({ piece, grands, inventaire, nuage, W, H });
  // Sous les toits, le haut d'un mur suit les pans : u est la coordonnée le long du mur, axe et valeur son plan.
  const toitDe = (axe, valeur) => axe === 0 ? () => sousComble(comble, valeur) : u => sousComble(comble, u);
  const percerMur = (long, vert, trous, epaisseur, axe, valeur) => comble ? murSousToit(long, vert, trous, epaisseur, toitDe(axe, valeur), axe === 2 ? comble.axe : null) : murPerce(long, vert, trous, epaisseur);
  // Le profil d'un mur sous les toits : son contour (u, y), au lieu d'un rectangle.
  const profil = (long, vert, axe, valeur) => { if (!comble) return {}; const t = toitDe(axe, valeur), u = [long[0], ...(axe === 2 && comble.axe > long[0] && comble.axe < long[1] ? [comble.axe] : []), long[1]]; return { profil: [[long[0], vert[0]], [long[1], vert[0]], ...u.reverse().map(v => [v, Math.max(vert[0] + .05, Math.min(vert[1], t(v)))])] }; };
  // Sous les toits, les murets de côté ferment la pièce même vus en petite part : les pans s'arrêtent sur eux.
  if (comble) for (const cote of [-1, 1]) { if (grands.some(m => m.axe === 0 && Math.sign(m.valeur) === cote)) continue; const m = piece.murs.filter(m => m.axe === 0 && Math.sign(m.valeur) === cote && sousComble(comble, m.valeur) > .3).sort((a, b) => part(b) - part(a))[0]; if (m) grands.push(m); }
  for (const m of grands) { const i = m.valeur < 0 ? 0 : 1; etendue[m.axe][i] = m.valeur; }
  // Un mur sûr un peu au-delà du bord mesuré (petit mur, bord caché par un meuble) ferme aussi le sol et le plafond : sans lui, une bande de fond reste visible.
  for (const m of piece.murs) { if (!m.sur || m.axe === 1) continue; const i = m.valeur < 0 ? 0 : 1, bord = etendue[m.axe][i], gap = Math.abs(m.valeur) - Math.abs(bord); if (Math.sign(bord) === Math.sign(m.valeur) && gap > 0 && gap < Math.min(.5, .15 * Math.abs(bord))) etendue[m.axe][i] = m.valeur; }

  // En travers, des murs de côté mesurés donnent la largeur ; sinon le pan descend jusqu'à un muret bas.
  const travers = () => { if (!comble) return; const mesure = [-1, 1].map(c => grands.find(m => m.axe === 0 && Math.sign(m.valeur) === c)?.valeur), l = largeurComble(comble, etendue[0]); etendue[0] = [mesure[0] ?? l[0], mesure[1] ?? l[1]]; };
  travers();

  // Un plafond vu jusqu'à un mur extérieur ne passe pas derrière lui : sa hauteur est au plus celle où chaque regard touche ce mur.
  for (const p of piece.plafonds.filter(p => !p.sur)) for (const m of grands.filter(m => etendue[m.axe].includes(m.valeur))) { const y = sousLeMur(p.valeur, deprojeter(vue, bords.get(p.id), m.axe, m.valeur, W, H).map(q => q[1])); if (y !== null) p.valeur = y; }

  // Un escalier qui y disparaît donne sa hauteur mieux que le relief, qui se trompe de quelques pour cent au loin.
  for (const [id, y] of plafondsDesEscaliers({ plafonds: piece.plafonds.filter(p => !p.sur), inventaire, nuage, etendue, W, H })) { const p = piece.plafonds.find(p => p.id === id); if (y < p.valeur && y > p.valeur * .75) p.valeur = y; }

  // Fond et côté non mesurés : la pièce s'arrête au plus loin de ce qu'on y voit.
  for (const e of inventaire.elements.filter(e => !e.vu_par_vitre && ['cuisine', 'mobilier', 'structure'].includes(e.famille))) for (const q of nuage.points(e.id)) for (const k of [0, 2]) if (!grands.some(m => m.axe === k && Math.sign(m.valeur) === Math.sign(q[k])) && Math.abs(q[k]) < 14) { etendue[k][0] = Math.min(etendue[k][0], q[k]); etendue[k][1] = Math.max(etendue[k][1], q[k]); }
  travers();
  const sol = piece.sols.map(id => par.get(id)).sort((a, b) => b.aire - a.aire)[0];
  // Derrière une baie, le « sol » reconnu est celui de la terrasse : celui de la pièce, caché, prend la teinte de ses murs, plus sombre.
  const dehorsVu = sol && piece.murs.some(m => m.baie) && inventaire.elements.some(e => ['neige au sol', 'terrain', 'herbe', 'eau'].includes(e.type) && commun(inventaire.masques[e.id], inventaire.masques[sol.id]) > .7 * aire(inventaire.masques[sol.id]));
  const teinteSol = sol && (dehorsVu ? rgb(inventaire.elements.filter(e => e.type === 'mur').sort((a, b) => b.aire - a.aire)[0]?.couleur ?? '#6b4a30').map(v => Math.round(v * .7)) : rgb(sol.couleur));
  if (sol) ajoute({ id: sol.id, type: 'sol', plan: { axe: 1, valeur: 0 }, dalle: { contour: [[etendue[0][0], -etendue[2][1]], [etendue[0][1], -etendue[2][1]], [etendue[0][1], -etendue[2][0]], [etendue[0][0], -etendue[2][0]]], y: 0, epaisseur: .03 }, pieces: [{ couleur: teinteSol, rugosite: .6, triangles: poser(pave(etendue[0][1] - etendue[0][0], .03, etendue[2][1] - etendue[2][0]), { position: [(etendue[0][0] + etendue[0][1]) / 2, -.03, (etendue[2][0] + etendue[2][1]) / 2] }) }] });
  // Un second revêtement (parquet, tapis) est une zone posée sur le premier sol.
  for (const id of piece.sols) { const e = par.get(id); if (e === sol) continue; const q = prolongerSol(deprojeter(vue, e.contour, 1, 0, W, H).map(p => [p[0], -p[2]]), e, inventaire, [[etendue[0][0], etendue[0][1]], [-etendue[2][1], -etendue[2][0]]]); if (q.length > 2) ajoute({ id, type: 'sol', plan: { axe: 1, valeur: 0 }, dalle: { contour: q, y: .006, epaisseur: .004 }, pieces: [{ couleur: rgb(e.couleur), rugosite: .55, triangles: couche(q, .002, .004) }] }); }
  for (const e of inventaire.elements.filter(e => e.type === 'tapis' && !e.vu_par_vitre)) { // Table et canapés le découpent en morceaux sur la photo : on mesure tous ses pixels, pas seulement son plus grand contour.
    const { plages } = inventaire.masques[e.id], pts = []; for (let k = 0; k < plages.length; k += 2) for (const i of [plages[k], plages[k] + plages[k + 1] - 1]) pts.push([i % W / W * 1000, Math.floor(i / W) / H * 1000]);
    const q = deprojeter(vue, pts, 1, 0, W, H); if (q.length < 3) continue; const [a, b] = bornes(q, 0, .02), [c, d] = bornes(q, 2, .02), r = [[a, -d], [b, -d], [b, -c], [a, -c]]; ajoute({ id: e.id, type: 'tapis', plan: { axe: 1, valeur: 0 }, dalle: { contour: r, y: .014, epaisseur: .01 }, pieces: [{ couleur: rgb(e.couleur), rugosite: 1, triangles: couche(r, .004, .01) }] }); }
  // Le plafond le plus haut couvre toute la pièce ; un plafond bas (mezzanine, coin cuisine) garde son étendue mesurée.
  const niveaux = []; for (const p of [...piece.plafonds].sort((a, b) => b.valeur - a.valeur)) { const n = niveaux.find(n => Math.abs(n.y / p.valeur - 1) < .04); if (n) n.liste.push(p); else niveaux.push({ y: p.valeur, liste: [p] }); }
  for (const n of niveaux) n.liste.sort((a, b) => b.e.aire - a.e.aire); // la dalle porte le nom de son plus grand morceau
  const fil = etendue[0][1] - etendue[0][0] > etendue[2][1] - etendue[2][0] ? 0 : 2; // les lames de tous les plafonds suivent la longueur de la pièce
  if (comble) {
    const X = etendue[0], Z = etendue[2];
    for (const cote of [-1, 1]) {
      const liste = piece.plafonds.filter(p => comble.pans.some(q => q.id === p.id && q.cote === cote)).sort((a, b) => b.e.aire - a.e.aire), p = liste[0], points = penteDeComble(comble, cote, X[cote < 0 ? 0 : 1], Z), biais = Math.hypot(1, comble.pente), t = .03 * biais;
      ajoute({ id: p.id, type: 'plafond', lambris: true, pan: { points: points.map(q => [q[0], q[1] + t, q[2]]), epaisseur: .03 }, pieces: [{ couleur: rgb(p.e.couleur), rugosite: .7, triangles: [[points[0], points[1], points[2]], [points[0], points[2], points[3]], [points[0], points[2], points[1]], [points[0], points[3], points[2]]] }] });
    }
  } else niveaux.forEach((n, i) => n.liste.forEach((p, j) => {
    const q = deprojeter(vue, bords.get(p.id), 1, n.y, W, H).filter(q => q[2] < .5).map(q => [Math.min(etendue[0][1], Math.max(etendue[0][0], q[0])), -Math.min(etendue[2][1], Math.max(etendue[2][0], q[2]))]); if (q.length < 3) return;
    // Le plus haut plafond couvre toute la pièce ; en plusieurs morceaux, chacun prend sa part, de mur à mur.
    if (i === 0 && n.parts === undefined) { n.parts = null; if (n.liste.length > 1) for (const k of [2, 0]) { const t = n.liste.map(o => deprojeter(vue, bords.get(o.id), 1, n.y, W, H).map(q => q[k])), r = t.every(u => u.length > 2) ? partager(t, etendue[k]) : null; if (r) { n.parts = { k, r }; break; } } }
    if (i === 0 && n.parts) { const { k, r } = n.parts, X = k === 0 ? r[j] : etendue[0], Z = k === 2 ? r[j] : etendue[2], tour = [[X[0], -Z[1]], [X[1], -Z[1]], [X[1], -Z[0]], [X[0], -Z[0]]]; return void ajoute({ id: p.id, type: 'plafond', fil, plan: { axe: 1, valeur: n.y }, dalle: { contour: tour, y: n.y + .03, epaisseur: .03 }, pieces: [{ couleur: rgb(p.e.couleur), rugosite: .7, triangles: couche(tour, n.y, .03) }] }); }
    // Le bord que cache un objet posé devant (un tuyau, un arbre) n'est pas un bord : le plafond continue jusqu'au mur voisin.
    if (i > 0) q.push(...jusquAuMur(p.e, q, inventaire.elements, etendue));
    const forme = i === 0 && j === 0 ? [[etendue[0][0], -etendue[2][1]], [etendue[0][1], -etendue[2][1]], [etendue[0][1], -etendue[2][0]], [etendue[0][0], -etendue[2][0]]] : enveloppe(q);
    if (i === 0 && j > 0) return void ajoute({ id: p.id, type: 'plafond', fil, plan: { axe: 1, valeur: n.y }, dalle: { contour: enveloppe(q), y: n.y - .001, epaisseur: .003 }, pieces: [{ couleur: rgb(p.e.couleur), rugosite: .7, triangles: couche(enveloppe(q), n.y - .004, .003) }] });
    ajoute({ id: p.id, type: 'plafond', fil, plan: { axe: 1, valeur: n.y }, dalle: { contour: forme, y: n.y + .03, epaisseur: .03 }, pieces: [{ couleur: rgb(p.e.couleur), rugosite: .7, triangles: couche(forme, n.y, .03) }] });
  }));
  // Une charpente vue sans que rien ne soit reconnu entre les poutres : la pièce est fermée au-dessus d'elles, un peu plus sombre qu'elles.
  const charpente = piece.plafonds.length ? [] : inventaire.elements.filter(e => e.type === 'poutre' && !e.vu_par_vitre); if (charpente.length) { const forme = [[etendue[0][0], -etendue[2][1]], [etendue[0][1], -etendue[2][1]], [etendue[0][1], -etendue[2][0]], [etendue[0][0], -etendue[2][0]]], c = rgb(charpente.sort((a, b) => b.aire - a.aire)[0].couleur).map(v => Math.round(v * .7)); ajoute({ id: 'plafond-deduit', type: 'plafond', deduit: true, fil, plan: { axe: 1, valeur: haut }, dalle: { contour: forme, y: haut + .03, epaisseur: .03 }, pieces: [{ couleur: c, rugosite: .7, triangles: couche(forme, haut, .03) }] }); }
  const teinteMur = rgb(inventaire.elements.filter(e => e.type === 'mur').sort((a, b) => b.aire - a.aire)[0]?.couleur ?? '#a07a55');
  for (const [axe, i, nom] of [[2, 0, 'mur-fond'], [0, 1, 'mur-droit'], [0, 0, 'mur-gauche']]) { if (piece.murs.some(m => (m.sur || grands.includes(m)) && m.axe === axe && Math.abs(m.valeur / etendue[axe][i] - 1) < .02)) continue; const k = axe === 0 ? 2 : 0; ajoute({ id: nom, type: 'mur', deduit: true, plan: { axe, valeur: etendue[axe][i] }, paroi: { axe, valeur: etendue[axe][i], long: etendue[k], vert: [0, haut], trous: [], epaisseur: E, ...profil(etendue[k], [0, haut], axe, etendue[axe][i]) }, pieces: [{ couleur: teinteMur, rugosite: .75, triangles: surMur(percerMur(etendue[k], [0, haut], [], E, axe, etendue[axe][i]), axe, etendue[axe][i] + (i ? 1 : -1) * E / 2) }] }); }

  const bordDe = e => e.type === 'fenêtre' && !e.parent ? enveloppeImage(contourEntier(e, inventaire.masques[e.id]), e.contour) : e.contour;
  // Les cadres d'une maison sont d'une seule essence : une baie dont presque tout le pourtour est chaud le dit pour toutes les autres.
  const bois = piece.murs.flatMap(m => m.faces.map(f => f.e).filter(e => e.type === 'fenêtre' && !e.parent).map(e => cadreBois({ photo, forme: formeOuverture(deprojeter(vue, bordDe(e), m.axe, m.valeur, W, H), m.axe), axe: m.axe, valeur: m.valeur, vue, W, H }))).filter(c => c?.part >= .7).sort((p, q) => q.part - p.part)[0] ?? null;
  for (const m of piece.murs) {
    const trous = [], ouvertures = m.faces.map(f => f.e).filter(e => e.type !== 'mur');
    // Au pignon, la vitre suit le toit : son faîte se lit sur la plus grande baie, et chaque vitre du mur est coupée par lui.
    const grande = comble && m.axe === 2 ? ouvertures.filter(e => e.type === 'fenêtre').sort((a, b) => b.aire - a.aire)[0] : null, faite = grande ? faiteVitre(comble, deprojeter(vue, bordDe(grande), m.axe, m.valeur, W, H)) : null;
    const forme = e => { const points = deprojeter(vue, bordDe(e), m.axe, m.valeur, W, H), f = formeOuverture(points, m.axe); if (faite === null || e.type !== 'fenêtre') return f; const c = souslaPente([[f.a, f.bas], [f.b, f.bas], [f.b, f.haut0 ?? Math.max(...points.map(p => p[1]))], [f.a, f.haut0 ?? Math.max(...points.map(p => p[1]))]], comble, faite); return c.length > 2 ? { ...f, contour: c, pente: 0, haut: Math.max(...c.map(p => p[1])), pignon: true } : f; };
    const formesDe = new Map(ouvertures.map(e => [e.id, forme(e)]));
    for (const e of ouvertures) {
      const f = forme(e), enfant = e.parent && ouvertures.some(o => o.id === e.parent); if (!(f.b - f.a > 1e-3) || !(f.haut - f.bas > 1e-3)) continue;
      // Un seuil presque au sol est au sol : on ne laisse pas une baie flotter de deux centimètres.
      if (f.bas < .06) { for (const p of f.contour) if (Math.abs(p[1] - f.bas) < 1e-6) p[1] = 0; f.bas = 0; }
      const vitres = enfant ? [] : ouvertures.filter(o => o.parent === e.id).map(o => formesDe.get(o.id)).filter(o => o.b - o.a > 1e-3 && o.haut - o.bas > 1e-3);
      const ep = Math.min(.028, (f.b - f.a) * .12, (f.haut - f.bas) * .12), grille2 = !enfant && e.type !== 'porte' ? petitsBois({ photo, segments, forme: f, axe: m.axe, valeur: m.valeur, vue, bits: decompresser(inventaire.masques[e.id]), W, H }) : {}, baie = vitres.length > 1;
      if (m.baie) horsDesVues(grille2, inventaire.elements.filter(o => o.par_la_baie && o.type === 'garde-corps').map(o => deprojeter(vue, o.contour, m.axe, m.valeur, W, H).map(q => q[1])));
      // Dans une baie composée, chaque vantail (une vitre qui n'en contient pas d'autre) a ses propres petits bois, lus sur la photo.
      const vantail = enfant && e.type === 'fenêtre' && photo && !contient(f, ouvertures.filter(o => o.id !== e.id && o.parent === e.parent).map(o => formesDe.get(o.id)));
      const lus = vantail ? petitsBois({ photo, segments, forme: f, axe: m.axe, valeur: m.valeur, vue, bits: decompresser(inventaire.masques[e.id]), W, H }) : null, petits = !!(lus?.montants.length || lus?.traverses.length);
      const g = fenetre(f.contour, { cadre: petits ? ep * .9 : enfant ? ep * .3 : ep, profondeur: enfant ? E * 1.5 : E * 1.3, ...(petits ? lus : baie ? {} : grille2) });
      if (baie) for (const [u0, u1, v0, v1] of quadrillage(f, vitres, grille2)) { const c = couper(couper(f.contour, 0, u0, u1), 1, v0, v1); if (c.length) g.cadre.push(...prisme(c, E * .5)); }
      if (grille2.montants?.length || grille2.traverses?.length) f.croisillons = grille2;
      const porte = e.type === 'porte', teinte = rgb(e.couleur), essence = bois?.couleur ?? (m.baie ? teinteMur : null);
      ajoute({ id: e.id, type: e.type, plan: { axe: m.axe, valeur: m.valeur }, mur: m.id, contour: f.contour, pente: f.pente, ...(e.parent ? { parent: e.parent } : {}), pieces: [
        { couleur: porte ? teinte : essence ?? teinteCadre({ photo, forme: f, axe: m.axe, valeur: m.valeur, vue, W, H }) ?? [34, 34, 36], rugosite: .5, triangles: surMur(g.cadre, m.axe, m.valeur) },
        ...(porte ? [{ couleur: teinte, rugosite: .6, triangles: surMur(prisme(f.contour, E * .6), m.axe, m.valeur) }] : enfant || !ouvertures.some(o => o.parent === e.id) ? [{ couleur: [225, 235, 242], rugosite: .05, opacite: .04, triangles: surMur(g.vitre, m.axe, m.valeur) }] : [])] });
      if (!enfant) trous.push(f);
    }
    // Une baie posée sur un mur plus loin, dans le même pan (un mur plus proche la masquerait sinon), se voit à travers ce mur : il la perce aussi.
    for (const e of baiesDerriere(m, piece.murs, inventaire.elements, ouvertures)) { const f = formeOuverture(deprojeter(vue, bordDe(e), m.axe, m.valeur, W, H), m.axe); if (f.b - f.a > 1e-3 && f.haut - f.bas > 1e-3) trous.push(f); }
    const mur = m.faces.map(f => f.e).filter(e => e.type === 'mur').sort((a, b) => b.aire - a.aire)[0], k = m.axe === 0 ? 2 : 0; let long, vert;
    if (grands.includes(m)) { long = etendue[k]; vert = [0, haut]; }
    else { const q = m.faces.flatMap(f => deprojeter(vue, f.e.contour, m.axe, m.valeur, W, H)); if (q.length < 3) continue; long = bornes(q, k, 0); vert = bornes(q, 1, 0); if (vert[0] < .3) vert[0] = 0; vert[1] = Math.min(vert[1], haut); }
    const percees = m.baie || comble && m.axe === 2 ? [] : passages(m, { inventaire, nuage, vue, W, H }); trous.push(...percees);
    percees.forEach((t, i) => ajoute({ id: `${m.id}-passage-${i + 1}`, type: 'passage', deduit: true, plan: { axe: m.axe, valeur: m.valeur }, pieces: annexe(m, t, { mur: rgb(mur?.couleur ?? '#a07a55'), sol: sol ? rgb(sol.couleur) : null }) }));
    const tris = percerMur(long, vert, trous, E, m.axe, m.valeur); if (tris.length) ajoute({ id: mur?.id ?? m.id, type: 'mur', plan: { axe: m.axe, valeur: m.valeur }, paroi: { axe: m.axe, valeur: m.valeur, long, vert, trous: trous.map(({ contour, ...t }) => t.pignon ? { ...t, contour, taille: true } : t) /* seule une vitre de pignon perce le mur selon son contour */, epaisseur: E, ...profil(long, vert, m.axe, m.valeur) }, pieces: [{ couleur: mur ? rgb(mur.couleur) : teinteMur, rugosite: .75, triangles: surMur(tris, m.axe, m.valeur - Math.sign(-m.valeur || 1) * E * .5) }] });
  }

  // Poutres et poteaux : boîtes parallèles aux axes ; un poteau descend jusqu'au sol s'il en touche presque un.
  // Un « poteau » contenu dans une baie est un montant, et dans un garde-corps un de ses supports : ils y sont déjà dessinés.
  const cadres = inventaire.elements.filter(e => ['fenêtre', 'garde-corps'].includes(e.type) && !e.vu_par_vitre).map(e => e.boite), compris = b => cadres.some(c => b[0] > c[0] - 8 && b[2] < c[2] + 8 && b[1] > c[1] - 20 && b[3] < c[3] + 20);
  for (const e of inventaire.elements.filter(e => (e.type === 'poutre' || e.type === 'poteau' && !compris(e.boite)) && !e.vu_par_vitre)) {
    // Une poutre sous un plafond : sa silhouette, projetée sous le plafond, donne sa place ; l'ajustement sur la photo la affine sans la remonter au-dessus de la dalle.
    if (e.type === 'poutre') { const c = chevron({ masque: inventaire.masques[e.id], vue, haut, etendue, comble }); if (c) { ajoute({ id: e.id, type: e.type, bouts: c.bouts, pieces: [{ couleur: rgb(e.couleur), rugosite: .6, triangles: c.triangles }] }); continue; } }
    if (e.type === 'poutre') { const hy = piece.plafonds.length ? Math.max(...piece.plafonds.map(p => p.valeur)) : nuage.points(e.id).length > 3 ? mediane(nuage.points(e.id).map(p => p[1])) + .06 : haut; const s = solive({ masque: inventaire.masques[e.id], vue, haut: hy, etendue }); if (s) { const v = ajusterVolume({ vue, g: grille(inventaire.masques[e.id], cache(e.id)), depart: s, attendu: { l: s.l }, poidsTaille: .3, fixes: ['y', 'lacet'], lacets: [s.lacet] }); if (v.recouvrement >= .15) v.h = Math.max(v.h, .08); // une poutre réduite à une feuille par l'ajustement ne se verrait plus
      if (v.recouvrement >= .15) ajoute({ id: e.id, type: e.type, volume: v, pieces: [{ couleur: rgb(e.couleur), rugosite: .6, triangles: poser(pave(v.l, v.h, v.p), { position: [v.x, v.y, v.z], lacet: v.lacet }) }] }); continue; } }
    const P = nuage.points(e.id); if (P.length < 4) continue; const c = [0, 1, 2].map(k => mediane(P.map(p => p[k]))), t = [0, 1, 2].map(k => Math.max(.05, bornes(P, k, .05)[1] - bornes(P, k, .05)[0])), poteau = e.type === 'poteau', g = grille(inventaire.masques[e.id], cache(e.id)), bas = bornes(P, 1, .02)[0];
    const essais = (poteau ? [[.09, t[1], .09]] : [[t[0] * 1.2, .13, .09], [.09, .13, t[2] * 1.2]]).map(([l, h, p]) => ajusterVolume({ vue, g, depart: { x: c[0], y: poteau ? (bas < .3 ? 0 : bas) : c[1] - .06, z: c[2], l, h, p }, attendu: poteau ? { l: .09, p: .09 } : l > p ? { p: .09, h: .13 } : { l: .09, h: .13 }, distance: Math.hypot(c[0], c[2]), fixes: poteau && bas < .3 ? ['y', 'lacet'] : ['lacet'] }));
    const v = essais.sort((a, b) => b.note - a.note)[0]; if (v.recouvrement < .15) continue;
    ajoute({ id: e.id, type: e.type, volume: v, pieces: [{ couleur: rgb(e.couleur), rugosite: .6, triangles: poser(pave(v.l, v.h, v.p), { position: [v.x, v.y, v.z] }) }] });
  }
  const baie = piece.murs.find(m => m.baie);
  if (baie) for (const o of objets) { if (!par.get(o.id)?.par_la_baie) continue; const P = nuage.points(o.id); auDela(o, baie, P.length > 3 ? mediane(P.map(p => p[baie.axe])) : 0); }
  return { objets, etendue, haut, comble };
}
// Plaque horizontale : contour [x, -z] à la hauteur y, vers le haut.
export function couche(contour, y, epaisseur) { return prisme(contour, epaisseur).map(t => t.map(([a, b, c]) => [a, y + c + epaisseur / 2, -b])); }

// À travers une baie, la main courante du dehors se lit comme un petit bois : les traverses à sa hauteur sont retirées.
export function horsDesVues(grille, dehors) {
  if (grille.traverses) grille.traverses = grille.traverses.filter(y => !dehors.some(l => l.length > 2 && y > Math.min(...l) - .06 && y < Math.max(...l) + .06));
  return grille;
}

// Ce qui est vu à travers la baie reste au-delà d'elle : éloigné le long des regards, il garde sa place sur la photo.
export function auDela(objet, { axe, valeur }, distance) {
  const tris = objet.pieces.flatMap(p => p.triangles), s = Math.sign(valeur), oeil = [0, 1, 0];
  const pres = Math.min(...tris.flatMap(t => t.map(q => q[axe] * s))), loin = Math.max(distance * s || 0, Math.abs(valeur) * 1.06);
  if (!(pres > 0) || pres >= loin) return objet;
  const k = Math.min(2.5, loin / pres), P = q => q.map((v, i) => oeil[i] + (v - oeil[i]) * k);
  objet.pieces = objet.pieces.map(p => ({ ...p, triangles: p.triangles.map(t => t.map(P)) }));
  if (objet.bouts) objet.bouts = objet.bouts.map(P);
  if (objet.volume) { const v = objet.volume, [x, y, z] = P([v.x, v.y + v.h / 2, v.z]); Object.assign(v, { x, y: y - v.h * k / 2, z, l: v.l * k, h: v.h * k, p: v.p * k }); }
  return objet;
}

// Les barres d'une baie dont on connaît plusieurs vitres : l'espace entre deux vitres voisines est une barre, qui court d'un
// bord à l'autre de la baie et ne s'arrête que devant une vitre qu'elle couperait. Les lignes vues ailleurs s'y ajoutent.
// baie et vitres : { a, b, bas, haut } ; rend des rectangles [u0, u1, v0, v1].
// Vrai si la baie f en contient une autre de la liste (son centre, et moins de la moitié de sa surface).
const contient = (f, l) => l.some(o => (o.a + o.b) / 2 > f.a && (o.a + o.b) / 2 < f.b && (o.bas + o.haut) / 2 > f.bas && (o.bas + o.haut) / 2 < f.haut && (o.b - o.a) * (o.haut - o.bas) < .6 * (f.b - f.a) * (f.haut - f.bas));
export function quadrillage(baie, vitres, { montants = [], traverses = [] } = {}, { max = .16, mince = .02 } = {}) {
  const sens = (k, l, K, L, vues) => {
    const barres = [];
    for (const p of vitres) for (const q of vitres) { const e = q[k] - p[l], commun = Math.min(p[L], q[L]) - Math.max(p[K], q[K]); if (p === q || e < -.02 || e > max || commun < .3 * Math.min(p[L] - p[K], q[L] - q[K])) continue; barres.push([(p[l] + q[k]) / 2, Math.max(mince, e * .8)]); }
    for (const x of vues) barres.push([x, 0]);
    const g = []; for (const [x, e] of barres.sort((p, q) => p[0] - q[0])) { const d = g.at(-1); if (d && x - d.x < .06) { if (e > 0) { d.l.push([x, e]); d.x = mediane(d.l.map(b => b[0])); } } else g.push({ x, l: e > 0 ? [[x, e]] : [] }); }
    return g.flatMap(({ x, l: vus }) => {
      const e = vus.length ? mediane(vus.map(b => b[1])) : mince;
      return morceaux(baie[K], baie[L], vitres.filter(v => x > v[k] + .03 && x < v[l] - .03).map(v => [v[K], v[L]])).map(([c, d]) => [x - e / 2, x + e / 2, c, d]);
    });
  };
  return [...sens('a', 'b', 'bas', 'haut', montants), ...sens('bas', 'haut', 'a', 'b', traverses).map(([v0, v1, u0, u1]) => [u0, u1, v0, v1])];
}
// Ce qui reste de [debut, fin] une fois les intervalles pris retirés.
function morceaux(debut, fin, pris) { const r = []; let d = debut; for (const [a, b] of pris.sort((p, q) => p[0] - q[0])) { if (a > d + .01) r.push([d, a]); d = Math.max(d, b); } if (fin > d + .01) r.push([d, fin]); return r; }

// Une zone de sol (parquet, carrelage) vue en partie : elle continue hors de l'image et sous les meubles posés dessus. Ses bords
// sont ramenés aux axes de la pièce ; ceux que la photo coupe ou qu'un meuble cache reculent. q : contour [x, −z] ; piece : [[x0, x1], [y0, y1]].
export function prolongerSol(q, e, inventaire, piece, { sous = .1, hors = 1.6 } = {}) {
  if (q.length < 3) return q; const c = [0, 1].map(k => bornes(q, k, .03)), coupes = [], C = e.contour; if (C.length !== q.length) return q;
  // Chaque bord ne recule que dans le sens où il est coupé : le bas de l'image vers l'œil, ses côtés vers la gauche ou la droite.
  const milieu = c.map(l => (l[0] + l[1]) / 2), unite = v => { const L = Math.hypot(...v) || 1; return v.map(a => a / L); };
  C.forEach(([x, y], i) => { const p = q[i]; if (y > 996) coupes.push([p, hors, unite([-p[0], -p[1]])]); if (x > 996) coupes.push([p, hors, unite([p[1], -p[0]])]); if (x < 4) coupes.push([p, hors, unite([-p[1], p[0]])]);
    if (inventaire.elements.some(o => o.famille === 'mobilier' && x > o.boite[0] - 6 && x < o.boite[2] + 6 && y > o.boite[1] - 6 && y < o.boite[3] + 6)) coupes.push([p, sous, unite(p.map((v, k) => (v - milieu[k]) / (c[k][1] - c[k][0])))]); });
  const r = c.map(l => l.slice()); for (const [p, d, s] of coupes) for (const k of [0, 1]) { const t = (c[k][1] - c[k][0]) * .2; if (s[k] < -.6 && p[k] < c[k][0] + t) r[k][0] = Math.min(r[k][0], c[k][0] - d); if (s[k] > .6 && p[k] > c[k][1] - t) r[k][1] = Math.max(r[k][1], c[k][1] + d); }
  const [x, y] = r.map((l, k) => [Math.max(l[0], piece[k][0]), Math.min(l[1], piece[k][1])]); return [[x[0], y[0]], [x[1], y[0]], [x[1], y[1]], [x[0], y[1]]];
}
