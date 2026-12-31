// Chaînes de montagnes : relief (crêtes, pics, grand sommet, couloirs) et application des réglages
// de mountain-params.js. Trois formes en cibles de morphing : alpine, collines, aiguilles.
import * as THREE from 'three';
import { fbm, hash2 } from './texture-noise.js';
import { MOUNTAIN_PARAMS, MOUNTAIN_SHAPE_KEYS } from './mountain-params.js';

const NEUTRAL = Object.fromEntries(Object.entries(MOUNTAIN_PARAMS).map(([key, rule]) => [key, rule.default]));
const clamp01 = value => Math.min(1, Math.max(0, value));

// Lissage 3 × 3 des hauteurs d'une grille : supprime les pics d'un seul sommet, qui formaient
// sur la crête des triangles effilés et sombres (le bruit avait plus de détail que la grille).
function smoothHeights(attribute, columns, rows, passes) {
  const next = new Float32Array(attribute.count);
  for (let pass = 0; pass < passes; pass++) {
    for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
      let sum = 0, weight = 0;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || rr >= rows || cc < 0 || cc >= columns) continue;
        const w = dr || dc ? 1 : 4;
        sum += attribute.getY(rr * columns + cc) * w; weight += w;
      }
      next[r * columns + c] = sum / weight;
    }
    for (let i = 0; i < attribute.count; i++) attribute.setY(i, next[i]);
  }
}

// Pics choisis par l'utilisateur : répartis sur la largeur, chacun un peu décalé et de taille propre.
export function peakList(count, seed, summits = []) {
  if (!count) return summits;
  return Array.from({ length: count }, (_, i) => [
    .12 + .76 * (i + .5 + (hash2(i, 3, seed) - .5) * .7) / count,
    (.035 + .045 * hash2(i, 7, seed)) * Math.min(1, 4 / count + .35),
    .28 + .34 * hash2(i, 11, seed)
  ]);
}

// Silhouette du grand sommet, de 1 (cime) à 0 (pied). dx, dz : écarts en demi-largeurs du massif.
function summitProfile(shape, dx, dz) {
  const pyramid = (x, z) => Math.max(0, 1 - (Math.abs(x) * .75 + Math.abs(z) * .5 + Math.hypot(x, z) * .35));
  if (shape === 'dome') return Math.max(0, 1 - (dx * dx + dz * dz)) ** .8;
  if (shape === 'needle') return pyramid(dx * 1.25, dz) ** 2.1;
  if (shape === 'twin') return Math.max(pyramid((dx + .34) * 1.5, dz), .9 * pyramid((dx - .36) * 1.6, dz)) ** 1.15;
  return pyramid(dx, dz) ** 1.2;
}

