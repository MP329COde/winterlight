// Hotte enduite à la chaux : coque trapézoïdale aux arêtes arrondies et irrégulières, et textures
// propres (teinte, relief, rugosité) couvrant toute la surface sans répétition. Déterministe et
// sans canevas : construisible hors navigateur.
import * as THREE from 'three';
import { fbm, hash2, smooth, mix } from './texture-noise.js';

const HEIGHT = 3.7, BOTTOM = 1.457, TOP = 1.047, FLAT = .33, CORNER = .05;
// Longueur développée de référence (mi-hauteur) : retour gauche, façade, retour droit.
const HALF = (BOTTOM + TOP) / 2, SIDE = 2 * HALF * FLAT - CORNER, FRONT = 2 * HALF - 2 * CORNER, ARC = CORNER * Math.PI / 2;
const LENGTH = 2 * SIDE + 2 * ARC + FRONT;

// Bruit à l'échelle réelle : `scale` motifs par unité.
const noise = (s, y, scale, seed, octaves = 3) => fbm(s * scale, y * scale, [4096, 4096], octaves, seed);

// Point de la section à la colonne donnée : position, normale horizontale et abscisse curviligne.
function section(hx) {
  const hz = hx * FLAT, r = CORNER, points = [];
  const add = (x, z, nx, nz, s, edge = 0) => points.push({ x, z, nx, nz, s, edge });
  const side = 2 * hz - r, front = 2 * hx - 2 * r;
  for (let i = 0; i < 10; i++) add(-hx, -hz + side * i / 10, -1, 0, SIDE * i / 10);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI / 2;
    add(-hx + r - r * Math.cos(a), hz - r + r * Math.sin(a), -Math.cos(a), Math.sin(a), SIDE + ARC * i / 8, Math.sin(2 * a));
  }
  for (let i = 0; i < 72; i++) add(-hx + r + front * i / 72, hz, 0, 1, SIDE + ARC + FRONT * i / 72);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI / 2;
    add(hx - r + r * Math.sin(a), hz - r + r * Math.cos(a), Math.sin(a), Math.cos(a), SIDE + ARC + FRONT + ARC * i / 8, Math.sin(2 * a));
  }
  for (let i = 0; i <= 10; i++) add(hx, hz - r - side * i / 10, 1, 0, LENGTH - SIDE + SIDE * i / 10);
  return points;
}

