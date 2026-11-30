import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createCardGeometry, createConiferMaterials, createNeedleShootGeometry, treeBranchMatrices, treeCardBudget, branchPoint } from './conifer.js';
import { TREE_MODELS, crownRadius } from './tree-models.js';
import { createDecorMaterials, ribbonGeometry, setGlassTransmission } from './decor-materials.js';
import { lightLevel } from './lighting.js';
import { foliageShading } from './surface-detail.js';

// « ultra » est réservé au précalcul photographique (photoDetail) : trop lourd pour le temps réel.
export const branchBudgets = { low: 480, medium: 960, high: 1600, ultra: 2400 };
export const treeDetail = (settings, quality = settings?.treeQuality) => settings?.photoDetail ? 'ultra' : quality;

export const ornamentPalettes = {
  classic: [0x9a1016, 0xc9932e, 0x0f4a2a, 0xd8d8d8],
  nordic: [0xf2efe8, 0xc4c7cc, 0xd9c7a3, 0x8a1c1c],
  royal: [0x14285e, 0xc9ccd4, 0x7fa8d8, 0x2c4a9a],
  emerald: [0x0d5e3a, 0xc9932e, 0xb06a3b, 0x1b7f5a],
  rose: [0xd99aa5, 0xc98b74, 0xeed9c4, 0x9e4058]
};

export const lightPalettes = {
  warm: [0xffc27b], gold: [0xffc04a], cold: [0xc8dcff],
  multicolor: [0xff2a20, 0x20ff4a, 0x2a5cff, 0xffa31a, 0xff3ad0]
};

function starGeometry() {
  const positions = [], uvs = [];
  for (const side of [-1, 1]) for (let i = 0; i < 10; i++) {
    const points = [[0, 0, side * .065]];
    for (const j of [i, (i + 1) % 10]) {
      const r = j % 2 ? .086 : .21, a = Math.PI / 2 + j * Math.PI / 5;
      points.push([Math.cos(a) * r, Math.sin(a) * r, 0]);
    }
    if (side < 0) points.reverse();
    points.forEach(([x, y, z]) => { positions.push(x, y, z); uvs.push(x / .42 + .5, y / .42 + .5); });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

function pineconeGeometry() {
  const scale = new THREE.SphereGeometry(1, 6, 4), parts = [];
  for (let row = 0; row < 7; row++) for (let j = 0; j < 7; j++) {
    const angle = j * Math.PI * 2 / 7 + row * 2.4, t = row / 7;
    const radius = .45 * Math.sin((t * .85 + .1) * Math.PI);
    parts.push(scale.clone().scale(.24, .12, .33).rotateX(-.4).rotateY(angle)
      .translate(Math.sin(angle) * radius, t * 1.6 - .8, Math.cos(angle) * radius));
  }
  const geometry = mergeGeometries(parts);
  parts.forEach(part => part.dispose()); scale.dispose();
  return geometry;
}

function createBases(textures, metal, height) {
  const root = new THREE.Group(); root.name = 'tree-bases';
  const wood = new THREE.MeshStandardMaterial({ ...textures.pbr('planks', { tone: [.4, .26, .14], planks: 12, seed: 9 }), roughness: .85 });
  const wicker = new THREE.MeshStandardMaterial({ ...textures.pbr('wicker', { size: 256 }, [3, 1]), roughness: .9 });
  const ceramic = new THREE.MeshPhysicalMaterial({ color: 0x292e2b, roughness: .24, clearcoat: 1, clearcoatRoughness: .16 });
  const soil = new THREE.MeshStandardMaterial({ ...textures.pbr('bark', { size: 256 }), color: 0x3b3024, roughness: 1 });
  const variants = {};
  for (const [name, material] of [['wood', wood], ['basket', wicker], ['pot', ceramic], ['stand', metal]]) {
    const group = new THREE.Group(); group.name = `tree-base:${name}`; root.add(group); variants[name] = group;
    if (name === 'stand') {
      for (let i = 0; i < 4; i++) {
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(.009, .013, .21, 10), metal);
        foot.rotation.z = Math.PI / 2 - .18; foot.rotation.y = i * Math.PI / 2;
        foot.position.set(Math.cos(i * Math.PI / 2) * .1, .035, -Math.sin(i * Math.PI / 2) * .1);
        group.add(foot);
      }
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(.035, .052, .1, 24), metal);
      collar.position.y = .05; group.add(collar);
    } else {
      const profile = [[.085, 0], [.1, .012], [.115, .105], [.12, .114], [.108, .117], [.103, .102], [.092, .015]];
      const body = new THREE.Mesh(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 48), material);
      group.add(body);
      const top = new THREE.Mesh(new THREE.CircleGeometry(.102, 32), soil);
      top.rotation.x = -Math.PI / 2; top.position.y = .097; group.add(top);
      for (const y of [.018, .101]) {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(.1 + y * .14, name === 'basket' ? .004 : .002, 8, 48), name === 'pot' ? ceramic : name === 'basket' ? wicker : metal);
        rim.rotation.x = Math.PI / 2; rim.position.y = y; group.add(rim);
      }
    }
  }
  root.scale.setScalar(height);
  root.traverse(mesh => { if (mesh.isMesh) mesh.castShadow = mesh.receiveShadow = true; });
  return { root, setModel(name) { Object.entries(variants).forEach(([id, group]) => { group.visible = id === name; }); } };
}