// roughness : découpage des crêtes (1 = inchangé) ; règle la décroissance des octaves en
// conservant l'amplitude totale.
// detail : finesse de la grille (1 = complète ; qualité basse : ≈ 0,55, soit trois fois moins de triangles).
// summits : grands sommets [position 0..1, demi-largeur, surélévation] qui rythment la ligne de crête.
// shape : réglages de mountain-params.js ; main : porte le grand sommet (chaîne du fond).
export function mountainGeometry(width, depth, peak, seed, roughness = 1, detail = 1, summits = [], shape = {}, main = true) {
  const s = { ...NEUTRAL, ...shape };
  const variant = seed + s.variant * 7.31;
  const gain = Math.min(.85, .5 * roughness);
  const sum = g => 1 + g + g*g + g**3 + g**4;
  const norm = sum(.5) / sum(gain);
  const segmentsX = Math.round(300 * detail), segmentsZ = Math.round(120 * detail);
  const geometry = new THREE.PlaneGeometry(width, depth, segmentsX, segmentsZ);
  geometry.rotateX(-Math.PI/2);
  const p = geometry.attributes.position;
  const hills = p.clone(), spires = p.clone();
  const crests = peakList(s.peaks, variant, summits), exponent = 2 / s.sharpness;
  const at = .5 + s.mainPosition * .33;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const u = x / width + .5, v = z / depth + .5;
    // Bruit « ridged » : arêtes vives, vallées érodées. Cinq octaves : la sixième
    // (≈ 160 périodes sur la largeur) était plus fine que la grille.
    let h = 0, amp = 1, freq = 1, weight = 1;
    for (let o = 0; o < 5; o++) {
      const n = 1 - Math.abs(fbm(u * 4 * freq + variant, v * 2 * freq + variant, [400, 400], 2, variant + o) * 2 - 1);
      const r = n * n * weight;
      weight = Math.min(1, r * 2);
      h += r * amp; amp *= gain; freq *= 2.1;
    }
    h *= norm;
    const mask = Math.sin(Math.PI * clamp01(v)) * (1 - Math.pow(Math.abs(u - .5) * 2, 4));
    const crest = crests.reduce((total, [center, half, lift]) =>
      total + lift * s.peakHeight * Math.exp(-(Math.abs((u - center) / (half * s.peakWidth)) ** exponent)), 1);
    // Contreforts et couloirs : arêtes étirées dans le sens de la pente, tordues par un bruit large.
    const warp = fbm(u * 9 + variant, v * 4, [40, 40], 2, variant + 21) * 2.4;
    const rib = 1 - Math.abs(fbm(u * 34 + warp, v * 5 + warp * .4, [200, 200], 2, variant + 31) * 2 - 1);
    const carve = (rib * rib - .45) * .15 * s.gullies * Math.min(1, h);
    // Grand sommet : ajouté à la chaîne, avec ses propres arêtes.
    let summit = 0;
    if (main && s.mainSummit > 0) {
      const profile = summitProfile(s.mainShape, (u - at) / (.15 * s.peakWidth), (v - .5) / .46);
      summit = s.mainSummit * profile ** (1 / Math.sqrt(s.sharpness)) * peak * 2.3 * (.84 + .2 * h + carve * 1.4);
    }
    p.setY(i, Math.max(0, (h + carve) * peak * mask * crest - 1, summit - 1));
    const roll = .68 + .23*Math.cos(u*14 + variant) + .09*Math.sin(u*29 + v*3);
    // Collines : assez hautes pour dépasser la lisière de la forêt (à .72 elles restaient cachées).
    hills.setY(i, Math.max((.16*h + roll + carve * .35) * peak * mask * 1.25 * (.6 + .4 * crest), summit * .8));
    const fault = fbm(u*8 + variant, v*5, [20, 20], 3, variant);
    const outcrops = Math.max(0, 1 - 2.6*Math.abs(Math.sin(u*19 + v*2 + variant + fault*2)));
    spires.setY(i, Math.max((.69*h + carve + outcrops*(.55+.28*h))*peak*mask*crest, summit));
  }
  for (const attribute of [p, hills, spires]) smoothHeights(attribute, segmentsX + 1, segmentsZ + 1, 2);
  geometry.computeVertexNormals();
  geometry.morphAttributes.position = [hills, spires];
  geometry.morphAttributes.normal = [hills, spires].map(position => {
    const surface = new THREE.BufferGeometry();
    surface.setIndex(geometry.index); surface.setAttribute('position', position); surface.computeVertexNormals();
    return surface.attributes.normal;
  });
  return geometry;
}

