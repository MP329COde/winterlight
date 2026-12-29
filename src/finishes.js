// Matières réalistes des objets en pièces : couleur (gris modulant la teinte de la pièce) et relief,
// calculés (aucun fichier), raccordables. Les mêmes images servent à l'éditeur, au .glb et à Blender.
// Module pur.

import { LEATHER } from './material-recipes.js';

export const TEXTURE_SIZE = 256;

// size : largeur couverte par une répétition (m) ; tone : écart de couleur ; relief : force du relief.
export const FINISHES = {
  wood: { label: 'Bois veiné', size: .8, roughness: .55, metalness: 0, tone: .34, relief: 1.2 },
  fabric: { label: 'Tissu tissé', size: .16, roughness: .92, metalness: 0, tone: .16, relief: 2.2 },
  boucle: { label: 'Bouclette / laine', size: .22, roughness: .96, metalness: 0, tone: .2, relief: 4 },
  leather: { label: 'Cuir grainé', size: LEATHER.size, roughness: .5, metalness: 0, tone: .12, relief: 1.8 },
  stone: { label: 'Pierre', size: .9, roughness: .85, metalness: 0, tone: .34, relief: 3 },
  metal: { label: 'Métal brossé', size: .4, roughness: .34, metalness: 1, tone: .1, relief: .12 },
  ceramic: { label: 'Céramique émaillée', size: .6, roughness: .12, metalness: 0, tone: .04, relief: .2 },
  plaster: { label: 'Plâtre / peinture mate', size: 1.2, roughness: .9, metalness: 0, tone: .08, relief: 1 },
  concrete: { label: 'Béton ciré', size: 2, roughness: .35, metalness: 0, tone: .22, relief: .5 },
  rug: { label: 'Tapis bouclé', size: .5, roughness: 1, metalness: 0, tone: .3, relief: 5 },
  ice: { label: 'Glace', size: 6, roughness: .08, metalness: .2, tone: .18, relief: .4 }
};

const SIZE = TEXTURE_SIZE;
const hash = (x, y, seed) => { const v = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453; return v - Math.floor(v); };

// Bruit de valeur périodique : « cells » cellules sur la largeur, « rows » sur la hauteur.
function noise(u, v, cells, rows, seed) {
  const x = u * cells, y = v * rows, x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const at = (i, j) => hash(((i % cells) + cells) % cells, ((j % rows) + rows) % rows, seed);
  const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
  const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
  return top + (bottom - top) * sy;
}

// Hauteur 0..1 de chaque matière au point (u, v).
const HEIGHT = {
  wood(u, v) {
    const warp = noise(u, v, 4, 3, 1) * 1.6 + noise(u, v, 9, 5, 2) * .5;
    const rings = .5 + .5 * Math.sin((v * 11 + warp) * Math.PI * 2);
    // Fibres fines peu marquées : contrastées, elles dessinent du moiré à distance.
    return rings ** 2 * .66 + noise(u, v, 5, 40, 3) * .28 + noise(u, v, 32, 80, 4) * .06;
  },
  fabric(u, v) {
    const warp = Math.sin(u * Math.PI * 64), weft = Math.sin(v * Math.PI * 64);
    const over = (Math.floor(u * 32) + Math.floor(v * 32)) % 2 ? warp : weft;
    return .5 + Math.abs(over) * .35 + (noise(u, v, 64, 64, 5) - .5) * .3;
  },
  boucle: (u, v) => Math.abs(noise(u, v, 24, 24, 6) - noise(u, v, 31, 31, 7)) * 1.2 + noise(u, v, 64, 64, 8) * .35,
  // Même recette que dans l'application (material-recipes.js), ramenée entre 0 et 1.
  leather: (u, v) => Math.min(1, Math.max(0, .25 + LEATHER.sample(u, v, LEATHER.cells(SIZE)).height)),
  stone: (u, v) => noise(u, v, 5, 5, 11) * .5 + noise(u, v, 17, 17, 12) * .3 + noise(u, v, 70, 70, 13) * .2,
  // Stries larges et peu creusées : plus serrées (une par pixel), elles zébraient les surfaces sombres.
  metal: (u, v) => noise(u, v, 3, 48, 14) * .75 + noise(u, v, 8, 96, 15) * .25,
  ceramic: (u, v) => noise(u, v, 6, 6, 16),
  plaster: (u, v) => noise(u, v, 24, 24, 17) * .6 + noise(u, v, 96, 96, 18) * .4,
  concrete: (u, v) => noise(u, v, 3, 3, 19) * .55 + noise(u, v, 9, 9, 20) * .3 + noise(u, v, 90, 90, 21) * .15,
  rug: (u, v) => noise(u, v, 40, 40, 22) * .6 + noise(u, v, 6, 6, 23) * .4,
  ice: (u, v) => noise(u, v, 4, 4, 24) * .6 + Math.min(1, Math.abs(noise(u, v, 7, 7, 25) - .5) * 9) * .4
};

const cache = new Map();

