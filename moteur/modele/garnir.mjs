// Coussins et plaids d'un canapé : ils reposent sur l'assise, contre le dossier, ou pendent d'un accoudoir ; la photo dit où.
import { arrondi, coussin, poser } from './formes.mjs';
import { CARCASSE } from './fabriques/sieges.mjs';

// Parts d'un canapé : hauteur d'assise, face avant du dossier, largeur d'accoudoir, hauteurs d'accoudoir et de dossier.
const ASSISE = .47, DOSSIER = -.14, ACCOUDOIR = .62, HAUT = .98, PENTE = -16;
// Un coussin posé s'enfonce un peu dans une assise souple (mètres).
const ENFONCE = .05;
const borne = (v, a, b) => Math.max(a, Math.min(b, v));
// Un canapé bas à dossiers mobiles a ses propres cotes.
const bras = s => s.bas ? CARCASSE(s).bras : s.l * .1, assiseDe = s => s.assise ?? (s.bas ? CARCASSE(s).assise : ASSISE * s.h), coteDe = s => s.bas ? CARCASSE(s).cote : ACCOUDOIR * s.h;
const repere = s => { const a = (s.lacet ?? 0) * Math.PI / 180, c = Math.cos(a), d = Math.sin(a); return { vers: ([x, y, z]) => [c * (x - s.x) - d * (z - s.z), y - s.y, d * (x - s.x) + c * (z - s.z)], monde: ([x, y, z]) => [s.x + c * x + d * z, s.y + y, s.z - d * x + c * z] }; };

// Premier triangle touché par le rayon o + t·d : la distance t, ou null.
export function toucher(triangles, o, d) {
  let m = null; for (const [a, b, c] of triangles) {
    const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], u = c[0] - a[0], v = c[1] - a[1], w = c[2] - a[2], i = d[1] * w - d[2] * v, j = d[2] * u - d[0] * w, k = d[0] * v - d[1] * u, det = x * i + y * j + z * k; if (Math.abs(det) < 1e-12) continue;
    const X = o[0] - a[0], Y = o[1] - a[1], Z = o[2] - a[2], q = (X * i + Y * j + Z * k) / det; if (q < 0 || q > 1) continue; const I = Y * z - Z * y, J = Z * x - X * z, K = X * y - Y * x, r = (d[0] * I + d[1] * J + d[2] * K) / det; if (r < 0 || q + r > 1) continue; const t = (u * I + v * J + w * K) / det; if (t > 1e-6 && (m === null || t < m)) m = t;
  }
  return m;
}
// Hauteur d'assise et face avant du dossier lues sur la forme construite, quelle qu'elle soit : un rayon descend sur la moitié avant de l'assise,
// un autre part de devant vers le fond, un peu au-dessus. Une forme qui ne répond pas, ou répond hors du plausible, garde les parts habituelles.
export function relever(s, triangles) {
  const r = repere(s), dire = v => { const o = r.monde([0, 0, 0]); return r.monde(v).map((q, k) => q - o[k]); }, lire = l => { const v = l.filter(q => q !== null).sort((a, b) => a - b); return v.length ? v[v.length >> 1] : null; };
  const haut = lire([-.2, 0, .2].map(u => { const t = toucher(triangles, r.monde([u * s.l, 2 * s.h, .2 * s.p]), dire([0, -1, 0])); return t === null ? null : 2 * s.h - t; })), assise = haut !== null && haut > .25 * s.h && haut < .75 * s.h ? haut : null;
  const fond = assise === null ? null : lire([-.2, 0, .2].map(u => { const t = toucher(triangles, r.monde([u * s.l, assise + .12 * s.h, s.p]), dire([0, 0, -1])); return t === null ? null : s.p - t; })), avant = fond !== null && fond > -.45 * s.p && fond < .15 * s.p ? fond : null;
  return { assise, avant };
}

// Point du plan du dossier (dans le repère du canapé) que montre un pixel ; la caméra est à la hauteur 1.
export function surDossier(s, rayon, z = DOSSIER * s.p) {
  const r = repere(s), o = r.vers([0, 1, 0]), b = r.vers([rayon[0], 1 + rayon[1], rayon[2]]), d = b.map((v, k) => v - o[k]); if (Math.abs(d[2]) < 1e-6) return null;
  const t = (z - o[2]) / d[2]; return t > 0 ? o.map((v, k) => v + d[k] * t) : null;
}

