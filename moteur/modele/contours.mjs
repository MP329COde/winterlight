// Formes tirées d'un contour plan [[x,y],...] : murs percés, toits, pignons, fenêtres à leur vraie forme. Module pur.
export const aireContour = c => c.reduce((s, [x, y], i) => { const [u, v] = c[(i + 1) % c.length]; return s + (x * v - u * y) / 2; }, 0);
const direct = c => aireContour(c) < 0 ? c.slice().reverse() : c.slice();
const cote = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);

// Triangulation par oreilles d'un polygone simple, convexe ou non.
export function trianguler(contour) {
  const c = direct(contour).filter((p, i, l) => Math.hypot(p[0] - l[(i + 1) % l.length][0], p[1] - l[(i + 1) % l.length][1]) > 1e-9), t = [];
  while (c.length > 3) {
    let i = c.findIndex((b, i) => { const a = c.at(i - 1), d = c[(i + 1) % c.length]; return cote(a, b, d) > 1e-12 && !c.some(p => p !== a && p !== b && p !== d && cote(a, b, p) >= 0 && cote(b, d, p) >= 0 && cote(d, a, p) >= 0); });
    if (i < 0) { i = c.findIndex((b, i) => Math.abs(cote(c.at(i - 1), b, c[(i + 1) % c.length])) <= 1e-12); if (i < 0) break; c.splice(i, 1); continue; }
    t.push([c.at(i - 1), c[i], c[(i + 1) % c.length]]); c.splice(i, 1);
  }
  if (c.length === 3 && cote(...c) > 1e-12) t.push(c); return t;
}

export function prisme(contour, epaisseur) {
  const c = direct(contour), e = epaisseur / 2, t = [];
  for (const [a, b, d] of trianguler(c)) t.push([[...a, e], [...b, e], [...d, e]], [[...a, -e], [...d, -e], [...b, -e]]);
  c.forEach((a, i) => { const b = c[(i + 1) % c.length]; t.push([[...a, -e], [...b, -e], [...b, e]], [[...a, -e], [...b, e], [...a, e]]); });
  return t;
}

// Garde la partie d'un contour CONVEXE où min <= coordonnée <= max (axe 0 : x, 1 : y).
export function couper(contour, axe, min, max) {
  let c = contour;
  for (const [s, v] of [[1, min], [-1, max]]) { const r = []; c.forEach((a, i) => { const b = c[(i + 1) % c.length], p = s * (a[axe] - v), q = s * (b[axe] - v); if (p >= 0) r.push(a); if (p >= 0 !== q >= 0) { const k = p / (p - q); r.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]); } }); c = r; if (c.length < 3) return []; }
  return Math.abs(aireContour(c)) > 1e-12 ? c : [];
}

// Contour CONVEXE rentré de d ; [] s'il n'en reste rien.
export function retrecir(contour, d) {
  const c = direct(contour), n = c.length, lignes = c.map((a, i) => { const b = c[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; return { p: [a[0] - u[1] * d, a[1] + u[0] * d], u }; });
  const r = lignes.map((m, i) => { const k = lignes.at(i - 1), D = k.u[0] * m.u[1] - k.u[1] * m.u[0]; if (Math.abs(D) < 1e-9) return m.p; const s = ((m.p[0] - k.p[0]) * m.u[1] - (m.p[1] - k.p[1]) * m.u[0]) / D; return [k.p[0] + k.u[0] * s, k.p[1] + k.u[1] * s]; });
  return r.every((p, i) => { const q = r[(i + 1) % n]; return (q[0] - p[0]) * lignes[i].u[0] + (q[1] - p[1]) * lignes[i].u[1] > 1e-9; }) ? r : [];
}

// Cadre qui suit chaque côté, montants et traverses arrêtés au contour, vitre au milieu.
export function fenetre(contour, { cadre = .05, profondeur = .08, montants = [], traverses = [] } = {}) {
  const c = direct(contour), r = retrecir(c, cadre), t = [], b = cadre * .3;
  if (!r.length) return { cadre: prisme(c, profondeur), vitre: [] };
  c.forEach((a, i) => { const j = (i + 1) % c.length; t.push(...prisme([a, c[j], r[j], r[i]], profondeur)); });
  for (const [axe, l] of [[0, montants], [1, traverses]]) for (const v of l) { const p = couper(r, axe, v - b, v + b); if (p.length) t.push(...prisme(p, profondeur * .8)); }
  return { cadre: t, vitre: trianguler(r).map(x => x.map(p => [...p, 0])) };
}
