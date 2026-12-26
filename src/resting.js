// Pose d'un modèle qui vient d'être ajouté : son origine n'est pas toujours à son pied (une couronne est
// centrée, une suspension pend sous son attache). Posé tel quel sur le sol, il serait à demi ou tout à
// fait enterré. restingLift rend de combien le remonter.
import * as THREE from 'three';

// Seuls les débords nets comptent : traces, congères et allées mordent volontairement de quelques
// centimètres dans le sol.
const SUNK = .12;
export const HANGING_HEIGHT = 2.4;

// min et max : hauteurs de l'objet au-dessus du point de pose.
export function restingLift(min, max) {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min >= -SUNK) return 0;
  // Entièrement sous son attache (lustre, guirlande, chaussette) : accroché à hauteur de plafond,
  // sans jamais que le bas ne touche le sol.
  const lift = max <= SUNK ? Math.max(HANGING_HEIGHT - max, -min) : -min;
  return Math.round(lift * 100) / 100;
}

// Boîte des surfaces visibles : halos, nappes de lumière et particules ne comptent pas.
export function solidBounds(root, box = new THREE.Box3()) {
  const part = new THREE.Box3();
  box.makeEmpty();
  root.updateWorldMatrix(true, true);
  root.traverseVisible(mesh => {
    if (!mesh.isMesh || [mesh.material].flat().every(material => !material.visible || material.blending === THREE.AdditiveBlending
      || material.transparent && !material.depthWrite && material.opacity < .5)) return;
    if (mesh.isInstancedMesh) { mesh.computeBoundingBox(); part.copy(mesh.boundingBox); }
    else { mesh.geometry.computeBoundingBox(); part.copy(mesh.geometry.boundingBox); }
    if (!part.isEmpty()) box.union(part.applyMatrix4(mesh.matrixWorld));
  });
  return box.isEmpty() ? box.setFromObject(root) : box;
}

// Hauteur à ajouter à un élément construit (holder de la surcouche), posé à l'altitude ground.
export function liftFor(holder, ground) {
  const box = solidBounds(holder);
  return box.isEmpty() ? 0 : restingLift(box.min.y - ground, box.max.y - ground);
}
