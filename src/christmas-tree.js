import * as THREE from 'three';
import { createCardGeometry, createConiferMaterials } from './conifer.js';

export const branchBudgets = { low: 420, medium: 820, high: 1500 };

// Palettes de décorations (sRGB) : brillant, satiné, verre.
export const ornamentPalettes = {
  classic: [0x9a1016, 0xc9932e, 0x0f4a2a, 0xd8d8d8],
  nordic: [0xf2efe8, 0xc4c7cc, 0xd9c7a3, 0x8a1c1c],
  royal: [0x14285e, 0xc9ccd4, 0x7fa8d8, 0x2c4a9a],
  emerald: [0x0d5e3a, 0xc9932e, 0xb06a3b, 0x1b7f5a],
  rose: [0xd99aa5, 0xc98b74, 0xeed9c4, 0x9e4058]
};

export const lightPalettes = {
  warm: [0xff9a42],
  gold: [0xffc04a],
  cold: [0xc8dcff],
  multicolor: [0xff2a20, 0x20ff4a, 0x2a5cff, 0xffa31a, 0xff3ad0]
};

function starGeometry() {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? .085 : .21, a = Math.PI/2 + i * Math.PI/5;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
  }
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: .035, bevelEnabled: true, bevelThickness: .02, bevelSize: .018, bevelSegments: 3 });
  geometry.center();
  return geometry;
}

// Surface extérieure du feuillage à la hauteur relative t.
const envelope = (t, radius) => radius * Math.pow(1 - t, .95) + .08;

// Sapin structuré comme un vrai Nordmann : verticilles de branches horizontales,
// chaque branche portant des rameaux plats (cartes) le long de son axe, extrémités
// légèrement relevées. Retourne les matrices des rameaux, leur profondeur (0 = près du
// tronc, 1 = pointe) et les matrices des tiges de bois.
function rand(seed) {
  let s = seed >>> 0;
  return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9 >>> 0) / 4294967296);
}
export function firBranches({ height, radius, base, cards: budget, seed = 7 }) {
  const random = rand(seed * 7919 + 3);
  const tiers = Math.round(11 + budget / 160);
  const layout = [];
  for (let k = 0; k < tiers; k++) {
    const t = Math.pow((k + .5) / tiers, .92);
    const count = Math.max(4, Math.round(5 + 4 * (1 - t) + budget / 500));
    for (let j = 0; j < count; j++) layout.push({ t: Math.min(.97, t + (random() - .5) * .5 / tiers), azimuth: (j + random() * .5) / count * Math.PI * 2 + k * 1.3 });
  }
  const perBranch = Math.max(3, Math.ceil(budget / layout.length));
  const cards = [], depth = [], wood = [];
  const dir = new THREE.Vector3(), d = new THREE.Vector3(), side = new THREE.Vector3(), normal = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const p = new THREE.Vector3(), basis = new THREE.Matrix4(), scale = new THREE.Matrix4();
  for (const { t, azimuth } of layout) {
    if (cards.length >= budget) break;
    const y = base + t * (height - base) * .97;
    const length = envelope(t, radius) * (.88 + random() * .2);
    const pitch = -.18 * (1 - t) + .08 + (random() - .5) * .12; // retombant en bas, relevé en haut
    dir.set(Math.cos(azimuth) * Math.cos(pitch), Math.sin(pitch), Math.sin(azimuth) * Math.cos(pitch));
    // Tige de bois de la branche (cylindre unitaire en Y).
    side.crossVectors(dir, up).normalize(); normal.crossVectors(side, dir);
    basis.makeBasis(side, dir, normal);
    const w = .012 + .02 * (1 - t);
    wood.push(new THREE.Matrix4().multiplyMatrices(basis, scale.makeScale(w, length * .92, w)).setPosition(0, y, 0));
    for (let j = 0; j < perBranch && cards.length < budget; j++) {
      const s = (j + .3 + random() * .4) / perBranch;            // position le long de la branche
      const bend = s * s * .22;                                    // pointe relevée
      p.copy(dir).multiplyScalar(length * s * .85); p.y += y + bend * length * .3;
      const lateral = j === perBranch - 1 ? (random() - .5) * .3 : (j % 2 ? 1 : -1) * (.55 + random() * .5);
      d.copy(dir).applyAxisAngle(up, lateral); d.y += bend + (random() - .5) * .15; d.normalize();
      side.crossVectors(d, up).normalize();
      side.applyAxisAngle(d, (random() - .5) * .5);                // roulis : rameau légèrement incliné
      normal.crossVectors(side, d).normalize();
      basis.makeBasis(side, d, normal);
      const size = length * (.42 + random() * .18) * (1 - s * .35);
      const m = new THREE.Matrix4().multiplyMatrices(basis, scale.makeScale(size * .85, size, 1));
      m.setPosition(p);
      cards.push(m); depth.push(s);
    }
  }
  return { cards, depth, wood };
}

