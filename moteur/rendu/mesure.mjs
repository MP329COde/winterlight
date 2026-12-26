// Note du placement : chaque élément comparé à son masque. Sur la photo, le masque d'une fenêtre contient sa vitre et celui
// d'un garde-corps contient ses vides : on les mesure donc pleins, dans un second rendu qui ne sert qu'à eux.
import { comparerElement, comparerScene } from './comparer.mjs';
import { boites } from './positions.mjs';
import { rendre } from './triangles.mjs';

const PLEINS = new Set(['fenêtre', 'porte vitrée', 'garde-corps']);
// Surface pleine d'un élément ajouré : le panneau entre son tracé bas et son tracé haut.
function emprise(o) {
  if (o.type !== 'garde-corps' || !o.ligne) return o.pieces.flatMap(p => p.triangles);
  const { points, hauteur } = o.ligne, r = []; for (let i = 0; i + 1 < points.length; i++) { const [a, b] = [points[i], points[i + 1]], [c, d] = [b, a].map(p => [p[0], p[1] + hauteur, p[2]]); r.push([a, b, c], [a, c, d]); } return r;
}
// triangles : ceux du rendu principal, { p, couleur, id } ; image : ce rendu.
export function mesurer({ objets, masques, camera, largeur: W, hauteur: H, triangles, image }) {
  const cmp = comparerScene(masques, image.ids, objets.map(o => o.id), W, H), num = new Set(objets.map((o, i) => PLEINS.has(o.type) && masques[o.id] ? i : -1).filter(i => i >= 0)), nommer = b => new Map([...b].map(([i, q]) => [objets[i].id, q])); cmp.boites = nommer(boites(image.ids, W, H)); if (!num.size) return cmp;
  const second = rendre([...triangles.filter(t => !num.has(t.id)), ...[...num].flatMap(i => emprise(objets[i]).map(q => ({ p: q.map(v => [v[0], v[1] - 1, v[2]]), couleur: [0, 0, 0], id: i })))], camera, W, H, {});
  for (const [id, q] of nommer(boites(second.ids, W, H, i => num.has(i)))) cmp.boites.set(id, q);
  let somme = 0, poids = 0; const aires = Object.fromEntries(Object.entries(masques).map(([id, m]) => { let n = 0; for (let k = 1; k < m.plages.length; k += 2) n += m.plages[k]; return [id, n]; }));
  for (const i of num) { const id = objets[i].id, r = new Uint8Array(W * H); let n = 0; for (let k = 0; k < r.length; k++) if (second.ids[k] === i) { r[k] = 1; n++; } if (n) { cmp.elements[id] = comparerElement(masques[id], r); const a = cmp.absents.indexOf(id); if (a >= 0) cmp.absents.splice(a, 1); } }
  for (const [id, e] of Object.entries(cmp.elements)) { const p = Math.sqrt(aires[id]); somme += e.iou * p; poids += p; } return { ...cmp, moyenne: poids ? somme / poids : 0, stricte: cmp.moyenne };
}
