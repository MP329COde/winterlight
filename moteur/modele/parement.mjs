// Parement : rangée de pierres arrondies et irrégulières posées bout à bout le long d'une ligne au sol (module pur, sans import).
export function parement(ligne, { long = .55, haut = .22, prof = .3, y = 0, graine = 1, joint = .03, relief = .12 } = {}) {
  if (!ligne || ligne.length < 2) return [];
  let g = graine || 1;
  const r = () => (g = g * 16807 % 2147483647) / 2147483647; // générateur congruentiel, jamais Math.random
  const seg = [0]; for (let i = 1; i < ligne.length; i++) seg.push(seg[i - 1] + Math.hypot(ligne[i][0] - ligne[i - 1][0], ligne[i][1] - ligne[i - 1][1]));
  const total = seg[seg.length - 1];
  const at = d => { // point interpolé à la distance d le long de la ligne
    let i = 1;
    while (i < seg.length - 1 && seg[i] < d) i++;
    const t = (d - seg[i - 1]) / ((seg[i] - seg[i - 1]) || 1);
    const [ax, az] = ligne[i - 1], [bx, bz] = ligne[i];
    return [ax + (bx - ax) * t, az + (bz - az) * t];
  };
  // Maillage de référence : sphère unitaire à 6 méridiens et 4 parallèles intérieurs, plus les deux pôles.
  const MER = 6, PAR = 4;
  const UNIT = [[0, 1, 0]]; // pôle nord, index 0
  for (let j = 0; j < PAR; j++) {
    const phi = Math.PI * (j + 1) / (PAR + 1);
    for (let m = 0; m < MER; m++) {
      const th = 2 * Math.PI * m / MER;
      UNIT.push([Math.sin(phi) * Math.cos(th), Math.cos(phi), Math.sin(phi) * Math.sin(th)]);
    }
  }
  UNIT.push([0, -1, 0]); // pôle sud, dernier index
  const NORD = 0, SUD = UNIT.length - 1;
  const idx = (j, m) => 1 + j * MER + ((m % MER) + MER) % MER;
  // Faces de référence (ordre quelconque : l'orientation est corrigée à chaque pierre).
  const FACES = [];
  for (let m = 0; m < MER; m++) {
    FACES.push([NORD, idx(0, m), idx(0, m + 1)]);
    FACES.push([SUD, idx(PAR - 1, m + 1), idx(PAR - 1, m)]);
    for (let j = 0; j < PAR - 1; j++) {
      FACES.push([idx(j, m), idx(j + 1, m), idx(j + 1, m + 1)]);
      FACES.push([idx(j, m), idx(j + 1, m + 1), idx(j, m + 1)]);
    }
  }
  const tris = [];
  let s = 0, pierre = 0;
  for (;;) {
    const L = long * (.7 + .6 * r()), H = haut * (.7 + .5 * r()), P = prof * (.8 + .4 * r());
    if (s + L > total) break;
    const [x0, z0] = at(s), [x1, z1] = at(s + L);
    const ln = Math.hypot(x1 - x0, z1 - z0) || 1, ux = (x1 - x0) / ln, uz = (z1 - z0) / ln;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    // huit tirages gardés pour que les pierres suivantes restent exactement à leur place (l'ancienne forme les consommait ici)
    for (let k = 0; k < 8; k++) r();
    const pt = (u, v, hy) => [cx + u * ux - v * uz, hy, cz + u * uz + v * ux];
    // déplacement radial de chaque sommet, tiré d'une suite propre à la pierre : un sommet partagé garde le même déplacement
    pierre++;
    let h = (Math.floor(Math.abs(graine || 1)) * 7919 + pierre * 104729) % 2147483647 || 1;
    const q = () => (h = h * 16807 % 2147483647) / 2147483647;
    const dep = UNIT.map(() => 1 + (2 * q() - 1) * relief);
    // sommets : sphère aplatie aux demi-dimensions (L/2, H/2, P/2), posée sur le sol (base à y, sommet à y + H)
    const V = UNIT.map((p, k) => {
      const d = dep[k];
      return pt(p[0] * d * L / 2, p[2] * d * P / 2, y + H / 2 + p[1] * d * H / 2);
    });
    const centre = [cx, y + H / 2, cz];
    for (const [a, b, c] of FACES) {
      let A = V[a], B = V[b], C = V[c];
      // normale du triangle ; si elle pointe vers le centre de la pierre, on inverse B et C
      const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
      const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const gx = (A[0] + B[0] + C[0]) / 3 - centre[0], gy = (A[1] + B[1] + C[1]) / 3 - centre[1], gz = (A[2] + B[2] + C[2]) / 3 - centre[2];
      if (n[0] * gx + n[1] * gy + n[2] * gz < 0) [B, C] = [C, B];
      tris.push([A, B, C]);
    }
    s += L + joint;
  }
  return tris;
}

