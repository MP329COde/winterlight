// Maisons à l'échelle des gens et des meubles : des étages d'environ 2,8 m et des portes à hauteur d'homme.
import { cleanPlan } from './plan.js';

const STOREY = 2.8;
export const storeyHeight = plan => plan.blocks[0].height / plan.blocks[0].floors;
export const tooSmall = plan => storeyHeight(plan) < 2.3;
export const lifeFactor = plan => Math.round(Math.max(1.5, Math.min(1.9, STOREY / storeyHeight(plan))) * 100) / 100;

export function lifesize(input, k = lifeFactor(input)) {
  const plan = structuredClone(input), grow = (item, keys) => { for (const key of keys) if (typeof item[key] === 'number') item[key] = Math.round(item[key] * k * 100) / 100; };
  for (const block of plan.blocks) { grow(block, ['x', 'z', 'width', 'depth', 'height']); grow(block.roof, ['overhang']); }
  for (const o of plan.openings) {
    grow(o, ['x', 'y', 'width', 'height']);
    if (o.kind === 'door') Object.assign(o, { width: Math.min(o.width, 1.3), height: Math.min(o.height, 2.35) });
  }
  // Cheminée : x et z sont des fractions du toit.
  for (const f of plan.features) grow(f, f.kind === 'chimney' ? ['width', 'depth', 'height'] : ['x', 'y', 'width', 'depth', 'height']);
  for (const g of plan.garlands) g.points = g.points.map(point => point.map(v => Math.round(v * k * 100) / 100));
  plan.base.height = Math.round(plan.base.height * Math.min(k, 1.25) * 100) / 100;
  // Les meubles sont replacés dans les nouvelles pièces.
  if (plan.interior) { delete plan.interior.items; delete plan.interior.partitions; }
  return cleanPlan(plan);
}
