import * as THREE from 'three';
import { TREE_MODELS, crownRadius } from './tree-models.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { foliageShading } from './surface-detail.js';

const UP = new THREE.Vector3(0, 1, 0);

export function createCardGeometry(detailed = false) {
  // Carte pivotant à sa base, légèrement cintrée pour accrocher la lumière.
  const geometry = new THREE.PlaneGeometry(1, 1, detailed ? 2 : 1, 4);
  geometry.translate(0, .5, 0);
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    p.setZ(i, -.12 * y * y + (detailed ? .11 * Math.abs(p.getX(i)) * Math.sin(y * Math.PI) : 0));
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

export function createConiferMaterials(textures, species = null, volumetric = false) {
  const options = species ? { species, fir: true, seed: 9 } : {};
  const needles = new THREE.MeshStandardMaterial({
    vertexColors: volumetric, map: volumetric ? null : textures.needles(options),
    normalMap: species && !volumetric ? textures.needles({ ...options, channel: 'normal' }) : null,
    roughnessMap: species && !volumetric ? textures.needles({ ...options, channel: 'roughness' }) : null,
    normalScale: new THREE.Vector2(.24, .24),
    alphaTest: volumetric ? 0 : species ? .32 : .45, alphaToCoverage: !!species && !volumetric,
    side: THREE.DoubleSide, roughness: volumetric ? .58 : species ? .82 : 1, metalness: 0, envMapIntensity: species ? .7 : .6,
    color: 0xffffff
  });
  const snow = new THREE.MeshStandardMaterial({
    map: textures.needles({ ...options, snow: true, snowOnly: true }), alphaTest: species ? .3 : .35, alphaToCoverage: !!species, side: THREE.DoubleSide,
    roughness: .78, color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -2
  });
  snow.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 wlSnowPos;')
      .replace('#include <color_vertex>', `
      #ifdef USE_COLOR_ALPHA
        vColor = vec4(1.0);
      #elif defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)
        vColor = vec3(1.0);
      #endif
    `)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wlSnowP = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          wlSnowP = instanceMatrix * wlSnowP;
        #endif
        wlSnowPos = (modelMatrix * wlSnowP).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 wlSnowPos;
        float wlSnowHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        float wlSnowNoise3(vec3 p) {
          vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
          return mix(mix(mix(wlSnowHash(i), wlSnowHash(i + vec3(1, 0, 0)), f.x), mix(wlSnowHash(i + vec3(0, 1, 0)), wlSnowHash(i + vec3(1, 1, 0)), f.x), f.y),
                     mix(mix(wlSnowHash(i + vec3(0, 0, 1)), wlSnowHash(i + vec3(1, 0, 1)), f.x), mix(wlSnowHash(i + vec3(0, 1, 1)), wlSnowHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
        }`)
      .replace('#include <alphatest_fragment>', `
        // La neige ne tient que sur les faces tournées vers le ciel : la normale monde (côté vu)
        // efface le dépôt sur les faces verticales et dessous, avec un bord irrégulier et doux.
        vec3 wlSnowN = normalize(vNormal) * (gl_FrontFacing ? 1. : -1.);
        float wlSnowUp = (vec4(wlSnowN, 0.) * viewMatrix).y;
        float wlSnowNoise = wlSnowNoise3(wlSnowPos * 26.) * .65 + wlSnowNoise3(wlSnowPos * 8.) * .35;
        float wlSnowHold = smoothstep(-.35, .3, wlSnowUp + (wlSnowNoise - .5) * .45);
        // Paquets : le dépôt ne suit pas tout le rameau, il s'accroche par plaques aux bords fondus.
        diffuseColor.a *= wlSnowHold * smoothstep(.36, .62, wlSnowNoise);
        // Blanc légèrement bleuté (la neige n'est jamais blanc pur), un peu plus dense au cœur du dépôt.
        diffuseColor.rgb *= vec3(.8, .85, .93) * (.88 + .12 * wlSnowHold);
        #include <alphatest_fragment>`)
      .replace('#include <opaque_fragment>', `
        {
          // Diffusion sous la surface : la lumière ressort bleutée, adoucit l'ombre propre du dépôt.
          vec3 wlLit = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
          outgoingLight += diffuseColor.rgb * vec3(.5, .68, 1.) * wlLit * .22;
          // Paillettes : quelques grains de glace renvoient la lumière directe, selon l'angle de vue.
          vec3 wlCell = floor(wlSnowPos * 90.);
          vec3 wlView = normalize(cameraPosition - wlSnowPos);
          float wlGlint = smoothstep(.994, 1., wlSnowHash(wlCell + floor(wlView * 7.)));
          outgoingLight += wlGlint * reflectedLight.directDiffuse * 5.;
        }
        #include <opaque_fragment>`);
  };
  snow.customProgramCacheKey = () => 'untinted-tree-snow-v2';
  const barkSet = textures.pbr('bark', {}, [2, 3]);
  const bark = new THREE.MeshStandardMaterial({ ...barkSet, roughness: 1 });
  return { needles, snow, bark };
}


export function createNeedleShootGeometry(species, quality = 'high') {
  const positions = [], colors = [], indices = [];
  const detail = { low: .2, medium: .38, high: .65, ultra: 1 }[quality];
  const random = rng(71), base = new THREE.Color(species === 'spruce' ? 0x345b48 : species === 'pine' ? 0x354d1d : 0x224821);
  const tip = new THREE.Color(species === 'spruce' ? 0x739688 : 0x648445);
  const axis = new THREE.Vector3(), side = new THREE.Vector3(), normal = new THREE.Vector3(), c = new THREE.Color();
  function needle(origin, direction, length, width) {
    axis.copy(direction).normalize();
    side.crossVectors(axis, new THREE.Vector3(0, 0, 1)).normalize();
    normal.crossVectors(axis, side).normalize();
    const start = positions.length / 3;
    for (const [along, lateral, ridge] of [[0, 0, 0], [.45, -1, 0], [.48, 0, .35], [.45, 1, 0], [1, 0, 0]]) {
      const p = origin.clone().addScaledVector(axis, along * length).addScaledVector(side, lateral * width).addScaledVector(normal, ridge * width);
      positions.push(p.x, p.y, p.z);
      c.copy(base).lerp(tip, along * .7 + random() * .14);
      colors.push(c.r, c.g, c.b);
    }
    for (const i of [0, 1, 2, 0, 2, 3, 1, 4, 2, 2, 4, 3]) indices.push(start + i);
  }
  const stems = [];
  function shoot(start, direction, length, levels) {
    const stem = new THREE.CylinderGeometry(.0018, .004, length, detail < .5 ? 3 : 5, 1, true);
    stem.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, direction));
    stem.translate(start.x + direction.x * length / 2, start.y + direction.y * length / 2, start.z + direction.z * length / 2);
    const bark = new THREE.Color(0x635039), stemColors = [];
    for (let i = 0; i < stem.attributes.position.count; i++) stemColors.push(bark.r, bark.g, bark.b);
    stem.setAttribute('color', new THREE.Float32BufferAttribute(stemColors, 3)); stems.push(stem);
    levels = Math.max(3, Math.round(levels * detail));
    const sideways = new THREE.Vector3().crossVectors(direction, new THREE.Vector3(0, 0, 1)).normalize();
    for (let i = 0; i < levels; i++) {
      const t = (i + .5) / levels, origin = start.clone().addScaledVector(direction, t * length);
      const radial = species === 'spruce' ? 4 : species === 'pine' ? 5 : 2;
      for (let j = 0; j < radial; j++) {
        const angle = species === 'spruce' || species === 'pine' ? j * Math.PI * 2 / radial + i * 2.4 : j * Math.PI + (random() - .5) * .5;
        const d = sideways.clone().applyAxisAngle(direction, angle).addScaledVector(direction, species === 'pine' ? .9 : .38).normalize();
        needle(origin, d, (species === 'pine' ? .24 : species === 'cedar' ? .13 : .17) * (.8 + random() * .4),
          (species === 'pine' ? .0045 : .011) / Math.sqrt(detail));
      }
    }
  }
  shoot(new THREE.Vector3(), new THREE.Vector3(0, 1, 0), 1, species === 'pine' ? 18 : 32);
  for (let i = 0; i < 4; i++) for (const sign of [-1, 1]) {
    const t = .2 + i * .17;
    shoot(new THREE.Vector3(0, t, 0), new THREE.Vector3(sign * .65, .75, (i % 2 ? 1 : -1) * .12).normalize(),
      .3 * (1 - t * .5), species === 'pine' ? 5 : 8);
  }
  const foliage = new THREE.BufferGeometry();
  foliage.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  foliage.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  foliage.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(positions.length / 3 * 2), 2));
  foliage.setIndex(indices); foliage.computeVertexNormals();
  const geometry = mergeGeometries([foliage, ...stems]);
  foliage.dispose(); stems.forEach(stem => stem.dispose());
  return geometry;
}

