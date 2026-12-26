// La mezzanine vue d'en bas : sa balustrade est d'un seul tenant, même quand un tronçon n'est pas détouré, et ce qui est vu au-dessus
// d'elle se tient derrière, contre le mur du fond. Tout glisse le long du regard (caméra en (0, 1, 0)) : la photo ne change pas. Module pur.
import { pave, poser } from './formes.mjs';

const glisser = k => ([x, y, z]) => [x * k, 1 + (y - 1) * k, z * k];
const deplacer = (o, f) => { o.pieces = o.pieces.map(p => ({ ...p, triangles: p.triangles.map(t => t.map(f)) })); };

// Deux garde-corps horizontaux de l'étage, à la même hauteur, séparés par un vide : la même balustrade. Le plus lointain vient au plan
// du plus proche, et celui de gauche va jusqu'à celui de droite.
export function relierGardes(objets, { metre }) {
  const l = objets.filter(o => o.type === 'garde-corps' && o.ligne?.plan?.axe === 2 && !o.ligne.rampe && !o.ligne.verre && o.ligne.points.every(p => Math.abs(p[1] - o.ligne.points[0][1]) < .08 * metre) && o.ligne.points[0][1] > 1.6 * metre);
  const x = o => o.ligne.points.map(p => p[0]), relies = [];
  l.sort((a, b) => Math.min(...x(a)) - Math.min(...x(b)));
  for (let i = 0; i + 1 < l.length; i++) {
    const a = l[i], b = l[i + 1], [za, zb] = [a, b].map(o => o.ligne.plan.valeur);
    if (!(za < 0 && zb < 0) || Math.abs(za - zb) > .8 * metre || Math.abs(a.ligne.points[0][1] - b.ligne.points[0][1]) > .4 * metre) continue;
    const z = Math.max(za, zb), vide = Math.min(...x(b)) * z / zb - Math.max(...x(a)) * z / za;
    if (vide < .15 * metre || vide > 3 * metre) continue;
    for (const [o, avant] of [[a, za], [b, zb]]) { const k = z / avant; if (k === 1) continue; const f = glisser(k); o.ligne = { ...o.ligne, points: o.ligne.points.map(f), hauteur: o.ligne.hauteur * k, plan: { axe: 2, valeur: z } }; o.plan = o.ligne.plan; deplacer(o, f); }
    // Le tronçon manquant est un élément à part : ceux que la photo montre gardent leur étendue.
    const de = [...a.ligne.points].sort((p, q) => p[0] - q[0]).at(-1), jusque = [Math.min(...x(b)), de[1], z];
    const lisse = dy => poser(pave(jusque[0] - de[0], .028, .028), { position: [(de[0] + jusque[0]) / 2, de[1] + dy, z] });
    objets.push({ id: `balustrade-deduite-${relies.length + 1}`, type: 'garde-corps', deduit: true, plan: a.ligne.plan, ligne: { ...a.ligne, points: [de, jusque] }, pieces: [{ ...a.pieces[0], triangles: [...lisse(a.ligne.hauteur), ...lisse(.04)] }] });
    relies.push([a.id, b.id]);
  }
  return relies;
}

const RANGEMENTS = new Set(['bibliothèque', 'étagère', 'buffet', 'bureau']);
// Un rangement vu au-dessus de la rive d'une mezzanine est posé sur elle : contre le mur du fond, face à la pièce.
// refaire(o, volume) rend ses pièces à sa nouvelle taille.
export function rangerSurMezzanine(objets, { mezzanine, etendue, metre, refaire }) {
  if (!mezzanine?.dalle) return [];
  const { contour, y } = mezzanine.dalle, X = contour.map(p => p[0]), avant = -Math.min(...contour.map(p => p[1])), fond = etendue[2][0], ranges = [];
  for (const o of objets) {
    const v = o.volume; if (!v || !RANGEMENTS.has(o.type) || !(v.z < 0) || !(avant < 0) || !(fond < avant)) continue;
    const vers = avant / v.z, haut = 1 + (v.y + v.h - 1) * vers, u = v.x * vers;
    if (!(haut > y + .2 * metre) || u < Math.min(...X) || u > Math.max(...X)) continue;
    const p = Math.min(.4 * metre, v.p), k = (fond + p / 2 + .02) / v.z, bas = Math.max(y, 1 + (v.y - 1) * k), sommet = 1 + (v.y + v.h - 1) * k;
    if (!(k > 0) || sommet - bas < .3 * metre) continue;
    const l = Math.min(v.l * k, 2 * metre), demi = l / 2;
    o.volume = { ...v, x: Math.max(etendue[0][0] + demi, Math.min(etendue[0][1] - demi, v.x * k)), y: bas, z: v.z * k, l, h: Math.min(sommet - bas, 2.4 * metre), p, lacet: 0, fixe: true };
    o.pieces = refaire(o, o.volume); ranges.push(o.id);
  }
  return ranges;
}
