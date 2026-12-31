// Outils pour écrire les maisons de départ. Module pur.
import { cleanPlan, spreadWindows } from './plan.js';

export const block = (id, width, depth, options = {}) => {
  const { x = 0, z = 0, floors = 1, height, wall = 'render', wallColor, roof = 'gable', axis = 'x', pitch = 40, overhang = .3, cover = 'slate', coverColor } = options;
  return { id, x, z, width, depth, floors, ...(height ? { height } : {}), wall: { finish: wall, color: wallColor },
    roof: { type: roof, axis, pitch, overhang, finish: cover, color: coverColor } };
};

// Fenêtres régulières sur les quatre façades, porte au rez-de-chaussée de la façade choisie.
export function dress(volume, { front = {}, sides = {}, back = {}, door = 'front', floors = volume.floors, ...all } = {}) {
  const height = volume.height ?? volume.floors * 1.45 + .2;
  const whole = { ...volume, height };
  return ['front', 'right', 'back', 'left'].flatMap(face => {
    const own = face === 'front' ? front : face === 'back' ? back : sides;
    if (own === false) return [];
    return Array.from({ length: floors }, (_, floor) =>
      spreadWindows(whole, face, floor, { ...all, ...own, door: door === face })).flat();
  });
}

export const chimney = (block = 'v1', x = .5, z = -.3) => ({ kind: 'chimney', block, x, z });
export const feature = (kind, options = {}) => ({ kind, block: 'v1', face: 'front', ...options });
export const gableWindow = (volume, y, options = {}) => ({ kind: 'window', block: volume.id, face: volume.roof.axis === 'x' ? 'left' : 'front', x: 0, y, width: .55, height: .55, shape: 'round', sill: false, ...options });

export const bay = (block, face, x, y, width, height) => ({ kind: 'bay', block, face, x, y, width, height, cols: Math.max(2, Math.round(width / .8)), frame: '#1d1f24' });
export const make = (name, plan) => cleanPlan({ name, ...plan });
