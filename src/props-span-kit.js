// Socle des ouvrages en longueur (ponts, clôtures, portails) : pièces orientées regroupées par matière (un
// seul maillage par matière, quelle que soit la longueur) et calage sur le relief.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mesh, srgb } from './props-kit.js';
import { PBR, worldUv } from './pbr-assets.js';
import { reliefSampler } from './snow-tracks.js';

export const brighter = (hex, k) => '#' + srgb(hex).multiplyScalar(k).getHexString();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const vec = p => p.isVector3 ? p : new THREE.Vector3(...p);

export function bucket() {
  const parts = new Map(), matrix = new THREE.Matrix4(), quaternion = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  const add = (mat, geometry) => {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    if (flat !== geometry) geometry.dispose();
    if (!flat.attributes.uv) flat.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(flat.attributes.position.count * 2), 2));
    if (!parts.has(mat)) parts.set(mat, []);
    parts.get(mat).push(flat);
  };
  // Pièce posée en (x, y, z), tournée de ry puis rz.
  const at = (mat, geometry, x, y, z = 0, ry = 0, rz = 0, rx = 0) => {
    quaternion.setFromEuler(new THREE.Euler(rx, ry, rz, 'YZX'));
    add(mat, geometry.applyMatrix4(matrix.compose(new THREE.Vector3(x, y, z), quaternion, one)));
  };
  // Bois ou pierre à l'échelle réelle : uv en mètres avant la pose.
  const box = (mat, w, h, d, x, y, z = 0, ry = 0, rz = 0, name = null) => {
    const geometry = new THREE.BoxGeometry(w, h, d);
    at(mat, name ? worldUv(geometry, name) : geometry, x, y, z, ry, rz);
  };
  // Poutre carrée entre deux points.
  const bar = (mat, from, to, w, h = w, name = null) => {
    const a = vec(from), b = vec(to), d = b.clone().sub(a), length = d.length();
    if (length < 1e-4) return;
    const geometry = new THREE.BoxGeometry(length, h, w);
    if (name) worldUv(geometry, name);
    const yaw = Math.atan2(-d.z, d.x), pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
    at(mat, geometry, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, yaw, pitch);
  };
  // Cylindre (éventuellement effilé) entre deux points.
  const rod = (mat, from, to, r, r2 = r, sides = 8) => {
    const a = vec(from), b = vec(to), d = b.clone().sub(a), length = d.length();
    if (length < 1e-4) return;
    const geometry = new THREE.CylinderGeometry(r2, r, length, sides);
    quaternion.setFromUnitVectors(Y, d.normalize());
    add(mat, geometry.applyMatrix4(matrix.compose(a.clone().add(b).multiplyScalar(.5), quaternion, one)));
  };
  // Fil ou corde passant par des points.
  const wire = (mat, points, r, steps = points.length * 4, sides = 5) => {
    const curve = new THREE.CatmullRomCurve3(points.map(vec), false, 'centripetal');
    add(mat, new THREE.TubeGeometry(curve, Math.max(2, steps), r, sides, false));
  };
  const flush = group => {
    for (const [mat, list] of parts) {
      const merged = mergeGeometries(list, false);
      list.forEach(geometry => geometry.dispose());
      if (merged) mesh(group, merged, mat);
    }
    parts.clear();
  };
  return { add, at, box, bar, rod, wire, flush };
}
export { X, Y, PBR };

/**
 * Calage sur le relief : chaque sommet (et chaque instance) est soulevé de la hauteur du sol sous lui,
 * depuis sa position d'origine (jamais cumulé). À appeler une fois le groupe construit.
 */
export function followGround(group) {
  group.updateMatrixWorld(true);
  const targets = [], box = new THREE.Box3();
  group.traverse(child => {
    if (child.isInstancedMesh) {
      targets.push({ child, base: Float32Array.from(child.instanceMatrix.array) });
      for (let i = 0; i < child.count; i++) box.expandByPoint(new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(child.instanceMatrix.array, i * 16)));
    } else if ((child.isMesh || child.isPoints) && child.geometry.attributes.position) {
      const position = child.geometry.attributes.position;
      targets.push({ child, base: Float32Array.from(position.array) });
      for (let i = 0; i < position.count; i++) box.expandByPoint(new THREE.Vector3().fromBufferAttribute(position, i).add(child.position));
    }
  });
  return (holder, surfaceAt) => {
    if (!surfaceAt || box.isEmpty()) return;
    const heightAt = reliefSampler(holder, box, surfaceAt), matrix = new THREE.Matrix4();
    for (const { child, base } of targets) {
      if (child.isInstancedMesh) {
        const array = child.instanceMatrix.array;
        for (let i = 0; i < child.count; i++) {
          matrix.fromArray(base, i * 16); matrix.elements[13] += heightAt(matrix.elements[12], matrix.elements[14]);
          matrix.toArray(array, i * 16);
        }
        child.instanceMatrix.needsUpdate = true; child.computeBoundingSphere();
        continue;
      }
      const geometry = child.geometry, array = geometry.attributes.position.array;
      for (let i = 0; i < array.length; i += 3) array[i + 1] = base[i + 1] + heightAt(array[i] + child.position.x, array[i + 2] + child.position.z);
      geometry.attributes.position.needsUpdate = true; geometry.computeBoundingSphere(); geometry.computeBoundingBox();
    }
  };
}
