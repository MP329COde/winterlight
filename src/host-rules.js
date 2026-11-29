// Règles d'économie du fond animé et de l'écran de veille, évaluées à partir
// des mesures natives (batterie, plein écran, températures, charge, mémoire).
import { profiles } from './settings.js';

const HEAT_MARGIN = 5;      // °C sous la limite avant de reprendre
const LOAD_MARGIN = 10;     // points de charge CPU sous la limite
const MIN_PAUSE_MS = 30000; // évite les oscillations pause / reprise

/** Raisons de pause actives, avec hystérésis sur la chaleur et la charge. */
export function pauseReasons(host, settings, previous = { reasons: [], since: 0 }, now = Date.now()) {
  const was = new Set(previous.reasons);
  const reasons = [];
  if (!host) return { reasons, since: 0 };
  if (settings.pauseOnFullscreen && host.fullscreen) reasons.push('fullscreen');
  if (settings.batteryMode === 'pause' && host.onBattery) reasons.push('battery');
  if (settings.pauseOnHeat) {
    const hot = (value, limit, key) => value != null && value >= limit - (was.has(key) ? HEAT_MARGIN : 0);
    if (hot(host.gpuTemp, settings.gpuTempLimit, 'gpu-heat')) reasons.push('gpu-heat');
    if (hot(host.cpuTemp, settings.cpuTempLimit, 'cpu-heat')) reasons.push('cpu-heat');
    if (host.thermal != null && host.thermal >= (was.has('thermal') ? 1 : 2)) reasons.push('thermal');
  }
  if (settings.pauseOnLoad && host.cpuLoad != null &&
      host.cpuLoad >= settings.cpuLoadLimit - (was.has('cpu-load') ? LOAD_MARGIN : 0)) reasons.push('cpu-load');
  // Une pause pour chaleur ou charge dure au moins MIN_PAUSE_MS.
  const sticky = ['gpu-heat', 'cpu-heat', 'thermal', 'cpu-load'];
  for (const reason of previous.reasons) {
    if (sticky.includes(reason) && !reasons.includes(reason) && now - previous.since < MIN_PAUSE_MS) reasons.push(reason);
  }
  const since = reasons.length && !previous.reasons.length ? now : reasons.length ? previous.since : 0;
  return { reasons, since };
}

/** Réglages effectivement rendus par une fenêtre de bureau. */
export function wallpaperSettings(settings, host, memoryStep = 0) {
  let result = { ...settings, fps: Math.min(settings.fps, settings.wallpaperFps), scale: settings.scale * settings.wallpaperScale };
  if (settings.batteryMode === 'economy' && host?.onBattery) {
    const eco = profiles.economy;
    result = { ...result, fps: Math.min(result.fps, eco.fps), scale: Math.min(result.scale, eco.scale), maxPixels: Math.min(result.maxPixels, eco.maxPixels),
      particles: Math.min(result.particles, eco.particles), bloom: false, ao: false, dof: false, antialias: 'off', shadowQuality: 'low' };
  }
  // Paliers de réduction lorsque la mémoire dépasse le budget fixé.
  if (memoryStep >= 1) result = { ...result, maxPixels: Math.min(result.maxPixels, 2.1), ao: false, dof: false, antialias: result.antialias === 'msaa' ? 'smaa' : result.antialias };
  if (memoryStep >= 2) result = { ...result, textureQuality: 'low', shadowQuality: 'low', maxPixels: Math.min(result.maxPixels, 1.2) };
  if (memoryStep >= 3) result = { ...result, particles: Math.min(result.particles, 60), bloom: false, maxPixels: Math.min(result.maxPixels, .7), scale: Math.min(result.scale, .6) };
  result.scale = Math.max(.25, Math.min(1.5, result.scale));
  return result;
}

/** Palier mémoire suivant : monte au-dessus du budget, redescend sous 75 %. */
export function nextMemoryStep(step, memoryMb, limit, perWindowShare = 1) {
  if (memoryMb == null) return step;
  const share = memoryMb * perWindowShare;
  if (share > limit && step < 3) return step + 1;
  if (share < limit * .75 && step > 0) return step - 1;
  return step;
}
