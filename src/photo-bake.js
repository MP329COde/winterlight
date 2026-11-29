// Mode photographique : la caméra est fixe et chaque image est précalculée avant
// d'être diffusée. Une image finale moyenne plusieurs sous-images décalées dans le
// temps (flou de bougé d'un obturateur réel) et d'une fraction de pixel
// (suréchantillonnage, sans crénelage). La boucle se referme par un fondu enchaîné
// pour que la lecture soit continue. Ce module ne dépend ni du DOM ni de WebGL.

export const PHOTO_FORMAT = 1;

// shutter : fraction de l'intervalle entre deux images pendant laquelle
// l'obturateur est ouvert (0,5 = règle des 180° du cinéma).
export const BAKE_PRESETS = {
  draft: { fps: 24, seconds: 4, overlap: 12, samples: 4, megapixels: .9, shutter: .5, quality: .86 },
  standard: { fps: 24, seconds: 6, overlap: 18, samples: 8, megapixels: 2.1, shutter: .5, quality: .9 },
  final: { fps: 30, seconds: 8, overlap: 24, samples: 16, megapixels: 3.7, shutter: .5, quality: .94 }
};

// Le précalcul se fait toujours avec la meilleure géométrie, les meilleures
// textures et ombres : son coût n'est payé qu'une fois. L'anticrénelage temps
// réel est remplacé par le suréchantillonnage et l'adaptation automatique est coupée.
export function photographicSettings(settings) {
  return {
    ...settings,
    treeQuality: 'high', textureQuality: 'high', fireQuality: 'high',
    shadows: true, shadowQuality: 'high', ao: true, antialias: 'off',
    photoDetail: true, automatic: false, particles: Math.max(settings.particles ?? 0, 240)
  };
}

// Réglages sans effet sur l'image : ils ne doivent pas invalider un précalcul.
const NON_VISUAL = new Set([
  'version', 'profile', 'fps', 'scale', 'maxPixels', 'gpuPreference', 'automatic', 'wallpaperPaused', 'theme',
  'language', 'onboarded', 'wallpaperEnabled', 'wallpaperMonitors', 'wallpaperFps', 'wallpaperScale', 'batteryMode',
  'pauseOnFullscreen', 'pauseOnHeat', 'gpuTempLimit', 'cpuTempLimit', 'pauseOnLoad', 'cpuLoadLimit', 'memoryLimit',
  'screensaverMinutes', 'favorites', 'audioMaster', 'audioFire', 'audioWind', 'audioForest', 'look',
  'renderMode', 'bakeQuality'
]);

