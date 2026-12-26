// Un objet fixé à un mur ne peut pas être derrière lui : le relief l'y met parfois (porte lue à travers son vitrage, ou posée sur
// un mur de côté). On le ramène sur le mur le long de ses rayons de vue : son aspect sur l'image ne change pas.
// Unités : hauteur de caméra ; la caméra est en [0, 1, 0]. Modifie les objets sur place et rend leurs noms.
export function contreLeMur(liste, { elements, faits, objets = liste }) {
  const par = new Map(elements.map(e => [e.id, e])), ramenes = [], trouver = id => faits.get(id) ?? objets.find(o => o.id === id);
  for (const o of liste) {
    const hote = par.get(o.id)?.fixe_a, w = hote && trouver(hote), mur = w?.panneau ?? w?.plan, sommets = o.pieces?.flatMap(q => q.triangles.flat());
    // Seuls les murs (axe 0 ou 2) : la caméra n'est pas à l'origine en hauteur.
    if (!mur || mur.axe === 1 || !sommets?.length) continue;
    const c = sommets.reduce((s, p) => s + p[mur.axe], 0) / sommets.length; if (!(c / mur.valeur > 1.03)) continue;
    const vers = ([x, y, z], f) => [x * f, 1 + (y - 1) * f, z * f], v = o.volume;
    if (v) {
      // Un objet en volume garde sa forme : une seule réduction.
      const f = mur.valeur / c * .995;
      o.pieces = o.pieces.map(q => ({ ...q, triangles: q.triangles.map(t => t.map(p => vers(p, f))) }));
      const [x, y, z] = vers([v.x, v.y, v.z], f); Object.assign(v, { x, y, z, l: v.l * f, h: v.h * f, p: v.p * f });
    } else {
      // Un ouvrage plat (porte) est projeté point par point sur le mur, chaque pièce un peu devant la précédente.
      const sur = i => p => p[mur.axe] / mur.valeur > 0 ? vers(p, mur.valeur / p[mur.axe] * (.995 - .002 * i)) : p;
      if (o.contour && o.plan) { const k = 2 - o.plan.axe; o.contour = o.contour.map(([u, y]) => { const p = [0, y, 0]; p[o.plan.axe] = o.plan.valeur; p[k] = u; const q = sur(0)(p); return [q[2 - mur.axe], q[1]]; }); }
      o.pieces = o.pieces.map((q, i) => ({ ...q, triangles: q.triangles.map(t => t.map(sur(i))) }));
      o.plan = { axe: mur.axe, valeur: mur.valeur };
    }
    ramenes.push(o.id);
  }
  return ramenes;
}

// Un petit objet vu (bougie, verre, livre…) ne reste jamais derrière la surface contre laquelle il est posé : si un ouvrage de
// structure (mur, cheminée, feu) le cache le long de son rayon de vue, il est ramené juste devant lui. Comme contreLeMur, la
// réduction se fait autour de la caméra : l'aspect sur l'image ne change pas.
const PETIT = .35;
function rayonTouche(O, r, [a, b, c]) {
  const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const p = [r[1] * e2[2] - r[2] * e2[1], r[2] * e2[0] - r[0] * e2[2], r[0] * e2[1] - r[1] * e2[0]], det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
  if (Math.abs(det) < 1e-12) return null;
  const s = [O[0] - a[0], O[1] - a[1], O[2] - a[2]], u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) / det; if (u < 0 || u > 1) return null;
  const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]], v = (r[0] * q[0] + r[1] * q[1] + r[2] * q[2]) / det;
  if (v < 0 || u + v > 1) return null;
  const t = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det; return t > 1e-9 ? t : null;
}
export function devantLesCaches(liste, { elements, vue, W, H, metre = 1 }) {
  const par = new Map(elements.map(e => [e.id, e])), O = [0, 1, 0], ramenes = [];
  const structures = liste.filter(o => o.pieces?.length && (['structure', 'feu'].includes(par.get(o.id)?.famille) || par.get(o.id)?.type === 'cheminée'));
  for (const o of liste) {
    const e = par.get(o.id), v = o.volume; if (!e?.boite || !v || Math.max(v.l, v.h, v.p) > PETIT * metre || o.pieces?.length === 0) continue;
    const r = vue.rayon((e.boite[0] + e.boite[2]) / 2 / 1000 * W, (e.boite[1] + e.boite[3]) / 2 / 1000 * H); if (!r) continue;
    const rr = r[0] * r[0] + r[1] * r[1] + r[2] * r[2], tc = ((v.x - O[0]) * r[0] + (v.y - O[1]) * r[1] + (v.z - O[2]) * r[2]) / rr; if (!(tc > 0)) continue;
    let tw = Infinity;
    for (const w of structures) { if (w === o) continue; for (const q of w.pieces) for (const tri of q.triangles) { const t = rayonTouche(O, r, tri); if (t !== null && t < tw) tw = t; } }
    if (!(tw < tc * .995)) continue;
    const tn = tw - .03 * metre / Math.sqrt(rr), f = tn / tc;
    if (!(f > 0 && f < 1)) continue;
    const vers = ([x, y, z]) => [x * f, O[1] + (y - O[1]) * f, z * f];
    o.pieces = o.pieces.map(q => ({ ...q, triangles: q.triangles.map(t => t.map(vers)) }));
    const [x, y, z] = vers([v.x, v.y, v.z]); Object.assign(v, { x, y, z, l: v.l * f, h: v.h * f, p: v.p * f });
    ramenes.push(o.id);
  }
  return ramenes;
}
