import * as THREE from 'three';
import { fbm, hash2 } from './texture-noise.js';

// Moellons en relief de la cheminée : chaque pierre est un bloc bombé et irrégulier, posé en assises
// sur un lit de mortier en retrait. Tout vient de tirages fixes : la même façade à chaque construction.
// Repère : celui de la cheminée (mètres), façade d'origine à z = FRONT, flancs à x = ±SIDE.
const FRONT = -2.525, SIDE = 1.98, BACK = -3.67, TOP = 3.4, SPRING = 2.2, INNER = 1.05;
const TILE = .9;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = t => Math.min(1, Math.max(0, t));
const ease = t => { t = clamp01(t); return t * t * (3 - 2 * t); };
// Bruit en volume, de moyenne nulle : deux coupes suffisent à l'échelle d'une pierre.
const noise3 = (x, y, z, seed, octaves = 3) =>
  fbm(x + z * .73 + 90, y - z * .41 + 90, [997, 991], octaves, seed) - .5;

// Teintes linéaires (gris froid, gris chaud, beige, ocre, rouille) et leur fréquence.
const PALETTES = {
  granite: [[.4, [.44, .47, .5]], [.64, [.52, .5, .47]], [.8, [.63, .57, .47]], [.92, [.56, .45, .32]], [1, [.43, .32, .26]]],
  chalet: [[.3, [.45, .43, .4]], [.62, [.55, .48, .39]], [.86, [.6, .49, .35]], [1, [.4, .31, .25]]]
};