function fnv1a(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

// Clé stable d'un précalcul : identique pour des réglages visuellement équivalents,
// quel que soit l'ordre des propriétés. Elle ne dépend pas de la définition, ce qui
// permet de réutiliser un précalcul de la CI sur un écran de même proportion.
export function visualSettings(settings) {
  const effective = photographicSettings(settings);
  return Object.fromEntries(Object.keys(effective).filter(key => !NON_VISUAL.has(key)).sort().map(key => [key, effective[key]]));
}

export function bakeKey(settings, preset = 'standard') {
  const visual = Object.entries(visualSettings(settings)).map(([key, value]) => `${key}=${JSON.stringify(value)}`).join(';');
  return `${settings.scene}-${preset}-${fnv1a(`${PHOTO_FORMAT}|${preset}|${visual}`)}`;
}

// Définition du précalcul : respecte la proportion de l'écran, dans le budget de pixels du préréglage.
export function bakeSize(width, height, megapixels) {
  if (!(width > 0 && height > 0 && megapixels > 0)) throw new RangeError('Définition de précalcul invalide.');
  const scale = Math.min(1, Math.sqrt(megapixels * 1e6 / (width * height)));
  const even = value => Math.max(2, Math.round(value * scale / 2) * 2);
  return { width: even(width), height: even(height) };
}

function halton(index, base) {
  let result = 0, fraction = 1 / base;
  for (let i = index; i > 0; i = Math.floor(i / base), fraction /= base) result += fraction * (i % base);
  return result;
}

// Décalages sous-pixel (suite de Halton 2-3), centrés sur le pixel et bien répartis.
export function jitterOffsets(count) {
  return Array.from({ length: count }, (_, i) => [halton(i + 1, 2) - .5, halton(i + 1, 3) - .5]);
}

// Instants des sous-images d'une image : répartis au centre de l'obturateur ouvert.
export function shutterTimes(frame, fps, samples, shutter) {
  return Array.from({ length: samples }, (_, s) => (frame + shutter * ((s + .5) / samples - .5)) / fps);
}

// Contributions d'images brutes à l'image de boucle « index ». On calcule
// frames + overlap images ; les premières images de la boucle fondent la suite de
// la dernière dans le début, ce qui supprime le saut au bouclage.
export function loopBlend(index, frames, overlap) {
  if (!Number.isInteger(index) || index < 0 || index >= frames) throw new RangeError('Image de boucle invalide.');
  if (index >= overlap) return [{ index, weight: 1 }];
  const weight = (index + .5) / overlap;
  return [{ index: frames + index, weight: 1 - weight }, { index, weight }];
}

export function rawFrameCount(preset) {
  const frames = Math.round(preset.fps * preset.seconds);
  return { frames, overlap: Math.min(preset.overlap, frames), total: frames + Math.min(preset.overlap, frames) };
}

const toLinear = new Float32Array(256).map((_, i) => {
  const c = i / 255;
  return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
});

// Table inverse sur 4096 niveaux : précision suffisante pour revenir en sRGB 8 bits.
const LINEAR_STEPS = 4096;
const toSrgb = new Uint8ClampedArray(LINEAR_STEPS + 1).map((_, i) => {
  const c = i / LINEAR_STEPS;
  return Math.round(255 * (c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055));
});

// La moyenne se fait en lumière linéaire, comme sur un capteur, et non sur des valeurs sRGB.
export function accumulate(target, pixels, weight = 1) {
  if (target.length !== pixels.length) throw new RangeError('Tailles d’image différentes.');
  for (let i = 0; i < pixels.length; i += 4) {
    target[i] += toLinear[pixels[i]] * weight;
    target[i + 1] += toLinear[pixels[i + 1]] * weight;
    target[i + 2] += toLinear[pixels[i + 2]] * weight;
    target[i + 3] += pixels[i + 3] / 255 * weight;
  }
  return target;
}

// Revient en sRGB 8 bits ; flipY retourne les lignes lues par WebGL (origine en bas).
export function resolve(target, width, height, totalWeight, flipY = false, out = new Uint8ClampedArray(width * height * 4)) {
  const inverse = 1 / totalWeight;
  for (let y = 0; y < height; y++) {
    const source = (flipY ? height - 1 - y : y) * width * 4, dest = y * width * 4;
    for (let x = 0; x < width * 4; x += 4) {
      const i = source + x, o = dest + x;
      out[o] = toSrgb[Math.min(LINEAR_STEPS, Math.round(target[i] * inverse * LINEAR_STEPS))];
      out[o + 1] = toSrgb[Math.min(LINEAR_STEPS, Math.round(target[i + 1] * inverse * LINEAR_STEPS))];
      out[o + 2] = toSrgb[Math.min(LINEAR_STEPS, Math.round(target[i + 2] * inverse * LINEAR_STEPS))];
      out[o + 3] = Math.round(Math.min(1, target[i + 3] * inverse) * 255);
    }
  }
  return out;
}

export function createManifest({ key, scene, preset, width, height, frames, type, settings }) {
  const spec = BAKE_PRESETS[preset];
  return {
    format: PHOTO_FORMAT, key, scene, preset, width, height, fps: spec.fps, frames,
    samples: spec.samples, shutter: spec.shutter, type, camera: 'fixed', created: new Date().toISOString(),
    files: Array.from({ length: frames }, (_, i) => `frame-${String(i).padStart(4, '0')}.${type === 'image/webp' ? 'webp' : 'jpg'}`),
    settings
  };
}

export function validManifest(manifest) {
  return !!manifest && manifest.format === PHOTO_FORMAT && typeof manifest.key === 'string' &&
    Number.isInteger(manifest.width) && manifest.width > 0 && Number.isInteger(manifest.height) && manifest.height > 0 &&
    Number.isInteger(manifest.frames) && manifest.frames > 0 && manifest.fps > 0 &&
    Array.isArray(manifest.files) && manifest.files.length === manifest.frames;
}

// Un précalcul est réutilisable si sa proportion diffère de moins de 3 % de l'écran
// (le lecteur recadre alors très légèrement, comme un capteur photo).
export function aspectMatches(manifest, width, height, tolerance = .03) {
  return Math.abs(Math.log((manifest.width / manifest.height) / (width / height))) < tolerance;
}
