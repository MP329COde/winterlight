// Personnalisation des guirlandes depuis l'application, sans éditeur : préréglage, couleurs, ampoules,
// rythme, intensité. Appliquée aux éléments « stringlights » de la scène. Module pur.
import { GARLAND_PRESETS, applyPreset } from './garland-presets.js';
import { BLINKS, BULB_SHAPES, SEGMENT_COLORS } from './garland-wire.js';

export const GARLAND_CHOICES = {
  garlandPreset: ['scene', ...GARLAND_PRESETS.map(preset => preset.id)],
  garlandColors: ['scene', ...SEGMENT_COLORS],
  garlandBulb: ['scene', ...BULB_SHAPES],
  // « program » se dessine dans l'éditeur : il n'est pas proposé comme remplacement global.
  garlandBlink: BLINKS.filter(blink => blink !== 'program')
};
export const GARLAND_RANGES = { garlandGlow: [0, 3], garlandSpeed: [.2, 4], garlandDensity: [.4, 2] };
export const GARLAND_DEFAULTS = Object.freeze({
  garlandPreset: 'scene', garlandColors: 'scene', garlandBulb: 'scene', garlandBlink: 'scene',
  garlandGlow: 1, garlandSpeed: 1, garlandDensity: 1
});

export const garlandsChanged = settings => Object.entries(GARLAND_DEFAULTS).some(([key, value]) => (settings[key] ?? value) !== value);
export const garlandKey = settings => garlandsChanged(settings)
  ? JSON.stringify([...Object.keys(GARLAND_DEFAULTS).map(key => settings[key]), settings.garlandColors === 'custom' ? settings.lightCustomColors : ''])
  : '';

const HEX = /#[0-9a-f]{6}(?![0-9a-f])/gi;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/** Réglages d'une guirlande après personnalisation ; l'objet reçu n'est pas modifié. */
export function styleGarland(params, settings) {
  const next = settings.garlandPreset && settings.garlandPreset !== 'scene' ? applyPreset(params, settings.garlandPreset) : { ...params };
  const segments = (next.segments ?? []).map(segment => ({ ...segment }));
  // Un choix explicite vaut pour toute la guirlande : les réglages propres aux segments s'effacent.
  const force = (key, value) => { next[key] = value; for (const segment of segments) delete segment[key]; };
  if (settings.garlandColors && settings.garlandColors !== 'scene') {
    force('colors', settings.garlandColors);
    for (const segment of segments) delete segment.palette;
    if (settings.garlandColors === 'custom') {
      const palette = (String(settings.lightCustomColors ?? '').match(HEX) ?? []).slice(0, 12).map(color => color.toLowerCase());
      if (palette.length) { next.palette = palette; next.bulbColor = palette[0]; }
      for (const segment of segments) delete segment.bulbColor;
    }
  }
  if (settings.garlandBulb && settings.garlandBulb !== 'scene') force('bulb', settings.garlandBulb);
  if (settings.garlandBlink && settings.garlandBlink !== 'scene') force('blink', settings.garlandBlink);
  const scale = (key, factor, fallback, min, max) => {
    if (factor === undefined || factor === 1) return;
    next[key] = clamp((next[key] ?? fallback) * factor, min, max);
    for (const segment of segments) if (key in segment) segment[key] = clamp(segment[key] * factor, min, max);
  };
  scale('glow', settings.garlandGlow, 1, 0, 3);
  scale('speed', settings.garlandSpeed, 1, .2, 4);
  scale('density', settings.garlandDensity, 9, 2, 20);
  if (next.segments) next.segments = segments;
  return next;
}

export const hasGarlands = data => !!data?.elements?.some(element => element.type === 'stringlights');

/** Données de scène avec les guirlandes personnalisées ; les données d'origine si rien ne change. */
export function garlandedData(data, settings) {
  if (!garlandsChanged(settings) || !hasGarlands(data)) return data;
  return { ...data, elements: data.elements.map(element => element.type === 'stringlights'
    ? { ...element, params: styleGarland(element.params, settings) } : element) };
}
