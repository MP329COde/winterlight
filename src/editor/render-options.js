// Options de rendu de l'aperçu, propres à l'éditeur : mémorisées sur cet ordinateur, jamais
// écrites dans la scène (le précalcul et l'application ne changent pas). Logique pure, sans DOM.

export const RENDER_KEY = 'winterlight.editor.render';

// Ce que chaque préréglage impose aux réglages du moteur (mêmes clés que src/settings.js).
export const RENDER_PRESETS = {
  eco: { scale: .6, fps: 30, shadowQuality: 'off', antialias: 'off', ao: false, bloom: false, textureQuality: 'low', treeQuality: 'low', fireQuality: 'low', particles: 40 },
  balanced: { scale: 1, fps: 60, shadowQuality: 'medium', antialias: 'smaa', ao: false, bloom: true, textureQuality: 'medium', treeQuality: 'medium', fireQuality: 'medium', particles: 120 },
  high: { scale: 1, fps: 60, shadowQuality: 'medium', antialias: 'smaa', ao: true, bloom: true, textureQuality: 'high', treeQuality: 'high', fireQuality: 'high', particles: 240 },
  ultra: { scale: 1.25, fps: 'max', shadowQuality: 'high', antialias: 'msaa', ao: true, bloom: true, textureQuality: 'high', treeQuality: 'high', fireQuality: 'high', particles: 400 }
};
export const PRESET_LABELS = { eco: 'Économe', balanced: 'Équilibré', high: 'Aperçu final', ultra: 'Maximal', custom: 'Personnalisé' };
export const VIEW_MODES = { lit: 'Rendu', clay: 'Argile', wire: 'Fil de fer', normals: 'Normales' };
// 'max' : une image à chaque rafraîchissement de l'écran, quelle que soit sa fréquence.
export const FPS_CHOICES = [15, 30, 60, 90, 120, 144, 165, 240, 'max'];

// Ni la cadence ni la définition ne dépassent ce que l'écran peut montrer : au-delà, le calcul est perdu.
// Jamais sous la cadence demandée quand l'écran ne la divise pas : à 100 Hz, « 60 » donnait une image
// sur deux, soit 50 i/s. On rend alors la division de l'écran juste au-dessus (100, ou 72 sur 144 Hz).
export const targetFps = (fps, hz) => fps === 'max' || fps >= hz ? hz : hz / Math.floor(hz / fps + .05);
// Échelle qui atteint la définition native. Le moteur plafonne la densité à `cap` (src/engine.js) :
// seul un écran plus dense que ce plafond laisse une marge au-dessus de 100 %.
export const maxRenderScale = (dpr = 1, cap = 2) => Math.min(1.5, Math.max(1, dpr / Math.min(dpr, cap)));

// Cadence « maximum » que la machine ne tient pas : une image tous les `divisor` rafraîchissements,
// plus régulière et moins coûteuse. Après un long moment sans retard, on retente la cadence supérieure.
export function paceStep({ divisor = 1, slow = 0, steady = 0 } = {}, achieved, hz) {
  if (achieved < hz / divisor * .85) {
    if (slow + 1 < 6 || hz / (divisor + 1) < 30) return { divisor, slow: slow + 1, steady: 0 };
    return { divisor: divisor + 1, slow: 0, steady: 0 };
  }
  if (divisor > 1 && steady + 1 >= 60) return { divisor: divisor - 1, slow: 0, steady: 0 };
  return { divisor, slow: 0, steady: steady + 1 };
}

const TEXTURE = ['low', 'medium', 'high'];
const CHOICES = {
  preset: Object.keys(PRESET_LABELS), view: Object.keys(VIEW_MODES), fps: FPS_CHOICES,
  shadowQuality: ['off', ...TEXTURE], antialias: ['off', 'fxaa', 'smaa', 'msaa'],
  textureQuality: TEXTURE, treeQuality: TEXTURE, fireQuality: TEXTURE
};
const BOOLS = ['ao', 'bloom', 'paused', 'idleSaver', 'stats'];
const NUMBERS = { scale: [.25, 1.5], particles: [0, 400] };

export const DEFAULT_RENDER = Object.freeze({
  preset: 'balanced', ...RENDER_PRESETS.balanced, view: 'lit', paused: false, idleSaver: true, stats: false
});

// Toute valeur inconnue ou hors bornes (stockage modifié à la main, ancienne version) revient au défaut.
export function sanitizeRender(input) {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const result = { ...DEFAULT_RENDER };
  for (const [key, values] of Object.entries(CHOICES)) if (values.includes(source[key])) result[key] = source[key];
  for (const key of BOOLS) if (typeof source[key] === 'boolean') result[key] = source[key];
  for (const [key, [min, max]] of Object.entries(NUMBERS)) {
    if (Number.isFinite(source[key])) result[key] = Math.min(max, Math.max(min, source[key]));
  }
  result.particles = Math.round(result.particles);
  return result;
}

// Choix d'un préréglage : ses valeurs remplacent les réglages détaillés, l'affichage est conservé.
export const withPreset = (options, preset) => sanitizeRender({ ...options, ...RENDER_PRESETS[preset], preset });
// Retouche d'un réglage détaillé : on passe en « Personnalisé ».
export const withOption = (options, key, value) =>
  sanitizeRender({ ...options, [key]: value, ...(key in RENDER_PRESETS.balanced ? { preset: 'custom' } : {}) });

// Réglages du moteur : base (profil + scène) complétée par les options de l'aperçu.
export function applyRenderOptions(base, options, { hz = 60, dpr = 1, cap = 2 } = {}) {
  const o = sanitizeRender(options), shadows = o.shadowQuality !== 'off', flat = o.view !== 'lit';
  return {
    ...base,
    scale: Math.min(o.scale, maxRenderScale(dpr, cap)), fps: targetFps(o.fps, hz), automatic: false,
    shadows, shadowQuality: shadows ? o.shadowQuality : 'low',
    antialias: o.antialias,
    // Les vues techniques (argile, fil de fer, normales) se passent des effets d'image.
    ao: o.ao && !flat, bloom: o.bloom && !flat, dof: !!base.dof && !flat,
    textureQuality: o.textureQuality, treeQuality: o.treeQuality, fireQuality: o.fireQuality,
    particles: o.particles,
    maxPixels: Math.min(8.3, Math.max(base.maxPixels ?? 5.3, o.scale > 1 || o.preset === 'ultra' ? 8.3 : o.preset === 'high' ? 6.5 : 5.3))
  };
}

export function loadRender(storage) {
  try { return sanitizeRender(JSON.parse(storage.getItem(RENDER_KEY))); } catch { return sanitizeRender(); }
}
export function saveRender(storage, options) {
  try { storage.setItem(RENDER_KEY, JSON.stringify(options)); } catch { /* stockage indisponible : réglages non mémorisés */ }
}
