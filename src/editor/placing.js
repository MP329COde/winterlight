// Gestes communs au clavier et au panneau « Placement » : tourner, faire face.
import * as THREE from 'three';

export const UP = new THREE.Vector3(0, 1, 0);

// Un objet droit ne garde qu'un angle : sinon l'inspecteur montrait « 180 / -75 / 180 ».
export function turn(object, angle, from = object.quaternion.clone()) {
  const upright = new THREE.Euler().setFromQuaternion(from, 'YXZ');
  object.quaternion.copy(from);
  if (Math.abs(upright.x) < 1e-4 && Math.abs(upright.z) < 1e-4) {
    const yaw = upright.y + angle;
    object.rotation.set(0, Math.atan2(Math.sin(yaw), Math.cos(yaw)), 0, 'XYZ');
  } else object.rotateOnWorldAxis(UP, angle);
}

export function faceCamera(viewport, object) {
  const at = object.parent.worldToLocal(viewport.camera.position.clone()).sub(object.position);
  turn(object, Math.atan2(at.x, at.z), new THREE.Quaternion());
}
