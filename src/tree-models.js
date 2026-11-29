import * as THREE from 'three';
import catalog from './tree-catalog.json' with { type: 'json' };

export const TREE_MODELS = catalog.models;

export function crownRadius(model, t) {
  const last = model.profile.length - 1;
  const row = THREE.MathUtils.clamp(t, 0, 1) * last;
  const i = Math.floor(row);
  return THREE.MathUtils.lerp(model.profile[i], model.profile[Math.min(i + 1, last)], row - i);
}

// Le détourage conserve ses proportions de face ; le profil mesuré donne du
// relief aux branches et une surface commune aux ombres et aux décorations.
export function createTreeRelief(model, quality) {
  const segments = { low: 8, medium: 16, high: 32 }[quality];
  const geometry = new THREE.PlaneGeometry(1, 1, segments, segments * 2);
  const { position, uv } = geometry.attributes;
  const index = TREE_MODELS.indexOf(model);
  const column = index % catalog.columns, row = Math.floor(index / catalog.columns);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = uv.getY(i);
    const r = crownRadius(model, y);
    position.setXYZ(i, x, y, .72 * Math.sqrt(Math.max(0, r*r - x*x)));
    uv.setXY(i, (column + uv.getX(i)) / catalog.columns, 1 - (row + 1 - y) / catalog.rows);
  }
  geometry.computeVertexNormals();
  return geometry;
}
