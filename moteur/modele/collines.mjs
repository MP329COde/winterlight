// Colline : maillage d'une crête vue de face, qui descend vers le pied (bas).
// Chaque point de crête donne une colonne de 5 sommets, de la crête jusqu'au pied.
export function collines(crete, { bas = -.5, profondeur = .25 } = {}) {
  const n = crete.length;
  if (n < 2) return { triangles: [], normales: [] };
  // Sommets : colonne i, niveau k, à l'index i * 5 + k.
  const pts = [];
  for (const [x, y, z] of crete) {
    for (let k = 0; k < 5; k++) {
      const t = k / 4, s = 1 - profondeur * t;
      pts.push([x * s, bas + (y - bas) * (1 - t * t), z * s]);
    }
  }
  // Deux triangles par case entre colonnes voisines.
  const triangles = [];
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < 4; k++) {
    const a = i * 5 + k, b = a + 5, c = b + 1, d = a + 1;
    triangles.push([a, b, c], [a, c, d]);
  }
  // Normales : somme des normales de faces normalisées, puis orientation selon le signe de y.
  const acc = pts.map(() => [0, 0, 0]);
  for (const tri of triangles) {
    const [p, q, r] = tri.map(i => pts[i]);
    const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    const c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...c) || 1;
    for (const i of tri) for (let j = 0; j < 3; j++) acc[i][j] += c[j] / l;
  }
  const N = acc.map(v => { const l = Math.hypot(...v) || 1, s = v[1] < 0 ? -1 : 1; return v.map(c => s * c / l); });
  return { triangles: triangles.map(t => t.map(i => pts[i])), normales: triangles.map(t => t.map(i => N[i])) };
}

// Ligne de crête lue sur la photo : là où le ciel touche une forêt lointaine ou rien de connu, un peu au-dessus de l'horizon.
// ciel et proche : pixels allumés (proche = tout ce qui est planté ou bâti devant). Retourne { crete, couleur } ou null.
export function lointains({ vue, ciel, proche, photo, W, H, distance, pas = 64, marge = .5 }) {
  const lu = [], teinte = []; let n = 0;
  for (let i = 0; i <= pas; i++) {
    const u = Math.min(W - 1, Math.round(i / pas * (W - 1))); let v = H - 1; while (v >= 0 && !ciel[v * W + u]) v--; lu.push(null); if (v < 0 || v > H - 8 || proche[(v + 3) * W + u] || proche[(v + 6) * W + u]) continue;
    const r = vue.rayon(u, v), t = r[1] / Math.hypot(r[0], r[2]); if (t < .008 || t > .16) continue; lu[i] = t; n++; if (photo) for (const d of [3, 5, 7]) { const k = 3 * ((v + d) * W + u); teinte.push([photo.data[k], photo.data[k + 1], photo.data[k + 2]]); }
  }
  // Une colline ne fait pas de marche : ce qui dépasse nettement du plus bas voisinage est une cime d'arbre ou un toit.
  const brut = lu.slice(); brut.forEach((t, i) => { if (t === null) return; const a = brut.slice(Math.max(0, i - 6), i + 7).filter(v => v !== null).sort((x, y) => x - y); if (t > Math.max(.02, a[a.length >> 2] * 1.35)) { lu[i] = null; n--; } });
  if (n < pas * .06) return null; const l = lu.filter(t => t !== null).sort((a, b) => a - b), moyen = l[l.length >> 1], mil = k => { const c = teinte.map(t => t[k]).sort((a, b) => a - b); return c[c.length >> 1]; }, crete = [];
  for (let i = -Math.round(pas * marge); i <= pas * (1 + marge); i++) {
    // Entre deux morceaux vus, la crête ondule autour de sa hauteur médiane.
    const v = [-2, -1, 0, 1, 2].map(k => lu[i + k]).filter(t => t !== null && t !== undefined), t = v.length ? v.reduce((a, b) => a + b, 0) / v.length : moyen * (.8 + .18 * Math.sin(i * .37) + .08 * Math.sin(i * .91)), r = vue.rayon(i / pas * (W - 1), H / 2), h = Math.hypot(r[0], r[2]);
    crete.push([r[0] / h * distance, 1 + t * distance, r[2] / h * distance]);
  }
  return { crete, couleur: teinte.length ? [0, 1, 2].map(mil) : [96, 112, 136] };
}

// Rive lointaine : la pente (hauteur sur distance) où finit le lac sur la photo, et la teinte de sa bande la plus éloignée.
// eau et proche : pixels allumés ; une colonne où un objet proche cache le bout du lac ne dit rien. Retourne { t, couleur } ou null.
export function riveLointaine({ vue, eau, proche, photo, W, H }) {
  const lu = [], teinte = [];
  for (let u = 0; u < W; u += 6) {
    let v = 0; while (v < H && !eau[v * W + u]) v++; if (v < 8 || v > H - 8 || proche[(v - 3) * W + u] || proche[(v - 7) * W + u]) continue;
    const r = vue.rayon(u, v), t = r[1] / Math.hypot(r[0], r[2]); if (t < -.08 || t > .02) continue; lu.push(t);
    if (photo) for (const d of [3, 6, 9]) if (eau[(v + d) * W + u]) { const k = 3 * ((v + d) * W + u); teinte.push([photo.data[k], photo.data[k + 1], photo.data[k + 2]]); }
  }
  if (lu.length < 8) return null; lu.sort((a, b) => a - b); const mil = k => { const c = teinte.map(t => t[k]).sort((a, b) => a - b); return c[c.length >> 1]; };
  return { t: Math.min(-.003, lu[Math.floor(lu.length * .7)]), couleur: teinte.length ? [0, 1, 2].map(mil) : null };
}

// Bande de lac entre la glace modélisée (distance de, hauteur y) et le pied des collines (distance a, hauteur haut), dans les directions de la crête.
export function lacLointain(crete, { de, y, a, haut }) {
  const pts = crete.map(([x, , z]) => { const h = Math.hypot(x, z); return [[x / h * de, y, z / h * de], [x / h * a, haut, z / h * a]]; }), triangles = [];
  for (let i = 0; i < pts.length - 1; i++) { const [p, q] = pts[i], [r, s] = pts[i + 1]; triangles.push([p, r, s], [p, s, q]); }
  return triangles;
}

// Teinte médiane de la photo au milieu de triangles lointains, ou null si la photo manque ou ne les montre pas.
export function teinteVue(triangles, vue, photo, W, H) {
  if (!photo) return null; const l = []; for (const t of triangles) { const q = vue.pixel([0, 1, 2].map(k => (t[0][k] + t[1][k] + t[2][k]) / 3 - (k === 1 ? 1 : 0))), u = q && Math.floor(q[0]), v = q && Math.floor(q[1]); if (q && u >= 0 && v >= 0 && u < W && v < H) l.push([0, 1, 2].map(k => photo.data[3 * (v * W + u) + k])); }
  return l.length < 3 ? null : [0, 1, 2].map(k => l.map(c => c[k]).sort((a, b) => a - b)[l.length >> 1]);
}

// Couleur d'un relief lointain : à la clarté du ciel ou au-dessus, c'est le ciel qu'on a lu, pas le relief.
export function teinteLointaine(c, ciel) {
  const lum = q => .3 * q[0] + .59 * q[1] + .11 * q[2], k = lum(c) / Math.max(1, lum(ciel)); return k < .85 ? c : ciel.map(v => Math.round(v * .62));
}
