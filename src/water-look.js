// L'allure de l'eau, réglable dans l'éditeur : mouvement, lumière et reflets. Les mêmes réglages servent
// au lac, à l'étang et à la rivière ; ils changent des uniformes, sans reconstruire l'élément.
import * as THREE from 'three';

const num = (min, max, step) => ({ type: 'number', min, max, step });
const color = { type: 'color' };

// [règle, valeur, libellé, aide, groupe, effet sur la glace]
const FIELDS = {
  ripple: [num(0, 2, .05), .5, 'Rides', 'Force des rides et du clapotis.', 'motion'],
  waveSize: [num(.3, 3, .05), 1, 'Taille des vagues', 'Petites rides serrées ou longues ondulations.', 'motion'],
  waveSpeed: [num(0, 3, .05), 1, 'Vitesse des vagues', '0 : eau figée.', 'motion'],
  windAngle: [num(0, 360, 5), 30, 'Direction du vent (°)', 'Sens dans lequel avancent les vagues.', 'motion'],
  swell: [num(0, 3, .05), 1, 'Houle', 'Ondulations longues et régulières.', 'motion'],
  drops: [num(0, 2, .05), 1, 'Ronds dans l’eau', 'Flocons et gouttes qui touchent la surface.', 'motion'],
  glitter: [num(0, 2, .05), .6, 'Scintillement', 'Éclats sur la crête des rides.', 'light', true],
  moonPath: [num(0, 2, .05), 0, 'Traînée de lune', 'Longue traînée brisée de lumière sur l’eau.', 'light', true],
  moonAngle: [num(-180, 180, 5), 0, 'Direction de la traînée (°)', '0 : vers le fond de la scène.', 'light', true],
  moonColor: [color, '#cfe0ff', 'Couleur de la traînée', 'Blanc bleuté de lune, ou chaud d’un soleil bas.', 'light', true],
  caustics: [num(0, 2, .05), .5, 'Lumière sur le fond', 'Réseaux mouvants dans les hauts-fonds.', 'light'],
  clarity: [num(0, 1, .05), .5, 'Limpidité', 'De l’eau trouble à l’eau claire.', 'light'],
  glow: [num(0, 2, .05), 0, 'Lueur sous l’eau', 'Nappes de lumière qui montent du fond.', 'light'],
  glowColor: [color, '#3fd0c0', 'Couleur de la lueur', 'Teinte de la lumière sous l’eau.', 'light'],
  stretch: [num(0, 3, .05), 1, 'Étirement des reflets', 'Colonnes de lumière verticales.', 'reflect', true],
  distortion: [num(0, 3, .05), 1, 'Déformation des reflets', 'Tremblement des images reflétées.', 'reflect', true],
  blur: [num(0, 1, .05), 0, 'Flou des reflets', 'Reflet net ou adouci.', 'reflect', true],
  boost: [num(0, 3, .05), 1.2, 'Éclat des lumières reflétées', 'Met en valeur lampes, fenêtres et guirlandes.', 'reflect', true],
  tint: [color, '#f3fbff', 'Teinte du reflet', 'Couleur ajoutée aux images reflétées.', 'reflect', true]
};

export const WATER_KEYS = Object.keys(FIELDS);
export const WATER_DEFAULTS = Object.fromEntries(Object.entries(FIELDS).map(([key, f]) => [key, f[1]]));
export const WATER_GROUPS = [
  ['motion', 'Mouvement de l’eau'],
  ['light', 'Lumière de l’eau'],
  ['reflect', 'Reflets']
];
export const waterGroup = key => key === 'reflection' ? 'reflect' : FIELDS[key]?.[4] ?? null;
export const worksOnIce = key => !FIELDS[key] || !!FIELDS[key][5];

// Champs au format de scene-data.js ; only limite la liste, defaults remplace des valeurs de départ.
export function waterFields({ omit = [], defaults = {} } = {}) {
  return Object.fromEntries(Object.entries(FIELDS).filter(([key]) => !omit.includes(key))
    .map(([key, [rule, value, label, help]]) => [key, [rule, defaults[key] ?? value, label, help]]));
}

