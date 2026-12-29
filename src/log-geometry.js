import * as THREE from 'three';

// Géométrie d'une bûche : tronc bosselé et légèrement courbe, écorce en crevasses et plaques en
// relief (visible en silhouette), nœuds, bouts sciés ou rompus avec lèvre d'écorce et fentes
// radiales. Déterministe et construisible hors navigateur.
// Repère : axe y = longueur ; la bûche est couchée (x local < 0 = dessous, z local < 0 = arrière).
// Attributs : color (teinte de l'écorce), emberHeat (0–1), logCap (x, z du disque normalisés au
// rayon, z = 1 sur un bout et 0 sur l'écorce), logSeed (différencie les bûches dans le shader).

const hash = (x, y, z) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export function noise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = smooth(0, 1, x - ix), fy = smooth(0, 1, y - iy), fz = smooth(0, 1, z - iz);
  const mix = (a, b, t) => a + (b - a) * t;
  const at = (dy, dz) => mix(hash(ix, iy + dy, iz + dz), hash(ix + 1, iy + dy, iz + dz), fx);
  return mix(mix(at(0, 0), at(1, 0), fy), mix(at(0, 1), at(1, 1), fy), fz);
}

// Teinte des sections sciées selon le modèle.
export const CUT = { wood: [.46, .27, .13], birch: [.72, .55, .34], split: [.68, .45, .22], driftwood: [.42, .4, .36] };

const AROUND = 72, ALONG = 110, RINGS = 18;

