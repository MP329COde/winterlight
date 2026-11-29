import * as THREE from 'three';
import { TREE_MODELS, crownRadius } from './tree-models.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const UP = new THREE.Vector3(0, 1, 0);

export function createCardGeometry() {
  // Carte pivotant à sa base, légèrement cintrée pour accrocher la lumière.
  const geometry = new THREE.PlaneGeometry(1, 1, 1, 4);
  geometry.translate(0, .5, 0);
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    p.setZ(i, -.12 * y * y);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9 >>> 0) / 4294967296);
}

// Génère les matrices des cartes d'un arbre (repère local, base du tronc à l'origine).
export function coniferCards({ height = 3.6, radius = 1.05, cards = 200, seed = 1, base = .45 }) {
  const random = rng(seed * 7919 + 13);
  const matrices = [];
  const basis = new THREE.Matrix4(), scale = new THREE.Matrix4();
  const dir = new THREE.Vector3(), side = new THREE.Vector3(), normal = new THREE.Vector3();
  for (let i = 0; i < cards; i++) {
    const t = Math.pow((i + random()) / cards, .85);
    const y = base + t * (height - base) * .97;
    const envelope = radius * Math.pow(1 - t, .95) + .08;
    const azimuth = i * 2.39996 + random() * .6;
    const droop = .15 + .35 * (1 - t) + random() * .2;
    const length = envelope * (.75 + random() * .4);
    dir.set(Math.cos(azimuth) * Math.cos(droop), -Math.sin(droop) + .1, Math.sin(azimuth) * Math.cos(droop)).normalize();
    side.crossVectors(dir, UP).normalize();
    const roll = (random() - .5) * .7;
    side.applyAxisAngle(dir, roll);
    normal.crossVectors(side, dir).normalize();
    basis.makeBasis(side, dir, normal);
    const width = length * (.55 + random() * .3);
    scale.makeScale(width, length, 1);
    const m = new THREE.Matrix4().multiplyMatrices(basis, scale);
    m.setPosition(0, y, 0);
    matrices.push(m);
  }
  return matrices;
}

