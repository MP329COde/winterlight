import { BASE_WINDOW_DEFAULTS } from './window-catalog.js';
import { GARLAND_DEFAULTS } from './garland-style.js';
import { EFFECT_DEFAULTS } from './render-effects.js';
import { WEATHER_DEFAULTS } from './weather.js';
// Mode photographique : la caméra est fixe et chaque image est précalculée AU BUILD
// (tools/bake.mjs, CI) puis livrée avec l'application sous forme de vidéo en boucle.
// Une image finale moyenne plusieurs sous-images décalées dans le temps (flou de
// bougé d'un obturateur réel) et d'une fraction de pixel (suréchantillonnage, sans
// crénelage). La boucle se referme par un fondu enchaîné pour que la lecture soit
// continue. Ce module ne dépend ni du DOM ni de WebGL.

// 2 : boucle vidéo H.264 (mp4) + affiche WebP, au lieu d'une suite d'images.
export const PHOTO_FORMAT = 2;
export const CATALOG_FORMAT = 1;
export const INDEX_FORMAT = 2;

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
  'screensaverMinutes', 'favorites', 'audioMaster', 'audioFire', 'audioWind', 'audioForest', 'audioWater', 'look',
  'renderMode', 'bakeQuality',
  // La boucle montre toujours une tasse fumante ; le cycle de refroidissement ne vaut qu'en temps réel.
  'cocoaSteam', 'candleBurn', 'uiMode', 'updateFrequency', 'updateAutoInstall', 'updateChannel',
  'screensaverClock', 'screensaverScene', 'screensaverDrift',
  // Adaptation à la machine (src/machine-plan.js).
  'priority', 'adaptAo', 'adaptScale', 'adaptSnow', 'adaptFps', 'adaptMinScale',
  // Style des étiquettes : dessiné par-dessus la boucle (aucune étiquette dans les boucles livrées).
  'giftTagStyle',
  // Confort, sons et moments rares : dessinés ou joués à côté de la boucle.
  'pinPreview', 'dayCycle', 'sceneFade', 'soundSource', 'musicTrack', 'audioMusic', 'audioClock',
  'momentSleigh', 'momentDeer', 'momentStar', 'momentFrequency', 'globalShortcuts', 'shortcutPause', 'shortcutNext', 'shortcutMute'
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
  // Éclairage d'origine : absent de la clé, les boucles livrées avant le studio de lumière restent valables.
  // Météo, guirlandes et effets de rendu : de même, une valeur par défaut reste absente de la clé.
  const added = { ...WEATHER_DEFAULTS, ...GARLAND_DEFAULTS, ...EFFECT_DEFAULTS, ...BASE_WINDOW_DEFAULTS, treeDecor: 'model', treeDesign: null, lightProgram: null };
  const plain = key => ((key === 'lightRig' || key === 'sceneCustom') && !Object.keys(effective[key] ?? {}).length) || (key === 'treeLights' && effective[key] !== false) ||
    (Object.hasOwn(added, key) && JSON.stringify(effective[key]) === JSON.stringify(added[key]));
  return Object.fromEntries(Object.keys(effective).filter(key => !NON_VISUAL.has(key) && !plain(key)).sort().map(key => [key, effective[key]]));
}

// Réglages que le moteur dessine PAR-DESSUS la boucle (étiquettes de cadeaux, photo du cadre) : ils ne
// changent pas la boucle choisie, qui reste identique au catalogue. Voir Engine.renderPersonalOverlay.
export const OVERLAY_DEFAULTS = { giftName: '', giftTagStyle: 'classic', framePhoto: '', framePhotoZoom: 1, framePhotoX: 0, framePhotoY: 0 };
export const withoutOverlay = settings => ({ ...settings, ...OVERLAY_DEFAULTS });
export const hasOverlay = settings => Object.entries(OVERLAY_DEFAULTS).some(([key, value]) => (settings?.[key] ?? value) !== value);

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

// Clé visuelle : identifie l'image produite, indépendamment du préréglage et de la définition.
// Elle sert à retrouver, dans l'application, la boucle livrée qui correspond aux réglages.
export function visualKey(settings) {
  const visual = Object.entries(visualSettings(settings)).map(([key, value]) => `${key}=${JSON.stringify(value)}`).join(';');
  return `${settings.scene}-${fnv1a(`${PHOTO_FORMAT}|${visual}`)}`;
}

const SAFE_FILE = /^[\w.-]+$/;

export function createManifest({ key, variant, scene, preset, width, height, frames, settings, codeHash = null,
  contentHash = null, video = 'loop.mp4', poster = 'poster.webp', bytes = null }) {
  const spec = BAKE_PRESETS[preset];
  if (!spec) throw new RangeError(`Préréglage de précalcul inconnu : ${preset}`);
  return {
    format: PHOTO_FORMAT, key, variant: variant ?? null, scene, preset, width, height, fps: spec.fps, frames,
    duration: frames / spec.fps, samples: spec.samples, shutter: spec.shutter, camera: 'fixed',
    video, codec: 'avc1', poster, bytes, codeHash, contentHash, created: new Date().toISOString(), settings
  };
}

export function validManifest(manifest) {
  return !!manifest && manifest.format === PHOTO_FORMAT && typeof manifest.key === 'string' &&
    Number.isInteger(manifest.width) && manifest.width > 0 && Number.isInteger(manifest.height) && manifest.height > 0 &&
    Number.isInteger(manifest.frames) && manifest.frames > 0 && manifest.fps > 0 &&
    typeof manifest.video === 'string' && SAFE_FILE.test(manifest.video) && /\.mp4$/.test(manifest.video) &&
    (manifest.poster === null || (typeof manifest.poster === 'string' && SAFE_FILE.test(manifest.poster)));
}

