// Hauteur d'un maillage sous un point (x, z), par cases : le lancer de rayon de three.js teste tous les
// triangles, soit plusieurs milliers par point et des centaines de points par piste de traces.
import * as THREE from 'three';

const indexes = new WeakMap();
const MIN_TRIANGLES = 400;

function build(mesh) {
  const { index, attributes: { position } } = mesh.geometry, m = mesh.matrixWorld.elements;
  const count = (index?.count ?? position.count) / 3 | 0, world = new Float32Array(position.count * 3);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const wx = m[0] * x + m[4] * y + m[8] * z + m[12], wz = m[2] * x + m[6] * y + m[10] * z + m[14];
    world[i * 3] = wx; world[i * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]; world[i * 3 + 2] = wz;
    minX = Math.min(minX, wx); maxX = Math.max(maxX, wx); minZ = Math.min(minZ, wz); maxZ = Math.max(maxZ, wz);
  }
  const side = Math.min(256, Math.max(4, Math.ceil(Math.sqrt(count / 2))));
  const sx = side / Math.max(1e-6, maxX - minX), sz = side / Math.max(1e-6, maxZ - minZ);
  const cell = (value, min, scale) => Math.min(side - 1, Math.max(0, Math.floor((value - min) * scale)));
  const cells = Array.from({ length: side * side }, () => []);
  const corner = i => index ? index.getX(i) : i;
  for (let t = 0; t < count; t++) {
    const a = corner(t * 3) * 3, b = corner(t * 3 + 1) * 3, c = corner(t * 3 + 2) * 3;
    const x0 = cell(Math.min(world[a], world[b], world[c]) - 1e-5, minX, sx), x1 = cell(Math.max(world[a], world[b], world[c]) + 1e-5, minX, sx);
    const z0 = cell(Math.min(world[a + 2], world[b + 2], world[c + 2]) - 1e-5, minZ, sz), z1 = cell(Math.max(world[a + 2], world[b + 2], world[c + 2]) + 1e-5, minZ, sz);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) cells[z * side + x].push(a, b, c);
  }
  return { world, cells, side, sx, sz, minX, maxX, minZ, maxZ, matrix: mesh.matrixWorld.clone(), geometry: mesh.geometry, version: position.version, flipped: mesh.matrixWorld.determinant() < 0 };
}

export const indexable = mesh => mesh.isMesh && !mesh.isInstancedMesh && !mesh.isSkinnedMesh && !mesh.morphTargetInfluences?.length &&
  mesh.geometry.drawRange.count === Infinity && !Array.isArray(mesh.material) &&
  (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3 >= MIN_TRIANGLES;

// Plus haute face praticable (|normale.y| > slope) sous fromY ; mêmes faces vues que le lancer de rayon. null si rien.
export function heightBelow(mesh, x, z, fromY = 50, slope = .45, far = 200) {
  let known = indexes.get(mesh);
  if (!known || known.geometry !== mesh.geometry || known.version !== mesh.geometry.attributes.position.version || !known.matrix.equals(mesh.matrixWorld)) indexes.set(mesh, known = build(mesh));
  const { world: w, cells, side, sx, sz, minX, maxX, minZ, maxZ, flipped } = known;
  if (x < minX || x > maxX || z < minZ || z > maxZ) return null;
  const list = cells[Math.min(side - 1, Math.floor((z - minZ) * sz)) * side + Math.min(side - 1, Math.floor((x - minX) * sx))];
  const both = mesh.material.side === THREE.DoubleSide, front = (mesh.material.side === THREE.BackSide) !== flipped ? -1 : 1;
  let best = null;
  for (let i = 0; i < list.length; i += 3) {
    const a = list[i], b = list[i + 1], c = list[i + 2];
    const e1x = w[b] - w[a], e1y = w[b + 1] - w[a + 1], e1z = w[b + 2] - w[a + 2];
    const e2x = w[c] - w[a], e2y = w[c + 1] - w[a + 1], e2z = w[c + 2] - w[a + 2];
    const ny = e1z * e2x - e1x * e2z;
    if (!ny || (!both && ny * front < 0)) continue;
    const px = x - w[a], pz = z - w[a + 2], u = (pz * e2x - px * e2z) / ny, v = (e1z * px - e1x * pz) / ny;
    if (u < -1e-7 || v < -1e-7 || u + v > 1 + 1e-7) continue;
    const y = w[a + 1] + u * e1y + v * e2y;
    if (y > fromY || y < fromY - far || (best !== null && y <= best)) continue;
    const nx = e1y * e2z - e1z * e2y, nz = e1x * e2y - e1y * e2x;
    if (Math.abs(ny) > slope * Math.hypot(nx, ny, nz)) best = y;
  }
  return best;
}