// Pierres d'un muret ([{ id, boite, bord }] en millièmes ; bord = touche l'eau) → { ids, points [x, z], pixels }, ou null ; auSol(u, v) rend le point du sol sous un pixel, ici l'arête du muret. Un muret, ce sont au moins
// quatre pierres qui se touchent presque, la moitié au bord de l'eau ; les paires alignées plus loin le prolongent. Des rochers dispersés n'en font pas un.
export function ligneDePierres(pierres, auSol) {
  const l = pierres.map(p => ({ ...p, u: (p.boite[0] + p.boite[2]) / 2, v: p.boite[3], w: p.boite[2] - p.boite[0], h: p.boite[3] - p.boite[1] })).sort((a, b) => a.u - b.u), suites = [];
  for (const p of l) { const s = suites.find(s => { const q = s.at(-1); return p.boite[0] - q.boite[2] < Math.max(p.w, q.w) * .6 && Math.abs(p.v - q.v) < Math.max(p.h, q.h) * 1.2; }); if (s) s.push(p); else suites.push([p]); }
  const c = suites.filter(s => s.length >= 4 && s.filter(p => p.bord).length >= s.length / 2).sort((a, b) => b.length - a.length)[0]; if (!c) return null;
  const pente = (c.at(-1).v - c[0].v) / (c.at(-1).u - c[0].u || 1), g = [...c]; for (const s of suites) if (s !== c && s.length >= 2 && s.every(p => p.bord && Math.abs(p.v - c[0].v - pente * (p.u - c[0].u)) < 45)) g.push(...s); g.sort((a, b) => a.u - b.u);
  const lisse = g.map((p, i) => { const q = g.slice(Math.max(0, i - 1), i + 2), m = k => q.reduce((s, x) => s + x[k], 0) / q.length; return { u: p.u, v: m('v'), h: m('h') }; }), bouts = [{ ...lisse[0], u: g[0].boite[0] }, ...lisse, { ...lisse.at(-1), u: g.at(-1).boite[2] }], points = bouts.map(p => auSol(p.u, p.v - p.h * .7)).filter(Boolean).map(p => [p[0], p[2]]);
  return points.length > 3 ? { ids: g.map(p => p.id), pierres: g.map(p => ({ u: p.u, v: p.v, h: p.h })), points, pixels: bouts.map(p => [p.u, p.v - p.h * .7]) } : null;
}

