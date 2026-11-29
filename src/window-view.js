import * as THREE from 'three';
import { createSky } from './sky.js';
import { enhanceMaterial } from './materials.js';
import { createConiferForest } from './conifer.js';
import { fbm } from './textures.js';

// Paysage réel derrière une fenêtre : ciel nocturne, sol enneigé et lisière de conifères.
export function createWindowView(scene, textures, { wallZ, x = 0, quality = 'medium' }) {
  const sky = createSky(scene, textures.moon(), { radius: 45 });
  sky.material.uniforms.moonDirection.value.set(-.35, .32, -1).normalize();
  sky.setMood('night', 1);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 40, 80, 50), enhanceMaterial(
    new THREE.MeshStandardMaterial({ ...textures.pbr('snow', {}, [10, 8]), color: 0x7d8da6, roughness: .9, envMapIntensity: .05 }), { glints: 1 }));
  const relief = (px, py) => (fbm(px * .1 + 3, py * .1 + 3, [40, 40], 3, 2) - .5) * .4 + Math.pow(Math.max(0, py + 18) / 20, 2) * 3;
  const p = ground.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    p.setZ(i, relief(p.getX(i), p.getY(i)));
  }
  ground.geometry.computeVertexNormals();
  ground.rotation.x = -Math.PI/2;
  ground.position.set(x, -.4, wallZ - 20);
  ground.receiveShadow = true;
  scene.add(ground);
  const outside = new THREE.DirectionalLight(0xb8cdf0, .8);
  outside.position.set(x - 8, 14, wallZ - 12);
  outside.target.position.set(x, 0, wallZ - 16);
  outside.castShadow = true;
  outside.shadow.mapSize.set(1024, 1024);
  Object.assign(outside.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, far: 60 });
  outside.shadow.bias = -.0003; outside.shadow.normalBias = .025;
  scene.add(outside, outside.target);
  const trees = [];
  for (let i = 0; i < 64; i++) {
    const tx = x - 14 + ((i * 37) % 53) / 53 * 28;
    const tz = wallZ - 6 - ((i * 17) % 29) / 29 * 18;
    const y = ground.position.y + relief(tx - x, ground.position.z - tz) - .05;
    trees.push({ x: tx, z: tz, y, scale: 1 + (i % 4) * .25, rotation: i, seed: 300 + i });
  }
  const forest = createConiferForest({
    textures, stands: [{ trees, quality, foreground: true }], throughWindow: true, viewerX: x, viewerZ: wallZ
  });
  scene.add(...forest.meshes);
  return { sky, outside, setTreesVisible: forest.setTreesVisible, dispose: forest.dispose };
}