export function branchPoint(branch, reach, target = new THREE.Vector3()) {
  const { angle, length, y, droop, lift } = branch;
  return target.set(Math.cos(angle) * length * reach,
    y + length * (-droop * reach * reach + lift * Math.pow(reach, 4)),
    Math.sin(angle) * length * reach);
}

// Budget de cartes d'un modèle : branchDensity multiplie les rameaux, dans la limite d'un
// plafond temps réel (×1,6 au plus, 3 600 cartes au total). À appeler par chaque appelant de
// treeBranchMatrices qui dimensionne ses instances sur le budget.
export const MAX_TREE_CARDS = 3600;
export function treeCardBudget(model, budget) {
  const density = model.branchDensity ?? 1;
  if (density === 1) return budget;
  return Math.max(16, Math.min(Math.round(budget * Math.min(density, 1.6)), Math.max(budget, MAX_TREE_CARDS)));
}

// Squelette stable entre niveaux de détail : les suspensions ne flottent pas au changement de LOD.
// trunkHeight : les étages (en nombre inchangé) occupent la couronne au-dessus du fût nu ;
// branchDensity : plus ou moins de branches par étage.
export function treeSkeleton(model, height = 1) {
  const random = rng(model.seed * 7919 + 3), branches = [];
  const bare = model.trunkHeight ?? 0, density = model.branchDensity ?? 1;
  for (let tier = 0; tier < model.tiers; tier++) {
    const t = bare + (1 - bare) * (.12 + .85 * tier / model.tiers);
    const natural = Math.round(5 + (1 - t) * (model.species === 'pine' ? 3 : 6));
    const count = density === 1 ? natural : Math.max(2, Math.round(natural * density));
    for (let j = 0; j < count; j++) {
      const angle = j / count * Math.PI * 2 + tier * 2.399963 + random() * .25;
      const level = t + (random() - .5) * .018;
      const length = height * Math.max(crownRadius(model, level), .22 * (1 - level)) * (1 - model.irregularity * random());
      branches.push({ t: level, y: level * height, angle, length,
        droop: model.droop * (1 - t * .7), lift: .12 + t * .18 });
    }
    for (let i = 0; i < 6; i++) {
      const t = .94 + i * .009;
      branches.push({ t, y: t * height, angle: i * 2.4, length: height * (1 - t) * .5, droop: -.45, lift: .3 });
    }
  }
  return branches;
}

