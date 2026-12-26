// Sur une table à manger dressée, la vaisselle cache le plateau : le contour vu n'en est souvent que le bord proche.
// Chaque pièce du couvert est glissée le long du regard de la caméra, placée en (0, 1, 0), jusqu'au plateau : sa taille suit, sa place
// sur la photo ne change pas. Puis le couvert dit jusqu'où va la table. Module pur ; metre : unités par mètre.
const COUVERT = new Set(['assiette', 'tasse', 'verre', 'bol', 'bougie', 'bouteille', 'vase', 'plateau', 'couverts', 'serviette']);
const PLATS = new Set(['assiette', 'bol', 'plateau', 'couverts', 'serviette']);

export function dresser(objets, { metre, elements = [], aspect = 16 / 9, surPlan = null }) {
  const vus = new Map(elements.map(e => [e.id, e])), elance = e => e?.boite && (e.boite[3] - e.boite[1]) > 1.25 * aspect * (e.boite[2] - e.boite[0]);
  const pieces = (o, f) => { o.pieces = o.pieces.map(p => ({ ...p, triangles: p.triangles.map(t => t.map(f)) })); };
  for (const table of objets.filter(o => o.type === 'table à manger' && o.volume)) {
    const v = table.volume, a = (v.lacet ?? 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), top = v.y + v.h; if (top > .95) continue; // au-dessus des yeux, rien ne se rabat
    const local = q => [(q.x - v.x) * c - (q.z - v.z) * s, (q.x - v.x) * s + (q.z - v.z) * c], monde = (u, w) => [v.x + u * c + w * s, v.z - u * s + w * c];
    // Facteur qui amène un point de hauteur y sur le plateau, le long de son rayon ; null s'il faudrait le déplacer de trop.
    const vers = y => { if (y > .95) return null; const k = (top - 1) / (y - 1); return k > .4 && k < 1.6 ? k : null; };
    const proche = o => o.volume.y > top - .35 * metre && o.volume.y < top + .45 * metre;
    const couvert = [];
    for (const o of objets) {
      if (o === table || !o.volume || !COUVERT.has(o.type) && o.type !== 'couronne' || !(proche(o) || PLATS.has(o.type))) continue; const k = vers(o.volume.y); if (k === null) continue;
      const q = local({ x: o.volume.x * k, z: o.volume.z * k }); if (Math.min(Math.abs(q[0]) / v.l, Math.abs(q[1]) / v.p) > .65 || Math.hypot(...q) > 4 * metre) continue;
      couvert.push({ o, k });
    }
    // Sans trois pièces de vaisselle, la table n'est pas dressée : une bougie voisine est celle d'un rebord ou d'un manteau.
    if (couvert.filter(({ o }) => o.type !== 'bougie' && o.type !== 'couronne').length < 3) continue;
    for (const { o, k } of couvert) {
      pieces(o, ([x, y, z]) => [x * k, 1 + (y - 1) * k, z * k]); const w = o.volume; o.volume = { ...w, x: w.x * k, y: top, z: w.z * k, l: w.l * k, h: w.h * k, p: w.p * k, fixe: true };
      if (o.type === 'couronne') o.posee = true; // sur la table, c'est un centre de table couché
      // Sur une table dressée, une « tasse » bien plus haute que large est un verre à pied.
      if (o.type === 'tasse' && elance(vus.get(o.id))) { const z = o.volume, d = Math.min(z.l, .12 * metre), h = Math.max(z.h, .19 * metre); o.pieces = verreAPied(z.x, top, z.z, d, h); o.volume = { ...z, l: d, p: d, h }; }
    }
    // Deux plats au même endroit sont empilés (assiette sur sous-assiette, serviette sur assiette) : le plus petit se pose sur le plus grand, sinon il s'y noie.
    const plats = couvert.map(x => x.o).filter(o => PLATS.has(o.type)).sort((a, b) => b.volume.l * b.volume.p - a.volume.l * a.volume.p);
    plats.forEach((o, i) => {
      const sous = plats.slice(0, i).filter(q => Math.hypot(o.volume.x - q.volume.x, o.volume.z - q.volume.z) < q.volume.l / 2).pop(), dy = sous ? sous.volume.y + sous.volume.h - o.volume.y : 0;
      if (dy > 0) { pieces(o, ([x, y, z]) => [x, y + dy, z]); o.volume = { ...o.volume, y: o.volume.y + dy }; }
    });
    // La table s'allonge selon un seul de ses axes : celui qui réunit le plus de couvert.
    const tailles = [v.l, v.p], essais = [0, 1].map(k => ({ k, l: couvert.filter(({ o }) => o.type !== 'couronne' && Math.abs(local(o.volume)[1 - k]) < tailles[1 - k] * .65) }));
    const dehors = e => e.l.filter(({ o }) => Math.abs(local(o.volume)[e.k]) > tailles[e.k] / 2).length, m = essais.sort((x, y) => dehors(y) - dehors(x))[0];
    if (dehors(m) >= 3) {
      const u = m.l.map(({ o }) => local(o.volume)[m.k]), bas = Math.min(-tailles[m.k] / 2, Math.min(...u) - .2 * metre), haut = Math.max(tailles[m.k] / 2, Math.max(...u) + .2 * metre);
      const k = (haut - bas) / tailles[m.k], milieu = (haut + bas) / 2;
      pieces(table, ([x, y, z]) => { const q = local({ x, z }); q[m.k] = q[m.k] * k + milieu; const [X, Z] = monde(...q); return [X, y, Z]; });
      const [x, z] = monde(...(m.k ? [0, milieu] : [milieu, 0])); table.volume = { ...v, x, z, [m.k ? 'p' : 'l']: tailles[m.k] * k, fixe: true };
    }
    // Une guirlande de table a été tracée debout, à une seule distance : chacun de ses points est rabattu de la même façon.
    const t = table.volume, sur = ([x, , z]) => Math.abs((x - t.x) * c - (z - t.z) * s) < t.l / 2 + .15 * metre && Math.abs((x - t.x) * s + (z - t.z) * c) < t.p / 2 + .15 * metre;
    for (const o of objets) if (/^guirlande/.test(o.type) && o.ligne?.points?.length > 1) {
      const P = o.ligne.points, moyen = P.reduce((n, p) => n + p[1], 0) / P.length; if (moyen < top - .1 * metre || moyen > top + .6 * metre || P.some(p => p[1] > .97)) continue;
      const plat = P.map(p => { const k = (top - 1) / (p[1] - 1); return [p[0] * k, top + .03 * metre, p[2] * k]; });
      if (plat.filter(sur).length < .7 * plat.length) continue;
      if (o.type !== 'guirlande') { o.ligne = { ...o.ligne, points: plat, sag: 0, table: true }; continue; } // couchée parmi les assiettes, son feuillage est ras
      // Sans ampoules, couchée sur une table : un chemin de table de verdure, aussi large que le contour vu.
      const ici = p => [(p[0] - t.x) * c - (p[2] - t.z) * s, (p[0] - t.x) * s + (p[2] - t.z) * c], la = (u, w) => [t.x + u * c + w * s, t.z - u * s + w * c];
      const tour = vus.has(o.id) && !/-fil-\d+$/.test(o.id) ? surPlan?.(vus.get(o.id), top) : null;
      const c2 = centreDeTable((tour?.filter(sur).length >= .7 * tour?.length ? tour : plat).map(ici), { long: t.p >= t.l ? 1 : 0, monde: la, y: top, metre, });
      if (c2) { o.pieces = c2.pieces; o.volume = c2.volume; delete o.ligne; } else o.ligne = { ...o.ligne, points: plat, sag: 0, table: true };
    }
  }
}