export function logGeometry(seed, burning, style = 'wood') {
  const s = seed * 7.13 + 3;
  const length = 1.18 + .3 * noise3(s * 1.7, 1.5, .5);
  const smoothBark = style === 'birch' ? .25 : style === 'driftwood' ? .55 : 1;
  const knots = [0, 1, 2].map(i => ({ a: hash(i, 5, Math.round(s)) * 6.283, y: (hash(i, 9, Math.round(s)) - .5) * length * .8,
    size: .05 + .045 * hash(i, 13, Math.round(s)) }));
  const positions = [], uvs = [], colors = [], heat = [], caps = [], seeds = [], index = [];

  // Rayon et relief de l'écorce au point (angle, y).
  function surface(a, y) {
    const cx = Math.sin(a), cz = Math.cos(a);
    const taper = .148 - y * .019;
    const lumps = (noise3(cx * 1.6 + s, y * 2.6, cz * 1.6) - .5) * .26 + (noise3(cx * 3.4, y * 6 + s, cz * 3.4) - .5) * .11;
    // Crevasses longitudinales sinueuses, coupées en plaques.
    const warp = noise3(cx * 2 + s, y * 4, cz * 2) * 1.4;
    const ridge = Math.abs(noise3(cx * 6 + warp, y * 2.2 + s, cz * 6 - warp) - .5) * 2;
    const furrow = 1 - smooth(0, .3, ridge);
    const plate = noise3(cx * 9 + s, y * 13, cz * 9);
    const cross = 1 - smooth(0, .09, Math.abs(plate - .5));
    let relief = (-.15 * furrow - .065 * cross + (noise3(cx * 16, y * 30, cz * 16 + s) - .5) * .09) * smoothBark;
    let knot = 0;
    for (const k of knots) {
      const da = Math.atan2(Math.sin(a - k.a), Math.cos(a - k.a)) * taper;
      const d = Math.hypot(da, (y - k.y) * .7) / k.size;
      if (d < 1.4) { knot = Math.max(knot, 1 - smooth(0, 1.4, d)); }
    }
    relief += .26 * knot - .12 * smooth(.75, 1, knot);
    // Aux bouts, la section reste presque ronde : la scie ne découpe pas une rosace.
    relief *= 1 - .65 * smooth(.8, 1, Math.abs(y) / (length / 2));
    return { r: taper * (1 + lumps + relief), furrow: Math.max(furrow, cross * .6) * smoothBark, knot };
  }
  // Cintrage du tronc.
  const bendX = y => .022 * Math.sin(y * 2.1 + s) , bendZ = y => .026 * Math.sin(y * 1.7 + s * 2.3);
  // Bouts : coupe de biais, bord irrégulier (plus déchiqueté du côté rompu).
  function endOffset(side, x, z, q) {
    const ragged = side < 0 ? 1 : .45;
    const tilt = (x * (noise3(s, side, 2) - .5) + z * (noise3(s, side, 7) - .5)) * .4;
    return tilt + (noise3(x * 22 + s, side * 3, z * 22) - .5) * .045 * ragged * (.35 + .65 * q * q);
  }
  const color = new THREE.Color();
  function push(x, y, z, u, v, rgb, h, cap) {
    positions.push(x + bendX(y), y, z + bendZ(y)); uvs.push(u, v);
    colors.push(rgb.r, rgb.g, rgb.b); heat.push(h); caps.push(...cap); seeds.push(seed);
    return positions.length / 3 - 1;
  }
  function heatAt(a, y) {
    if (!burning) return 0;
    const middle = Math.max(0, 1 - Math.abs(y) / (length * .52));
    const under = Math.max(0, -Math.sin(a)), back = Math.max(0, -Math.cos(a));
    return Math.min(1, (.2 + .8 * Math.pow(middle, .6)) * (.3 + .55 * under + .45 * back));
  }
  function barkColor(a, y, furrow, knot) {
    const cx = Math.sin(a), cz = Math.cos(a);
    const patch = noise3(cx * 4 + s, y * 7, cz * 4), fine = noise3(cx * 14, y * 24 + s, cz * 14);
    if (style === 'birch') color.setRGB(.92, .9, .86).multiplyScalar(.85 + .25 * patch);
    else if (style === 'driftwood') color.setRGB(.42, .4, .36).multiplyScalar(.7 + .5 * patch);
    else color.setRGB(.36, .25, .165).lerp(new THREE.Color(.34, .29, .235), smooth(.45, .75, patch)).multiplyScalar(.65 + .7 * fine);
    color.multiplyScalar(1 - .65 * furrow - .35 * smooth(.6, 1, knot));
    if (burning) {
      // Roussi puis charbon vers le milieu, là où les flammes lèchent.
      const middle = Math.max(0, 1 - Math.abs(y) / (length * .5));
      const char = smooth(.15, .7, middle * .8 + (patch - .5) * .9 + .12);
      color.lerp(new THREE.Color(.03, .024, .02), char * (style === 'birch' ? .75 : .92));
    }
    return color;
  }

  // Écorce.
  const rim = { '-1': [], 1: [] };
  for (let j = 0; j <= ALONG; j++) for (let i = 0; i <= AROUND; i++) {
    const a = (i % AROUND) / AROUND * Math.PI * 2;
    let y = (j / ALONG - .5) * length;
    const side = j === 0 ? -1 : j === ALONG ? 1 : 0;
    const info = surface(a, y);
    const x = Math.sin(a) * info.r, z = Math.cos(a) * info.r;
    const fade = smooth(.86, 1, Math.abs(j / ALONG - .5) * 2);
    y += fade * endOffset(Math.sign(j - ALONG / 2), x, z, 1);
    if (side) rim[side][i] = { x, y, z, r: info.r };
    push(x, y, z, i / AROUND, j / ALONG, barkColor(a, y, info.furrow, info.knot), heatAt(a, y), [0, 0, 0]);
  }
  const row = AROUND + 1;
  for (let j = 0; j < ALONG; j++) for (let i = 0; i < AROUND; i++) {
    const k = j * row + i;
    index.push(k, k + 1, k + row, k + 1, k + row + 1, k + row);
  }

  // Bouts : disque à anneaux, raccordé au bord de l'écorce.
  const cracks = [0, 1, 2, 3].map(i => ({ a: hash(i, 21, Math.round(s)) * 6.283, width: .05 + .07 * hash(i, 23, Math.round(s)),
    from: .02 + .45 * hash(i, 29, Math.round(s)) }));
  for (const side of [-1, 1]) {
    const start = positions.length / 3;
    for (let k = 0; k <= RINGS; k++) for (let i = 0; i <= AROUND; i++) {
      const a = (i % AROUND) / AROUND * Math.PI * 2, q = k / RINGS, edge = rim[side][i];
      const x = edge.x * q, z = edge.z * q;
      let y = k === RINGS ? edge.y : side * length / 2 + endOffset(side, x, z, q) * (1 - smooth(.8, 1, q)) + (edge.y - side * length / 2) * smooth(.8, 1, q);
      // Fentes de retrait : encoches en coin qui partent du cœur.
      let split = 0;
      for (const c of cracks) {
        const wob = (noise3(q * 7 + s, c.a, side) - .5) * .35;
        const d = Math.abs(Math.atan2(Math.sin(a - c.a * side + wob), Math.cos(a - c.a * side + wob)));
        const w = c.width * smooth(c.from, 1, q) / Math.max(.2, q);
        if (d < w) split = Math.max(split, 1 - d / w);
      }
      if (k < RINGS) y -= side * split * .035;
      const h = burning ? smooth(.62, 1, q) * .45 * heatAt(a, side * length * .4) + split * .2 : 0;
      color.setRGB(...(CUT[style] ?? CUT.wood)).multiplyScalar(1 - .8 * split);
      push(x, y, z, .5 + x * 2.6, .5 + z * 2.6, color, h, [Math.sin(a) * q, Math.cos(a) * q, 1]);
    }
    for (let k = 0; k < RINGS; k++) for (let i = 0; i < AROUND; i++) {
      const a = start + k * row + i, b = a + row;
      if (side > 0) index.push(a, b, a + 1, a + 1, b, b + 1);
      else index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }

  const geometry = new THREE.BufferGeometry();
  const attribute = (name, data, size) => geometry.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  attribute('position', positions, 3); attribute('uv', uvs, 2); attribute('color', colors, 3);
  attribute('emberHeat', heat, 1); attribute('logCap', caps, 3); attribute('logSeed', seeds, 1);
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  // Couture du cylindre : normales communes aux deux colonnes confondues.
  const n = geometry.attributes.normal, v = new THREE.Vector3(), w = new THREE.Vector3();
  for (let j = 0; j <= ALONG; j++) {
    const a = j * row, b = a + AROUND;
    v.fromBufferAttribute(n, a).add(w.fromBufferAttribute(n, b)).normalize();
    n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z);
  }
  return geometry;
}