export function createDecoratedTree({ textures, quality = 'medium', modelName = 'nordmann', height = 3.6, palette = 'classic', lightColor = 'warm', bulbs: bulbCount = 160 }) {
  if (!Number.isFinite(height) || !(height > 0) || !Number.isInteger(bulbCount) || bulbCount < 2) throw new RangeError('Dimensions ou nombre de lumières du sapin invalides.');
  const root = new THREE.Group(); root.name = 'decorated-tree';
  const materials = createConiferMaterials(textures, 'fir', true);
  // Revers argenté des aiguilles, transmission de la lumière du feu et teinte propre à chaque pousse.
  foliageShading(materials.needles, { silver: .55, translucency: .3, variation: .14 });
  // Tronc et rameaux sont au cœur de la ramure : la lumière qui les atteint est très atténuée.
  materials.bark.color.multiplyScalar(.5);
  const innerMaterial = new THREE.MeshStandardMaterial({ map: textures.needles({ species: 'fir', fir: true, seed: 9 }),
    color: 0x68745a, alphaTest: .4, side: THREE.DoubleSide, roughness: .9, envMapIntensity: .35 });
  const decor = createDecorMaterials(textures);
  const snowMaps = new Map([['fir', materials.snow.map]]);
  const innerMaps = new Map([['fir', innerMaterial.map]]);
  // En temps réel, les ombres portées viennent de cartes découpées (16 triangles) plutôt que des pousses
  // d'aiguilles : la lumière ponctuelle du feu redessine six fois les objets qui projettent une ombre.
  const shadowMaterial = new THREE.MeshBasicMaterial({ map: innerMaterial.map, alphaTest: .4, side: THREE.DoubleSide, colorWrite: false, depthWrite: false });
  const cardGeometry = createCardGeometry(true);
  let shootGeometry = createNeedleShootGeometry('fir', quality), shootSpecies = 'fir', shootQuality = quality;
  const woodGeometry = new THREE.CylinderGeometry(.65, 1, 1, 6).translate(0, .5, 0);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(height * .002, height * .023, height, 16, 8), materials.bark);
  trunk.name = 'tree-trunk'; trunk.position.y = height / 2; trunk.castShadow = trunk.receiveShadow = true; root.add(trunk);
  const bases = createBases(textures, decor.metal, height); root.add(bases.root);
  const snowBranches = new THREE.Group(); snowBranches.name = 'tree-snow'; root.add(snowBranches);
  const ornaments = new THREE.Group(); ornaments.name = 'tree-ornaments'; root.add(ornaments);
  const lights = new THREE.Group(); lights.name = 'tree-lights'; root.add(lights);
  const o = new THREE.Object3D(), color = new THREE.Color(), up = new THREE.Vector3(0, 1, 0);
  const ornamentData = [], perFinish = 20;
  let branches, innerFoliage, snowCaps, woodMesh, shadowProxy, quality_, currentModel;

  function instances(name, geometry, material, count, parent = ornaments) {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.name = name; mesh.castShadow = mesh.receiveShadow = true; parent.add(mesh);
    return mesh;
  }
  const fluted = new THREE.SphereGeometry(1, 48, 24);
  const fp = fluted.attributes.position;
  for (let i = 0; i < fp.count; i++) {
    const factor = 1 + .055 * Math.cos(Math.atan2(fp.getX(i), fp.getZ(i)) * 16);
    fp.setXYZ(i, fp.getX(i) * factor, fp.getY(i), fp.getZ(i) * factor);
  }
  fluted.computeVertexNormals();
  const drop = new THREE.LatheGeometry([[0, -1.35], [.32, -.95], [.65, -.4], [.7, .12], [.48, .65], [.16, .94], [0, 1]]
    .map(([x, y]) => new THREE.Vector2(x, y)), 32);
  const balls = [
    instances('tree-baubles:lacquer', new THREE.SphereGeometry(1, 32, 24), decor.lacquer, perFinish),
    instances('tree-baubles:satin', fluted, decor.satin, perFinish),
    instances('tree-baubles:glass', drop, decor.glass, perFinish)
  ];
  balls[2].userData.noAO = true;
  const capGeometry = new THREE.CylinderGeometry(.17, .24, .19, 32);
  const cp = capGeometry.attributes.position;
  for (let i = 0; i < cp.count; i++) {
    const factor = 1 + .09 * Math.cos(Math.atan2(cp.getX(i), cp.getZ(i)) * 16);
    cp.setXYZ(i, cp.getX(i) * factor, cp.getY(i), cp.getZ(i) * factor);
  }
  capGeometry.computeVertexNormals();
  const caps = instances('tree-caps', capGeometry, decor.metal, perFinish * 3);
  const hooks = instances('tree-hooks', new THREE.TorusGeometry(.14, .025, 6, 16), decor.metal, perFinish * 3);
  const cords = instances('tree-hanging-cords', new THREE.CylinderGeometry(1, 1, 1, 5), decor.metal, perFinish * 3);
  const cones = instances('tree-pinecones', pineconeGeometry(),
    new THREE.MeshStandardMaterial({ ...textures.pbr('bark', { size: 256 }), color: 0xa18a6d, roughness: .9 }), 12);
  const ribbon = new THREE.Mesh(new THREE.BufferGeometry(), decor.ribbon);
  ribbon.name = 'tree-ribbon'; ribbon.castShadow = ribbon.receiveShadow = true; ornaments.add(ribbon);

  const bowCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(-.1, .07, .02), new THREE.Vector3(-.12, .13, .06),
    new THREE.Vector3(-.025, .08, .09), new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(.1, .07, .02), new THREE.Vector3(.12, .13, .06), new THREE.Vector3(.025, .08, .09),
    new THREE.Vector3(0, 0, 0)
  ]);
  const bows = instances('tree-bows', ribbonGeometry(bowCurve, .036, 64), decor.ribbon, 6);
  const starMaterial = decor.metal.clone();
  const star = new THREE.Mesh(starGeometry(), starMaterial);
  star.name = 'tree-topper'; star.scale.setScalar(height / 5.2);
  star.position.y = height + height * .015; star.castShadow = true; ornaments.add(star);
  const topperSocket = new THREE.Mesh(new THREE.CylinderGeometry(height * .003, height * .006, height * .045, 16, 1, true), decor.metal);
  topperSocket.position.y = height * .988; ornaments.add(topperSocket);

  const bulbMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const bulbs = instances('tree-led-filaments', new THREE.SphereGeometry(height * .0015, 8, 6).scale(1, 2, 1).translate(0, height * .006, 0), bulbMaterial, bulbCount, lights);
  bulbs.userData.noAO = true; bulbs.castShadow = false;
  const glassBulbs = instances('tree-led-glass', new THREE.SphereGeometry(height * .003, 10, 8).scale(1, 1.65, 1).translate(0, height * .006, 0),
    new THREE.MeshPhysicalMaterial({ color: 0xfff9e7, roughness: .12, clearcoat: 1, transparent: true, opacity: .3, depthWrite: false }), bulbCount, lights);
  glassBulbs.userData.noAO = true; glassBulbs.castShadow = false;
  const sockets = instances('tree-led-sockets', new THREE.CylinderGeometry(height * .0024, height * .003, height * .004, 8), decor.socket, bulbCount, lights);
  const wire = new THREE.Mesh(new THREE.BufferGeometry(), decor.cable); wire.name = 'tree-cable'; lights.add(wire);
  const glowLights = [0, 1].map(i => {
    const light = new THREE.PointLight(0xffb46b, 2.2, 7, 2);
    light.position.set(i ? .55 : -.45, height * (i ? .62 : .32), height * .3); lights.add(light);
    return light;
  });

  function placeDecorations(model, skeleton) {
    ornamentData.length = 0;
    const supports = skeleton.filter(branch => branch.t > .18 && branch.t < .87);
    for (let i = 0; i < perFinish * 3; i++) {
      const f = i % 3, index = Math.floor(i / 3);
      const branch = supports[Math.floor(((i * .61803398875 + .17) % 1) * supports.length)];
      const anchor = branchPoint(branch, .88 + (i % 3) * .035);
      const size = height * (.013 + (i % 5) * .0015) * (1.15 - branch.t * .4);
      const cord = height * (.012 + (i % 4) * .002);
      o.rotation.set(0, branch.angle, 0); o.scale.setScalar(size);
      o.position.copy(anchor); o.position.y -= cord + size * 1.35;
      o.updateMatrix(); balls[f].setMatrixAt(index, o.matrix);
      o.position.y += size * 1.02; o.updateMatrix(); caps.setMatrixAt(i, o.matrix);
      o.position.y += size * .18; o.updateMatrix(); hooks.setMatrixAt(i, o.matrix);
      const bottom = o.position.y + size * .14;
      o.position.y = (bottom + anchor.y) / 2;
      o.scale.set(height * .00025, anchor.y - bottom, height * .00025); o.updateMatrix(); cords.setMatrixAt(i, o.matrix);
      ornamentData.push({ f, index, colorSlot: (i * 5 + f) % 4, anchor, size });
    }
    for (let i = 0; i < cones.count; i++) {
      const branch = supports[Math.floor((i + .3) / cones.count * supports.length)];
      branchPoint(branch, .72, o.position); o.position.y -= height * .025;
      o.rotation.set(.15, branch.angle, .1); o.scale.setScalar(height * .025); o.updateMatrix(); cones.setMatrixAt(i, o.matrix);
    }
    for (let i = 0; i < bows.count; i++) {
      const branch = supports[Math.floor((i + .6) / bows.count * supports.length)];
      branchPoint(branch, .96, o.position);
      o.rotation.set(0, Math.PI / 2 - branch.angle, 0); o.scale.setScalar(height / 3.6); o.updateMatrix(); bows.setMatrixAt(i, o.matrix);
    }
    const points = [], ribbonPoints = [];
    for (let i = 0; i < bulbCount; i++) {
      const fraction = i / (bulbCount - 1), angle = fraction * Math.PI * 13 + model.seed;
      const t = .15 + .74 * fraction - .012 * Math.sin(angle * 3);
      const radius = height * crownRadius(model, t) * .98;
      const p = new THREE.Vector3(Math.cos(angle) * radius, t * height, Math.sin(angle) * radius);
      points.push(p);
      o.position.copy(p);
      o.quaternion.setFromUnitVectors(up, new THREE.Vector3(Math.cos(angle), .4 + .4 * Math.sin(i * 7), Math.sin(angle)).normalize());
      o.scale.setScalar(1); o.updateMatrix();
      for (const mesh of [bulbs, glassBulbs, sockets]) mesh.setMatrixAt(i, o.matrix);
      if (i % 2 === 0) {
        const a = fraction * Math.PI * 7 + model.seed + 1, y = .18 + fraction * .63 - .027 * Math.sin(a * 2);
        const r = height * crownRadius(model, y) * 1.025;
        ribbonPoints.push(new THREE.Vector3(Math.cos(a) * r, y * height, Math.sin(a) * r));
      }
    }
    // Deux ampoules restent un cas valide ; le ruban a besoin d'au moins deux points.
    if (ribbonPoints.length < 2) ribbonPoints.push(points.at(-1).clone());
    wire.geometry.dispose(); wire.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), bulbCount * 2, height * .0007, 5, false);
    ribbon.geometry.dispose(); ribbon.geometry = ribbonGeometry(new THREE.CatmullRomCurve3(ribbonPoints), height * .012);
    for (const mesh of [...balls, caps, hooks, cords, cones, bows, bulbs, glassBulbs, sockets]) {
      mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere();
    }
  }

  function setAppearance(next, name) {
    if (!Object.hasOwn(branchBudgets, next)) throw new RangeError(`Qualité de sapin inconnue : ${next}`);
    if ((decor.glass.transmission > 0) !== (next === 'ultra')) setGlassTransmission(decor.glass, next === 'ultra');
    root.visible = name !== 'none';
    if (!root.visible) return;
    const model = TREE_MODELS.find(item => item.id === name && item.interior);
    if (!model) throw new RangeError(`Modèle de sapin inconnu : ${name}`);
    if (quality_ === next && currentModel === model) return;
    if (!snowMaps.has(model.species)) {
      const options = { species: model.species, fir: true, seed: 9 };
      snowMaps.set(model.species, textures.needles({ ...options, snow: true, snowOnly: true }));
      innerMaps.set(model.species, textures.needles(options));
    }
    materials.snow.map = snowMaps.get(model.species);
    innerMaterial.map = shadowMaterial.map = innerMaps.get(model.species);
    if (shootSpecies !== model.species || shootQuality !== next) {
      shootGeometry.dispose(); shootGeometry = createNeedleShootGeometry(model.species, next); shootSpecies = model.species; shootQuality = next;
    }
    const [r, g, b] = model.tint; materials.needles.color.setRGB(r / g, 1, b / g);
    const count = treeCardBudget(model, branchBudgets[next]), { cards, depth, wood, skeleton } = treeBranchMatrices(model, height, count);
    if (currentModel !== model) placeDecorations(model, skeleton);
    bases.setModel(model.base);
    const newBranches = new THREE.InstancedMesh(shootGeometry, materials.needles, count);
    newBranches.name = `tree-foliage:${model.id}`;
    const newInner = new THREE.InstancedMesh(cardGeometry, innerMaterial, Math.ceil(count / 2));
    newInner.name = 'tree-inner-foliage';
    const newSnow = new THREE.InstancedMesh(cardGeometry, materials.snow, Math.ceil(count / (model.frosted ? 2 : 4)));
    newSnow.name = 'tree-snow-deposits';
    const newWood = new THREE.InstancedMesh(woodGeometry, materials.bark, wood.length);
    newWood.name = 'tree-branches';
    const newShadow = new THREE.InstancedMesh(cardGeometry, shadowMaterial, count);
    newShadow.name = 'tree-shadow-proxy';
    wood.forEach((m, i) => newWood.setMatrixAt(i, m));
    const lift = new THREE.Matrix4(), interior = new THREE.Matrix4(); let snowIndex = 0, innerIndex = 0;
    cards.forEach((m, i) => {
      newBranches.setMatrixAt(i, m); newShadow.setMatrixAt(i, m);
      const k = .62 + .38 * Math.pow(depth[i], .7), variation = Math.sin(i * 12.9898) * .5 + .5;
      newBranches.setColorAt(i, color.setRGB(k * (.94 + variation * .1), k, k * (.93 + (1 - variation) * .12)));
      if (i % 2 === 0) {
        interior.copy(m);
        interior.elements[12] *= .68; interior.elements[14] *= .68;
        newInner.setMatrixAt(innerIndex++, interior);
      }
      if (i % (model.frosted ? 2 : 4) === 0 && depth[i] > .3) {
        lift.makeTranslation(0, height * .003, 0);
        newSnow.setMatrixAt(snowIndex++, lift.multiply(m));
      }
    });
    newSnow.count = snowIndex;
    for (const mesh of [newBranches, newInner, newSnow, newWood]) mesh.castShadow = mesh.receiveShadow = true;
    const exact = next === 'ultra';
    newBranches.castShadow = exact; newShadow.castShadow = newShadow.visible = !exact; newShadow.userData.noAO = true;
    for (const mesh of [branches, innerFoliage, snowCaps, woodMesh, shadowProxy]) { if (mesh) { mesh.removeFromParent(); mesh.dispose(); } }
    root.add(newBranches, newInner, newWood, newShadow); snowBranches.add(newSnow);
    branches = newBranches; innerFoliage = newInner; snowCaps = newSnow; woodMesh = newWood; shadowProxy = newShadow; quality_ = next; currentModel = model;
  }

  function setPalette(name) {
    const colors = ornamentPalettes[name] || ornamentPalettes.classic;
    ornamentData.forEach(({ f, index, colorSlot }) => {
      color.setHex(colors[colorSlot]);
      if (f === 2) color.lerp(new THREE.Color(1, 1, 1), .75);
      balls[f].setColorAt(index, color);
    });
    balls.forEach(mesh => { if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; });
    decor.ribbon.color.setHex(colors[0]); decor.metal.color.setHex(colors[1]);
    starMaterial.color.copy(decor.metal.color);
  }
  let bulbColors = lightPalettes.warm;
  function setLightColor(name) {
    bulbColors = lightPalettes[name] || lightPalettes.warm;
    const mean = new THREE.Color(0, 0, 0);
    bulbColors.forEach(hex => mean.add(new THREE.Color(hex))); mean.multiplyScalar(1 / bulbColors.length);
    glowLights.forEach(light => light.color.copy(mean));
  }
  function animate(time, mode = 'twinkle', strength = 1) {
    let sum = 0;
    for (let i = 0; i < bulbCount; i++) {
      const level = lightLevel(time, mode, i);
      bulbs.setColorAt(i, color.setHex(bulbColors[i % bulbColors.length]).multiplyScalar(4 * level * strength)); sum += level;
    }
    bulbs.instanceColor.needsUpdate = true;
    glowLights.forEach(light => { light.intensity = 2.4 * sum / bulbCount * strength; });
  }
  setAppearance(quality, modelName); setPalette(palette); setLightColor(lightColor); animate(0);
  return {
    root, lights, ornaments, snowBranches, star,
    apply(settings) {
      setAppearance(treeDetail(settings), settings.treeModel);
      if (!root.visible) return;
      setPalette(settings.ornamentPalette); setLightColor(settings.lightColor);
      lights.visible = settings.lights; ornaments.visible = settings.treeOrnaments; snowBranches.visible = settings.treeSnow;
    },
    animate(time, mode, strength) { if (root.visible && lights.visible) animate(time, mode, strength); },
    get branchCount() { return branches?.count ?? 0; },
    get branchMatrixBytes() {
      return [branches, innerFoliage, snowCaps, woodMesh].reduce((bytes, mesh) => bytes + (mesh?.instanceMatrix.array.byteLength ?? 0), 0);
    }
  };
}