// Là où des marches descendent d'un muret, ses pierres passent derrière elles : l'arête suit le haut du contour des marches, pas la ligne tirée d'une pierre à l'autre.
export function derriereMarches(ligne, contours, auSol) {
  if (!ligne) return ligne; let { points, pixels } = ligne; if (points.length !== pixels.length) return ligne;
  for (const c of contours) {
    const us = c.map(p => p[0]), a = Math.min(...us), b = Math.max(...us); if (a < pixels[0][0] || b > pixels.at(-1)[0]) continue;
    const en = u => { const i = pixels.findIndex(p => p[0] >= u), [p, q] = [pixels[Math.max(0, i - 1)], pixels[i]]; return p[1] + (q[1] - p[1]) * (u - p[0]) / (q[0] - p[0] || 1); }, bornes = u => { const l = c.flatMap((p, i) => { const q = c[(i + 1) % c.length], d = q[0] - p[0]; return (p[0] - u) * (q[0] - u) <= 0 && Math.abs(d) > 1e-9 ? [p[1] + (q[1] - p[1]) * (u - p[0]) / d] : []; }); return [Math.min(...l), Math.max(...l)]; };
    const l = [.04, .27, .5, .73, .9].map(t => a + (b - a) * t).map(u => [u, bornes(u)]); if (!l.every(([u, [h, d]]) => en(u) > h - (d - h) && en(u) < d + (d - h))) continue;
    const ajout = l.map(([u, [h]]) => ({ px: [u, h], p: auSol(u, h) })).filter(x => x.p).map(x => ({ px: x.px, p: [x.p[0], x.p[2]] })), garde = pixels.map((px, i) => ({ px, p: points[i] })).filter(x => x.px[0] < a - 2 || x.px[0] > b + 2), t = [...garde, ...ajout].sort((x, y) => x.px[0] - y.px[0]); pixels = t.map(x => x.px); points = t.map(x => x.p);
  }
  return { ...ligne, points, pixels };
}

// Les morceaux d'arête qui restent en pierres une fois les marches ôtées : [[x, z], …] pour chacun. trous : [[u0, u1]] en millièmes.
export function morceauxDeMuret({ points, pixels }, trous) {
  if (!trous.length || points.length !== pixels.length) return [points];
  const en = u => { const i = pixels.findIndex(p => p[0] >= u), p = pixels[i - 1], q = pixels[i], t = (u - p[0]) / (q[0] - p[0] || 1); return points[i].map((v, k) => points[i - 1][k] + (v - points[i - 1][k]) * t); }, l = []; let debut = pixels[0][0];
  for (const [a, b] of trous.filter(([a, b]) => a > pixels[0][0] && b < pixels.at(-1)[0]).sort((p, q) => p[0] - q[0])) { if (a > debut) l.push([debut, a]); debut = Math.max(debut, b); } l.push([debut, pixels.at(-1)[0]]);
  return l.map(([a, b]) => [a === pixels[0][0] ? points[0] : en(a), ...points.filter((_, i) => pixels[i][0] > a && pixels[i][0] < b), b === pixels.at(-1)[0] ? points.at(-1) : en(b)]);
}

// Niveau de l'eau d'après un muret : son arête est au sol (y = 0) et son pied, à la même distance, sur l'eau. pierres : [u, haut, bas] en pixels.
export function niveauEau(vue, pierres, metre) {
  const l = pierres.map(([u, a, b]) => { const r = vue.rayon(u, a), q = vue.rayon(u, b), d = r[1] < -1e-4 ? Math.hypot(r[0], r[2]) / -r[1] : null; return d && 1 + q[1] / Math.hypot(q[0], q[2]) * d; }).filter(Number.isFinite).sort((a, b) => a - b);
  return l.length ? Math.max(-.6 * metre, Math.min(-.08 * metre, l[l.length >> 1])) : null;
}

// Entre la terre et l'eau, la bande que ni l'une ni l'autre ne couvre est la face du muret : il continue tant qu'elle existe.
// pixels : arête connue [[u, v], …] en millièmes, de gauche à droite ; haut : hauteur d'une pierre. Retourne l'arête prolongée des deux côtés.
export function prolonger(pixels, { terre, eau, W, H, haut }) {
  const h = haut / 1000 * H, trou = W * .02, pas = Math.max(2, Math.round(W / 90));
  // Dans une colonne : le bas de la terre près de la hauteur attendue, puis le premier pixel d'eau dessous.
  const face = (u, v) => { for (let y = Math.min(H - 1, Math.round(v + h * 1.5)); y >= Math.max(0, v - h * 1.5); y--) if (terre[y * W + u] && !eau[y * W + u]) { for (let d = 1; d <= h * 2.2 && y + d < H; d++) if (eau[(y + d) * W + u]) return d >= h * .3 ? y : null; return null; } return null; };
  const suivre = (u0, v0, sens) => { const l = []; let v = v0, dernier = u0; for (let u = u0 + sens; u >= 0 && u < W && Math.abs(u - dernier) <= trou; u += sens) { const y = face(u, v); if (y === null || Math.abs(y - v) > h * .7) continue; v += (y - v) * .3; dernier = u; if (!l.length || Math.abs(u - l.at(-1)[0]) >= pas) l.push([u, v]); } if (l.length && l.at(-1)[0] !== dernier) l.push([dernier, v]); return l.map(([u, v]) => [u / W * 1000, v / H * 1000]); };
  const px = ([u, v]) => [Math.round(u / 1000 * W), v / 1000 * H], a = px(pixels[0]), b = px(pixels.at(-1));
  return [...suivre(...a, -1).reverse(), ...pixels, ...suivre(...b, 1)];
}

