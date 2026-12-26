// Ce que la photo cache d'une maison mais que sa logique impose : un toit plat couvre tous ses murs, un foyer adossé a son conduit. Module pur.
import { repere, sousLePan } from './poteaux.mjs';
import { enveloppe } from './volume.mjs';

const dedans = (c, x, y) => { let d = false; for (let i = 0, j = c.length - 1; i < c.length; j = i++) if (c[i][1] > y !== c[j][1] > y && x < (c[j][0] - c[i][0]) * (y - c[i][1]) / (c[j][1] - c[i][1]) + c[i][0]) d = !d; return d; };

// points : contour d'un pan presque plat, coupé là où un arbre le cachait ; murs : [{ axe, valeur, contour [u, y] }]. Rend le contour agrandi
// jusqu'au-dessus des murs voisins qui montent jusqu'à lui et que rien ne couvre, avec un débord, ou null si tous sont couverts.
export function couvrir(points, murs, metre, { autres = [], debord = .5, portee = 5 } = {}) {
  if (autres.length) return null; // plusieurs toits : chacun a ses murs, et rien ne dit lequel couvre celui-ci
  const { n, centre } = repere(points); if (Math.abs(n[1]) < .93) return null; const y = (x, z) => centre[1] - (n[0] * (x - centre[0]) + n[2] * (z - centre[2])) / n[1], sol = points.map(p => [p[0], p[2]]), plus = [], loin = (x, z) => Math.min(...sol.map((a, i) => { const b = sol[(i + 1) % sol.length], d = [b[0] - a[0], b[1] - a[1]], t = Math.max(0, Math.min(1, ((x - a[0]) * d[0] + (z - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1))); return Math.hypot(x - a[0] - d[0] * t, z - a[1] - d[1] * t); }));
  for (const { axe, valeur, contour } of murs) {
    const u = contour.map(p => p[0]), haut = Math.max(...contour.map(p => p[1])), P = v => axe === 0 ? [valeur, v] : [v, valeur], bouts = [Math.min(...u), Math.max(...u)].map(P), mi = P((Math.min(...u) + Math.max(...u)) / 2), ecart = y(...mi) - haut;
    if (ecart < -.4 * metre || ecart > .7 * metre) continue; const nus = bouts.filter(([x, z]) => !dedans(sol, x, z)); if (!nus.length || nus.some(q => loin(...q) > portee * metre) || Math.min(...bouts.map(q => dedans(sol, ...q) ? 0 : loin(...q))) > metre) continue;
    const d = debord * metre; for (const [x, z] of nus) plus.push([x - d, z - d], [x + d, z - d], [x + d, z + d], [x - d, z + d]);
  }
  return plus.length ? enveloppe([...sol, ...plus]).map(([x, z]) => [x, y(x, z), z]) : null;
}

// Conduit d'un foyer adossé à un mur : une bande plus sombre que le mur, juste au-dessus de lui et jusqu'au toit. v : volume du foyer. Rend un volume ou null.
export function conduitVu(v, pans, { vue, photo, metre }) {
  const top = v.y + v.h, haut = sousLePan(v, pans, metre, 5); if (!haut || haut - top < .5 * metre) return null; const a = (v.lacet ?? 0) * Math.PI / 180, N = 41, R = 14, clair = Array.from({ length: N }, () => [[], []]);
  for (let j = 0; j < R; j++) for (let i = 0; i < N; i++) { const s = (i / (N - 1) - .5) * 2.4 * v.l, q = vue.pixel([v.x + s * Math.cos(a), top + (haut - top) * (.06 + .85 * j / (R - 1)) - 1, v.z - s * Math.sin(a)]); if (!q) return null; const x = Math.floor(q[0]), y = Math.floor(q[1]); if (x < 0 || y < 0 || x >= photo.width || y >= photo.height) return null; const k = 3 * (y * photo.width + x); clair[i][j < R / 2 ? 0 : 1].push(.3 * photo.data[k] + .59 * photo.data[k + 1] + .11 * photo.data[k + 2]); }
  // La bande doit se voir dans la moitié basse comme dans la moitié haute : une ombre ou une fenêtre n'y ferait pas un trait continu.
  const med = l => l.slice().sort((a, b) => a - b)[l.length >> 1], bandes = [0, 1].map(h => { const c = clair.map(q => med(q[h])), bord = c.filter((_, i) => Math.abs(i / (N - 1) - .5) * 2.4 > .5), mur = med(bord), mi = (N - 1) / 2, noir = i => c[i] < mur * .78; let g = -1; for (let d = 0; d <= 7 && g < 0; d++) g = noir(mi - d) ? mi - d : noir(mi + d) ? mi + d : -1; if (g < 0) return null; let b = g; while (g > 0 && noir(g - 1)) g--; while (b < N - 1 && noir(b + 1)) b++; return [g, b]; });
  if (bandes.some(b => !b)) return null; if (Math.min(bandes[0][1], bandes[1][1]) < Math.max(bandes[0][0], bandes[1][0])) return null; const g = (bandes[0][0] + bandes[1][0]) / 2, b = (bandes[0][1] + bandes[1][1]) / 2, l = (b - g + 1) / (N - 1) * 2.4 * v.l; if (l < .1 * v.l || l > .75 * v.l) return null;
  const s = ((g + b) / 2 / (N - 1) - .5) * 2.4 * v.l; return { x: v.x + s * Math.cos(a), y: top, z: v.z - s * Math.sin(a), l, h: haut - top, p: Math.min(l, v.p ?? l), lacet: v.lacet ?? 0 };
}

// Un toit plat est un rectangle dans les axes de la maison ; un angle que cachent des arbres paraît rogné. Il est rendu, sauf si la photo
// montre le ciel à sa place. points : contour [x, y, z] à une hauteur ; ciel(p) : ce point de l'espace tombe-t-il sur du ciel ?
export function equarrir(points, ciel) {
  const y = points[0][1], X = points.map(p => p[0]), Z = points.map(p => p[2]), [x0, x1, z0, z1] = [Math.min(...X), Math.max(...X), Math.min(...Z), Math.max(...Z)], sur = (v, w) => Math.abs(v - w) < 1e-6, r = [];
  const coin = (cx, cz) => { const a = points.filter(p => sur(p[0], cx)).sort((p, q) => Math.abs(p[2] - cz) - Math.abs(q[2] - cz))[0], b = points.filter(p => sur(p[2], cz)).sort((p, q) => Math.abs(p[0] - cx) - Math.abs(q[0] - cx))[0]; let n = 0, t = 0;
    for (let i = 0; i <= 8; i++) for (let j = 0; i + j <= 8; j++) { const u = i / 8, v = j / 8, p = [cx + (b[0] - cx) * u, y, cz + (a[2] - cz) * v]; t++; if (ciel(p)) n++; } return n / t > .15 ? [[cx, y, a[2]], [b[0], y, cz]] : [[cx, y, cz]]; };
  for (const [i, [x, z]] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].entries()) { const c = coin(x, z); if (c.length === 1) r.push(c[0]); else r.push(...(i % 2 ? [c[1], c[0]] : c)); }
  return r;
}
// Les deux pointes d'un toit rectangulaire tombent aux bouts de ce que la photo en montre : chacune glisse le long de l'arête visible, vers
// l'angle le plus proche de l'œil. u(p) : abscisse du point sur l'image ; bornes : [gauche, droite] du toit vu.
export function borner(rect, u, [g, d]) {
  if (rect.length !== 4) return rect; const r = rect.map(p => p.slice()), i = r.map((p, i) => [Math.hypot(p[0], p[2]), i]).sort((a, b) => a[0] - b[0])[0][1], N = r[i];
  for (const j of [(i + 1) % 4, (i + 3) % 4]) { const A = r[j], k = Math.abs(A[0] - N[0]) > Math.abs(A[2] - N[2]) ? 0 : 2, dans = t => { const p = A.slice(); p[k] = N[k] + (A[k] - N[k]) * t; const x = u(p); return x !== null && x >= g && x <= d; }; if (dans(1) || !dans(.02)) continue;
    let a = .02, b = 1; for (let n = 0; n < 24; n++) { const m = (a + b) / 2; if (dans(m)) a = m; else b = m; } if (a < .4) continue; const v = N[k] + (A[k] - N[k]) * a, vieux = A[k]; for (const p of r) if (Math.abs(p[k] - vieux) < 1e-9) p[k] = v; }
  return r;
}
// Bouts d'un toit sur la photo, [gauche, droite]. Un arbre devant l'un d'eux le raccourcit : la maison, qu'il déborde un peu, dit alors où il va.
// Un arbre est devant si son pied est plus bas que celui de la maison.
export function boutsVus(toit, elements) {
  const m = elements.filter(e => e.type === 'maison').sort((a, b) => b.aire - a.aire)[0]?.boite, [a, b, c, d] = toit.boite, arbres = elements.filter(e => ['conifère', 'arbre nu', 'buisson'].includes(e.type)).map(e => e.boite), cache = x => arbres.some(q => q[0] < x + 4 && q[2] > x - 4 && q[1] < d && q[3] > (m?.[3] ?? 1e3)); if (!m) return [a, c];
  const marge = .05 * (m[2] - m[0]); return [cache(a) ? Math.min(a, m[0] - marge) : a, cache(c) ? Math.max(c, m[2] + marge) : c];
}
// Un toit unique, plat et rectangulaire, couvre tous les murs de sa maison : il s'étend jusqu'au plus lointain, avec un petit débord, et reste un rectangle.
// Un mur qui ne touche pas le toit (un pan lointain, derrière un arbre) n'est pas couvert par lui : il faut qu'un de ses bouts soit à moins d'un mètre.
export function abriter(rect, murs, debord, metre = Infinity) {
  if (rect.length !== 4 || rect.some(p => Math.abs(p[1] - rect[0][1]) > 1e-6) || !murs.length) return null; const b = k => [Math.min(...rect.map(p => p[k])), Math.max(...rect.map(p => p[k]))], X = b(0), Z = b(2), x = X.slice(), z = Z.slice();
  for (const { axe, valeur, contour } of murs) { const u = contour.map(p => p[0]), l = [Math.min(...u), Math.max(...u)], [mx, mz] = axe === 0 ? [[valeur, valeur], l] : [l, [valeur, valeur]]; if (Math.min(...l.map(v => { const [px, pz] = axe === 0 ? [valeur, v] : [v, valeur]; return Math.hypot(Math.max(X[0] - px, 0, px - X[1]), Math.max(Z[0] - pz, 0, pz - Z[1])); })) > metre) continue; for (const [t, m] of [[x, mx], [z, mz]]) { if (m[0] < t[0]) t[0] = m[0] - debord; if (m[1] > t[1]) t[1] = m[1] + debord; } }
  if (x[0] === X[0] && x[1] === X[1] && z[0] === Z[0] && z[1] === Z[1]) return null; return rect.map(p => [p[0] === X[0] ? x[0] : x[1], p[1], p[2] === Z[0] ? z[0] : z[1]]);
}