// coussins : [{ id, volume, rayon, haut }], rayons du centre et du haut de la boîte. Rend les volumes rangés, dans l'ordre reçu.
export function ranger(s, coussins, metre, avant = DOSSIER * s.p) {
  const pris = [], libre = s.l / 2 - bras(s);
  return coussins.map(c => {
    const v = c.volume, e = .15 * metre, q = surDossier(s, c.rayon, avant) ?? repere(s).vers([v.x, v.y, v.z]), t = c.haut && surDossier(s, c.haut, avant), l = borne(v.l, .4 * metre, Math.min(.68 * metre, libre * .9)), h = borne(t ? t[1] - assiseDe(s) : v.h, .36 * metre, .52 * metre);
    const x = borne(q[0], -libre + l / 2, libre - l / 2); let rang = 0; while (rang < 3 && pris.some(p => p.rang === rang && Math.abs(p.x - x) < (p.l + l) * .36)) rang++; pris.push({ x, l, rang });
    const [X, Y, Z] = repere(s).monde([x, assiseDe(s), avant + e * (.5 + rang * .9) + Math.sin(-PENTE * Math.PI / 180) * h]);
    return { ...v, x: X, y: Y, z: Z, l, h, p: e, lacet: (s.lacet ?? 0) + (rang ? (x > 0 ? -7 : 7) : 0) };
  });
}
// Un coussin jeté n'est pas toujours à plat contre le dossier : il se tourne en biais ou se cale contre un accoudoir. Plusieurs angles, places et tailles sont essayés,
// et la boîte vue sur la photo choisit. boite : [x0, y0, x1, y1] ; projeter(point du monde) → [x, y] dans la même unité, ou null. pris : emprises déjà posées.
// Le bas compte peu : un autre coussin le cache souvent. Rend { ...volume, emprise } ; depart est la place contre le dossier.
export function caler(s, depart, boite, projeter, metre, avant, pris = []) {
  const m = repere(s), libre = s.l / 2 - bras(s), fond = s.p / 2, e = depart.p, L = Math.max(1, boite[2] - boite[0]), T = Math.max(1, boite[3] - boite[1]), penche = Math.sin(-PENTE * Math.PI / 180); let mieux = null;
  const essai = (tour, l, h, u, w) => {
    const a = tour * Math.PI / 180, c = Math.cos(a), d = Math.sin(a), dx = Math.abs(c) * l / 2 + Math.abs(d) * e / 2, dz = Math.abs(d) * l / 2 + Math.abs(c) * e / 2, X = libre - dx - Math.abs(d) * penche * h, z0 = avant + dz + Math.abs(c) * penche * h, z1 = Math.max(z0, fond - dz); if (X < 0) return;
    const x = u * X, z = z0 + w * (z1 - z0), P = []; for (const i of [-1, 1]) for (const j of [0, 1]) for (const k of [-1, 1]) { const q = i * l / 2, r = k * e / 2 - j * penche * h; P.push(projeter(m.monde([x + c * q + d * r, assiseDe(s) + j * h, z - d * q + c * r]))); } if (P.some(q => !q)) return;
    const b = [Math.min(...P.map(q => q[0])), Math.min(...P.map(q => q[1])), Math.max(...P.map(q => q[0])), Math.max(...P.map(q => q[1]))];
    // Deux coussins se serrent, ils ne se traversent pas : la part commune de leurs emprises au sol est comptée contre l'essai.
    const E = [x - dx, z - dz, x + dx, z + dz], commun = pris.reduce((t, q) => t + Math.max(0, Math.min(E[2], q[2]) - Math.max(E[0], q[0])) * Math.max(0, Math.min(E[3], q[3]) - Math.max(E[1], q[1])), 0) / (4 * dx * dz);
    const note = -(Math.abs(b[0] - boite[0]) + Math.abs(b[2] - boite[2])) / L - (Math.abs(b[1] - boite[1]) + .25 * Math.abs(b[3] - boite[3])) / T - Math.abs(Math.log(Math.max(1, b[2] - b[0]) / L)) - Math.abs(Math.log(Math.max(1, b[3] - b[1]) / T)) - .8 * commun - .1 * w - .002 * Math.abs(tour) / 3;
    if (!mieux || note > mieux.note) { const [Xm, Y, Z] = m.monde([x, assiseDe(s), z]); mieux = { note, v: { ...depart, x: Xm, y: Y, z: Z, l, h, lacet: (s.lacet ?? 0) + tour, emprise: E, note } }; }
  };
  for (const tour of [0, 25, -25, 50, -50, 90, -90]) for (const l of [.42, .5, .58].map(v => v * metre)) for (const h of [.36, .44, .5].map(v => v * metre)) for (let u = -1; u <= 1.001; u += .125) for (const w of [0, .35, .7]) essai(tour, l, h, u, w);
  return mieux?.v ?? depart;
}
export const piecesCoussin = (v, couleur, metre) => [{ triangles: poser(coussin(v.l, v.h, v.p, 16), { inclinaison: PENTE, position: [0, 0, 0] }).map(t => t.map(p => p)), couleur, rugosite: 1 }].map(q => ({ ...q, triangles: poser(q.triangles, { position: [v.x, v.y, v.z], lacet: v.lacet }) }));

