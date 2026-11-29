import * as THREE from 'three';
import { createTreeRelief, TREE_MODELS } from './tree-models.js';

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
    color: 0xc8d8c4
  });
  const snow = new THREE.MeshStandardMaterial({
    map: textures.needles({ snow: true, snowOnly: true }), alphaTest: .35, side: THREE.DoubleSide,
    roughness: .55, color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -2
  });
  const barkSet = textures.pbr('bark', {}, [2, 3]);
  const bark = new THREE.MeshStandardMaterial({ ...barkSet, roughness: 1 });
  return { needles, snow, bark };
}

const outdoorModels = TREE_MODELS.filter(model => model.outdoor);

// Échantillonne toute la collection admissible, mais plafonne les appels de rendu
// à six par peuplement, quel que soit le nombre d'arbres ou de modèles du catalogue.
function standPalette(random) {
  const count = Math.min(6, outdoorModels.length);
  return Array.from({ length: count }, (_, i) => {
    const first = Math.floor(i * outdoorModels.length / count);
    const end = Math.floor((i + 1) * outdoorModels.length / count);
    return outdoorModels[first + Math.floor(random() * (end - first))];
  });
}

export function createConiferForest({ textures, stands, throughWindow = false, viewerX = 0, viewerZ = 8 }) {
  const map = textures.conifers();
  const material = new THREE.MeshStandardMaterial({
    map, alphaTest: .38, side: THREE.DoubleSide, roughness: 1,
    envMapIntensity: throughWindow ? .05 : .6,
    // Dans les pièces, le reflet chaud de l'environnement ne remplace pas le ciel nocturne.
    ...(throughWindow && { emissiveMap: map, emissive: new THREE.Color(.045, .06, .085) })
  });
  const meshes = [], movingMeshes = [], obstacles = [];
  const matrix = new THREE.Matrix4(), scale = new THREE.Vector3();
  for (const { trees, quality, foreground = false } of stands) {
    const random = rng(trees[0]?.seed ?? 1);
    const palette = standPalette(random);
    const batches = new Map();
    trees.forEach((tree, i) => {
      const model = palette[i < palette.length ? i : Math.floor(random() * palette.length)];
      if (!batches.has(model)) batches.set(model, []);
      batches.get(model).push(tree);
    });
    for (const [model, instances] of batches) {
      const mesh = new THREE.InstancedMesh(createTreeRelief(model, quality), material, instances.length);
      mesh.name = `conifer:${model.id}`;
      mesh.castShadow = foreground;
      mesh.receiveShadow = true;
      instances.forEach((tree, i) => {
        const height = tree.scale * 3.6;
        const yaw = Math.atan2(viewerX - tree.x, viewerZ - tree.z) + .18 * Math.sin(tree.rotation);
        matrix.makeRotationY(yaw).scale(scale.setScalar(height)).setPosition(tree.x, tree.y, tree.z);
        mesh.setMatrixAt(i, matrix);
        if (foreground) obstacles.push({
          x: tree.x, y: tree.y, z: tree.z, height, profile: model.profile, maxRadius: height * Math.max(...model.profile)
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
      material.dispose(); // L'atlas appartient à TextureLibrary.
    }
  };
}