// Une maison sur pilotis ou sur une pente n'est pas vide dessous : sous chaque façade qui part du plancher, un soubassement sombre descend jusqu'au
// terrain, un peu en retrait. murs : [{ axe, valeur, contour, epaisseur }] ; planchers : hauteurs des terrasses. Rend des panneaux de même forme.
export function soubassements(murs, planchers, terrain, metre) {
  return murs.flatMap(p => { const bas = Math.min(...p.contour.map(c => c[1])), u = p.contour.filter(c => c[1] < bas + .1 * metre).map(c => c[0]), a = Math.min(...u), b = Math.max(...u);
    if (b - a < .3 * metre || bas - terrain < .15 * metre || !planchers.some(y => Math.abs(y - bas) < .3 * metre)) return [];
    const fond = terrain - .15 * metre; return [{ axe: p.axe, valeur: p.valeur + Math.sign(p.valeur) * .12 * metre, epaisseur: p.epaisseur, contour: [[a, fond], [b, fond], [b, bas], [a, bas]] }]; });
}

// Bout d'un versant : la découpe prend souvent la planche de rive de l'autre versant, qui, reportée sur ce plan-ci, l'allonge de plusieurs mètres.
// Un vrai versant est couvert du faîte à l'égout presque jusqu'au bout ; cette planche n'y laisse qu'un trait. points : [[pente, long]] de tous les pixels.
// L'œil est à long = 0 : cette planche ne se voit qu'au bout dont le pignon lui fait face, l'autre bout n'est jamais touché.
// Rend [début, fin] le long du faîte, ou null s'il n'y a rien à couper.
export function longueurVraie(points, { cases = 40, mince = .2, mini = .12 } = {}) {
  if (points.length < 80) return null; const w = points.map(p => p[1]).sort((a, b) => a - b), a = w[Math.floor(w.length * .002)], b = w[Math.floor(w.length * .998)], L = b - a; if (!(L > 1e-6)) return null;
  const l = Array.from({ length: cases }, () => [1e9, -1e9]); for (const [v, u] of points) { const i = Math.floor((u - a) / L * cases); if (i < 0 || i >= cases) continue; if (v < l[i][0]) l[i][0] = v; if (v > l[i][1]) l[i][1] = v; }
  const t = l.map(([p, q]) => Math.max(0, q - p)), plein = t.slice().sort((p, q) => p - q)[Math.floor(cases * .85)]; let i = 0, j = cases - 1; while (i < j && t[i] < mince * plein) i++; while (j > i && t[j] < mince * plein) j--;
  if (i < mini * cases || a < 0) i = 0; if (cases - 1 - j < mini * cases || b > 0) j = cases - 1; return i === 0 && j === cases - 1 || j - i < cases * .2 ? null : [a + L * i / cases, a + L * (j + 1) / cases];
}