// Coussin de dossier : un bloc aux arêtes rondes, un peu bombé au milieu de ses faces et creusé au milieu de son dessus.
const couper = l => l.flatMap(([a, b, c]) => { const m = (p, q) => p.map((v, k) => (v + q[k]) / 2), d = m(a, b), e = m(b, c), f = m(c, a); return [[a, d, f], [d, b, e], [f, e, c], [d, e, f]]; });
const rembourrer = ({ l, h, p }) => couper(couper(arrondi(l, h, p * .8, p * .3, 4))).map(t => t.map(([x, y, z]) => { const u = 2 * x / l, w = 2 * y / h - 1, b = Math.max(0, (1 - u * u) * (1 - w * w)); return [x, y - (w > 0 ? w * h * .05 * Math.max(0, 1 - u * u) : 0), z * (1 + .25 * b)]; }));
export const piecesDossier = (v, couleur) => [{ triangles: poser(poser(rembourrer(v), { inclinaison: PENTE * .5 }), { position: [v.x, v.y, v.z], lacet: v.lacet }), couleur, rugosite: 1 }];

// Le support d'un plaid est la crête (accoudoirs ou dossier) dont le milieu tombe au plus près de lui sur la photo.
export function crete(s, vue, [px, py]) {
  const r = repere(s), w = bras(s), l = []; for (const g of [-1, 1]) l.push({ sur: 'accoudoir', long: 2, a: [g * (s.l / 2 - w / 2), coteDe(s), -.1 * s.p], b: [g * (s.l / 2 - w / 2), coteDe(s), .4 * s.p], large: w * 1.3 });
  l.push({ sur: 'dossier', long: 0, a: [-s.l / 2 + w, HAUT * s.h, -.33 * s.p], b: [s.l / 2 - w, HAUT * s.h, -.33 * s.p], large: s.p * .34 });
  let m = null; for (const c of l) for (let i = 0; i <= 12; i++) { const p = c.a.map((v, k) => v + (c.b[k] - v) * i / 12), M = r.monde(p), q = vue.pixel([M[0], M[1] - 1, M[2]]); if (!q) continue; const d = Math.hypot(q[0] - px, q[1] - py); if (!m || d < m.d) m = { ...c, p, d }; }
  return m;
}
// Étoffe pliée en deux sur la crête : elle épouse le dessus et pend des deux côtés, avec des plis souples.
export function draper(s, c, largeur, chute, metre) {
  const n = 28, k = 14, e = .02 * metre, R = c.large / 2 + e, pts = [], L = 2 * chute + 2 * R, bout = f => { const a = f * L; return a < chute ? [-R, a - chute] : a > L - chute ? [R, L - chute - a] : [a - chute - R, Math.sqrt(Math.max(0, 1 - ((a - chute - R) / R) ** 4)) * e * 1.5]; };
  for (let i = 0; i <= n; i++) for (let j = 0; j <= k; j++) { const [t, y] = bout(i / n), u = (j / k - .5) * largeur, pend = Math.max(0, -y) / chute, pli = Math.sin(j / k * 19 + 1) * .013 * metre * (.4 + pend), o = t + Math.sign(t || 1) * (Math.abs(pli) + .006 * metre), bord = Math.sin(j * 2.3) * .012 * metre * pend; pts.push(c.long === 2 ? [c.p[0] + o, c.p[1] + e + y + bord, c.p[2] + u] : [c.p[0] + u, c.p[1] + e + y + bord, c.p[2] + o]); }
  const m = repere(s).monde, P = pts.map(m), t = []; for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) { const a = i * (k + 1) + j, [A, B, C, D] = [a, a + 1, a + k + 2, a + k + 1].map(q => P[q]); t.push([A, B, C], [A, C, D], [A, C, B], [A, D, C]); }
  return t;
}

