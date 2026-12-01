// Représentation de la caméra du précalcul (données de scène « camera » : position, cible, fov)
// dans la vue de l'éditeur : petit boîtier, objectif, pyramide de vue jusqu'à 3 m avec le cadre 16:9.
// Vit dans la scène d'aides de l'éditeur (jamais dans la scène rendue) : absent du rendu final.
import * as THREE from 'three';

const AMBER = 0xffb000;
const FAR = 3;            // distance du cadre (m)
const ASPECT = 16 / 9;    // format du précalcul
export const DEFAULT_CAMERA = { position: [6.6, 4.1, 9.5], target: [0, 2.1, 0], fov: 40 };

const lineMaterial = new THREE.LineBasicMaterial({ color: AMBER, transparent: true, opacity: .95, depthWrite: false });
const fillMaterial = new THREE.MeshBasicMaterial({ color: AMBER, transparent: true, opacity: .08, side: THREE.DoubleSide, depthWrite: false });
const bodyMaterial = new THREE.MeshBasicMaterial({ color: 0x3a2a10 });

function buildBody() {
  const body = new THREE.Group();
  const box = new THREE.BoxGeometry(.16, .12, .22);
  body.add(new THREE.Mesh(box, bodyMaterial));
  body.add(new THREE.LineSegments(new THREE.EdgesGeometry(box), lineMaterial));
  const lens = new THREE.CylinderGeometry(.045, .055, .08, 16).rotateX(Math.PI / 2);
  lens.translate(0, 0, -.15);
  body.add(new THREE.Mesh(lens, bodyMaterial));
  body.add(new THREE.LineSegments(new THREE.EdgesGeometry(lens), lineMaterial));
  return body;
}

// Pyramide de vue de l'apex (origine de la caméra) jusqu'au cadre à FAR, regardant vers -Z.
function buildFrustum(fov) {
  const h = FAR * Math.tan(THREE.MathUtils.degToRad(fov) / 2), w = h * ASPECT;
  const corners = [[-w, h], [w, h], [w, -h], [-w, -h]].map(([x, y]) => new THREE.Vector3(x, y, -FAR));
  const points = [];
  for (const corner of corners) points.push(new THREE.Vector3(), corner);
  for (let i = 0; i < 4; i++) points.push(corners[i], corners[(i + 1) % 4]);
  const frustum = new THREE.Group();
  frustum.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), lineMaterial));
  const frame = new THREE.Mesh(new THREE.PlaneGeometry(2 * w, 2 * h), fillMaterial);
  frame.position.z = -FAR;
  frame.raycast = () => {}; // le remplissage ne doit pas capter les clics sur la scène
  frustum.add(frame);
  return frustum;
}

function disposeChildren(group) {
  for (const child of group.children) child.traverse(node => node.geometry?.dispose());
  group.clear();
}

// Caméra de scène (données) -> pose de l'objet : position, orientation (-Z vers la cible), fov.
export function setCameraGizmo(group, camera = DEFAULT_CAMERA) {
  const position = new THREE.Vector3(...camera.position), target = new THREE.Vector3(...camera.target);
  const quaternion = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(position, target, new THREE.Vector3(0, 1, 0)));
  group.position.copy(position);
  group.quaternion.copy(quaternion);
  group.updateMatrixWorld(true);
  group.userData.distance = Math.max(.5, position.distanceTo(target));
  if (group.userData.fov !== camera.fov) {
    group.userData.fov = camera.fov;
    const frustum = group.getObjectByName('frustum');
    frustum.userData.fov = camera.fov;
    disposeChildren(frustum);
    frustum.add(buildFrustum(camera.fov));
  }
}

// Pose de l'objet -> caméra de scène (position et cible arrondies au millimètre).
export function readCameraGizmo(group) {
  const round = v => Math.round(v * 1000) / 1000;
  const position = group.getWorldPosition(new THREE.Vector3());
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(group.getWorldQuaternion(new THREE.Quaternion()));
  const target = position.clone().addScaledVector(forward, group.userData.distance);
  return { position: position.toArray().map(round), target: target.toArray().map(round), fov: group.userData.fov };
}

export function createCameraGizmo(camera = DEFAULT_CAMERA) {
  const group = new THREE.Group();
  group.name = 'camera-gizmo';
  group.add(buildBody());
  const frustum = new THREE.Group();
  frustum.name = 'frustum';
  group.add(frustum);
  setCameraGizmo(group, camera);
  return group;
}
