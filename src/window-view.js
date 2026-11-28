import * as THREE from 'three';
import { createSky } from './sky.js';
import { enhanceMaterial } from './materials.js';
import { createCardGeometry, createConiferForest, createConiferMaterials } from './conifer.js';
import { fbm } from './textures.js';

// Paysage réel derrière une fenêtre : ciel nocturne, sol enneigé et lisière de conifères.
export function createWindowView(scene, textures, { wallZ, x = 0, quality = 'medium' }) {
  const sky = createSky(scene, textures.moon(), { radius: 45 });
  sky.material.uniforms.moonDirection.value.set(-.35, .32, -1).normalize();
  sky.setMood('night', 1);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 40, 80, 50), enhanceMaterial(
    new THREE.MeshStandardMaterial({ ...textures.pbr('snow', {}, [10, 8]), color: 0x7d8da6, roughness: .9, envMapIntensity: .05 }), { glints: 1 }));
  const p = ground.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const d = Math.max(0, p.getY(i) + 18);
    p.setZ(i, (fbm(p.getX(i) * .1 + 3, p.getY(i) * .1 + 3, [40, 40], 3, 2) - .5) * .4 + Math.pow(d / 20, 2) * 3);
  }
  ground.geometry.computeVertexNormals();
  ground.rotation.x = -Math.PI/2;
  ground.position.set(x, -.4, wallZ - 20);
  ground.receiveShadow = true;
  scene.add(ground);
  const trees = [];
  for (let i = 0; i < 22; i++) {
    const tx = x - 14 + ((i * 37) % 53) / 53 * 28;
    const tz = wallZ - 6 - ((i * 17) % 29) / 29 * 18;
    trees.push({ x: tx, z: tz, y: -.5, scale: 1 + (i % 4) * .25, rotation: i, seed: 300 + i });
  }
  const materials = createConiferMaterials(textures);
  // L'extérieur ne doit pas refléter l'éclairage chaud de la pièce.
  Object.values(materials).forEach(material => { material.envMapIntensity = .05; });
  materials.needles.color.multiplyScalar(.55);
  const forest = createConiferForest({
    trees, cardsPerTree: { low: 50, medium: 90, high: 140 }[quality], materials, cardGeometry: createCardGeometry()
  });
  forest.meshes.forEach(mesh => { mesh.castShadow = false; });
  scene.add(...forest.meshes);
  return { sky, dispose() { forest.dispose(); } };
}
