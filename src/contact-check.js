// Contrôle de contact : chaque objet posé doit toucher son appui, ni flotter ni s'y enfoncer.
import * as THREE from 'three';
import { surfaceHeight } from './scene-overlay.js';

const SPOTS = [[0, 0], [-.3, -.3], [.3, -.3], [-.3, .3], [.3, .3]];

// Renvoie les fautes parmi « objects » : { object, gap } avec gap en mètres (positif : flotte,
// négatif : enfoncé). Les objets accrochés plus haut que « hung » ne sont pas concernés.
export function contactFaults(scene, objects, { tolerance = .012, hung = 1 } = {}) {
  scene.updateMatrixWorld(true);
  const faults = [], box = new THREE.Box3(), center = new THREE.Vector3(), size = new THREE.Vector3();
  for (const object of objects) {
    box.setFromObject(object);
    if (box.isEmpty() || box.min.y > hung) continue;
    box.getCenter(center); box.getSize(size);
    let support = null;
    for (const [dx, dz] of SPOTS) {
      const y = surfaceHeight(scene, center.x + dx * size.x, center.z + dz * size.z, box.min.y + .15, object);
      if (y !== null && (support === null || y > support)) support = y;
    }
    if (support === null) continue;
    const gap = box.min.y - support;
    if (Math.abs(gap) > tolerance) faults.push({ object, gap });
  }
  return faults;
}
