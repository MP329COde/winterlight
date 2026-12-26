// Pignon croisé : au-dessus d'un porche, le bord bas d'un toit vu en photo monte en pointe puis redescend (« Λ »). Le toit lu comme un seul pan
// reçoit alors un petit toit à deux versants, avancé sur le porche, avec son entrait et son poinçon.
import { decompresser } from '../inventaire/masques.mjs';
import { rgb } from './interieur.mjs';
import { mediane } from './nuage.mjs';
import { percer } from './piece.mjs';

// Pointes du bord bas d'un masque : [{ gauche, pointe, droite }] en pixels. Chaque branche monte d'au moins un quart de la hauteur du toit,
// couvre au moins un douzième de sa largeur et reste à peu près droite.
export function pointes(masque) {
  const bits = decompresser(masque), { w: W, h: H } = masque, bas = new Array(W).fill(-1); let x0 = W, x1 = -1, y0 = H, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (bits[y * W + x]) { bas[x] = y; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < 0) return [];
  const large = x1 - x0, haut = y1 - y0, r = Math.max(1, Math.round(large / 200)), lisse = bas.map((v, x) => v < 0 ? -1 : mediane(bas.slice(Math.max(0, x - r), x + r + 1).filter(u => u >= 0))), trouves = [];
  // Le bout d'une branche : là où le bord cesse de descendre, ou descend bien moins vite qu'en moyenne (il rejoint la gouttière).
  const p = Math.max(3, Math.round(large * .03)), bout = (x, s) => { let k = x; while (true) { const n = k + s, loin = lisse[n + s * p] ?? -1; if (n < x0 || n > x1 || lisse[n] < 0 || lisse[n] < lisse[k] - haut * .06) return k; k = n; const fait = Math.abs(k - x); if (fait >= p && loin >= 0 && (lisse[k + s * p] - lisse[k]) / p < .4 * (lisse[k] - lisse[x]) / fait) return k; } };
  const droite = (a, b) => [.3, .5, .7].every(t => { const x = Math.round(a + (b - a) * t); return Math.abs(lisse[x] - (lisse[a] + (lisse[b] - lisse[a]) * t)) < haut * .12; });
  const ordre = []; for (let x = x0 + 1; x < x1; x++) if (lisse[x] >= 0) ordre.push(x); ordre.sort((a, b) => lisse[a] - lisse[b]);
  for (const x of ordre) {
    if (trouves.some(t => x >= t.gauche[0] && x <= t.droite[0])) continue;
    const g = bout(x, -1), d = bout(x, 1); if (![g, d].every(k => lisse[k] - lisse[x] >= haut * .25 && Math.abs(k - x) >= large / 12) || !droite(x, g) || !droite(x, d)) continue;
    // Le toit continue de part et d'autre : sinon la pointe est le pignon même de la maison, que la façade porte déjà.
    if (g - x0 < large * .08 || x1 - d < large * .08) continue;
    trouves.push({ gauche: [g, lisse[g]], pointe: [x, lisse[x]], droite: [d, lisse[d]] });
  }
  return trouves;
}

// Pavé à huit coins (deux faces de quatre points qui se correspondent), faces tournées vers l'extérieur.
export function pave(a, b) {
  const p = [...a, ...b], centre = [0, 1, 2].map(k => p.reduce((t, q) => t + q[k], 0) / 8), tris = [];
  for (const f of [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) for (const t of [[f[0], f[1], f[2]], [f[0], f[2], f[3]]]) {
    const [u, v, w] = t.map(i => p[i]), e = v.map((x, k) => x - u[k]), g = w.map((x, k) => x - u[k]), n = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]];
    tris.push(n.reduce((s, x, k) => s + x * (u[k] - centre[k]), 0) < 0 ? [u, w, v] : [u, v, w]);
  }
  return tris;
}

