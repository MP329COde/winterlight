import * as THREE from 'three';
import { createCardGeometry, createConiferMaterials } from './conifer.js';
import { TREE_MODELS, createTreeRelief, crownRadius } from './tree-models.js';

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

function rand(seed) {
  let s = seed >>> 0;
  return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9 >>> 0) / 4294967296);
}
function firBranches({ height, model, cards: budget, seed }) {
  const random = rand(seed * 7919 + 3);
  const tiers = Math.round(11 + budget / 160);
  const layout = [];
  for (let k = 0; k < tiers; k++) {
    const t = .1 + .88 * (k + .5) / tiers;
    const count = Math.max(4, Math.round(5 + 4 * (1 - t) + budget / 500));
    for (let j = 0; j < count; j++) layout.push({ t: Math.min(.97, t + (random() - .5) * .5 / tiers), azimuth: (j + random() * .5) / count * Math.PI * 2 + k * 1.3 });
  }
  const cards = [], depth = [], wood = [];
  const dir = new THREE.Vector3(), d = new THREE.Vector3(), side = new THREE.Vector3(), normal = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const p = new THREE.Vector3(), basis = new THREE.Matrix4(), scale = new THREE.Matrix4();
  for (const [index, { t, azimuth }] of layout.entries()) {
    const perBranch = Math.floor(budget * (index + 1) / layout.length) - cards.length;
    const y = t * height;
    const length = height * crownRadius(model, t) * (.86 + random() * .18);
    const pitch = -.18 * (1 - t) + .08 + (random() - .5) * .12; // retombant en bas, relevé en haut
    dir.set(Math.cos(azimuth) * Math.cos(pitch), Math.sin(pitch), Math.sin(azimuth) * Math.cos(pitch));
    // Tige de bois de la branche (cylindre unitaire en Y).
    side.crossVectors(dir, up).normalize(); normal.crossVectors(side, dir);
    basis.makeBasis(side, dir, normal);
    const w = height * (.0013 + .0024 * (1 - t));
    wood.push(new THREE.Matrix4().multiplyMatrices(basis, scale.makeScale(w, length * .92, w)).setPosition(0, y, 0));
    for (let j = 0; j < perBranch && cards.length < budget; j++) {
      const s = .48 + .5 * (j + .3 + random() * .4) / perBranch;
      const bend = s * s * .22;                                    // pointe relevée
      p.copy(dir).multiplyScalar(length * s * .85); p.y += y + bend * length * .3;
      const lateral = j === perBranch - 1 ? (random() - .5) * .3 : (j % 2 ? 1 : -1) * (.55 + random() * .5);
      d.copy(dir).applyAxisAngle(up, lateral); d.y += bend + (random() - .5) * .15; d.normalize();
      side.crossVectors(d, up).normalize();
      side.applyAxisAngle(d, (random() - .5) * .5);                // roulis : rameau légèrement incliné
      normal.crossVectors(side, d).normalize();
      basis.makeBasis(side, d, normal);
      const size = length * (.22 + random() * .16) * (1 - s * .25);
      const m = new THREE.Matrix4().multiplyMatrices(basis, scale.makeScale(size * .85, size, size));
      m.setPosition(p);
      cards.push(m); depth.push(s);
    }
  }
  return { cards, depth, wood };
}

