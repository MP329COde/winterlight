// Ce qui se décrit par une ligne plutôt que par un volume : garde-corps, escaliers, guirlandes, et les montants
// d'une baie lus sur les arêtes de la photo. Module pur ; unité : hauteur de caméra.
import { ampoulesSeparees, chapelets } from './chapelet.mjs';
import { cadre, commun, decompresser } from '../inventaire/masques.mjs';
import { continu, fils, supporter } from './fil.mjs';
import { cylindre, pave, poser, sphere } from './formes.mjs';
import { centile, mediane } from './nuage.mjs';
import { deprojeter, rgb } from './interieur.mjs';
import { orientation, percer } from './piece.mjs';
import { ouverture } from './porche.mjs';

// Barre ronde ou carrée d'un point à un autre.
export function barre(a, b, e, n = 5) { const d = b.map((v, k) => v - a[k]), L = Math.hypot(...d); if (L < 1e-6) return []; return poser(cylindre(e, L, n), { inclinaison: Math.acos(Math.max(-1, Math.min(1, d[1] / L))) * 180 / Math.PI, lacet: Math.atan2(d[0], d[2]) * 180 / Math.PI, position: a }); }

// Droite robuste y = a + b × t (Theil-Sen).
function droite(p) { const s = []; for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) if (Math.abs(p[j][0] - p[i][0]) > 1e-3) s.push((p[j][1] - p[i][1]) / (p[j][0] - p[i][0])); const b = s.length ? mediane(s) : 0; return { b, a: mediane(p.map(q => q[1] - b * q[0])) }; }

// Plan vertical d'un élément : celui de la poutre ou du mur qu'il touche, sinon celui du nuage.
export function planDe(e, ctx) {
  const plan = planVu(e, ctx), { inventaire, nuage, niveaux, cadrer, W, H } = ctx;
  if (!plan || !cadrer || e.type !== 'garde-corps' || e.par_la_baie || !niveaux?.size) return plan;
  return auPoteau(e, plan, inventaire.elements, nuage.vue, Math.min(...niveaux.values()), W, H);
}
function planVu(e, { inventaire, nuage, faits, W, H, niveaux, baie }) {
  const P = nuage.points(e.id); if (P.length < 4) return null;
  // Vu à travers la baie : parallèle à elle et au-delà ; le relief, flou à travers le verre, ne dit pas sa direction.
  if (e.type === 'garde-corps' && e.par_la_baie && baie) { const v = mediane(P.map(p => p[baie.axe])); return { axe: baie.axe, valeur: Math.sign(baie.valeur) * Math.max(1.15 * Math.abs(baie.valeur), v * Math.sign(baie.valeur)) }; }
  if (e.type === 'garde-corps') { const b = auBordDe(e, P, [...faits.values()].filter(o => o.volumeDe && o.dalle), nuage.vue, W, H); if (b) return b; }
  // Dehors, un garde-corps se tient sur un plancher : son pied vu sur la photo, ramené à cette hauteur, donne sa vraie place.
  if (e.type === 'garde-corps' && niveaux?.size) {
    const m = mediane(P.map(p => p[1])), y = [...niveaux.values()].filter(v => v < m + .05 && v > m - .9 && Math.abs(v - 1) > .12).sort((a, b) => b - a)[0], [x0, , x1] = e.boite, bas = [];
    if (y !== undefined) for (let i = 0; i < 10; i++) { const l = e.contour.filter(p => Math.abs(p[0] - (x0 + (i + .5) / 10 * (x1 - x0))) < (x1 - x0) / 12); if (l.length > 1) { const p = l.reduce((a, b) => b[1] > a[1] ? b : a), q = percer(nuage.vue, [p[0] / 1000 * W, p[1] / 1000 * H], 1, y); if (q) bas.push(q); } }
    if (bas.length > 4) { const [ex, ez] = [0, 2].map(k => centile(bas.map(p => p[k]), .8) - centile(bas.map(p => p[k]), .2)), axe = ex < ez ? 0 : 2, v = mediane(bas.map(p => p[axe])), d = mediane(P.map(p => p[axe])); if (Math.min(ex, ez) < Math.max(ex, ez) * .45 && Math.abs(v / d - 1) < .35) return { axe, valeur: v }; }
  } const axe = orientation(P); if (axe === null) return null; const v = mediane(P.map(p => p[axe])), [x0, , x1, y1] = cadre(inventaire.masques[e.id]);
  let mieux = null; for (const o of faits.values()) { if (o.type !== 'poutre' || !o.volume) continue; const b = o.volume, long = b.l > b.p ? 0 : 2; if (long === axe) continue; const m = cadre(inventaire.masques[o.id]); if (m[0] < x1 && m[2] > x0 && m[1] < y1 + H * .04 && m[3] > y1 - H * .03 && Math.abs((axe === 0 ? b.x : b.z) / v - 1) < .3) mieux = axe === 0 ? b.x : b.z; }
  return { axe, valeur: mieux ?? v };
}

// Deux « garde-corps » dans le même escalier : celui du dessous, sous les marches, est son limon, la poutre qui les porte.
const dansEscalier = ({ boite: [a, b, c, d] }, elements) => elements.filter(e => e.type === 'garde-corps' && !e.vu_par_vitre).filter(e => { const [x0, y0, x1, y1] = e.boite; return Math.max(0, Math.min(x1, c) - Math.max(x0, a)) * Math.max(0, Math.min(y1, d) - Math.max(y0, b)) > .85 * (x1 - x0) * (y1 - y0); });
export const borde = (e, escalier) => dansEscalier(escalier, [e]).length > 0;
export function limonDe(escalier, elements) {
  const [a, b, c, d] = escalier.boite, dans = dansEscalier(escalier, elements);
  const milieu = (e, u, t) => { const l = e.contour.filter(p => Math.abs(p[0] - u) < t).map(p => p[1]); return l.length > 1 ? (Math.min(...l) + Math.max(...l)) / 2 : null; };
  for (const e of dans) for (const o of dans) { if (o === e) continue; const x0 = Math.max(e.boite[0], o.boite[0]), x1 = Math.min(e.boite[2], o.boite[2]); if (x1 - x0 < .25 * (c - a)) continue; const t = (x1 - x0) / 6, l = [.2, .35, .5, .65, .8].map(f => x0 + (x1 - x0) * f).map(u => [milieu(e, u, t), milieu(o, u, t)]).filter(q => q[0] !== null && q[1] !== null); if (l.length > 1 && mediane(l.map(q => q[0] - q[1])) > .15 * (d - b)) return e; }
  return null;
}