export function buildHoodGeometry(rows = 96) {
  const position = [], uv = [], index = [];
  let columns = 0;
  for (let j = 0; j <= rows; j++) {
    const t = j / rows, y = (t - .5) * HEIGHT - (j ? 0 : .06), points = section(mix(BOTTOM, TOP, t));
    columns = points.length;
    for (const p of points) {
      const h = t * HEIGHT;
      // Faux aplomb de l'enduit fait main ; les arêtes, reprises à la main, ondulent davantage.
      // Amplitude faible en façade : la couronne et les bougies gardent leur appui.
      const d = (noise(p.s, h, 1.6, 41) - .5) * .024 + (noise(p.s, h, 7, 43) - .5) * .006
        - p.edge * (noise(p.s, h, 5, 47) * .022);
      position.push(p.x + p.nx * d, y, p.z + p.nz * d);
      uv.push(p.s / LENGTH, t);
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns - 1; i++) {
    const a = j * columns + i, b = a + 1, c = a + columns, d = c + 1;
    index.push(a, b, c, b, d, c);
  }
  // Dos, dessous et dessus : la coque fermée porte son ombre sur le mur.
  const quad = corners => {
    const n = position.length / 3;
    for (const c of corners) { position.push(...c); uv.push(.02, .9); }
    index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  const low = -HEIGHT / 2 - .06, high = HEIGHT / 2, zb = BOTTOM * FLAT, zt = TOP * FLAT;
  quad([[BOTTOM, low, -zb], [-BOTTOM, low, -zb], [-TOP, high, -zt], [TOP, high, -zt]]);
  quad([[-BOTTOM, low, -zb], [BOTTOM, low, -zb], [BOTTOM, low, zb], [-BOTTOM, low, zb]]);
  quad([[-TOP, high, zt], [TOP, high, zt], [TOP, high, -zt], [-TOP, high, -zt]]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

// --- Textures ---
const painted = new Map();
function paint(size) {
  const W = size, H = size, du = LENGTH / W, dv = HEIGHT / H;
  const height = new Float32Array(W * H), tint = new Float32Array(W * H), polish = new Float32Array(W * H);
  let n = 0;
  const random = () => hash2(n++, 17, 91);
  // Passes de taloche : arcs allongés, dépôt presque plat et bourrelet sur le bord de fuite.
  for (let k = 0; k < 420; k++) {
    const cs = random() * LENGTH, cy = random() * HEIGHT;
    // Le geste suit une direction commune qui tourne lentement sur la paroi (pas de croisillons).
    const angle = (noise(cs, cy, .9, 71, 2) - .5) * 5 + .5 + (random() - .5) * .5;
    const a = .13 + random() * .24, b = .04 + random() * .065, bow = .25 + random() * .6;
    const thick = .001 + random() * .003, shade = (random() - .5) * .1, gloss = random();
    const c = Math.cos(angle), s = Math.sin(angle), reach = a + b;
    for (let j = Math.max(0, (cy - reach) / dv | 0); j < Math.min(H, (cy + reach) / dv); j++)
      for (let i = Math.max(0, (cs - reach) / du | 0); i < Math.min(W, (cs + reach) / du); i++) {
        const x = i * du - cs, y = j * dv - cy, p = (x * c + y * s) / a;
        const q = (y * c - x * s) / b + bow * p * p;
        const r = p * p * p * p + q * q;
        if (r >= 1) continue;
        const at = j * W + i, inside = smooth(0, .45, 1 - r);
        const lip = Math.exp(-((q - .62) ** 2) / .02) * (1 - p * p * p * p);
        height[at] = mix(height[at], thick + lip * .0024, inside * .7);
        tint[at] = mix(tint[at], shade, inside * .6);
        polish[at] = mix(polish[at], gloss, inside * .7);
      }
  }
  // Deux fissures capillaires et quelques éclats.
  const mark = (s, y, radius, depth, dark) => {
    for (let j = Math.max(0, (y - radius) / dv | 0); j <= Math.min(H - 1, (y + radius) / dv); j++)
      for (let i = Math.max(0, (s - radius) / du | 0); i <= Math.min(W - 1, (s + radius) / du); i++) {
        const k = 1 - Math.hypot(i * du - s, j * dv - y) / radius;
        if (k <= 0) continue;
        const at = j * W + i;
        height[at] -= depth * Math.min(1, k * 2);
        tint[at] = Math.min(tint[at], -dark * Math.min(1, k * 2));
      }
  };
  for (const [s0, y0, a0, steps] of [[SIDE + .25, 2.1, -.9, 150], [LENGTH - SIDE - .12, .2, 1.85, 120]]) {
    let s = s0, y = y0, angle = a0;
    for (let k = 0; k < steps; k++) {
      angle += (random() - .5) * .7 + (a0 - angle) * .12;
      s += Math.cos(angle) * .004; y += Math.sin(angle) * .004;
      mark(s, y, .0045, .0012 * (1 - k / steps), .16 * (1 - k / steps));
    }
  }
  for (let k = 0; k < 90; k++) mark(random() * LENGTH, random() * HEIGHT, .004 + random() ** 3 * .012, .0022, .07);
  const color = new Uint8Array(W * H * 4), rough = new Uint8Array(W * H * 4), normal = new Uint8Array(W * H * 4);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const at = j * W + i, s = i * du, y = j * dv;
    const cloud = noise(s, y, 1.3, 3, 4), patch = noise(s, y, 5, 5), grain = noise(s, y, 90, 9, 2);
    height[at] += (grain - .5) * .0022 + (noise(s, y, 26, 11) - .5) * .0016;
    // Fumée : panache pâle et irrégulier au-dessus du foyer, voile plus dense au ras du manteau.
    const x = s - LENGTH / 2 + (noise(s, y, 2.2, 13) - .5) * .7;
    const plume = Math.exp(-((x / (.42 + .22 * y)) ** 2)) * Math.exp(-y / 1.15) * smooth(.2, .75, noise(s, y * .45, 4, 15, 4));
    const smoke = Math.min(.5, plume * .62 + .22 * Math.exp(-y / .28) * (.5 + patch));
    // Arêtes frottées, un peu plus claires et par endroits seulement.
    const arris = Math.min(Math.abs(s - SIDE - ARC / 2), Math.abs(s - LENGTH + SIDE + ARC / 2));
    const wear = .16 * Math.exp(-((arris / .035) ** 2)) * smooth(.45, .7, noise(s, y, 9, 19));
    // Crasse au pied (contact avec le manteau) et dans les reprises.
    const contact = .2 * Math.exp(-y / .07);
    const light = (.91 + (cloud - .5) * .42 + (patch - .5) * .15 + wear + (grain - .5) * .08 + tint[at]) * (1 - contact);
    color[at * 4] = Math.min(255, 255 * .74 * light * (1 - smoke * .72));
    color[at * 4 + 1] = Math.min(255, 255 * .69 * light * (1 - smoke * .8));
    color[at * 4 + 2] = Math.min(255, 255 * .61 * light * (1 - smoke * .9) * (1 - (cloud - .5) * .08));
    color[at * 4 + 3] = rough[at * 4 + 3] = normal[at * 4 + 3] = 255;
    const value = 255 * Math.min(1, .93 - .2 * polish[at] + (grain - .5) * .16 - smoke * .12);
    rough[at * 4] = rough[at * 4 + 1] = rough[at * 4 + 2] = value;
  }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const at = j * W + i;
    const nx = -(height[j * W + Math.min(W - 1, i + 1)] - height[j * W + Math.max(0, i - 1)]) / (2 * du);
    const ny = -(height[Math.min(H - 1, j + 1) * W + i] - height[Math.max(0, j - 1) * W + i]) / (2 * dv);
    const length = Math.hypot(nx, ny, 1);
    normal[at * 4] = 127.5 + 127.5 * nx / length;
    normal[at * 4 + 1] = 127.5 + 127.5 * ny / length;
    normal[at * 4 + 2] = 127.5 + 127.5 / length;
  }
  return { color, rough, normal };
}

export function createHearthHood(textures) {
  const size = textures.quality === 'low' ? 384 : 1024;
  if (!painted.has(size)) painted.set(size, paint(size));
  const set = painted.get(size);
  const texture = (data, srgb) => {
    const map = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    if (srgb) map.colorSpace = THREE.SRGBColorSpace;
    map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter;
    map.generateMipmaps = true; map.anisotropy = 8; map.needsUpdate = true;
    return textures.track ? textures.track(map) : map;
  };
  const material = new THREE.MeshStandardMaterial({ map: texture(set.color, true), normalMap: texture(set.normal),
    roughnessMap: texture(set.rough), roughness: 1 });
  material.normalScale.setScalar(1.6);
  const hood = new THREE.Mesh(buildHoodGeometry(), material);
  hood.position.set(0, 5.55, -3.44);
  hood.name = 'hearth-hood';
  hood.castShadow = hood.receiveShadow = true;
  return hood;
}