class Builder {
  constructor(seed, palette, detail) {
    Object.assign(this, { seed, palette, detail, position: [], normal: [], uv: [], color: [], index: [], count: 0 });
  }
  // Suie et chaleur : plus dense au ras de l'ouverture et au-dessus d'elle.
  soot(x, y) {
    const side = Math.max(0, Math.abs(x) - INNER), arch = y - (SPRING + .35 * (1 - Math.min(1, x * x / (INNER * INNER))));
    if (Math.abs(x) <= INNER && y < SPRING + 1.6 * .25 * (1 - x * x / (INNER * INNER)) + .003) return .03;
    const near = y < SPRING ? side / .28 : Math.hypot(side, Math.max(0, arch)) / .55;
    const ragged = noise3(x * 5, y * 5, 0, this.seed + 71) * .9;
    return 1 - .62 * Math.exp(-Math.max(0, near + ragged) * 1.7) * lerp(.45, 1, ease(y / 2.2));
  }
  // Une pierre. `size` : dimensions [l, h, p] de la boîte ; `place(x, y, z)` la porte dans la façade
  // (x, y, z en mètres depuis son centre). `faces` : faces utiles parmi +x -x +y -y +z ; `square` : part des
  // coins abattus, `relief` : force des bosses, `tone(p)` : teinte imposée au lieu de celle des moellons.
  stone(size, place, id, faces = ['+x', '-x', '+y', '-y', '+z'], { square = 1, relief = 1, tone = null } = {}) {
    const { seed, detail } = this, n = k => hash2(id, k, seed), half = size.map(v => v / 2);
    const radius = Math.min(.034, Math.min(...size) * lerp(.12, .24, n(1))) * (square < .2 ? .6 : 1);
    const step = lerp(.03, .055, clamp01((size[0] - .1) / .5)) / detail;
    const segments = size.map(v => Math.max(4, Math.round(v / step)));
    // Points resserrés vers les arêtes : l'arrondi y est net sans subdiviser toute la face.
    const spread = (i, count) => { const t = i / count * 2 - 1; return Math.sign(t) * Math.pow(Math.abs(t), .72); };
    const shade = lerp(.66, 1.22, n(2)), hue = this.palette.find(([limit]) => n(3) <= limit)[1];
    const rough = lerp(.8, 1.12, n(4)), tint = hue.map((v, k) => v * shade * lerp(.94, 1.06, n(5 + k)));
    const slant = [(n(9) - .5) * .09, (n(10) - .5) * .11], cut = [n(11), n(12), n(13), n(14)];
    const offset = [n(15) * 5, n(16) * 5], turn = n(17) < .5 ? 1 : -1;
    const shape = p => {
      const core = half.map((h, k) => Math.max(0, h - radius)), inside = p.map((v, k) => Math.min(core[k], Math.max(-core[k], v)));
      const out = p.map((v, k) => v - inside[k]), length = Math.hypot(...out) || 1, d = out.map(v => v / length);
      const q = inside.map((v, k) => v + d[k] * radius);
      // Coins abattus inégalement, puis bosses larges, facettes de taille et grain.
      const u = p[0] / half[0], v = p[1] / half[1];
      const corner = Math.pow(Math.max(0, (Math.abs(u) + Math.abs(v)) - 1.35) / .65, 1.4) * cut[(u > 0 ? 1 : 0) + (v > 0 ? 2 : 0)] * Math.min(.05, Math.min(half[0], half[1]) * .42) * square;
      q[0] -= Math.sign(u) * corner; q[1] -= Math.sign(v) * corner;
      const s = seed + id * 13, big = noise3(q[0] * 7, q[1] * 7, q[2] * 7, s, 2);
      const facet = Math.abs(noise3(q[0] * 13, q[1] * 16, q[2] * 13, s + 3, 2)) - .12, fine = noise3(q[0] * 42, q[1] * 42, q[2] * 42, s + 5, 2);
      const edge = 1 - Math.max(Math.abs(u), Math.abs(v)), dome = Math.pow(clamp01(edge * 2.2), .6);
      const push = (big * .03 + facet * .028 + fine * .009) * relief;
      const frontal = Math.max(0, d[2]);
      q[0] += d[0] * (big * .02 + fine * .008) * relief; q[1] += d[1] * (big * .02 + fine * .008) * relief;
      q[2] += frontal * (push + (dome * .012 + slant[0] * q[0] + slant[1] * q[1]) * square);
      return q;
    };
    const keys = new Map(), points = [], own = [], triangles = [];
    const axes = { '+x': [2, 1, 0, 1, -1], '-x': [2, 1, 0, -1, 1], '+y': [0, 2, 1, 1, -1], '-y': [0, 2, 1, -1, 1], '+z': [0, 1, 2, 1, 1] };
    for (const face of faces) {
      const [a, b, c, sign, winding] = axes[face], first = own.length;
      for (let j = 0; j <= segments[b]; j++) for (let i = 0; i <= segments[a]; i++) {
        const p = [0, 0, 0]; p[a] = spread(i, segments[a]) * half[a]; p[b] = spread(j, segments[b]) * half[b]; p[c] = sign * half[c];
        const key = p.map(v => Math.round(v * 1e5)).join();
        if (!keys.has(key)) { keys.set(key, points.length); points.push({ p, at: place(...shape(p)), n: new THREE.Vector3() }); }
        own.push([keys.get(key), a, b]);
      }
      const row = segments[a] + 1;
      for (let j = 0; j < segments[b]; j++) for (let i = 0; i < segments[a]; i++) {
        const k = first + j * row + i;
        for (const t of [[k, k + 1, k + row + 1], [k, k + row + 1, k + row]]) triangles.push(winding > 0 ? t : [t[0], t[2], t[1]]);
      }
    }
    this.commit(points, own, triangles, (point, a, b) => ({
      // La matière tourne avec la pierre : pas de rupture de motif sur l'arête d'un angle ou du bord de dalle.
      uv: [((a === 0 ? point.p[0] : Math.sign(point.p[0]) * (half[0] + half[2] - point.p[2])) * turn + offset[0]) / TILE,
        ((b === 1 ? point.p[1] : Math.sign(point.p[1]) * (half[1] + half[2] - point.p[2])) + offset[1]) / TILE],
      color: tone ? tone(point.at, n) : this.stoneColor(point, tint, rough)
    }));
  }
  // Teinte finale d'un point : creux du joint assombris, suie près du foyer ; alpha = rugosité propre.
  stoneColor({ at }, tint, rough) {
    const above = Math.max(at[2] - FRONT, Math.abs(at[0]) - SIDE);
    const occlusion = lerp(.42, 1, ease((above + .012) / .028)), soot = this.soot(at[0], at[1]);
    const stain = 1 + .5 * noise3(at[0] * 3.1, at[1] * 3.1, at[2] * 3.1, this.seed + 61);
    const foot = lerp(.72, 1, ease((at[1] - .12) / .3)), reveal = at[2] < FRONT + .01 && Math.abs(at[0]) < 1.06 ? .55 : 1;
    const k = reveal * occlusion * soot * stain * foot;
    return [tint[0] * k, tint[1] * k * lerp(.96, 1, soot), tint[2] * k * lerp(.9, 1, soot), rough * lerp(1.12, 1, occlusion)];
  }
  commit(points, own, triangles, attributes) {
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (const triangle of triangles) {
      const [i, j, k] = triangle.map(t => own[t][0]);
      a.fromArray(points[i].at); b.fromArray(points[j].at).sub(a); c.fromArray(points[k].at).sub(a);
      b.cross(c); points[i].n.add(b); points[j].n.add(b); points[k].n.add(b);
    }
    for (const point of points) point.n.normalize();
    for (const [i, ua, ub] of own) {
      const point = points[i], { uv, color } = attributes(point, ua, ub);
      this.position.push(...point.at); this.normal.push(point.n.x, point.n.y, point.n.z); this.uv.push(...uv); this.color.push(...color);
    }
    for (const t of triangles) this.index.push(t[0] + this.count, t[1] + this.count, t[2] + this.count);
    this.count += own.length;
  }
  // Lit de mortier : nappe subdivisée, légèrement creusée et bosselée, sombre et très mate.
  mortar(columns, rows, at) {
    const points = [], own = [], triangles = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) {
      own.push([points.length, 0, 1]);
      points.push({ at: at(i / columns, j / rows), n: new THREE.Vector3() });
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
      const k = j * (columns + 1) + i, up = k + columns + 1;
      triangles.push([k, k + 1, up + 1], [k, up + 1, up]);
    }
    this.commit(points, own, triangles, ({ at: [x, y, z] }) => {
      const k = .5 * this.soot(x, y) * (1 + .7 * noise3(x * 6, y * 6, z * 6, this.seed + 63));
      return { uv: [(x + z) * 2.6, y * 2.6], color: [.5 * k, .46 * k, .4 * k, 1.2] };
    });
  }
  geometry() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 4));
    geometry.setIndex(this.index);
    return geometry;
  }
}