// Un escalier à limon central, vu dans sa longueur : la largeur se lit de part et d'autre du limon, ligne par ligne, sans la rampe. Les marches
// ne passent pas derrière le mur : cela borne la distance, que le relief seul place mal. Rend { valeur, largeur, profil: [[z, y du limon]] } ou null.
export function autourDuLimon({ escalier, limon, rampes = [] }, vue, valeur, mur, W, H) {
  const { w, h } = escalier, [E, L, ...R] = [escalier, limon, ...rampes].map(decompresser), l = [];
  const bouts = (b, y) => { let a = -1, z = -1; for (let u = 0; u < w; u++) if (b[y * w + u]) { if (a < 0) a = u; z = u + 1; } return a < 0 ? null : [a, z]; };
  for (let y = 0; y < h; y++) {
    const p = bouts(L, y), e = bouts(E, y); if (!p || !e) continue; const c = (p[0] + p[1]) / 2; let [g, d] = e;
    for (const r of R.map(b => bouts(b, y)).filter(Boolean)) if ((r[0] + r[1]) / 2 > c) d = Math.min(d, r[0]); else g = Math.max(g, r[1]);
    // Un côté caché par un meuble est plus court que l'autre : le plus long des deux est le vrai.
    const pente = u => { const q = vue.rayon(u / w * W, (y + .5) / h * H); return q[0] / -q[2]; }, m = pente(c), s = Math.max(pente(d) - m, m - pente(g)), q = vue.rayon(c / w * W, (y + .5) / h * H); if (s > 0 && Math.abs(m) > .05) l.push({ m, s, v: q[1] / -q[2] });
  }
  if (l.length < 12) return null; const k = mediane(l.map(q => q.s / Math.abs(q.m))), sens = Math.sign(mediane(l.map(q => q.m))); if (!(k > .02 && k < .6) || Math.sign(valeur) !== sens) return null;
  const x = mur !== undefined && Math.sign(mur) === sens ? sens * Math.min(Math.abs(valeur), Math.abs(mur) / (1 + k)) : valeur;
  return { valeur: x, largeur: 2 * k * Math.abs(x), profil: l.map(q => [-x / q.m, 1 + q.v * x / q.m]) };
}
// Là où un escalier disparaît dans un plafond, ils sont à la même hauteur : la droite du limon la donne, colonne par colonne. null si l'escalier ne touche pas ce plafond ou si les colonnes se contredisent.
export function hauteurOuFinit(escalier, plafond, profil, vue, W, H) {
  const { w, h } = escalier, E = decompresser(escalier), P = decompresser(plafond), [x0, , x1] = cadre(escalier), m = droite(profil.filter((_, i) => !(i % 4))), l = [];
  for (let u = x0; u <= x1; u++) { let y = 0; while (y < h && !E[y * w + u]) y++; if (y >= h) continue; let j = y - 1; while (j > 0 && y - j <= h * .008 && !P[j * w + u]) j--; if (j <= 0 || !P[j * w + u]) continue; const q = vue.rayon((u + .5) / w * W, y / h * H), z = (1 - m.a) / (m.b + q[1] / -q[2]); if (z < 0) l.push(m.a + m.b * z); }
  if (l.length < Math.max(6, .2 * (x1 - x0))) return null; const y = mediane(l); return y > 1.2 && centile(l, .8) - centile(l, .2) < .06 * y ? y : null;
}
// Plafonds que traverse un escalier à limon central : Map identifiant → hauteur.
export function plafondsDesEscaliers({ plafonds, inventaire, nuage, etendue, W, H }) {
  const r = new Map(), M = inventaire.masques;
  for (const e of inventaire.elements.filter(e => e.type === 'escalier' && !e.vu_par_vitre && M[e.id])) {
    const limon = limonDe(e, inventaire.elements), plan = limon && planDe(e, { inventaire, nuage, faits: new Map(), W, H }); if (plan?.axe !== 0) continue;
    const lu = autourDuLimon({ escalier: M[e.id], limon: M[limon.id], rampes: dansEscalier(e, inventaire.elements).filter(o => o !== limon).map(o => M[o.id]) }, nuage.vue, plan.valeur, etendue[0][plan.valeur < 0 ? 0 : 1], W, H); if (!lu) continue;
    for (const p of plafonds) { const y = M[p.id] && hauteurOuFinit(M[e.id], M[p.id], lu.profil, nuage.vue, W, H); if (y) r.set(p.id, y); }
  }
  return r;
}
// Rampe d'un escalier intérieur : elle borde ses marches, du côté où la photo la montre, avec deux barreaux par marche.
export function rampeIntegree(e, volee, ctx, plafond = Infinity) {
  const { vue } = ctx.nuage, px = c => vue.pixel([(c.bas[0] + c.haut[0]) / 2, (c.bas[1] + c.haut[1]) / 2 - 1, (c.bas[2] + c.haut[2]) / 2])?.[0] ?? Infinity, u = (e.boite[0] + e.boite[2]) / 2000 * ctx.W, c = volee.cotes.slice().sort((a, b) => Math.abs(px(a) - u) - Math.abs(px(b) - u))[0], k = c.axe === 0 ? 2 : 0;
  const q = deprojeter(vue, e.contour, c.axe, c.bas[c.axe], ctx.W, ctx.H); if (q.length < 4) return null; const sur = t => c.bas[1] + (c.haut[1] - c.bas[1]) * (t - c.bas[k]) / (c.haut[k] - c.bas[k]), T = q.map(p => p[k]), lim = [c.bas[k], c.haut[k]].sort((a, b) => a - b), a = Math.max(lim[0], centile(T, .03)), b = Math.min(lim[1], centile(T, .97)); if (b - a < .3) return null;
  const haut = []; for (let i = 0; i < 10; i++) { const m = a + (i + .5) / 10 * (b - a), l = coupes(q, k, m); if (l.length) haut.push(Math.max(...l) - sur(m)); } if (!haut.length) return null;
  const hauteur = Math.max(.3, Math.min(.6, mediane(haut))), pt = t => { const p = [0, sur(t), 0]; p[c.axe] = c.bas[c.axe]; p[k] = t; return p; }, points = [pt(a), pt(b)], up = (p, d) => [p[0], p[1] + d, p[2]], pas = Math.abs(c.haut[k] - c.bas[k]) / volee.marches / 2, t = [], n = Math.max(1, Math.round((b - a) / pas));
  // Rien ne dépasse le plafond : la main courante et chaque barreau s'y arrêtent.
  const [pied, tete] = points.map(p => up(p, hauteur)).sort((p, q) => p[1] - q[1]), f = Math.min(1, (plafond - pied[1]) / (tete[1] - pied[1] || 1)); if (f > 0) t.push(...barre(pied, pied.map((v, i) => v + (tete[i] - v) * f), .012, 6));
  for (let i = 0; i <= n; i++) { const p = pt(a + (b - a) * i / n), h = Math.min(hauteur, plafond - p[1]); if (h > .02) t.push(...barre(p, up(p, h), .005, 4)); }
  return { points, hauteur, plan: { axe: c.axe, valeur: c.bas[c.axe] }, espacement: pas, verre: false, integree: true, pieces: [{ couleur: rgb(e.couleur).map(v => v * .5), rugosite: .5, triangles: t }] };
}

// Rampe : un garde-corps qui touche un escalier extérieur et descend plus bas que ses premières marches. Elle longe le côté
// de l'escalier le plus proche d'elle sur la photo, du sol au plancher.
function coteEscalier(e, { inventaire, faits, nuage, W }) {
  const [x0, , x1, y1] = e.boite; let choix = null;
  for (const o of faits.values()) { if (o.type !== 'escalier' || !o.ligne?.cotes) continue; const b = inventaire.elements.find(i => i.id === o.id)?.boite; if (!b) continue; const l = b[2] - b[0], ecart = Math.max(0, x0 - b[2], b[0] - x1); if (ecart > l * .12 || y1 < b[1] + (b[3] - b[1]) * .35 || x1 - x0 > l * 1.3) continue;
    // Vu de côté, l'escalier a sa rampe devant lui ; un garde-corps voisin borde le plancher.
    const { bas: p, haut: q } = o.ligne.cotes[0], deCote = Math.abs(p[0] - q[0]) > Math.abs(p[2] - q[2]); if (deCote && ((x0 + x1) / 2 < b[0] || (x0 + x1) / 2 > b[2])) continue;
    const loin = c => Math.hypot(c.bas[0], c.bas[2]), cotes = deCote ? [o.ligne.cotes.reduce((m, c) => loin(c) < loin(m) ? c : m)] : o.ligne.cotes;
    for (const c of cotes) { const p = nuage.vue.pixel(c.bas.map((v, k) => (v + c.haut[k]) / 2 - (k === 1 ? 1 : 0))); if (!p) continue; const d = Math.abs(p[0] / W * 1000 - (x0 + x1) / 2) + ecart; if (!choix || d < choix.d) choix = { d, c, o }; } }
  return choix;
}
const focaleDe = (vue, W, H) => { const a = vue.rayon(W / 2 - 1, H / 2), b = vue.rayon(W / 2 + 1, H / 2), l = v => Math.hypot(...v), c = a.reduce((s, v, k) => s + v * b[k], 0) / l(a) / l(b); return 2 / Math.max(1e-6, Math.acos(Math.min(1, c))); };
// Où la photo montre la rampe : son pied tombe sur une marche, son poteau donne sa hauteur, et sa tête est au bord du plancher, dans le même plan.
function piedDeRampe(e, { nuage, inventaire, W, H, metre = 1 }, { c, o }) {
  const M = inventaire.masques?.[e.id], l = o.ligne; if (!M || !e.contour?.length || !l.marches || e.hors_champ?.length) return null; const y1 = Math.max(...e.contour.map(p => p[1])), u = mediane(e.contour.filter(p => p[1] > y1 - 8).map(p => p[0]));
  const pied = surMarche(l, y => percer(nuage.vue, [u / 1000 * W, y1 / 1000 * H], 1, y), 2.5); if (!pied) return null; const k = c.axe, g = (pied[k] - c.bas[k]) / l.largeur; if (Math.abs(g) > .3) return null;
  let y0 = Infinity; const larges = [], h0 = y1 - e.boite[1]; for (let i = 0; i < M.plages.length; i += 2) { const y = Math.floor(M.plages[i] / M.w), x = M.plages[i] - y * M.w, a = x / M.w * 1000, b = (x + M.plages[i + 1]) / M.w * 1000, v = y / M.h * 1000; if (a > u + 2 || b < u - 2) continue; if (y < y0) y0 = y; if (v > y1 - .18 * h0 && v < y1 - .02 * h0) larges.push(M.plages[i + 1] / M.w); }
  // Les deux bouts du poteau sont lus à la même distance : son pied a pu glisser au milieu de sa marche.
  const D = Math.hypot(pied[0], pied[2]), lu = v => { const q = nuage.vue.rayon(u / 1000 * W, v); return q[1] / Math.hypot(q[0], q[2]) * D; }, h = lu(y0 / M.h * H) - lu(y1 / 1000 * H), hauteur = h > .6 * metre && h < 1.25 * metre ? h : .9 * metre, haut = [...c.haut]; haut[k] = pied[k];
  // Sa tête, sur la photo, est le bout le plus loin de son pied ; elle peut dépasser le bord du plancher, d'un pas au plus.
  const [g0, d0] = [e.boite[0], e.boite[2]], bout = u - g0 > d0 - u ? g0 : d0, tete = e.contour.filter(p => Math.abs(p[0] - bout) < 4).sort((p, r) => p[1] - r[1])[0], t = tete && percer(nuage.vue, [tete[0] / 1000 * W, tete[1] / 1000 * H], k, pied[k]), j = 2 - k, sens = Math.sign(c.haut[j] - c.bas[j]);
  if (t) haut[j] = c.haut[j] + sens * Math.max(0, Math.min(.8 * metre, (t[j] - c.haut[j]) * sens));
  const tige = larges.length > 2 ? Math.max(.04 * metre, Math.min(.12 * metre, (mediane(larges) - 1.5 / M.w) * W / focaleDe(nuage.vue, W, H) * Math.hypot(pied[0], pied[2]))) : .05 * metre; return { bas: pied, haut, hauteur, tige };
}
// Rampe dessinée : un poteau à chaque bout, une main courante, une lisse basse et des barreaux droits entre les deux.
export function mainCourante(a, b, h, { tige, espacement, barreau = tige * .28 }) {
  const up = (p, d) => [p[0], p[1] + d, p[2]], pt = t => a.map((v, k) => v + (b[k] - v) * t), L = Math.hypot(b[0] - a[0], b[2] - a[2]), e = tige / 2, n = Math.max(1, Math.round(L / espacement)), bas = h * .14;
  return { poteaux: [a, b].flatMap(p => barre(p, up(p, h), e, 4)), lisse: [...barre(up(a, h), up(b, h), e, 6), ...barre(up(a, bas), up(b, bas), e * .6, 6)], barreaux: Array.from({ length: n - 1 }, (_, i) => pt((i + 1) / n)).flatMap(p => barre(up(p, bas), up(p, h), barreau / 2, 4)) };
}
export function rampe(e, ctx) {
  const choix = coteEscalier(e, ctx), { metre = 1 } = ctx;
  // Un seul garde-corps par côté : celui qui descend le plus bas ; l'autre borde le plancher.
  if (choix && ctx.inventaire.elements.some(o => o.type === 'garde-corps' && o.id !== e.id && !o.vu_par_vitre && o.boite[3] > e.boite[3] && !ctx.limons?.has(o.id) && coteEscalier(o, ctx)?.c === choix.c)) return null;
  if (!choix) return null; const { axe } = choix.c, vue = piedDeRampe(e, ctx, choix), bas = vue?.bas ?? choix.c.bas, haut = vue?.haut ?? choix.c.haut, hauteur = vue?.hauteur ?? .9 * metre, n = 3, points = Array.from({ length: n + 1 }, (_, i) => bas.map((v, k) => v + (haut[k] - v) * i / n));
  return { points, hauteur, tige: vue?.tige ?? .05 * metre, espacement: .11 * metre, verre: false, rampe: true, plan: { axe, valeur: bas[axe] }, pieces: [{ couleur: rgb(e.couleur).map(c => c * .5), rugosite: .5, triangles: Object.values(mainCourante(bas, haut, hauteur, { tige: .05 * metre, espacement: .11 * metre })).flat() }] };
}

