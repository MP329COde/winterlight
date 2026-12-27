// La pièce réelle : sol, murs, plafonds et ouvertures, chacun sur son plan. Module pur.
//
// Un mur rapproché ou éloigné donne la même image : sa forme ne dit pas sa distance. On la lit là où il touche une
// surface déjà connue (le sol, puis de proche en proche murs et plafonds) ; le nuage de points sert de départ et de garde-fou.
import { cadre, decompresser } from '../inventaire/masques.mjs';
import { centile, mediane, plan } from './nuage.mjs';
import { baieVue } from './baie-vue.mjs';

const VERTICAUX = new Set(['mur', 'fenêtre', 'porte', 'porte vitrée']), PORTEURS = new Set(['mur', 'fenêtre', 'porte vitrée']);
const NOMS = ['X', 'Y', 'Z'];

// Direction horizontale d'une surface verticale : 0 = plan X constant, 2 = plan Z constant, null = trop oblique.
export function orientation(points) {
  const p = plan(points.map(([x, , z]) => [x, 0, z]).map((q, i) => [q[0], (i % 7) * 1e-3, q[2]])); if (!p) return null;
  let m = [0, 2].map(k => mediane(points.map(q => q[k]))), a = 0, b = 0, c = 0;
  const s = [0, 2].map((k, j) => 2.5 * mediane(points.map(q => Math.abs(q[k] - m[j]))) + .02), g = points.filter(q => Math.abs(q[0] - m[0]) <= s[0] && Math.abs(q[2] - m[1]) <= s[1]);
  m = [0, 2].map(k => g.reduce((t, q) => t + q[k], 0) / g.length);
  for (const q of g) { const x = q[0] - m[0], z = q[2] - m[1]; a += x * x; b += z * z; c += x * z; }
  const angle = .5 * Math.atan2(2 * c, a - b) * 180 / Math.PI, ecart = Math.min(Math.abs(angle), 180 - Math.abs(angle)); // 0 = le long de X
  return ecart < 28 ? 2 : ecart > 62 ? 0 : null;
}

// Un pan de mur vu de face, au fond, peut passer pour un bout du mur de côté : le relief y est trop flou pour donner sa direction. Mais posé sur
// le mauvais plan, ce qu'on en voit s'étalerait bien plus loin que ne le montre le relief. gauche, droite : rayons de ses deux bords.
export function redresser(axe, points, gauche, droite) {
  const erreur = a => {
    const k = 2 - a, v = mediane(points.map(p => p[a])), q = [gauche, droite].map(r => r[a] / v > 0 && Math.abs(r[a]) > 1e-6 ? r[k] * v / r[a] : null); if (q.includes(null)) return Infinity;
    const l = points.map(p => p[k]), vu = centile(l, .95) - centile(l, .05); return Math.abs(Math.log(Math.max(.02, Math.abs(q[1] - q[0])) / Math.max(.02, vu)));
  }, e = [0, 2].map(erreur), autre = axe === 0 ? 2 : 0;
  if (axe === null) return e[1] < .65 && e[0] > .9 ? 2 : e[0] < .65 && e[1] > .9 ? 0 : null; // relief indécis : la forme vue tranche, ou personne
  // Mesuré : un mur bien orienté a une erreur de .3 à .5 (le relief ne va pas jusqu'à ses bords), un mur mal orienté plus de 1,2.
  return e[axe / 2] > .9 && e[autre / 2] < .65 ? autre : axe;
}

// Deux murs de clartés très différentes (une crédence claire, le bois autour) sont deux surfaces, même à des distances proches.
const clarte = c => .3 * parseInt(c.slice(1, 3), 16) + .59 * parseInt(c.slice(3, 5), 16) + .11 * parseInt(c.slice(5, 7), 16);
export function contraste(a, b) { if (a.type !== 'mur' || b.type !== 'mur' || !a.couleur || !b.couleur) return false; const [x, y] = [clarte(a.couleur), clarte(b.couleur)]; return Math.max(x, y) > 1.6 * Math.max(8, Math.min(x, y)); }

// Frontière entre deux éléments : les pixels de A dont le voisin (dx, dy), à quelques pixels, appartient à B.
export function frontiere(bitsA, bitsB, [x0, y0, x1, y1], w, h, dx, dy, saut) {
  const l = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    if (!bitsA[y * w + x]) continue; const u = x + dx, v = y + dy;
    if (u < 0 || v < 0 || u >= w || v >= h || bitsA[v * w + u]) continue;
    for (let s = 1; s <= saut; s++) { const a = x + dx * s, b = y + dy * s; if (a < 0 || b < 0 || a >= w || b >= h) break; if (bitsB[b * w + a]) { l.push([x + dx * s / 2 + .5, y + dy * s / 2 + .5]); break; } }
  }
  return l;
}

