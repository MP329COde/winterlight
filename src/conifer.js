import * as THREE from 'three';

// Conifères réalistes : tronc d'écorce texturée et branches formées de cartes d'aiguilles
// instanciées, disposées en verticilles retombants. Une couche de neige optionnelle se
// pose sur le dessus des branches. Toutes les instances d'un même rôle partagent un seul
// InstancedMesh pour limiter les appels de rendu.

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

// trees : [{ x, y, z, scale, rotation, seed }]
export function createConiferForest({ trees, cardsPerTree, snowFraction = .55, materials, cardGeometry }) {
  const total = trees.length * cardsPerTree;
  const snowEvery = snowFraction > 0 ? Math.max(1, Math.round(1 / snowFraction)) : 0;
  const snowCount = snowEvery ? trees.length * Math.ceil(cardsPerTree / snowEvery) : 0;
  const trunkGeometry = new THREE.CylinderGeometry(.06, .17, 1, 9, 1);
  trunkGeometry.translate(0, .5, 0);
  const trunks = new THREE.InstancedMesh(trunkGeometry, materials.bark, trees.length);
  const foliage = new THREE.InstancedMesh(cardGeometry, materials.needles, total);
  const snow = new THREE.InstancedMesh(cardGeometry, materials.snow, Math.max(1, snowCount));
  snow.count = snowCount;
  const tree = new THREE.Matrix4(), m = new THREE.Matrix4(), lift = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion(), position = new THREE.Vector3(), scaleV = new THREE.Vector3();
  const tint = new THREE.Color();
  let f = 0, s = 0;
  trees.forEach((t, index) => {
    quaternion.setFromAxisAngle(UP, t.rotation || 0);
    position.set(t.x, t.y || 0, t.z);
    scaleV.setScalar(t.scale);
    tree.compose(position, quaternion, scaleV);
    m.makeScale(t.trunkWidth || 1, 3.6 * .96, t.trunkWidth || 1);
    trunks.setMatrixAt(index, m.premultiply(tree));
    const cards = coniferCards({ cards: cardsPerTree, seed: t.seed ?? index + 1, height: 3.6, radius: 1.05 });
    const hue = (t.seed ?? index) * .618 % 1;
    cards.forEach((card, i) => {
      m.multiplyMatrices(tree, card);
      foliage.setMatrixAt(f, m);
      // Variation naturelle de teinte : plus sombre en bas et à l'intérieur.
      const height = i / cardsPerTree;
      tint.setRGB(.78 + .25 * height + hue * .08, .85 + .2 * height, .78 + .15 * height - hue * .06);
      foliage.setColorAt(f, tint);
      f++;
      if (snowEvery && i % snowEvery === 0) {
        lift.makeTranslation(0, .015, 0);
        snow.setMatrixAt(s++, lift.multiply(m));
      }
    });
  });
  trunks.castShadow = foliage.castShadow = snow.castShadow = true;
  trunks.receiveShadow = foliage.receiveShadow = snow.receiveShadow = true;
  return { trunks, foliage, snow, meshes: [trunks, foliage, snow], dispose() { trunkGeometry.dispose(); } };
}