// Une boucle est à jour si le code de rendu (codeHash) et le contenu propre à sa variante
// (contentHash : scène, sapins, composants, modèles ; null s'il n'y en a aucun) sont inchangés.
// Manifeste ancien sans contentHash : à jour seulement si la variante n'a aucune dépendance de contenu.
export function bakeFresh(manifest, { codeHash, contentHash = null }) {
  if (!manifest || manifest.codeHash !== codeHash) return false;
  return (manifest.contentHash ?? null) === (contentHash ?? null);
}

// Empreinte des données d'une scène : une scène retouchée périme la boucle rendue sur la machine.
export const sceneStamp = data => fnv1a(JSON.stringify(data ?? null));

// Boucle rendue dans l'application (src/studio/local-bake.js) : à jour si le moteur (codeHash) et la
// scène (sceneHash) n'ont pas changé. Empreinte du moteur inconnue : la boucle est conservée.
export function localLoopFresh(manifest, { codeHash = null, scene = null } = {}) {
  if (!codeHash) return true;
  return manifest?.codeHash === codeHash && manifest.sceneHash === sceneStamp(scene);
}

// Catalogue des boucles précalculées au build (content/bake-catalog.json) :
// { format: 1, preset, size: "LxH", variants: [{ id, scene, label?, settings }] }.
// validate est validateSettings (injecté pour garder ce module sans dépendance).
export function parseCatalog(catalog, validate, scenes) {
  if (!catalog || catalog.format !== CATALOG_FORMAT) throw new Error('Catalogue de précalcul : format inconnu.');
  if (!BAKE_PRESETS[catalog.preset]) throw new Error(`Catalogue de précalcul : préréglage inconnu « ${catalog.preset} ».`);
  const [width, height] = String(catalog.size).split('x').map(Number);
  if (!(Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0)) throw new Error(`Catalogue de précalcul : définition invalide « ${catalog.size} ».`);
  if (!Array.isArray(catalog.variants) || !catalog.variants.length) throw new Error('Catalogue de précalcul : aucune variante.');
  const seen = new Set();
  const variants = catalog.variants.map((variant, i) => {
    if (!variant || typeof variant.id !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(variant.id)) throw new Error(`Variante ${i} : identifiant invalide.`);
    if (seen.has(variant.id)) throw new Error(`Variante « ${variant.id} » en double.`);
    seen.add(variant.id);
    if (scenes && !scenes.includes(variant.scene)) throw new Error(`Variante « ${variant.id} » : scène inconnue « ${variant.scene} ».`);
    if (variant.settings !== undefined && (typeof variant.settings !== 'object' || Array.isArray(variant.settings))) throw new Error(`Variante « ${variant.id} » : réglages invalides.`);
    const settings = validate({ ...(variant.settings || {}), scene: variant.scene, renderMode: 'photographic', bakeQuality: catalog.preset });
    return { id: variant.id, scene: variant.scene, label: typeof variant.label === 'string' ? variant.label : variant.id, settings };
  });
  return { preset: catalog.preset, width, height, variants };
}

// Répartition « i/n » (1 ≤ i ≤ n) entre jobs CI : chaque variante va à un seul job.
export function parseShard(text) {
  if (text === undefined || text === null || text === '') return { index: 1, count: 1 };
  const match = /^(\d+)\/(\d+)$/.exec(String(text));
  const index = match && Number(match[1]), count = match && Number(match[2]);
  if (!match || count < 1 || index < 1 || index > count) throw new RangeError(`Répartition invalide : ${text} (attendu i/n).`);
  return { index, count };
}
export function shardItems(items, { index, count }) {
  return items.filter((_, i) => i % count === index - 1);
}

// Nombre de réglages visuels qui diffèrent entre deux jeux de réglages visuels.
export function settingsDistance(a, b) {
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  let distance = 0;
  for (const key of keys) if (JSON.stringify(a?.[key]) !== JSON.stringify(b?.[key])) distance++;
  return distance;
}

// Choisit la boucle livrée à diffuser : identique aux réglages si elle existe, sinon la plus
// proche pour la même scène (même composition pour les décors de référence).
// entries : [{ visualKey, scene, settings (réglages visuels), ... }].
export function pickVariant(entries, settings) {
  const key = visualKey(settings);
  const exact = entries.find(entry => entry.visualKey === key);
  if (exact) return { entry: exact, exact: true };
  const sameScene = entries.filter(entry => entry.scene === settings.scene);
  const pool = settings.scene === 'photo' && sameScene.some(entry => entry.settings?.photoIndex === settings.photoIndex)
    ? sameScene.filter(entry => entry.settings?.photoIndex === settings.photoIndex) : sameScene;
  if (!pool.length) return null;
  const wanted = visualSettings(settings);
  const best = pool.map(entry => ({ entry, distance: settingsDistance(wanted, entry.settings) }))
    .sort((a, b) => a.distance - b.distance)[0];
  return { entry: best.entry, exact: false, distance: best.distance };
}

// Un précalcul est réutilisable si sa proportion diffère de moins de 3 % de l'écran
// (le lecteur recadre alors très légèrement, comme un capteur photo).
export function aspectMatches(manifest, width, height, tolerance = .03) {
  return Math.abs(Math.log((manifest.width / manifest.height) / (width / height))) < tolerance;
}
