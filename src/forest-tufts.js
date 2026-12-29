import * as THREE from 'three';

// Herbes sèches et brindilles qui percent la neige de la clairière : elles donnent l'échelle du sol et
// rompent son uniformité. Un seul maillage instancié, placé par une suite fixe.
export function createSnowTufts({ groundHeight, count = 70, clear = () => false }) {
  let state = 4711;
  const random = () => ((state = Math.imul(state ^ (state >>> 15), 2246822507) + 0x9e3779b9 >>> 0) / 4294967296);
  const position = [], index = [];
  for (let b = 0; b < 13; b++) {
    const a = random() * 6.283, lean = .1 + random() * .5, tall = .35 + random() * .65, width = .012 + random() * .01;
    const ca = Math.cos(a), sa = Math.sin(a), ox = (random() - .5) * .3, oz = (random() - .5) * .3, start = position.length / 3;
    // Tige courbée en trois segments, plus pliée vers la pointe (poids du givre).
    for (let k = 0; k <= 3; k++) {
      const t = k / 3, out = lean * t * t * tall, w = width * (1 - t * .75);
      position.push(ox + ca * out - sa * w, tall * t * (1 - .25 * lean * t) - .06, oz + sa * out + ca * w,
        ox + ca * out + sa * w, tall * t * (1 - .25 * lean * t) - .06, oz + sa * out - ca * w);
      if (k < 3) { const i = start + k * 2; index.push(i, i + 1, i + 2, i + 1, i + 3, i + 2); }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index); geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ color: 0x6a5a42, roughness: .95, side: THREE.DoubleSide, envMapIntensity: .5 });
  const mesh = new THREE.InstancedMesh(geometry, material, count), object = new THREE.Object3D(), tint = new THREE.Color();
  let placed = 0;
  for (let tries = 0; placed < count && tries < count * 20; tries++) {
    // Par touffes groupées : un pied en appelle d'autres autour de lui.
    const cx = (random() * 2 - 1) * 7.5, cz = 4.2 - random() * 15, near = 1 + Math.floor(random() * 5);
    for (let k = 0; k < near && placed < count; k++) {
      const x = cx + (random() - .5) * 1.1, z = cz + (random() - .5) * 1.1;
      if (clear(x, z)) continue;
      const size = .1 + random() ** 2 * .3;
      object.position.set(x, groundHeight(x, z), z);
      object.rotation.set((random() - .5) * .3, random() * 6.283, (random() - .5) * .3);
      object.scale.set(size * (.7 + random() * .6), size, size * (.7 + random() * .6));
      object.updateMatrix(); mesh.setMatrixAt(placed, object.matrix);
      mesh.setColorAt(placed++, tint.setScalar(.55 + random() * .7));
    }
  }
  mesh.count = placed; mesh.name = 'snow-tufts';
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}
