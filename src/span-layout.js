// Mode « étendre » : une même scène panoramique répartie sur plusieurs écrans. Chaque fenêtre de fond
// reçoit sa géométrie dans l'URL (src-tauri/src/desktop/mod.rs › wallpaper_query), en pixels logiques :
// vx/vy/vw/vh pour son écran, sx/sy/sw/sh pour le rectangle englobant tous les écrans répartis.
// La caméra rend alors seulement la tranche de ce panorama qui correspond à l'écran.

const NAMES = ['vx', 'vy', 'vw', 'vh', 'sx', 'sy', 'sw', 'sh'];

// Cadrage pour THREE.PerspectiveCamera.setViewOffset, ou null si la géométrie est absente ou incohérente
// (l'écran doit être entièrement compris dans le rectangle englobant).
export function spanViewOffset(params) {
  if (!params || typeof params.get !== 'function') return null;
  const values = {};
  for (const name of NAMES) {
    if (params.get(name) === null || params.get(name).trim() === '') return null;
    const value = Number(params.get(name));
    if (!Number.isFinite(value)) return null;
    values[name] = value;
  }
  const { vx, vy, vw, vh, sx, sy, sw, sh } = values;
  if (vw <= 0 || vh <= 0 || sw <= 0 || sh <= 0) return null;
  const x = vx - sx, y = vy - sy;
  const tolerance = 0.5;
  if (x < -tolerance || y < -tolerance || x + vw > sw + tolerance || y + vh > sh + tolerance) return null;
  return { fullWidth: sw, fullHeight: sh, x, y, width: vw, height: vh, aspect: sw / sh };
}
