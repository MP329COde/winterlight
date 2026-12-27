// Le sens d'un lit : sa tête est là où sont les oreillers, et il est posé parallèle aux murs. Module pur.
import { pave, poser } from './formes.mjs';
import { epouser } from './garnir.mjs';
import { centile, mediane } from './nuage.mjs';

// lit : points [x, y, z] vus du lit et de ce qui le couvre ; oreillers : liste de points [x, y, z] (un par coussin) ;
// bornes : [[x0, x1], _, [z0, z1]] de la pièce. Unités internes, metre par mètre. Rend { x, y, z, l, h, p, lacet } ou null.
export function poserLit({ lit, oreillers, bornes, metre }) {
  if (lit.length < 40 || oreillers.length < 2) return null;
  const milieu = k => (centile(lit.map(p => p[k]), .05) + centile(lit.map(p => p[k]), .95)) / 2, ecart = [0, 2].map(k => mediane(oreillers.map(p => p[k])) - milieu(k));
  if (Math.hypot(...ecart) < .2 * metre) return null;
  const i = Math.abs(ecart[0]) >= Math.abs(ecart[1]) ? 0 : 1, a = [0, 2][i], b = 2 - a, tete = Math.sign(ecart[i]);
  // En long : du pied vu à la tête, qui va jusqu'au plus loin des oreillers.
  const long = lit.map(p => p[a] * tete), pied = centile(long, .03), bout = Math.max(centile(long, .97), ...oreillers.map(p => p[a] * tete + .2 * metre));
  const p = Math.max(1.9 * metre, Math.min(2.4 * metre, bout - pied));
  let centreLong = (pied + p / 2) * tete;
  // Une tête de lit proche d'un mur le touche ; elle ne le traverse jamais.
  const mur = bornes?.[a]?.[tete < 0 ? 0 : 1];
  if (mur !== undefined) { const jeu = (mur - centreLong) * tete - p / 2; if (jeu < .35 * metre) centreLong = mur - tete * (p / 2 + .02 * metre); }
  // En travers : le côté tourné vers l'appareil se voit, l'autre est caché par le lit lui-même.
  const travers = lit.map(q => q[b]), t0 = centile(travers, .03), t1 = centile(travers, .97), l = Math.max(1.4 * metre, Math.min(1.8 * metre, t1 - t0));
  const centreTravers = b === 2 ? t1 - l / 2 : Math.abs(t0) < Math.abs(t1) ? t0 + l / 2 : t1 - l / 2;
  // Le dessus de la literie est aux deux tiers de la tête de lit du meuble (0,64 pour 1,25 m).
  const h = Math.max(.8 * metre, Math.min(1.4 * metre, centile(lit.map(q => q[1]), .75) * 1.25 / .66));
  // Le pied du meuble est son +z.
  const vers = [0, 0]; vers[i] = -tete;
  const c = []; c[a] = centreLong; c[b] = centreTravers;
  return { x: c[0], y: 0, z: c[2], l, h, p, lacet: Math.atan2(vers[0], vers[1]) * 180 / Math.PI, tete: true };
}

// La forme du meuble de l'application, vue de loin : un matelas dont le dessus est à 0,64 pour 1,25 de haut, et sa tête de lit. Mètres.
export const DESSUS = .69 / 1.25; // bandeau du pied compris : une étoffe posée passe au-dessus
export function formeLit({ l, h, p, couleur }) {
  const bloc = (w, y, e, d, z) => poser(pave(w, e, d), { position: [0, y, z] });
  return [{ couleur, rugosite: .8, triangles: [...bloc(l * .95, h * .2, h * (DESSUS - .2), p * .94, 0), ...bloc(l, 0, h * .92, .09, -p / 2 + .05), ...bloc(l, 0, h * .5, .09, p / 2 - .05)] }];
}

// Ce qui est sur le lit : les oreillers sur le matelas, puis les étoffes qui épousent le lit et les oreillers, la plus claire (la literie) d'abord.
export function garnirLit(objets, { inventaire, vue, W, H, metre, blanc = null }) {
  const par = new Map(inventaire.elements.map(e => [e.id, e])), clarte = c => .3 * c[0] + .59 * c[1] + .11 * c[2];
  for (const s of objets.filter(o => o.type === 'lit' && o.volume?.tete)) {
    const v = s.volume, dessus = v.y + v.h * DESSUS, a = v.lacet * Math.PI / 180, c = Math.cos(a), si = Math.sin(a), siens = o => (o.support ?? par.get(o.id)?.pose_sur) === s.id;
    const dans = (x, z, jeu) => { const dx = x - v.x, dz = z - v.z; return Math.abs(c * dx - si * dz) < v.l / 2 + jeu && Math.abs(si * dx + c * dz) < v.p / 2 + jeu; };
    const oreillers = objets.filter(o => o.type === 'coussin' && o.volume && (siens(o) || dans(o.volume.x, o.volume.z, .25 * metre)));
    // Ils gardent leur place vue ; seul un oreiller enfoncé dans le matelas est remonté dessus.
    for (const o of oreillers) {
      const w = o.volume, monte = Math.max(0, dessus - w.y);
      o.pieces = o.pieces.map(q => ({ ...q, triangles: q.triangles.map(tr => tr.map(([x, y, z]) => [x, y + monte, z])) })); o.volume = { ...w, y: w.y + monte, fixe: true }; o.support = s.id;
    }
    let appui = [s, ...oreillers].flatMap(o => o.pieces.flatMap(q => q.triangles));
    const etoffes = objets.filter(o => o.type === 'plaid' && o.volume && siens(o)).sort((p, q) => clarte(q.pieces[0].couleur) - clarte(p.pieces[0].couleur));
    for (const o of etoffes) {
      // La literie claire prend sa teinte éclairée : ses plis et le bois voisin la brunissent.
      const clair = blanc && clarte(o.pieces[0].couleur) > 110 ? blanc(o.id) : null; if (clair) o.pieces = [{ ...o.pieces[0], couleur: clair }];
      const triangles = epouser(appui, inventaire.masques?.[o.id], vue, W, H, metre); if (!triangles) continue;
      const P = triangles.flat(), [x0, y0, z0] = [0, 1, 2].map(k => P.reduce((m, p) => Math.min(m, p[k]), Infinity)), [x1, y1, z1] = [0, 1, 2].map(k => P.reduce((m, p) => Math.max(m, p[k]), -Infinity));
      o.volume = { ...o.volume, x: (x0 + x1) / 2, y: y0, z: (z0 + z1) / 2, l: x1 - x0, h: y1 - y0, p: z1 - z0, lacet: 0, fixe: true }; o.support = s.id; o.pieces = [{ ...o.pieces[0], triangles }]; appui = [...appui, ...triangles];
    }
  }
}
