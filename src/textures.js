import { newGenerators } from './new-textures.js';
import { mineral, pocks } from './material-recipes.js';
import * as THREE from 'three';
import { surfaceDetail, surfaceProfiles } from './surface-detail.js';
import { wallGenerators } from './wall-textures.js';
import { textileGenerators } from './textile-textures.js';
import { floorGeneratorsA } from './floor-textures-a.js';
import { floorGeneratorsB } from './floor-textures-b.js';
import { floorGeneratorsC, wallGeneratorsC } from './season-textures.js';
import { fbm, hash2, mix, registry, smooth, tileNoise, voronoi } from './texture-noise.js';

export { fbm, tileNoise } from './texture-noise.js';

// Textures PBR procédurales : albédo, normales, rugosité et occlusion générées à partir d'un champ
// de hauteur raccordable. Aucune ressource externe n'est nécessaire et tout est libéré
// avec la bibliothèque de la scène.

const WET_KINDS = Object.fromEntries(Object.entries({
  absorbent: 'fabric wool knit curlywool felt plaid velour velvet corduroy boucle carpet braid tartan',
  leather: 'leather',
  wood: 'planks panel wideplanks herringbone paintedboards versailles basketweave wicker shingles cork logwall shiplap beadboard woodpanel burntwood bark',
  stone: 'stone firebrick flagstone slate pebble stonewall brickwall whitebrick masonry concrete concretewall hexagon terracotta roughcast'
}).flatMap(([profile, kinds]) => kinds.split(' ').map(kind => [kind, profile])));
export const textureSizes = { low: 256, medium: 512, high: 1024 };

function makeTexture(data, size, srgb, repeat) {
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 16; // borné par le GPU (capabilities.getMaxAnisotropy)
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  if (repeat) texture.repeat.set(repeat[0], repeat[1]);
  texture.needsUpdate = true;
  // Une fois copiée sur le GPU, la texture abandonne sa référence aux pixels :
  // seul le cache LRU (32 Mio) conserve une copie CPU. Sans cela, une scène en
  // qualité haute garde ~200 Mio de tableaux inutiles dans le tas JavaScript.
  texture.onUpdate = () => {
    texture.image = { width: size, height: size, data: null };
    texture.onUpdate = null;
  };
  return texture;
}

// sample(u, v) -> [r, g, b, height, roughness, metalness?] avec u, v dans [0, 1[.
// La métallicité facultative est rangée dans le canal bleu de la carte de rugosité (convention
// de three.js : rugosité en G, métal en B) ; le même objet sert alors de metalnessMap.
// occlusion : { radius (fraction de la tuile), strength } ; rangée dans le canal rouge, libre, de la carte de
// rugosité (convention de three.js pour aoMap) : aucune texture de plus en mémoire.
export function buildPbr(size, sample, { normalStrength = 2, repeat, occlusion } = {}) {
  const albedo = new Uint8Array(size*size*4);
  const rough = new Uint8Array(size*size*4);
  const normal = new Uint8Array(size*size*4);
  const height = new Float32Array(size*size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const s = sample(x/size, y/size);
    const i = y*size + x;
    albedo[i*4] = Math.max(0, Math.min(255, s[0]*255));
    albedo[i*4+1] = Math.max(0, Math.min(255, s[1]*255));
    albedo[i*4+2] = Math.max(0, Math.min(255, s[2]*255));
    albedo[i*4+3] = 255;
    height[i] = s[3];
    const r = Math.max(0, Math.min(255, s[4]*255));
    rough[i*4] = rough[i*4+1] = rough[i*4+2] = r; rough[i*4+3] = 255;
    if (s.length > 5) rough[i*4+2] = Math.max(0, Math.min(255, s[5]*255));
  }
  const k = normalStrength * size / 256;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const h = (xx, yy) => height[((yy+size)%size)*size + ((xx+size)%size)];
    const dx = (h(x+1, y) - h(x-1, y)) * k, dy = (h(x, y+1) - h(x, y-1)) * k;
    const len = Math.hypot(dx, dy, 1);
    const i = (y*size + x)*4;
    normal[i] = (-dx/len*.5+.5)*255;
    normal[i+1] = (dy/len*.5+.5)*255;
    normal[i+2] = (1/len*.5+.5)*255;
    normal[i+3] = 255;
  }
  if (occlusion) occlude(rough, height, size, occlusion);
  return { albedo, normal, rough, size, repeat, ...(occlusion && { occlusion: true }) };
}

// Creux plus sombres à la lumière ambiante : écart entre la hauteur d'un point et la moyenne de son voisinage.
function occlude(rough, height, size, { radius = .02, strength = 1 }) {
  const r = Math.max(1, Math.round(size * radius));
  // Moyenne glissante raccordable, en deux passes (lignes puis colonnes).
  const blur = (source, step, line) => {
    const out = new Float32Array(source.length);
    for (let l = 0; l < size; l++) {
      const at = i => source[l * line + ((i % size) + size) % size * step];
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += at(i);
      for (let i = 0; i < size; i++) { out[l * line + i * step] = sum / (2*r + 1); sum += at(i + r + 1) - at(i - r); }
    }
    return out;
  };
  const mean = blur(blur(height, 1, size), size, 1);
  for (let i = 0; i < height.length; i++) rough[i*4] = 255 * Math.max(.35, 1 - strength * Math.max(0, mean[i] - height[i]));
}

export function wrapPbr(data) {
  const set = {
    map: makeTexture(data.albedo, data.size, true, data.repeat),
    normalMap: makeTexture(data.normal, data.size, false, data.repeat),
    roughnessMap: makeTexture(data.rough, data.size, false, data.repeat)
  };
  if (data.occlusion) set.aoMap = set.roughnessMap;
  return set;
}

// Cache LRU des pixels générés : évite de recalculer les textures à chaque changement
// de scène, dans la limite de CACHE_LIMIT octets de mémoire CPU.
const cache = new Map();
// 96 Mio : une scène complète en qualité haute (≈ 8 jeux de 12 Mio) reste en cache, un changement
// de profil ne régénère donc plus toutes ses textures.
export const CACHE_LIMIT = 96 * 1024 * 1024;
let cacheBytes = 0;
// Jeux précalculés en arrière-plan (prefetchTextures) : réservés hors LRU jusqu'à leur premier
// usage, pour qu'une scène haute qualité (> CACHE_LIMIT) ne s'évince pas elle-même avant d'être bâtie.
const staged = new Map();
function cached(key, build) {
  if (cache.has(key)) {
    const value = cache.get(key);
    cache.delete(key); cache.set(key, value);
    return value;
  }
  const value = staged.get(key) ?? build();
  staged.delete(key);
  const bytes = value.albedo.byteLength * 3;
  cache.set(key, value); cacheBytes += bytes;
  for (const [oldKey, old] of cache) {
    if (cacheBytes <= CACHE_LIMIT || oldKey === key) break;
    cache.delete(oldKey); cacheBytes -= old.albedo.byteLength * 3;
  }
  return value;
}
export function textureCacheBytes() { return cacheBytes; }
const pbrKey = (kind, size, options) => JSON.stringify([kind, size, options]);

