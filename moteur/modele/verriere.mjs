// La charpente d'une véranda vue du jardin : sans façade pour les porter, chaque vitre reçoit son cadre de métal sur son propre plan, les montants
// descendent au sol, des lisses les relient, des chevrons portent le toit vitré et une dalle fait le sol. Le verre reste ouvert au regard :
// on voit la pièce. Tout est lu sur la photo et sur le relief. Unité : hauteur de caméra. Module pur.
import { decompresser } from '../inventaire/masques.mjs';
import { estVerriere, metal } from '../inventaire/verriere.mjs';
import { centile, mediane, plan } from './nuage.mjs';
import { percerPlan } from './exterieur.mjs';
import { deprojeter, formeOuverture, rgb } from './interieur.mjs';
import { enveloppe } from './volume.mjs';

const moins = (a, b) => a.map((v, i) => v - b[i]), croix = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unite = a => { const L = Math.hypot(...a) || 1; return a.map(v => v / L); };

// Il ne neige pas dans la véranda : la nappe de neige est rabattue sous la dalle à l'intérieur de son contour [[x, z], …].
export function abriterDeLaNeige(objets) {
  const c = objets.find(o => o.interieur)?.interieur; if (!c) return;
  const dedans = (x, z) => c.reduce((d, [x0, z0], i) => { const [x1, z1] = c[(i + 1) % c.length]; return (z0 > z) !== (z1 > z) && x < x0 + (z - z0) / (z1 - z0) * (x1 - x0) ? !d : d; }, false);
  for (const o of objets) if (o.nappe) for (const q of o.pieces) q.triangles = q.triangles.map(t => t.map(p => dedans(p[0], p[2]) ? [p[0], Math.min(p[1], -.04), p[2]] : p));
}

