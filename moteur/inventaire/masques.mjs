// Masques binaires compressés en plages : { w, h, plages: [début, longueur, ...] }.
// Indice = y * w + x ; plages croissantes et disjointes ; une plage peut traverser une fin de ligne. Module pur.

// Intervalles [début, fin) d'un masque compressé.
function intervalles(m) {
  const out = [];
  for (let i = 0; i < m.plages.length; i += 2) out.push([m.plages[i], m.plages[i] + m.plages[i + 1]]);
  return out;
}

function depuisIntervalles(w, h, ivs) {
  const plages = [];
  for (const [s, e] of ivs) if (e > s) plages.push(s, e - s);
  return { w, h, plages };
}

function memeTaille(a, b) {
  if (a.w !== b.w || a.h !== b.h) throw new Error('masques de tailles différentes');
}

export function compresser(bits, w, h) {
  const plages = [];
  const n = w * h;
  let i = 0;
  while (i < n) {
    if (!bits[i]) { i++; continue; }
    const s = i;
    while (i < n && bits[i]) i++;
    plages.push(s, i - s);
  }
  return { w, h, plages };
}

export function decompresser(m) {
  const out = new Uint8Array(m.w * m.h);
  for (let i = 0; i < m.plages.length; i += 2) out.fill(1, m.plages[i], m.plages[i] + m.plages[i + 1]);
  return out;
}

export function aire(m) {
  let s = 0;
  for (let i = 1; i < m.plages.length; i += 2) s += m.plages[i];
  return s;
}

// Pixels communs : double curseur sur les plages triées.
export function commun(a, b) {
  memeTaille(a, b);
  const A = intervalles(a), B = intervalles(b);
  let i = 0, j = 0, total = 0;
  while (i < A.length && j < B.length) {
    const lo = Math.max(A[i][0], B[j][0]), hi = Math.min(A[i][1], B[j][1]);
    if (hi > lo) total += hi - lo;
    if (A[i][1] < B[j][1]) i++; else j++;
  }
  return total;
}

export function iou(a, b) {
  const c = commun(a, b);
  const u = aire(a) + aire(b) - c;
  return u === 0 ? 0 : c / u;
}

export function part(a, b) {
  const aa = aire(a);
  return aa === 0 ? 0 : commun(a, b) / aa;
}

// Fusion de deux listes d'intervalles triées, en fusionnant les contigus.
export function union(a, b) {
  memeTaille(a, b);
  const A = intervalles(a), B = intervalles(b), all = [];
  let i = 0, j = 0;
  while (i < A.length || j < B.length) {
    if (j >= B.length || (i < A.length && A[i][0] <= B[j][0])) all.push(A[i++]); else all.push(B[j++]);
  }
  const out = [];
  for (const [s, e] of all) {
    const last = out[out.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e); else out.push([s, e]);
  }
  return depuisIntervalles(a.w, a.h, out);
}

// Pixels de a qui ne sont pas dans b.
export function moins(a, b) {
  memeTaille(a, b);
  const A = intervalles(a), B = intervalles(b), out = [];
  let j = 0;
  for (const [s0, e0] of A) {
    let s = s0;
    while (j < B.length && B[j][1] <= s) j++;
    let k = j;
    while (k < B.length && B[k][0] < e0) {
      if (B[k][0] > s) out.push([s, B[k][0]]);
      s = Math.max(s, B[k][1]);
      k++;
    }
    if (s < e0) out.push([s, e0]);
  }
  return depuisIntervalles(a.w, a.h, out);
}

// Boîte englobante [x0, y0, x1, y1), x1 et y1 exclus.
// Un élément sans masque, ou au masque vide, ne se mesure pas : il n'entre pas dans la construction. L'inventaire est rendu tel quel s'il est sain.
export function assainir(inventaire) {
  if (!inventaire) return inventaire;
  const sain = e => inventaire.masques[e.id]?.plages?.length > 0, elements = inventaire.elements.filter(sain);
  return elements.length === inventaire.elements.length ? inventaire : { ...inventaire, elements, masques: Object.fromEntries(elements.map(e => [e.id, inventaire.masques[e.id]])) };
}

export function cadre(m) {
  const w = m.w;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [s, e] of intervalles(m)) {
    const r0 = Math.floor(s / w), r1 = Math.floor((e - 1) / w);
    if (r0 === r1) {
      x0 = Math.min(x0, s - r0 * w);
      x1 = Math.max(x1, e - r0 * w);
    } else {
      x0 = 0; x1 = w; // plage multi-lignes : toute la largeur
    }
    y0 = Math.min(y0, r0);
    y1 = Math.max(y1, r1 + 1);
  }
  return y0 === Infinity ? null : [x0, y0, x1, y1];
}