// Le tissu épouse ce que la photo montre : chaque point de son détourage est posé sur le premier meuble que son rayon touche, à peine devant.
// Là où le rayon passe à côté (un pan qui pend), il reste à la profondeur du point touché le plus proche. Rend les triangles, ou null sans appui.
export function epouser(appui, masque, vue, W, H, metre) {
  if (!masque?.plages?.length || !appui.length) return null; const plein = new Uint8Array(masque.w * masque.h); let x0 = masque.w, y0 = masque.h, x1 = 0, y1 = 0;
  for (let k = 0; k < masque.plages.length; k += 2) for (let p = masque.plages[k], f = p + masque.plages[k + 1]; p < f; p++) { plein[p] = 1; const x = p % masque.w, y = Math.floor(p / masque.w); x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
  const pas = Math.max(x1 - x0, y1 - y0) / 56, nx = Math.max(1, Math.round((x1 - x0) / pas)), ny = Math.max(1, Math.round((y1 - y0) / pas)), dx = (x1 - x0) / nx, dy = (y1 - y0) / ny, cases = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { let n = 0; for (const u of [.2, .5, .8]) for (const v of [.2, .5, .8]) n += plein[Math.floor(y0 + (j + v) * dy) * masque.w + Math.floor(x0 + (i + u) * dx)]; if (n >= 4) cases.push([i, j]); }
  const coins = new Map(), cle = (i, j) => j * (nx + 1) + i; for (const [i, j] of cases) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) coins.set(cle(i + a, j + b), { i: i + a, j: j + b });
  // Le bord suit la grille en marches : ses points sont adoucis le long du contour avant d'être lancés.
  const dedans = new Set(cases.map(([i, j]) => cle(i, j))), voisins = [...coins.values()].filter(c => [[0, 0], [-1, 0], [0, -1], [-1, -1]].some(([a, b]) => c.i + a < 0 || c.i + a >= nx || !dedans.has(cle(c.i + a, c.j + b)))), bord = new Set(voisins.map(c => cle(c.i, c.j)));
  for (const c of coins.values()) { c.u = c.i; c.v = c.j; }
  for (let n = 0; n < 4; n++) { const nouveau = voisins.map(c => { const v = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => c.i + a >= 0 && c.i + a <= nx && bord.has(cle(c.i + a, c.j + b))).map(([a, b]) => coins.get(cle(c.i + a, c.j + b))); return v.length < 2 ? [c.u, c.v] : [(c.u + v.reduce((t, q) => t + q.u, 0) / v.length) / 2, (c.v + v.reduce((t, q) => t + q.v, 0) / v.length) / 2]; }); voisins.forEach((c, k) => [c.u, c.v] = nouveau[k]); }
  const O = [0, 1, 0]; for (const c of coins.values()) { c.d = vue.rayon((x0 + c.u * dx) / masque.w * W, (y0 + c.v * dy) / masque.h * H); c.t = toucher(appui, O, c.d); }
  const touches = [...coins.values()].filter(c => c.t !== null); if (touches.length < coins.size * .15) return null;
  for (const c of coins.values()) if (c.t === null) { let m = null, l = Infinity; for (const q of touches) { const d = (q.i - c.i) ** 2 + (q.j - c.j) ** 2; if (d < l) { l = d; m = q; } } c.z = m.t * Math.hypot(...m.d); } else c.z = c.t * Math.hypot(...c.d);
  for (let n = 0; n < 5; n++) { const z = new Map(); for (const [k, c] of coins) { const v = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => c.i + a >= 0 && c.i + a <= nx && coins.get(cle(c.i + a, c.j + b))).filter(Boolean); z.set(k, v.length ? Math.min(c.z, (c.z + v.reduce((t, q) => t + q.z, 0) / v.length) / 2) : c.z); } for (const [k, c] of coins) c.z = z.get(k); }
  // Des plis souples, et jamais sous le sol.
  for (const c of coins.values()) { let t = Math.max(0, c.z - (.04 + .012 * Math.sin(c.i * .9 + c.j * .25)) * metre) / Math.hypot(...c.d); if (c.d[1] < 0) t = Math.min(t, -.99 / c.d[1]); c.P = O.map((v, k) => v + c.d[k] * t); }
  const t = []; for (const [i, j] of cases) { const [A, B, C, D] = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => coins.get(cle(i + a, j + b)).P); t.push([A, B, C], [A, C, D], [A, C, B], [A, D, C]); }
  return t.length ? t : null;
}

