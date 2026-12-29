// Les meubles d'une maison sont des éléments de la scène : ils la suivent quand elle bouge, et partent avec elle.
import * as THREE from 'three';

const HOUSES = ['house', 'customhouse'];
const same = (a, b) => a.every((v, i) => v === b[i]);
const round = v => Math.round(v * 1000) / 1000;
const matrix = e => new THREE.Matrix4().compose(new THREE.Vector3(...e.position),
  new THREE.Quaternion().setFromEuler(new THREE.Euler(...e.rotation.map(THREE.MathUtils.degToRad))), new THREE.Vector3(...e.scale));

// Modifie « doc » d'après « before » ; rend les éléments déplacés et ceux supprimés.
export function followHouses(before, doc) {
  const moved = [], removed = [];
  for (const old of before.elements) {
    if (!HOUSES.includes(old.type)) continue;
    const linked = doc.elements.filter(e => e.home === old.id);
    if (!linked.length) continue;
    const house = doc.elements.find(e => e.id === old.id);
    if (!house) { removed.push(...linked.filter(e => !e.locked).map(e => e.id)); continue; }
    if (same(old.position, house.position) && same(old.rotation, house.rotation) && same(old.scale, house.scale)) continue;
    const delta = matrix(house).multiply(matrix(old).invert());
    for (const item of linked) {
      // Un meuble déplacé en même temps que sa maison (sélection multiple) l'est déjà.
      const was = before.elements.find(e => e.id === item.id);
      if (!was || !same(was.position, item.position)) continue;
      item.position = new THREE.Vector3(...item.position).applyMatrix4(delta).toArray().map(round);
      item.rotation = item.rotation.map((v, i) => round(v + house.rotation[i] - old.rotation[i]));
      item.scale = item.scale.map((v, i) => round(v * house.scale[i] / old.scale[i]));
      moved.push(item.id);
    }
  }
  if (removed.length) doc.elements = doc.elements.filter(e => !removed.includes(e.id));
  return { moved, removed };
}