// Vrai si le versant déduit serait devant la maison : juste au-dessus de sa rive, la photo montre encore des murs ou un balcon, pas le ciel ni les arbres.
// Le toit est alors un appentis adossé, à un seul pan. rive : ses deux bouts en pixels, du faîte à l'égout ; corps : octets, 1 où la maison est vue.
export function adosse([a, b], corps, W, H, part = .5) {
  if (!a || !b) return false; const d = Math.max(4, H * .02); let n = 0, vus = 0;
  for (let i = 1; i < 24; i++) { const x = Math.floor(a[0] + (b[0] - a[0]) * i / 24), y = Math.floor(a[1] + (b[1] - a[1]) * i / 24 - d); if (x < 0 || y < 0 || x >= W || y >= H) continue; vus++; if (corps[y * W + x]) n++; }
  return vus >= 8 && n / vus > part;
}

// Un mur s'arrête sous le toit qui le couvre. contour : [[u, y]] ; toits : [{ n, points }] ; vues : cellules du mur vues, [[u, y]] ; plancher : haut de ses ouvertures, jamais coupées.
// Le plus haut toit posé sur la plus grande part du mur fait foi ; un mur vraiment vu au-dessus de ce toit monte plus haut que lui et reste entier.
export function sousToit(contour, { axe, valeur }, toits, { vues = [], plancher = -1e9, jeu = .04, debord = .35 } = {}) {
  const k = axe === 0 ? 2 : 0, us = contour.map(p => p[0]), a = Math.min(...us), b = Math.max(...us), pas = Array.from({ length: 11 }, (_, i) => a + (b - a) * i / 10); let toit = null;
  for (const { n, points } of toits) {
    if (Math.abs(n[1]) < .2) continue; const c = points[0], y = u => c[1] - (n[k] * (u - c[k]) + n[axe] * (valeur - c[axe])) / n[1], bo = i => [Math.min(...points.map(p => p[i])), Math.max(...points.map(p => p[i]))], [g, d] = bo(k), [r, s] = bo(axe);
    if (valeur < r - debord || valeur > s + debord || pas.filter(u => u >= g - debord && u <= d + debord).length < 7) continue; if (!toit || y((a + b) / 2) > toit.y((a + b) / 2)) toit = { y };
  }
  if (!toit) return contour; const limite = u => toit.y(u) - jeu; if (contour.every(([u, y]) => y <= limite(u) + .02) || vues.length && vues.filter(([u, y]) => y > limite(u) + .12).length > vues.length * .15) return contour;
  const r = []; contour.forEach((p, i) => { const q = contour[(i + 1) % contour.length], e = p[1] - limite(p[0]), f = q[1] - limite(q[0]); if (e <= 0) r.push(p); if (e * f < 0) { const t = e / (e - f); r.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } });
  return r.length > 2 && Math.max(...r.map(p => p[1])) > plancher ? r : contour;
}
