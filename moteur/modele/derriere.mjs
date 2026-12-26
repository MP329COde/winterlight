// Ce que la photo montre derrière une vitre, vu du dehors : le mur est percé, une petite pièce éclairée prend place derrière,
// et l'escalier qu'on y voit monte vraiment. Module pur ; unité : hauteur de caméra.
import { mainCourante } from './lineaires.mjs';
import { percer } from './piece.mjs';
import { voleeOuverte } from './volee.mjs';

const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), borne = (v, a, b) => Math.max(a, Math.min(b, v));
const PENTE = .72, quad = (a, b, c, d) => [[a, b, c], [a, c, d], [a, c, b], [a, d, c]];

// Pied et tête d'une volée qui s'éloigne de la vitre : le pied touche le plancher, la tête est sur la pente d'un escalier courant.
// rayon(u, v) → { y, d } à une profondeur donnée ; tout est ramené au plan (profondeur, hauteur).
export function monter(yA, yB, { sol, metre, max = 2.6 }) {
  // yA, yB : hauteur du rayon du bas et du rayon du haut à la profondeur d, sous la forme { a, b } → a + b × d.
  const d0 = borne(yA.b < -1e-4 ? (sol - yA.a) / yA.b : .5 * metre, .25 * metre, 2.5 * metre), k = PENTE - yB.b, d1 = k > .05 ? (yB.a - sol + PENTE * d0) / k : d0 + 2 * metre;
  const h = borne((d1 - d0) * PENTE, .6 * metre, max * metre); return { d0, d1: d0 + h / PENTE, h };
}