export function createConiferMaterials(textures) {
  const needles = new THREE.MeshStandardMaterial({
    map: textures.needles(), alphaTest: .45, side: THREE.DoubleSide, roughness: 1, metalness: 0, envMapIntensity: .6,
    color: 0xffffff
  });
  const snow = new THREE.MeshStandardMaterial({
    map: textures.needles({ snow: true, snowOnly: true }), alphaTest: .35, side: THREE.DoubleSide,
    roughness: .55, color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -2
  });
  snow.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', `
      #ifdef USE_COLOR_ALPHA
        vColor = vec4(1.0);
      #elif defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)
        vColor = vec3(1.0);
      #endif
    `);
  };
  snow.customProgramCacheKey = () => 'untinted-tree-snow';
  const barkSet = textures.pbr('bark', {}, [2, 3]);
  const bark = new THREE.MeshStandardMaterial({ ...barkSet, roughness: 1 });
  return { needles, snow, bark };
}

const outdoorModels = TREE_MODELS.filter(model => model.outdoor);

export function createConiferGeometry(model, quality = 'medium') {
  const budget = { low: 150, medium: 420, high: 960 }[quality];
  const random = rng(TREE_MODELS.indexOf(model) * 7919 + 31);
  const card = createCardGeometry();
  const foliage = [], deposits = [], branches = [];
  const twig = new THREE.CylinderGeometry(.002, .006, 1, 5).translate(0, .5, 0);
  const direction = new THREE.Vector3(), side = new THREE.Vector3(), normal = new THREE.Vector3();
  const matrix = new THREE.Matrix4(), basis = new THREE.Matrix4(), scale = new THREE.Matrix4();
  for (let i = 0; i < budget; i++) {
    const t = .08 + .89 * Math.pow((i + random()) / budget, .9);
    const angle = i * 2.399963 + random() * .9;
    const radius = crownRadius(model, t) * (.87 + .13 * Math.sin(angle * 3 + t * 17));
    const reach = .28 + random() * .5;
    const pitch = -.22 + t * .35 + (random() - .5) * .3;
    direction.set(Math.cos(angle), pitch, Math.sin(angle)).normalize();
    side.crossVectors(direction, UP).normalize();
    side.applyAxisAngle(direction, (random() - .5) * 1.3);
    normal.crossVectors(side, direction).normalize();
    basis.makeBasis(side, direction, normal);
    const length = radius * (1 - reach) * (.8 + random() * .4);
    matrix.multiplyMatrices(basis, scale.makeScale(length * (.65 + random() * .4), length, 1));
    matrix.setPosition(Math.cos(angle) * radius * reach, t, Math.sin(angle) * radius * reach);
    foliage.push(card.clone().applyMatrix4(matrix));
    if (i % 8 === 0) {
      matrix.multiplyMatrices(basis, scale.makeScale(1 - t * .7, radius * .92, 1 - t * .7));
      matrix.setPosition(0, t, 0);
      branches.push(twig.clone().applyMatrix4(matrix));
    }
    if (model.interior === false && i % 3 === 0) {
      const snow = foliage.at(-1).clone().translate(0, .006, 0);
      deposits.push(snow);
    }
  }
  const leaves = mergeGeometries(foliage);
  const trunk = new THREE.CylinderGeometry(.004, .022, .94, quality === 'low' ? 6 : 10).translate(0, .47, 0);
  const parts = [leaves, mergeGeometries([trunk, ...branches])];
  if (deposits.length) parts.push(mergeGeometries(deposits));
  const geometry = mergeGeometries(parts, true);
  [...foliage, ...deposits, ...branches, ...parts, card, trunk, twig].forEach(g => g.dispose());
  geometry.computeBoundingSphere();
  return geometry;
}

export function createConiferForest({ textures, stands, throughWindow = false, viewerX = 0, viewerZ = 8 }) {
  const materials = createConiferMaterials(textures);
  materials.needles.roughness = .72;
  materials.needles.envMapIntensity = throughWindow ? .08 : .65;
  materials.bark.envMapIntensity = throughWindow ? .08 : .5;
  materials.snow.envMapIntensity = throughWindow ? .08 : .5;
  materials.needles.emissive.setRGB(.008, .012, .019);
  const meshes = [], movingMeshes = [], obstacles = [];
  const matrix = new THREE.Matrix4(), scale = new THREE.Vector3(), tint = new THREE.Color();
  for (const { trees, quality, foreground = false } of stands) {
    const random = rng(trees[0]?.seed ?? 1);
    const offset = Math.floor(random() * outdoorModels.length);
    const batches = new Map();
    trees.forEach((tree, i) => {
      const model = outdoorModels[(i + offset) % outdoorModels.length];
      if (!batches.has(model)) batches.set(model, []);
      batches.get(model).push(tree);
    });
    for (const [model, instances] of batches) {
      const mesh = new THREE.InstancedMesh(createConiferGeometry(model, quality),
        [materials.needles, materials.bark, materials.snow], instances.length);
      mesh.name = `conifer:${model.id}`;
      mesh.castShadow = foreground;
      mesh.receiveShadow = true;
      instances.forEach((tree, i) => {
        const height = tree.scale * 3.6;
        const yaw = tree.rotation + Math.atan2(viewerX - tree.x, viewerZ - tree.z) * .1;
        const breadth = .8 + random() * .38;
        matrix.makeRotationY(yaw).scale(scale.set(height * breadth, height, height * (.83 + random() * .34))).setPosition(tree.x, tree.y, tree.z);
        mesh.setMatrixAt(i, matrix);
        const [r, g, b] = model.tint;
        const light = .78 + random() * .35;
        tint.setRGB(r / g * light, light, b / g * light);
        mesh.setColorAt(i, tint);
        if (foreground) obstacles.push({
          x: tree.x, y: tree.y, z: tree.z, height, profile: model.profile, maxRadius: height * Math.max(...model.profile) * 1.2
        });
      });
      meshes.push(mesh);
      if (foreground) {
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        movingMeshes.push(mesh);
      }
    }
  }
  const snowObstacles = [...obstacles];
  let visible = true, moving = false;
  function animateTrees(time, wind) {
    if (!visible || (!wind && !moving)) return;
    for (const mesh of movingMeshes) {
      const matrices = mesh.instanceMatrix.array;
      for (let i = 0; i < matrices.length; i += 16) {
        const phase = matrices[i + 12] * .3 + matrices[i + 14] * .18;
        const gust = wind ? Math.sin(time * .7 + phase) + .25 * Math.sin(time * 1.13 + phase * 1.7) : 0;
        // Cisaillement de l'axe vertical : la base reste plantée, la cime oscille.
        const sway = wind ? wind * .032 * matrices[i + 5] * gust : 0;
        matrices[i + 4] = sway;
        matrices[i + 6] = sway * .25;
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    moving = !!wind;
  }
  function setTreesVisible(value) {
    if (value === visible) return;
    if (!value) animateTrees(0, 0);
    visible = value;
    meshes.forEach(mesh => { mesh.visible = value; });
    snowObstacles.length = 0;
    if (value) snowObstacles.push(...obstacles);
  }
  return {
    meshes, animateTrees, setTreesVisible, snowObstacles,
    dispose() {
      meshes.forEach(mesh => { mesh.removeFromParent(); mesh.dispose(); mesh.geometry.dispose(); });
      Object.values(materials).forEach(material => material.dispose());
    }
  };
}