// Verre à pied : disque, tige, coupe ouverte ; presque transparent.
function verreAPied(x, y, z, d, h) {
  const t = [], n = 14, anneau = (r0, y0, r1, y1) => { for (let i = 0; i < n; i++) { const [a, b] = [i, i + 1].map(k => k / n * 2 * Math.PI), P = (a, r, v) => [x + Math.cos(a) * r * d, y + v * h, z + Math.sin(a) * r * d]; t.push([P(a, r0, y0), P(b, r0, y0), P(b, r1, y1)], [P(a, r0, y0), P(b, r1, y1), P(a, r1, y1)]); } };
  // La coupe est presque transparente ; le pied, la tige et le buvant accrochent la lumière.
  anneau(.06, .48, .34, .56); anneau(.34, .56, .5, .72); anneau(.5, .72, .43, 1); const coupe = t.splice(0);
  anneau(0, .012, .4, .01); anneau(.4, .01, .09, .04); anneau(.09, .04, .09, .48); anneau(.43, .975, .43, 1);
  return [{ couleur: [236, 242, 246], rugosite: .04, opacite: .55, triangles: coupe }, { couleur: [240, 246, 250], rugosite: .1, triangles: t.slice() }];
}

// Centre de table : des rameaux d'aiguilles et des pommes de pin qui remplissent, tranche par tranche, le contour vu sur le plateau.
// contour : points (u, w) dans le repère de la table ; long : l'axe de sa longueur (0 : u, 1 : w).
export function centreDeTable(contour, { long, monde, y, metre: m }) {
  const P = contour.map(q => [q[long], q[1 - long]]); if (P.length < 4) return null;
  const a = Math.min(...P.map(p => p[0])), b = Math.max(...P.map(p => p[0])); if (b - a < .4 * m) return null;
  let g = 7919; const r = () => (g = g * 16807 % 2147483647) / 2147483647; // jamais Math.random
  const pas = .045 * m, n = Math.ceil((b - a) / pas), tranches = [];
  for (let i = 0; i < n; i++) {
    const u = a + (i + .5) * (b - a) / n, w = [];
    P.forEach((p, k) => { const q = P[(k + 1) % P.length]; if ((p[0] - u) * (q[0] - u) < 0) w.push(p[1] + (q[1] - p[1]) * (u - p[0]) / (q[0] - p[0])); });
    if (w.length < 2) continue; const lo = Math.min(...w), hi = Math.max(...w), demi = Math.min(.19 * m, Math.max(.07 * m, (hi - lo) / 2)); tranches.push({ u, milieu: (lo + hi) / 2, demi });
  }
  if (tranches.length < 4) return null;
  const aiguilles = [[], []], pommes = [], baies = [], point = (u, w, h) => { const [x, z] = monde(...(long ? [w, u] : [u, w])); return [x, y + h, z]; };
  tranches.forEach(({ u, milieu, demi }, i) => {
    for (let k = 0; k < Math.ceil(demi / m * 130); k++) { // un rameau : une brindille et ses aiguilles des deux côtés
      const w = milieu + (r() * 2 - 1) * demi * .85, x = u + (r() - .5) * pas, cap = r() * 2 * Math.PI, h = (.012 + r() * .06 * (1 - Math.abs(w - milieu) / demi * .7)) * m, L = (.06 + r() * .05) * m, d = [Math.cos(cap), Math.sin(cap)], tas = aiguilles[r() < .6 ? 0 : 1];
      for (let j = 0; j < 6; j++) for (const c of [-1, 1]) { const f = (j + .5) / 6, o = [x + d[0] * L * (f - .5), w + d[1] * L * (f - .5)], l = .045 * m * (1 - f * .5), e = .012 * m, bout = [o[0] + (d[0] * .6 - d[1] * c) * l, o[1] + (d[1] * .6 + d[0] * c) * l]; tas.push([point(o[0], o[1], h * f), point(o[0] + d[0] * e, o[1] + d[1] * e, h * f), point(bout[0], bout[1], h * f + .008 * m * r())]); }
    }
    if (i % 4 === 2) { // une pomme de pin couchée, puis quelques baies
      const w = milieu + (r() - .5) * demi, cap = r() * Math.PI, L = .045 * m, R = .026 * m, A = [u - Math.cos(cap) * L, w - Math.sin(cap) * L], B = [u + Math.cos(cap) * L, w + Math.sin(cap) * L], n2 = 8, tour = (f, k) => { const t = k / n2 * 2 * Math.PI, q = R * Math.sin(Math.PI * f) ** .7 * (k % 2 ? 1 : .75), c = [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f]; return point(c[0] - Math.sin(cap) * q * Math.cos(t), c[1] + Math.cos(cap) * q * Math.cos(t), .052 * m + q * Math.sin(t)); };
      for (let j = 0; j < 6; j++) for (let k = 0; k < n2; k++) pommes.push([tour(j / 6, k), tour((j + 1) / 6, k), tour((j + 1) / 6, k + 1)], [tour(j / 6, k), tour((j + 1) / 6, k + 1), tour(j / 6, k + 1)]);
    }
    if (i % 3 === 0) for (let k = 0; k < 3; k++) { const w = milieu + (r() - .5) * demi * 1.6, x = u + (r() - .5) * pas * 2, q = .009 * m, h = .045 * m + r() * .02 * m, S = [point(x + q, w, h), point(x, w + q, h), point(x - q, w, h), point(x, w - q, h)]; for (let j = 0; j < 4; j++) baies.push([S[j], point(x, w, h + q), S[(j + 1) % 4]], [S[(j + 1) % 4], point(x, w, h - q), S[j]]); }
  });
  const double = l => l.flatMap(([p, q, s]) => [[p, q, s], [p, s, q]]);
  const tous = [...aiguilles[0], ...aiguilles[1]].flat(), bornes = k => [Math.min(...tous.map(p => p[k])), Math.max(...tous.map(p => p[k]))], [X, Y, Z] = [0, 1, 2].map(bornes);
  return { volume: { x: (X[0] + X[1]) / 2, y, z: (Z[0] + Z[1]) / 2, l: X[1] - X[0], h: Y[1] - y, p: Z[1] - Z[0], lacet: 0, fixe: true },
    pieces: [{ couleur: [38, 60, 34], rugosite: .95, triangles: double(aiguilles[0]) }, { couleur: [66, 88, 48], rugosite: .95, triangles: double(aiguilles[1]) }, { couleur: [112, 76, 48], rugosite: .9, triangles: double(pommes) }, { couleur: [150, 32, 30], rugosite: .4, triangles: double(baies) }] };
}
