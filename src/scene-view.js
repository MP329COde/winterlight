// Ce que la caméra voit : la fenêtre ou le ciel (pour les moments rares) et l'objet sous le pointeur.
// Utilise la géométrie restée en mémoire, même quand une boucle précalculée est affichée.
import * as THREE from 'three';

const shown = object => { for (let o = object; o; o = o.parent) if (!o.visible) return false; return true; };

/** Zone du ciel visible, en fractions du canevas : la plus grande fenêtre, sinon le haut de l'image. */
export function skyArea(engine) {
  if (!engine?.scene) return null;
  const panes = [];
  engine.scene.updateMatrixWorld();
  engine.scene.traverse(object => { if (/^window(-left|-right)?-glass$/.test(object.name) && object.geometry) panes.push(object); });
  let best = null;
  const box = new THREE.Box3(), corner = new THREE.Vector3();
  for (const pane of panes) {
    box.setFromObject(pane);
    let minX = 1, minY = 1, maxX = 0, maxY = 0;
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(engine.camera);
      const x = (corner.x + 1) / 2, y = (1 - corner.y) / 2;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
    minX = Math.max(0, minX); minY = Math.max(0, minY); maxX = Math.min(1, maxX); maxY = Math.min(1, maxY);
    const area = (maxX - minX) * (maxY - minY);
    if (maxX > minX && maxY > minY && (!best || area > best.area)) best = { x: minX, y: minY, width: maxX - minX, height: maxY - minY, window: true, area };
  }
  if (best) return best;
  const outdoors = engine.sceneKind === 'forest' || engine.sceneKind === 'night';
  return outdoors ? { x: 0, y: 0, width: 1, height: .3, window: false } : null;
}

/** Point de la scène sous le pointeur, légèrement décollé de la surface ([x, y, z]), ou null (ciel, fond). */
export function surfaceAt(engine, x, y, lift = .16) {
  if (!engine?.scene) return null;
  const ray = new THREE.Raycaster();
  engine.scene.updateMatrixWorld();
  ray.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), engine.camera);
  let hit = null;
  try {
    hit = ray.intersectObjects(engine.scene.children, true).find(item => item.object.isMesh && shown(item.object) && item.distance < 45 &&
      !/halo|glow|smoke|haze|mist|shadow|reflection|falling-snow|^sky$|^stars$|^clouds$|^aurora$|user-lamp/.test(item.object.name));
  } catch { return null; }
  if (!hit) return null;
  const normal = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : ray.ray.direction.clone().negate();
  // Face vue de dos : la lampe reste du côté de la caméra.
  if (normal.dot(ray.ray.direction) > 0) normal.negate();
  return hit.point.addScaledVector(normal, lift).toArray().map(value => Math.round(value * 1000) / 1000);
}

/** Noms des objets sous le point (coordonnées du canevas entre 0 et 1), de la feuille vers la racine. */
export function namesAt(engine, x, y) {
  if (!engine?.scene) return [];
  const ray = new THREE.Raycaster();
  engine.scene.updateMatrixWorld();
  ray.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), engine.camera);
  ray.params.Points.threshold = .01;
  let hit = null;
  try {
    hit = ray.intersectObjects(engine.scene.children, true)
      .find(item => item.object.isMesh && shown(item.object) && !/halo|glow|smoke|haze|mist|shadow|glass-reflection|falling-snow/.test(item.object.name));
  } catch { return []; }
  const names = [];
  for (let o = hit?.object; o && o !== engine.scene; o = o.parent) names.push(o.name);
  return names;
}

/** Premier objet visible sous le point : { names (de la feuille vers la racine), elementId } ou null. */
export function pickAt(engine, x, y) {
  if (!engine?.scene) return null;
  const ray = new THREE.Raycaster();
  engine.scene.updateMatrixWorld();
  ray.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), engine.camera);
  let hit = null;
  try {
    hit = ray.intersectObjects(engine.scene.children, true)
      .find(item => item.object.isMesh && shown(item.object) && !/halo|glow|smoke|haze|mist|shadow|glass-reflection|falling-snow/.test(item.object.name));
  } catch { return null; }
  if (!hit) return null;
  const names = [];
  let elementId = null;
  for (let o = hit.object; o && o !== engine.scene; o = o.parent) {
    elementId ??= o.userData.elementId ?? null;
    if (o.name && o.name !== 'scene-overlay' && !o.name.startsWith('reference:')) names.push(o.name);
  }
  return { names, elementId };
}