// Un gros coussin de la même étoffe que le canapé est un de ses dossiers. Les teintes sont comparées sans leur clarté, qui change avec le jour.
const teinte = c => { const v = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), s = v[0] + v[1] + v[2] || 1; return v.map(x => x / s); };
const ecartEtoffe = (a, b) => Math.hypot(...teinte(a.couleur).map((v, k) => v - teinte(b.couleur)[k]));
export const memeEtoffe = (a, b) => ecartEtoffe(a, b) < .06;
export const estDossier = (c, s) => c.type === 'coussin' && c.aire > .13 * s.aire && memeEtoffe(c, s);
// L'autre dossier, plus loin, paraît petit : c'est un coussin dont l'étoffe est presque exactement celle du canapé. Rend les plus proches d'abord ; la silhouette tranche.
export const autresDossiers = (coussins, s, connus) => coussins.filter(c => c.type === 'coussin' && !connus.includes(c) && c.aire > .02 * s.aire && memeEtoffe(c, s)).map(c => ({ c, d: ecartEtoffe(c, s) })).filter(q => q.d < .01).sort((a, b) => a.d - b.d).slice(0, 2).map(q => q.c);

// Dossiers mobiles : côte à côte entre les accoudoirs, debout sur l'assise contre la structure basse. Rend leurs places et la profondeur de leur face avant.
export function dossiers(s, metre) {
  const { bras, dos } = CARCASSE(s), n = s.l < 1.5 * metre ? 1 : 2, w = (s.l - 2 * bras) / n, p = Math.min(.27 * metre, s.p * .28), y = assiseDe(s), h = s.h * 1.27 - y, z = -s.p / 2 + dos + p * .5;
  return { avant: z + p * .55 + Math.sin(-PENTE * .5 * Math.PI / 180) * h * .5, places: Array.from({ length: n }, (_, i) => { const x = (i + .5) * w - w * n / 2, [X, Y, Z] = repere(s).monde([x, y, z + .1 * p]); return { u: x, x: X, y: Y, z: Z, l: w * .98, h, p, lacet: s.lacet ?? 0, recouvrement: 1, fixe: true }; }) };
}
// À chaque place, le coussin de même étoffe dont la boîte lui ressemble le plus sur la photo ; ceux que leur taille désigne (dossier) passent d'abord, puis l'étoffe la plus proche.
export function attribuer(places, s, coussins, vue, [W, H]) {
  const l = []; places.forEach((v, i) => { const r = repere({ ...v, lacet: v.lacet }), q = [-1, 1].flatMap(a => [0, 1].flatMap(b => [-1, 1].map(c => { const M = r.monde([a * v.l / 2, b * v.h, c * v.p / 2]); return vue.pixel([M[0], M[1] - 1, M[2]]); }))); if (q.some(x => !x)) return; const X = q.map(x => x[0] / W * 1000), Y = q.map(x => x[1] / H * 1000), B = [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)], aire = b => (b[2] - b[0]) * (b[3] - b[1]);
    for (const c of coussins) { const b = c.boite, n = Math.max(0, Math.min(b[2], B[2]) - Math.max(b[0], B[0])) * Math.max(0, Math.min(b[3], B[3]) - Math.max(b[1], B[1])); if (n > .3 * aire(b)) l.push({ i, id: c.id, note: n / (aire(b) + aire(B) - n) + (c.dossier ? 1 : 0) - 5 * (c.ecart ?? 0) }); } });
  const pris = new Map(); for (const c of l.sort((a, b) => b.note - a.note)) if (!pris.has(c.i) && ![...pris.values()].includes(c.id)) pris.set(c.i, c.id); return pris;
}

