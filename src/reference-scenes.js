import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { createDecoratedTree, lightPalettes } from './christmas-tree.js';
import { forestGroundHeight } from './forest-scene.js';
import { lightLevel } from './lighting.js';
import { TREE_MODELS } from './tree-models.js';
import { sceneBase } from './scene-registry.js';

// Les indices sont conservés pour les sauvegardes de l'ancienne collection JPEG.
export const referenceScenes = [
  { name: 'Refuge dans la forêt', scene: 'forest', kind: 'refuge', mood: 'blueHour', camera: [8, 3.5, 9, 0, 2, -9] },
  { name: 'Balcon au crépuscule', scene: 'night', kind: 'balcony', mood: 'blueHour', camera: [5, 2.8, 7, 0, 2, -8] },
  { name: 'Jardin d’hiver vitré', scene: 'cabin', kind: 'glasshouse', mood: 'blueHour', camera: [7, 3, 8, 0, 2, -2] },
  { name: 'Grand salon alpin', scene: 'cabin', kind: 'lounge', mood: 'blueHour', camera: [6, 3.2, 8, 0, 2, -2] },
  { name: 'Chalet illuminé', scene: 'night', kind: 'chalet', mood: 'blueHour', camera: [7, 3.2, 10, 0, 2, -8] },
  { name: 'Sentier des lanternes', scene: 'forest', kind: 'trail', mood: 'blueHour', camera: [0, 2.2, 7, 0, 2.8, -12] },
  { name: 'Village de Noël', scene: 'night', kind: 'village', mood: 'night', camera: [0, 2.3, 8, 0, 3, -15] },
  { name: 'Salon au coin du feu', scene: 'cabin', kind: 'fireside', mood: 'night', camera: [5, 2.8, 8, 0, 1.8, -2] },
  { name: 'Terrasse panoramique', scene: 'night', kind: 'terrace', mood: 'blueHour', camera: [5, 2.7, 6, 0, 2.5, -12] },
  { name: 'Refuge au bord du lac', scene: 'night', kind: 'lake', mood: 'dusk', camera: [5, 3.4, 11, 0, 1.9, -14] },
  { name: 'Table de fête', scene: 'cabin', kind: 'dining', mood: 'night', camera: [5.5, 3.2, 8, 0, 1.8, -.8] },
  { name: 'Chambre sous les combles', scene: 'cabin', kind: 'bedroom', hearth: false, mood: 'blueHour', camera: [5, 2.8, 8, 0, 1.8, -1] },
  { name: 'Salon face aux sapins', scene: 'cabin', kind: 'panorama', mood: 'blueHour', camera: [6, 2.8, 8, 0, 1.9, -2] },
  { name: 'Balcon des sommets', scene: 'night', kind: 'alpine', mood: 'blueHour', camera: [5, 2.7, 6, 0, 3, -15] },
  { name: 'Porche des guirlandes', scene: 'forest', kind: 'porch', mood: 'night', camera: [4, 2.4, 6, 0, 2, -10] },
  { name: 'Chalet sous les étoiles', scene: 'night', kind: 'starlit', mood: 'night', camera: [8, 3.6, 11, 0, 2, -9] }
];

export function referenceFor(settings) {
  return settings.scene === 'photo' ? referenceScenes[settings.photoIndex] : null;
}

export function sceneKind(settings) {
  return referenceFor(settings)?.scene ?? sceneBase(settings.scene);
}

