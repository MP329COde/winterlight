// Préréglages de météo et mélange redoux ↔ tempête (sans DOM).

const calm = { snow: true, snowStyle: 'fine', snowAmount: 1, snowSpeed: 1, wind: 0, rainAmount: 0, lightning: 0, cloudCover: 1, fogDensity: 0, snowAccumulation: 'off' };
export const WEATHER_PRESETS = {
  calm: { label: 'Neige douce', icon: 'snowdrift', colors: ['#2a3d5c', '#8fa9c9'], values: calm },
  clear: { label: 'Nuit claire', icon: 'light', colors: ['#0b1430', '#3a5287'], values: { ...calm, snow: false, cloudCover: .2 } },
  flurry: { label: 'Gros flocons', icon: 'snowdrift', colors: ['#3b4a63', '#c4d2e6'], values: { ...calm, snowStyle: 'fluffy', snowAmount: 1.6, snowSpeed: .7, snowAccumulation: 'slow' } },
  storm: { label: 'Tempête', icon: 'stop', colors: ['#161c28', '#5b6a80'], values: { ...calm, snowStyle: 'blizzard', snowAmount: 2.6, snowSpeed: 1.6, wind: .85, cloudCover: 1.8, fogDensity: .03, snowAccumulation: 'fast' } },
  mist: { label: 'Brouillard', icon: 'pause', colors: ['#4a515c', '#b7bcc4'], values: { ...calm, snowAmount: .3, cloudCover: 1.4, fogDensity: .05 } },
  thaw: { label: 'Redoux', icon: 'reset', colors: ['#2e3b40', '#7f9c97'], values: { ...calm, snow: false, rainAmount: .6, cloudCover: 1.5, fogDensity: .012, snowAccumulation: 'thaw' } }
};
export const HOURS = [['dawn', 'Aube'], ['day', 'Plein jour'], ['dusk', 'Crépuscule'], ['blueHour', 'Heure bleue'], ['night', 'Nuit profonde']];

export const round = value => Math.round(value * 1000) / 1000 || 0;
const between = (a, b, amount) => round(a + (b - a) * amount);

// -1 : redoux (pluie, neige qui fond), 0 : neige douce, 1 : tempête. Les intensités vont ensemble.
export function weatherMix(amount, windSign = 1) {
  const value = Math.max(-1, Math.min(1, amount));
  const to = WEATHER_PRESETS[value < 0 ? 'thaw' : 'storm'].values, part = Math.abs(value), mix = {};
  for (const [key, from] of Object.entries(calm)) mix[key] = typeof from === 'number' ? between(from, to[key], part) : part < .5 ? from : to[key];
  mix.wind = round(mix.wind * (windSign < 0 ? -1 : 1));
  return mix;
}