export function pignonsCroises({ inventaire, objets, vue, W, H, metre }) {
  // Les colonnes de l'image déjà couvertes par un mur à pignon.
  const pris = objets.filter(o => o.pignon && o.panneau).map(o => { const u = o.panneau.contour.map(([u, y]) => vue.pixel(o.panneau.axe === 0 ? [o.panneau.valeur, y - 1, u] : [u, y - 1, o.panneau.valeur])).filter(Boolean).map(p => p[0]); return [Math.min(...u), Math.max(...u)]; });
  const r = [];
  for (const t of inventaire.elements.filter(e => e.type === 'toit' && !e.vu_par_vitre && inventaire.masques[e.id])) {
    for (const [n, q] of pointes(inventaire.masques[t.id]).slice(0, 2).entries()) {
      if (pris.some(([a, b]) => q.pointe[0] > a && q.pointe[0] < b)) continue;
      // La façade du pignon passe par les poteaux qui le portent, sinon par le mur vu dessous.
      const sous = o => { const e = inventaire.elements.find(e => e.id === o.id); if (!e) return false; const x = (e.boite[0] + e.boite[2]) / 2000 * W; return x > q.gauche[0] && x < q.droite[0]; };
      const poteaux = objets.filter(o => o.type === 'poteau' && o.volume && sous(o)).map(o => o.volume.z);
      const murs = objets.filter(o => o.panneau?.axe === 2 && o.type === 'mur').map(o => o.panneau.valeur + .6 * metre);
      const z = poteaux.length ? Math.max(...poteaux) + .15 * metre : murs.length ? Math.max(...murs) : null; if (z === null) continue;
      const [g, s, d] = [q.gauche, q.pointe, q.droite].map(p => percer(vue, p, 2, z)); if (!g || !s || !d) continue;
      const pieds = (g[1] + d[1]) / 2, large = d[0] - g[0]; if (!(large > .8 * metre && large < 12 * metre && s[1] - pieds > .3 * metre && s[1] < 9 * metre)) continue;
      const fond = z - Math.max(1.2 * metre, Math.min(3.5 * metre, large * .7)), ep = .14 * metre, neige = .2 * metre;
      const G = [g[0], pieds, z], D = [d[0], pieds, z], S = [s[0], s[1], z], a = (p, dy, dz) => [p[0], p[1] + dy, dz ?? p[2]];
      // Un versant : du bout bas à la pointe, de la façade au fond.
      const versant = (B, dessous, dessus) => pave([a(B, dessous, z + .2 * metre), a(S, dessous, z + .2 * metre), a(S, dessous, fond), a(B, dessous, fond)], [a(B, dessus, z + .2 * metre), a(S, dessus, z + .2 * metre), a(S, dessus, fond), a(B, dessus, fond)]);
      const poutre = (p, u, e = .16 * metre) => pave([a(p, 0, z), a(u, 0, z), a(u, -e, z), a(p, -e, z)], [a(p, 0, z - e), a(u, 0, z - e), a(u, -e, z - e), a(p, -e, z - e)]);
      const poincon = pave([[s[0] - .08 * metre, pieds, z], [s[0] + .08 * metre, pieds, z], [s[0] + .08 * metre, s[1] - .1 * metre, z], [s[0] - .08 * metre, s[1] - .1 * metre, z]], [[s[0] - .08 * metre, pieds, z - .16 * metre], [s[0] + .08 * metre, pieds, z - .16 * metre], [s[0] + .08 * metre, s[1] - .1 * metre, z - .16 * metre], [s[0] - .08 * metre, s[1] - .1 * metre, z - .16 * metre]]);
      const couleur = rgb(t.couleur), clair = .299 * couleur[0] + .587 * couleur[1] + .114 * couleur[2] > 110, bois = rgb(inventaire.elements.find(e => e.type === 'poteau')?.couleur ?? '#6b4a2e');
      r.push({ id: `${t.id}-pignon${n ? `-${n + 1}` : ''}`, type: 'toit', deduit: true, dehors: true, pieces: [
        { couleur: clair ? [58, 48, 42] : couleur, rugosite: .8, triangles: [...versant(G, -ep, 0), ...versant(D, -ep, 0)] },
        ...(clair ? [{ couleur, rugosite: .95, triangles: [...versant(G, 0, neige), ...versant(D, 0, neige)] }] : []),
        { couleur: bois, rugosite: .8, triangles: [...poutre(a(G, -ep), a(S, -ep)), ...poutre(a(S, -ep), a(D, -ep)), ...poutre(G, D), ...poincon] }] });
    }
  }
  return r;
}
