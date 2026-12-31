import * as THREE from 'three';
import { snowDepthUniforms } from './snow-accumulation.js';
import { TREE_MODELS, crownRadius } from './tree-models.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { foliageShading } from './surface-detail.js';
import { createForestTreeGeometry } from './forest-tree.js';
import { createForestTreeMaterials } from './forest-tree-materials.js';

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


// Aiguilles par essence : couleurs, longueur et largeur (en longueurs de pousse), aiguilles par palier
// (radial), paliers (levels) ; comb : en peigne avec dessus redressé ; round : tout autour du rameau.
export const NEEDLE_STYLES = {
  fir: { base: 0x1a3c1b, tip: 0x6f9447, length: .112, width: .0084, radial: 3, levels: 42, comb: true },
  spruce: { base: 0x345b48, tip: 0x739688, length: .15, width: .0082, radial: 4, levels: 34, round: true },
  cedar: { base: 0x1a3c1b, tip: 0x648445, length: .12, width: .0086, radial: 3, levels: 36 },
  pine: { base: 0x17371f, tip: 0x4f7d4c, length: .19, width: .0042, radial: 7, levels: 22, round: true, forward: .9 },
  larch: { base: 0x4d6a1e, tip: 0xc4c25a, length: .1, width: .006, radial: 6, levels: 24, round: true, forward: .55 },
  juniper: { base: 0x1d3a36, tip: 0x5f8f86, length: .065, width: .0095, radial: 5, levels: 38, round: true, forward: .7 },
  white: { base: 0xb9c2c4, tip: 0xffffff, length: .115, width: .0088, radial: 3, levels: 40, comb: true }
};

// Pousse d'aiguilles instanciée (sapins décorés). Les aiguilles sont des losanges à deux triangles dont
// les normales sont bombées (volume sans sommet de crête) : la pousse peut ainsi en porter deux fois plus
// pour le même coût. Sapin (fir) : aiguilles courtes et serrées, en peigne sur les côtés et redressées
// sur le dessus, rameaux secondaires et tertiaires ; pousses de l'année claires en bout, vieilles
// aiguilles sombres vers la base.
export function createNeedleShootGeometry(species, quality = 'high') {
  const positions = [], normals = [], colors = [], indices = [];
  const detail = { low: .2, medium: .48, high: .72, ultra: 1 }[quality];
  const style = NEEDLE_STYLES[species] ?? NEEDLE_STYLES.fir, fir = !!style.comb;
  const random = rng(71), base = new THREE.Color(style.base), tip = new THREE.Color(style.tip);
  const axis = new THREE.Vector3(), side = new THREE.Vector3(), normal = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color();
  function needle(origin, direction, length, width, fresh) {
    axis.copy(direction).normalize();
    side.crossVectors(axis, new THREE.Vector3(0, 0, 1)).normalize();
    normal.crossVectors(axis, side).normalize();
    const start = positions.length / 3;
    for (const [along, lateral] of [[0, 0], [.45, -1], [.45, 1], [1, 0]]) {
      const p = origin.clone().addScaledVector(axis, along * length).addScaledVector(side, lateral * width);
      positions.push(p.x, p.y, p.z);
      n.copy(normal).addScaledVector(side, lateral * .6).normalize();
      normals.push(n.x, n.y, n.z);
      c.copy(base).lerp(tip, Math.min(1, along * .3 + fresh * .75 + random() * .12));
      colors.push(c.r, c.g, c.b);
    }
    indices.push(start, start + 1, start + 2, start + 1, start + 3, start + 2);
  }
  const stems = [];
  // tipAge : fraîcheur des aiguilles au bout de cette pousse (1 = pousse de l'année).
  function shoot(start, direction, length, levels, tipAge = 1) {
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
      const fresh = tipAge * THREE.MathUtils.smoothstep(t, .6, 1);
      const radial = style.radial;
      for (let j = 0; j < radial; j++) {
        let angle = style.round ? j * Math.PI * 2 / radial + i * 2.4 : j * Math.PI + (random() - .5) * .5;
        // Sapin : troisième rang d'aiguilles redressées sur le dessus du rameau, plus courtes.
        const upper = fir && j === 2;
        if (upper) angle = Math.PI / 2 + (random() - .5) * 1.2;
        const d = sideways.clone().applyAxisAngle(direction, angle).addScaledVector(direction, style.forward ?? (upper ? .7 : .38)).normalize();
        needle(origin, d, style.length * (upper ? .74 : 1) * (.8 + random() * .4), style.width / Math.sqrt(detail), fresh);
      }
    }
  }
  shoot(new THREE.Vector3(), new THREE.Vector3(0, 1, 0), 1, style.levels);
  const pairs = fir ? 5 : 4;
  for (let i = 0; i < pairs; i++) for (const sign of [-1, 1]) {
    const t = .16 + i * (.68 / pairs), start = new THREE.Vector3(0, t, 0);
    const direction = new THREE.Vector3(sign * .65, .75, (i % 2 ? 1 : -1) * .12).normalize(), length = .3 * (1 - t * .5);
    shoot(start, direction, length, Math.round(style.levels / 4), .8);
    // Rameaux tertiaires sur les secondaires du bas : ils comblent le creux entre deux pousses.
    if (fir && i < 2 && detail >= .38) {
      const fork = start.clone().addScaledVector(direction, length * .5);
      shoot(fork, direction.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), -sign * .6).normalize(), length * .45, 6, .6);
    }
  }
  const foliage = new THREE.BufferGeometry();
  foliage.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  foliage.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  foliage.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  foliage.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(positions.length / 3 * 2), 2));
  foliage.setIndex(indices);
  const geometry = mergeGeometries([foliage, ...stems]);
  foliage.dispose(); stems.forEach(stem => stem.dispose());
  return geometry;
}

