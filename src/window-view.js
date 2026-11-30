import * as THREE from 'three';
import { createSky } from './sky.js';
import { enhanceMaterial } from './materials.js';
import { createConiferForest } from './conifer.js';
import { fbm } from './textures.js';
import { createDistantCabin } from './life-outdoor.js';

// Brume de nuit : voiles verticaux transparents, posés en travers de la vue à des distances
// croissantes. Chaque voile est dense au ras du sol et s'efface vers le haut ; empilés, ils
// estompent et bleuissent ce qui est loin (perspective atmosphérique) et adoucissent la netteté
// des plans éloignés, sans post-traitement ni brouillard qui toucherait aussi l'intérieur.
let hazeAlpha = null;
function hazeTexture() {
  if (hazeAlpha) return hazeAlpha;
  const W = 4, H = 128, data = new Uint8Array(W * H * 4);
  for (let j = 0; j < H; j++) {
    const v = j / (H - 1); // 0 en bas
    const a = Math.round(255 * Math.pow(1 - v, 1.6) * (1 - Math.pow(1 - v, 30)));
    for (let i = 0; i < W; i++) { const k = (j * W + i) * 4; data[k] = data[k + 1] = data[k + 2] = a; data[k + 3] = 255; }
  }
  hazeAlpha = new THREE.DataTexture(data, W, H);
  hazeAlpha.magFilter = THREE.LinearFilter; hazeAlpha.minFilter = THREE.LinearFilter;
  hazeAlpha.needsUpdate = true;
  return hazeAlpha;
}

// Voiles de brume face à la vue (normale vers +z). layers : [{ z, y, height, opacity }].
export function createHaze(scene, { x = 0, width = 60, layers, color = 0x1a2434 }) {
  const material = opacity => new THREE.MeshBasicMaterial({
    color, alphaMap: hazeTexture(), transparent: true, opacity, depthWrite: false, fog: false
  });
  const cards = layers.map(({ z, y, height, opacity }) => {
    const card = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material(opacity));
    card.position.set(x, y + height / 2, z);
    card.userData.noAO = true; card.castShadow = card.receiveShadow = false; card.raycast = () => {};
    card.renderOrder = -1; card.name = 'haze';
    scene.add(card);
    return card;
  });
  return {
    cards,
    setColor(hex) { for (const card of cards) card.material.color.setHex(hex); }
  };
}

// Éclaircit une couleur de brouillard (la brume au sol est éclairée par la lune).
export function moonlitHaze(fogHex) {
  return new THREE.Color(fogHex).multiplyScalar(1.7).lerp(new THREE.Color(0x30405a), .25).getHex();
}

