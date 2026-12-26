// Guirlandes prêtes à l'emploi, partagées par l'éditeur et l'application. Module pur.
// Un préréglage change l'apparence seulement : le tracé, les points et les segments restent.

// Réglages d'apparence : remis à zéro avant d'appliquer un préréglage, pour qu'il donne toujours le même résultat.
export const STYLE_DEFAULTS = {
  greenery: false, foliage: 'fir', fullness: 1, foliageSize: 1, foliageTint: '#ffffff', frost: 0,
  decor: [], decorDensity: 1, decorSize: 1, decorColors: [],
  lit: true, colors: 'warm', bulbColor: '#ffd23a', palette: [], bulb: 'mini', bulbSize: 1, density: 9, glow: 1, halo: 1,
  hang: 0, sockets: true, wire: 'single', wireColor: '#1c2a1e', wireWidth: 1, blink: 'scene', speed: 1
};
export const STYLE_KEYS = Object.keys(STYLE_DEFAULTS);

const preset = (id, label, swatch, params) => ({ id, label, swatch, params: { ...STYLE_DEFAULTS, ...params } });
export const GARLAND_PRESETS = [
  preset('tradition', 'Tradition rouge et or', ['#1f4a2c', '#a3121c', '#c9932e'], { greenery: true, fullness: 1.2, decor: ['baubles', 'ribbon', 'berries'], decorColors: ['#a3121c', '#c9932e'], density: 8 }),
  preset('rustic', 'Rustique aux agrumes', ['#2f4a26', '#c96a1c', '#6b4526'], { greenery: true, foliage: 'mixed', fullness: 1.2, decor: ['pinecones', 'oranges', 'cinnamon'], density: 7 }),
  preset('nordic', 'Nordique givré', ['#dfe8ee', '#7d96a6', '#ffffff'], { greenery: true, foliage: 'spruce', frost: .75, decor: ['snowflakes', 'baubles'], decorColors: ['#ffffff', '#b9c4cc', '#8fa6b8'], colors: 'cold', density: 8 }),
  preset('eucalyptus', 'Eucalyptus et perles', ['#7d998a', '#f4ecd8', '#c2cdb8'], { greenery: true, foliage: 'eucalyptus', decor: ['pearls'], density: 10, bulb: 'pearl', wire: 'none' }),
  preset('holly', 'Houx de Noël', ['#14441f', '#a3121c', '#1f5c2a'], { greenery: true, foliage: 'holly', decor: ['berries', 'bows'], decorDensity: 1.2, density: 7 }),
  preset('ivy', 'Lierre aux étoiles', ['#22502a', '#d8b768', '#a9c47c'], { greenery: true, foliage: 'ivy', decor: ['stars'], colors: 'custom', palette: ['#ffd27a'], density: 10, bulb: 'pearl' }),
  preset('mistletoe', 'Gui et rubans', ['#6b8b32', '#f1eedb', '#8aa63f'], { greenery: true, foliage: 'mistletoe', fullness: 1.3, decor: ['bows'], decorColors: ['#f2ead8'], density: 6 }),
  preset('poinsettia', 'Poinsettias', ['#c4121f', '#1f4a2c', '#e8c33c'], { greenery: true, fullness: 1.15, decor: ['poinsettias', 'berries'], decorColors: ['#c4121f'], density: 8 }),
  preset('winterwhite', 'Blanc d’hiver', ['#173c22', '#f2ead8', '#c9a44a'], { greenery: true, foliage: 'magnolia', decor: ['poinsettias', 'pearls'], decorColors: ['#f3efe4'], density: 9, bulb: 'pearl' }),
  preset('kids', 'Gourmande', ['#ff3b30', '#ffffff', '#a8642c'], { greenery: true, decor: ['candycanes', 'gingerbread'], decorDensity: 1.2, colors: 'candy', bulb: 'globe', density: 6 }),
  preset('bells', 'Carillon', ['#c9a44a', '#2c5a2a', '#a3121c'], { greenery: true, foliage: 'boxwood', decor: ['bells', 'ribbon'], decorColors: ['#a3121c'], density: 8 }),
  preset('retro', 'Ampoules rétro', ['#ff3a2a', '#2aff55', '#3a6cff'], { colors: 'multicolor', bulb: 'retro', bulbSize: 1.25, density: 5, wireColor: '#10301c', wire: 'twisted' }),
  preset('fairy', 'Fil de cuivre', ['#c57b3a', '#ffd9a0', '#3a2a1a'], { bulb: 'pearl', bulbSize: .7, density: 18, wire: 'twisted', wireColor: '#b06a34', wireWidth: .5, sockets: false, blink: 'sparkle', speed: .6 }),
  preset('guinguette', 'Guinguette', ['#ffcf7a', '#8a5a2c', '#fff0cc'], { bulb: 'globe', bulbSize: 1.35, density: 3, hang: .12, wireColor: '#14100c', wireWidth: 1.6 }),
  preset('icicles', 'Glaces', ['#cfe0ff', '#7aa8ff', '#ffffff'], { colors: 'cold', bulb: 'icicle', density: 11, blink: 'sparkle', speed: .7 }),
  preset('stars', 'Pluie d’étoiles', ['#ffd23a', '#ffb43c', '#fff6e8'], { bulb: 'star', colors: 'custom', palette: ['#ffd23a', '#fff6e8'], density: 6, hang: .3, blink: 'breathe' }),
  preset('hearts', 'Cœurs', ['#ff3b5c', '#ff9ab0', '#ffffff'], { bulb: 'heart', colors: 'custom', palette: ['#ff2a4d', '#ff8aa4', '#fff0f2'], density: 6, hang: .08 }),
  preset('greenonly', 'Sapin naturel', ['#1f4a2c', '#2d6038', '#19402a'], { greenery: true, fullness: 1.5, lit: false, decor: ['pinecones'], wire: 'none' })
];

export const presetById = id => GARLAND_PRESETS.find(item => item.id === id) ?? null;

// Réglages d'un élément après application d'un préréglage : apparence remplacée, tracé conservé.
export function applyPreset(params, id) {
  const found = presetById(id);
  if (!found) return params;
  const next = { ...params, ...structuredClone(found.params) };
  if (next.segments?.length) next.segments = next.segments.map(segment => Object.fromEntries(Object.entries(segment).filter(([key]) => key === 'shape' || key === 'size')));
  return next;
}