// Coupe un intervalle en longueurs de pierres (moyenne `mean`), sans chute trop courte.
function cuts(from, to, mean, seed, row) {
  const count = Math.max(1, Math.round((to - from) / (mean * lerp(.85, 1.15, hash2(row, 1, seed)))));
  const weights = Array.from({ length: count }, (_, i) => .55 + .9 * hash2(row * 17 + i, 2, seed));
  const total = weights.reduce((sum, w) => sum + w, 0), spans = [];
  let x = from;
  for (const w of weights) { const next = x + (to - from) * w / total; spans.push([x, next]); x = next; }
  return spans;
}
// Assises de hauteurs inégales entre deux niveaux.
const courses = (from, to, seed) => cuts(from, to, .205, seed, 900);

// Arc surbaissé de l'ouverture (même courbe que hearth.js) et extrados des claveaux.
const RING = 1.37, KEYS = 11;
const arch = t => [lerp(-INNER, INNER, t), SPRING + 1.6 * t * (1 - t)];
function extrados(t) {
  const [x, y] = arch(t), side = Math.abs(t * 2 - 1), nx = -1.6 * (1 - 2 * t), n = Math.hypot(nx, 2.1);
  // Aux naissances, le sommier s'assoit à plat sur le jambage ; ailleurs, l'épaisseur suit la normale.
  const thick = .27, k = ease((side - .72) / .28);
  return [lerp(x + nx / n * thick, Math.sign(x) * RING, k), lerp(y + 2.1 / n * thick, SPRING, k)];
}
const OUTLINE = Array.from({ length: 121 }, (_, i) => extrados(i / 120));
function ringTop(x) {
  if (Math.abs(x) >= RING) return -Infinity;
  for (let i = 1; i < OUTLINE.length; i++) if (x <= OUTLINE[i][0]) {
    const [x0, y0] = OUTLINE[i - 1], [x1, y1] = OUTLINE[i];
    return lerp(y0, y1, clamp01((x - x0) / ((x1 - x0) || 1)));
  }
  return -Infinity;
}