export function createDecoratedTree({ textures, quality = 'medium', height = 3.6, radius = 1.2, palette = 'classic', lightColor = 'warm', bulbs: bulbCount = 160, base = .45 }) {
  const root = new THREE.Group();
  const materials = createConiferMaterials(textures);
  materials.needles.map = textures.needles({ fir: true, seed: 9 });
  materials.needles.color.set(0xffffff);
  materials.needles.roughness = .62; // aiguilles cireuses : reflets discrets
  materials.needles.envMapIntensity = .8;
  const cardGeometry = createCardGeometry();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.05, .13, height * .9, 10), materials.bark);
  trunk.position.y = height * .45; trunk.castShadow = true; root.add(trunk);

  const snowBranches = new THREE.Group(); root.add(snowBranches);
  let branches, snowCaps, woodMesh, quality_;
  const woodGeometry = new THREE.CylinderGeometry(.6, 1, 1, 5, 1).translate(0, .5, 0);
  const tint = new THREE.Color();
  function setQuality(next) {
    if (quality_ === next) return;
    const count = branchBudgets[next];
    const { cards, depth, wood } = firBranches({ height, radius, cards: count, seed: 7, base });
    const newBranches = new THREE.InstancedMesh(cardGeometry, materials.needles, count);
    newBranches.count = cards.length;
    const newSnow = new THREE.InstancedMesh(cardGeometry, materials.snow, Math.floor(count/4));
    const newWood = new THREE.InstancedMesh(woodGeometry, materials.bark, wood.length);
    wood.forEach((m, i) => newWood.setMatrixAt(i, m));
    newWood.castShadow = true;
    const lift = new THREE.Matrix4();
    let snowIndex = 0;
    cards.forEach((m, i) => {
      newBranches.setMatrixAt(i, m);
      // Occlusion : rameaux intérieurs plus sombres, pointes plus claires ; légère variation de teinte.
      const k = .45 + .55 * Math.pow(depth[i], .7), h = Math.sin(i * 12.9898) * .5 + .5;
      tint.setRGB(k * (.92 + h * .1), k * (1 + h * .06), k * (.9 + (1 - h) * .12));
      newBranches.setColorAt(i, tint);
      if (i % 4 === 0 && depth[i] > .35 && snowIndex < newSnow.count) {
        lift.makeTranslation(0, .012, 0);
        newSnow.setMatrixAt(snowIndex++, lift.multiply(m));
      }
    });
    newSnow.count = snowIndex;
    newBranches.castShadow = newBranches.receiveShadow = true;
    newSnow.castShadow = true;
    root.add(newBranches, newWood); snowBranches.add(newSnow);
    if (woodMesh) { woodMesh.removeFromParent(); woodMesh.dispose(); }
    woodMesh = newWood;
    if (branches) { branches.removeFromParent(); branches.dispose(); }
    if (snowCaps) { snowCaps.removeFromParent(); snowCaps.dispose(); }
    branches = newBranches; snowCaps = newSnow; quality_ = next;
  }

  // Boules : trois finitions physiquement distinctes, couleur par instance.
  const ornaments = new THREE.Group(); root.add(ornaments);
  const sphere = new THREE.SphereGeometry(1, 32, 20);
  const finishes = [
    new THREE.MeshPhysicalMaterial({ metalness: 1, roughness: .12, clearcoat: 1, clearcoatRoughness: .05 }),
    new THREE.MeshPhysicalMaterial({ metalness: .55, roughness: .42, clearcoat: .6, clearcoatRoughness: .3, sheen: .6, sheenRoughness: .4 }),
    new THREE.MeshPhysicalMaterial({ metalness: 0, roughness: .04, clearcoat: 1, transparent: true, opacity: .45, iridescence: .6, iridescenceIOR: 1.4, specularIntensity: 1 })
  ];
  const capMaterial = new THREE.MeshStandardMaterial({ color: 0xc9a45a, metalness: 1, roughness: .3 });
  const ornamentData = [];
  const perFinish = 30;
  const balls = finishes.map((material, f) => {
    const mesh = new THREE.InstancedMesh(sphere, material, perFinish);
    mesh.castShadow = true; mesh.receiveShadow = f !== 2;
    if (f === 2) mesh.userData.noAO = true;
    ornaments.add(mesh);
    return mesh;
  });
  const caps = new THREE.InstancedMesh(new THREE.CylinderGeometry(.18, .2, .25, 12), capMaterial, perFinish * 3);
  ornaments.add(caps);
  const o = new THREE.Object3D();
  for (let i = 0; i < perFinish * 3; i++) {
    const f = i % 3, index = Math.floor(i / 3);
    const t = .06 + .84 * ((.5 + i * .7548776662) % 1);
    const angle = ((.5 + i * .5698402910) % 1) * Math.PI * 2;
    const r = envelope(t, radius) * .97;
    const size = (.075 + ((i * 7) % 5) * .014) * (1.15 - t * .45);
    const y = base + t * (height - base) * .95 - size;
    o.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
    o.rotation.set(0, 0, 0); o.scale.setScalar(size); o.updateMatrix();
    balls[f].setMatrixAt(index, o.matrix);
    o.position.y += size * 1.02; o.scale.setScalar(size * .55); o.updateMatrix();
    caps.setMatrixAt(i, o.matrix);
    ornamentData.push({ f, index, colorSlot: (i * 5 + f) % 4 });
  }
  const color = new THREE.Color();
  function setPalette(name) {
    const colors = ornamentPalettes[name] || ornamentPalettes.classic;
    ornamentData.forEach(({ f, index, colorSlot }) => {
      color.setHex(colors[colorSlot]);
      if (f === 2) color.lerp(new THREE.Color(1, 1, 1), .35);
      balls[f].setColorAt(index, color);
    });
    balls.forEach(mesh => { mesh.instanceColor.needsUpdate = true; });
  }

  // Guirlande : ampoules HDR sur une spirale suivant la surface, fil sombre et lumières réelles.
  const lights = new THREE.Group(); root.add(lights);
  const bulbMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(.022, 10, 8), bulbMaterial, bulbCount);
  bulbs.userData.noAO = true;
  const wirePoints = [];
  for (let i = 0; i < bulbCount; i++) {
    const t = .03 + .9 * i / (bulbCount - 1);
    const angle = i * .42;
    const r = envelope(t, radius) * .9;
    const p = new THREE.Vector3(Math.cos(angle) * r, base + t * (height - base) * .95, Math.sin(angle) * r);
    wirePoints.push(p);
    o.position.copy(p); o.scale.setScalar(1); o.updateMatrix();
    bulbs.setMatrixAt(i, o.matrix);
  }
  lights.add(bulbs);
  lights.add(new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wirePoints), bulbCount * 3, .004, 4, false),
    new THREE.MeshStandardMaterial({ color: 0x1c2a1c, roughness: .6 })
  ));
  const glowLights = [0, 1].map(i => {
    const light = new THREE.PointLight(0xffb46b, 2.2, 7, 2);
    light.position.set(i ? .55 : -.45, height * (i ? .62 : .32), radius + .6);
    lights.add(light);
    return light;
  });
  let bulbColors = lightPalettes.warm;
  function setLightColor(name) {
    bulbColors = lightPalettes[name] || lightPalettes.warm;
    const mean = new THREE.Color(0, 0, 0);
    bulbColors.forEach(hex => mean.add(new THREE.Color(hex)));
    mean.multiplyScalar(1 / bulbColors.length);
    glowLights.forEach(light => light.color.copy(mean));
  }

  const starMaterial = new THREE.MeshPhysicalMaterial({ color: 0xffc356, metalness: 1, roughness: .22, clearcoat: 1, emissive: 0xffa630, emissiveIntensity: .5, envMapIntensity: 5 });
  const star = new THREE.Mesh(starGeometry(), starMaterial);
  star.position.y = height + .12; star.castShadow = true; root.add(star);

  const bulbColor = new THREE.Color();
  function animate(time, mode = 'twinkle', strength = 1) {
    let sum = 0;
    for (let i = 0; i < bulbCount; i++) {
      let level = 1;
      if (mode === 'twinkle') level = .55 + .45 * Math.max(0, Math.sin(time * (1.3 + (i * 37 % 11) * .21) + i * 1.7));
      else if (mode === 'breathe') level = .45 + .55 * (.5 + .5 * Math.sin(time * 1.2));
      else if (mode === 'chase') level = .2 + .8 * Math.pow(.5 + .5 * Math.sin(i * .5 - time * 3.2), 4);
      bulbColor.setHex(bulbColors[i % bulbColors.length]).multiplyScalar(3.2 * level * strength);
      bulbs.setColorAt(i, bulbColor);
      sum += level;
    }
    bulbs.instanceColor.needsUpdate = true;
    const average = sum / bulbCount;
    glowLights.forEach(light => { light.intensity = 2.4 * average * strength; });
    starMaterial.emissiveIntensity = (.3 + .35 * average) * Math.max(.4, strength);
  }

  setQuality(quality);
  setPalette(palette);
  setLightColor(lightColor);
  animate(0);
  return {
    root, lights, ornaments, snowBranches, star, setQuality, setPalette, setLightColor, animate,
    get branchCount() { return branches.count; },
    get branchMatrixBytes() { return branches.instanceMatrix.array.byteLength + snowCaps.instanceMatrix.array.byteLength; }
  };
}