// Un garde-corps vu devant une baie est devant elle : trop proche de son plan ou derrière, il passe au bord du plancher. Rend { axe, valeur, sol? }.
export function devantBaie(plan, e, { faits, inventaire, planchers, metre = 2 }) {
  const { axe, valeur } = plan, b = e.boite, devant = [...faits.values()].filter(o => o.baie && o.baie.axe === axe && o.type !== 'porte').filter(o => { const q = inventaire.elements.find(x => x.id === o.id)?.boite; return q && Math.min(b[2], q[2]) - Math.max(b[0], q[0]) > .5 * (q[2] - q[0]) && q[3] > b[1] - 15 && q[3] < b[3] + 5; });
  const signe = Math.sign(valeur) || -1, pres = devant.filter(o => Math.sign(o.baie.valeur) === signe).map(o => Math.abs(o.baie.valeur)); if (!pres.length) return plan; const mur = Math.min(...pres); if (Math.abs(valeur) < mur - .15 * metre) return plan;
  // Bord du plancher le plus proche de la caméra, au droit du garde-corps ; sans plancher connu, un simple passage devant la vitre.
  const bords = (planchers?.() ?? []).flatMap(d => { const c = d.contour.map(([x, z]) => axe === 0 ? [-z, x] : [x, -z]), u = c.map(p => p[0]), a = Math.min(...u), f = Math.max(...u), l = [.2, .35, .5, .65, .8].flatMap(t => { const m = a + (f - a) * t, v = c.flatMap((p, i) => { const r = c[(i + 1) % c.length], w = r[0] - p[0]; return (p[0] - m) * (r[0] - m) <= 0 && Math.abs(w) > 1e-9 ? [p[1] + (r[1] - p[1]) * (m - p[0]) / w] : []; }).filter(v => Math.sign(v) === signe); return v.length ? [Math.min(...v.map(Math.abs))] : []; }); return l.length ? [{ y: d.y, v: mediane(l) }] : []; }).filter(d => mur - d.v > .2 * metre && mur - d.v < 4 * metre);
  const d = bords.sort((p, q) => q.v - p.v)[0]; return d ? { ...plan, valeur: signe * (d.v + .05 * metre), sol: d.y } : { ...plan, valeur: signe * (mur - .5 * metre) };
}
// Un objet posé devant coupe un long garde-corps en morceaux, et son contour n'en suit qu'un. Son bord haut et son bord bas, colonne par colonne, les réunissent.
export function etendueEntiere(e, masque, W, H) {
  if (!masque) return e; const u = e.contour.map(p => p[0]), [x0, , x1] = e.boite; if (Math.max(...u) - Math.min(...u) > .88 * (x1 - x0)) return e;
  const haut = new Map(), bas = new Map(), pas = Math.max(1, Math.round(W / 250)); for (let k = 0; k < masque.plages.length; k += 2) { const y = Math.floor(masque.plages[k] / masque.w), a = masque.plages[k] % masque.w; for (let x = Math.ceil(a / pas) * pas; x < a + masque.plages[k + 1]; x += pas) { if (!haut.has(x)) haut.set(x, y); bas.set(x, y); } }
  const xs = [...haut.keys()].sort((a, b) => a - b), p = (x, y) => [x / W * 1000, y / H * 1000]; return xs.length < 4 ? e : { ...e, contour: [...xs.map(x => p(x, haut.get(x))), ...xs.reverse().map(x => p(x, bas.get(x) + 1))] };
}
// Abscisses des poteaux d'un garde-corps de a à b : ceux que la photo montre, sinon à intervalles réguliers. Trop près d'un autre ou d'un bout, un poteau ne compte pas.
export function abscisses(a, b, vus, ecart = .1) {
  const l = [a]; for (const t of vus.slice().sort((x, y) => x - y)) if (t - l.at(-1) > ecart && b - t > ecart) l.push(t); if (l.length > 1) return [...l, b];
  const n = Math.max(1, Math.round((b - a) / .75)); return Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
}
// Les poteaux détourés dans la boîte d'un garde-corps.
const montants = (e, inventaire) => inventaire.elements.filter(o => o.type === 'poteau' && !o.vu_par_vitre && o.boite[0] > e.boite[0] - 8 && o.boite[2] < e.boite[2] + 8 && o.boite[1] > e.boite[1] - 20 && o.boite[3] < e.boite[3] + 20);
// Une rampe vue à travers un garde-corps en verre, et dont le nuage ne tranche pas l'orientation : parallèle à lui, à sa propre distance, derrière.
export function derriereVerre(e, points, { inventaire, faits }) {
  if (points.length < 4) return null; const dans = (a, b) => a[0] > b[0] - 5 && a[2] < b[2] + 5 && a[1] > b[1] - 5 && a[3] < b[3] + 5;
  for (const o of inventaire.elements) { const plan = o.id !== e.id && o.type === 'garde-corps' && o.variante === 'verre' && dans(e.boite, o.boite) && faits.get(o.id)?.plan; if (!plan) continue; const v = mediane(points.map(p => p[plan.axe])); if (v / plan.valeur > 1.03) return { axe: plan.axe, valeur: v }; }
  return null;
}
// Une guirlande posée sur la main courante la cache : le contour s'arrête sous elle, mais la boîte du garde-corps garde son vrai sommet.
// Une main courante horizontale plus haute que l'œil culmine à son bout proche, plus basse à son bout lointain : dans les deux cas, le
// rayon de ce bout-là est le plus bas des deux (l'autre, plus près ou plus loin, passe au-dessus de la lisse). Rend sa hauteur, ou null.
export function sommetCache(e, elements, vue, { axe, valeur }, W, H) {
  const [x0, y0, x1, y1] = e.boite, us = e.contour.map(p => p[0]), n = 12, hauts = Array.from({ length: n }, (_, i) => coupes(e.contour, 0, Math.min(...us) + (i + .5) / n * (Math.max(...us) - Math.min(...us)))).filter(l => l.length > 1).map(l => Math.min(...l)); if (hauts.length < 6 || mediane(hauts) - y0 < .12 * (y1 - y0)) return null;
  const couvert = elements.filter(g => /^guirlande/.test(g.type) && g.boite[1] < mediane(hauts) && g.boite[3] > y0).reduce((s, g) => s + Math.max(0, Math.min(x1, g.boite[2]) - Math.max(x0, g.boite[0])), 0); if (couvert < .5 * (x1 - x0)) return null;
  const l = [x0, x1].map(u => percer(vue, [u / 1000 * W, y0 / 1000 * H], axe, valeur)).filter(Boolean); return l.length === 2 ? Math.min(l[0][1], l[1][1]) : null;
}
// Un garde-corps qui resterait en l'air est posé trop près : le poteau qui le termine, et dont le pied se voit plus bas que lui,
// dit où il se tient. plan : { axe, valeur } ; y : niveau du plancher. Rend le plan reculé, ou le plan inchangé.
export function auPoteau(e, plan, elements, vue, y, W, H) {
  const [x0, y0, x1, y1] = e.boite, l = e.contour.filter(p => p[1] > y1 - .35 * (y1 - y0));
  if (!l.length) return plan;
  // Une rambarde faite de plusieurs morceaux voisins s'est déjà placée d'un seul tenant : un poteau n'en déplace pas un seul.
  const voisin = elements.some(g => g !== e && g.id !== e.id && g.type === 'garde-corps' && !g.vu_par_vitre && Math.max(g.boite[0] - x1, x0 - g.boite[2]) < (x1 - x0) / 2 && g.boite[1] < y1 && g.boite[3] > y0);
  if (voisin) return plan;
  const bas = percer(vue, [(x0 + x1) / 2000 * W, y1 / 1000 * H], plan.axe, plan.valeur);
  if (!bas || bas[1] - y < .1) return plan; // le pied touche déjà le plancher
  const pieds = elements.flatMap(p => {
    const [a, b, c, d] = p.boite, u = (a + c) / 2;
    if (p.type !== 'poteau' || p.vu_par_vitre || Math.min(Math.abs(u - x0), Math.abs(u - x1)) > c - a + 10 || b > y0 || d < y1 + 8 || d > y1 + .2 * (y1 - y0)) return []; // bien plus bas, le poteau descend sous le plancher (pilotis) : son pied n'en dit rien
    const q = percer(vue, [u / 1000 * W, d / 1000 * H], 1, y), k = q ? q[plan.axe] / plan.valeur : 0;
    return k > 1.05 && k < 1.45 ? [k] : [];
  });
  return pieds.length ? { ...plan, valeur: plan.valeur * Math.min(...pieds), ancre: true } : plan;
}