export function createReferenceElements(scene, textures, recipe, { quality = 'medium', fireplace } = {}) {
  const root = new THREE.Group();
  root.name = `reference:${recipe.kind}`;
  scene.add(root);
  const wood = new THREE.MeshStandardMaterial({
    ...textures.pbr('planks', { tone: [.46, .3, .17], planks: 5, seed: 64 }, [3, 2]), roughness: .78
  });
  const darkWood = new THREE.MeshStandardMaterial({
    ...textures.pbr('bark', { seed: 65 }), color: 0x514333, roughness: .89
  });
  const snow = new THREE.MeshStandardMaterial({ ...textures.pbr('snow', {}, [5, 4]), roughness: .86 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xa88a54, roughness: .3, metalness: .85 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x252a2a, roughness: .4, metalness: .8 });
  const cloth = new THREE.MeshPhysicalMaterial({
    ...textures.pbr('fabric', { seed: 67 }, [3, 3]), color: 0xe1d7c4,
    roughness: .9, sheen: 1, sheenColor: 0xe8dccc, sheenRoughness: .8
  });
  const tartan = new THREE.MeshPhysicalMaterial({
    ...textures.pbr('fabric', { plaid: true, seed: 68 }, [1, 1.2]),
    roughness: .93, sheen: .8
  });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0xc9dbe0, roughness: .045, metalness: .05, transparent: true, opacity: .14,
    depthWrite: false, clearcoat: 1, envMapIntensity: 1.1, side: THREE.DoubleSide
  });
  const ceramic = new THREE.MeshPhysicalMaterial({ color: 0xf1e6d3, roughness: .18, clearcoat: 1 });
  const warm = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, .59, .23).multiplyScalar(3.5) });
  const bulbs = Array.from({ length: 5 }, () => new THREE.MeshBasicMaterial());
  const windowGlow = new THREE.MeshStandardMaterial({
    color: 0x4f3420, roughness: .55, emissive: 0xffad57, emissiveIntensity: .7
  });
  const lightObjects = [], trees = [], snowObstacles = [];
  const treeObstacles = [];
  let treesVisible = true;
  let couch;
  const mesh = (parent, geometry, material, x, y, z) => {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(x, y, z);
    object.castShadow = material !== glass && material !== warm;
    object.receiveShadow = true;
    parent.add(object);
    return object;
  };
  const box = (parent, w, h, d, x, y, z, material = wood, rounded = false) => {
    const geometry = rounded ? new RoundedBoxGeometry(w, h, d, 5, Math.min(.09, h / 3)) : new THREE.BoxGeometry(w, h, d);
    if (rounded && (material === cloth || material === tartan)) {
      const p = geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        if (p.getY(i) < 0) continue;
        const u = p.getX(i) / w, v = p.getZ(i) / d;
        const lift = Math.cos(u * Math.PI) * Math.cos(v * Math.PI);
        p.setY(i, p.getY(i) + lift * Math.min(.07, h * .18) + .008 * Math.sin(u * 27 + v * 18) * lift);
      }
      geometry.computeVertexNormals();
    }
    return mesh(parent, geometry, material, x, y, z);
  };
  function stringLights(parent, from, to, count = 32) {
    const group = new THREE.Group(); parent.add(group); lightObjects.push(group);
    const points = [];
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const point = new THREE.Vector3().lerpVectors(new THREE.Vector3(...from), new THREE.Vector3(...to), t);
      point.y -= Math.sin(t * Math.PI) * .35;
      points.push(point);
      const bulb = mesh(group, new THREE.SphereGeometry(.018, 8, 6), bulbs[i % bulbs.length], point.x, point.y, point.z);
      bulb.userData.noAO = true;
    }
    mesh(group, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), count * 2, .006, 4), iron, 0, 0, 0);
  }
  function lantern(parent, x, y, z) {
    const group = new THREE.Group(); parent.add(group); group.position.set(x, y, z); lightObjects.push(group);
    box(group, .26, .045, .26, 0, .05, 0, iron);
    box(group, .29, .045, .29, 0, .43, 0, iron);
    for (const sx of [-.11, .11]) for (const sz of [-.11, .11]) box(group, .015, .36, .015, sx, .24, sz, iron);
    box(group, .21, .33, .21, 0, .24, 0, glass);
    mesh(group, new THREE.CylinderGeometry(.035, .045, .2, 12), ceramic, 0, .16, 0);
    mesh(group, new THREE.SphereGeometry(.023, 8, 6), warm, 0, .28, 0).scale.y = 2;
    const light = new THREE.PointLight(0xffb568, 1.2, 3, 2);
    light.position.set(0, .3, 0); group.add(light);
  }
  function railing(parent, width, z, y = .1) {
    for (let x = -width / 2; x <= width / 2; x += .5) box(parent, .055, 1.08, .055, x, y + .54, z);
    for (const height of [.25, 1.08]) box(parent, width, .09, .12, 0, y + height, z);
    box(parent, width, .045, .15, 0, y + 1.15, z, snow, true);
    stringLights(parent, [-width / 2, y + 1, z + .07], [width / 2, y + 1, z + .07], 40);
  }
  function chair(parent, x, z, rotation = 0) {
    const group = new THREE.Group(); group.position.set(x, 0, z); group.rotation.y = rotation; parent.add(group);
    for (const sx of [-.3, .3]) for (const sz of [-.27, .27]) box(group, .07, .56, .07, sx, .28, sz);
    box(group, .72, .13, .72, 0, .58, 0, cloth, true);
    box(group, .68, .7, .12, 0, .94, -.3, wood, true).rotation.x = -.12;
    return group;
  }
  function table(parent, x, z, width = 2.2, length = 1.2, height = .75) {
    const group = new THREE.Group(); group.position.set(x, 0, z); parent.add(group);
    box(group, width, .13, length, 0, height, 0, wood, true);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(group, .12, height, .12, sx * (width / 2 - .15), height / 2, sz * (length / 2 - .15));
    return group;
  }
  function cup(parent, x, y, z) {
    mesh(parent, new THREE.CylinderGeometry(.09, .075, .14, 24, 1, true), ceramic, x, y + .07, z);
    mesh(parent, new THREE.TorusGeometry(.055, .012, 8, 20), ceramic, x + .1, y + .075, z);
    mesh(parent, new THREE.CylinderGeometry(.08, .08, .006, 24), new THREE.MeshStandardMaterial({ color: 0x332014, roughness: .24 }), x, y + .132, z);
  }
  function outdoorTree(parent, x, z, height = 4.4) {
    const tree = createDecoratedTree({ textures, quality, modelName: 'etages-emeraude', height, bulbs: 100 });
    tree.root.position.set(x, forestGroundHeight(x, z), z);
    parent.add(tree.root); trees.push(tree);
    treeObstacles.push({ x, z, y: tree.root.position.y, height,
      profile: TREE_MODELS.find(model => model.id === 'etages-emeraude').profile });
  }
  function house(x, z, width = 5, depth = 4, seed = 0) {
    const building = new THREE.Group();
    building.name = 'chalet-building';
    building.position.set(x, forestGroundHeight(x, z), z);
    root.add(building);
    const height = 2.9 + seed * .13;
    snowObstacles.push({ type: 'roof', x, z, y: building.position.y, eaves: height + .1,
      rise: width / 2 * Math.tan(.58), halfWidth: width / 2 + .45, halfDepth: depth / 2 + .55 });
    box(building, width, .32, depth, 0, .16, 0, darkWood);
    for (let y = .44; y < height; y += .22) {
      for (const sx of [-1, 1]) {
        const log = mesh(building, new THREE.CylinderGeometry(.12, .13, depth + .22, 12), darkWood, sx * width / 2, y, 0);
        log.rotation.x = Math.PI / 2;
      }
      box(building, width, .22, .2, 0, y, -depth / 2);
      for (const sx of [-1, 1]) box(building, width * .23, .22, .2, sx * width * .385, y, depth / 2);
    }
    box(building, width * .52, height - .3, .12, 0, (height + .3) / 2, depth / 2 - .18, wood);
    for (const sx of [-1, 1]) {
      const wx = sx * width * .29;
      box(building, .95, 1.05, .035, wx, 1.65, depth / 2 + .025, windowGlow);
      box(building, .95, 1.05, .02, wx, 1.65, depth / 2 + .1, glass);
      for (const dx of [-.5, 0, .5]) box(building, .045, 1.13, .06, wx + dx, 1.65, depth / 2 + .15, wood);
      for (const wy of [1.1, 1.65, 2.2]) box(building, 1.05, .045, .06, wx, wy, depth / 2 + .15);
    }
    box(building, .83, 2.1, .18, 0, 1.3, depth / 2 + .04, wood);
    mesh(building, new THREE.SphereGeometry(.035, 10, 8), brass, .3, 1.3, depth / 2 + .15);
    const slope = .58;
    const roofWidth = (width / 2 + .42) / Math.cos(slope);
    for (const sx of [-1, 1]) {
      const roof = box(building, roofWidth, .15, depth + 1, sx * (width / 4 + .16), height + .7, 0, wood);
      roof.rotation.z = -sx * slope;
      const cap = box(building, roofWidth + .05, .13, depth + 1.06, sx * (width / 4 + .16), height + .84, 0, snow, true);
      cap.rotation.z = -sx * slope;
    }
    const gable = new THREE.Shape();
    gable.moveTo(-width / 2, 0); gable.lineTo(width / 2, 0); gable.lineTo(0, width / 2 * Math.tan(slope)); gable.closePath();
    for (const sz of [-1, 1]) mesh(building, new THREE.ExtrudeGeometry(gable, { depth: .14, bevelEnabled: false }), wood, 0, height, sz * depth / 2);
    box(building, .54, 1.8, .6, -width * .28, height + 1.1, -.5, darkWood);
    box(building, .67, .12, .75, -width * .28, height + 2.03, -.5, snow, true);
    box(building, width + .8, .2, 1.4, 0, .23, depth / 2 + .6);
    box(building, 1.4, .15, .65, 0, .12, depth / 2 + 1.45, snow, true);
    stringLights(building, [-width / 2, height, depth / 2 + .18], [width / 2, height, depth / 2 + .18]);
    lantern(building, .7, .4, depth / 2 + .6);
    return building;
  }

  const kind = recipe.kind;
  if (['refuge', 'chalet', 'starlit', 'lake'].includes(kind)) {
    house(kind === 'lake' ? 1 : 0, kind === 'lake' ? -18 : -10, kind === 'refuge' ? 4 : 6, 4.6);
    if (kind !== 'refuge' && kind !== 'lake') outdoorTree(root, 4.7, -7, 4.2);
    railing(root, 7, kind === 'lake' ? -14 : -5);
  }
  if (kind === 'village') {
    for (let i = 0; i < 8; i++) {
      const side = i % 2 ? 1 : -1;
      const building = house(side * (7.6 + i * .18), -7 - Math.floor(i / 2) * 8, 5.8, 5.2, i % 3);
      building.rotation.y = -side * .18;
    }
    outdoorTree(root, 0, -16, 6);
    stringLights(root, [-8, 6, -8], [8, 6, -8], 48);
    stringLights(root, [-8, 6, -22], [8, 6, -22], 48);
  }
  if (kind === 'trail') {
    for (let i = 0; i < 8; i++) {
      const x = (i % 2 ? 1 : -1) * (3 + .3 * Math.sin(i)), z = -3 - i * 2.2;
      box(root, .1, 2.5, .1, x, 1.25, z, darkWood);
      lantern(root, x, 2, z);
    }
    stringLights(root, [-3, 3.4, -7], [3, 3.4, -7]);
  }
  if (['balcony', 'terrace', 'alpine', 'porch'].includes(kind)) {
    box(root, 12, .23, 10, 0, .12, 1);
    railing(root, 12, -3.8, .25);
    for (const x of [-5.5, 5.5]) box(root, .24, 5.3, .24, x, 2.85, -3.4);
    for (const x of [-1, 1]) {
      const roof = box(root, 6.4, .2, 11, x * 3, 5.6, 1); roof.rotation.z = -x * .28;
    }
    snowObstacles.push({ type: 'roof', x: 0, z: 1, y: 0, eaves: 4.8, rise: 1.7, halfWidth: 6.3, halfDepth: 5.5 });
    const coffee = table(root, -.4, -.4, 1.8, 1.1);
    chair(root, -2, .3, -.35); chair(root, 1.8, .1, .45);
    cup(coffee, -.45, .82, 0); cup(coffee, .4, .82, .15);
    lantern(coffee, 0, .82, -.25);
    house(kind === 'alpine' ? -7 : 5, -20, 5.2, 4.4);
    if (kind === 'terrace' || kind === 'balcony') outdoorTree(root, -4, -2, 3.5);
    if (kind === 'porch') stringLights(root, [-5, 4.6, -4], [5, 4.6, -4], 48);
    if (kind === 'alpine') {
      for (let i = 0; i < 4; i++) house(-11 + i * 7, -30 - i % 2 * 6, 3.8 + i * .3, 3.2);
      lantern(root, -5, .3, 1);
    }
    if (kind === 'terrace') {
      const lunch = table(root, 2.8, -1.4, 1.2, 1.2, .85);
      chair(root, 4.2, -1, Math.PI / 2);
      cup(lunch, .2, .92, .1);
    }
    if (kind === 'balcony') {
      railing(root, 4, 3.7, .25);
      stringLights(root, [-5.5, 4.8, -3.4], [-5.5, 4.8, 4], 28);
    }
  }
  let lake;
  if (kind === 'lake') {
    const ground = scene.children.find(object => object.name === 'snow-ground');
    if (ground) {
      const p = ground.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const distance = Math.hypot(p.getX(i) / 8.5, (-p.getY(i) + 5) / 10.2);
        if (distance < 1.05) p.setZ(i, Math.min(p.getZ(i), -.12 + Math.max(0, distance - .9) * 3));
      }
      p.needsUpdate = true;
      ground.geometry.computeVertexNormals();
    }
    lake = new Reflector(new THREE.CircleGeometry(8.5, 96), {
      color: 0xa4bdca, textureWidth: quality === 'high' ? 768 : 384, textureHeight: quality === 'high' ? 768 : 384,
      clipBias: .003
    });
    lake.name = 'reflecting-lake';
    lake.rotation.x = -Math.PI / 2; lake.position.set(0, .22, -5); lake.scale.y = 1.2;
    root.add(lake);
    for (let i = 0; i < 22; i++) {
      const angle = i / 22 * Math.PI * 2;
      const ice = mesh(root, new THREE.SphereGeometry(1, 16, 8), snow, Math.cos(angle) * 8.1, .23, -5 + Math.sin(angle) * 9.7);
      ice.scale.set(.6 + i % 3 * .3, .08, .8);
    }
  }
  if (fireplace) {
    const coffee = table(root, -.3, .6, 2.1, 1.1, .65);
    cup(coffee, -.6, .72, .1); cup(coffee, .6, .72, -.1);
    lantern(coffee, 0, .72, 0);
    if (kind === 'dining') {
      coffee.visible = false;
      const banquet = table(root, 0, .6, 2, 4.1, .9);
      box(banquet, .56, .014, 4.16, 0, .973, 0, tartan);
      for (let i = 0; i < 6; i++) {
        const side = i % 2 ? 1 : -1, z = -1.35 + Math.floor(i / 2) * 1.25;
        chair(root, side * 1.45, z + .6, side * Math.PI / 2);
        mesh(banquet, new THREE.CylinderGeometry(.25, .25, .025, 36), ceramic, side * .63, .99, z);
        mesh(banquet, new THREE.CylinderGeometry(.19, .19, .03, 36), ceramic, side * .63, 1.015, z);
        const goblet = mesh(banquet, new THREE.LatheGeometry([
          new THREE.Vector2(.06, 0), new THREE.Vector2(.012, .02), new THREE.Vector2(.012, .12),
          new THREE.Vector2(.075, .16), new THREE.Vector2(.085, .25)
        ], 24), glass, side * .55, 1, z - .36);
        goblet.material = glass;
        for (const dx of [-.3, .3]) box(banquet, .018, .014, .27, side * .63 + dx, 1, z, brass);
      }
      for (const z of [-1, 0, 1]) lantern(banquet, 0, .98, z);
    }
    if (kind === 'bedroom') {
      coffee.visible = false;
      box(root, 2.5, .4, 3.4, -.3, .28, .2, wood, true);
      box(root, 2.45, .38, 3.3, -.3, .65, .2, cloth, true);
      box(root, 2.5, .09, 2.2, -.3, .89, .7, tartan, true);
      box(root, 2.55, 1.1, .18, -.3, 1.04, -1.5, wood, true);
      for (const x of [-.9, .35]) {
        const pillow = box(root, 1.04, .25, .65, x, .98, -.95, cloth, true); pillow.rotation.x = -.16;
      }
      table(root, -2.3, -1, .7, .65, .65);
      lantern(root, -2.3, .73, -1);
      for (const side of [-1, 1]) {
        const roof = box(root, 8.4, .15, 12, side * 3.7, 5.5, 1);
        roof.rotation.z = -side * .55;
        stringLights(root, [side * 7, 3.6, -3.6], [0, 7.4, -3.6], 50);
      }
    }
    if (kind === 'lounge' || kind === 'panorama' || kind === 'glasshouse') {
      couch = new THREE.Group(); root.add(couch);
      couch.position.set(-3.2, 0, 1.8); couch.rotation.y = .3;
      box(couch, 3.1, .4, 1.15, 0, .42, 0, cloth, true);
      box(couch, 3.1, .85, .28, 0, .88, -.5, cloth, true);
      for (const x of [-1.45, 1.45]) box(couch, .24, .7, 1.2, x, .65, 0, cloth, true);
      for (const x of [-1, 0, 1]) box(couch, .94, .2, .95, x, .7, 0, cloth, true);
      box(couch, .8, .09, 1.25, -.85, .83, .03, tartan, true).rotation.z = -.08;
    }
    if (kind === 'glasshouse') {
      const frame = new THREE.Group(); frame.name = 'glasshouse-frame'; root.add(frame);
      for (const x of [-7, -3.5, 0, 3.5, 7]) box(frame, .08, 6.7, .08, x, 3.35, -3.75, iron);
      for (const y of [1.5, 4.1, 6.7]) box(frame, 14, .08, .08, 0, y, -3.75, iron);
      box(frame, 14, 6.5, .025, 0, 3.35, -3.8, glass);
      box(frame, 14, .025, 12, 0, 6.7, 1.8, glass);
      for (const x of [-7, 7]) box(frame, .025, 6.5, 12, x, 3.35, 1.8, glass);
      stringLights(frame, [-6.8, 6.3, -3.5], [6.8, 6.3, -3.5], 64);
    }
  }
  return {
    root,
    get snowObstacles() { return treesVisible ? [...snowObstacles, ...treeObstacles] : snowObstacles; },
    get branchMatrixBytes() { return trees.reduce((bytes, tree) => bytes + tree.branchMatrixBytes, 0); },
    apply(settings) {
      treesVisible = settings.landscapeTrees;
      lightObjects.forEach(object => { object.visible = settings.lights; });
      trees.forEach(tree => {
        tree.root.visible = settings.landscapeTrees;
        tree.apply({ ...settings, treeModel: 'etages-emeraude' });
        tree.root.visible = settings.landscapeTrees;
      });
      if (fireplace?.cabin) {
        fireplace.hearth.visible = recipe.hearth !== false && settings.hearthModel !== 'none';
        const { architecture, seats } = fireplace.cabin;
        architecture.logs.visible = kind !== 'glasshouse';
        architecture.ceiling.visible = !['glasshouse', 'bedroom'].includes(kind);
        architecture.beams.forEach(beam => { beam.visible = kind !== 'glasshouse'; });
        architecture.glazing.forEach(part => { part.visible = kind !== 'glasshouse'; });
        seats.visible = !['bedroom', 'dining'].includes(kind) && (!couch || settings.seatModel !== 'sofa');
        if (kind === 'bedroom') {
          fireplace.hemisphere.intensity = .22;
          fireplace.cabin.interiorLight.intensity = settings.lampModel === 'none' ? 0 : 18 * settings.cabinLight;
        }
      }
      if (couch) couch.visible = settings.seatModel === 'sofa';
    },
    animate(time, settings) {
      trees.forEach((tree, i) => {
        tree.animate(time, settings.lightAnimation, 1);
        const wind = settings.treeMotion ? settings.wind : 0;
        tree.root.rotation.z = .006 * wind * Math.sin(time * .7 + i * 1.9);
        tree.root.rotation.x = .004 * wind * Math.sin(time * .9 + i);
      });
      const colors = lightPalettes[settings.lightColor] || lightPalettes.warm;
      bulbs.forEach((material, i) => {
        material.color.setHex(colors[i % colors.length]).multiplyScalar(2.5 * lightLevel(time, settings.lightAnimation, i));
      });
    },
    dispose() { lake?.getRenderTarget().dispose(); }
  };
}