// Façade complète. `lintel` : « arch » (claveaux) ou « beam » (poutre de bois de 2,7 m déjà posée).
export function buildHearthStones({ palette = 'granite', lintel = 'arch', seed = 91, quality = 'high' } = {}) {
  const b = new Builder(seed, PALETTES[palette], quality === 'low' ? .5 : quality === 'medium' ? .8 : 1);
  let id = 0;
  const gap = () => lerp(.002, .006, hash2(id, 31, seed)), proud = () => lerp(.018, .042, hash2(id, 32, seed));
  const DEPTH = .13;
  // Pierre de face entre x0..x1 et y0..y1 ; `floor(x)` : niveau bas (extrados de l'arc).
  const front = (x0, x1, y0, y1, floor = null) => {
    id++;
    const g = gap(), w = x1 - x0 - 2 * g, h = y1 - y0 - 2 * g, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, z = FRONT + proud() - DEPTH / 2;
    const lean = (hash2(id, 33, seed) - .5) * .05;
    b.stone([w, h, DEPTH], (x, y, dz) => {
      const wx = cx + x, wy = cy + y + x * lean;
      if (!floor) return [wx, wy, z + dz];
      const low = Math.max(y0, floor(wx)) + g;
      return [wx, lerp(low, y1 - g, y / h + .5), z + dz];
    }, id);
  };
  // Rang de pierres de face ; une assise haute reçoit parfois deux pierres superposées.
  const run = (from, to, y0, y1, row, floor = null) => {
    if (to - from < .06) return;
    cuts(from, to, .29, seed + 7, row).forEach(([x0, x1], i) => {
      const split = !floor && y1 - y0 > .19 && x1 - x0 < .4 && hash2(row, i, seed + 8) < .3;
      if (!split) return front(x0, x1, y0, y1, floor);
      const middle = lerp(y0, y1, lerp(.4, .62, hash2(row, i, seed + 9)));
      front(x0, x1, y0, middle); front(x0, x1, middle, y1);
    });
  };
  const beam = lintel === 'beam', low = courses(.1, beam ? 2.55 : SPRING, seed), high = courses(beam ? 3.01 : SPRING, TOP, seed + 1);
  const middle = beam ? courses(2.55, 3.01, seed + 2) : [];
  const rows = [...low, ...middle, ...high];
  rows.forEach(([y0, y1], row) => {
    const open = row < low.length + middle.length, inner = row < low.length ? 1.03 : 1.36;
    const reach = {};
    for (const side of [-1, 1]) {
      // Chaînage d'angle : pierre longue en façade puis longue sur le flanc, une assise sur deux.
      id++;
      const long = (row + (side > 0 ? 1 : 0)) % 2, face = lerp(.32, .44, hash2(id, 34, seed)) * (long ? 1 : .56), flank = lerp(.32, .46, hash2(id, 35, seed)) * (long ? .56 : 1);
      const g = gap(), out = proud(), outSide = proud(), w = face + outSide - g, d = flank + out - g;
      const cx = side * (SIDE + outSide - w / 2), cy = (y0 + y1) / 2, cz = FRONT + out - d / 2;
      b.stone([w, y1 - y0 - 2 * g, d], (x, y, z) => [cx + x, cy + y, cz + z], id, undefined, { square: .22 });
      reach[side] = SIDE - face;
      // Flanc : pierres tournées d'un quart de tour, de l'angle jusqu'au mur.
      cuts(BACK, FRONT - flank, .3, seed + 11 + side, row).forEach(([z0, z1]) => {
        id++;
        const gz = gap(), at = side * (SIDE + proud() - DEPTH / 2), middleZ = (z0 + z1) / 2;
        b.stone([z1 - z0 - 2 * gz, y1 - y0 - 2 * gz, DEPTH], (x, y, z) => [at + side * z, cy + y, middleZ - side * x], id);
      });
    }
    if (open) {
      run(-reach[-1], -inner, y0, y1, row * 2);
      run(inner, reach[1], y0, y1, row * 2 + 1);
    } else if (beam) run(-reach[-1], reach[1], y0, y1, row * 2);
    else {
      // Au-dessus de l'arc : l'assise s'interrompt là où l'extrados ne laisse plus assez de hauteur.
      const steps = 200, spans = []; let start = null;
      for (let i = 0; i <= steps; i++) {
        const x = lerp(-reach[-1], reach[1], i / steps), free = y1 - Math.max(y0, ringTop(x)) > .075;
        if (free && start === null) start = x;
        if (start !== null && (!free || i === steps)) { spans.push([start, x]); start = null; }
      }
      spans.forEach(([from, to], i) => run(from, to, y0, y1, row * 2 + i, ringTop));
    }
  });
  if (!beam) {
    // Claveaux : largeurs inégales, clé un peu plus saillante.
    const limits = cuts(0, 1, 1 / KEYS, seed + 21, 0);
    for (const [t0, t1] of limits) {
      id++;
      const key = t0 < .5 && t1 > .5, g = gap(), z = FRONT + proud() * .7 + (key ? .022 : .01) - DEPTH / 2;
      const [ax, ay] = arch((t0 + t1) / 2), [ex, ey] = extrados((t0 + t1) / 2);
      const [px, py] = arch(t0), [qx, qy] = arch(t1), h = Math.hypot(ex - ax, ey - ay), w = Math.hypot(qx - px, qy - py) * 1.12;
      b.stone([w, h - g, DEPTH], (x, y, dz) => {
        const t = lerp(t0, t1, clamp01((x / w) * (1 - 2 * g / w) + .5)), k = lerp(.02, 1 - g / h, y / h + .5);
        const [x0, y0] = arch(t), [x1, y1] = extrados(t);
        return [lerp(x0, x1, k), lerp(y0, y1, k), z + dz];
      }, id);
    }
  }
  // Mortier : 1 à 3 cm derrière le nu des pierres.
  const sand = (x, y, z) => .006 * noise3(x * 14, y * 14, z * 14, seed + 65);
  const plane = (x0, x1, y0, y1) => b.mortar(Math.ceil((x1 - x0) / .06), Math.ceil((y1 - y0) / .06), (s, t) => {
    const x = lerp(x0, x1, s), y = lerp(y0, y1, t); return [x, y, FRONT + .005 + sand(x, y, 0)];
  });
  const opening = beam ? 2.55 : SPRING;
  plane(-SIDE - .004, .003 - INNER, .05, opening); plane(INNER - .003, SIDE + .004, .05, opening);
  if (beam) plane(-SIDE - .004, SIDE + .004, opening, TOP);
  else {
    plane(-SIDE - .004, .003 - INNER, opening, TOP); plane(INNER - .003, SIDE + .004, opening, TOP);
    b.mortar(44, 18, (s, t) => { const [x, y] = arch(s), wy = lerp(y - .007, TOP, t); return [x, wy, FRONT + .005 + sand(x, wy, 0)]; });
  }
  // Retour du jambage et naissance de l'intrados : mortier noirci, au ras de l'ouverture.
  for (const side of [-1, 1]) b.mortar(3, 40, (s, t) => {
    const z = side > 0 ? lerp(-2.68, FRONT + .009, s) : lerp(FRONT + .009, -2.68, s);
    return [side * (INNER - .003), lerp(.05, opening, t), z];
  });
  if (!beam) b.mortar(40, 3, (s, t) => { const [x, y] = arch(s); return [x, y - .007, lerp(-2.7, FRONT + .009, t)]; });
  for (const side of [-1, 1]) b.mortar(20, 55, (s, t) => {
    const z = side > 0 ? lerp(FRONT + .006, BACK, s) : lerp(BACK, FRONT + .006, s), y = lerp(.05, TOP, t);
    return [side * (SIDE + .004 + sand(1, y, z)), y, z];
  });
  return b.geometry();
}