// Paysage réel derrière une fenêtre : ciel nocturne, sol enneigé et lisière de conifères.
export function createWindowView(scene, textures, { wallZ, x = 0, quality = 'medium', time = null }) {
  const sky = createSky(scene, textures.moon(), { radius: 45 });
  const moonDirection = new THREE.Vector3(-.35, .32, -1).normalize();
  sky.material.uniforms.moonDirection.value.copy(moonDirection);
  const mood = sky.setMood('night', 1);

  // Arbres d'abord : le sol se creuse en cuvette à leur pied (la neige fond et s'évase sous la
  // ramure). Disposition irrégulière : bouquets, sujets jeunes et vieux, éclaircies.
  let state = 911;
  const rand = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const relief = (px, py) => {
    // Ondulations amples, congères allongées par le vent (est-ouest), petites bosses de neige.
    const base = (fbm(px * .1 + 3, py * .1 + 3, [40, 40], 3, 2) - .5) * .5;
    const drifts = (fbm(px * .05 + 11, py * .22 + 5, [40, 40], 3, 4) - .5) * .45;
    const bumps = (fbm(px * .45 + 1, py * .45 + 9, [60, 60], 2, 6) - .5) * .12;
    return base + drifts + bumps + Math.pow(Math.max(0, py + 18) / 20, 2) * 3;
  };
  const groundZ = wallZ - 20, groundY = -.4;
  const trees = [];
  for (let i = 0; i < 64; i++) {
    const tx = x - 14 + ((i * 37) % 53) / 53 * 28 + (rand() - .5) * 1.6;
    const tz = wallZ - 6 - ((i * 17) % 29) / 29 * 18 + (rand() - .5) * 1.4;
    const young = rand() < .25;
    trees.push({ x: tx, z: tz, scale: young ? .45 + rand() * .35 : .85 + rand() * .9, rotation: rand() * 6.3, seed: 300 + i });
  }
  // Lisière lointaine (plus basse définition) : donne la profondeur derrière le premier rideau.
  const far = [];
  for (let i = 0; i < 46; i++) {
    const tx = x - 26 + i / 45 * 52 + (rand() - .5) * 1.2;
    const tz = wallZ - 26 - rand() * 8;
    far.push({ x: tx, z: tz, scale: 1 + rand() * .8, rotation: rand() * 6.3, seed: 700 + i });
  }
  // Vie : une maison voisine, fenêtres allumées et cheminée qui fume, dans l'axe de la fenêtre
  // vu du milieu de la pièce (spectateur supposé à ~12 m devant le mur, en x = 0) ; les sapins de
  // son emprise sont écartés.
  const hutDistance = 36, hutX = x + x * hutDistance / 12 + (x < 0 ? 1.5 : -1.5), hutZ = wallZ - hutDistance;
  if (time) for (let i = trees.length - 1; i >= 0; i--) {
    if (Math.abs(trees[i].x - hutX) < 3.6 && Math.abs(trees[i].z - hutZ) < 3.4) trees.splice(i, 1);
  }
  const wells = trees.map(({ x: tx, z: tz, scale }) => ({ x: tx, z: tz, r: .7 + scale * .6, depth: .12 + scale * .1 }));
  const heightAt = (wx, wz, withWells = true) => {
    let h = groundY + relief(wx - x, groundZ - wz);
    if (withWells) for (const w of wells) {
      const d = Math.hypot(wx - w.x, wz - w.z);
      if (d < w.r) h -= w.depth * Math.pow(1 - d / w.r, 2);
    }
    return h;
  };
  for (const tree of [...trees, ...far]) tree.y = heightAt(tree.x, tree.z) - .05;

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 40, 140, 90), enhanceMaterial(
    new THREE.MeshStandardMaterial({ ...textures.pbr('snow', {}, [10, 8]), color: 0x7d8da6, roughness: .9, envMapIntensity: .05 }), { glints: 1 }));
  const p = ground.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    // Plan couché : x local → x monde, y local → −z monde.
    p.setZ(i, heightAt(x + p.getX(i), groundZ - p.getY(i)) - groundY);
  }
  ground.geometry.computeVertexNormals();
  ground.rotation.x = -Math.PI/2;
  ground.position.set(x, groundY, groundZ);
  ground.receiveShadow = true; ground.name = 'outdoor-ground';
  scene.add(ground);

  // Lune : la lumière vient de la direction de la lune visible dans le ciel (contre-jour léger,
  // ombres longues des sapins vers la fenêtre), pas d'un projecteur placé derrière le spectateur.
  const outside = new THREE.DirectionalLight(0xb8cdf0, .8);
  outside.name = 'outdoor-moonlight';
  outside.target.position.set(x, 0, wallZ - 14);
  outside.position.copy(outside.target.position).addScaledVector(moonDirection, 30);
  outside.castShadow = true;
  outside.shadow.mapSize.set(1024, 1024);
  Object.assign(outside.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, far: 70 });
  outside.shadow.bias = -.0003; outside.shadow.normalBias = .025;
  scene.add(outside, outside.target);
  const forest = createConiferForest({
    textures, stands: [{ trees, quality, foreground: true }, { trees: far, quality: 'low' }], throughWindow: true, viewerX: x, viewerZ: wallZ
  });
  scene.add(...forest.meshes);

  // Brume croissante avec la distance, couleur du brouillard nocturne éclairé par la lune.
  const haze = createHaze(scene, {
    x, width: 70, color: moonlitHaze(mood?.fog ?? 0x101a26), layers: [
      { z: wallZ - 9, y: groundY - .3, height: 3, opacity: .25 },
      { z: wallZ - 15, y: groundY - .2, height: 5, opacity: .35 },
      { z: wallZ - 22, y: groundY + .2, height: 8, opacity: .45 },
      { z: wallZ - 30, y: groundY + .6, height: 12, opacity: .55 }
    ]
  });
  let hut = null;
  if (time) {
    hut = createDistantCabin(time, { smoke: true });
    hut.scale.setScalar(.6);
    hut.position.set(hutX, heightAt(hutX, hutZ) - .1, hutZ);
    hut.rotation.y = -x * .04;
    scene.add(hut);
  }
  return { sky, outside, haze, hut, setTreesVisible: forest.setTreesVisible, dispose: forest.dispose };
}
