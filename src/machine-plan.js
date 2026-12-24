// Plan de réglages adapté à une machine : à partir du matériel détecté, d'une mesure réelle du temps
// d'image et de ce que l'utilisateur veut privilégier. Logique pure, testée dans test/machine-plan.test.js.
//
// La grandeur pilotée est la charge du GPU : temps d'une image × images par seconde. C'est elle qui
// fait chauffer, tourner les ventilateurs et vider la batterie. Le bruit n'est pas mesurable depuis
// l'application : on le borne en bornant cette charge. Les estimations ne sont qu'un point de départ,
// que l'adaptation automatique corrige ensuite sur la cadence observée.
import { profiles } from './settings.js';

export const PRIORITIES = {
  // load : part du temps que le GPU peut passer à dessiner ; fps : cadences acceptées, préférée d'abord.
  quality: { load: .8, fps: [60, 30, 20, 15], levels: ['ultra', 'high', 'balanced', 'economy', 'minimal'],
    batteryMode: 'economy', gpuTempLimit: 85, cpuTempLimit: 90, pauseOnLoad: false, cpuLoadLimit: 90 },
  balanced: { load: .55, fps: [60, 30, 20, 15], levels: ['high', 'balanced', 'economy', 'minimal'],
    batteryMode: 'economy', gpuTempLimit: 85, cpuTempLimit: 90, pauseOnLoad: false, cpuLoadLimit: 90 },
  quiet: { load: .3, fps: [30, 20, 15], levels: ['high', 'balanced', 'economy', 'minimal'],
    batteryMode: 'economy', gpuTempLimit: 75, cpuTempLimit: 80, pauseOnLoad: true, cpuLoadLimit: 70 },
  battery: { load: .2, fps: [30, 20, 15], levels: ['balanced', 'economy', 'minimal'],
    batteryMode: 'pause', gpuTempLimit: 80, cpuTempLimit: 85, pauseOnLoad: true, cpuLoadLimit: 80 }
};

// Coût d'un niveau rapporté à « équilibré », à définition égale (mesuré : « élevé » ≈ 1,3).
export const LEVEL_COST = { minimal: .45, economy: .55, balanced: 1, high: 1.3, ultra: 1.6 };
// Part du temps d'image qui suit le nombre de pixels (le reste : géométrie, lumières, simulation).
const PIXEL_SHARE = .45;

// Mégapixels réellement rendus à ce niveau sur cet écran.
export function renderedPixels(level, screenMegapixels) {
  const { scale, maxPixels } = profiles[level];
  return Math.min(maxPixels, screenMegapixels * scale * scale);
}

// bench : { ms, level, megapixels } mesuré sur la machine (voir benchmark.js).
export function estimateFrameMs(bench, level, screenMegapixels) {
  const pixels = 1 - PIXEL_SHARE + PIXEL_SHARE * renderedPixels(level, screenMegapixels) / bench.megapixels;
  return bench.ms * LEVEL_COST[level] / LEVEL_COST[bench.level] * pixels;
}

// Sans mesure : niveau déduit du seul matériel.
function guessLevel(hardware) {
  if (hardware.software) return 'minimal';
  if (hardware.integrated) return hardware.cores >= 8 && hardware.pixels <= 5 ? 'balanced' : 'economy';
  return hardware.cores >= 8 ? 'high' : 'balanced';
}

function choose(hardware, bench, rule) {
  const screen = hardware.pixels || 2.1;
  const refresh = hardware.refresh || 60;
  if (!bench || hardware.software) {
    let level = guessLevel(hardware);
    if (!rule.levels.includes(level)) level = rule.levels[0];
    // Sans mesure, rien ne justifie de dépasser la cadence du niveau déduit (une machine faible chaufferait).
    return { level, fps: Math.min(profiles[level].fps, rule.fps[0], refresh), load: null };
  }
  // À 30 i/s et plus, on cherche d'abord le meilleur niveau ; sous 30, seulement si rien ne tient.
  const smooth = rule.fps.filter(fps => fps >= 30), slow = rule.fps.filter(fps => fps < 30);
  for (const rates of [smooth, slow]) {
    for (const level of rule.levels) {
      for (const rate of rates) {
        const fps = Math.min(rate, refresh);
        const load = estimateFrameMs(bench, level, screen) * fps / 1000;
        if (load <= rule.load) return { level, fps, load };
      }
    }
  }
  const level = rule.levels.at(-1), fps = rule.fps.at(-1);
  return { level, fps, load: estimateFrameMs(bench, level, screen) * fps / 1000 };
}

/**
 * Renvoie { level, fps, load, settings } : `settings` est le correctif à appliquer aux réglages.
 * `level` impose un niveau choisi par l'utilisateur (la cadence et les règles restent celles de la priorité).
 */
export function planMachine(hardware, bench, priority = 'balanced', level = null) {
  const key = Object.hasOwn(PRIORITIES, priority) ? priority : 'balanced';
  const rule = PRIORITIES[key];
  const choice = choose(hardware, bench, level ? { ...rule, levels: [level] } : rule);
  const profile = profiles[choice.level];
  const fps = Math.min(choice.fps, hardware.refresh || 60);
  return {
    ...choice, fps,
    settings: {
      ...profile,
      // Le nom du profil n'est gardé que si aucune de ses valeurs n'est modifiée.
      profile: fps === profile.fps ? choice.level : 'custom',
      priority: key, fps, wallpaperFps: Math.min(30, fps), automatic: true,
      batteryMode: rule.batteryMode, pauseOnHeat: true, pauseOnFullscreen: true,
      gpuTempLimit: rule.gpuTempLimit, cpuTempLimit: rule.cpuTempLimit,
      pauseOnLoad: rule.pauseOnLoad, cpuLoadLimit: rule.cpuLoadLimit,
      // La boucle vidéo précalculée est le rendu le plus beau et le moins coûteux.
      ...(key === 'quiet' || key === 'battery' ? { renderMode: 'photographic' } : {})
    }
  };
}