// Âtre : grandes dalles d'ardoise clivée, bord avant usé, joints fins. Le dessus reste à y = .14 (le chat et
// la tasse y sont posés). Couleurs de sommets : usure claire sur l'arête, cendre et suie devant le feu.
export function buildHearthSlab({ seed = 23, quality = 'high' } = {}) {
  const b = new Builder(seed, PALETTES.granite, quality === 'low' ? .5 : .8), HALF = 2.15, DEPTH = 1.68;
  cuts(-HALF, HALF, 1.05, seed, 3).forEach(([x0, x1], i) => {
    const g = i ? .002 : 0, w = x1 - x0 - .005, ahead = (hash2(i, 41, seed) - .5) * .016, drop = hash2(i, 42, seed) * .003;
    b.stone([w, .14, DEPTH], (x, y, z) => [(x0 + x1) / 2 + x + g, .07 + y - drop, -2.52 + z + ahead * ease(z / DEPTH + .5)], 700 + i, undefined, {
      square: .1, relief: .35,
      tone: ([x, y, z], n) => {
        const front = -1.68 + ahead, edge = Math.exp(-Math.hypot(Math.max(0, front - z), Math.max(0, .14 - y)) / .018);
        const joint = ease(Math.min(x - x0, x1 - x) / .02 + .15), foot = lerp(.45, 1, ease(y / .09));
        const fire = Math.exp(-Math.pow(Math.max(0, Math.abs(x) - .5) / .5, 2)) * ease((-2.05 - z) / .5);
        const cloud = 1 + .55 * noise3(x * 2.2, z * 2.2, y, seed + 5), k = lerp(.8, 1.12, n(2)) * cloud * lerp(.4, 1, joint) * foot * (1 - .5 * fire) * (1 + .3 * edge);
        const warm = (n(3) - .5) * .1 + .14 * noise3(x * 1.7, z * 1.7, 3, seed + 6);
        return [k * (1 + warm), k, k * (1 - warm), 1];
      }
    });
  });
  return b.geometry();
}
