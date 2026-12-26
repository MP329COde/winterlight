// Une table entourée de chaises : leurs pieds touchent le sol à la vue de tous, alors qu'ils cachent ceux de la table.
// La rangée de chaises du premier plan donne l'axe et la distance de la table ; chaque chaise lui fait face. Module pur.
import { percer } from './piece.mjs';

// Droite portée par le plus de points : { d, n, c, dans } (direction, normale vers le fond, point, indices alignés).
export function rangee(points, tolerance) {
  let mieux = null; for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) {
    const [a, b] = [points[i], points[j]], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < tolerance * 2) continue; const d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const e = points.map(p => Math.abs((p[0] - a[0]) * d[1] - (p[1] - a[1]) * d[0])), dans = e.flatMap((v, k) => v < tolerance ? [k] : []), s = dans.reduce((t, k) => t + e[k], 0);
    if (!mieux || dans.length > mieux.dans.length || dans.length === mieux.dans.length && s < mieux.s) mieux = { dans, s };
  }
  if (!mieux) return null; const P = mieux.dans.map(k => points[k]), c = [0, 1].map(k => P.reduce((s, p) => s + p[k], 0) / P.length); let xx = 0, zz = 0, xz = 0; for (const p of P) { const x = p[0] - c[0], z = p[1] - c[1]; xx += x * x; zz += z * z; xz += x * z; }
  const a = Math.atan2(2 * xz, xx - zz) / 2, d = [Math.cos(a), Math.sin(a)], n = [-d[1], d[0]], s = n[0] * c[0] + n[1] * c[1] < 0 ? -1 : 1; return { d, n: n.map(v => v * s), c, dans: mieux.dans };
}
const angle = (x, z) => Math.atan2(x, z) * 180 / Math.PI;

// Une chaise a sa taille de chaise : cachée par la table ou mesurée de biais, elle n'est ni un fil ni un tabouret, et ses pieds touchent le plancher.
export function taillerChaise(v, { metre: m, plancher = false }) {
  const borne = (x, a, b) => Math.max(a * m, Math.min(b * m, x));
  if (plancher && v.y > 0 && v.y < .7 * m) { v.h += v.y; v.y = 0; }
  v.l = borne(v.l, .44, .55); v.p = borne(v.p, .44, .55); v.h = borne(v.h, .9, 1.1); return v;
}

// Les chaises des longs côtés d'une table sont tournées de la même façon, en miroir d'un bord à l'autre : l'écart le plus
// partagé avec « face à la table » vaut pour toutes (une silhouette seule, à moitié cachée, met souvent une chaise de profil).
export function accorderChaises(objets, { metre: m }) {
  const tour = a => ((a % 360) + 540) % 360 - 180, faites = new Set();
  for (const { volume: t } of objets.filter(o => o.type === 'table à manger' && o.volume)) {
    const a = (t.lacet ?? 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), long = t.p >= t.l ? 1 : 0, axes = [[c, -s], [s, c]], court = axes[1 - long], demi = [t.l / 2, t.p / 2];
    const rang = objets.flatMap(o => {
      if (o.type !== 'chaise' || o.modele || !o.volume || faites.has(o)) return []; const d = [o.volume.x - t.x, o.volume.z - t.z], u = d[0] * axes[long][0] + d[1] * axes[long][1], w = d[0] * court[0] + d[1] * court[1];
      if (Math.abs(u) > demi[long] + .2 * m || Math.abs(w) < demi[1 - long] - .25 * m || Math.abs(w) > demi[1 - long] + .9 * m) return [];
      const cote = Math.sign(w), face = angle(-cote * court[0], -cote * court[1]); return [{ o, cote, face, ecart: tour((o.volume.lacet ?? 0) - face) * cote }];
    });
    if (rang.length < 3) continue; const somme = e => rang.reduce((n, q) => n + Math.abs(tour(q.ecart - e)), 0), commun = rang.map(q => q.ecart).sort((x, y) => somme(x) - somme(y))[0];
    for (const { o, cote, face } of rang) {
      const v = o.volume, lacet = tour(face + cote * commun), b = tour(lacet - (v.lacet ?? 0)) * Math.PI / 180, k = Math.cos(b), n = Math.sin(b); faites.add(o);
      o.pieces = o.pieces.map(p => ({ ...p, triangles: p.triangles.map(q => q.map(([x, y, z]) => [v.x + (x - v.x) * k + (z - v.z) * n, y, v.z - (x - v.x) * n + (z - v.z) * k])) })); o.volume = { ...v, lacet };
    }
  }
}

// Rend Map id → volume partiel { x, y, z, lacet, … } pour la table et ses chaises. m = unités par mètre.
export function attabler({ elements, vue, W, H, metre: m }) {
  const out = new Map(), px = (u, v) => [u / 1000 * W, v / 1000 * H];
  for (const t of elements.filter(e => e.type === 'table à manger' && !e.vu_par_vitre && !e.hors_champ?.length)) {
    const [u0, y0, u1, y1] = t.boite, C = elements.filter(c => c.type === 'chaise' && !c.vu_par_vitre && !c.masque_par && !out.has(c.id) && (c.boite[0] + c.boite[2]) / 2 > u0 - 15 && (c.boite[0] + c.boite[2]) / 2 < u1 + 15 && c.boite[3] > y1 - (y1 - y0) * .3);
    const pieds = C.map(c => percer(vue, px((c.boite[0] + c.boite[2]) / 2, c.boite[3]), 1, 0)), vus = C.flatMap((c, k) => pieds[k] ? [{ c, p: [pieds[k][0], pieds[k][2]] }] : []); if (vus.length < 3) continue;
    const r = rangee(vus.map(v => v.p), .22 * m); if (!r || r.dans.length < 3) continue; const { d, n, c } = r, prof = .95 * m, recul = .3 * m + prof / 2, o = [c[0] + n[0] * recul, c[1] + n[1] * recul];
    // Bouts de la table : là où les rayons de ses bords coupent son axe.
    const bout = u => { const q = vue.rayon(...px(u, (y0 + y1) / 2)), den = q[0] * n[0] + q[2] * n[1], k = (o[0] * n[0] + o[1] * n[1]) / den; return k > 0 && Number.isFinite(k) ? (q[0] * k - o[0]) * d[0] + (q[2] * k - o[1]) * d[1] : null; }, a = bout(u0), b = bout(u1); if (a === null || b === null) continue;
    const l = Math.abs(b - a); if (l < 1.1 * m || l > 6 * m) continue; const s = (a + b) / 2, x = o[0] + d[0] * s, z = o[1] + d[1] * s; out.set(t.id, { x, z, y: 0, l, p: prof, lacet: angle(-d[1], d[0]) });
    vus.forEach(({ c: e, p }, k) => {
      const e1 = (p[0] - x) * d[0] + (p[1] - z) * d[1], depasse = Math.max(u0 - e.boite[0], e.boite[2] - u1) > .25 * (e.boite[2] - e.boite[0]);
      // Au bout de la table, une chaise la regarde dans sa longueur ; ailleurs, elle est rangée le long du bord.
      if (r.dans.includes(k) && !depasse) { out.set(e.id, { x: p[0] + n[0] * .25 * m, z: p[1] + n[1] * .25 * m, y: 0, lacet: angle(n[0], n[1]) }); return; }
      if (Math.abs(e1) < l * .3) return; const w = Math.sign(e1), q = l / 2 + .05 * m; out.set(e.id, { x: x + d[0] * w * q, z: z + d[1] * w * q, y: 0, lacet: angle(-d[0] * w, -d[1] * w) });
    });
  }
  return out;
}