// Profilé carré de section s allant de p à q.
export function barre(p, q, s) {
  const d = unite(moins(q, p)), u = unite(croix(d, Math.abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), v = croix(d, u);
  const coin = (o, i, j) => o.map((c, k) => c + s / 2 * (i * u[k] + j * v[k])), tour = o => [coin(o, -1, -1), coin(o, 1, -1), coin(o, 1, 1), coin(o, -1, 1)], a = tour(p), b = tour(q), quad = (x, y, z, t) => [[x, y, z], [x, z, t]];
  return [...[0, 1, 2, 3].flatMap(i => { const j = (i + 1) % 4; return quad(a[i], a[j], b[j], b[i]); }), ...quad(a[0], a[3], a[2], a[1]), ...quad(b[0], b[1], b[2], b[3])];
}
const contourEnBarres = (points, s) => points.flatMap((p, i) => barre(p, points[(i + 1) % points.length], s));
// Plans verticaux voisins réunis : les vitres d'une même paroi sont à la même distance. Le plan le mieux vu donne la sienne aux autres.
export function parois(vitres, ecart = .6) {
  const plans = [];
  for (const v of vitres.slice().sort((a, b) => b.n - a.n)) {
    const p = plans.find(p => p.axe === v.axe && Math.abs(p.valeur - v.valeur) < ecart);
    if (p) p.vitres.push(v); else plans.push({ axe: v.axe, valeur: v.valeur, vitres: [v] });
  }
  return plans;
}

export function batirVerriere({ nuage, inventaire, objets, W, H }) {
  const els = inventaire.elements.filter(e => !e.vu_par_vitre); if (!estVerriere(els)) return [];
  const { vue } = nuage, faits = new Set(objets.map(o => o.id)), montants = els.filter(metal), vitres = els.filter(e => (e.type === 'fenêtre' || e.type === 'porte vitrée') && !faits.has(e.id));
  // Le métal noir renvoie le ciel : sa vraie teinte est celle des montants les plus sombres.
  const teinte = [0, 1, 2].map(k => Math.round(centile(montants.map(e => rgb(e.couleur)[k]), .25))), out = [], debout = [], pans = [];
  // Le relief voit à travers le verre, pas à travers le métal : aucune vitre n'est plus loin que le montant le plus reculé.
  const tenus = montants.map(e => nuage.points(e.id)).filter(P => P.length >= 8).map(P => [mediane(P.map(p => p[0])), mediane(P.map(p => p[2]))]), loin = tenus.length ? Math.min(...tenus.map(q => q[1])) : -Infinity;
  const piece = (couleur, triangles, rugosite = .45) => ({ couleur, rugosite, triangles });
  for (const e of vitres) {
    const P = nuage.points(e.id); if (P.length < 8) continue;
    const pl = plan(P), y = mediane(P.map(p => p[1])), s = e.type === 'porte vitrée' ? .065 : .045;
    // Au-dessus de l'œil et couchée : une vitre du toit, sur son plan en pente.
    if (pl && y > 1.2 && Math.abs(pl.normale[1]) > .5) {
      const q = enveloppe(e.contour).map(([u, v]) => percerPlan(vue, [u / 1000 * W, v / 1000 * H], pl.normale, pl.centre)).filter(p => p && Math.hypot(p[0] - pl.centre[0], p[2] - pl.centre[2]) < 3);
      if (q.length > 2) { pans.push(e.id); out.push({ id: e.id, type: e.type, pieces: [piece(teinte, contourEnBarres(q, s))] }); }
      continue;
    }
    const xs = P.map(p => p[0]), zs = P.map(p => Math.max(loin, p[2])), etendue = l => centile(l, .9) - centile(l, .1), axe = etendue(zs) > 1.5 * etendue(xs) ? 0 : 2;
    debout.push({ e, axe, valeur: mediane(axe ? zs : xs), n: P.length, s });
  }
  const plans = parois(debout);
  for (const p of plans) {
    const k = 2 - p.axe, en = (u, y) => p.axe === 0 ? [p.valeur, y, u] : [u, y, p.valeur];
    for (const v of p.vitres) {
      const pts = deprojeter(vue, v.e.contour, p.axe, p.valeur, W, H); if (pts.length < 3) continue;
      const f = formeOuverture(pts, p.axe);
      // Sous l'œil, le bas d'une vitre est caché par les meubles : elle descend au sol.
      const bas = f.bas < 1 ? .04 : f.bas; if (!(f.b - f.a > .05) || !(f.haut - bas > .05) || f.b - f.a > 8) continue;
      v.a = f.a; v.b = f.b; v.haut = f.haut;
      const c = f.contour.map(([u, y], i) => en(u, i < 2 ? bas : y));
      out.push({ id: v.e.id, type: v.e.type, plan: { axe: p.axe, valeur: p.valeur }, pieces: [piece(teinte, contourEnBarres(c, v.s))] });
    }
    p.vitres = p.vitres.filter(v => v.a !== undefined); if (!p.vitres.length) continue;
    p.k = k; p.a = Math.min(...p.vitres.map(v => v.a)); p.b = Math.max(...p.vitres.map(v => v.b)); p.haut = centile(p.vitres.map(v => v.haut), .75);
  }
  const vus = plans.filter(p => p.vitres.length);
  // Les montants sont bâtis avec les autres poteaux ; ici on note seulement leur pied, pour que les lisses les rejoignent.
  const pieds = tenus.map(([x, z]) => ({ x, z }));
  if (!vus.length) return out;
  // Seuil et lisse haute de chaque paroi d'au moins deux vitres, jusqu'aux montants qu'elle porte.
  const lisses = [];
  for (const p of vus.filter(p => p.vitres.length > 1)) {
    const sur = pieds.filter(q => Math.abs((p.axe ? q.z : q.x) - p.valeur) < 1e-6), u = sur.map(q => p.axe ? q.x : q.z); p.a = Math.min(p.a, ...u); p.b = Math.max(p.b, ...u);
    const en = y => u0 => p.axe === 0 ? [p.valeur, y, u0] : [u0, y, p.valeur];
    for (const y of [.03, p.haut]) lisses.push(...barre(en(y)(p.a), en(y)(p.b), .06));
  }
  // Le toit vitré : des chevrons de la paroi de devant à celle du fond, seulement si la photo montre des vitres couchées.
  const faces = vus.filter(p => p.axe === 2 && p.vitres.length > 1).sort((a, b) => b.valeur - a.valeur), devant = faces[0], fond = faces.at(-1);
  if (devant && fond && devant !== fond) {
    if (pans.length) { const a = Math.max(devant.a, fond.a), b = Math.min(devant.b, fond.b), n = Math.max(1, Math.round((b - a) / .6)); if (b - a > .4) for (let i = 0; i <= n; i++) { const u = a + (b - a) * i / n; lisses.push(...barre([u, devant.haut, devant.valeur], [u, fond.haut, fond.valeur], .05)); } }
    for (const [u, v] of [[devant.a, fond.a], [devant.b, fond.b]]) lisses.push(...barre([u, devant.haut, devant.valeur], [v, fond.haut, fond.valeur], .065), ...barre([u, .03, devant.valeur], [v, .03, fond.valeur], .06));
    // La dalle du sol, entre les deux parois.
    const coins = [[devant.a, devant.valeur], [devant.b, devant.valeur], [fond.b, fond.valeur], [fond.a, fond.valeur]], sol = els.filter(e => e.type === 'chemin').sort((a, b) => b.aire - a.aire)[0];
    const haut = coins.map(([x, z]) => [x, .004, z]), bas = coins.map(([x, z]) => [x, -.03, z]), quad = (a, b, c, d) => [[a, b, c], [a, c, d]];
    out.push({ id: 'sol-de-veranda', type: 'terrasse', deduit: true, interieur: coins, pieces: [piece(rgb(sol?.couleur ?? '#6f6a64'), [...quad(...haut), ...[0, 1, 2, 3].flatMap(i => { const j = (i + 1) % 4; return quad(bas[i], bas[j], haut[j], haut[i]); })], .85)] });
  }
  if (lisses.length) out.push({ id: 'verriere-lisses', type: 'barres de fenêtre', deduit: true, pieces: [piece(teinte, lisses)] });
  return out;
}
