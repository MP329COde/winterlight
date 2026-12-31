// Ce qui trempe dans un lac : les rochers du lac et les autres éléments posés dans son étendue
// (congères, bonshommes de neige, objets). Leur emprise est passée à la surface de l'eau.
import * as THREE from 'three';

const WIDEST = 9; // au-delà (ciel, montagnes, bâtiments), ce n'est pas un objet dans l'eau

function footprint(holder) {
  const box = new THREE.Box3(), part = new THREE.Box3();
  holder.traverseVisible(child => {
    if (!child.isMesh || child.userData.editorHelper) return;
    if (child.isInstancedMesh) { child.computeBoundingBox(); part.copy(child.boundingBox); }
    else { child.geometry.boundingBox ?? child.geometry.computeBoundingBox(); part.copy(child.geometry.boundingBox); }
    box.union(part.applyMatrix4(child.matrixWorld));
  });
  return box;
}

// lake : la surface réfléchissante ; group : l'élément du lac ; own : ses rochers, en repère local.
// Renvoie la mise à jour, à rappeler de temps en temps (les éléments se déplacent dans l'éditeur).
export function collectObstacles(lake, group, own, max) {
  const cache = new WeakMap(), values = lake.uniforms.wlObstacle.value;
  const corner = new THREE.Vector3(), local = new THREE.Vector3();
  return () => {
    const holder = group.parent, root = holder?.parent, mesh = lake.mesh;
    mesh.updateWorldMatrix(true, false);
    const found = own.map(spot => {
      corner.set(spot.x, 0, spot.z).applyMatrix4(group.matrixWorld);
      return { x: corner.x, z: corner.z, rx: spot.rx, rz: spot.rz };
    });
    const level = mesh.getWorldPosition(corner).y;
    mesh.geometry.boundingBox ?? mesh.geometry.computeBoundingBox();
    const area = mesh.geometry.boundingBox;
    for (const other of root?.children ?? []) {
      if (other === holder || !other.userData.elementId || !other.visible) continue;
      other.updateWorldMatrix(true, true);
      let seen = cache.get(other);
      const key = `${other.matrixWorld.elements.join()}|${other.children[0]?.uuid}`;
      if (seen?.key !== key) {
        const box = footprint(other);
        seen = { key, box };
        cache.set(other, seen);
      }
      const { box } = seen;
      if (box.isEmpty() || box.min.y > level + .1 || box.max.y < level + .02) continue;
      const rx = (box.max.x - box.min.x) / 2, rz = (box.max.z - box.min.z) / 2;
      if (rx * 2 > WIDEST || rz * 2 > WIDEST) continue;
      const x = (box.min.x + box.max.x) / 2, z = (box.min.z + box.max.z) / 2;
      mesh.worldToLocal(local.set(x, level, z));
      if (local.x < area.min.x || local.x > area.max.x || local.y < area.min.y || local.y > area.max.y) continue;
      found.push({ x, z, rx: rx * .86, rz: rz * .86 });
    }
    values.forEach((value, i) => {
      const o = found[i];
      if (o) value.set(o.x, o.z, o.rx, o.rz); else value.set(0, 0, 0, 0);
    });
  };
}