// Hauteur rendue d'un garde-corps : de sa lisse haute jusqu'au plancher. Quand le haut est caché par une guirlande, la lisse est le sommet de la boîte ; sinon la pose sur le plancher, sinon l'épaisseur vue.
export function hauteurGarde({ cache, sommet, bas, pose, epaisseur }) {
  return Math.max(.3, Math.min(.75, cache ? sommet - bas : pose > 0 ? pose : epaisseur));
}
// Bout d'une main courante qui sort du cadre, ramené à la limite : dichotomie entre le bout hors cadre (t) et un point sûr du côté rentré (autre). Rend la limite.
export function rentrerDans(t, autre, uA, dedans) { let lo = t, hi = autre; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2, u = uA(m); if (u !== null && dedans(u)) hi = m; else lo = m; } return hi; }
export function gardeCorps(brute, ctx) {
  const e = etendueEntiere(brute, ctx.inventaire.masques[brute.id], ctx.W, ctx.H);
  const r = rampe(e, ctx); if (r) return r;
  const { vue } = ctx.nuage, brut = planDe(e, ctx) ?? derriereVerre(e, ctx.nuage.points(e.id), ctx); if (!brut) return null; const plan = e.par_la_baie && ctx.baie ? brut : devantBaie(brut, e, ctx), { axe, valeur } = plan, k = axe === 0 ? 2 : 0, q = deprojeter(vue, e.contour, axe, valeur, ctx.W, ctx.H); if (q.length < 4) return null;
  let a = centile(q.map(p => p[k]), .03), b = centile(q.map(p => p[k]), .97); const haut = [], bas = []; if (b - a < .08) return null;
  // Dehors, une main courante se projette dans sa boîte vue : un bout visible s’arrête où la photo le coupe, un bout coupé par le bord de l’image va jusqu’à ce bord.
  if (ctx.cadrer) { const hauteur0 = mediane(q.map(p => p[1])), pointA = t => axe === 0 ? [valeur, hauteur0, t] : [t, hauteur0, valeur], uA = t => vue.pixel(pointA(t))?.[0] ?? null, cote = e.hors_champ ?? [], gx0 = e.boite[0] / 1000 * ctx.W, gx1 = e.boite[2] / 1000 * ctx.W;
    const ua = uA(a), ub = uA(b);
    if (ua !== null && ub !== null) { const gauche = ua <= ub ? 'a' : 'b';
      const rentrer = (t, dedans, dedansAutre) => rentrerDans(t, dedansAutre, uA, dedans);
      const tG = gauche === 'a' ? a : b, tD = gauche === 'a' ? b : a;
      const pasGauche = cote.includes('gauche'), pasDroite = cote.includes('droite');
      if (!pasDroite && uA(tD) > gx1 + 4) { const t = rentrer(tD, u => u <= gx1, tG); if (gauche === 'a') b = t; else a = t; }
      if (!pasGauche && uA(tG) < gx0 - 4) { const t = rentrer(tG, u => u >= gx0, gauche === 'a' ? b : a); if (gauche === 'a') a = t; else b = t; }
      if (pasGauche && uA(tG) > 0) { let t = tG, st = (b - a) / 4; for (let i = 0; i < 8 && uA(t) > 0; i++) { t += (gauche === 'a' ? -st : st); st *= 1.5; } if (gauche === 'a') a = t; else b = t; }
    } }
  for (let i = 0; i < 10; i++) { const m = a + (i + .5) / 10 * (b - a), l = coupes(q, k, m); if (l.length > 1) { haut.push([m, Math.max(...l)]); bas.push([m, Math.min(...l)]); } } if (haut.length < 3) return null;
  // Avancé au bord du plancher, il y pose le pied : seule sa main courante garde la hauteur vue.
  const h = droite(haut), pente = Math.abs(h.b) > .3 ? h.b : 0, cache = !pente ? sommetCache(e, ctx.inventaire.elements, vue, plan, ctx.W, ctx.H) : null, sommet = cache || mediane(haut.map(p => p[1])), sol = plan.sol ?? (Math.abs(mediane(bas.map(p => p[1])) - plan.bord) < .15 * (ctx.metre ?? .5) ? plan.bord : undefined), pose = sol !== undefined && !pente ? sommet - sol : null, hauteur = hauteurGarde({ cache, sommet, bas: mediane(bas.map(p => p[1])), pose, epaisseur: mediane(haut.map((p, i) => p[1] - bas[i][1])) }), y = t => (pente ? h.a + pente * t : sommet) - hauteur, pt = t => axe === 0 ? [valeur, y(t), t] : [t, y(t), valeur];
  const vus = e.variante === 'verre' ? montants(e, ctx.inventaire).map(o => deprojeter(vue, [[(o.boite[0] + o.boite[2]) / 2, (o.boite[1] + o.boite[3]) / 2]], axe, valeur, ctx.W, ctx.H)[0]?.[k]).filter(Number.isFinite) : [], points = abscisses(a, b, vus).map(pt), up = (p, d) => [p[0], p[1] + d, p[2]], t = [], v = [];
  for (const p of points) t.push(...barre(p, up(p, hauteur), .014, 4)); t.push(...barre(up(points[0], hauteur), up(points.at(-1), hauteur), .014, 6), ...barre(up(points[0], .04), up(points.at(-1), .04), .008, 4));
  if (!pente && e.variante === 'verre') { const [p, r] = [points[0], points.at(-1)]; v.push([up(p, .05), up(r, .05), up(r, hauteur * .97)], [up(p, .05), up(r, hauteur * .97), up(p, hauteur * .97)]); } else for (let i = 0, m = Math.round((b - a) / .075); i <= m; i++) { const p = pt(a + (b - a) * i / m); t.push(...barre(p, up(p, hauteur), .005, 4)); }
  const tiges = vus.length ? montants(e, ctx.inventaire) : [], large = tiges.map(o => { const y = (o.boite[1] + o.boite[3]) / 2, x = (o.boite[0] + o.boite[2]) / 2, d = Math.min(o.boite[2] - o.boite[0], o.aire * 1e4 / (o.boite[3] - o.boite[1])) / 2, q = deprojeter(vue, [[x - d, y], [x + d, y]], axe, valeur, ctx.W, ctx.H); return q.length > 1 ? Math.abs(q[1][k] - q[0][k]) : NaN; }).filter(Number.isFinite);
  // Dedans, un garde-corps de bois a la clarté du bois de la maison : sa moyenne porte déjà les vides sombres entre ses barreaux. Sombre ou dehors, elle est moitiée.
  const vu = rgb(e.couleur), part = !ctx.cadrer && vu[0] - vu[2] > 40 ? 1 : ctx.cadrer && vu[0] - vu[2] > 12 ? 1.15 : .5; // dehors, une rambarde de bois garde sa teinte
  return { points, hauteur, plan: { axe, valeur, ...(plan.ancre ? { ancre: true } : {}) }, espacement: .075, verre: !!v.length, ...(tiges.length ? { montants: tiges.map(o => o.id), ...(large.length ? { tige: mediane(large) } : {}) } : {}), pieces: [{ couleur: vu.map(c => c * part), rugosite: .5, triangles: t }, ...(v.length ? [{ couleur: [200, 215, 225], rugosite: .05, opacite: .2, triangles: v }] : [])] };
}