// Point où le rayon d'un pixel perce un plan axe = valeur (repère : sol à 0, caméra à y = 1).
export function percer(vue, [u, v], axe, valeur) {
  const r = vue.rayon(u, v), o = axe === 1 ? 1 : 0; if (Math.abs(r[axe]) < 1e-6) return null;
  const t = (valeur - o) / r[axe]; return t > .05 && t < 500 ? [r[0] * t, r[1] * t + 1, r[2] * t] : null;
}

// La pièce se précise en plusieurs tours : chaque surface sûre corrige le nuage, qui place mieux les suivantes.
export function construirePiece(donnees, tours = 4) {
  let piece, avant = null; const suivi = [];
  for (let t = 0; t < tours; t++) {
    piece = unTour(donnees);
    const sures = [...piece.sols.map(id => ({ id, axe: 1, valeur: 0 })), ...piece.murs.filter(m => m.sur && !m.baie).flatMap(m => m.faces.map(f => ({ id: f.e.id, axe: m.axe, valeur: m.valeur }))), ...piece.plafonds.filter(p => p.sur).map(p => ({ id: p.id, axe: 1, valeur: p.valeur }))];
    const ecart = donnees.nuage.recaler(sures), cle = sures.map(s => s.id + s.valeur.toFixed(3)).join(); suivi.push({ surfaces: sures.length, ecart });
    if (cle === avant) break; avant = cle;
  }
  return { ...piece, suivi };
}

