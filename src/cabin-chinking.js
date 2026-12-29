// Calfeutrage des rondins : ruban de mortier sableux, creux, en retrait, aux bords irréguliers.
// Une seule géométrie, déterministe (bruit de valeur à graine fixe).
import * as THREE from 'three';
import { fbm } from './texture-noise.js';

const STEP = .06, ACROSS = 6;

// joints : rondins sous un joint ({ x0, x1, y, z, alongZ }) ; lift : hauteur du joint au-dessus de l'axe.
export function buildChinking(joints, textures, lift = .1564) {
  const position = [], uv = [], color = [], index = [];
  const noise = (a, b, seed) => fbm(a + 100, b + 100, [256, 256], 3, seed) - .5;
  joints.forEach(({ x0, x1, y, z, alongZ }, row) => {
    // Seule la face tournée vers la pièce est visible.
    const face = -Math.sign(z), from = x0 + .01, length = x1 - x0 - .02;
    const columns = Math.max(2, Math.ceil(length / STEP)), base = position.length / 3;
    for (let i = 0; i <= columns; i++) {
      const s = from + length * i / columns;
      // Retrait variable : le mortier affleure par endroits, disparaît presque ailleurs.
      const depth = .118 + noise(s * 1.3, row * 3.7, 3) * .045 + noise(s * 7, row * 1.9, 5) * .014;
      for (let k = 0; k <= ACROSS; k++) {
        const t = k / ACROSS * 2 - 1;
        const edge = Math.abs(t) === 1 ? noise(s * 9, row * 5.3 + t, 9) * .045 : 0;
        const grain = noise(s * 23, row * 7 + k * 2.3, 13);
        const h = y + lift + t * .065 + edge;
        const out = z + face * (depth - .016 * (1 - t * t) + t * t * .006 + grain * .012);
        position.push(...(alongZ ? [out, h, s] : [s, h, out]));
        uv.push(s / .3, h / .3);
        const dirt = Math.min(1, .9 + noise(s * 2.2, row * 2.1, 21) * .45 + grain * .6 - Math.max(0, t) * .12);
        color.push(dirt, dirt * .985, dirt * .955);
      }
    }
    // Sens des triangles selon la face et l'axe du mur.
    const flip = (face > 0) !== !alongZ;
    for (let i = 0; i < columns; i++) for (let k = 0; k < ACROSS; k++) {
      const a = base + i * (ACROSS + 1) + k, b = a + ACROSS + 1;
      if (flip) index.push(a, a + 1, b, a + 1, b + 1, b); else index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.setIndex(index); geometry.computeVertexNormals();
  const set = textures.pbr('plaster', { tone: [.66, .61, .53] }, [1, 1]);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ ...set, roughness: 1, vertexColors: true, normalScale: new THREE.Vector2(2.2, 2.2) }));
  mesh.receiveShadow = true;
  return mesh;
}