export function treeBranchMatrices(model, height, budget) {
  const skeleton = treeSkeleton(model, height), random = rng(model.seed * 3571 + 11);
  const needle = model.needleLength ?? 1, spread = Math.sqrt(needle);
  const cards = [], depth = [], wood = [];
  const up = new THREE.Vector3(0, 1, 0), direction = new THREE.Vector3(), side = new THREE.Vector3(), normal = new THREE.Vector3();
  const basis = new THREE.Matrix4(), scale = new THREE.Matrix4(), p = new THREE.Vector3(), end = new THREE.Vector3();
  skeleton.forEach((branch, index) => {
    for (let k = 0; k < 3; k++) {
      branchPoint(branch, k / 3, p); branchPoint(branch, (k + 1) / 3, end);
      direction.subVectors(end, p);
      const length = direction.length(); direction.normalize();
      side.crossVectors(direction, up).normalize(); normal.crossVectors(side, direction);
      basis.makeBasis(side, direction, normal);
      const width = height * (.001 + .0023 * (1 - branch.t)) * (1 - k * .22);
      wood.push(new THREE.Matrix4().multiplyMatrices(basis, scale.makeScale(width, length, width)).setPosition(p));
    }
    const count = Math.floor(budget * (index + 1) / skeleton.length) - cards.length;
    for (let j = 0; j < count; j++) {
      const reach = .14 + .84 * (j + .5) / count;
      branchPoint(branch, reach, p); branchPoint(branch, Math.min(1, reach + .08), end);
      direction.subVectors(end, p).normalize();
      direction.applyAxisAngle(up, (j % 2 ? 1 : -1) * (.38 + random() * .6));
      direction.y += .18 + random() * .5; direction.normalize();
      side.crossVectors(direction, up).normalize();
      side.applyAxisAngle(direction, (j % 3 - 1) * .72 + (random() - .5) * .4);
      normal.crossVectors(side, direction).normalize();
      basis.makeBasis(side, direction, normal);
      const length = Math.max(height * .025 * Math.min(1, (1 - branch.t) / .1),
        branch.length * model.shoot * (1.2 - reach * .45) * (.85 + random() * .3));
      // needleLength : cartes allongées dans l'axe du rameau, élargies d'autant moins (aiguilles plus longues,
      // rameau à peine plus épais).
      if (needle === 1) cards.push(new THREE.Matrix4().multiplyMatrices(basis, scale.makeScale(length * .82, length, length)).setPosition(p));
      else cards.push(new THREE.Matrix4().multiplyMatrices(basis,
        scale.makeScale(length * .82 * spread, length * needle, length * spread)).setPosition(p));
      depth.push(reach);
    }
  });
  cards[cards.length - 1].makeScale(height * .065, height * .065, height * .065).setPosition(0, height * .935, 0);
  return { cards, depth, wood, skeleton };
}