export function createDecoratedTree({ textures, quality = 'medium', modelName = 'nordmann', height = 3.6, palette = 'classic', lightColor = 'warm', bulbs: bulbCount = 160 }) {
  const root = new THREE.Group();
  const materials = createConiferMaterials(textures);
  materials.needles.map = textures.needles({ fir: true, seed: 9 });
  materials.needles.color.set(0xffffff);
  materials.needles.roughness = .62; // aiguilles cireuses : reflets discrets
  materials.needles.envMapIntensity = .8;
  const cardGeometry = createCardGeometry();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.009, height * .029, height * .9, 10), materials.bark);
  trunk.position.y = height * .45; trunk.castShadow = true; root.add(trunk);

  const frost = { value: 0 };
  const portrait = new THREE.MeshStandardMaterial({
    map: textures.conifers(), transparent: true, alphaTest: .18, forceSinglePass: true, side: THREE.DoubleSide, roughness: .92
  });
  portrait.onBeforeCompile = shader => {
    shader.uniforms.treeFrost = frost;
    shader.fragmentShader = 'uniform float treeFrost;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      // Les plages claires du feuillage correspondent aux pointes exposées.
      float needles = smoothstep(0.0, 0.016, diffuseColor.g - diffuseColor.r);
      float tips = smoothstep(0.055, 0.24, diffuseColor.g);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.81, 0.9), treeFrost * needles * tips * 0.86);
    `).replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      // La prise de vue contient déjà la lumière diffuse du feuillage profond.
      totalEmissiveRadiance += diffuseColor.rgb * 0.38;
    `);
  };
  const relief = new THREE.Mesh(new THREE.BufferGeometry(), portrait);
  relief.scale.setScalar(height); relief.castShadow = relief.receiveShadow = true; root.add(relief);
  const snowBranches = new THREE.Group(); root.add(snowBranches);
  let branches, snowCaps, woodMesh, quality_, currentModel;
  const woodGeometry = new THREE.CylinderGeometry(.6, 1, 1, 5, 1).translate(0, .5, 0);
  const tint = new THREE.Color();
  function releaseBranches() {
    for (const mesh of [branches, snowCaps, woodMesh]) {
      if (mesh) { mesh.removeFromParent(); mesh.dispose(); }
    }
    branches = snowCaps = woodMesh = null;
  }
  function setAppearance(next, name) {
    root.visible = name !== 'none';
    if (!root.visible) return;
    const model = TREE_MODELS.find(item => item.id === name && item.interior);
    if (quality_ === next && currentModel === model) return;
    const index = TREE_MODELS.indexOf(model);
    relief.geometry.dispose();
    relief.geometry = createTreeRelief(model, next);
    if (currentModel !== model) placeDecorations(model, index);
    currentModel = model;
    const count = branchBudgets[next];
    const { cards, depth, wood } = firBranches({ height, model, cards: count, seed: index + 7 });
    const [r, g, b] = model.tint;
    materials.needles.color.setRGB(r/g, 1, b/g);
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
    releaseBranches();
    root.add(newBranches, newWood); snowBranches.add(newSnow);
    woodMesh = newWood;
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
  const perFinish = 15;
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
  const wire = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: 0x1c2a1c, roughness: .8 }));
  lights.add(bulbs, wire);
  function placeDecorations(model, seed) {
    ornamentData.length = 0;
    for (let i = 0; i < perFinish * 3; i++) {
      const f = i % 3, index = Math.floor(i / 3);
      const t = .15 + .72 * ((.5 + i * .7548776662) % 1);
      const angle = i * 2.39996 + seed;
      const r = height * crownRadius(model, t) * .96;
      const size = height * (.014 + ((i * 7) % 5) * .002) * (1.15 - t * .45);
      o.position.set(Math.cos(angle) * r, t * height - size, Math.sin(angle) * r);
      o.scale.setScalar(size); o.updateMatrix(); balls[f].setMatrixAt(index, o.matrix);
      o.position.y += size * 1.02; o.scale.setScalar(size * .55); o.updateMatrix(); caps.setMatrixAt(i, o.matrix);
      ornamentData.push({ f, index, colorSlot: (i * 5 + f) % 4 });
    }
    const points = [];
    for (let i = 0; i < bulbCount; i++) {
      const fraction = i / (bulbCount - 1), angle = fraction * Math.PI * 13 + seed;
      const t = .13 + .78 * fraction - .015 * Math.sin(angle * 2);
      const r = height * crownRadius(model, t) * .92;
      const p = new THREE.Vector3(Math.cos(angle) * r, t * height, Math.sin(angle) * r);
      points.push(p);
      o.position.copy(p); o.scale.setScalar(1); o.updateMatrix(); bulbs.setMatrixAt(i, o.matrix);
    }
    for (const mesh of [...balls, caps, bulbs]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
    wire.geometry.dispose();
    wire.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), bulbCount * 2, .003, 4, false);
  }
  const glowLights = [0, 1].map(i => {
    const light = new THREE.PointLight(0xffb46b, 2.2, 7, 2);
    light.position.set(i ? .55 : -.45, height * (i ? .62 : .32), height * .46);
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
  star.position.y = height + .07; star.castShadow = true; ornaments.add(star);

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

  setAppearance(quality, modelName);
  if (root.visible) setPalette(palette);
  setLightColor(lightColor);
  animate(0);
  return {
    root, lights, ornaments, snowBranches, star,
    apply(settings) {
      setAppearance(settings.treeQuality, settings.treeModel);
      if (!root.visible) return;
      setPalette(settings.ornamentPalette);
      setLightColor(settings.lightColor);
      lights.visible = settings.lights;
      ornaments.visible = settings.treeOrnaments;
      snowBranches.visible = settings.treeSnow;
      frost.value = Number(settings.treeSnow);
    },
    animate(time, mode, strength) { if (root.visible && lights.visible) animate(time, mode, strength); },
    get branchCount() { return branches?.count ?? 0; },
    get branchMatrixBytes() { return branches ? branches.instanceMatrix.array.byteLength + snowCaps.instanceMatrix.array.byteLength : 0; }
  };
}
