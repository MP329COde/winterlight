// Ambiances en un mot : ciel, lumière, neige et brume accordés. L'étalonnage (style graphique) de la
// scène n'est jamais changé. Module pur.
const mood = (skyMood, exposure, moonLight, fogDensity, snow, snowSpeed, wind) => ({ skyMood, exposure, moonLight, fog: fogDensity > 0, fogDensity, snow, snowSpeed, wind, lights: true });
export const MOODS = {
  night: mood('night', 1.2, 1.3, .022, true, .8, .15),
  blue_hour: mood('blueHour', 1.2, 1, .018, true, .7, .1),
  dusk: mood('dusk', 1.25, .8, .014, true, .6, .1),
  cozy: mood('dusk', 1.35, .7, .008, true, .5, 0),
  blizzard: mood('blueHour', 1.1, .9, .05, true, 1.8, .85),
  calm: mood('night', 1.3, 1.4, .012, false, .5, 0),
  vintage: mood('dusk', 1.15, .9, .016, true, .6, .1)
};
