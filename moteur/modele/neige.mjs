// Nappe de neige : une seule surface continue, vue depuis la caméra. Plate là où l'on marche, elle s'arrondit vers la rive
// jusque sous la glace et monte en pente douce sous une maison perchée. Module pur ; unité : hauteur de caméra.

const lisse = t => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };

// Distance signée d'un point à un contour fermé [x, -z] : positive dedans.
export function distanceSignee(c, x, y) {
  let d = Infinity, dedans = false;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
    const [ax, ay] = c[j], [bx, by] = c[i], ux = bx - ax, uy = by - ay, L = ux * ux + uy * uy, t = L ? Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / L)) : 0;
    d = Math.min(d, Math.hypot(x - ax - ux * t, y - ay - uy * t));
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) dedans = !dedans;
  }
  return dedans ? d : -d;
}

// Ondulation douce : toujours la même au même endroit, sans motif qui se répète. Valeur entre -1 et 1.
const grain = (i, j) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };
const bruit = (x, y) => { const i = Math.floor(x), j = Math.floor(y), a = lisse(x - i), b = lisse(y - j), m = (p, q, t) => p + (q - p) * t; return m(m(grain(i, j), grain(i + 1, j), a), m(grain(i, j + 1), grain(i + 1, j + 1), a), b) * 2 - 1; };
export const onde = (x, y) => (bruit(x * .42 + 3.7, y * .42) * 2 + bruit(x * 1.1, y * 1.1 + 9.2)) / 3;

// Un escalier dont le pied est au niveau du sol et qui monte d'au moins une marche : le terrain est plat devant la maison.
export const surSolPlat = points => { const y = points.map(p => p[1]); return Math.min(...y) < .05 && Math.max(...y) > .3; };
// Des gens, des bancs, une luge que la photo pose sur la neige là où la butte passerait : on marche entre ces murs,
// c'est une rue à plat et non une maison perchée. contour : [x, -z] ; poses : { x, z } de ce qui se tient au sol.
export const butteHabitee = (contour, poses) => poses.filter(p => distanceSignee(contour, p.x, -p.z) > 0).length >= 2;
// Haut d'une butte sous un plancher : la neige s'arrête sous les pieds qu'on voit dépasser. pieds : [{ vu, distance }], vu en part du champ
// (hauteur vue / focale). sous : dessous du plancher.
export function hautButte(sous, pieds) { const l = pieds.map(p => p.vu * p.distance).filter(h => h > 0 && h < sous * .9).sort((a, b) => a - b); return l.length ? sous - l[l.length >> 1] : sous; }

export function hauteurNeige({ terres = null, eau = -.18, buttes = [], metre = 1, muret = null, relief = null, reperes = [] }) {
  const fond = eau - .25 * metre;
  // Un muret retient la neige : elle reste pleine jusqu'à lui au lieu de descendre en pente vers la glace.
  const auMuret = (x, y) => { let d = Infinity; for (let i = 1; i < muret.length; i++) { const [ax, az] = muret[i - 1], ux = muret[i][0] - ax, uz = muret[i][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * ux + (-y - az) * uz) / (ux * ux + uz * uz || 1))); d = Math.min(d, Math.hypot(x - ax - ux * t, -y - az - uz * t)); } return d; };
  return (x, y) => {
    let h = .025 * metre * onde(x / metre, y / metre) + (relief?.(x, y) ?? 0);
    if (terres) { const large = muret ? (.3 + lisse(auMuret(x, y) / metre - .5)) * metre : 1.3 * metre, d = Math.max(...terres.map(c => distanceSignee(c, x, y))); h = fond + (h - fond) * lisse((d + large * .35) / large); }
    for (const b of buttes) { const d = -distanceSignee(b.contour, x, y), l = lisse(1 - (d - .1 * metre) / (b.y * 2.4)); if (l > 0) h = Math.max(h, b.y * l); }
    // Repères lus sur la photo (pied d'un poteau) : la neige passe à leur hauteur, et rejoint le terrain en 1,5 m.
    if (reperes.length) { let s = 0, t = 0, max = 0; for (const r of reperes) { const p = Math.exp(-(((x - r.x) ** 2 + (y + r.z) ** 2) / (.8 * metre) ** 2)); s += p; t += p * r.y; max = Math.max(max, p); } if (max > .01) h += (t / s - h) * max; }
    return h;
  };
}