// Enveloppe d'un conifère de forêt (rayon / hauteur) : contrairement aux vignettes des sapins
// décorés, un épicéa ou un sapin en peuplement est le plus large à la base de sa couronne,
// qui descend souvent presque jusqu'au sol ; seuls certains sujets dégagent un bas de fût.
export function forestCrown(model) {
  const peak = Math.max(...model.profile);
  const radius = THREE.MathUtils.clamp(peak * .68, .16, model.species === 'pine' ? .25 : .22);
  const natural = [.02, .05, .09, .14, .2][model.seed % 5] + (model.species === 'pine' ? .18 : 0);
  // Fût nu (trunkHeight) : la base de couronne naturelle est reportée au-dessus, comme le profil.
  const bare = model.trunkHeight ?? 0, base = bare > 0 ? bare + (1 - bare) * natural : natural;
  return { radius, base, at(t) {
    if (t < base) return 0;
    const s = (t - base) / (1 - base);
    const shape = .9 + .2 * crownRadius(model, t) / peak;
    return radius * Math.pow(1 - s, model.species === 'pine' ? .55 : .95) * shape;
  } };
}

// Couronne opaque : plans verticaux croisés autour du tronc, découpés selon l'enveloppe et
// texturés par une masse de ramure (textures.crown). Chaque face a sa propre normale, orientée
// vers l'extérieur et un peu vers le haut, pour un éclairage de volume et non de carton plat.
function crownShell(model, quality) {
  const crown = forestCrown(model);
  const planes = { low: 2, medium: 2, high: 3 }[quality], rows = { low: 8, medium: 12, high: 16 }[quality];
  const positions = [], normals = [], uvs = [], indices = [];
  for (let p = 0; p < planes; p++) {
    const angle = p * Math.PI / planes + model.seed * .37 + .3;
    const ax = Math.cos(angle), az = Math.sin(angle), nx = -az, nz = ax;
    for (const face of [1, -1]) {
      const start = positions.length / 3;
      for (let r = 0; r <= rows; r++) {
        const v = r / rows, t = crown.base * .92 + v * (1 - crown.base * .92);
        // Largeur un peu supérieure à l'enveloppe : les bords déchiquetés de la texture la ramènent.
        const half = Math.max(crown.at(Math.max(t, crown.base)) * 1.12, .004);
        for (const u of [0, .5, 1]) {
          const x = (u * 2 - 1) * half;
          positions.push(ax * x, t, az * x);
          const out = u * 2 - 1;
          const n = new THREE.Vector3(ax * out * .75 + nx * face * (1 - Math.abs(out)) * .8, .38, az * out * .75 + nz * face * (1 - Math.abs(out)) * .8).normalize();
          normals.push(n.x, n.y, n.z);
          uvs.push(u, v);
        }
      }
      for (let r = 0; r < rows; r++) for (let c = 0; c < 2; c++) {
        const a = start + r * 3 + c, b = a + 1, d = a + 3, e = a + 4;
        if (face > 0) indices.push(a, b, e, a, e, d); else indices.push(a, e, b, a, d, e);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

// Groupes : 0 aiguilles, 1 bois, 2 dépôts de neige (modèles givrés), 3 couronne opaque.
// crownOnly : arbres vus à travers une fenêtre, réduits à la couronne opaque et au fût ; la scène
// intérieure n'a alors pas à compiler les programmes des cartes d'aiguilles et des dépôts de neige.
export function createConiferGeometry(model, quality = 'medium', { crownOnly = false } = {}) {
  // La couronne opaque porte la masse : les rameaux ne dessinent plus que les pointes et le relief.
  const budget = { low: 90, medium: 240, high: 520 }[quality];
  const card = createCardGeometry(quality === 'high');
  const foliage = [], deposits = [], branches = [];
  // Rameaux ouverts (sans bouchons) : invisibles à distance, ils doublaient le coût des arbres extérieurs.
  const twig = new THREE.CylinderGeometry(.65, 1, 1, quality === 'high' ? 5 : 3, 1, true).translate(0, .5, 0);
  const woodStep = { low: 4, medium: 3, high: 2 }[quality];
  const { cards, wood, skeleton } = treeBranchMatrices(model, 1, treeCardBudget(model, budget));
  // Les rameaux suivent l'enveloppe de forêt : resserrés horizontalement sur la couronne opaque,
  // ils n'en dépassent que par leurs pointes ; ceux sous la base de la couronne sont rabattus.
  const crown = forestCrown(model), squeeze = new THREE.Matrix4(), point = new THREE.Vector3();
  const fit = (matrix, t) => {
    point.setFromMatrixPosition(matrix);
    const source = Math.max(crownRadius(model, t), .05), target = Math.max(crown.at(Math.max(t, crown.base + .02)), .03);
    const k = THREE.MathUtils.clamp(target / source, .35, 1.4);
    return squeeze.makeScale(k, 1, k).multiply(matrix);
  };
  cards.forEach((matrix, i) => {
    const t = THREE.MathUtils.clamp(new THREE.Vector3().setFromMatrixPosition(matrix).y, 0, 1);
    const placed = card.clone().applyMatrix4(fit(matrix, t));
    foliage.push(placed);
    if (model.frosted && i % 3 === 0) deposits.push(placed.clone().translate(0, .006, 0));
  });
  wood.forEach((matrix, i) => {
    const t = THREE.MathUtils.clamp(new THREE.Vector3().setFromMatrixPosition(matrix).y, 0, 1);
    if (i % woodStep === 0 && t > crown.base) branches.push(twig.clone().applyMatrix4(fit(matrix, t)));
  });
  void skeleton;
  const leaves = mergeGeometries(foliage);
  // Fût visible seulement sous la couronne (dans la couronne, il traverserait les plans croisés).
  const bole = Math.min(.94, crown.base + .08);
  const trunk = new THREE.CylinderGeometry(.016 * (1 - bole) + .003, .016, bole, quality === 'low' ? 6 : 10).translate(0, bole / 2, 0);
  const parts = crownOnly ? [trunk] : [leaves, mergeGeometries([trunk, ...branches])];
  if (deposits.length && !crownOnly) parts.push(mergeGeometries(deposits));
  const shell = crownShell(model, quality);
  parts.push(shell);
  const geometry = mergeGeometries(parts, true);
  if (crownOnly) geometry.groups[0].materialIndex = 1;
  geometry.groups.at(-1).materialIndex = 3;
  [...foliage, ...deposits, ...branches, ...parts, card, trunk, twig].forEach(g => g.dispose());
  geometry.computeBoundingSphere();
  return geometry;
}

export function createConiferForest({ textures, stands, throughWindow = false, viewerX = 0, viewerZ = 8 }) {
  const speciesMaterials = new Map();
  function materialsFor(species) {
    if (!speciesMaterials.has(species)) {
      const materials = createConiferMaterials(textures, species);
      materials.needles.envMapIntensity = throughWindow ? .08 : .65;
      materials.bark.envMapIntensity = throughWindow ? .08 : .5;
      materials.snow.envMapIntensity = throughWindow ? .08 : .5;
      materials.needles.emissive.setRGB(.008, .012, .019);
      // Paysage d'hiver : neige posée sur le dessus des rameaux, contre-jour lunaire, teinte par arbre.
      foliageShading(materials.needles, { snow: throughWindow ? .7 : .82, translucency: throughWindow ? .15 : .4,
        silver: species === 'fir' ? .3 : .12, variation: .18 });
      // Neige des rameaux : plutôt que de blanchir tout un rameau tourné vers le ciel, elle tient en
      // paquets (bruit fin en espace monde) et garde un blanc bleuté plus sourd que le blanc pur.
      const needleHook = materials.needles.onBeforeCompile, needleKey = materials.needles.customProgramCacheKey();
      materials.needles.onBeforeCompile = (shader, renderer) => {
        needleHook(shader, renderer);
        shader.fragmentShader = shader.fragmentShader.replace('diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .9, .96), snowMask);', `
          float wlClump = smoothstep(.42, .66, wlFNoise(wlFoliagePos * 34.) * .65 + wlPatch * .35);
          snowMask *= wlClump;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.76, .81, .9) * (.92 + .08 * wlClump), snowMask);`);
      };
      materials.needles.customProgramCacheKey = () => `${needleKey}|snow-clumps`;
      // Couronne opaque : masse de ramure peinte (neige comprise), qui cache le fût.
      materials.crown = new THREE.MeshStandardMaterial({ map: textures.crown?.({ species, seed: 3 }) ?? null, alphaTest: .5,
        alphaToCoverage: true, roughness: .88, metalness: 0, envMapIntensity: throughWindow ? .08 : .55 });
      materials.crown.emissive.setRGB(.006, .009, .015);
      foliageShading(materials.crown, { translucency: throughWindow ? .1 : .3, variation: .2 });
      const crownHook = materials.crown.onBeforeCompile;
      materials.crown.onBeforeCompile = (shader, renderer) => {
        // La teinte propre à chaque arbre ne colore pas la neige peinte dans la texture.
        // La neige peinte (texels clairs) est reprise ici : teinte bleutée et non blanc pur, dessus du
        // coussin plus clair, lèvre inférieure arrondie dans sa propre ombre (bords doux), paillettes.
        shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
          float wlSnowCover = 0.;
          #ifdef USE_MAP
            vec2 wlGx = dFdx(vMapUv), wlGy = dFdy(vMapUv);
            float wlDv = max(length(vec2(wlGx.y, wlGy.y)), 1. / 2048.) * 1.6;
            wlSnowCover = smoothstep(.2, .45, dot(diffuseColor.rgb, vec3(.333)));
            if (wlSnowCover > .01) {
              vec4 wlAbove = textureGrad(map, vMapUv + vec2(0., wlDv), wlGx, wlGy);
              vec4 wlBelow = textureGrad(map, vMapUv - vec2(0., wlDv * 1.5), wlGx, wlGy);
              float wlTop = 1. - smoothstep(.2, .45, dot(wlAbove.rgb, vec3(.333))) * step(.3, wlAbove.a);
              float wlLip = 1. - smoothstep(.2, .45, dot(wlBelow.rgb, vec3(.333))) * step(.3, wlBelow.a);
              vec3 wlSnow = diffuseColor.rgb * vec3(.8, .85, .93) * (1. + .14 * wlTop - .4 * wlLip);
              diffuseColor.rgb = mix(diffuseColor.rgb, wlSnow, wlSnowCover);
            }
          #endif
          #if defined( USE_COLOR )
            diffuseColor.rgb *= mix(vColor, vec3(1.), wlSnowCover);
          #endif`).replace('#include <opaque_fragment>', `
          if (wlSnowCover > 0.) {
            vec3 wlView = normalize(cameraPosition - wlFoliagePos);
            float wlH = fract(sin(dot(floor(wlFoliagePos * 60.) + floor(wlView * 6.), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
            outgoingLight += smoothstep(.995, 1., wlH) * wlSnowCover * reflectedLight.directDiffuse * 5.;
          }
          #include <opaque_fragment>`);
        crownHook(shader, renderer);
      };
      const crownKey = materials.crown.customProgramCacheKey;
      materials.crown.customProgramCacheKey = () => `${crownKey()}|untinted-snow-v2`;
      speciesMaterials.set(species, materials);
    }
    return speciesMaterials.get(species);
  }
  const meshes = [], movingMeshes = [], obstacles = [];
  const matrix = new THREE.Matrix4(), scale = new THREE.Vector3(), tint = new THREE.Color();
  // Relu à chaque construction : l'éditeur met TREE_MODELS à jour à chaud.
  const outdoorModels = TREE_MODELS.filter(model => model.outdoor);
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
      const materials = materialsFor(model.species);
      const mesh = new THREE.InstancedMesh(createConiferGeometry(model, quality, { crownOnly: throughWindow }),
        [materials.needles, materials.bark, materials.snow, materials.crown], instances.length);
      mesh.name = `conifer:${model.id}`;
      mesh.castShadow = foreground && !throughWindow;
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
      speciesMaterials.forEach(materials => Object.values(materials).forEach(material => material.dispose()));
    }
  };
}
