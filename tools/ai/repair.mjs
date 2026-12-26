import { FINISHES, guessFinish } from '../../src/finishes.js';

// Corrige les écarts fréquents des IA dans les pièces d'un objet, plutôt que de refuser tout l'appel.
const SHAPE_ALIASES = { cube: 'box', cuboid: 'box', rounded_box: 'box', roundedbox: 'box', ball: 'sphere', ellipsoid: 'sphere', ring: 'torus', donut: 'torus', revolve: 'lathe', polygon: 'extrude', prism: 'extrude', quad: 'plane', pipe: 'tube' };
const COLORS = { white: '#f2f0ea', black: '#141414', red: '#a52a2a', green: '#2f6b3c', blue: '#2b4c7e', yellow: '#e0b93a', gold: '#c9a227', silver: '#c0c0c8', brown: '#6b4a2f', beige: '#d9c7a7', grey: '#8a8a8a', gray: '#8a8a8a', orange: '#d8782a', pink: '#d98aa0', wood: '#8a5a34', cream: '#efe6d2' };

const color = value => {
  if (typeof value !== 'string') return value;
  const text = value.trim().toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(text)) return `#${[...text.slice(1)].map(c => c + c).join('')}`;
  if (/^[0-9a-f]{6}$/.test(text)) return `#${text}`;
  return COLORS[text] ?? text;
};
const list = value => {
  if (typeof value !== 'string' || !/^\s*\[/.test(value)) return value;
  try { return JSON.parse(value); } catch { return value; }
};

// realistic : matière, rugosité et arêtes adoucies par défaut (une couleur unie et des arêtes vives
// donnent un rendu factice).
export function repairPart(raw, { realistic = false, name = '' } = {}) {
  if (!raw || typeof raw !== 'object') return raw;
  const part = { ...raw };
  if (part.shape === undefined && part.type) part.shape = part.type;
  if (typeof part.shape === 'string') part.shape = SHAPE_ALIASES[part.shape.toLowerCase()] ?? part.shape.toLowerCase();
  for (const key of ['size', 'position', 'rotation', 'profile', 'points', 'outline']) if (part[key] !== undefined) part[key] = list(part[key]);
  if (Number.isFinite(part.size)) part.size = [part.size, part.size, part.size];
  // Une épaisseur nulle (panneau) devient 2 mm ; les dimensions négatives sont des signes en trop.
  if (Array.isArray(part.size)) part.size = part.size.map(v => (Number.isFinite(Number(v)) ? Math.max(.002, Math.abs(Number(v))) : v));
  for (const key of ['color', 'emissive']) if (part[key] !== undefined) part[key] = color(part[key]);
  if (realistic) {
    if (part.finish !== 'none') part.finish = Object.hasOwn(FINISHES, part.finish) ? part.finish : guessFinish(part, name) ?? undefined;
    if (realistic && part.finish === 'wood' && !part.texture && Array.isArray(part.size) && Math.max(...part.size.map(Number)) >= 1) {
      part.texture = 'planks';
      // Sur une photo, la couleur est une teinte : éclaircie pour ne pas noircir le bois.
      if (/^#[0-9a-f]{6}$/i.test(part.color ?? '')) part.color = `#${[1, 3, 5].map(i => Math.min(255, Math.round(parseInt(part.color.slice(i, i + 2), 16) * 1.6)).toString(16).padStart(2, '0')).join('')}`;
    }
    const spec = FINISHES[part.finish];
    if (spec) { part.roughness ??= spec.roughness; part.metalness ??= spec.metalness; }
    if (['box', 'cylinder', 'cone'].includes(part.shape) && part.bevel === undefined && Array.isArray(part.size)) {
      part.bevel = Math.round(Math.min(.008, Math.min(...part.size) * .15) * 10000) / 10000;
    }
  }
  return part;
}

export const repairParts = (parts, options) => (Array.isArray(parts) ? parts.map(part => repairPart(part, options)) : parts);