// Triangles et normales lissées, en éventail autour de la caméra : le maillage est fin là où l'image l'est.
// fin : demi-champ de la photo en degrés, où le maillage se resserre pour montrer le relief.
// ton(x, y) : part de lumière rendue par la neige à cet endroit (neige tassée, sol terni), de 0 à 1.
// sous : hauteur au-dessous de laquelle rien ne se voit (le fond du lac), inutile à dessiner.
export function nappe({ hauteur, sous = -Infinity, rayon = 45, demiAngle = 62, pas = .8, anneaux = 130, proche = .7, metre = 1, fin = 0, ton = null, froid = null, sol = null }) {
  const angles = []; for (let a = -demiAngle; a < demiAngle; a += Math.abs(a + pas / 2) < fin ? pas * .55 : pas * (fin ? 2 : 1)) angles.push(a); for (let a = demiAngle; a < 360 - demiAngle; a += 12) angles.push(a);
  const n = angles.length, rayons = Array.from({ length: anneaux + 1 }, (_, i) => proche * (rayon / proche) ** (i / anneaux)), pt = (x, z) => [x, hauteur(x, -z), z];
  const grille = rayons.map(r => angles.map(a => pt(r * Math.sin(a * Math.PI / 180), -r * Math.cos(a * Math.PI / 180))));
  // La normale vient de la pente de la surface et non des triangles : aucune facette.
  const normale = ([x, , z]) => { const e = Math.max(.02, Math.hypot(x, z) * .012), a = hauteur(x - e, -z) - hauteur(x + e, -z), b = hauteur(x, -z + e) - hauteur(x, -z - e), L = Math.hypot(a, 2 * e, b); return [a / L, 2 * e / L, b / L]; };
  // Un creux reçoit moins de ciel que ce qui l'entoure : il s'assombrit selon sa profondeur sous le sol voisin.
  // Avec un relief lu, un troisième rayon plus court montre les petites bosses et les traces.
  const rayonsOmbre = ton ? [[.07, 10], [.16, 8], [.4, 8]] : [[.16, 9], [.4, 9]];
  const ombre = ([x, h, z]) => { let s = 1; for (const [r, gain] of rayonsOmbre) { let t = 0; for (let i = 0; i < 6; i++) t += hauteur(x + r * metre * Math.cos(i * 1.047), -z + r * metre * Math.sin(i * 1.047)); s += Math.max(-.3, Math.min(.12, (h - t / 6) / metre * gain)); } const t = ton?.(x, -z) ?? 1; if (Array.isArray(t)) return t;
    // L'assombrissement prend la teinte des ombres vues ; le chemin, sa couleur.
    const v = Math.max(.5, Math.min(1.1, s)) * t; if (!froid && !sol) return v; const c = sol?.(x, -z); return [0, 1, 2].map(k => v ** (froid?.[k] ?? 1) * (c?.[k] ?? 1)); }; // trois valeurs : les teintes viennent de la photo, qui montre déjà ses ombres
  const N = grille.map(l => l.map(normale)), O = grille.map(l => l.map(ombre)), triangles = [], normales = [], ombres = [], ajoute = (...s) => { if (s.every(([i, j]) => grille[i][j][1] < sous)) return; triangles.push(s.map(([i, j]) => grille[i][j])); normales.push(s.map(([i, j]) => N[i][j])); ombres.push(s.map(([i, j]) => O[i][j])); };
  for (let i = 0; i < anneaux; i++) for (let j = 0; j < n; j++) { const k = (j + 1) % n; ajoute([i, j], [i, k], [i + 1, k]); ajoute([i, j], [i + 1, k], [i + 1, j]); }
  const centre = pt(0, 0), nc = normale(centre); for (let j = 0; j < n; j++) { const k = (j + 1) % n; triangles.push([centre, grille[0][k], grille[0][j]]); normales.push([nc, N[0][k], N[0][j]]); ombres.push([Array.isArray(O[0][0]) ? O[0][0] : 1, O[0][k], O[0][j]]); }
  return { triangles, normales, ombres, nappe: true };
}

// L'albédo de la neige suppose la lumière du soir. L'aube de l'application éclaire le sol un tiers de plus (ciel diffus .1 + .26 × 1,2
// contre .1 + .26 × 0,8), surtout en rouge et en vert : sans ce retrait, la neige sort pâle et verdâtre.
const PAR_AMBIANCE = { dawn: [.76, .75, .92] };
export function sousAmbiance(piece, ambiance) {
  const k = PAR_AMBIANCE[ambiance]; if (!k || !piece.nappe || !piece.ombres) return piece;
  return { ...piece, ombres: piece.ombres.map(t => t.map(o => Array.isArray(o) ? o.map((v, i) => i < 3 ? v * k[i] : v) : k.map(f => o * f))) };
}