// Un canapé d'angle porte ses coussins comme deux canapés droits : l'aile du fond, puis celle qui revient. Rend leurs volumes, tournés vers l'intérieur du coin.
export function ailes(v, modele, metre) {
  const cote = modele?.startsWith('canapé d’angle') ? modele.endsWith('droite') ? 1 : -1 : 0; if (!cote) return [v];
  const e = Math.min(metre, v.l * .45, v.p * .55), { monde } = repere(v), en = (x, z) => { const [X, , Z] = monde([x, 0, z]); return { x: X, z: Z }; };
  return [{ ...v, ...en(0, -v.p / 2 + e / 2), p: e }, { ...v, ...en(cote * (v.l / 2 - e / 2), e / 2), l: v.p - e, p: e, lacet: (v.lacet ?? 0) - 90 * cote }];
}
// Range tous les coussins et plaids posés sur un canapé, ou vus juste au-dessus de son dossier.
export function garnir(objets, { inventaire, vue, W, H, metre }) {
  const par = new Map(inventaire.elements.map(e => [e.id, e])), canapes = objets.filter(o => o.type === 'canapé' && o.volume).flatMap(o => ailes(o.volume, o.modele, metre).map((volume, i, l) => l.length > 1 ? { ...o, volume, aile: true } : o)), centre = b => [(b[0] + b[2]) / 2000 * W, (b[1] + b[3]) / 2000 * H], voir = M => { const q = vue.pixel([M[0], M[1] - 1, M[2]]); return q && [q[0] / W * 1000, q[1] / H * 1000]; }; if (!canapes.length) return;
  // Des deux ailes, un coussin est sur celle où sa place redonne le mieux la boîte vue sur la photo ; un plaid, sur celle dont la crête passe le plus près de lui.
  const choix = new Map(), meilleure = (o, l) => { if (!choix.has(o.id)) { const b = par.get(o.id)?.boite, note = s => { if (!b) return 0; if (o.type === 'plaid') return -(crete(s.volume, vue, centre(b))?.d ?? 1e9); const d = ranger(s.volume, [{ volume: o.volume, rayon: vue.rayon(...centre(b)), haut: vue.rayon((b[0] + b[2]) / 2000 * W, b[1] / 1000 * H) }], metre)[0]; return caler(s.volume, d, b, voir, metre, DOSSIER * s.volume.p).note ?? -1e9; }; choix.set(o.id, l.map(s => ({ s, n: note(s) })).sort((p, q) => q.n - p.n)[0].s); } return choix.get(o.id); };
  const siege = o => { const l = canapes.filter(s => s.id === (o.support ?? par.get(o.id)?.pose_sur)), direct = l.length > 1 && o.volume ? meilleure(o, l) : l[0]; if (direct || o.type !== 'coussin') return direct; const b = par.get(o.id)?.boite; if (!b) return null;
    return canapes.find(({ volume: s }) => { const q = surDossier(s, vue.rayon(...centre(b))); return q && Math.abs(q[0]) < s.l / 2 && q[1] > ASSISE * s.h && q[1] < HAUT * s.h + .35 * metre; }); };
  const adosses = new Set();
  for (const s of canapes) {
    const siens = objets.filter(o => o.type === 'coussin' && o.volume && par.get(o.id) && siege(o) === s); const lu = relever(s.volume, (s.pieces ?? []).flatMap(p => p.triangles ?? [])); s.volume = { ...s.volume, assise: lu.assise === null ? undefined : lu.assise - ENFONCE * metre }; let avant = lu.avant ?? undefined;
    if (s.modele === 'canapé à dossiers') {
      const d = dossiers(s.volume, metre), qui = attribuer(d.places, s.volume, siens.map(o => par.get(o.id)).filter(c => memeEtoffe(c, par.get(s.id))).map(c => ({ ...c, dossier: estDossier(c, par.get(s.id)), ecart: ecartEtoffe(c, par.get(s.id)) })), vue, [W, H]); avant = d.avant;
      d.places.forEach((v, i) => { let o = siens.find(c => c.id === qui.get(i)); if (o) { siens.splice(siens.indexOf(o), 1); const b = par.get(o.id).boite, t = surDossier(s.volume, vue.rayon((b[0] + b[2]) / 2000 * W, b[1] / 1000 * H), avant); if (t) v = { ...v, h: borne(t[1] - assiseDe(s.volume), .3 * metre, v.h) }; } else if (!(o = objets.find(c => c.id === `${s.id}-dossier-${i + 1}`))) objets.push(o = { id: `${s.id}-dossier-${i + 1}`, type: 'coussin', deduit: true, pieces: [{ couleur: s.pieces[0].couleur }] }); adosses.add(o.id); o.volume = v; o.support = s.id; o.pieces = piecesDossier(v, o.pieces[0].couleur); });
    }
    const l = siens.sort((a, b) => b.volume.l * b.volume.h - a.volume.l * a.volume.h), r = ranger(s.volume, l.map(o => { const b = par.get(o.id).boite; return { id: o.id, volume: o.volume, rayon: vue.rayon(...centre(b)), haut: vue.rayon((b[0] + b[2]) / 2000 * W, b[1] / 1000 * H) }; }), metre, avant), pris = [], projeter = M => { const q = vue.pixel([M[0], M[1] - 1, M[2]]); return q && [q[0] / W * 1000, q[1] / H * 1000]; };
    l.forEach((o, i) => { const { emprise, note, ...v } = caler(s.volume, r[i], par.get(o.id).boite, projeter, metre, avant ?? DOSSIER * s.volume.p, pris); r[i] = v; if (emprise) pris.push(emprise); });
    l.forEach((o, i) => { o.volume = r[i]; o.support = s.id; if (s.aile) o.aile = s.volume; o.pieces = piecesCoussin(r[i], o.pieces[0].couleur, metre); });
  }
  const faces = o => (o?.pieces ?? []).flatMap(p => p.triangles ?? []);
  // Les plaids viennent après : ils passent par-dessus les dossiers et les coussins déjà posés.
  for (const o of objets.filter(o => o.type === 'plaid' && o.volume && par.get(o.id))) {
    const s = siege(o); if (!s) continue; const couvert = objets.filter(q => q.id === s.id || adosses.has(q.id) && q.support === s.id).flatMap(faces); // les coussins jetés restent devant le plaid
    let triangles = epouser(couvert, inventaire.masques?.[o.id], vue, W, H, metre);
    if (!triangles) { const c = crete(s.volume, vue, centre(par.get(o.id).boite)); if (!c) continue; triangles = draper(s.volume, c, borne(o.volume.l, .45 * metre, .7 * metre), Math.min(.42 * metre, c.p[1] * .7), metre); }
    const P = triangles.flat(), [x0, y0, z0] = [0, 1, 2].map(k => P.reduce((m, p) => Math.min(m, p[k]), Infinity)), [x1, y1, z1] = [0, 1, 2].map(k => P.reduce((m, p) => Math.max(m, p[k]), -Infinity));
    o.volume = { ...o.volume, x: (x0 + x1) / 2, y: y0, z: (z0 + z1) / 2, l: x1 - x0, h: y1 - y0, p: z1 - z0, lacet: 0 }; o.support = s.id; o.pieces = [{ ...o.pieces[0], triangles }];
  }
}
