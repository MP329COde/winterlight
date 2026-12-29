// Clic sur la maison 3D → volume, façade et position sur cette façade (mêmes conventions que house/build.js).
// Le rayon vise la boîte des murs de chaque volume : un débord de toit ou un volet ne change pas de façade.
const round = v => Math.round(v * 100) / 100;

function entry(block, origin, direction) {
  const min = { x: block.x - block.width / 2, y: 0, z: block.z - block.depth / 2 };
  const max = { x: block.x + block.width / 2, y: block.height, z: block.z + block.depth / 2 };
  let near = 0, far = Infinity, axis = null;
  for (const key of ['x', 'y', 'z']) {
    if (!direction[key]) { if (origin[key] < min[key] || origin[key] > max[key]) return null; continue; }
    const a = (min[key] - origin[key]) / direction[key], b = (max[key] - origin[key]) / direction[key];
    if (Math.min(a, b) > near) { near = Math.min(a, b); axis = key; }
    far = Math.min(far, Math.max(a, b));
  }
  return axis && near <= far ? { t: near, axis } : null;
}

export function facadePoint(plan, origin, direction) {
  let best = null;
  for (const block of plan.blocks) {
    const hit = entry(block, origin, direction);
    if (hit && (!best || hit.t < best.t)) best = { ...hit, block };
  }
  // Toit ou ciel : rien à poser là (les lucarnes et cheminées se posent en visant le haut d'un mur).
  if (!best || best.axis === 'y') return null;
  const { block, axis, t } = best;
  const dx = origin.x + direction.x * t - block.x, dz = origin.z + direction.z * t - block.z;
  const face = axis === 'z' ? (dz > 0 ? 'front' : 'back') : dx > 0 ? 'right' : 'left';
  const x = { front: dx, back: -dx, right: -dz, left: dz }[face];
  return { block: block.id, face, x: round(x), y: round(origin.y + direction.y * t) };
}