// Aspect (neige, roche, brume, embrasement) d'un matériau createAlpineMaterial.
export function applyMountainLook(material, params) {
  const s = { ...NEUTRAL, ...params }, look = material.userData.look;
  const tint = new THREE.Color(s.tint);
  material.color.copy(tint);
  look.snowBase ??= material.userData.enhanced.snowColor.value.clone();
  material.userData.enhanced.snowColor.value.copy(look.snowBase).multiply(tint).multiply(new THREE.Color(s.snowColor));
  const { snowFloor, snowBoost } = material.userData.snowLine;
  snowFloor.value = s.snowLine > 1 ? (s.snowLine - 1) * 10 : -1e4;
  snowBoost.value = (s.snowLine < 1 ? (1 - s.snowLine) * .5 : 0) + (s.snowAmount - 1) * .3 + (s.snowSlopes - 1) * .18;
  look.snowCover.value = clamp01(s.snowAmount * 4);
  look.snowEdge.value = s.snowEdge;
  look.glaciers.value = s.glaciers;
  look.rockColor.value.set(s.rockColor);
  look.strataAmount.value = s.strata;
  look.gullies.value = s.gullies;
  look.hazeScale.value = s.haze;
  look.alpenglow.value = s.alpenglow;
  look.alpenglowColor.value.set(s.alpenglowColor);
  look.treeBase ??= look.treeLine.value;
  look.treeLine.value = s.forestLine > 0 ? s.forestLine * 9 : look.treeBase;
}

// specs : [[x, y, z, largeur, profondeur, hauteur, graine, sommets, relief de base], …], la première chaîne au fond.
export function createMountains(specs, material, detail = 1) {
  const group = new THREE.Group();
  const geometry = (index, params) => {
    const [, , , width, depth, peak, seed, summits, rugged = 1] = specs[index];
    return mountainGeometry(width, depth, peak, seed, params.roughness * rugged, detail, summits, params, index === 0);
  };
  specs.forEach(([x, y, z], index) => {
    const mesh = new THREE.Mesh(geometry(index, NEUTRAL), material);
    mesh.position.set(x, y, z);
    group.add(mesh);
  });
  let shapeKey = JSON.stringify(MOUNTAIN_SHAPE_KEYS.map(key => NEUTRAL[key])), lookKey = '', height = 1, width = 1, depth = 1, distance = 1;
  return {
    group,
    apply(params = {}, base = 'alpine') {
      const s = { ...NEUTRAL, ...params };
      const nextShape = JSON.stringify(MOUNTAIN_SHAPE_KEYS.map(key => s[key]));
      if (nextShape !== shapeKey) {
        group.children.forEach((mesh, index) => {
          const previous = mesh.geometry;
          mesh.geometry = geometry(index, s);
          previous.dispose();
        });
        shapeKey = nextShape;
      }
      // Hauteur et place : seulement quand le réglage change (l'éditeur peut avoir déplacé une chaîne).
      if (s.height !== height) { for (const mesh of group.children) mesh.scale.y = s.height; height = s.height; }
      if (s.width !== width) { for (const mesh of group.children) mesh.scale.x = s.width; width = s.width; }
      if (s.depth !== depth) { for (const mesh of group.children) mesh.scale.z = s.depth; depth = s.depth; }
      if (s.distance !== distance) { group.children.forEach((mesh, i) => { mesh.position.z = specs[i][2] * s.distance; }); distance = s.distance; }
      const nextLook = JSON.stringify(s);
      if (nextLook !== lookKey) { applyMountainLook(material, s); lookKey = nextLook; }
      for (const mesh of group.children) {
        mesh.morphTargetInfluences[0] = Number(base === 'foothills');
        mesh.morphTargetInfluences[1] = Number(base === 'needles');
      }
    },
    dispose() { for (const mesh of group.children) mesh.geometry.dispose(); }
  };
}

// Chaînes intégrées des scènes « Nuit d’hiver » et « Forêt » (et l'horizon posé dans l'éditeur).
export const NIGHT_RANGES = [
  [0, -.3, -62, 150, 34, 18, 3, [[.34, .06, .6], [.62, .09, .35]]],
  [-20, -.3, -48, 90, 22, 10, 11, [[.45, .1, .3]]],
  [28, -.3, -50, 80, 20, 9, 19, [[.55, .1, .35]]]
];
export const FOREST_RANGES = [[0, -1, -84, 210, 40, 15, 7, [[.33, .08, .3], [.45, .04, .15], [.66, .09, .4], [.8, .04, .25]], 1.4]];
export const HORIZON_RANGES = [[0, -1.5, -62, 170, 36, 9, 7, [], 1.05], [0, -1.2, -48, 170, 30, 5, 19, [], 1.05]];