export function branchPoint(branch, reach, target = new THREE.Vector3()) {
  const { angle, length, y, droop, lift } = branch;
  const height = branch.y / (branch.t || 1);
  return target.set(Math.cos(angle) * length * reach,
    Math.max(Math.min(y, height * .075), y + length * (-droop * reach * reach + lift * Math.pow(reach, 4))),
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
      // Chaque segment part de la taille du précédent (le bout du segment k fait 0,55 fois sa base) :
      // le rameau s'effile sans marche aux jonctions ni bout tranché net.
      const width = height * (.001 + .0023 * (1 - branch.t)) * Math.pow(.55, k);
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
      const length = Math.max(height * .058 * Math.min(1, (1 - branch.t) / .22),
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
  // Couronne ample (un sapin de peuplement fait 0,2 à 0,3 fois sa hauteur de rayon) ; la
  // silhouette dessinée du modèle module l'enveloppe (voir at) : la modifier se voit.
  const radius = THREE.MathUtils.clamp(peak * .9, .19, model.species === 'pine' ? .32 : .29);
  const natural = [.02, .05, .09, .14, .2][model.seed % 5] + (model.species === 'pine' ? .18 : 0);
  // Fût nu (trunkHeight) : la base de couronne naturelle est reportée au-dessus, comme le profil.
  const bare = model.trunkHeight ?? 0, base = bare > 0 ? bare + (1 - bare) * natural : natural;
  return { radius, base, at(t) {
    if (t < base) return 0;
    const s = (t - base) / (1 - base);
    const natural = radius * Math.pow(1 - s, model.species === 'pine' ? .55 : .95);
    // Moitié cône naturel, moitié silhouette du modèle (ramenée à la même ampleur).
    const drawn = radius * crownRadius(model, t) / peak;
    return natural * .5 + Math.min(drawn, natural * 1.6 + .02) * .5;
  } };
}

// Couronne opaque : plans verticaux croisés autour du tronc, découpés selon l'enveloppe et
// texturés par une masse de ramure (textures.crown). Chaque face a sa propre normale, orientée
// vers l'extérieur et un peu vers le haut, pour un éclairage de volume et non de carton plat.
function crownShell(model, quality) {
  const crown = forestCrown(model);
  const planes = { low: 2, medium: 2, high: 3, close: 3 }[quality], rows = { low: 8, medium: 12, high: 16, close: 20 }[quality];
  const positions = [], normals = [], uvs = [], indices = [];
  // Variations propres au modèle, identiques à tous les niveaux de détail : la même texture de
  // ramure ne doit pas se lire comme les mêmes bandes horizontales d'un arbre à l'autre.
  const random = rng(model.seed * 4127 + 29), phase = random() * 6.283;
  for (let p = 0; p < planes; p++) {
    const angle = p * Math.PI / planes + model.seed * .37 + .3;
    const ax = Math.cos(angle), az = Math.sin(angle), nx = -az, nz = ax;
    for (const face of [1, -1]) {
      const start = positions.length / 3;
      // Chaque face lit la texture autrement : miroir, fenêtre verticale décalée, espacement des
      // étages ondulé et étages inclinés (une branche monte d'un côté, retombe de l'autre).
      const mirror = random() < .5, lo = random() * .05, hi = 1 - random() * .06;
      const wave = .02 + random() * .02, waves = 1.5 + random() * 1.5, shift = random() * 6.283;
      const slant = (random() - .5) * .07;
      for (let r = 0; r <= rows; r++) {
        const v = r / rows, t = crown.base * .92 + v * (1 - crown.base * .92);
        // Largeur un peu supérieure à l'enveloppe : les bords déchiquetés de la texture la ramènent.
        // Silhouette irrégulière : étages plus ou moins longs, d'un côté à l'autre.
        const ragged = 1 + .1 * Math.sin(r * 1.9 + phase + p * 2.1) + .06 * Math.sin(r * 4.3 + phase * 1.7 + face);
        // De près (medium, high), la coque reste sous les rameaux, qui dessinent seuls le contour.
        const half = Math.max(crown.at(Math.max(t, crown.base)) * ({ low: 1.12, medium: 1.04, high: .98, close: .66 }[quality]) * (r === rows ? 1 : ragged), .004);
        const tv = lo + (hi - lo) * (v + wave / (waves * 6.283) * Math.sin(v * waves * 6.283 + shift));
        for (const u of [0, .5, 1]) {
          const x = (u * 2 - 1) * half;
          positions.push(ax * x, t, az * x);
          const out = u * 2 - 1;
          const n = new THREE.Vector3(ax * out * .75 + nx * face * (1 - Math.abs(out)) * .8, .38, az * out * .75 + nz * face * (1 - Math.abs(out)) * .8).normalize();
          normals.push(n.x, n.y, n.z);
          uvs.push(mirror ? 1 - u : u, THREE.MathUtils.clamp(tv + slant * out * Math.min(1, v * 4), 0, 1));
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
// Géométrie d'un modèle (déterministe : graine du modèle) mise en cache par (modèle, qualité,
// couronne seule) : un changement de profil ou de scène la rebâtissait (150 à 300 ms par forêt).
// Chaque appel reçoit sa propre copie, que l'appelant libère comme avant. La clé porte le modèle
// entier : l'éditeur qui modifie TREE_MODELS à chaud obtient une géométrie neuve.
// Borné en mémoire CPU (toutes les variantes des 32 modèles extérieurs ≈ 26 Mo).
const geometryCache = new Map();
const GEOMETRY_CACHE_BYTES = 32 * 1024 * 1024;
let geometryCacheBytes = 0;
const geometryBytes = geometry => Object.values(geometry.attributes).reduce((sum, attribute) => sum + attribute.array.byteLength,
  geometry.index?.array.byteLength ?? 0);
export function createConiferGeometry(model, quality = 'medium', { crownOnly = false } = {}) {
  const key = JSON.stringify([model, quality, crownOnly]);
  let template = geometryCache.get(key);
  if (template) geometryCache.delete(key);
  else { template = buildConiferGeometry(model, quality, { crownOnly }); geometryCacheBytes += geometryBytes(template); }
  geometryCache.set(key, template);
  for (const [oldKey, old] of geometryCache) {
    if (geometryCacheBytes <= GEOMETRY_CACHE_BYTES || oldKey === key) break;
    geometryCache.delete(oldKey); geometryCacheBytes -= geometryBytes(old); old.dispose();
  }
  return template.clone();
}
function buildConiferGeometry(model, quality, { crownOnly }) {
  // La couronne opaque porte la masse : les rameaux ne dessinent plus que les pointes et le relief.
  // close : gros plan (aperçu de l'atelier), jamais instancié en forêt.
  const budget = { low: 120, medium: 330, high: 720, close: 2400 }[quality];
  const card = createCardGeometry(quality === 'high' || quality === 'close');
  // Gros plan : la coque est resserrée (voir crownShell), les rameaux élargis portent seuls le volume.
  if (quality === 'close') card.scale(1.55, 1.12, 1.55);
  const foliage = [], deposits = [], branches = [];
  // Rameaux ouverts (sans bouchons) : invisibles à distance, ils doublaient le coût des arbres extérieurs.
  const twig = new THREE.CylinderGeometry(.65, 1, 1, quality === 'high' || quality === 'close' ? 5 : 3, 1, true).translate(0, .5, 0);
  const woodStep = { low: 4, medium: 3, high: 2, close: 1 }[quality];
  const { cards, wood, skeleton } = treeBranchMatrices(model, 1, treeCardBudget(model, budget));
  const frost = rng(model.seed * 5113 + 7);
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
    // Givre : dépôts sur les cartes à peu près à plat (normale verticale), par tirages propres au
    // modèle (plus de rangées régulières), en partie seulement pour rester irrégulier.
    const up = Math.abs(matrix.elements[9]) / Math.hypot(matrix.elements[8], matrix.elements[9], matrix.elements[10]);
    if (model.frosted && up > .5 && frost() < .75) deposits.push(placed.clone().translate(0, .006, 0));
  });
  wood.forEach((matrix, i) => {
    const t = THREE.MathUtils.clamp(new THREE.Vector3().setFromMatrixPosition(matrix).y, 0, 1);
    if (i % woodStep === 0 && t > crown.base) branches.push(twig.clone().applyMatrix4(fit(matrix, t)));
  });
  void skeleton;
  const shape = rng(model.seed * 9173 + 5);
  // Branches basses mortes sur certains sujets : chicots gris, inclinés vers le sol, sous la couronne
  // (élagage naturel d'un arbre de peuplement). Quelques cylindres à 3 faces seulement.
  const deadCount = [0, 4, 7, 0, 10, 5][model.seed % 6] * (quality === 'low' ? .5 : 1);
  for (let i = 0; i < deadCount; i++) {
    const y = crown.base * (.3 + .75 * shape()) + .01;
    const azimuth = shape() * 6.283, droop = .25 + shape() * .55, length = .03 + shape() * .07;
    const direction = new THREE.Vector3(Math.cos(azimuth) * Math.cos(droop), -Math.sin(droop), Math.sin(azimuth) * Math.cos(droop));
    const quaternion = new THREE.Quaternion().setFromUnitVectors(UP, direction);
    branches.push(twig.clone().applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(0, y, 0), quaternion,
      new THREE.Vector3(.0022 * (1 - y), length, .0022 * (1 - y)))));
  }
  const leaves = mergeGeometries(foliage);
  // Fût visible seulement sous la couronne (dans la couronne, il traverserait les plans croisés).
  // Profil réel : pied évasé et contreforts racinaires, puis décroissance (conicité) jusqu'à la couronne.
  const bole = Math.min(.94, crown.base + .08);
  const top = .016 * (1 - bole) + .003, profile = [];
  for (const y of [0, .006, .014, .026, .045, bole * .5, bole]) {
    if (y > bole) continue;
    const taper = .016 + (top - .016) * y / bole;
    profile.push(new THREE.Vector2(taper * (1 + .75 * Math.max(0, 1 - y / .045) ** 2), y));
  }
  const trunk = new THREE.LatheGeometry(profile, quality === 'low' ? 6 : 10);
  const tp = trunk.attributes.position, buttress = shape() * 6.283;
  for (let i = 0; i < tp.count; i++) {
    const x = tp.getX(i), y = tp.getY(i), z = tp.getZ(i), foot = Math.max(0, 1 - y / .045) ** 2;
    const k = 1 + .22 * foot * Math.cos(Math.atan2(z, x) * 5 + buttress);
    tp.setXYZ(i, x * k, y, z * k);
  }
  trunk.computeVertexNormals();
  const parts = crownOnly ? [trunk] : [leaves, mergeGeometries([trunk, ...branches])];
  if (deposits.length && !crownOnly) parts.push(mergeGeometries(deposits));
  const shell = crownShell(model, quality);
  parts.push(shell);
  const geometry = mergeGeometries(parts, true);
  if (crownOnly) geometry.groups[0].materialIndex = 1;
  geometry.groups.at(-1).materialIndex = 3;
  // Cime légèrement penchée (vent dominant, lumière, accident de croissance) : le déport croît avec
  // la hauteur, le pied ne bouge pas. Propre au modèle, l'orientation varie avec chaque instance.
  const lean = (.012 + shape() * .03) * (model.seed % 4 === 1 ? 1.6 : 1), leanAngle = shape() * 6.283;
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i), offset = lean * Math.max(0, y) ** 2.5;
    position.setXYZ(i, position.getX(i) + Math.cos(leanAngle) * offset, y, position.getZ(i) + Math.sin(leanAngle) * offset);
  }
  [...foliage, ...deposits, ...branches, ...parts, card, trunk, twig].forEach(g => g.dispose());
  geometry.computeBoundingSphere();
  return geometry;
}

// Charge de neige : les rameaux ploient, d'autant plus qu'ils sont longs (flexion ∝ portée²) et que
// le manteau est épais ; ils se redressent quand la neige fond. Géométrie unitaire (y = hauteur).
function snowLoad(material) {
  const previous = material.onBeforeCompile, previousKey = material.customProgramCacheKey.call(material);
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.uniforms.wlLoad = snowDepthUniforms.snowThickness;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float wlLoad;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed.y -= min(wlLoad, 2.) * min(dot(transformed.xz, transformed.xz), .09) * .55;`);
  };
  material.customProgramCacheKey = () => `${previousKey}|snow-load`;
}

export function createConiferForest({ textures, stands, throughWindow = false, viewerX = 0, viewerZ = 8, hidden = null }) {
  const speciesMaterials = new Map();
  // En plein air, les arbres sont bâtis branche par branche (forest-tree.js) ; derrière une fenêtre, la
  // couronne allégée suffit. Un seul jeu de matières pour toutes les essences : la planche les réunit.
  let naturalMaterials = null;
  function naturalSet() {
    if (!naturalMaterials) {
      naturalMaterials = createForestTreeMaterials(textures);
      for (const material of Object.values(naturalMaterials)) snowLoad(material);
    }
    return naturalMaterials;
  }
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
      // Écorce : brun-gris propre à chaque arbre (et non la teinte verte de son feuillage), pied
      // assombri par la neige fondue, plus clair et grisé (lichens) sur le bas du fût.
      materials.bark.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
          #ifdef USE_INSTANCING_COLOR
            {
              float wlH = fract(sin(dot(instanceMatrix[3].xyz, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
              vColor.xyz = mix(vec3(.86, .94, 1.06), vec3(1.02, 1.02, 1.04), wlH) * (1.6 + .45 * fract(wlH * 7.31))
                * mix(.72, 1., smoothstep(0., .012, position.y)) * mix(1.12, 1., smoothstep(.02, .12, position.y));
            }
          #endif`);
      };
      materials.bark.customProgramCacheKey = () => 'forest-bark';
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
            // Trouées : quelques jours dans la ramure, sur les côtés (jamais au cœur, qui cache le fût),
            // plus nombreux dans le bas de la couronne d'un arbre sur deux (branches basses clairsemées).
            float wlGap = wlFNoise(vec3(vMapUv * vec2(5., 11.), wlRand * 37.));
            float wlSparse = (1. - smoothstep(0., .35, vMapUv.y)) * step(.5, wlRand) * .22;
            diffuseColor.a *= 1. - smoothstep(.1, .3, abs(vMapUv.x - .5)) * smoothstep(.71 - wlSparse, .83 - wlSparse, wlGap);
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
            // Les bandes peintes sont rompues en paquets (bruit en espace monde, propre à chaque arbre) :
            // la neige tient inégalement, des rameaux se sont délestés, d'autres sont chargés.
            float wlPack = wlFNoise(wlFoliagePos * 7.) * .6 + wlFNoise(wlFoliagePos * 23.) * .4;
            float wlBare = wlSnowCover * (1. - smoothstep(.3, .52, wlPack + (min(snowThickness, 2.) - 1.) * .28));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.018, .035, .028) * (.6 + wlPack), wlBare);
            wlSnowCover *= 1. - wlBare;
            // Manteau épais : les coussins débordent sous leur rameau et se rejoignent.
            float wlExtra = max(0., snowThickness - 1.);
            if (wlExtra > .01) {
              vec4 wlUp = textureGrad(map, vMapUv + vec2(0., wlDv * (1. + 3. * wlExtra)), wlGx, wlGy);
              float wlHang = smoothstep(.2, .45, dot(wlUp.rgb, vec3(.333))) * step(.3, wlUp.a)
                * smoothstep(.25, .6, wlPack) * (1. - wlSnowCover) * min(1., wlExtra * 1.6);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.6, .66, .78) * (.85 + .3 * wlPack), wlHang);
              wlSnowCover = max(wlSnowCover, wlHang);
            }
          #endif
          // Neige peinte de la ramure : à faible couverture, les rameaux restent presque nus (vert sombre).
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.5, .66, .56), (1. - snowCoverage) * wlSnowCover * .8);
          #if defined( USE_COLOR )
            diffuseColor.rgb *= mix(vColor, vec3(1.), wlSnowCover);
          #endif`).replace('#include <opaque_fragment>', `
          if (wlSnowCover > 0.) {
            vec3 wlView = normalize(cameraPosition - wlFoliagePos);
            float wlH = fract(sin(dot(floor(wlFoliagePos * 60.) + floor(wlView * 6.), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
            outgoingLight += smoothstep(.995, 1., wlH) * wlSnowCover * reflectedLight.directDiffuse * 5.;
          }
          #include <opaque_fragment>`);
        shader.uniforms.snowThickness = snowDepthUniforms.snowThickness;
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float snowThickness;');
        crownHook(shader, renderer);
      };
      const crownKey = materials.crown.customProgramCacheKey;
      materials.crown.customProgramCacheKey = () => `${crownKey()}|untinted-snow-v2|gaps`;
      for (const material of [materials.needles, materials.snow, materials.crown]) snowLoad(material);
      speciesMaterials.set(species, materials);
    }
    return speciesMaterials.get(species);
  }
  const meshes = [], movingMeshes = [], obstacles = [];
  const matrix = new THREE.Matrix4(), scale = new THREE.Vector3(), tint = new THREE.Color();
  // Relu à chaque construction : l'éditeur met TREE_MODELS à jour à chaud.
  const outdoorModels = TREE_MODELS.filter(model => model.outdoor);
  for (const [standIndex, { trees, quality, foreground = false, lite = quality === 'low' }] of stands.entries()) {
    const random = rng(trees[0]?.seed ?? 1);
    // Qualité basse : six espèces au plus, réparties dans la liste. Chaque espèce est un maillage instancié à quatre
    // matériaux, donc quatre appels de dessin : une trentaine d'espèces coûtaient plus de 250 appels par scène.
    const species = lite && outdoorModels.length > 6
      ? Array.from({ length: 6 }, (_, k) => outdoorModels[Math.floor(k * outdoorModels.length / 6)]) : outdoorModels;
    const offset = Math.floor(random() * species.length);
    const batches = new Map();
    trees.forEach((tree, i) => {
      // Arbre d'une espèce imposée (élément « conifer ») ; sinon le tirage habituel de la forêt.
      const model = TREE_MODELS.find(item => item.id === tree.model) ?? species[(i + offset) % species.length];
      if (!batches.has(model)) batches.set(model, []);
      batches.get(model).push(tree);
    });
    for (const [model, instances] of batches) {
      const materials = throughWindow ? materialsFor(model.species) : naturalSet();
      const mesh = throughWindow
        ? new THREE.InstancedMesh(createConiferGeometry(model, quality, { crownOnly: true }),
          [materials.needles, materials.bark, materials.snow, materials.crown], instances.length)
        : new THREE.InstancedMesh(createForestTreeGeometry(model, quality, forestCrown(model)),
          [materials.needles, materials.bark, materials.snow], instances.length);
      mesh.name = `conifer:${model.id}`;
      mesh.userData.stand = standIndex;
      mesh.castShadow = foreground && !throughWindow;
      mesh.receiveShadow = true;
      const lean = mesh.userData.lean = new Float32Array(instances.length * 2);
      instances.forEach((tree, i) => {
        const height = tree.scale * 3.6;
        const yaw = tree.rotation + Math.atan2(viewerX - tree.x, viewerZ - tree.z) * .1;
        // Quelques sujets plus jeunes ou dominés : même hauteur de scène, mais couronne plus étroite.
        const breadth = (.8 + random() * .38) * (random() < .2 ? .68 : 1);
        matrix.makeRotationY(yaw).scale(scale.set(height * breadth, height, height * (.83 + random() * .34) * (breadth < .75 ? .8 : 1))).setPosition(tree.x, tree.y, tree.z);
        // Fût à peine incliné (±1,5°) : aucun arbre d'une forêt n'est parfaitement vertical.
        lean[i * 2] = (random() - .5) * .05 * height; lean[i * 2 + 1] = (random() - .5) * .05 * height;
        matrix.elements[4] = lean[i * 2]; matrix.elements[6] = lean[i * 2 + 1];
        // Sapin de base retiré (converti ou supprimé dans l'éditeur) : instance réduite à zéro.
        // Sans inclinaison : le vent ne peut pas la faire réapparaître en tranche.
        if (hidden?.has(`${mesh.name}/${standIndex}/${i}`)) {
          // Place d'origine gardée : l'éditeur rétablit l'arbre sans reconstruire la forêt.
          (mesh.userData.removed ??= new Map()).set(i, matrix.toArray());
          matrix.makeScale(0, 0, 0); lean[i * 2] = 0; lean[i * 2 + 1] = 0;
        }
        mesh.setMatrixAt(i, matrix);
        // Teinte propre à chaque arbre, entre vert-noir bleuté (ombre, épicéa) et vert olive (pousses jaunies).
        const [r, g, b] = model.tint;
        const light = .78 + random() * .35, hue = random();
        tint.setRGB(r / g * light * (.86 + .3 * hue), light * (.97 + .05 * hue), b / g * light * (1.16 - .42 * hue));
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
        // Cisaillement de l'axe vertical : la base reste plantée ; la cime plie sous le vent et
        // oscille autour de cette position penchée.
        const sway = wind ? wind * .022 * matrices[i + 5] * (.7 + .8 * gust) : 0;
        matrices[i + 4] = mesh.userData.lean[i / 8] + sway;
        matrices[i + 6] = mesh.userData.lean[i / 8 + 1] + sway * .25;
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
      if (naturalMaterials) Object.values(naturalMaterials).forEach(material => material.dispose());
      speciesMaterials.forEach(materials => Object.values(materials).forEach(material => material.dispose()));
    }
  };
}