// Génération hors du fil principal : ce module sert aussi de worker (mêmes générateurs, mêmes
// pixels au bit près). Un changement de qualité prépare ainsi ses textures pendant que l'ancienne
// scène reste animée, au lieu de figer l'interface plusieurs secondes (fbm/voronoi en JS).
const inWorker = typeof WorkerGlobalScope !== 'undefined' && typeof self !== 'undefined' && self instanceof WorkerGlobalScope;
if (inWorker) {
  self.onmessage = ({ data: { id, kind, size, options } }) => {
    try {
      const result = kind === 'moon' ? moonPixels(size) : generators[kind](size, options);
      self.postMessage({ id, result }, [result.albedo.buffer, result.normal.buffer, result.rough.buffer]);
    } catch (error) { self.postMessage({ id, error: String(error) }); }
  };
}
let pool = null;
export function canPrefetchTextures() { return !inWorker && typeof Worker !== 'undefined' && pool !== false; }
function workerPool() {
  if (pool) return pool;
  const count = Math.max(1, Math.min(4, (globalThis.navigator?.hardwareConcurrency || 2) - 1));
  const jobs = new Map();
  let next = 0;
  const fail = () => {
    // Worker indisponible (CSP, environnement) : la génération redevient synchrone.
    pool?.workers?.forEach(worker => worker.terminate()); pool = false;
    for (const job of jobs.values()) job.reject(new Error('worker'));
    jobs.clear();
  };
  const workers = Array.from({ length: count }, () => {
    const worker = new Worker(new URL('./texture-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      const job = jobs.get(data.id);
      if (!job) return;
      jobs.delete(data.id);
      if (data.error) job.reject(new Error(data.error)); else job.resolve(data.result);
    };
    worker.onerror = fail;
    return worker;
  });
  pool = { workers, run(request) {
    const id = ++next;
    return new Promise((resolve, reject) => {
      jobs.set(id, { resolve, reject });
      workers[id % workers.length].postMessage({ id, ...request });
    });
  } };
  return pool;
}
// Génère en arrière-plan les jeux PBR demandés ({ kind, size, options }) absents du cache.
// Résolue quand tous sont prêts : leur construction ne coûte plus qu'un enveloppement en textures.
// Canevas (aiguilles, houppiers) : dessinés un par un sur le fil principal entre deux images.
const CANVAS_KINDS = { needles: needleCanvas, crown: crownCanvas };
const pixelKey = (kind, size, options) => kind === 'moon' ? 'moon' + size : pbrKey(kind, size, options);
export async function prefetchTextures(requests) {
  if (!canPrefetchTextures()) return;
  const runner = workerPool(), epoch = stageEpoch;
  const drawing = (async () => {
    for (const { kind, size, options } of requests.filter(request => CANVAS_KINDS[request.kind])) {
      await new Promise(resolve => setTimeout(resolve, 0));
      if (epoch !== stageEpoch) return;
      CANVAS_KINDS[kind](size, options);
    }
  })();
  await Promise.all([drawing, ...requests.filter(request => !CANVAS_KINDS[request.kind]).map(async ({ kind, size, options }) => {
    const key = pixelKey(kind, size, options);
    if (staged.has(key)) return;
    // Déjà en cache : épinglé dans la réserve, sinon la construction pourrait l'évincer avant usage.
    if (cache.has(key)) { const value = cache.get(key); cache.delete(key); cacheBytes -= value.albedo.byteLength * 3; staged.set(key, value); return; }
    const result = await runner.run({ kind, size, options });
    if (epoch === stageEpoch && !cache.has(key)) staged.set(key, result);
  })]);
}
// Jeux préparés mais jamais utilisés (prévision imparfaite, qualité abandonnée) : libérés, et les
// générations encore en cours ne seront pas conservées.
let stageEpoch = 0;
export function releasePrefetched() {
  for (const [key, value] of staged) cached(key, () => value);
  staged.clear(); stageEpoch++;
}
// Demandes d'une bibliothèque transposées à une autre qualité. Une taille explicite égale à celle
// de la bibliothèque la suit (ou son plafond courant de 512 : papier) ; une autre (briques 512/1024
// selon la qualité) est prévue telle quelle et transposée. Les ratés éventuels sont simplement
// générés à la construction, comme avant. Ensuite, chaque qualité visitée a son relevé exact (exact = true).
export function planTextures(requests, fromSize, quality, exact = false) {
  const size = textureSizes[quality] || 512, plan = new Map();
  // Tailles dérivées de la bibliothèque (voir moon, needles, crown).
  const derived = { moon: Math.min(512, size), needles: Math.min(512, size), crown: Math.min(512, size * 2) };
  for (const request of requests) {
    const scaled = Math.round(request.size * size / fromSize);
    const sizes = exact ? [request.size] : derived[request.kind] ? [derived[request.kind]] : request.explicit
      ? (request.size === fromSize ? [size, Math.min(512, size)] : [request.size, Math.max(256, Math.min(1024, scaled))])
      : [size];
    for (const s of sizes) {
      // La taille explicite figure aussi dans les options (donc dans la clé du cache).
      const options = request.explicit ? { ...request.options, size: s } : request.options;
      plan.set(JSON.stringify([request.kind, s, options]), { kind: request.kind, size: s, options });
    }
  }
  return [...plan.values()];
}

// Calepinage du parquet : 14 lames de 11,4 cm sur 1,60 m, deux longueurs inégales par rang de 2,40 m.
// Partagé avec photo-look.js, qui retrouve la lame affichée (teinte et inclinaison propres à chacune).
export const PARQUET = {
  rows: 14,
  offset: [.03, .34, .15, .46, .24, .07, .39, .19, .5, .29, .11, .42, .21, .36],
  split: [.52, .41, .6, .47, .56, .38, .5, .63, .44, .55, .4, .58, .46, .61]
};

const builtIn = {
  ornament(size, { seed = 73 } = {}) {
    return buildPbr(size, (u, v) => {
      const grain = tileNoise(u * 96, v * 96, [96, 96], seed);
      const polish = tileNoise(u * 8, v * 12, [8, 12], seed + 1);
      const shade = .93 + .07 * grain;
      return [shade, shade, shade, grain * .015 + polish * .02, .72 + grain * .23];
    }, { normalStrength: .35 });
  },
  wicker(size) {
    return buildPbr(size, (u, v) => {
      const x = u * 12, y = v * 8, even = (Math.floor(x) + Math.floor(y)) % 2 === 0;
      const warp = Math.sin(Math.PI * (x % 1)), weft = Math.sin(Math.PI * (y % 1));
      const h = Math.max(warp * (even ? 1 : .55), weft * (even ? .55 : 1));
      const fibre = tileNoise(u*128, v*64, [128,64], 37);
      const shade = .42 + .48*h + .1*fibre;
      return [.62*shade,.44*shade,.25*shade,h*.5+fibre*.04,.85];
    }, { normalStrength: 2 });
  },
  // Parquet ou pièce de bois : chaque lame est débitée dans un tronc fictif. Les cernes sont la distance
  // au cœur de l'arbre : lignes droites sur les bords, flammes au centre, jamais deux lames pareilles.
  // `planks: 8` (sols et plafonds, 1,60 m par motif) donne les lames de 11,4 cm de PARQUET ;
  // `planks: 1` est une pièce entière (rondin, poutre, chambranle) : fil continu, sans joint d'about.
  planks(size, { tone = [.42, .27, .16], planks = 4, seed = 1 } = {}) {
    const floor = planks === 8, single = planks === 1, rows = floor ? PARQUET.rows : planks;
    const width = floor ? .114 : single ? .5 : .2, length = 2.4; // mètres
    // Cernes de 9 mm, plus larges si la définition ne permet pas de les tracer proprement.
    const spacing = Math.max(single ? .017 : .009, 5 * rows * width / size);
    const relief = floor ? 1 : 2.4; // plancher poncé et vitrifié, presque plat ; bois brut plus marqué
    const across = Math.min(512, size / 2), long = Math.min(140, size / 4), px = floor ? 1.6 / size : 0;
    return buildPbr(size, (u, v) => {
      const row = Math.min(rows - 1, Math.floor(v * rows)), local = v * rows - row;
      const pu = (u + (floor ? PARQUET.offset[row] : hash2(row, 0, seed))) % 1;
      const split = floor ? PARQUET.split[row] : .5, second = !single && pu > split;
      const at = k => hash2(row * 2 + (second ? 1 : 0), k, seed + 5);
      // Écart aux joints, en mètres.
      const along = second ? Math.min(pu - split, 1 - pu) : Math.min(pu, split - pu);
      const edge = single ? 1 : Math.min(Math.min(local, 1 - local) * width, along * length);
      // Pièce entière : profil symétrique en travers, raccordable autour d'un rondin.
      const x = (single ? .5 - Math.abs(local - .5) : local) * width;
      const wave = fbm(pu * 3, local + row * 7, [3, 64], 3, seed + row) - .5;
      const drift = Math.sin((pu + at(1)) * Math.PI * 2);
      // Un nœud sur quelques lames : les cernes le contournent.
      const knotU = (second ? split : 0) + (.2 + .6 * at(2)) * (second ? 1 - split : single ? 1 : split);
      const knotX = width * (.25 + .5 * at(3)) * (single ? .6 : 1), hasKnot = at(4) > (single ? .1 : .84), knotSize = .5 + .6 * at(11);
      const du = (pu - knotU) * length, dx = x - knotX;
      const near = hasKnot ? Math.exp(-((du / .07) ** 2 + (dx / .02) ** 2)) : 0;
      const knot = hasKnot ? smooth(.0125, .004, Math.hypot(du * .55, dx) / knotSize + .012 * wave) : 0;
      const heart = width * (1.5 * at(5) - .25), depth = .016 + .05 * at(6) + .012 * drift + .03 * wave;
      const ring = (Math.hypot(x - heart + .012 * wave, depth) + .016 * near) / spacing + at(7) * 9, f = ring - Math.floor(ring);
      const late = smooth(.25, .84, f) * (1 - smooth(.88, 1, f)) * (.55 + .45 * hash2(Math.floor(ring), row, seed + 8));
      // Pores : traits d'un à deux centimètres dans le sens du fil, surtout dans le bois tendre.
      const pore = smooth(.62, .9, tileNoise(pu * long, v * across, [long, across], seed + 1)) * (1 - .6 * late);
      const fibre = tileNoise(pu * 22, v * across, [22, across], seed + 2) - .5;
      const figure = fbm(pu * 5, local * 3 + row * 11, [5, 256], 3, seed + 3) - .5;
      // Fentes de séchage longues et fines, sur les pièces entières seulement.
      const check = single ? smooth(.0035, .0008, Math.abs(local - .3 - .4 * at(8) + .05 * wave + .004 * fibre) * width)
        * smooth(.4, .6, fbm(pu * 2, 3, [2, 8], 2, seed + 9)) : 0;
      const value = 1 + (single ? 0 : .3 * (at(9) - .5)), warm = single ? 0 : .09 * (at(10) - .5);
      const shade = .86 * value * (1 - .2 * late - .13 * pore + .12 * fibre + .22 * figure) * (1 - .5 * knot - .1 * near) * (1 - .6 * check);
      // Joint fin, léger chanfrein, vernis usé et encrassé sur l'arête.
      const seam = single ? 1 : smooth(.0004, .0016 + px, edge), rim = single ? 0 : 1 - smooth(.001, .007, edge);
      const c = [tone[0] * (1 + warm), tone[1], tone[2] * (1 - warm * 1.4)].map(t => t * shade * mix(floor ? .45 : .3, 1, seam) * (1 - .1 * rim));
      // La rugosité vit sa propre vie : passages mats, vernis plein ailleurs, pores jamais remplis.
      const worn = fbm(u * 5, v * 4, [5, 4], 4, seed + 12) - .5, scuff = tileNoise(u * 60, v * 200, [60, 200], seed + 13) - .5;
      const height = (floor ? .07 : .1) * seam - .012 * rim + relief * (.006 * late - .008 * pore + .004 * fibre) - (floor ? .002 : .02) * knot - .07 * check;
      return [...c, height, .58 + .34 * worn + .07 * scuff + .13 * pore - .07 * late + .16 * rim + .25 * (1 - seam)];
    }, { normalStrength: 3 });
  },
  // Coffrage de chêne à caissons : un motif = un panneau d'environ 1 m (v = sens du fil des montants).
  // Montants continus le long de v (aucun joint d'about : les lames filent d'un caisson à l'autre),
  // traverses entre les montants, moulure à doucine sur l'arête intérieure du cadre, panneau à
  // plate-bande chanfreinée. Chêne débité sur quartier : fil fin et droit, mailles (rayons
  // médullaires) en courtes lueurs, pores en traits sombres ; vernis satiné (rugosité ≈ 0,7 × finition).
  panel(size, { tone = [.8, .62, .4], seed = 1, stile = .13, rail = .11 } = {}) {
    const moulding = .028, bevel = .075;
    // Fil du chêne : `across` en travers des lames, `along` dans le sens du fil (périodique sur 1).
    const oak = (across, along, id) => {
      const warp = fbm(across * 3 + id * 7, along * 2, [64, 2], 3, seed + 3) - .5;
      // Débit sur quartier : cernes droits, mais d'écart et de force inégaux.
      const x = across * 46 + warp * 5 + id * 13 + 2.2 * fbm(across * 11 + id * 3, 1, [64, 8], 2, seed + 4), year = Math.floor(x), t = x - year;
      const lines = smooth(.2, .8, t) * (1 - smooth(.86, 1, t)) * (.25 + 1.1 * hash2(year, 5, seed + 6));
      const band = fbm(across * 9 + id * 5, along * 3, [64, 3], 3, seed + 5);
      const fleck = smooth(.66, .82, tileNoise(across * 110 + id * 31, along * 14, [256, 14], seed + 7));
      const pore = smooth(.7, .9, tileNoise(across * 420 + id * 17, along * 22, [512, 22], seed + 9));
      const shade = (.9 + .14 * (id - .5)) * (.86 + .2 * band) * (1 - .13 * lines) * (1 + .09 * fleck) * (1 - .14 * pore);
      return { shade, relief: -.012 * pore + .006 * fleck - .004 * lines, rough: .06 * pore - .05 * fleck };
    };
    const groove = (d, w = .004) => 1 - smooth(0, w, d);
    return buildPbr(size, (u, v) => {
      let wood, h, joint = 0;
      const inStile = u < stile || u > 1 - stile;
      const inRail = !inStile && (v < rail || v > 1 - rail);
      if (inStile) {
        // Montant : fil vertical continu, arête extérieure légèrement adoucie.
        const left = u < stile, across = left ? u : 1 - u;
        wood = oak(across, v, hash2(left ? 0 : 1, 0, seed));
        h = .62 - .04 * groove(across, .012);
      } else if (inRail) {
        // Traverse : fil horizontal, assemblée aux montants (joint fin) et à la traverse voisine.
        const top = v > .5, across = top ? 1 - v : v;
        wood = oak(across, u, hash2(top ? 2 : 3, 0, seed));
        h = .62;
        joint = Math.max(groove(Math.abs(u - stile)), groove(Math.abs(u - (1 - stile))), groove(across, .003));
      } else {
        const edge = Math.min(u - stile, 1 - stile - u, v - rail, 1 - rail - v);
        if (edge < moulding) {
          // Doucine : quart-de-rond puis gorge, plongeant du cadre vers le panneau.
          const t = edge / moulding;
          h = .62 - .38 * smooth(.1, .95, t) + .05 * Math.sin(t * Math.PI) - .06 * Math.exp(-Math.pow((t - .62) / .1, 2));
          wood = oak(u, v, hash2(4, 0, seed));
          joint = groove(edge, .0025) * .6;
        } else {
          // Plate-bande : chanfrein doux montant vers la table du panneau, collée de deux lames.
          const t = Math.min(1, (edge - moulding) / bevel);
          h = .18 + .32 * smooth(0, 1, t);
          const board = u < .5 ? 0 : 1;
          wood = oak(u, v, hash2(5 + board, 0, seed));
          joint = groove(edge - moulding, .003) * .8 + groove(Math.abs(u - .5), .0018) * .35;
        }
      }
      const shade = wood.shade * (1 - .7 * joint);
      // Vernis usé là où passent les mains et les chiffons : arêtes du cadre et du panneau éclaircies et
      // mates ; ailleurs, l'épaisseur du film varie lentement.
      const inner = Math.min(u - stile, 1 - stile - u, v - rail, 1 - rail - v), rub = fbm(u * 9, v * 9, [9, 9], 3, seed + 21);
      const arris = Math.max(Math.exp(-(((inner + .004) / .005) ** 2)), .4 * Math.exp(-(((inner - moulding - bevel) / .004) ** 2))) * smooth(.4, .62, rub);
      const film = fbm(u * 4, v * 4, [4, 4], 4, seed + 22) - .5, lit = shade * (1 + .16 * arris);
      return [tone[0] * lit, tone[1] * lit, tone[2] * lit, h + wood.relief - .25 * joint, .66 + wood.rough + .25 * joint + .3 * film + .16 * arris];
    }, { normalStrength: 3 });
  },
  // Maçonnerie de moellons : pierres bombées aux arêtes adoucies, joints de mortier sableux en
  // retrait, teinte propre à chaque pierre (veines, oxydation), piqûres et éclats de surface.
  stone(size, { seed = 3, cells = 6, rows = Math.round(cells * 1.4), bond = false, cleft = false, tone = [.52, .48, .43] } = {}) {
    if (cleft) return cleftPixels(size, seed, tone);
    return buildPbr(size, (u, v) => {
      const warp = fbm(u * 4, v * 4, [4, 4], 3, seed + 7) - .5;
      let cell;
      if (bond) {
        // Appareil en panneresse : briques décalées d'une demi-longueur à chaque rang.
        const y = v * rows, row = Math.floor(y), x = u * cells + (row % 2) * .5 + warp * .04;
        const column = Math.floor(x), fx = x - column, fy = y - row;
        const edge = Math.min(fx, 1 - fx) / rows * cells * .9, edgeY = Math.min(fy, 1 - fy);
        cell = { edge: Math.min(edge * 2.2, edgeY) * .55 + warp * .015, id: hash2(((column % cells) + cells) % cells, row, seed) };
      } else cell = voronoi(u * cells + warp * .35, v * rows + warp * .25, [cells, rows], seed);
      const n = fbm(u * 8, v * 8, [8, 8], 5, seed + 1);
      const detail = fbm(u * 48, v * 48, [48, 48], 4, seed + 4);
      const grit = mineral(u, v, seed + 5);
      const edge = cell.edge;
      const mortar = smooth(.035, .1, edge);
      // Bombé : la pierre monte vite depuis le joint puis s'aplatit au centre.
      const dome = Math.pow(smooth(.03, .42, edge), .55);
      const id = cell.id, id2 = hash2(Math.floor(id * 9973), 1, seed + 11);
      const warmth = id2 - .5;
      const value = .62 + .55 * id + .12 * (n - .5);
      const veins = smooth(.48, .5, Math.abs(fbm(u * 6 + id * 5, v * 2, [6, 2], 4, seed + 13) - .5) + .48) * .18;
      const base = [tone[0] * (value + warmth * .14), tone[1] * value, tone[2] * (value - warmth * .14)];
      const stoneColor = base.map(x => x * (.9 + .12 * detail) * grit.shade * (1 - veins));
      const sand = tileNoise(u * 220, v * 220, [220, 220], seed + 6);
      const mortarColor = [.36, .34, .3].map(x => x * (.78 + .3 * sand) * (.8 + .3 * n));
      const c = stoneColor.map((x, i) => mix(mortarColor[i], x, mortar));
      const height = dome * .75 + detail * .05 + grit.relief * mortar + (1 - mortar) * sand * .04;
      const roughness = mix(.96, .62 + .25 * detail + .12 * grit.pit, mortar);
      return [...c, height, roughness];
    }, { normalStrength: 3.2 });
  },
  // Briques réfractaires d'un foyer (23 × 7,6 cm, joints de 5 mm) : une tuile couvre 1,84 m
  // (8 briques sur 24 rangs) pour que la répétition ne se voie pas sur un fond de 2 m.
  // Rangs légèrement ondulés, joints verticaux décalés au hasard, arêtes émoussées, éclats,
  // fines fissures et teintes chamois à brun brûlé d'une brique à l'autre. La suie est posée
  // par la géométrie (couleurs de sommets) selon la position dans le foyer, pas ici.
  firebrick(size, { seed = 41 } = {}) {
    const columns = 8, rows = 24, tile = 1.84;
    const rowHeight = tile / rows, brickLength = tile / columns;
    return buildPbr(size, (u, v) => {
      // Ondulation des rangs (en fraction de rang) : un maçon ne pose jamais au cordeau parfait.
      const wave = (fbm(u * 3, v * 2, [3, 2], 3, seed) - .5) * .22;
      const y = v * rows + wave, row = ((Math.floor(y) % rows) + rows) % rows, fy = y - Math.floor(y);
      const shift = (row % 2) * .5 + (hash2(row, 7, seed) - .5) * .18;
      const x = u * columns + shift + (fbm(u * 2, v * 6, [2, 6], 2, seed + 3) - .5) * .05;
      const column = ((Math.floor(x) % columns) + columns) % columns, fx = x - Math.floor(x);
      // Distance au joint en mètres, joints d'épaisseur légèrement variable.
      const dx = Math.min(fx, 1 - fx) * brickLength, dy = Math.min(fy, 1 - fy) * rowHeight;
      const id = hash2(column, row, seed), id2 = hash2(column, row, seed + 1);
      const joint = .0022 + .0012 * hash2(column, row, seed + 2) + .0008 * tileNoise(u * 90, v * 90, [90, 90], seed + 4);
      const edge = Math.min(dx, dy);
      const brick = smooth(joint, joint + .0018, edge);
      // Arête émoussée (chanfrein de quelques millimètres) et éclats sur les bords.
      const chip = smooth(.6, .82, tileNoise(u * 70, v * 70, [70, 70], seed + 5)) * (1 - smooth(.004, .014, edge));
      const bevel = smooth(joint, joint + .009, edge) * (1 - chip * .8);
      const n = fbm(u * 10, v * 10, [10, 10], 5, seed + 6);
      const grain = tileNoise(u * 300, v * 300, [300, 300], seed + 7);
      const pores = pocks(u, v, 130, .14, seed + 8);
      // Fissures fines : lignes de bruit ridgé, rares.
      const crackField = Math.abs(fbm(u * 14 + id * 3, v * 14, [14, 14], 4, seed + 9) - .5);
      const crack = (1 - smooth(.0, .012, crackField)) * smooth(.55, .8, id2) * brick;
      // Teinte : chamois clair à brun brûlé, quelques briques plus cuites (presque violacées).
      const fired = id2 > .88 ? .55 : 0;
      const value = .78 + .32 * id + .18 * (n - .5);
      const base = [.62 - fired * .2, .47 - fired * .18, .33 - fired * .08].map(c => c * value);
      // Dépôts de suie en taches et coulures verticales (plus marqués sous chaque joint horizontal).
      const smudge = smooth(.4, .8, fbm(u * 3, v * 14, [3, 14], 5, seed + 10)) * .45 + (1 - fy) * .12;
      const brickColor = base.map(c => c * (1 - smudge) * (.88 + .18 * grain) * (1 - .35 * pores) * (1 - .6 * crack));
      const mortarColor = [.3, .28, .25].map(c => c * (.6 + .5 * grain) * (.75 + .3 * n));
      const c = brickColor.map((x, i) => mix(mortarColor[i], x, brick));
      const height = bevel * (.8 + .06 * (n - .5)) + .05 * grain * brick - .08 * pores * brick - .25 * crack - .3 * chip * brick
        + (1 - brick) * .08 * grain;
      const roughness = mix(.97, .82 + .1 * grain, brick);
      return [...c, height, roughness];
    }, { normalStrength: 2.6 });
  },
  // Papier peint ancien : rayures larges ton sur ton, filet fin, médaillons imprimés légèrement
  // satinés (encre) et fibres du papier. Une tuile couvre douze rayures et huit rangs de motifs.
  wallpaper(size, { tone = [.64, .56, .45], ink = [.74, .6, .4], seed = 9 } = {}) {
    return buildPbr(size, (u, v) => {
      const x = u * 12, stripe = Math.floor(x) % 2, fx = x - Math.floor(x);
      const pin = 1 - smooth(.0, .018, Math.min(fx, 1 - fx));
      const fy = v * 8 - Math.floor(v * 8);
      const cx = fx - .5, cy = (fy - .5) * .75;
      const angle = Math.atan2(cy, cx), r = Math.hypot(cx, cy);
      // Médaillon à quatre lobes et cœur, seulement dans les rayures claires.
      const lobes = .19 + .06 * Math.cos(angle * 4) + .02 * Math.cos(angle * 8);
      const medallion = stripe ? 0 : smooth(.012, -.012, r - lobes) * (1 - .6 * smooth(.075, .055, r)) + smooth(.04, .02, r);
      const motif = Math.min(1, medallion);
      const n = fbm(u * 8, v * 8, [8, 8], 4, seed);
      const fibre = tileNoise(u * 256, v * 256, [256, 256], seed + 1);
      const s = (stripe ? .955 : 1) * (.93 + .07 * n) * (.97 + .03 * fibre) * (1 - .18 * pin);
      const base = tone.map(c => c * s);
      // Impression discrète : l'encre se lit surtout par son léger satiné, pas par un contraste fort.
      const c = base.map((x, i) => mix(x, ink[i] * (.9 + .1 * n), motif * .55));
      return [...c, motif * .07 + fibre * .05 + n * .08 - pin * .06, .82 - motif * .2 + fibre * .05];
    }, { normalStrength: .8 });
  },
  // Enduit chaulé lissé à la taloche : ondulation large, passes d'outil à peine lisibles, grain de sable
  // fin et quelques manques. Aucun bord net : seule la lumière rasante révèle la matière.
  plaster(size, { tone = [.74, .69, .61], seed = 7 } = {}) {
    const grit = Math.floor(Math.min(420, size / 2.4));
    return buildPbr(size, (u, v) => {
      const n = fbm(u * 5, v * 5, [5, 5], 5, seed);
      const bend = (fbm(u * 2, v * 2, [2, 2], 2, seed + 1) - .5) * 1.6;
      const trowel = fbm(u * 3 + bend, v * 11 + bend * 2, [3, 11], 4, seed + 2);
      const other = fbm(u * 10 - bend * 2, v * 4 + bend, [10, 4], 3, seed + 5);
      const stroke = mix(trowel, other, smooth(.42, .58, fbm(u * 3, v * 3, [3, 3], 2, seed + 4)));
      const sand = tileNoise(u * grit, v * grit, [grit, grit], seed + 3);
      const coarse = fbm(u * 60, v * 60, [60, 60], 2, seed + 6);
      const pit = smooth(.8, .92, coarse) * smooth(.5, .7, n);
      const s = .87 + .1 * n + .05 * (stroke - .5) + .035 * (sand - .5) + .04 * (coarse - .5) - .08 * pit;
      return [tone[0] * s, tone[1] * s, tone[2] * s * (1 - .05 * (n - .5)),
        n * .1 + stroke * .11 + sand * .012 + coarse * .035 - pit * .05, .84 + .1 * (sand - .5) - .12 * (stroke - .5) + .05 * n];
    }, { normalStrength: 1.4 });
  },
  // Écorce de résineux : crevasses verticales profondes entre des plaques qui s'écaillent,
  // fibres fines, mousse et lichen discrets au fond des sillons (côté humide).
  bark(size, { seed = 11, tone = [.27, .19, .14] } = {}) {
    return buildPbr(size, (u, v) => {
      const warp = fbm(u * 4, v * 2, [4, 2], 3, seed) * 1.5;
      const ridges = Math.abs(Math.sin((u * 10 + warp) * Math.PI));
      const plates = voronoi(u * 8 + warp * .3, v * 3, [8, 3], seed + 1);
      const detail = fbm(u * 32, v * 32, [32, 32], 3, seed + 3);
      const fibres = tileNoise(u * 24, v * 220, [24, 220], seed + 5);
      const crevasse = 1 - smooth(0, .3, Math.min(ridges, plates.edge * 3));
      const h = Math.pow(ridges, .6) * .55 + smooth(0, .25, plates.edge) * .3 + detail * .12 + fibres * .04 - crevasse * .25;
      const flake = .85 + .3 * plates.id;
      const s = (.42 + .72 * h) * flake * (1 - .45 * crevasse);
      const damp = smooth(.55, .75, fbm(u * 5, v * 5, [5, 5], 4, seed + 8));
      const moss = damp * crevasse * .5, lichen = damp * smooth(.6, .8, detail) * (1 - crevasse) * .25;
      const r = tone[0] * s * (1 - moss) + moss * .1 + lichen * .32;
      const g = tone[1] * s * (1 - moss) + moss * .15 + lichen * .36;
      const b = tone[2] * s * (1 - moss) + moss * .05 + lichen * .3;
      return [r, g, b, h, .86 + .12 * (1 - h) - lichen * .2];
    }, { normalStrength: 5 });
  },
  // Neige : congères douces, rides de vent (sastrugi), croûte granuleuse et grains de givre
  // plus lisses (rugosité basse) qui accrochent la lumière ; les paillettes sont ajoutées en shader.
  snow(size, { seed = 21 } = {}) {
    return buildPbr(size, (u, v) => {
      const drift = fbm(u * 3, v * 3, [3, 3], 5, seed);
      const warp = fbm(u * 5, v * 5, [5, 5], 3, seed + 2);
      const ripples = Math.pow(Math.sin((v * 14 + warp * 3.2 + u * 2) * Math.PI) * .5 + .5, 3) * smooth(.35, .7, drift);
      const crust = fbm(u * 40, v * 40, [40, 40], 3, seed + 3);
      const grains = tileNoise(u * 256, v * 256, [256, 256], seed + 4);
      const frost = smooth(.82, .95, grains);
      const s = .9 + .07 * drift + .03 * crust - .04 * ripples;
      return [.86 * s, .9 * s, .965 * s, drift * .7 + ripples * .12 + crust * .06 + grains * .025, .72 - .2 * frost + .12 * crust];
    }, { normalStrength: 1.4 });
  },
  fabric(size, { tone = [.76, .72, .65], seed = 61, plaid = false } = {}) {
    return buildPbr(size, (u, v) => {
      const frequency = Math.floor(Math.min(80, size / 6) / 2) * 2;
      const warp = .5 + .5 * Math.cos(u * Math.PI * 2 * frequency);
      const weft = .5 + .5 * Math.cos(v * Math.PI * 2 * frequency);
      const fibres = tileNoise(u * 120, v * 120, [120, 120], seed);
      // Armure toile : chaîne et trame passent dessus dessous ; fils d'épaisseur inégale.
      const over = (Math.floor(u * frequency + .5) + Math.floor(v * frequency + .5)) % 2 ? warp : weft;
      const slub = tileNoise(u * frequency, v * 9, [frequency, 9], seed + 1) + tileNoise(u * 9, v * frequency, [9, frequency], seed + 2) - 1;
      const yarn = .84 + .1 * over + .06 * warp * weft + .1 * slub;
      let color = tone;
      if (plaid) {
        const stripeU = (u * 5) % 1, stripeV = (v * 5) % 1;
        const green = stripeU < .18 || stripeV < .18;
        const gold = Math.abs(stripeU - .55) < .025 || Math.abs(stripeV - .55) < .025;
        color = gold ? [.56, .43, .25] : green ? [.055, .13, .085] : [.34, .045, .05];
      }
      const shade = yarn * (.94 + .06 * fibres);
      return [...color.map(value => value * shade), .13 * over + .05 * slub + fibres * .035, .86 + .1 * fibres + .06 * (1 - over)];
    }, { normalStrength: .65 });
  },
  // Tapis noué main : velours de laine (touffes et poils couchés), motifs aux contours irréguliers
  // (chaque nœud porte une seule couleur, les lignes ondulent légèrement), abrash (variations de teinte
  // des bains de laine en bandes), usure discrète au centre. Fréquences fixes : rien ne dépend de la
  // définition de la texture, donc aucun moiré entre profils.
  wool(size, { colors = [[.38, .07, .06], [.62, .48, .26], [.12, .17, .14]], seed = 31 } = {}) {
    const knots = Math.min(512, size / 2); // un nœud de laine : moins d'un centimètre sur un tapis de 4 m
    return buildPbr(size, (u, v) => {
      const wobbleU = (fbm(u * 6, v * 6, [6, 6], 3, seed + 2) - .5) * .005;
      const wobbleV = (fbm(u * 6 + 3.1, v * 6, [6, 6], 3, seed + 3) - .5) * .005;
      const x = u + wobbleU, y = v + wobbleV;
      const ru = Math.abs(x - .5) * 2, rv = Math.abs(y - .5) * 2;
      const band = Math.max(ru, rv);
      const diamond = ru + rv;
      // Bordure : rinceaux en dents de scie, fond semé de petites étoiles à huit branches.
      const border = Math.sin((ru > rv ? y : x) * Math.PI * 36) * .5 + .5;
      const zig = Math.abs(((ru > rv ? y : x) * 18) % 1 - .5) * 2;
      const fx = ((x * 9) % 1) - .5, fy = ((y * 9) % 1) - .5;
      const star = Math.min(Math.abs(fx) + Math.abs(fy) * 2.4, Math.abs(fy) + Math.abs(fx) * 2.4);
      const medallion = Math.sin(diamond * Math.PI * 7) * .5 + .5;
      let c = colors[0];
      if (band > .93) c = colors[2];
      else if (band > .9) c = colors[1];
      else if (band > .78) c = (band - .78) / .12 < zig * .85 + .08 ? colors[1] : colors[2];
      else if (band > .75) c = colors[1];
      else if (band > .735) c = colors[2];
      else if (diamond < .62) c = diamond < .2 ? colors[2] : medallion > .62 ? colors[1] : colors[0];
      else if (diamond < .66) c = colors[1];
      else if (star < .14) c = border > .5 ? colors[1] : colors[2];
      // Velours : touffes rondes (poils dressés) et mèches couchées dans le sens du tissage.
      const tuft = tileNoise(u * knots, v * knots, [knots, knots], seed);
      const strand = tileNoise(u * knots * .5, v * knots, [knots * .5, knots], seed + 7);
      const fibres = fbm(u * 90, v * 70, [90, 70], 3, seed);
      const abrash = .9 + .18 * fbm(u * 2, v * 10, [2, 10], 3, seed + 4);
      const wear = 1 - .14 * smooth(.55, .8, fbm(u * 3, v * 3, [3, 3], 4, seed + 9)) * (1 - band);
      const s = (.71 + .12 * fibres + .18 * tuft + .07 * strand) * abrash * wear;
      return [c[0] * s, c[1] * s, c[2] * s, tuft * .2 + strand * .1 + fibres * .16, .93 + .05 * tuft];
    }, { normalStrength: 1.1 });
  },
  // Tapis ovale tressé : tresses concentriques à chevrons, chaque rang d'une teinte de laine.
  // Coordonnées planes (couvercle d'un disque) : le rayon donne le rang, l'angle la tresse.
  braid(size, { colors = [[.54, .44, .31], [.74, .66, .53], [.22, .28, .23], [.45, .12, .1]], seed = 39 } = {}) {
    return buildPbr(size, (u, v) => {
      const dx = u - .5, dy = v - .5, r = Math.hypot(dx, dy) * 2, a = Math.atan2(dy, dx);
      const rows = 15, t = r * rows, row = Math.floor(t), f = t - row;
      const plait = Math.round(26 + row * 7.5);
      const along = (a / (Math.PI * 2) + .5) * plait + (row % 2) * .5;
      // Chevron : deux brins croisés, renflés au centre de chaque maillon.
      const chevron = Math.abs(((along + Math.abs(f - .5) * 1.4) % 1) - .5) * 2;
      const bump = Math.sin(f * Math.PI) * (.55 + .45 * Math.sin(chevron * Math.PI));
      const pick = hash2(row, 0, seed), c = colors[Math.floor(pick * colors.length) % colors.length];
      const fibres = tileNoise(u * 200, v * 200, [200, 200], seed + 1);
      const s = (.55 + .45 * bump) * (.9 + .1 * fibres) * (.93 + .14 * hash2(row, 3, seed));
      return [c[0] * s, c[1] * s, c[2] * s, bump * .7 + fibres * .05, .94];
    }, { normalStrength: 2.2 });
  },
  // Papier cadeau : motif imprimé (pois, rayures, étoiles ou flocons dorés à chaud) sur un papier
  // froissé par l'emballage (plis nets et fines rides), fibres visibles de près. Les dorures
  // sont métalliques et plus lisses (métallicité dans la carte de rugosité).
  paper(size, { color = [.5, .08, .07], accent = [.85, .7, .4], seed = 41, pattern = 'dots', foil = false } = {}) {
    return buildPbr(size, (u, v) => {
      let motif = 0;
      if (pattern === 'stripes') {
        const s = ((u * 7 + v * 7) % 1);
        motif = smooth(.0, .02, s) * smooth(.22, .2, s) + smooth(.3, .31, s) * smooth(.34, .33, s);
      } else if (pattern === 'stars' || pattern === 'flakes') {
        const row = Math.floor(v * 6), cx = ((u * 6 + (row % 2) * .5) % 1) - .5, cy = (v * 6) % 1 - .5;
        const r = Math.hypot(cx, cy), a = Math.atan2(cy, cx) + hash2(row, Math.floor(u * 6), seed) * 2;
        if (pattern === 'stars') {
          const k = Math.pow(Math.abs(Math.cos(a * 2.5)), 3);
          motif = smooth(.17 * (.42 + .58 * k) + .008, .17 * (.42 + .58 * k) - .008, r);
        } else {
          const arm = Math.pow(Math.abs(Math.cos(a * 3)), 40), branch = Math.pow(Math.abs(Math.cos(a * 3 + (r > .09 ? .9 : 0))), 60);
          motif = Math.max(smooth(.2, .18, r) * smooth(.4, .9, arm), smooth(.15, .13, r) * smooth(.06, .08, r) * smooth(.6, .95, branch), smooth(.035, .02, r));
        }
        const dot = Math.hypot(((u * 12 + .25) % 1) - .5, ((v * 12 + .25) % 1) - .5);
        motif = Math.max(motif, smooth(.07, .05, dot) * .9);
      } else {
        const row = Math.floor(v * 10), cx = ((u * 10 + (row % 2) * .5) % 1) - .5, cy = (v * 10) % 1 - .5;
        motif = smooth(.2, .17, Math.hypot(cx, cy));
      }
      // Papier tendu sur une boîte : marques de pliage fines et droites, ondulation très douce, grain.
      const mark = (t, k) => Math.exp(-((((t + hash2(k, 1, seed) + 1) % 1 - .5) / .0035) ** 2));
      const bow = fbm(u * 2, v * 2, [2, 2], 3, seed + 5) - .5;
      const crease = Math.max(mark(u + bow * .05, 3), mark(v + bow * .06, 4)) * smooth(.45, .65, fbm(u * 4, v * 4, [4, 4], 2, seed + 8));
      const ridge = Math.pow(1 - Math.abs(2 * fbm(u * 5, v * 5, [5, 5], 3, seed + 9) - 1), 14) * smooth(.5, .7, fbm(u * 3, v * 3, [3, 3], 2, seed + 7));
      const wrinkle = fbm(u * 12, v * 12, [12, 12], 3, seed + 6), fibre = tileNoise(u * 200, v * 200, [200, 200], seed);
      const shade = (.95 + .05 * fibre) * (1 - .1 * crease - .05 * ridge);
      const c = color.map((x, i) => mix(x, accent[i], motif) * shade);
      const roughness = mix(.5 + .16 * (wrinkle - .5) + .05 * fibre, foil ? .34 : .44, motif) + .14 * crease + .1 * ridge;
      return [...c, bow * .22 + crease * .045 + ridge * .05 + wrinkle * .035 + fibre * .004 + motif * (foil ? .008 : .002), roughness, foil ? motif * .85 : 0];
    }, { normalStrength: 1.3 });
  }
};
// Revêtements de sol et de mur (floorModel / wallModel) : src/floor-textures-*.js, src/wall-textures.js.
export const generators = registry(textileGenerators({ buildPbr, fbm, tileNoise }),
  wallGenerators, floorGeneratorsA, floorGeneratorsB, floorGeneratorsC, wallGeneratorsC, builtIn, newGenerators);


// Branche de sapin vue de dessus, avec aiguilles : texture alpha pour les cartes de feuillage.
// Moellons de granit assisés (une tuile = 0,9 m) : assises de hauteurs inégales (12 à 26 cm),
// pierres de longueurs variées aux contours irréguliers et coins arrondis, teintes propres à chaque
// pierre (gris, beige, rouille), grain de granit (mica sombre, feldspath clair), arêtes usées et
// écornées ; joints de mortier sableux, plus sombres que la pierre, en retrait. Pixels mis en cache par taille (cache commun,
// génération possible en worker).
function masonryPixels(size, { seed = 91, block = false } = {}) {
  if (block) return blockPixels(size, seed);
  const tile = .9, hash = (a, b, c = 0) => {
    let h = Math.imul(a + 1, 374761393) ^ Math.imul(b + 7, 668265263) ^ Math.imul(seed + c, 2147483647);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  // Assises : hauteurs aléatoires renormalisées pour fermer la tuile.
  const heights = [];
  let total = 0;
  while (total < tile - .14) { const h = .16 + .2 * hash(heights.length, 3); heights.push(h); total += h; }
  const rows = heights.map(h => h / total), starts = [];
  rows.reduce((acc, h) => (starts.push(acc), acc + h), 0);
  // Pierres de chaque assise : longueurs 18 à 50 cm, décalage propre à l'assise.
  const courses = rows.map((h, r) => {
    const cuts = []; let x = 0;
    while (x < tile - .2) { const w = .24 + .4 * hash(r, cuts.length, 5); cuts.push(w); x += w; }
    const widths = cuts.map(w => w / x), begins = [];
    widths.reduce((acc, w) => (begins.push(acc), acc + w), 0);
    return { widths, begins, offset: hash(r, 99, 7) };
  });
  return buildPbr(size, (u, v) => {
    // Contours irréguliers : léger gauchissement du repère.
    const wu = (fbm(u * 7, v * 7, [7, 7], 3, seed + 1) - .5) * .035, wv = (fbm(u * 7 + 4, v * 7, [7, 7], 3, seed + 2) - .5) * .03;
    const uu = u + wu, vv = ((v + wv) % 1 + 1) % 1;
    let r = rows.length - 1;
    for (let i = 0; i < rows.length; i++) if (vv < starts[i] + rows[i]) { r = i; break; }
    const course = courses[r], x = ((uu + course.offset) % 1 + 1) % 1;
    let c = course.widths.length - 1;
    for (let i = 0; i < course.widths.length; i++) if (x < course.begins[i] + course.widths[i]) { c = i; break; }
    // Position dans la pierre (mètres, depuis son centre) et demi-dimensions.
    const hw = course.widths[c] * tile / 2, hh = rows[r] * tile / 2;
    const lx = (x - course.begins[c]) * tile - hw, ly = (vv - starts[r]) * tile - hh;
    const id = hash(r * 31 + c, 11, 13), id2 = hash(r * 31 + c, 17, 19);
    // Joint d'épaisseur variable (6 à 14 mm), coins arrondis (2 à 6 cm) : distance signée au bord.
    const gap = .006 + .006 * id2 + .003 * tileNoise(u * 60, v * 60, [60, 60], seed + 3);
    const radius = .025 + .06 * id;
    const qx = Math.abs(lx) - (hw - gap - radius), qy = Math.abs(ly) - (hh - gap - radius);
    const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
    const inside = -outside;
    const stone = Math.min(1, Math.max(0, inside / .003 + .5));
    const n = fbm(u * 7, v * 7, [7, 7], 4, seed + 4);
    const detail = fbm(u * 40, v * 40, [40, 40], 4, seed + 5);
    const grain = tileNoise(u * 420, v * 420, [420, 420], seed + 6);
    const sand = tileNoise(u * 260, v * 260, [260, 260], seed + 8);
    // Arêtes usées : bord arrondi sur 2–4 cm, éclats là où le bruit le veut.
    const wear = Math.min(1, Math.max(0, inside / (.02 + .02 * id2)));
    const chipNoise = tileNoise(u * 34, v * 34, [34, 34], seed + 9);
    const chip = (chipNoise > .62 ? 1 : 0) * (1 - Math.min(1, inside / .025));
    // Face de la pierre légèrement inclinée et bosselée (taille au têtu).
    const tilt = (lx * (id - .5) + ly * (id2 - .5)) * 1.2;
    const height = stone * (Math.pow(wear, .6) * .45 + tilt + detail * .2 - chip * .25) + (1 - stone) * (-.1 + sand * .05);
    // Teintes : gris froid, beige, brun rouille ; valeur propre à chaque pierre.
    const hue = id2 < .35 ? [.53, .54, .54] : id2 < .6 ? [.6, .56, .49] : id2 < .75 ? [.44, .45, .46] : id2 < .9 ? [.58, .5, .39] : [.5, .4, .33];
    const value = .62 + .6 * id + .18 * (n - .5);
    const flecks = grain < .22 ? .55 : grain > .82 ? 1.22 : 1;
    const worn = 1 + .12 * (1 - wear) + .1 * chip;
    const stoneColor = hue.map(k => k * value * (.88 + .18 * detail) * flecks * worn);
    const mortarColor = [.33, .31, .28].map(k => k * (.7 + .5 * sand) * (.82 + .25 * n));
    const color = stoneColor.map((k, i) => mortarColor[i] + (k - mortarColor[i]) * stone);
    const rough = stone ? .62 + .2 * detail + .1 * (1 - wear) : .95;
    return [...color, height, stone * rough + (1 - stone) * .95];
  }, { normalStrength: 2.2 });
}
// Ardoise clivée : feuillets en terrasses aux bords ébréchés, grain fin et mat, rares veines de rouille.
function cleftPixels(size, seed, tone) {
  return buildPbr(size, (u, v) => {
    const broad = fbm(u * 3, v * 3, [3, 3], 4, seed + 1), wander = (fbm(u * 6, v * 6, [6, 6], 4, seed + 2) - .5) * .3;
    const sheet = fbm((u + wander) * 3, (v + wander) * 5, [3, 5], 5, seed + 3) * 6, level = Math.floor(sheet), f = sheet - level;
    // Chaque feuillet monte d'un coup puis reste presque plat.
    const worn = smooth(.42, .62, fbm(u * 7 + 5, v * 7, [7, 7], 3, seed + 7)), width = .1 + .5 * (1 - worn);
    const rise = smooth(0, width, f), lip = rise * worn * (1 - smooth(.1, .3, f));
    // Stries de clivage, dans le sens des feuillets.
    const ridged = fbm((u + wander * .4) * 9, (v + wander) * 34, [9, 34], 4, seed + 8);
    const grain = fbm(u * 90, v * 60, [90, 60], 3, seed + 4), fine = tileNoise(u * 400, v * 400, [400, 400], seed + 5);
    const rust = smooth(.6, .72, fbm(u * 5 + 2, v * 5, [5, 5], 4, seed + 6)) * .5;
    const shade = (.72 + .5 * broad) * (.86 + .28 * grain) * (.92 + .16 * fine) * (1 + .14 * lip) * (.93 + .14 * hash2(level, 2, seed));
    const height = (level + rise) * .1 + ridged * .16 + grain * .12 + fine * .02 + broad * .2;
    return [tone[0] * shade * (1 + rust * .35), tone[1] * shade, tone[2] * shade * (1 - rust * .4), height, Math.min(1, .8 + .16 * grain + .08 * rust - .06 * lip)];
  }, { normalStrength: 2.4 });
}
// Face d'une seule pierre, sans joint (une tuile = 0,9 m) : teinte neutre que les moellons en relief
// (hearth-stones.js) colorent un par un. Cristaux de tailles mêlées, salissures larges, ressauts
// d'éclatement ; les zones lisses brillent un peu, les creux restent mats.
function blockPixels(size, seed) {
  return buildPbr(size, (u, v) => {
    const broad = fbm(u * 5, v * 5, [5, 5], 4, seed + 1);
    const warp = (fbm(u * 9, v * 9, [9, 9], 3, seed + 2) - .5) * .12;
    const ridge = fbm((u + warp) * 14, (v + warp) * 22, [14, 22], 5, seed + 3);
    const pit = fbm(u * 60, v * 60, [60, 60], 3, seed + 4);
    const crystal = tileNoise(u * 330, v * 330, [330, 330], seed + 5), fine = tileNoise(u * 470, v * 470, [470, 470], seed + 6);
    // Cassures : lignes de crête du bruit, marquées par endroits seulement.
    const crack = (1 - smooth(0, .022, Math.abs(ridge - .5))) * smooth(.5, .62, broad);
    const dark = 1 - .2 * (1 - smooth(.12, .38, crystal)), light = 1 + .1 * smooth(.7, .95, fine);
    // Piqûres groupées : par plages, jamais semées régulièrement sur toute la face.
    const hollow = (1 - smooth(.18, .4, pit)) * smooth(.46, .66, fbm(u * 8 + 6, v * 8, [8, 8], 3, seed + 8));
    const value = .6 * (.68 + .64 * broad) * (.84 + .32 * ridge) * dark * light * (1 - .2 * hollow) * (1 - .22 * crack);
    const warm = (fbm(u * 6 + 3, v * 6, [6, 6], 3, seed + 7) - .5) * .16;
    const height = ridge * .8 + pit * .22 + fine * .035 - hollow * .1 - crack * .05;
    return [value * (1 + warm), value, value * (1 - warm * 1.2), height, Math.min(1, .72 + .3 * hollow + .16 * (broad - .5) + .1 * (1 - fine))];
  }, { normalStrength: 3 });
}
generators.masonry = masonryPixels;

export function needleSpray(size, { snow = false, snowOnly = false, seed = 5, fir = false, species = 'fir', channel = 'color' } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  // Toutes les variantes sont relues (mipmaps de couverture, normales) : un canevas en mémoire CPU
  // évite des relectures GPU très lentes, surtout en rendu logiciel.
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const rand = (() => { let s = seed*9301 + 49297; return () => ((s = (s*9301 + 49297) % 233280) / 233280); })();
  const s = size/256;
  const drawBranch = (x0, y0, angle, length, width, depth) => {
    const x1 = x0 + Math.cos(angle)*length, y1 = y0 + Math.sin(angle)*length;
    ctx.strokeStyle = '#3b2a1c'; ctx.lineWidth = width*s;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    const pine = species === 'pine', cedar = species === 'cedar', spruce = species === 'spruce';
    const needles = Math.floor(length/((pine ? 3 : fir ? 1.7 : 2.2)*s));
    for (let i = 0; i < needles; i++) {
      const t = i/needles, px = x0 + (x1-x0)*t, py = y0 + (y1-y0)*t;
      for (const side of [-1, 1]) {
        const a = angle + side*(pine ? .28 + rand() * .5 : cedar ? .6 + rand() * .25 : fir ? 1.05 + rand()*.3 : .75 + rand()*.35) - .25*side*t;
        const l = (pine ? 21 + rand() * 18 : cedar ? 5 + rand() * 4 : spruce ? 9 + rand() * 7 : fir ? 7 + rand()*4 : 9 + rand()*6)*s*(1 - t*.35);
        let r, g, b;
        if (fir) {
          // Sapin de Nordmann : vert profond lustré, pousses de l'année plus claires en bout.
          const fresh = Math.max(0, (t - .7)/.3) * (depth === 0 ? 1 : .5);
          const shade = rand();
          r = 14 + shade*16 + fresh*30; g = 48 + shade*38 + fresh*55; b = 30 + shade*20 + fresh*18;
          if (rand() < .12) { r += 40; g += 50; b += 45; } // revers argenté entrevu
        } else { g = 70 + rand()*55; r = 22 + rand()*25; b = 30 + rand()*30; }
        if (spruce) { r += 19; g += 14; b += 25; }
        if (pine) { r += 12; g += 12; b -= 5; }
        ctx.strokeStyle = `rgb(${r|0},${g|0},${b|0})`; ctx.lineWidth = (pine ? .8 : cedar ? 1 : fir ? 1.4 : 1.3)*s;
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + Math.cos(a)*l, py + Math.sin(a)*l); ctx.stroke();
        if (fir) {
          ctx.strokeStyle = `rgba(171,194,142,${spruce ? .32 : .18})`; ctx.lineWidth = .35*s;
          ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + Math.cos(a)*l*.92, py + Math.sin(a)*l*.92); ctx.stroke();
        }
      }
    }
    const forks = pine ? 4 : cedar ? 8 : fir ? 7 : 5;
    if (depth > 0) for (let i = 1; i < forks; i++) {
      const t = i/forks, px = x0 + (x1-x0)*t, py = y0 + (y1-y0)*t;
      for (const side of [-1, 1]) drawBranch(px, py, angle + side*(.55 + rand()*.25), length*(.42 - t*.22), width*.6, depth - 1);
    }
  };
  ctx.lineCap = 'round';
  drawBranch(size*.5, size*.98, -Math.PI/2, size*.92, 3, fir ? 1 : 2);
  if (snow) {
    // Mode neige seule : la neige est découpée par la silhouette des aiguilles puis
    // superposée à une carte de feuillage, pour un dépôt posé sur le dessus des branches.
    // Dépôt en grumeaux : bruit à deux échelles seuillé, posé sur les aiguilles seulement (plus de
    // pois réguliers), plus épais vers les pointes (haut de la carte). Le masque remplace le feuillage.
    const cellHash = (ix, iy) => { const h = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453; return h - Math.floor(h); };
    const valueNoise = (x, y) => {
      const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
      const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
      const top = cellHash(ix, iy) + (cellHash(ix + 1, iy) - cellHash(ix, iy)) * u;
      const bottom = cellHash(ix, iy + 1) + (cellHash(ix + 1, iy + 1) - cellHash(ix, iy + 1)) * u;
      return top + (bottom - top) * v;
    };
    const mask = ctx.getImageData(0, 0, size, size), md = mask.data;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      if (md[i + 3] === 0) continue;
      const clump = valueNoise(x / (size * .09), y / (size * .09)) * .62 + valueNoise(x / (size * .03), y / (size * .03)) * .38;
      const tip = Math.max(0, 1 - y / (size * .75));
      const cover = Math.min(1, Math.max(0, (clump + tip * .14 - .5) / .16));
      md[i] = 246; md[i + 1] = 250; md[i + 2] = 255; md[i + 3] = md[i + 3] * cover;
    }
    ctx.putImageData(mask, 0, 0);
    if (snowOnly) {
      // Conserver uniquement les pixels enneigés (luminance élevée).
      const image = ctx.getImageData(0, 0, size, size);
      const d = image.data;
      for (let i = 0; i < d.length; i += 4) {
        const l = (d[i] + d[i+1] + d[i+2]) / 3;
        d[i+3] = d[i+3] * Math.max(0, Math.min(1, (l - 120) / 80));
      }
      ctx.putImageData(image, 0, 0);
    }
  }
  if (channel !== 'color') {
    const image = ctx.getImageData(0, 0, size, size), source = new Uint8ClampedArray(image.data);
    const height = (x, y) => {
      const i = (Math.max(0, Math.min(size - 1, y)) * size + Math.max(0, Math.min(size - 1, x))) * 4;
      return source[i + 3] / 255 * (.4 + source[i + 1] / 425);
    };
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      if (channel === 'normal') {
        const dx = height(x + 1, y) - height(x - 1, y), dy = height(x, y + 1) - height(x, y - 1);
        const length = Math.hypot(dx, dy, 1);
        image.data[i] = ( .5 - dx / length * .5) * 255;
        image.data[i + 1] = (.5 + dy / length * .5) * 255;
        image.data[i + 2] = (.5 + .5 / length) * 255;
      } else {
        const roughness = 155 + (1 - source[i + 1] / 255) * 70;
        image.data[i] = image.data[i + 1] = image.data[i + 2] = roughness;
      }
      image.data[i + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
  }
  const texture = new THREE.CanvasTexture(canvas);
  if (channel === 'color') texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

// Masse de ramure d'un conifère vu de côté, pour les plans croisés qui forment la couronne
// des arbres du paysage. u couvre toute la largeur de la couronne (la géométrie donne le cône),
// v va du bas (0) à la cime (1). Étages de branches retombantes, cœur sombre et dense,
// pointes déchiquetées sur les bords, neige posée sur le dessus de chaque étage.
export function crownMass(size, { species = 'spruce', seed = 3, snow = true } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let state = seed * 9301 + 49297;
  const rand = () => ((state = (state * 9301 + 49297) % 233280) / 233280);
  const s = size / 512;
  const pine = species === 'pine', cedar = species === 'cedar';
  const tiers = pine ? 9 : cedar ? 11 : 15;
  const palette = species === 'spruce' ? [[22, 40, 38], [44, 70, 62]] : pine ? [[30, 44, 24], [62, 80, 42]] : [[18, 38, 26], [42, 72, 46]];
  ctx.lineCap = 'round';
  // Cœur : la ramure intérieure, sombre et presque opaque, masque le tronc. Des masses
  // irrégulières par étage (et non un rectangle) évitent tout bord rectiligne à travers alphaTest.
  for (let i = 0; i < 160; i++) {
    const y = size * (.06 + .88 * rand()), half = size * (.08 + .22 * rand());
    const x = size / 2 + (rand() - .5) * size * .25;
    const g = ctx.createRadialGradient(x, y, 0, x, y, half);
    g.addColorStop(0, 'rgba(9,18,15,.95)'); g.addColorStop(.7, 'rgba(10,20,16,.7)'); g.addColorStop(1, 'rgba(10,20,16,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, half, half * .45, 0, 0, Math.PI * 2); ctx.fill();
  }
  const deposits = [];
  for (let k = tiers - 1; k >= 0; k--) {
    // Étages dessinés du haut vers le bas : chaque étage inférieur recouvre le précédent.
    // Marge en bas et en haut : les branches basses retombent sans être coupées par le bord.
    const y = size * (.94 - .88 * (k + .5 + (rand() - .5) * .35) / tiers);
    for (const side of [-1, 1]) {
      const branches = 3 + Math.floor(rand() * 2);
      for (let b = 0; b < branches; b++) {
        const y0 = y + (rand() - .5) * size / tiers * .6;
        const reach = size * (.42 + rand() * .1), droop = size / tiers * (cedar ? 1.1 : .7) * (.6 + rand() * .6);
        const x0 = size / 2;
        // Axe de la branche : part à l'horizontale puis retombe vers la pointe.
        const point = t => [x0 + side * reach * t, y0 + droop * t * t - (pine ? size / tiers * .4 * t : 0)];
        const needles = Math.floor(70 * s * (pine ? .6 : 1));
        for (let i = 0; i < needles; i++) {
          const t = Math.pow(rand(), .75), [px, py] = point(t);
          const length = (pine ? 26 : cedar ? 14 : 18) * s * (1 - t * .35) * (.6 + rand() * .7);
          const angle = (rand() - .5) * 2.6 + (side > 0 ? 0 : Math.PI) + .5;
          const shade = rand() * (.4 + .6 * t), [a, c] = palette;
          ctx.strokeStyle = `rgb(${a[0] + (c[0] - a[0]) * shade | 0},${a[1] + (c[1] - a[1]) * shade | 0},${a[2] + (c[2] - a[2]) * shade | 0})`;
          ctx.lineWidth = (pine ? 1.2 : 2.4) * s;
          ctx.beginPath(); ctx.moveTo(px, py);
          ctx.lineTo(px + Math.cos(angle) * length, py + Math.abs(Math.sin(angle)) * length * .55); ctx.stroke();
        }
        // Neige : un bourrelet irrégulier le long du dessus de la branche, absent par endroits.
        if (snow && rand() < .8) {
          const from = .1 + rand() * .25, to = Math.min(.95, from + .35 + rand() * .45);
          deposits.push({ point, from, to, width: (4.5 + rand() * 7) * s * (k < 3 ? .65 : 1) });
        }
      }
    }
  }
  if (snow) {
    // Coussins de neige posés sur le dessus des branches, découpés par la ramure.
    ctx.globalCompositeOperation = 'source-atop';
    for (const { point, from, to, width } of deposits) {
      for (let t = from; t < to; t += .025) {
        const [x0, y0] = point(t), [x1, y1] = point(t + .03);
        const w = width * (.45 + .55 * Math.sin(Math.PI * (t - from) / (to - from))) * (.7 + rand() * .5);
        const light = 205 + rand() * 40 | 0;
        ctx.strokeStyle = `rgba(${light - 8},${light - 2},${Math.min(255, light + 10)},${.75 + rand() * .2})`;
        ctx.lineWidth = w;
        ctx.beginPath(); ctx.moveTo(x0, y0 - w * .45); ctx.lineTo(x1, y1 - w * .45); ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }
  return canvas;
}

// Mipmaps qui préservent la couverture alpha (Castaño) : une moyenne classique fait passer
// l'alpha des aiguilles sous le seuil d'alphaTest à distance, si bien que les branches
// s'amincissent, scintillent puis disparaissent. Chaque niveau est réduit puis son alpha est
// remis à l'échelle pour couvrir la même fraction de pixels que l'image d'origine.
export function coverageScale(alpha, threshold, target) {
  const covered = scale => { let n = 0; for (let i = 3; i < alpha.length; i += 4) if (alpha[i] * scale >= threshold) n++; return n / (alpha.length / 4); };
  let low = .25, high = 16;
  for (let step = 0; step < 14; step++) {
    const mid = (low + high) / 2;
    if (covered(mid) < target) low = mid; else high = mid;
  }
  return high; // plus petite échelle testée qui atteint la couverture visée
}
export function coverageMipmaps(canvas, threshold = .36) {
  const levels = [canvas];
  const base = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  let target = 0;
  for (let i = 3; i < base.length; i += 4) if (base[i] >= threshold * 255) target++;
  target /= base.length / 4;
  for (let size = canvas.width >> 1, previous = canvas; size >= 1; size >>= 1) {
    const level = document.createElement('canvas');
    level.width = level.height = size;
    const ctx = level.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(previous, 0, 0, size, size);
    const image = ctx.getImageData(0, 0, size, size), data = image.data;
    if (target > 0) {
      const scale = coverageScale(data, threshold * 255, target);
      for (let i = 3; i < data.length; i += 4) data[i] = Math.min(255, data[i] * scale);
      ctx.putImageData(image, 0, 0);
    }
    levels.push(level); previous = level;
  }
  return levels;
}

// Disque lunaire : mers sombres et cratères.
export function moonTexture(size) { return wrapPbr(cached('moon' + size, () => moonPixels(size))).map; }
function moonPixels(size) {
  const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t*t*(3 - 2*t); };
  // Mers approximatives vues depuis la Terre : [cx, cy, rx, ry, intensité] dans le disque (-1..1), y vers le bas.
  const seas = [
    [-.52, -.08, .34, .46, .95], // Oceanus Procellarum
    [-.36, -.42, .16, .14, 1],   // Imbrium
    [.17, -.36, .11, .1, .9],    // Serenitatis
    [.42, -.13, .17, .2, .95],   // Tranquillitatis
    [.62, -.3, .075, .09, .75],  // Crisium
    [.5, .2, .13, .12, .8],      // Fecunditatis
    [-.34, .36, .14, .12, .85],  // Nubium
    [.3, .42, .07, .06, .7],     // Nectaris
    [0, -.84, .6, .06, .6]       // Frigoris (bord nord)
  ];
  // Cratères : [échelle (cellules par côté), densité, graine], du grand au petit (loi de puissance).
  const layers = [[9, .55, 4], [20, .5, 9], [44, .42, 17], [96, .35, 31]];
  // Contribution d'un cratère (bol sombre, rebord clair) pour une grille d'échelle s.
  const crater = (u, v, s, density, seed) => {
    const x = u*s, y = v*s, xi = Math.floor(x), yi = Math.floor(y);
    let delta = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = xi + i, cy = yi + j;
      const wx = ((cx % s) + s) % s, wy = ((cy % s) + s) % s;
      if (hash2(wx, wy, seed) > density) continue;
      const ox = cx + .5 + (hash2(wx, wy, seed + 1) - .5)*.6, oy = cy + .5 + (hash2(wx, wy, seed + 2) - .5)*.6;
      const rad = .06 + .3*Math.pow(hash2(wx, wy, seed + 3), 3);
      const d = Math.hypot(x - ox, y - oy) / rad;
      if (d < 1.5) delta += (.12*Math.exp(-Math.pow((d - 1)*5, 2))) - (d < 1 ? .14*(1 - d*d) : 0);
    }
    return delta;
  };
  return buildPbr(size, (u, v) => {
    const x = u*2 - 1, y = v*2 - 1, r = Math.hypot(x, y);
    let maria = 0;
    for (const [cx, cy, rx, ry, k] of seas) {
      const dx = (x - cx) / rx, dy = (y - cy) / ry;
      const d = Math.sqrt(dx*dx + dy*dy) + .35*(fbm(u*4 + cx*3, v*4 + cy*3, [4, 4], 4, 77) - .5);
      maria = Math.max(maria, k*ss(1.1, .8, d));
    }
    maria *= .85 + .3*fbm(u*12, v*12, [12, 12], 3, 78);
    const highland = .8 + .07*fbm(u*16, v*16, [16, 16], 4, 79);
    let c = 0;
    for (const [s, density, seed] of layers) c += crater(u, v, s, density, seed);
    // Rayons clairs : Tycho (bas) et Copernic (haut-gauche), atténués sur les mers.
    const rays = (px, py, strength) => {
      const dx = x - px, dy = y - py, d = Math.hypot(dx, dy);
      return strength*Math.exp(-d*3)*(.5 + .5*Math.sin(Math.atan2(dy, dx)*29));
    };
    const streaks = (rays(.02, .52, .07) + rays(-.12, -.2, .05)) * (1 - .7*maria);
    let s = highland * (1 - .55*maria) + .12*c + streaks;
    s *= .9 + .1*Math.sqrt(Math.max(0, 1 - r*r)); // assombrissement léger au limbe
    return [s, s*.975, s*.9, .5 + c, .92];
  });
}

const NEUTRAL = .8;
const canvases = new Map();
// Aiguilles et masses de houppier : dessinées au canevas 2D (fil principal), mises en cache.
function needleCanvas(size, options) {
  const key = JSON.stringify([size, options]);
  if (!canvases.has(key)) {
    const color = !options.channel || options.channel === 'color';
    const generated = needleSpray(size, options);
    canvases.set(key, { image: generated.image, mipmaps: color ? coverageMipmaps(generated.image) : null }); generated.dispose();
    if (canvases.size > 32) canvases.delete(canvases.keys().next().value);
  }
  return canvases.get(key);
}
function crownCanvas(size, options) {
  const key = JSON.stringify(['crown', size, options]);
  if (!canvases.has(key)) {
    const image = crownMass(size, options);
    canvases.set(key, { image, mipmaps: coverageMipmaps(image, .5) });
    if (canvases.size > 32) canvases.delete(canvases.keys().next().value);
  }
  return canvases.get(key);
}

export class TextureLibrary {
  constructor(quality = 'medium', { onLoad, onError } = {}) {
    this.size = textureSizes[quality] || 512;
    this.quality = quality;
    this.items = new Set();
    this.pending = new Set();
    // Jeux PBR demandés (sans doublon) : permettent de préparer la même scène à une autre qualité.
    this.requests = [];
    this.requested = new Set();
    this.building = new Map();
    this.onLoad = onLoad;
    this.onError = onError;
  }
  track(texture) { this.items.add(texture); return texture; }
  record(kind, size, options, explicit = false) {
    const key = JSON.stringify([kind, size, options]);
    if (this.requested.has(key)) return;
    this.requested.add(key);
    this.requests.push({ kind, size, options, explicit });
  }
  // La teinte (`tone`) n'est pas cuite dans la texture : elle est rendue par `color`,
  // ce qui permet de partager une seule texture neutre entre toutes les variantes.
  pbr(kind, options = {}, repeat = [1, 1]) {
    const size = options.size || this.size;
    const { tone, ...shape } = options;
    const neutral = tone ? { ...shape, tone: [NEUTRAL, NEUTRAL, NEUTRAL] } : shape;
    const key = pbrKey(kind, size, neutral);
    this.record(kind, size, neutral, !!options.size);
    // Mémoire de la construction en cours : une scène haute qualité dépasse le cache LRU, qui
    // évinçait un jeu entre deux demandes (écorce par essence…) et le faisait régénérer.
    if (!this.building.size) setTimeout(() => this.building.clear(), 0);
    if (!this.building.has(key)) this.building.set(key, cached(key, () => generators[kind](size, neutral)));
    const set = wrapPbr(this.building.get(key));
    if (this.quality === 'low') delete set.aoMap;
    // Réaction à la pluie propre à la matière (wetness.js).
    if (WET_KINDS[kind]) set.map.userData.wet = WET_KINDS[kind];
    for (const texture of Object.values(set)) { texture.repeat.set(repeat[0], repeat[1]); this.track(texture); }
    // Détail de surface (micro-relief, variation macro, anti-répétition) hors qualité basse :
    // ces crochets sont recopiés dans le matériau par `{ ...set }`.
    if (this.quality !== 'low' && surfaceProfiles[kind]) Object.assign(set, surfaceDetail(surfaceProfiles[kind]));
    if (tone) set.color = new THREE.Color().setRGB(...tone.map(v => Math.min(1, v / NEUTRAL)), THREE.SRGBColorSpace);
    return set;
  }
  needles(options = {}) {
    const size = Math.min(512, this.size);
    const color = !options.channel || options.channel === 'color';
    this.record('needles', size, options);
    const { image, mipmaps } = needleCanvas(size, options);
    const texture = new THREE.CanvasTexture(image);
    if (mipmaps) { texture.mipmaps = mipmaps; texture.generateMipmaps = false; }
    if (color) texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 16;
    return this.track(texture);
  }
  conifers() {
    return this.photoAtlas('coniferMap', new URL('./assets/conifers.webp', import.meta.url), 'Impossible de charger les modèles de sapins.');
  }
  hearths() {
    return this.photoAtlas('hearthMap', new URL('./assets/hearths.webp', import.meta.url), 'Impossible de charger les modèles de cheminées.');
  }
  photoAtlas(key, url, message) {
    if (!this[key]) {
      let settle;
      const loading = new Promise(resolve => { settle = resolve; });
      this.pending.add(loading);
      loading.then(() => this.pending.delete(loading));
      const map = new THREE.TextureLoader().load(url.href, () => {
        settle();
        if (this.items.has(map)) this.onLoad?.();
      }, undefined, () => {
        settle();
        if (this.items.has(map)) this.onError?.(message);
      });
      map.colorSpace = THREE.SRGBColorSpace;
      this[key] = this.track(map);
    }
    return this[key];
  }
  crown(options = {}) {
    const size = Math.min(512, this.size * 2);
    this.record('crown', size, options);
    const { image, mipmaps } = crownCanvas(size, options);
    const texture = new THREE.CanvasTexture(image);
    texture.mipmaps = mipmaps; texture.generateMipmaps = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 16;
    return this.track(texture);
  }
  moon() { const size = Math.min(512, this.size); this.record('moon', size, null); return this.track(moonTexture(size)); }
  // Résolue quand toutes les photos de référence sont chargées (ou en échec) : un précalcul
  // ne doit jamais figer une image dont les textures manquent encore.
  async ready() { while (this.pending.size) await Promise.all([...this.pending]); }
  dispose() { this.items.forEach(texture => texture.dispose()); this.items.clear(); }
}