// Allures prêtes : un jeu de réglages, sans toucher à la forme ni à la taille.
export const WATER_PRESETS = [
  ['mirror', 'Miroir', { ripple: .08, waveSpeed: .5, swell: 0, drops: .2, glitter: .15, stretch: .4, distortion: .4, blur: 0, reflection: .9, clarity: .3, caustics: .2, glow: 0, moonPath: 0 }],
  ['breeze', 'Brise', { ripple: .8, waveSize: .9, waveSpeed: 1.1, swell: 1, drops: .6, glitter: .8, stretch: 1.3, distortion: 1.1, blur: .05, reflection: .7, clarity: .5, caustics: .5 }],
  ['windy', 'Grand vent', { ripple: 1.8, waveSize: 1.4, waveSpeed: 2, swell: 2.2, drops: 0, glitter: 1.1, stretch: 2.2, distortion: 1.8, blur: .3, reflection: .55, clarity: .2, caustics: .2 }],
  ['moon', 'Clair de lune', { ripple: .55, waveSpeed: .8, swell: .8, glitter: 1.3, moonPath: 1.3, moonColor: '#cfe0ff', stretch: 1.6, boost: 1.4, reflection: .75 }],
  ['clear', 'Eau claire', { ripple: .35, waveSize: .7, clarity: 1, caustics: 1.5, reflection: .3, glitter: .7, blur: 0, color: '#123238' }],
  ['lantern', 'Lueurs sous l’eau', { ripple: .4, waveSpeed: .7, clarity: .7, glow: 1.2, glowColor: '#3fd0c0', caustics: 1.2, reflection: .45, glitter: .5 }]
];
export const applyWaterPreset = (params, id) => {
  const preset = WATER_PRESETS.find(item => item[0] === id)?.[2] ?? {};
  return { ...params, ...Object.fromEntries(Object.entries(preset).filter(([key]) => key in params)) };
};

export function waterUniforms() {
  return {
    wlWind: { value: new THREE.Vector2(1, 0) }, wlWaveScale: { value: 1 }, wlWaveSpeed: { value: 1 }, wlSwellAmp: { value: 1 },
    wlDrops: { value: 1 }, wlGlitter: { value: 0 }, wlMoon: { value: 0 }, wlMoonDir: { value: new THREE.Vector2(0, -1) },
    wlMoonColor: { value: new THREE.Color() }, wlCaustics: { value: 0 }, wlClarity: { value: .5 }, wlGlow: { value: 0 },
    wlGlowColor: { value: new THREE.Color() }, wlStretch: { value: 1 }, wlDistort: { value: 1 }, wlBlur: { value: 0 },
    wlBoost: { value: 1 }, wlTint: { value: new THREE.Color() }
  };
}

export function applyWaterLook(uniforms, look = {}) {
  const p = { ...WATER_DEFAULTS, ...look }, wind = THREE.MathUtils.degToRad(p.windAngle), moon = THREE.MathUtils.degToRad(p.moonAngle);
  uniforms.wlWind.value.set(Math.cos(wind), Math.sin(wind));
  uniforms.wlMoonDir.value.set(Math.sin(moon), -Math.cos(moon));
  for (const [name, key] of [['wlWaveScale', 'waveSize'], ['wlWaveSpeed', 'waveSpeed'], ['wlSwellAmp', 'swell'], ['wlDrops', 'drops'],
    ['wlGlitter', 'glitter'], ['wlMoon', 'moonPath'], ['wlCaustics', 'caustics'], ['wlClarity', 'clarity'], ['wlGlow', 'glow'],
    ['wlStretch', 'stretch'], ['wlDistort', 'distortion'], ['wlBlur', 'blur'], ['wlBoost', 'boost']]) uniforms[name].value = p[key];
  uniforms.wlMoonColor.value.set(p.moonColor); uniforms.wlGlowColor.value.set(p.glowColor); uniforms.wlTint.value.set(p.tint);
}
