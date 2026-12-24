import * as THREE from 'three';
import { windowGlass } from './life-outdoor.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { createDecoratedTree, lightPalettes, resolveLightPalette } from './christmas-tree.js';
import { forestGroundHeight } from './forest-scene.js';
import { lightLevel } from './lighting.js';
import { TREE_MODELS } from './tree-models.js';
import { sceneBase } from './scene-registry.js';
import { resolveDecorSettings } from './decor-models.js';
import { createSteam, createChimneySmoke } from './life-common.js';
import { createConiferForest } from './conifer.js';
import { enhanceMaterial } from './materials.js';
import { fbm } from './textures.js';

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

// Écarte les sapins instanciés (forêt, nuit) dont le pied tombe dans une emprise construite : leur
// instance est descendue sous le sol (le balancement du vent ne touche pas la translation).
function clearTreesFrom(scene, { minX, maxX, minZ, maxZ }) {
  scene.traverse(object => {
    if (!object.isInstancedMesh || !object.name.startsWith('conifer:')) return;
    const m = object.instanceMatrix.array;
    let changed = false;
    for (let i = 0; i < object.count; i++) {
      const o = i * 16, x = m[o + 12], z = m[o + 14], reach = Math.min(1.5, Math.abs(m[o + 5]) * .12);
      if (x > minX - reach && x < maxX + reach && z > minZ - reach && z < maxZ + reach && m[o + 13] > -500) {
        m[o + 13] -= 1000; changed = true;
      }
    }
    if (changed) object.instanceMatrix.needsUpdate = true;
  });
}

