// Budget de l'aperçu : préréglage conseillé pour la machine, images par seconde visibles, « Soulager ».
import { deviceTier } from '../device-tier.js';

export const PRESET_ORDER = ['eco', 'balanced', 'high', 'ultra'];
const RECOMMENDED = { weak: 'eco', modest: 'balanced', capable: 'high' };

export function machineSignals(env = window) {
  let gpu = '', maxTextureSize = 16384;
  const gl = env.document.createElement('canvas').getContext('webgl2');
  if (gl) {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  return { gpu, maxTextureSize, cores: env.navigator.hardwareConcurrency ?? 4, memory: env.navigator.deviceMemory ?? null };
}
export const recommendedPreset = signals => RECOMMENDED[deviceTier(signals)];

// Le cran en dessous, ou null s'il n'y a plus rien à alléger.
export function lighterPreset(current) {
  if (current === 'custom') return 'balanced';
  return PRESET_ORDER[PRESET_ORDER.indexOf(current) - 1] ?? null;
}

// 'good', 'slow' ou 'bad' selon la cadence obtenue et la cadence visée.
export function budgetLevel(fps, target = 60) {
  const wanted = Math.min(target, 60);
  if (fps >= wanted * .75) return 'good';
  return fps >= 20 ? 'slow' : 'bad';
}
