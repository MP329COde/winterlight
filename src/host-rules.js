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

// Gouverneur de palier mémoire. La mesure englobe Winterlight et tous ses processus WebView2 : elle fluctue
// et un palier change les réglages de rendu, donc reconstruit le fond. Sans garde-fou, le franchissement du
// budget faisait monter puis redescendre le palier toutes les 15 s (fond relancé en boucle, bannière de
// surconsommation). Règles : montée seulement si le dépassement dure, descente lente et nettement sous le
// budget, un seul changement par minute, et verrouillage du palier haut si la descente a provoqué une remontée.
export const MEMORY_UP_AFTER = 3;        // mesures consécutives au-dessus du budget (≈ 45 s)
export const MEMORY_DOWN_AFTER = 8;      // mesures consécutives sous 60 % du budget (≈ 2 min)
export const MEMORY_MIN_GAP_MS = 60000;  // délai minimal entre deux changements de palier
export const MEMORY_FLAP_MS = 10 * 60000; // une remontée aussi rapide après une descente verrouille le palier

// Ancien budget par défaut (1 024 Mio) : trop bas pour Winterlight + WebView2, il dégradait le fond en boucle. Les
// réglages enregistrés avec cette valeur (la valeur d'origine, rarement choisie) passent à 2 048 Mio. Fait ici et non
// dans settings.js : ce fichier entre dans l'empreinte de rendu, et ce réglage n'a aucun effet sur l'image.
export const LEGACY_MEMORY_LIMIT = 1024;
export const DEFAULT_MEMORY_BUDGET = 2048;
export const memoryBudget = limit => limit === LEGACY_MEMORY_LIMIT ? DEFAULT_MEMORY_BUDGET : limit;

export function createMemoryGovernor() {
  const state = { step: 0, over: 0, under: 0, changedAt: -Infinity, loweredAt: -Infinity, locked: false };
  return {
    get step() { return state.step; },
    get locked() { return state.locked; },
    /** Prend une mesure (Mio) et renvoie le palier à appliquer. */
    observe(memoryMb, limit, now = Date.now()) {
      if (memoryMb == null || !(limit > 0)) return state.step;
      if (memoryMb > limit) { state.over++; state.under = 0; }
      else if (memoryMb < limit * .6) { state.under++; state.over = 0; }
      else { state.over = 0; state.under = 0; }
      if (now - state.changedAt < MEMORY_MIN_GAP_MS) return state.step;
      if (state.over >= MEMORY_UP_AFTER && state.step < 3) {
        if (now - state.loweredAt < MEMORY_FLAP_MS) state.locked = true;
        state.step++; state.over = 0; state.changedAt = now;
      } else if (!state.locked && state.under >= MEMORY_DOWN_AFTER && state.step > 0) {
        state.step--; state.under = 0; state.changedAt = now; state.loweredAt = now;
      }
      return state.step;
    }
  };
}