// Jardin d'hiver : ses parois latérales sont vitrées, mais le chalet de base ne modélise le
// paysage que derrière le mur du fond (z < −4). Sans ce complément, la vitre de côté laisse voir
// le dôme du ciel sous l'horizon : un « sol » gris uniforme et plat, coupé d'une bande grise.
// Neige et sapins prolongent donc le paysage du chalet sur les côtés (même relief derrière le
// mur du fond, glissé juste dessous pour ne pas le doubler).
function createSideLandscape(parent, textures, quality) {
  const cabinHeight = (x, z) => {
    const y = -(z + 24), distance = Math.max(0, y - 2);
    return -.05 + (fbm(x * .08 + 7, y * .08 + 7, [60, 60], 4, 5) - .4) * .25 * Math.min(1, distance)
      + Math.pow(distance / 20, 2) * 4 * fbm(x * .04, y * .04, [30, 30], 3, 6);
  };
  const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  // Congères et ondulations sur les côtés seulement (rien sous la verrière ni derrière le mur du fond).
  const heightAt = (x, z) => cabinHeight(x, z) - .03 + smooth(-3, 1, z) * smooth(8.5, 13, Math.abs(x))
    * ((fbm(x * .09 + 3, z * .09 + 3, [40, 40], 3, 2) - .35) * .7 + Math.pow(Math.max(0, Math.abs(x) - 12) / 25, 2) * 2.5);
  const W = 140, D = 74, z0 = -44;
  const geometry = new THREE.PlaneGeometry(W, D, 140, 74);
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, heightAt(p.getX(i), z0 + D / 2 - p.getY(i)));
  geometry.computeVertexNormals();
  const ground = new THREE.Mesh(geometry, enhanceMaterial(new THREE.MeshStandardMaterial({
    ...textures.pbr('snow', {}, [20, 10]), color: 0xdfe8f2, roughness: .9 }), { glints: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(0, 0, z0 + D / 2);
  ground.receiveShadow = true; ground.name = 'glasshouse-side-ground'; ground.raycast = () => {};
  parent.add(ground);
  let state = 4242;
  const rand = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const trees = [];
  const plant = (n, x0, x1, z1, z2) => {
    for (let i = 0; i < n; i++) {
      const x = x0 + rand() * (x1 - x0), z = z1 + rand() * (z2 - z1);
      trees.push({ x, z, y: heightAt(x, z) - .1, scale: .75 + rand() * .7 + Math.max(0, Math.abs(x) - 15) * .02, rotation: rand() * 6.3, seed: 900 + trees.length });
    }
  };
  plant(34, -36, -10, -7, 24); plant(26, 10, 36, -7, 24);
  // Lisière lointaine à gauche, au-delà de la forêt du chalet (x < −16).
  plant(24, -42, -17, -32, -7); plant(14, 17, 42, -32, -7);
  const forest = createConiferForest({ textures, stands: [{ trees, quality, foreground: true }], throughWindow: true });
  forest.meshes.forEach(mesh => { mesh.raycast = () => {}; });
  parent.add(...forest.meshes);
  return {
    setTreesVisible: forest.setTreesVisible,
    dispose() { forest.dispose(); geometry.dispose(); ground.material.dispose(); }
  };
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
  // Faïence émaillée : glaçure épaisse (vernis), légère teinte crème, reflets nets.
  const ceramic = new THREE.MeshPhysicalMaterial({ color: 0xeee2cc, roughness: .32, clearcoat: 1, clearcoatRoughness: .06 });
  const stoneware = new THREE.MeshPhysicalMaterial({ color: 0x7b3a2a, roughness: .45, clearcoat: .8, clearcoatRoughness: .12 });
  const coffeeMaterial = new THREE.MeshPhysicalMaterial({ color: 0x2a160b, roughness: .08, clearcoat: 1, clearcoatRoughness: .02 });
  // Cire : diffusion sous la surface imitée par une émission chaude atténuée (bougie allumée).
  const wax = new THREE.MeshPhysicalMaterial({ color: 0xf2e7d2, roughness: .5, sheen: .5, sheenColor: 0xffe6c2,
    emissive: 0xff9a40, emissiveIntensity: .35 });
  const turned = new THREE.MeshStandardMaterial({
    ...textures.pbr('planks', { tone: [.36, .22, .12], planks: 1, seed: 66 }, [1, 2]), roughness: .62
  });
  const socketMaterial = new THREE.MeshStandardMaterial({ color: 0x1d2a1e, roughness: .55, metalness: .2 });
  const warm = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, .59, .23).multiplyScalar(3.5) });
  const bulbs = Array.from({ length: 5 }, () => new THREE.MeshBasicMaterial());
  const windowGlow = new THREE.MeshStandardMaterial({
    color: 0x4f3420, roughness: .55, emissive: 0xffad57, emissiveIntensity: .7
  });
  const paneReflection = windowGlass();
  const lightObjects = [], trees = [], snowObstacles = [];
  // Vie : vapeur des tasses, fumée des cheminées (horloge avancée par animate).
  const lifeTime = { value: 0 };
  // La cabane lointaine de la forêt de base ferait doublon avec les chalets du décor.
  const baseHut = scene.getObjectByName?.('life-distant-cabin');
  if (baseHut && recipe.kind !== 'trail') baseHut.visible = false;
  // Ampoules de guirlande : regroupées en une instance par teinte (quelques appels de dessin
  // pour des centaines d'ampoules), positionnées une fois la scène composée.
  const bulbSlots = [];
  const treeObstacles = [];
  let treesVisible = true;
  let couch, sideLandscape = null;
  const lathe = (points, segments = 32) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments);
  // Profils tournés partagés : paroi, lèvre arrondie et fond, comme une pièce réelle.
  const mugGeometry = lathe([[0, 0], [.058, 0], [.064, .006], [.068, .03], [.07, .118], [.067, .124], [.062, .12],
    [.06, .03], [.056, .014], [0, .014]], 40);
  const mugHandle = new THREE.TorusGeometry(.032, .008, 10, 24, Math.PI * 1.25);
  mugHandle.rotateZ(-Math.PI * .62);
  const coffeeDisc = new THREE.CircleGeometry(.061, 32); coffeeDisc.rotateX(-Math.PI / 2);
  const plateGeometry = lathe([[0, 0], [.17, 0], [.19, .008], [.24, .02], [.255, .026], [.25, .03], [.22, .024],
    [.18, .012], [0, .012]], 48);
  const gobletGeometry = lathe([[0, 0], [.055, 0], [.058, .004], [.012, .018], [.009, .11], [.03, .13], [.07, .17],
    [.082, .24], [.08, .245], [.077, .24], [.066, .172], [.026, .136], [0, .132]], 32);
  const candleGeometry = lathe([[0, 0], [.036, 0], [.036, .17], [.033, .178], [.024, .172], [.003, .175], [0, .175]], 20);
  const flameGeometry = lathe([[0, 0], [.012, .012], [.016, .03], [.012, .05], [.005, .068], [0, .078]], 12);
  const chairLeg = lathe([[0, 0], [.028, 0], [.03, .02], [.024, .2], [.03, .4], [.034, .48], [.032, .5], [0, .5]], 12);
  const tableLeg = lathe([[0, 0], [.045, 0], [.05, .03], [.04, .25], [.052, .5], [.058, .62], [.055, .68], [0, .68]], 14);
  const sofaFoot = lathe([[0, 0], [.035, 0], [.045, .08], [.05, .12], [0, .12]], 12);
  const pillowGeometry = new RoundedBoxGeometry(.46, .42, .14, 4, .06);
  {
    // Coussin bombé : le centre gonfle, les coins restent pincés.
    const p = pillowGeometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / .23, v = p.getY(i) / .21;
      const puff = Math.max(0, 1 - u * u) * Math.max(0, 1 - v * v);
      p.setZ(i, p.getZ(i) * (.55 + puff * 1.1));
    }
    pillowGeometry.computeVertexNormals();
  }
  const mesh = (parent, geometry, material, x, y, z) => {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(x, y, z);
    object.castShadow = material !== glass && material !== warm && material !== paneReflection;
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
  // Lots numérotés (lantern-1, chair-2…) : chaque objet du décor a un nom stable et unique.
  const serial = {};
  const numbered = (group, kind) => { group.name = `${kind}-${serial[kind] = (serial[kind] ?? 0) + 1}`; return group; };
  function stringLights(parent, from, to, count = 32) {
    const group = numbered(new THREE.Group(), 'string-lights'); parent.add(group); lightObjects.push(group);
    const points = [];
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const point = new THREE.Vector3().lerpVectors(new THREE.Vector3(...from), new THREE.Vector3(...to), t);
      point.y -= Math.sin(t * Math.PI) * .35;
      points.push(point);
      bulbSlots.push({ parent: group, position: point, color: i % bulbs.length, seed: i });
    }
    mesh(group, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), count * 2, .006, 4), iron, 0, 0, 0);
  }
  function lantern(parent, x, y, z, power = 1.2, reach = 3) {
    const group = numbered(new THREE.Group(), 'lantern'); parent.add(group); group.position.set(x, y, z); lightObjects.push(group);
    box(group, .26, .045, .26, 0, .05, 0, iron);
    box(group, .29, .045, .29, 0, .43, 0, iron);
    for (const sx of [-.11, .11]) for (const sz of [-.11, .11]) box(group, .015, .36, .015, sx, .24, sz, iron);
    box(group, .21, .33, .21, 0, .24, 0, glass);
    mesh(group, candleGeometry, wax, 0, .06, 0);
    const flame = mesh(group, flameGeometry, warm, 0, .245, 0);
    flame.castShadow = false; flame.userData.noAO = true;
    const light = new THREE.PointLight(0xffb568, power, reach, 2);
    light.position.set(0, .3, 0); group.add(light);
  }
  function railing(parent, width, z, y = .1) {
    for (let x = -width / 2; x <= width / 2; x += .5) box(parent, .055, 1.08, .055, x, y + .54, z);
    for (const height of [.25, 1.08]) box(parent, width, .09, .12, 0, y + height, z);
    box(parent, width, .045, .15, 0, y + 1.15, z, snow, true);
    stringLights(parent, [-width / 2, y + 1, z + .07], [width / 2, y + 1, z + .07], 40);
  }
  function chair(parent, x, z, rotation = 0) {
    const group = numbered(new THREE.Group(), 'chair'); group.position.set(x, 0, z); group.rotation.y = rotation; parent.add(group);
    // Pieds tournés légèrement évasés, ceinture, coussin rembourré et dossier à barreaux.
    for (const sx of [-.29, .29]) for (const sz of [-.26, .26]) {
      const leg = mesh(group, chairLeg, turned, sx, 0, sz);
      leg.rotation.set(sz * .12, 0, -sx * .12);
    }
    box(group, .66, .07, .62, 0, .5, 0, wood, true);
    box(group, .68, .11, .66, 0, .59, .01, cloth, true);
    const back = new THREE.Group(); back.position.set(0, .55, -.29); back.rotation.x = -.1; group.add(back);
    for (const sx of [-.29, .29]) box(back, .055, .62, .055, sx, .31, 0, wood, true);
    box(back, .64, .1, .05, 0, .58, 0, wood, true);
    for (const sx of [-.15, 0, .15]) box(back, .04, .42, .025, sx, .3, 0, wood, true);
    return group;
  }
  function table(parent, x, z, width = 2.2, length = 1.2, height = .75) {
    const group = numbered(new THREE.Group(), 'table'); group.position.set(x, 0, z); parent.add(group);
    // Plateau épais aux chants arrondis, ceinture en retrait et pieds tournés.
    box(group, width, .07, length, 0, height - .035, 0, wood, true);
    box(group, width - .3, .1, length - .3, 0, height - .12, 0, wood);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = mesh(group, tableLeg, turned, sx * (width / 2 - .17), 0, sz * (length / 2 - .17));
      leg.scale.y = (height - .07) / .68;
    }
    return group;
  }
  let cups = 0;
  function cup(parent, x, y, z) {
    // Mug en grès : paroi épaisse (profil tourné avec lèvre et fond), anse, café au fond.
    const material = cups++ % 2 ? stoneware : ceramic;
    mesh(parent, mugGeometry, material, x, y, z);
    const handle = mesh(parent, mugHandle, material, x + .078, y + .065, z);
    handle.scale.set(1, 1.15, 1);
    mesh(parent, coffeeDisc, coffeeMaterial, x, y + .1, z).castShadow = false;
    const steam = createSteam(lifeTime, { opacity: recipe.scene === 'cabin' ? .08 : .12 });
    steam.position.set(x, y + .11, z); parent.add(steam);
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
    // Fenêtres : lueur intérieure, vitre bleutée, cadre en saillie, croisillons, appui enneigé, volets.
    // Les pièces en bois (cadres, croisillons, appuis, volets) sont fusionnées en un seul mesh.
    const trim = [], pane = new THREE.MeshStandardMaterial({ color: 0x1c2d3a, roughness: .08, metalness: 0,
      transparent: true, opacity: .45, depthWrite: false });
    const part = (w, h, d, x, y, z) => trim.push(new THREE.BoxGeometry(w, h, d).translate(x, y, z));
    for (const sx of [-1, 1]) {
      const wx = sx * width * .29, fz = depth / 2 + .07;
      box(building, .85, .95, .035, wx, 1.65, depth / 2 + .025, windowGlow);
      box(building, .85, .95, .02, wx, 1.65, depth / 2 + .085, pane);
      // Vitre réfléchissante par-dessus la lueur : ciel et lune en reflet (voir windowGlass).
      box(building, .85, .95, .02, wx, 1.65, depth / 2 + .1, paneReflection).renderOrder = 2;
      for (const jx of [-.45, .45]) part(.05, 1.05, .08, wx + jx, 1.65, fz);
      for (const jy of [-.5, .5]) part(.95, .05, .08, wx, 1.65 + jy, fz);
      part(.03, .95, .04, wx, 1.65, depth / 2 + .1);
      part(.85, .03, .04, wx, 1.65, depth / 2 + .1);
      part(1.1, .05, .15, wx, 1.1, depth / 2 + .075);
      for (const jx of [-.62, .62]) part(.26, 1.12, .035, wx + jx, 1.65, depth / 2 + .06);
      box(building, 1.0, .05, .12, wx, 1.15, depth / 2 + .08, snow, true);
    }
    mesh(building, mergeGeometries(trim), wood, 0, 0, 0);
    // Porte en planches verticales de teintes variées, encadrée, avec linteau et seuil.
    [0xffffff, 0xf2ece4, 0xe6dccb, 0xf4efe6, 0xd9cdb8].forEach((tint, i) => {
      const plank = wood.clone(); plank.color.setHex(tint);
      box(building, .166, 2.1, .18, -.332 + i * .166, 1.3, depth / 2 + .04, plank);
    });
    for (const sx of [-1, 1]) box(building, .08, 2.2, .16, sx * .455, 1.35, depth / 2 + .08, wood);
    box(building, 1, .1, .16, 0, 2.4, depth / 2 + .08, wood);
    box(building, .92, .05, .22, 0, .355, depth / 2 + .13, wood);
    mesh(building, new THREE.SphereGeometry(.035, 10, 8), brass, .3, 1.3, depth / 2 + .15);
    box(building, .035, .2, .02, .3, 1.3, depth / 2 + .13, brass);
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
    const smoke = createChimneySmoke(lifeTime, { scale: .8 + seed * .05 });
    smoke.position.set(-width * .28, height + 2.12, -.5); building.add(smoke);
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
    // Aucun sapin de la forêt ne doit pousser à travers le plancher, la rambarde ou l'auvent.
    clearTreesFrom(scene, { minX: -6.6, maxX: 6.6, minZ: -5, maxZ: 7 });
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
    // Suspension sous l'auvent : la terrasse reste chaleureuse face à la nuit bleue.
    lantern(root, -.4, 3.7, -.6, 9, 9);
    box(root, .02, 2, .02, -.4, 5.14, -.6, iron);
    if (kind !== 'porch') stringLights(root, [-5.4, 4.75, -3.4], [5.4, 4.75, -3.4], 56);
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
    // Le ciel est dessiné au plan lointain (xyww) : la projection oblique du miroir le découpe et
    // le reflet montrait un ciel noir entre les sapins. Pendant le rendu du reflet, le fond prend
    // la teinte de l'horizon (brouillard de l'ambiance), assombrie par l'eau.
    const renderReflection = lake.onBeforeRender, reflectedSky = new THREE.Color();
    lake.onBeforeRender = (renderer, scene, camera, ...rest) => {
      const background = scene.background;
      reflectedSky.copy(scene.fog?.color ?? new THREE.Color(0x3a3f4c)).multiplyScalar(1.6);
      scene.background = reflectedSky;
      try { renderReflection.call(lake, renderer, scene, camera, ...rest); } finally { scene.background = background; }
    };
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
    // Les tasses de la table basse fument déjà : pas de troisième tasse sur l'âtre.
    if (fireplace.cocoa) fireplace.cocoa.visible = kind === 'dining' || kind === 'bedroom';
    if (kind === 'dining') {
      coffee.visible = false;
      const banquet = table(root, 0, .6, 2, 4.1, .9);
      box(banquet, .56, .014, 4.16, 0, .973, 0, tartan);
      for (let i = 0; i < 6; i++) {
        const side = i % 2 ? 1 : -1, z = -1.35 + Math.floor(i / 2) * 1.25;
        chair(root, side * 1.45, z + .6, side * Math.PI / 2);
        mesh(banquet, plateGeometry, ceramic, side * .63, .98, z);
        mesh(banquet, plateGeometry, ceramic, side * .63, .995, z).scale.setScalar(.76);
        mesh(banquet, gobletGeometry, glass, side * .55, .98, z - .36).castShadow = false;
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
      couch = new THREE.Group(); couch.name = 'daybed'; root.add(couch);
      couch.position.set(-3.2, 0, 1.8); couch.rotation.y = .3;
      // Socle sur pieds de bois, coussins d'assise et de dossier séparés (coutures visibles
      // entre eux), accoudoirs rembourrés, plaid et coussins décoratifs.
      for (const sx of [-1.4, 1.4]) for (const sz of [-.45, .45]) mesh(couch, sofaFoot, turned, sx, 0, sz);
      box(couch, 3.1, .3, 1.1, 0, .27, 0, cloth, true);
      box(couch, 3.1, .62, .24, 0, .74, -.46, cloth, true);
      for (const x of [-1.43, 1.43]) box(couch, .26, .62, 1.16, x, .5, 0, cloth, true);
      for (const x of [-.87, 0, .87]) box(couch, .86, .2, .9, x, .52, .06, cloth, true);
      for (const x of [-.87, 0, .87]) {
        const pad = box(couch, .84, .5, .2, x, .86, -.27, cloth, true); pad.rotation.x = -.2;
      }
      for (const [x, ry] of [[-1.05, .25], [1.02, -.3]]) {
        const pillow = mesh(couch, pillowGeometry, tartan, x, .78, -.08);
        pillow.rotation.set(-.35, ry, 0);
      }
      box(couch, .8, .05, 1.2, -.6, .64, .08, tartan, true).rotation.z = -.05;
    }
    if (kind === 'glasshouse') {
      const frame = new THREE.Group(); frame.name = 'glasshouse-frame'; root.add(frame);
      // Verrière posée au bord du plancher (x = ±7,5) : la caméra du décor (x = 7) restait sinon
      // dans l'épaisseur de la paroi de droite, vue par la tranche comme une bande grise.
      for (const x of [-7.5, -3.75, 0, 3.75, 7.5]) box(frame, .08, 6.7, .08, x, 3.35, -3.75, iron);
      for (const y of [1.5, 4.1, 6.7]) box(frame, 15, .08, .08, 0, y, -3.75, iron);
      // Montants et traverses des parois latérales : sans eux, un pan de 12 m ne se lit pas comme du verre.
      for (const x of [-7.5, 7.5]) {
        for (const z of [0, 3.9, 7.75]) box(frame, .08, 6.7, .08, x, 3.35, z, iron);
        for (const y of [1.5, 4.1, 6.7]) box(frame, .08, .08, 11.5, x, y, 2, iron);
      }
      // Verre des baies : aucune diffusion propre (une vitre claire ne prend pas la lumière de la
      // pièce), seulement une légère absorption et le reflet spéculaire. L'ancien verre « teinté »
      // (diffus bleu-gris, opacité .14) étalait un voile gris uniforme sur tout le paysage, surtout
      // sur les parois latérales vues de biais.
      const paneGlass = new THREE.MeshPhysicalMaterial({
        color: 0x000000, roughness: .04, metalness: 0, transparent: true, opacity: .06,
        depthWrite: false, envMapIntensity: .6, side: THREE.DoubleSide
      });
      box(frame, 15, 6.5, .025, 0, 3.35, -3.8, paneGlass).castShadow = false;
      box(frame, 15, .025, 12, 0, 6.7, 1.8, paneGlass).castShadow = false;
      for (const x of [-7.5, 7.5]) box(frame, .025, 6.5, 12, x, 3.35, 1.8, paneGlass).castShadow = false;
      // Reflet de la pièce dans la verrière (carte cubique de la scène, life-glass.js) : fond et
      // parois latérales, côté intérieur.
      if (fireplace.reflections) {
        for (const [x, z, ry, w] of [[0, -3.786, 0, 15], [-7.486, 1.8, Math.PI / 2, 12], [7.486, 1.8, -Math.PI / 2, 12]]) {
          const pane = new THREE.Group(); pane.position.set(x, 3.35, z); pane.rotation.y = ry; frame.add(pane);
          fireplace.reflections.addPane(pane, w, 6.5, 0);
        }
      }
      stringLights(frame, [-7.3, 6.3, -3.5], [7.3, 6.3, -3.5], 64);
      sideLandscape = createSideLandscape(root, textures, quality);
    }
  }
  if (bulbSlots.length) {
    // Ampoule miniature (verre en goutte orienté vers le bas) et douille sombre.
    const bulbGeometry = lathe([[0, -.034], [.006, -.032], [.012, -.025], [.015, -.015], [.014, -.004], [.009, .002], [.007, .004], [0, .004]], 10);
    const socketGeometry = new THREE.CylinderGeometry(.0075, .0085, .016, 8);
    socketGeometry.translate(0, .011, 0);
    root.updateMatrixWorld(true);
    const toRoot = root.matrixWorld.clone().invert();
    const group = new THREE.Group(); group.name = 'string-light-bulbs'; root.add(group); lightObjects.push(group);
    const local = new THREE.Matrix4(), tilt = new THREE.Quaternion(), euler = new THREE.Euler(), unit = new THREE.Vector3(1, 1, 1);
    const matrices = bulbSlots.map(({ parent, position, seed }) => {
      euler.set(Math.sin(seed * 1.7) * .3, 0, Math.sin(seed * 2.3) * .3);
      local.compose(position, tilt.setFromEuler(euler), unit);
      return new THREE.Matrix4().multiplyMatrices(toRoot, parent.matrixWorld).multiply(local);
    });
    bulbs.forEach((material, color) => {
      const slots = matrices.filter((_, i) => bulbSlots[i].color === color);
      const instances = new THREE.InstancedMesh(bulbGeometry, material, slots.length);
      slots.forEach((m, i) => instances.setMatrixAt(i, m));
      instances.userData.noAO = true;
      group.add(instances);
    });
    const sockets = new THREE.InstancedMesh(socketGeometry, socketMaterial, matrices.length);
    matrices.forEach((m, i) => sockets.setMatrixAt(i, m));
    group.add(sockets);
  }
  return {
    root,
    get snowObstacles() { return treesVisible ? [...snowObstacles, ...treeObstacles] : snowObstacles; },
    get branchMatrixBytes() { return trees.reduce((bytes, tree) => bytes + tree.branchMatrixBytes, 0); },
    apply(settings) {
      treesVisible = settings.landscapeTrees;
      sideLandscape?.setTreesVisible(settings.landscapeTrees);
      lightObjects.forEach(object => { object.visible = settings.lights; });
      trees.forEach(tree => {
        tree.root.visible = settings.landscapeTrees;
        tree.apply({ ...settings, treeModel: 'etages-emeraude' });
        tree.root.visible = settings.landscapeTrees;
      });
      // Un modèle personnalisé se comporte comme sa base intégrée (decorBase).
      const decor = resolveDecorSettings(settings);
      if (fireplace?.cabin) {
        fireplace.hearth.visible = recipe.hearth !== false && decor.hearthModel !== 'none';
        const { architecture, seats } = fireplace.cabin;
        architecture.logs.visible = kind !== 'glasshouse';
        architecture.ceiling.visible = !['glasshouse', 'bedroom'].includes(kind);
        architecture.beams.forEach(beam => { beam.visible = kind !== 'glasshouse'; });
        architecture.glazing.forEach(part => { part.visible = kind !== 'glasshouse'; });
        seats.visible = !['bedroom', 'dining'].includes(kind) && (!couch || decor.seatModel !== 'sofa');
        if (kind === 'bedroom') {
          fireplace.hemisphere.intensity = .22;
          fireplace.cabin.interiorLight.intensity = decor.lampModel === 'none' ? 0 : 18 * settings.cabinLight;
        }
      }
      if (couch) couch.visible = decor.seatModel === 'sofa';
    },
    animate(time, settings) {
      lifeTime.value = time;
      trees.forEach((tree, i) => {
        tree.animate(time, settings.lightAnimation, 1);
        const wind = settings.treeMotion ? settings.wind : 0;
        tree.root.rotation.z = .006 * wind * Math.sin(time * .7 + i * 1.9);
        tree.root.rotation.x = .004 * wind * Math.sin(time * .9 + i);
      });
      const colors = resolveLightPalette(settings.lightColor, settings.lightCustomColors);
      bulbs.forEach((material, i) => {
        material.color.setHex(colors[i % colors.length]).multiplyScalar(2.5 * lightLevel(time, settings.lightAnimation, i));
      });
    },
    dispose() { lake?.getRenderTarget().dispose(); sideLandscape?.dispose(); }
  };
}