// Une clôture de champ dont aucun garde-corps construit ne tient la place (boîtes recouvertes à plus de 70 %) est à construire : une même clôture
// n'est listée qu'une fois. Rend la liste des clôtures à construire.
export function cloturesSansGarde(clotures, gardesBatis) {
  const aire = b => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]), meme = (a, b) => { const i = aire([Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]); return i / (aire(a) + aire(b) - i) > .7; };
  const vues = new Set(); return clotures.filter(c => { if (vues.has(c.id) || gardesBatis.some(g => meme(g.boite, c.boite))) return false; vues.add(c.id); return true; });
}
export function escalier(e, ctx, arrivee) {
  const { vue } = ctx.nuage, plan = planDe(e, { ...ctx, faits: new Map() }); if (!plan) return null; const { axe } = plan, k = axe === 0 ? 2 : 0, M = ctx.inventaire.masques, idLimon = [...ctx.limons ?? []].find(([, id]) => id === e.id)?.[0], cote = ctx.etendue?.[0]?.[plan.valeur < 0 ? 0 : 1];
  const lu = idLimon && axe === 0 && M[e.id] ? autourDuLimon({ escalier: M[e.id], limon: M[idLimon], rampes: dansEscalier(e, ctx.inventaire.elements).filter(o => o.id !== idLimon).map(o => M[o.id]) }, vue, plan.valeur, cote, ctx.W, ctx.H) : null, valeur = lu?.valeur ?? plan.valeur, q = deprojeter(vue, e.contour, axe, valeur, ctx.W, ctx.H); if (q.length < 4) return null;
  let a = centile(q.map(p => p[k]), .02), b = centile(q.map(p => p[k]), .98), l = droite(q.map(p => [p[k], p[1]])); const bas = Math.max(0, centile(q.map(p => p[1]), .02)), haut = arrivee ?? centile(q.map(p => p[1]), .95);
  // Le limon est droit : prolongé, il donne le pied que cache un meuble et l'arrivée que cache le plafond. Le dessus des marches est un peu plus haut que son milieu.
  if (lu) { const m = droite(lu.profil.filter((_, i) => !(i % 4))), y = .17 * (ctx.metre ?? .5); if (Math.abs(m.b) > .2 && Math.abs(m.b) < 2) { const z = v => (v - m.a - y) / m.b; [a, b] = [z(0), z(haut)].sort((p, q) => p - q); l = m; } }
  const [d, f] = l.b < 0 ? [b, a] : [a, b], pt = (t, y) => axe === 0 ? [valeur, y, t] : [t, y, valeur], y0 = bas < .25 ? 0 : bas; if (haut - y0 < .1) return null;
  const n = Math.max(2, Math.round((haut - y0) / .11)), t = [], w = lu?.largeur ?? .5; for (let i = 0; i < n; i++) { const c = pt(d + (f - d) * (i + .5) / n, y0 + (haut - y0) * (i + 1) / n - .025), L = Math.abs(f - d) / n * 1.15; t.push(...poser(axe === 0 ? pave(w, .025, L) : pave(L, .025, w), { position: c })); }
  const lim = [-1, 1].flatMap(s => { const dec = p => axe === 0 ? [p[0] + s * w * .42, p[1], p[2]] : [p[0], p[1], p[2] + s * w * .42]; return barre(dec(pt(d, y0)), dec(pt(f, haut - .04)), .025, 4); });
  const cotes = [-1, 1].map(s => { const c = p => { p[axe] += s * w * .47; return p; }; return { axe, bas: c(pt(d, y0)), haut: c(pt(f, haut)) }; });
  return { points: [pt(d, y0), pt(f, haut)], largeur: w, marches: n, cotes, pieces: [{ couleur: rgb(e.couleur).map(c => Math.min(255, c * 1.3)), rugosite: .6, triangles: t }, { couleur: [36, 34, 34], rugosite: .5, triangles: lim }] };
}