// Centre de gravité des pixels allumés.
export function centre(m) {
  const w = m.w;
  let sx = 0, sy = 0, n = 0;
  for (const [s, e] of intervalles(m)) {
    for (let i = s; i < e; i++) { sx += i % w; sy += Math.floor(i / w); }
    n += e - s;
  }
  return n === 0 ? null : [sx / n, sy / n];
}

// Composantes connexes (4-voisinage), de la plus grande à la plus petite. Parcours itératif.
export function morceaux(m, aireMin = 1) {
  const { w, h } = m;
  const bits = decompresser(m), vus = new Uint8Array(w * h), stack = [], out = [];
  for (let start = 0; start < bits.length; start++) {
    if (!bits[start] || vus[start]) continue;
    const comp = new Uint8Array(w * h);
    let count = 0;
    stack.push(start); vus[start] = 1;
    while (stack.length) {
      const i = stack.pop();
      comp[i] = 1; count++;
      const x = i % w, y = (i - x) / w;
      if (x > 0 && bits[i - 1] && !vus[i - 1]) { vus[i - 1] = 1; stack.push(i - 1); }
      if (x < w - 1 && bits[i + 1] && !vus[i + 1]) { vus[i + 1] = 1; stack.push(i + 1); }
      if (y > 0 && bits[i - w] && !vus[i - w]) { vus[i - w] = 1; stack.push(i - w); }
      if (y < h - 1 && bits[i + w] && !vus[i + w]) { vus[i + w] = 1; stack.push(i + w); }
    }
    if (count >= aireMin) out.push({ aire: count, masque: compresser(comp, w, h) });
  }
  out.sort((p, q) => q.aire - p.aire);
  return out.map(p => p.masque);
}

// Douglas-Peucker itératif sur une polyligne ouverte (indices gardés).
function simplifier(pts, tol) {
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const pile = [[0, pts.length - 1]];
  while (pile.length) {
    const [a, b] = pile.pop();
    let dmax = 0, imax = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i];
      const d = L === 0 ? Math.hypot(px - ax, py - ay) : Math.abs(dy * (px - ax) - dx * (py - ay)) / L;
      if (d > dmax) { dmax = d; imax = i; }
    }
    if (imax >= 0 && dmax > tol) { keep[imax] = 1; pile.push([a, imax], [imax, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

// Contour extérieur du plus grand morceau, par suivi de Moore sur les centres de pixels, puis Douglas-Peucker.
export function contour(m, tolerance = 1.5) {
  const pieces = morceaux(m, 1);
  if (!pieces.length) return [];
  const { w, h } = pieces[0];
  const on = decompresser(pieces[0]);
  const at = (x, y) => x >= 0 && y >= 0 && x < w && y < h && on[y * w + x] === 1;
  // Voisins dans l'ordre horaire (écran) à partir de l'ouest.
  const D = [[-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1]];
  const start = on.indexOf(1), sx = start % w, sy = (start - sx) / w;
  let cx = sx, cy = sy, px = sx - 1, py = sy; // arrière : pixel éteint à l'ouest du premier pixel
  const pts = [];
  for (let guard = 0; guard < 4 * w * h + 8; guard++) {
    pts.push([cx + .5, cy + .5]);
    let k = D.findIndex(([dx, dy]) => cx + dx === px && cy + dy === py);
    let found = false;
    let prevX = px, prevY = py;
    for (let i = 1; i <= 8; i++) {
      const [dx, dy] = D[(k + i) % 8];
      const nx = cx + dx, ny = cy + dy;
      if (at(nx, ny)) {
        px = prevX; py = prevY; // dernier voisin éteint devient l'arrière
        cx = nx; cy = ny; found = true;
        break;
      }
      prevX = nx; prevY = ny;
    }
    if (!found) break; // pixel isolé
    if (cx === sx && cy === sy) break;
  }
  if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
  if (pts.length <= 2) return pts;
  // Découpe la boucle en deux arcs au point le plus éloigné du départ, puis simplifie chaque arc.
  let far = 0, dmax = -1;
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]);
    if (d > dmax) { dmax = d; far = i; }
  }
  const arc1 = simplifier(pts.slice(0, far + 1), tolerance);
  const arc2 = simplifier([...pts.slice(far), pts[0]], tolerance);
  arc2.pop();
  return [...arc1.slice(0, -1), ...arc2];
}

// Pixels allumés ayant au moins un 4-voisin éteint ou hors image.
export function bord(m) {
  const { w, h } = m, bits = decompresser(m), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!bits[i]) continue;
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || !bits[i - 1] || !bits[i + 1] || !bits[i - w] || !bits[i + w]) out[i] = 1;
  }
  return out;
}