// { color, normal } : pixels RGB de TEXTURE_SIZE de côté.
export function finishPixels(name) {
  if (cache.has(name)) return cache.get(name);
  const spec = FINISHES[name], height = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) height[y * SIZE + x] = HEIGHT[name](x / SIZE, y / SIZE);
  const color = new Uint8Array(SIZE * SIZE * 3), normal = new Uint8Array(SIZE * SIZE * 3);
  const at = (x, y) => height[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = (y * SIZE + x) * 3;
      const gray = Math.max(0, Math.min(255, Math.round(255 * (1 - spec.tone + spec.tone * Math.min(1, at(x, y))))));
      color.fill(gray, i, i + 3);
      const dx = (at(x - 1, y) - at(x + 1, y)) * spec.relief, dy = (at(x, y - 1) - at(x, y + 1)) * spec.relief;
      const length = Math.hypot(dx, dy, 1);
      normal[i] = Math.round((dx / length * .5 + .5) * 255);
      normal[i + 1] = Math.round((-dy / length * .5 + .5) * 255);
      normal[i + 2] = Math.round((1 / length * .5 + .5) * 255);
    }
  }
  const result = { color, normal };
  cache.set(name, result);
  return result;
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = bytes => { let c = 0xffffffff; for (const byte of bytes) c = CRC[(c ^ byte) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

// PNG RGB sans compression : synchrone, identique dans le navigateur et sous Node.
export function encodePng(rgb, size = SIZE) {
  const raw = new Uint8Array(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) raw.set(rgb.subarray(y * size * 3, (y + 1) * size * 3), y * (size * 3 + 1) + 1);
  let a = 1, b = 0;
  for (const byte of raw) { a = (a + byte) % 65521; b = (b + a) % 65521; }
  const blocks = Math.ceil(raw.length / 65535);
  const zlib = new Uint8Array(2 + raw.length + blocks * 5 + 4);
  zlib.set([0x78, 0x01]);
  let offset = 2;
  for (let i = 0; i < blocks; i++) {
    const part = raw.subarray(i * 65535, (i + 1) * 65535);
    zlib.set([i === blocks - 1 ? 1 : 0, part.length & 255, part.length >> 8, ~part.length & 255, (~part.length >> 8) & 255], offset);
    zlib.set(part, offset + 5);
    offset += 5 + part.length;
  }
  new DataView(zlib.buffer).setUint32(offset, ((b << 16) | a) >>> 0);
  const chunk = (type, data) => {
    const out = new Uint8Array(12 + data.length), view = new DataView(out.buffer);
    view.setUint32(0, data.length);
    out.set([...type].map(c => c.charCodeAt(0)), 4);
    out.set(data, 8);
    view.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length)));
    return out;
  };
  const header = new Uint8Array(13);
  new DataView(header.buffer).setUint32(0, size); new DataView(header.buffer).setUint32(4, size);
  header.set([8, 2, 0, 0, 0], 8);
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', zlib), chunk('IEND', new Uint8Array())];
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  parts.reduce((at, part) => { out.set(part, at); return at + part.length; }, 0);
  return out;
}

// Uv en mètres par face dominante : les veines et les mailles gardent leur taille réelle.
export function boxUv(position, normal, size) {
  const uv = new Float32Array(position.length / 3 * 2);
  // Le fil suit la plus grande dimension de la pièce (vertical sur un pied, en long sur une poutre).
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < position.length; i++) { low[i % 3] = Math.min(low[i % 3], position[i]); high[i % 3] = Math.max(high[i % 3], position[i]); }
  const extent = high.map((v, k) => v - low[k]), grain = extent.indexOf(Math.max(...extent));
  // Grande surface : motif agrandi, sinon sa répétition serrée dessine du moiré.
  const tile = size * Math.min(3, Math.max(1, extent[grain] / 2.5));
  for (let i = 0; i < position.length / 3; i++) {
    const [x, y, z] = [position[i * 3], position[i * 3 + 1], position[i * 3 + 2]];
    const [nx, ny, nz] = [Math.abs(normal[i * 3]), Math.abs(normal[i * 3 + 1]), Math.abs(normal[i * 3 + 2])];
    const [a, b] = ny >= nx && ny >= nz ? [0, 2] : nx >= nz ? [2, 1] : [0, 1];
    const [u, v] = b === grain ? [b, a] : [a, b];
    uv[i * 2] = [x, y, z][u] / tile; uv[i * 2 + 1] = [x, y, z][v] / tile;
  }
  return uv;
}

// Matière probable d'une pièce qui n'en précise pas, d'après son nom puis sa teinte.
const NAMED = [['wood', /bois|wood|holz|madera|legno|madeira|pied|leg|plank|poutre|beam|planche|tronc|log|木|나무/i],
  ['boucle', /boucl|mouton|sheep|wool|laine|teddy/i], ['fabric', /tissu|fabric|cloth|coussin|cushion|pillow|assise|seat|dossier|rideau|curtain|tapis|rug|布/i],
  ['leather', /cuir|leather|leder|cuero|pelle|couro|皮/i], ['stone', /pierre|stone|stein|piedra|pietra|marbre|marble|rock|石/i],
  ['metal', /m[ée]tal|metal|fer|iron|steel|acier|laiton|brass|or\b|gold|chrome|金属|金屬/i], ['ceramic', /c[ée]ramique|ceramic|porcelain|porcelaine|vase|mug|tasse|assiette|plate/i]];

export function guessFinish(part, objectName = '') {
  if (part.emissive && part.emissive !== '#000000') return null;
  if (Number(part.metalness) >= .5) return 'metal';
  const named = NAMED.find(([, pattern]) => pattern.test(part.name ?? ''))?.[0];
  if (named) return named;
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(part.color ?? '');
  const [r, g, b] = match ? match.slice(1).map(v => parseInt(v, 16)) : [204, 204, 204];
  // Brun : rouge > vert > bleu, assez sombre.
  if (r > g && g >= b && r - b > 30 && r < 185) return 'wood';
  const whole = NAMED.find(([, pattern]) => pattern.test(objectName))?.[0];
  return whole ?? 'plaster';
}