// Courbe centrale d'un masque allongé, en pixels, avec son épaisseur : tranches perpendiculaires à sa plus grande direction.
export function courbe(masque, n = 14) {
  const { w, h } = masque, b = decompresser(masque), [x0, y0, x1, y1] = cadre(masque), couche = x1 - x0 >= y1 - y0, [d, f] = couche ? [x0, x1] : [y0, y1], r = [];
  for (let i = 0; i < n; i++) { const s = Math.floor(d + (f - d) * i / n), t = Math.max(s + 1, Math.floor(d + (f - d) * (i + 1) / n)); let sv = 0, su = 0, c = 0; for (let u = s; u < t; u++) for (let v = couche ? y0 : x0; v < (couche ? y1 : x1); v++) if (b[couche ? v * w + u : u * w + v]) { sv += v; su += u; c++; } if (c > 3) r.push({ p: couche ? [su / c, sv / c] : [sv / c, su / c], e: c / (t - s) }); }
  return r;
}
// Sur une rampe vue presque par la tranche, percer son plan est instable : le point suit la main courante, et pend dessous.
function surRampe({ points: R, hauteur }, p, vue, demi) {
  const haut = q => [q[0], q[1] + hauteur, q[2]], a = haut(R[0]), b = haut(R.at(-1)), A = vue.pixel([a[0], a[1] - 1, a[2]]), Z = vue.pixel([b[0], b[1] - 1, b[2]]); if (!A || !Z) return null;
  const d = [Z[0] - A[0], Z[1] - A[1]], s = Math.max(0, Math.min(1, ((p[0] - A[0]) * d[0] + (p[1] - A[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1))), q = a.map((v, k) => v + (b[k] - v) * s), bas = vue.pixel([q[0], q[1] - 1 - hauteur, q[2]]), P = [A[0] + d[0] * s, A[1] + d[1] * s], h = bas ? Math.hypot(bas[0] - P[0], bas[1] - P[1]) : 1;
  return { q: [q[0], q[1] - hauteur * Math.max(0, Math.min(.5, (p[1] - P[1]) / h)), q[2]], r: Math.min(.07, demi * Math.hypot(q[0], q[1] - 1, q[2])) };
}
// Distance, depuis l'œil et dans une direction horizontale, du premier bord d'un contour en [x, −z].
export function versBord(contour, [dx, dz]) {
  const t = contour.map((a, i) => { const b = contour[(i + 1) % contour.length], ex = b[0] - a[0], ez = b[1] - a[1], den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) return null; const t = (a[0] * ez - a[1] * ex) / den, s = (a[0] * dz - a[1] * dx) / den; return t > 0 && s >= 0 && s <= 1 ? t : null; }).filter(t => t !== null);
  return t.length ? Math.min(...t) : null;
}
// Une guirlande peut donner plusieurs fils séparés sur la photo : le plus grand garde le nom de l'élément.
export function guirlande(e, ctx) {
  // Une guirlande de la pièce ne s’accroche pas à ce qui est dehors, derrière la baie.
  if (ctx.baie && !e.par_la_baie) ctx = { ...ctx, faits: new Map([...ctx.faits].filter(([id]) => !ctx.inventaire.elements.some(o => o.id === id && o.par_la_baie))) };
  const masque = ctx.inventaire.masques[e.id], lumineuse = e.type === 'guirlande lumineuse', separees = lumineuse ? ampoulesSeparees(masque) : null, chaines = chapelets(masque, { ampoules: separees });
  const traces = chaines.length ? chaines : fils(masque, { ampoules: lumineuse, autres: ctx.inventaire.elements.filter(o => o.id !== e.id && /^(guirlande|couronne)/.test(o.type)).map(o => ctx.inventaire.masques[o.id]) });
  const l = traces.map(f => fil(e, f, ctx)).filter(Boolean); if (chaines.length) for (const f of l) f.separees = separees.points.length; return l.length ? l : null;
}
// Un fil que rien ne porte pend face à la photo : un plan vu presque par la tranche (des ampoules isolées, au relief mêlé au fond) l'écraserait en un trait.
export function planDuFil(axe, rayon) { return axe === 0 && Math.abs(rayon[0]) < .7 * Math.hypot(rayon[0], rayon[2]) ? 2 : axe; }
function fil(e, { points: c, epaisseur, chapelet }, ctx) {
  const { inventaire, nuage, faits, W, H, focale } = ctx, { vue } = nuage, B = [0, 1].flatMap(k => [Math.min(...c.map(p => p[k])), Math.max(...c.map(p => p[k]))]), bo = [B[0] / W * 1000, B[2] / H * 1000, B[1] / W * 1000, B[3] / H * 1000];
  // Supports possibles : garde-corps et poutres, puis poteaux, puis portes et fenêtres. Elle pend juste devant eux.
  const devant = v => v.l > v.p ? { axe: 2, valeur: v.z } : { axe: 0, valeur: v.x }, supports = [...faits.values()].map(o => {
    const q = inventaire.masques[o.id]; if (!q) return null;
    if (o.type === 'garde-corps' && o.plan) return { boite: cadre(q), rang: 0, plan: o.plan, ligne: o.ligne?.rampe ? o.ligne : null };
    if (o.type === 'poutre' && o.volume) return { boite: cadre(q), rang: 0, plan: devant(o.volume) };
    if (o.type === 'poteau' && o.volume) return { boite: cadre(q), rang: 1, plan: { axe: 2, valeur: o.volume.z + o.volume.p / 2 } };
    return o.baie ? { boite: cadre(q), rang: 2, plan: { axe: o.baie.axe, valeur: o.baie.valeur } } : null;
  }).filter(Boolean), portes = supporter(c, supports, H * .02), libres = portes.filter(p => !p).length, tenus = portes.filter(p => p?.rang === 0).length;
  // Sans garde-corps ni poutre, un fil vu sur la tranche d'un plancher est fixé à son bord avant.
  const bord = tenus > c.length * .5 ? null : (ctx.planchers?.() ?? []).find(f => f.boite && bo[0] > f.boite[0] - 12 && bo[2] < f.boite[2] + 12 && (bo[1] + bo[3]) / 2 > f.boite[1] && (bo[1] + bo[3]) / 2 < f.boite[3]);
  const surBord = bord ? c.map(p => { const r = vue.rayon(...p), L = Math.hypot(r[0], r[2]), t = versBord(bord.contour, [r[0] / L, -r[2] / L]); return t && { q: [r[0] / L * (t - .04), Math.max(bord.y - bord.epaisseur * 1.6, Math.min(bord.y, 1 + r[1] / L * t)), r[2] / L * (t - .04)], r: .02 }; }).filter(Boolean) : [];
  let nu = null; if (surBord.length < 3 && libres === c.length) { const P = nuage.points(e.id); if (P.length < 4) return null; const axe = planDuFil(orientation(P) ?? 2, vue.rayon((B[0] + B[1]) / 2, (B[2] + B[3]) / 2)); // Le relief d'une ampoule isolée se mêle souvent au fond qu'on voit autour d'elle : un chapelet prend les plus proches de ses points, devant les arbres qu'il barre.
    const v = P.map(p => p[axe]).sort((a, b) => Math.abs(a) - Math.abs(b)); nu = { axe, valeur: chapelet ? v[Math.floor(v.length * .2)] : mediane(v) }; }
  const sansSupport = { plan: nu };
  // Un point sans support prend celui du point porté le plus proche le long du fil.
  const plus = i => { for (let d = 0; d < c.length; d++) for (const k of [i - d, i + d]) if (portes[k]) return portes[k]; return sansSupport; };
  const poserSur = (p, s) => {
    if (s.ligne) return surRampe(s.ligne, p, vue, epaisseur / 2 / focale);
    const q = percer(vue, p, s.plan.axe, s.plan.valeur * .985); return q && { q, r: epaisseur / 2 / focale * Math.hypot(q[0], q[1] - 1, q[2]) };
  };
  const pts = surBord.length >= 3 ? surBord : continu(c, c.map((_, i) => plus(i)), (p, s) => poserSur(p, s)?.q, 1.2 * ctx.metre).map((s, i) => poserSur(c[i], s)).filter(Boolean);
  if (pts.length < 3) return null;
  const rayon = Math.max(.015, Math.min(.12, mediane(pts.map(p => p.r)))), P = pts.map(p => p.q), v = [], a = []; let g = 1; const R = () => (g = (g * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i + 1 < P.length; i++) { const L = Math.hypot(...P[i].map((x, k) => x - P[i + 1][k])), n = Math.max(3, Math.round(L / rayon * 5)); for (let j = 0; j < n; j++) { const s = (j + R()) / n, o = P[i].map((x, k) => x + (P[i + 1][k] - x) * s), d = [R() - .5, R() - .6, R() - .5], N = Math.hypot(...d) || 1, f = o.map((x, k) => x + d[k] / N * rayon * (1 + .5 * R())), z = rayon * .22; v.push([o, [f[0] - z, f[1], f[2] + z], [f[0] + z, f[1], f[2] - z]]); if (j % 6 === 0) a.push(...poser(sphere(rayon * .13, rayon * .13, rayon * .13, 5), { position: o.map((x, k) => x + d[k] / N * rayon * .8) })); } }
  return { points: P, rayon, bord: surBord.length >= 3, pieces: [{ couleur: [58, 78, 44], rugosite: .95, triangles: v }, { couleur: [255, 214, 130], emission: 1, triangles: a }] };
}

// Montants et traverses d'une baie : arêtes de la photo ramenées dans son plan, regroupées par position.
export function croisillons(segments, forme, axe, valeur, vue, bits, W, H) {
  const { a, b, bas, haut } = forme, k = axe === 0 ? 2 : 0, V = [], T = [];
  for (const s of segments) { const p = s.a, q = s.b, m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; if (!bits[Math.min(H - 1, Math.floor(m[1])) * W + Math.min(W - 1, Math.floor(m[0]))]) continue; const P = percer(vue, p, axe, valeur), Q = percer(vue, q, axe, valeur); if (!P || !Q) continue; const du = Math.abs(P[k] - Q[k]), dy = Math.abs(P[1] - Q[1]); if (dy > du * 12) V.push([(P[k] + Q[k]) / 2, dy]); else if (du > dy * 12) T.push([(P[1] + Q[1]) / 2, du]); }
  const grouper = (l, long, d, f) => { const r = []; for (const [x, n] of l.sort((p, q) => p[0] - q[0])) { const g = r.at(-1); if (g && x - g.fin < .035 && x - g.deb < .09) { g.fin = x; g.n += n; g.s += x * n; } else r.push({ deb: x, fin: x, n, s: x * n }); } return r.filter(g => g.n > long * .55).map(g => g.s / g.n).filter(x => x > d + .06 && x < f - .06); };
  return { montants: grouper(V, haut - bas, a, b), traverses: grouper(T, b - a, bas, haut) };
}

// Les petits bois d'une vitre sont fins et coupés à chaque croisement : les arêtes les manquent. La baie est redressée dans son plan et lue
// colonne par colonne (puis rangée par rangée) : part de la hauteur où le pixel tranche en sombre sur ses deux voisins. Les barres divisent
// la baie en parts égales : la plus fine division dont chaque barre se voit est retenue.
export function barreaux({ photo, forme, axe, valeur, vue, bits, W, H, N = 160 }) {
  const { a, b, bas, haut } = forme, L = new Float32Array(N * N).fill(NaN);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = a + (i + .5) / N * (b - a), y = bas + (j + .5) / N * (haut - bas), p = vue.pixel(axe === 0 ? [valeur, y - 1, u] : [u, y - 1, valeur]); if (!p) continue; const x = Math.floor(p[0]), v = Math.floor(p[1]); if (x < 0 || x >= W || v < 0 || v >= H || !bits[v * W + x]) continue; const o = (v * W + x) * (photo.data.length / (W * H)); L[j * N + i] = .299 * photo.data[o] + .587 * photo.data[o + 1] + .114 * photo.data[o + 2]; }
  const lire = (colonnes) => { const at = (k, t) => colonnes ? L[t * N + k] : L[k * N + t], profil = new Float32Array(N);
    for (let k = 5; k < N - 5; k++) { let n = 0, oui = 0; for (let t = 0; t < N; t++) { const c = at(k, t), g = at(k - 5, t), d = at(k + 5, t); if (Number.isNaN(c) || Number.isNaN(g) || Number.isNaN(d)) continue; n++; if (c < Math.min(g, d) - 14) oui++; } profil[k] = n > N * .4 ? oui / n : 0; }
    let mieux = []; for (let parts = 2; parts <= 6; parts++) { const l = []; for (let q = 1; q < parts; q++) { let best = 0, ou = 0; for (let k = Math.round(q / parts * N - N * .035); k <= q / parts * N + N * .035; k++) if (profil[k] > best) { best = profil[k]; ou = k; } if (best < .5) break; l.push((ou + .5) / N); } if (l.length === parts - 1) mieux = l; }
    return mieux; };
  return { montants: lire(true).map(t => a + t * (b - a)), traverses: lire(false).map(t => bas + t * (haut - bas)) };
}
// La couleur du cadre : sur le pourtour de la baie, le plus sombre de trois points pris vers l'intérieur, à chaque endroit ; la médiane des couleurs.
export function teinteCadre({ photo = null, forme, axe, valeur, vue, W, H }) {
  if (!photo?.data) return null; const { a, b, bas, haut } = forme, pas = photo.data.length / (W * H), lus = [];
  const lire = (u, y) => { const p = vue.pixel(axe === 0 ? [valeur, y - 1, u] : [u, y - 1, valeur]); if (!p) return null; const x = Math.floor(p[0]), v = Math.floor(p[1]); if (x < 0 || x >= W || v < 0 || v >= H) return null; const o = (v * W + x) * pas; return [photo.data[o], photo.data[o + 1], photo.data[o + 2]]; };
  const clarte = c => .299 * c[0] + .587 * c[1] + .114 * c[2];
  for (let i = 1; i < 30; i++) for (const bord of [0, 1, 2, 3]) { const l = [.012, .03, .05].map(d => { const t = i / 30, u = bord < 2 ? a + t * (b - a) : bord === 2 ? a + d * (b - a) : b - d * (b - a), y = bord >= 2 ? bas + t * (haut - bas) : bord === 0 ? bas + d * (haut - bas) : haut - d * (haut - bas); return lire(u, y); }).filter(Boolean); if (l.length) lus.push(l.reduce((m, c) => clarte(c) < clarte(m) ? c : m)); }
  // La photo montre le cadre déjà éclairé et la scène l'éclairera encore : sa teinte est assombrie de moitié environ.
  return lus.length < 12 ? null : [0, 1, 2].map(k => Math.round(.45 * lus.map(c => c[k]).sort((p, q) => p - q)[lus.length >> 1]));
}
// Un cadre de bois, dedans : chaud juste au bord de la vitre, quand le dehors vu au travers est froid ou neutre. Un cadre de métal sombre s'y lit
// sombre. Rend la part du pourtour qui est chaude, et sa teinte.
export function cadreBois({ photo = null, forme, axe, valeur, vue, W, H }, { max = .06, pas = .005 } = {}) {
  if (!photo?.data) return null; const { a, b, bas, haut } = forme, n = photo.data.length / (W * H), lus = [], largeurs = []; let essais = 0;
  const lire = (u, y) => { const p = vue.pixel(axe === 0 ? [valeur, y - 1, u] : [u, y - 1, valeur]); if (!p) return null; const x = Math.floor(p[0]), v = Math.floor(p[1]); if (x < 0 || x >= W || v < 0 || v >= H) return null; const o = (v * W + x) * n; return [photo.data[o], photo.data[o + 1], photo.data[o + 2]]; };
  const chaud = c => !!c && c[0] > 55 && c[0] - c[2] > 28;
  for (let i = 1; i < 30; i++) for (const bord of [0, 1, 2, 3]) { const t = i / 30, ici = d => lire(bord < 2 ? a + t * (b - a) : bord === 2 ? a + d : b - d, bord >= 2 ? bas + t * (haut - bas) : bord === 0 ? bas + d : haut - d), dehors = [-.012, -.006].map(ici); if (dehors.some(c => !c)) continue; essais++;
    if (!dehors.every(chaud)) continue; const bois = [...dehors]; let l = 0; for (let d = 0; d <= max; d += pas) { const c = ici(d); if (!chaud(c)) break; bois.push(c); l = d; } largeurs.push(l); lus.push(...bois); }
  if (essais < 12 || !largeurs.length) return null; const med = l => l.sort((p, q) => p - q)[l.length >> 1];
  return { part: largeurs.length / essais, couleur: [0, 1, 2].map(k => Math.round(.75 * med(lus.map(c => c[k])))) };
}
// Barres d'une baie : lues sur la baie redressée quand la photo est là, sinon d'après les arêtes. Chaque sens à part.
export function petitsBois({ photo = null, segments = [], forme, axe, valeur, vue, bits, W, H }) {
  const vues = segments.length ? croisillons(segments, forme, axe, valeur, vue, bits, W, H) : { montants: [], traverses: [] };
  if (!photo?.data) return vues; const lues = barreaux({ photo, forme, axe, valeur, vue, bits, W, H });
  return { montants: lues.montants.length ? lues.montants : vues.montants, traverses: lues.traverses.length ? lues.traverses : vues.traverses };
}

// Escalier vu de côté : du point le plus bas de son contour au coin du pied, vers l'extérieur (s : côté où il descend). auSol(p) : profondeur au sol. Rend [z0, z1] ou null.
const coinDuPied = (contour, s) => contour.reduce((m, p) => p[1] > m[1] || p[1] === m[1] && s * (p[0] - m[0]) > 0 ? p : m);
export function piedDeCote(contour, s, auSol) {
  const bas = coinDuPied(contour, s), h = bas[1] - Math.min(...contour.map(p => p[1])), l = contour.filter(p => s * (p[0] - bas[0]) >= 0 && p[1] > bas[1] - .2 * h).map(auSol).filter(Number.isFinite); return l.length < 2 ? null : [Math.min(...l), Math.max(...l)];
}

// Marches sous un plancher : le plancher est la dernière, elles sont donc une de moins que les hauteurs à franchir (16,5 cm chacune).
export const marchesSous = d => Math.max(2, Math.round(d / .165)) - 1;
// Escalier extérieur : il descend d'une terrasse vers le sol. Le relief dit dans quel sens, la photo donne la largeur,
// et la hauteur à franchir donne le nombre de marches (17 cm chacune, 29 cm de giron).
// etroit : l'escalier ne dépasse pas les bouts de son plancher (vu par la tranche, sa largeur lue ne vaut rien).
export function perron(e, { nuage, faits, inventaire, W, H, metre, etroit = false }) {
  const { vue } = nuage, P = nuage.points(e.id); if (P.length < 8) return null; const c = [0, 1, 2].map(k => mediane(P.map(p => p[k]))), m = 1 / metre;
  const plat = [...faits.values()].filter(o => o.volumeDe && o.dalle.y > .06 && o.dalle.y < 1.6).map(o => { const x = o.dalle.contour.map(p => p[0]), z = o.dalle.contour.map(p => -p[1]), b = [Math.min(...x), Math.max(...x), Math.min(...z), Math.max(...z)]; return { o, b, d: Math.hypot(Math.max(0, b[0] - c[0], c[0] - b[1]), Math.max(0, b[2] - c[2], c[2] - b[3])) }; }).sort((a, b) => a.d - b.d)[0];
  if (!plat || plat.d > 1.2) return null; const haut = plat.o.dalle.y, [x0, x1, z0, z1] = plat.b;
  // Le bord le plus proche de l'escalier, parmi ceux que la caméra peut voir.
  const bords = [{ axe: 2, v: z1, s: 1 }, { axe: 0, v: x0, s: -1 }, { axe: 0, v: x1, s: 1 }].filter(b => b.axe === 2 || b.s * (0 - b.v) > 0 || Math.abs(c[0] - b.v) < .3).map(b => ({ ...b, d: Math.abs(c[b.axe] - b.v) })).sort((a, b) => a.d - b.d), bord = bords[0]; if (!bord) return null;
  // Si la photo ne montre que deux marches sous un plancher haut, le sol monte jusqu'à elles : l'escalier s'arrête là.
  const [t0, t1] = [e.boite[1], e.boite[3]].map(y => percer(vue, [(e.boite[0] + e.boite[2]) / 2000 * W, y / 1000 * H], 2, Math.min(-.5, bord.axe === 2 ? bord.v : c[2]))?.[1]), vu = t0 - t1; let descente = vu > 0 && vu * 1.15 < haut * .6 && !e.hors_champ?.includes('bas') ? Math.max(.17 * metre, vu * 1.15) : haut, pied = haut - descente;
  // Ses marches avancent vers l'œil : le haut du contour est au bord du plancher, le bas au pied des marches.
  let vues = null; const sorti = marchesSous(descente * m) * .29 * metre, profond = y => bord.v + bord.s * sorti * Math.max(0, Math.min(1, (y - e.boite[1]) / Math.max(1, e.boite[3] - e.boite[1])));
  const k = 2 - bord.axe, q = e.contour.map(([x, y]) => percer(vue, [x / 1000 * W, y / 1000 * H], bord.axe, bord.axe === 2 ? profond(y) : bord.v)).filter(Boolean).map(p => p[k]); if (q.length < 4) return null;
  let a = centile(q, .04), b = centile(q, .96); const large = b - a;
  // De côté, le plan du bord fuit presque dans l'axe du regard et étire tout : la largeur se lit sur la ligne du pied des marches, au sol.
  // Le coin du pied est à la fois sur son rayon et à une longueur d'escalier du bord : cela donne ensemble sa profondeur et la hauteur du sol.
  if (bord.axe === 0 && !e.hors_champ?.length) {
    const px = ([u, v]) => [u / 1000 * W, v / 1000 * H], coin = coinDuPied(e.contour, bord.s); let y = pied, p = null; for (let i = 0; i < 12; i++) { p = percer(vue, px(coin), 0, bord.v + bord.s * Math.max(1, (haut - y) * m / .17) * .29 * metre); if (!p) break; y = (y + Math.max(0, Math.min(haut - .34 * metre, p[1]))) / 2; }
    const z = p && Math.abs(p[1] - y) < .12 * metre ? piedDeCote(e.contour, bord.s, q => percer(vue, px(q), 1, y)?.[2]) : null; if (z && z[1] - z[0] > .6 * metre && z[1] - z[0] < b - a) { [a, b] = z; pied = y; descente = haut - y; }
    const o = ouverture(e, inventaire.elements, (u, v) => percer(vue, px([u, v]), 0, bord.v)?.[2], [a, b], metre);
    // Le plan de son côté proche est alors connu : le bas des marches y donne la hauteur du sol.
    if (o) { [a, b] = o; const proche = Math.abs(a) < Math.abs(b) ? a : b, l = e.contour.filter(p => p[1] > e.boite[3] - .06 * (e.boite[3] - e.boite[1])).map(p => percer(vue, px(p), 2, proche)?.[1]).filter(Number.isFinite), y = l.length ? mediane(l) : NaN; if (y > 0 && y < haut - .34 * metre) { pied = y; descente = haut - y; }
      // Dans ce même plan, le bout du contour dit jusqu'où les marches avancent.
      const x = e.contour.map(p => percer(vue, px(p), 2, proche)?.[0]).filter(Number.isFinite), long = x.length ? Math.max(...x.map(v => bord.s * (v - bord.v))) : 0; if (long > .25 * metre && long < 2.5 * (haut - pied)) vues = Math.max(1, Math.round(long * m / .29)); }
  }
  // Une rampe vue contre l'escalier en cache le bout : il va jusqu'à elle, lue à sa tête et à son pied.
  if (bord.axe === 2) for (const g of inventaire.elements.filter(g => g.type === 'garde-corps' && !g.vu_par_vitre)) {
    const B = e.boite, G = g.boite, w = B[2] - B[0]; if (G[2] - G[0] > w * .8 || Math.max(0, G[0] - B[2], B[0] - G[2]) > w * .12 || G[3] < B[1] + (B[3] - B[1]) * .35) continue;
    const c = [...g.contour].sort((p, r) => p[1] - r[1]), n = Math.max(1, Math.round(c.length * .15)), u = l => mediane(l.map(p => p[0])), y = l => mediane(l.map(p => p[1])), t = c.slice(0, n), f = c.slice(-n), X = [percer(vue, [u(t) / 1000 * W, y(t) / 1000 * H], 2, bord.v), percer(vue, [u(f) / 1000 * W, y(f) / 1000 * H], 2, bord.v + bord.s * sorti)]; if (X.some(p => !p)) continue;
    const x = (X[0][0] + X[1][0]) / 2; if (x < a && a - x < large * .5) a = x; else if (x > b && x - b < large * .5) b = x;
  }
  if (etroit) { const [g, d] = bord.axe === 2 ? [x0, x1] : [z0, z1], w = Math.min(1.8 * metre, d - g); if (b - a > w) { b = bord.axe === 2 ? (g + d + w) / 2 : d; a = b - w; } else { const s = Math.max(0, g - a) - Math.max(0, b - d); a += s; b += s; } }
  const l = Math.max(.6 * metre, Math.min(8 * metre, b - a)), n = vues ?? marchesSous(descente * m), long = n * .29 * metre, milieu = (a + b) / 2, pt = (d, y) => { const p = [0, y, 0]; p[bord.axe] = bord.v + bord.s * d; p[k] = milieu; return p; };
  const t = []; for (let i = 0; i < n; i++) { const o = pt(long * (i + .5) / n, pied), h = descente * (n - i) / (n + 1); t.push(...poser(bord.axe === 2 ? pave(l, h, long / n) : pave(long / n, h, l), { position: o })); }
  const cotes = [-1, 1].map(s => { const c = (d, y) => { const p = pt(d, y); p[k] += s * l / 2; return p; }; return { axe: k, bas: c(long, pied + descente / (n + 1)), haut: c(0, haut) }; });
  return { points: [pt(long, pied), pt(0, haut - descente / (n + 1))], cotes, largeur: l, marches: n, pieces: [{ couleur: rgb(e.couleur), rugosite: .7, triangles: t }] };
}

// Hauteurs où la verticale u = m coupe un contour 3D refermé, le long de l'axe k : son haut et son bas exacts, même entre deux sommets.
export function coupes(q, k, m) { return q.flatMap((p, i) => { const r = q[(i + 1) % q.length], d = r[k] - p[k]; return (p[k] - m) * (r[k] - m) <= 0 && Math.abs(d) > 1e-9 ? [p[1] + (r[1] - p[1]) * (m - p[k]) / d] : []; }); }

// Un garde-corps longe le bord de son plancher : le premier bord que rencontre le regard, dans toutes les directions où on le voit.
// P : ses points dans le nuage ; planchers : [{ dalle: { contour, y } }]. Rend { axe, valeur } ou null.
export function auBordDe(e, P, planchers, vue, W, H) {
  const m = mediane(P.map(p => p[1])), loin = mediane(P.map(p => Math.hypot(p[0], p[2]))), [x0, y0, x1, y1] = e.boite, choix = [];
  for (const { dalle } of planchers.filter(o => o.dalle.y < m + .1 && o.dalle.y > m - .9)) {
    const q = []; for (let i = 0; i < 9; i++) { const r = vue.rayon((x0 + (i + .5) / 9 * (x1 - x0)) / 1000 * W, (y0 + y1) / 2000 * H), L = Math.hypot(r[0], r[2]), t = versBord(dalle.contour, [r[0] / L, -r[2] / L]); if (t) q.push([r[0] / L * t, r[2] / L * t]); }
    if (q.length < 7) continue; const [ex, ez] = [0, 1].map(k => centile(q.map(p => p[k]), .85) - centile(q.map(p => p[k]), .15)), axe = ex < ez ? 0 : 2, ecart = Math.abs(Math.log(mediane(q.map(p => Math.hypot(...p))) / loin));
    if (Math.min(ex, ez) < Math.max(ex, ez) * .3 && ecart < .35) choix.push({ axe, valeur: mediane(q.map(p => p[axe / 2])) * 1.004, sol: dalle.y, ecart: ecart + (m - dalle.y) * .2 });
  }
  const c = choix.sort((a, b) => a.ecart - b.ecart)[0]; return c ? { axe: c.axe, valeur: c.valeur, bord: c.sol } : null;
}

// Un mur vu au-dessus d'un garde-corps continue derrière lui jusqu'au plancher : ce qui passe devant ne l'arrête pas. Rend la nouvelle hauteur de son pied, ou null.
export function piedDeMur({ axe, valeur, vert }, boite, gardes) {
  for (const { boite: g, ligne, plan } of gardes) { if (!plan || plan.axe !== axe || valeur / plan.valeur < 1.03) continue; const large = Math.min(boite[2], g[2]) - Math.max(boite[0], g[0]); if (large < .5 * Math.min(boite[2] - boite[0], g[2] - g[0]) || boite[1] > g[1] + 5 || boite[3] < g[1] || boite[3] > g[3] + 5) continue; const y = Math.min(...ligne.points.map(p => p[1])); if (y < vert[0]) return y; }
  return null;
}

// Marche d'un escalier (points : [bas, haut], marches) où tombe un regard. percer(y) : point du regard à cette hauteur. Rend ce point, ou null.
export function surMarche({ points, marches: n }, percer, tolerance = 1.5) {
  const [a, b] = [points[0], points.at(-1)], d = [b[0] - a[0], b[2] - a[2]], L = d[0] ** 2 + d[1] ** 2; if (!L) return null; let m = null;
  for (let i = 0; i < n; i++) { const y = a[1] + (b[1] - a[1]) * (i + 1) / n, p = percer(y); if (!p) continue; const s = ((p[0] - a[0]) * d[0] + (p[2] - a[2]) * d[1]) / L * n - i, e = Math.max(0, -s, s - 1); if (!m || e < m.e) m = { p: [p[0], y, p[2]], e, i }; }
  if (!m || m.e > tolerance) return null; // la profondeur de l’escalier est connue à une marche près environ
  // Au milieu du giron : au bord, l'objet entrerait dans la contremarche suivante. Le point glisse le long du regard, vu de dessus, à hauteur égale.
  const k = (m.i + .5) / n, c = [a[0] + d[0] * k, a[2] + d[1] * k], den = m.p[0] * d[0] + m.p[2] * d[1], t = Math.abs(den) > 1e-6 ? (c[0] * d[0] + c[1] * d[1]) / den : 1; return t > .8 && t < 1.25 ? [m.p[0] * t, m.p[1], m.p[2] * t] : m.p;
}

// Un poteau tout entier dans la balustrade d'un balcon en est un montant : elle a déjà les siens, et il ne descend pas jusqu'au sol.
export function montantDeBalcon(e, elements) {
  if (e.type !== 'poteau') return false; const dans = (b, m) => e.boite[0] > b[0] - m && e.boite[2] < b[2] + m && e.boite[3] < b[3] + m;
  return elements.some(o => o.type === 'garde-corps' && dans(o.boite, 6) && e.boite[1] < o.boite[3] - 10 && elements.some(b => b.type === 'balcon' && dans(b.boite, 6) && Math.abs(b.boite[3] - o.boite[3]) < 40));
}
