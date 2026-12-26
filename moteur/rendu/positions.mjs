// Position des éléments : chacun de ceux que l'inventaire a vus est-il construit, au bon endroit et à la bonne taille sur l'image ?
// La note ne pardonne rien : un élément absent, caché ou décalé compte comme faux. Module pur ; boîtes en millièmes de l'image.
import { aire, commun, decompresser } from '../inventaire/masques.mjs';
import { PIECE } from '../inventaire/pieces.mjs';

// Boîte de chaque numéro d'une image d'identités, sans le centième de pixels le plus éloigné de chaque côté.
export function boites(ids, W, H, garder = () => true) {
  const h = new Map(); for (let y = 0, k = 0; y < H; y++) for (let x = 0; x < W; x++, k++) { const i = ids[k]; if (i < 0 || !garder(i)) continue; let g = h.get(i); if (!g) h.set(i, g = { n: 0, x: new Uint32Array(W), y: new Uint32Array(H) }); g.n++; g.x[x]++; g.y[y]++; }
  const bout = (t, n) => { let a = 0, b = t.length - 1, s = t[a]; while (s <= n) s += t[++a]; s = t[b]; while (s <= n) s += t[--b]; return [a, b + 1]; };
  return new Map([...h].map(([i, g]) => { const [x0, x1] = bout(g.x, g.n * .01), [y0, y1] = bout(g.y, g.n * .01); return [i, [x0 / W, y0 / H, x1 / W, y1 / H].map(v => v * 1000)]; }));
}
// vue, rendue : boîtes. Marge : 12 millièmes de l'image, ou 15 % de la taille de l'élément s'il est grand.
export function juger(vue, rendue) {
  if (!rendue) return { etat: 'invisible' }; const l = [vue[2] - vue[0], vue[3] - vue[1]], L = [rendue[2] - rendue[0], rendue[3] - rendue[1]], d = [0, 1].map(k => (rendue[k] + rendue[k + 2] - vue[k] - vue[k + 2]) / 2);
  const lieu = d.every((v, k) => Math.abs(v) <= Math.max(12, .15 * l[k])), taille = l.every((v, k) => Math.abs(L[k] - v) <= Math.max(12, .3 * v)); return { etat: lieu && taille ? 'juste' : lieu ? 'taille' : 'décalé', dx: Math.round(d[0]), dy: Math.round(d[1]), rl: Math.round(L[0] / l[0] * 100) / 100, rh: Math.round(L[1] / l[1] * 100) / 100 };
}
// elements : inventaire ; construits : ensemble d'identifiants ; rendues : Map id → boîte.
export function positions({ elements, construits, rendues }) {
  const liste = elements.map(e => ({ id: e.id, type: e.type, piece: PIECE.has(e.type), vitre: !!e.vu_par_vitre, ...(construits.has(e.id) ? juger(e.boite, rendues.get(e.id)) : { etat: 'absent' }) })), part = l => l.length ? l.filter(o => o.etat === 'juste').length / l.length : 1;
  return { liste, piece: part(liste.filter(o => o.piece)), objets: part(liste.filter(o => !o.piece)), total: part(liste) };
}

// Un élément peut être dessiné sous un autre nom : un mur est une façade, un montant fait partie de sa vitre, des pierres forment un muret.
// Il ne compte que si, à sa place exacte, l'image montre bien quelque chose de ce genre.
const GENRES = [
  [['ciel'], /^ciel/], [['terrain', 'neige au sol', 'herbe', 'chemin'], /^(terrain|neige|herbe|chemin|sol|berge|rive)/], [['relief', 'colline', 'montagne'], /^(collines|relief|montagne|foret|conifere|bois)/], [['forêt'], /^(foret|bois|conifere|arbre)/],
  [['mur'], /^(mur|facade)/], [['maison'], /^(mur|facade|toit|fenetre|porte|balcon|porche|poteau|poutre|garde)/], [['terrasse', 'porche'], /^(terrasse|porche|balcon|plancher-toit-\d+)/], [['rocher'], /^(rocher|muret)/], [['flammes'], /^(flammes|brasero|poele|cheminee)/],
  [['poteau'], /^(poteau|fenetre|garde-corps|porte|souche)/], [['fenêtre'], /^fenetre/], [['garde-corps'], /^garde-corps/], [['eau'], /^(eau|lac)/]
];
// ids : image d'identités de l'application (0 = rien) ; noms[i - 1] : élément ; w, h : ses dimensions. Part du masque où ce genre est vu, à 5 millièmes près.
export function represente(e, masque, { ids, noms, w, h }) {
  const g = GENRES.find(([t]) => t.includes(e.type))?.[1]; if (!g || !masque) return 0; const bon = noms.map(n => g.test(n)), r = Math.max(1, Math.round(w * .005)), vu = (x, y) => { const i = x < 0 || y < 0 || x >= w || y >= h ? 0 : ids[y * w + x]; return i > 0 && bon[i - 1]; }; let n = 0, t = 0;
  for (let k = 0; k < masque.plages.length; k += 2) for (let p = masque.plages[k], f = p + masque.plages[k + 1]; p < f; p += 3) { const x = Math.floor((p % masque.w) * w / masque.w), y = Math.floor(Math.floor(p / masque.w) * h / masque.h); t++; if (vu(x, y) || vu(x - r, y) || vu(x + r, y) || vu(x, y - r) || vu(x, y + r)) n++; }
  return t ? n / t : 0;
}
// Le nom d'un élément sans ses compléments : lames, nervures, second morceau.
export const racine = (nom, connus) => { let n = nom; while (n && !connus.has(n)) { const i = n.lastIndexOf('-'); if (i < 0) return nom; n = n.slice(0, i); } return n || nom; };
// Note complète d'après l'image de l'application. Derrière un garde-corps ou une guirlande, on voit à travers : la photo n'y dit rien de l'élément.
// Bas d'un garde-corps, colonne par colonne, sans les creux plus étroits que 2 r : maximum glissant puis minimum glissant, rien ne déborde au bout.
export function combler(bas, r) {
  const n = bas.length, glisse = (t, f, hors) => Int32Array.from(t, (_, x) => { let v = t[x]; for (let i = x - r; i <= x + r; i++) v = f(v, i < 0 || i >= n ? hors : t[i]); return v; });
  return glisse(glisse(bas, Math.max, -1), Math.min, Infinity).map((v, x) => Math.max(bas[x], v));
}