// Marche vue au bord de l'eau : le bas de son contour touche l'eau, dont la hauteur est connue. auSol(u, v) rend [x, z] sur l'eau ; la dalle part de cette ligne et recule vers la rive.
// bord : Math.max suit le bas du contour, Math.min son haut (l'arête de la marche du haut, au ras du sol).
export function marcheVue(contour, auSol, prof, bord = Math.max) {
  const us = contour.map(p => p[0]), u0 = Math.min(...us), u1 = Math.max(...us), bas = u => bord(...contour.flatMap((p, i) => { const q = contour[(i + 1) % contour.length], d = q[0] - p[0]; return (p[0] - u) * (q[0] - u) <= 0 && Math.abs(d) > 1e-9 ? [p[1] + (q[1] - p[1]) * (u - p[0]) / d] : []; }));
  const l = Array.from({ length: 9 }, (_, i) => u0 + (u1 - u0) * (.06 + .88 * i / 8)).map(u => auSol(u, bas(u))).filter(Boolean); if (l.length < 6) return null;
  // Droite des moindres carrés, par l'axe principal des points.
  const [cx, cz] = [0, 1].map(k => l.reduce((s, p) => s + p[k], 0) / l.length), [a, b, c] = l.reduce(([a, b, c], [x, z]) => [a + (x - cx) ** 2, b + (x - cx) * (z - cz), c + (z - cz) ** 2], [0, 0, 0]), t = Math.atan2(2 * b, a - c) / 2, d = [Math.cos(t), Math.sin(t)], s = l.map(([x, z]) => (x - cx) * d[0] + (z - cz) * d[1]);
  let n = [-d[1], d[0]]; if (n[0] * cx + n[1] * cz < 0) n = n.map(v => -v); const L = (Math.max(...s) - Math.min(...s)) * .03, p = [Math.min(...s) - L, Math.max(...s) + L].map(v => [cx + d[0] * v, cz + d[1] * v]);
  if ((p[1][0] - p[0][0]) * -cz + (p[1][1] - p[0][1]) * cx < 0) p.reverse(); // toujours de gauche à droite, vu de l'œil
  return [...p, ...p.slice().reverse().map(([x, z]) => [x + n[0] * prof, z + n[1] * prof])].map(([x, z]) => [x, -z]);
}

// Marche au pied d'un muret : contour [x, −z] d'une dalle qui longe l'arête entre u0 et u1 et avance vers l'œil. points et pixels se répondent.
export function marcheDeRive({ points, pixels }, u0, u1, prof) {
  if (points.length !== pixels.length) return null;
  const en = u => { const i = pixels.findIndex((p, k) => k && p[0] >= u); if (i < 0 || u < pixels[0][0]) return null; const a = pixels[i - 1], b = pixels[i], t = (u - a[0]) / (b[0] - a[0] || 1); return points[i].map((v, k) => points[i - 1][k] + (v - points[i - 1][k]) * t); };
  const a = en(u0), b = en(u1); if (!a || !b) return null; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1e-6) return null;
  let n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L]; if (n[0] * a[0] + n[1] * a[1] > 0) n = n.map(v => -v);
  return [a, b, b.map((v, k) => v + n[k] * prof), a.map((v, k) => v + n[k] * prof)].map(([x, z]) => [x, -z]);
}
