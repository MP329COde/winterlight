// Deuxième série de maisons de départ, dessinées à taille réelle (étages d'environ 2,8 à 3,5 m). Module pur.
import { BAY_MODELS, spreadWindows } from './plan.js';
import { block, make } from './templates-kit.js';
import { houses } from './templates-houses.js';
import { town } from './templates-town.js';
import { landmarks } from './templates-landmarks.js';

export function moreTemplates() {
  const out = [];
  const add = (id, label, category, text, plan) => out.push({ id, label, category, text, plan: make(label, plan) });
  const kit = {
    add,
    vol: (id, width, depth, floors, level, options = {}) => block(id, width, depth, { ...options, floors, height: floors * level }),
    // Fenêtres régulières sur des façades et des étages donnés.
    around: (volume, faces, floors, options) => faces.flatMap(face => floors.flatMap(floor => spreadWindows(volume, face, floor, options))),
    win: (face, x, y, width, height, options = {}, block = 'v1') => ({ kind: 'window', block, face, x, y, width, height, ...options }),
    door: (x = 0, options = {}, block = 'v1', face = 'front') => ({ kind: 'door', block, face, x, width: 1.1, height: 2.2, ...options }),
    shopfront: (x, width, options = {}, block = 'v1') => { const { label, ...model } = BAY_MODELS.shopfront; return { kind: 'bay', block, face: 'front', x, ...model, width, ...options }; },
    part: (kind, options = {}, block = 'v1', face = 'front') => ({ kind, block, face, ...options })
  };
  houses(kit); town(kit); landmarks(kit);
  return out;
}
