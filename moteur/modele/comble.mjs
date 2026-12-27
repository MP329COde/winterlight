// Pièce sous les toits : un pignon vu de face, deux pans de plafond en pente qui se rejoignent au faîtage. Module pur.
// Repère : sol à 0, caméra en (0, 1, 0). Le faîtage court vers le fond (axe Z) ; chaque pan vérifie y = faite − pente × |x − axe|.
import { prisme } from './contours.mjs';
import { centile, mediane, plan } from './nuage.mjs';

// plafonds : surfaces de construirePiece ({ id, e }) ; il faut un pan penché de chaque côté, qui descend vers l'extérieur.
export function lireComble({ plafonds, murs, nuage }) {
  const pans = [];
  for (const p of plafonds) {
    const P = nuage.points(p.id); if (P.length < 30) continue; const q = plan(P); if (!q) continue;
    const n = q.normale, angle = Math.acos(Math.min(1, Math.abs(n[1]))) * 180 / Math.PI, montee = -n[0] / n[1], cote = Math.sign(mediane(P.map(v => v[0])));
    if (angle < 25 || angle > 65 || Math.abs(n[0]) < Math.abs(n[2]) || Math.sign(montee) !== -cote) continue;
    pans.push({ id: p.id, cote, angle, P });
  }
  if (![-1, 1].every(c => pans.some(p => p.cote === c))) return null;
  const pente = Math.tan(mediane(pans.map(p => p.angle)) * Math.PI / 180);
  // L'axe du faîtage : au milieu des deux murs de côté quand on les connaît, sinon devant la caméra.
  const bords = [-1, 1].map(c => murs.filter(m => m.axe === 0 && Math.sign(m.valeur) === c).sort((a, b) => b.faces.reduce((s, f) => s + f.n, 0) - a.faces.reduce((s, f) => s + f.n, 0))[0]?.valeur);
  const axe = bords.every(v => v !== undefined) && Math.abs(bords[0] + bords[1]) < .4 * (bords[1] - bords[0]) ? (bords[0] + bords[1]) / 2 : 0;
  const faite = mediane(pans.flatMap(p => p.P.map(v => v[1] + pente * Math.abs(v[0] - axe))));
  return faite > 1.6 && faite < 7 ? { axe, pente, faite, pans: pans.map(({ id, cote }) => ({ id, cote })) } : null;
}

// Hauteur sous le toit à l'abscisse x.
export const sousComble = (c, x) => c.faite - c.pente * Math.abs(x - c.axe);

// Étendue en travers : sans mur de côté connu, le pan s'arrête à un muret bas.
export function largeurComble(c, [a, b], muret = .6) { const d = (c.faite - muret) / c.pente; return [Math.max(a, c.axe - d), Math.min(b, c.axe + d)]; }

// Un pan, du mur de côté au faîtage, entre les profondeurs z0 et z1 : quatre points de sa face vue.
export function penteDeComble(c, cote, x, [z0, z1]) {
  const s = [x, sousComble(c, x)], f = [c.axe, c.faite];
  return (cote < 0 ? [s, f] : [f, s]).flatMap(([u, y], i) => i ? [[u, y, z1], [u, y, z0]] : [[u, y, z0], [u, y, z1]]);
}

// La vitre d'un pignon suit le toit : points (x, y) de ses bords → le faîte de la vitre, un peu sous celui de la charpente.
export function faiteVitre(c, points) {
  const f = centile(points.map(([x, y]) => y + c.pente * Math.abs(x - c.axe)), .97); return f > c.faite - 1.2 ? Math.min(f, c.faite - .06) : null;
}

// Coupe un contour (u, y) par le toit de faîte « faite » ; rend le contour restant.
export function souslaPente(contour, c, faite = c.faite) {
  let q = contour.slice();
  for (const sens of [-1, 1]) {
    // Demi-plan sous le pan : y + pente × sens × (u − axe) <= faite.
    const d = ([u, y]) => y + c.pente * sens * (u - c.axe) - faite, r = [];
    q.forEach((a, i) => { const b = q[(i + 1) % q.length], da = d(a), db = d(b); if (da <= 1e-9) r.push(a); if (da * db < -1e-12) r.push([a[0] + (b[0] - a[0]) * da / (da - db), a[1] + (b[1] - a[1]) * da / (da - db)]); });
    q = r;
  }
  return q;
}

// Un mur sous le toit : son haut suit « toit(u) », et chaque trou (convexe : contour, sinon rectangle) est retiré bande par bande.
export function murSousToit([a, b], [bas, haut], trous, epaisseur, toit, faitage = null) {
  const x = [...new Set([a, b, ...(faitage === null ? [] : [faitage]), ...trous.flatMap(t => t.contour ? t.contour.map(p => p[0]) : [t.a, t.b])].filter(v => v >= a && v <= b))].sort((p, q) => p - q), tris = [];
  const tranche = (t, u) => { if (!t.contour) return [t.bas, t.haut]; const l = []; t.contour.forEach((p, i) => { const q = t.contour[(i + 1) % t.contour.length]; if (Math.abs(q[0] - p[0]) > 1e-9 && u >= Math.min(p[0], q[0]) - 1e-9 && u <= Math.max(p[0], q[0]) + 1e-9) l.push(p[1] + (q[1] - p[1]) * (u - p[0]) / (q[0] - p[0])); }); return l.length ? [Math.min(...l), Math.max(...l)] : [bas, bas]; };
  for (let i = 0; i + 1 < x.length; i++) {
    const g = x[i], d = x[i + 1]; if (d - g < 1e-4) continue;
    const bords = [g + 1e-7, d - 1e-7], plafond = bords.map(u => Math.max(bas, Math.min(haut, toit(u))));
    const bande = (y0, y1) => { const h = y1.map((v, k) => Math.max(y0[k], Math.min(v, plafond[k]))); if (h[0] - y0[0] < 1e-4 && h[1] - y0[1] < 1e-4) return; const q = [[g, y0[0]], [d, y0[1]], [d, h[1]], [g, h[0]]].filter((p, i, l) => Math.hypot(p[0] - l.at(i - 1)[0], p[1] - l.at(i - 1)[1]) > 1e-5); if (q.length > 2) tris.push(...prisme(q, epaisseur)); };
    let y = [bas, bas];
    for (const t of trous.filter(t => t.a < (g + d) / 2 && t.b > (g + d) / 2).sort((p, q) => p.bas - q.bas)) { const [p, q] = bords.map(u => tranche(t, u)); bande(y, [p[0], q[0]]); y = [Math.max(y[0], p[1]), Math.max(y[1], q[1])]; }
    bande(y, plafond);
  }
  return tris;
}