function unTour({ nuage, inventaire, largeur: W, hauteur: H }) {
  const { vue } = nuage, els = inventaire.elements.filter(e => !e.vu_par_vitre), bits = new Map(), saut = Math.max(4, Math.round(H * .012));
  const b = id => { if (!bits.has(id)) bits.set(id, decompresser(inventaire.masques[id])); return bits.get(id); };
  const sols = els.filter(e => e.type === 'sol'), sol = new Uint8Array(W * H); for (const e of [...sols, ...els.filter(e => e.type === 'tapis')]) b(e.id).forEach((v, i) => { if (v) sol[i] = 1; });

  // 1. Chaque surface verticale : son axe, sa distance d'après le nuage, puis d'après son contact avec le sol.
  const faces = [], baie = baieVue({ inventaire, nuage, W, H });
  for (const e of els.filter(e => VERTICAUX.has(e.type))) {
    const P = nuage.points(e.id); if (P.length < 6) continue;
    if (baie?.ids.has(e.id)) { faces.push({ e, axe: baie.axe, n: P.length, baie: true }); continue; }
    const lu = orientation(P); let axe = lu; if (e.type === 'mur' && !(e.hors_champ?.length && axe !== null)) axe = redresser(axe, P, ...[0, 2].map(k => vue.rayon(e.boite[k] / 1000 * W, (e.boite[1] + e.boite[3]) / 2000 * H)));
    if (axe === null) { faces.push({ e, axe: null, n: P.length }); continue; }
    const pied = frontiere(b(e.id), sol, cadre(inventaire.masques[e.id]), W, H, 0, 1, saut).map(p => percer(vue, p, 1, 0)).filter(Boolean).map(p => p[axe]);
    faces.push({ e, axe, seul: lu !== null && axe !== lu, n: P.length, nuage: mediane(P.map(p => p[axe])), pied: pied.length > 12 ? mediane(pied) : null, piedN: pied.length, disperse: pied.length > 12 ? centile(pied, .8) - centile(pied, .2) : null });
  }
  // 2. Les surfaces d'un même mur partagent un plan : on regroupe par axe et par distance proche.
  const murs = [];
  for (const f of faces.filter(f => f.axe !== null && !f.baie).sort((a, b) => b.n - a.n)) {
    // Un pan redressé est une cloison à lui seul : il ne se fond pas dans le mur du fond, un peu plus loin.
    const d = f.nuage, m = f.seul ? null : murs.filter(m => !m.faces[0].seul && !m.faces.some(g => contraste(g.e, f.e)) && m.axe === f.axe && Math.sign(m.nuage) === Math.sign(d)).map(m => ({ m, r: Math.abs(m.nuage / d - 1) })).filter(x => x.r < (f.axe === 0 ? .2 : .1)).sort((a, b) => a.r - b.r)[0]?.m;
    if (m) { m.faces.push(f); const t = m.faces.reduce((s, g) => s + g.n, 0); m.nuage = m.faces.reduce((s, g) => s + g.nuage * g.n, 0) / t; } else murs.push({ axe: f.axe, nuage: d, faces: [f] });
  }
  murs.sort((a, b) => b.faces.reduce((s, f) => s + f.n, 0) - a.faces.reduce((s, f) => s + f.n, 0));
  // Une vitre contenue dans une baie est dans le même mur qu'elle : vue à travers, sa distance ne dit rien.
  for (const m of murs) for (const f of m.faces.filter(f => f.e.parent)) { const h = murs.find(o => o !== m && o.faces.some(g => g.e.id === f.e.parent)); if (h) { h.faces.push(f); m.faces = m.faces.filter(g => g !== f); } }
  murs.splice(0, murs.length, ...murs.filter(m => m.faces.length));
  murs.forEach((m, i) => {
    m.id = `plan-mur-${i + 1}`;
    const pieds = m.faces.filter(f => f.pied !== null && Math.abs(f.pied / m.nuage - 1) < .25 && f.disperse < Math.abs(m.nuage) * .12);
    if (pieds.length) { const t = pieds.reduce((s, f) => s + f.piedN, 0); m.valeur = pieds.reduce((s, f) => s + f.pied * f.piedN, 0) / t; m.source = 'contact avec le sol'; m.sur = true; } else { m.valeur = m.nuage; m.source = 'nuage de points'; m.sur = false; }
  });

  // Un mur sûr absorbe les surfaces peu sûres, parallèles et proches : une fenêtre d'étage est sur le même mur.
  for (const m of murs.filter(m => m.sur)) for (const o of murs.filter(o => !o.sur && !o.faces[0]?.seul && o.axe === m.axe && Math.abs(o.nuage / m.valeur - 1) < .25 && Math.sign(o.nuage) === Math.sign(m.valeur))) { m.faces.push(...o.faces); o.faces = []; }
  murs.splice(0, murs.length, ...murs.filter(m => m.faces.length));
  // La baie est son propre mur, sûr : elle ferme la pièce de ce côté.
  if (baie) murs.push({ id: `plan-mur-${murs.length + 1}-baie`, axe: baie.axe, nuage: baie.valeur, valeur: baie.valeur, source: 'baie vitrée', sur: true, baie: true, ids: baie.ids, faces: faces.filter(f => f.baie) });

  // 3. Plafonds : hauteur lue sur la ligne commune avec un mur sûr, sinon dans le nuage.
  const plafonds = els.filter(e => e.type === 'plafond').map(e => {
    const P = nuage.points(e.id), base = mediane(P.map(p => p[1])), libre = plan(P), lignes = [];
    for (const m of murs.filter(m => m.sur)) for (const f of m.faces.filter(f => PORTEURS.has(f.e.type)))
      for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0]]) lignes.push(...frontiere(b(e.id), b(f.e.id), cadre(inventaire.masques[e.id]), W, H, dx, dy, saut).map(p => percer(vue, p, m.axe, m.valeur)).filter(Boolean).map(p => p[1]));
    const y = lignes.length > 25 ? mediane(lignes) : null, ok = y !== null && Math.abs(y / base - 1) < .2;
    return { id: e.id, e, axe: 1, nuage: base, valeur: ok ? y : base, source: ok ? 'ligne commune avec un mur' : 'nuage de points', sur: ok, lignes: lignes.length, pente: libre ? Math.acos(Math.min(1, Math.abs(libre.normale[1]))) * 180 / Math.PI : null, tenue: libre?.part };
  });
  // 4. Murs sans contact avec le sol : leur ligne commune avec un plafond sûr ou un mur sûr les place aussi.
  for (const m of murs.filter(m => !m.sur)) {
    const l = [];
    for (const f of m.faces) for (const p of plafonds.filter(p => p.sur)) l.push(...frontiere(b(p.id), b(f.e.id), cadre(inventaire.masques[p.id]), W, H, 0, 1, saut).map(q => percer(vue, q, 1, p.valeur)).filter(Boolean).map(q => q[m.axe]));
    const v = l.length > 25 ? mediane(l) : null;
    if (v !== null && Math.abs(v / m.nuage - 1) < .2 && centile(l, .8) - centile(l, .2) < Math.abs(v) * .1) { m.valeur = v; m.source = 'ligne commune avec un plafond'; m.sur = true; }
  }
  return { sols: sols.map(e => e.id), faces, murs, plafonds, NOMS };
}