export function positionsApplication({ elements, masques, ids, noms, w, h }) {
  const connus = new Set(elements.map(e => e.id)), base = noms.map(n => racine(n, connus)), uniques = [...new Set(base)], num = base.map(b => uniques.indexOf(b)), AJOURES = new Set(['garde-corps', 'guirlande', 'guirlande lumineuse']), ajoure = new Uint8Array(w * h), PLANTES = new Set(['conifère', 'arbre nu', 'buisson', 'forêt']), plantes = new Uint16Array(w * h), type = new Map(elements.map(e => [e.id, e.type]));
  // Un garde-corps cache jusque dans ses vides, que son masque ne couvre pas : il compte plein, colonne par colonne.
  // Les forêts d'abord : l'arbre détouré à part passe devant elles.
  for (const e of [...elements].sort((a, b) => (b.type === 'forêt') - (a.type === 'forêt'))) { const M = masques[e.id]; if (!M || !AJOURES.has(e.type) && !PLANTES.has(e.type)) continue; const haut = new Int32Array(w).fill(h), bas = new Int32Array(w).fill(-1), n = uniques.indexOf(e.id) + 2;
    // Chaque pixel de l'image cherche le sien dans le masque : dans l'autre sens, une photo plus petite laisserait des trous.
    const plein = decompresser(M); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (!plein[Math.floor((y + .5) * M.h / h) * M.w + Math.floor((x + .5) * M.w / w)]) continue; if (PLANTES.has(e.type)) plantes[y * w + x] = n; else { ajoure[y * w + x] = 1; if (y < haut[x]) haut[x] = y; if (y > bas[x]) bas[x] = y; } }
    // Entre deux barreaux, la colonne ne montre que la main courante : son bas est celui des barreaux voisins, plus le jour entre la lisse et le plancher (la marge de juger).
    if (e.type === 'garde-corps') { const pied = combler(bas, Math.round(w * .008)), jour = Math.round(h * .012); for (let x = 0; x < w; x++) for (let y = haut[x]; pied[x] >= 0 && y <= Math.min(h - 1, pied[x] + jour); y++) ajoure[y * w + x] = 1; } }
  // Entre deux arbres emmêlés, la photo ne dit pas où finit l'un sous l'autre : la part d'un arbre vue sur une autre plante ne le juge pas.
  const cachee = (x, k) => { const t = type.get(uniques[x]); return ajoure[k] && !AJOURES.has(t) || PLANTES.has(t) && plantes[k] > 0 && plantes[k] !== x + 2; };
  const l = Int32Array.from(ids, x => x ? num[x - 1] : -1), tout = boites(l, w, h), net = boites(l.map((x, k) => x >= 0 && cachee(x, k) ? -1 : x), w, h), rendues = i => { const k = uniques.indexOf(i); return [net.get(k), tout.get(k)].filter(Boolean); };
  // Un plancher dont le contour comprend son garde-corps se compare au rendu des deux : sa largeur est jugée sur lui seul, sa hauteur sur l'ensemble.
  const gardes = elements.filter(e => e.type === 'garde-corps' && masques[e.id]), PLANCHERS = new Set(['terrasse', 'porche', 'balcon', 'mezzanine']);
  const avecGarde = e => { const M = masques[e.id], b = PLANCHERS.has(e.type) && M && tout.get(uniques.indexOf(e.id)); if (!b) return []; const l = gardes.map(g => ({ g, c: commun(M, masques[g.id]) })).filter(q => q.c > .5 * aire(masques[q.g.id])); if (l.reduce((s, q) => s + q.c, 0) < .4 * aire(M)) return []; const B = l.map(q => tout.get(uniques.indexOf(q.g.id))); if (B.some(q => !q)) return []; return [[b[0], Math.min(b[1], ...B.map(q => q[1])), b[2], Math.max(b[3], ...B.map(q => q[3]))]]; };
  const liste = elements.map(e => { const o = { id: e.id, type: e.type, piece: PIECE.has(e.type), vitre: !!e.vu_par_vitre }, essais = [...rendues(e.id), ...avecGarde(e)].map(b => juger(e.boite, b)), j = essais.find(q => q.etat === 'juste') ?? essais[0]; if (j?.etat === 'juste') return { ...o, ...j };
    const part = represente(e, masques[e.id], { ids, noms, w, h }); if (part > .6 && (!j || ['ciel', 'terrain', 'neige au sol', 'relief', 'forêt', 'mur', 'eau', 'terrasse', 'maison'].includes(e.type))) return { ...o, etat: 'juste', par: 'genre', part: Math.round(part * 100) / 100 }; return { ...o, ...(j ?? { etat: 'absent' }), part: Math.round(part * 100) / 100 }; });
  const part = q => q.length ? q.filter(o => o.etat === 'juste').length / q.length : 1; return { liste, piece: part(liste.filter(o => o.piece)), objets: part(liste.filter(o => !o.piece)), total: part(liste) };
}