export function derriereVitres(objets, { inventaire, vue, W, H, metre }) {
  const ajouts = [], parVitre = new Map(), px = (x, y) => [x / 1000 * W, y / 1000 * H];
  for (const e of inventaire.elements.filter(e => e.vu_par_vitre && e.type === 'escalier' && e.contour?.length > 2)) {
    const c = [(e.boite[0] + e.boite[2]) / 2, (e.boite[1] + e.boite[3]) / 2], o = objets.filter(o => o.baie && o.type !== 'porte').find(o => { const b = inventaire.elements.find(i => i.id === o.id)?.boite; return b && c[0] > b[0] && c[0] < b[2] && c[1] > b[1] && c[1] < b[3]; }); if (o && !parVitre.has(o)) parVitre.set(o, e);
  }
  for (const [o, e] of parVitre) {
    const { axe, valeur, contour } = o.baie, k = 2 - axe, sens = axe === 2 ? -1 : Math.sign(valeur), u = contour.map(p => p[0]), y = contour.map(p => p[1]), [a, b, bas, haut] = [Math.min(...u), Math.max(...u), Math.min(...y), Math.max(...y)], m = .015 * metre;
    const mur = objets.find(w => w.panneau?.axe === axe && Math.abs(w.panneau.valeur - valeur) < .3 * metre && Math.min(...w.panneau.contour.map(p => p[0])) < a && Math.max(...w.panneau.contour.map(p => p[0])) > b && Math.min(...w.panneau.contour.map(p => p[1])) < bas && Math.max(...w.panneau.contour.map(p => p[1])) > haut); if (!mur) continue;
    // Un point de la photo, à la profondeur d derrière la vitre.
    const a_ = (x, yy, d) => percer(vue, px(x, yy), axe, valeur + sens * d), droite = (x, yy) => { const p = a_(x, yy, 0), q = a_(x, yy, metre); return p && q ? { a: p[1], b: (q[1] - p[1]) / metre } : null; };
    const boite = inventaire.elements.find(i => i.id === o.id).boite, bord = (y0, cote) => { const l = e.contour.map((p, i) => [p, e.contour[(i + 1) % e.contour.length]]).filter(([p, q]) => (p[1] - y0) * (q[1] - y0) <= 0 && p[1] !== q[1]).map(([p, q]) => p[0] + (q[0] - p[0]) * (y0 - p[1]) / (q[1] - p[1])); return l.length ? Math[cote < 0 ? 'min' : 'max'](...l) : (e.boite[0] + e.boite[2]) / 2; };
    const mx = (e.boite[0] + e.boite[2]) / 2, rA = droite(mx, e.boite[3]), rB = droite(mx, e.boite[1]); if (!rA || !rB) continue; const f = monter(rA, rB, { sol: bas, metre });
    // Une volée coupée par le bord de la vitre continue derrière le mur, jusqu'à l'étage.
    const hautVu = e.contour.filter(p => p[1] < e.boite[1] + 8), touche = hautVu.some(p => Math.min(p[0] - boite[0], boite[2] - p[0]) < .15 * (boite[2] - boite[0])); if (touche) { f.h = Math.max(f.h, 2.6 * metre); f.d1 = f.d0 + f.h / PENTE; }
    // Le côté qu'on voit en entier est celui qui s'écarte du bord de la vitre ; l'autre passe derrière le mur.
    const ym = e.boite[1] + (e.boite[3] - e.boite[1]) * .35, g = bord(ym, -1) - boite[0], d = boite[2] - bord(ym, 1), cote = g >= d ? -1 : 1, rm = droite(bord(ym, cote), ym), dm = borne(rm ? (rm.a - bas + PENTE * f.d0) / Math.max(.05, PENTE - rm.b) : f.d0, f.d0, f.d1), pm = a_(bord(ym, cote), ym, dm); if (!pm) continue;
    const large = 1 * metre, milieu = pm[k] - cote * large / 2, fond = f.d1 + .3 * metre, loin = boite.filter((_, i) => i % 2 === 0).map(x => a_(x, 600, fond)?.[k]).filter(Number.isFinite);
    const u0 = Math.min(a, milieu - large / 2, ...loin) - .25 * metre, u1 = Math.max(b, milieu + large / 2, ...loin) + .25 * metre, plafond = Math.max(haut + .1 * metre, bas + 2.6 * metre), E = mur.panneau.epaisseur + .06 * metre;
    const P = (uu, yy, dd) => axe === 0 ? [valeur + sens * dd, yy, uu] : [uu, yy, valeur + sens * dd], teinte = rgb(inventaire.elements.find(i => i.id === o.id).couleur), clair = teinte.map(v => Math.min(255, v * 1.45)), piece = (triangles, couleur, emission) => ({ triangles, couleur, rugosite: .85, emission });
    (mur.panneau.trous ??= []).push([[a + m, bas + m], [b - m, bas + m], [b - m, haut - m], [a + m, haut - m]]);
    o.ouverte = true; o.pieces = o.pieces.map((p, i) => i === 1 ? { ...p, triangles: [] } : p);
    ajouts.push({ id: `interieur-${o.id}`, type: 'intérieur', deduit: true, pieces: [
      piece([...quad(P(u0, bas, fond), P(u1, bas, fond), P(u1, plafond, fond), P(u0, plafond, fond)), ...quad(P(u0, bas, E), P(u0, bas, fond), P(u0, plafond, fond), P(u0, plafond, E)), ...quad(P(u1, bas, E), P(u1, bas, fond), P(u1, plafond, fond), P(u1, plafond, E))], clair, .6),
      piece(quad(P(u0, bas, E), P(u1, bas, E), P(u1, bas, fond), P(u0, bas, fond)), teinte.map(v => v * .8), .45), piece(quad(P(u0, plafond, E), P(u1, plafond, E), P(u1, plafond, fond), P(u0, plafond, fond)), clair, .5)] });
    const pied = P(milieu, bas, f.d0), tete = P(milieu, bas + f.h, f.d1), n = Math.max(3, Math.round(f.h / (.175 * metre))), v = voleeOuverte([pied, tete], large, n, { epaisseur: .05 * metre, limon: .05 * metre, retombee: .26 * metre }), bois = rgb(e.couleur);
    // Contremarches pleines : de face, un escalier de maison ne laisse pas voir le mur entre ses marches.
    const contre = Array.from({ length: n }, (_, i) => { const dd = f.d0 + (f.d1 - f.d0) * i / n, y0 = bas + f.h * i / n, y1 = bas + f.h * (i + 1) / n; return quad(P(milieu - large / 2, y0, dd), P(milieu + large / 2, y0, dd), P(milieu + large / 2, y1, dd), P(milieu - large / 2, y1, dd)); }).flat();
    ajouts.push({ id: e.id, type: 'escalier', derriere: true, pieces: [piece(v.marches, bois.map(c => Math.min(255, c * 1.25)), .5), piece([...v.limons, ...contre], bois.map(c => c * .8), .4)] });
    const g0 = inventaire.elements.find(r => r.vu_par_vitre && r.type === 'garde-corps' && r.boite[0] < e.boite[2] && r.boite[2] > e.boite[0] && r.boite[1] < e.boite[3] && r.boite[3] > e.boite[1] - 30 && !objets.some(q => q.id === r.id));
    if (g0) { const uu = milieu + cote * large / 2;
      // Hauteur de la main courante : le haut de son contour, lu dans le plan de la rampe, au-dessus de la pente.
      const lues = (g0.contour ?? []).filter(p => p[1] < g0.boite[1] + .35 * (g0.boite[3] - g0.boite[1])).map(p => { const q = percer(vue, px(p[0], p[1]), k, uu); return q ? q[1] - bas - PENTE * ((q[axe] - valeur) * sens - f.d0) : NaN; }).filter(h => h > .6 * metre && h < 1.2 * metre), hr = lues.length ? Math.max(...lues) : .9 * metre;
      const r = mainCourante(P(uu, bas, f.d0), P(uu, bas + f.h, f.d1), hr, { tige: .05 * metre, espacement: .12 * metre, barreau: .02 * metre }), t = rgb(g0.couleur); ajouts.push({ id: g0.id, type: 'garde-corps', derriere: true, pieces: [piece([...r.lisse, ...r.poteaux], t, .45), piece(r.barreaux, clair, .5)] }); }
  }
  objets.push(...ajouts); return ajouts;
}
