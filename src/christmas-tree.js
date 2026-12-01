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

// Une palette est un motif : chaque ampoule prend la couleur (i % longueur), donc les motifs alternent ampoule par ampoule.
export const lightPalettes = {
  warm: [0xffc27b], gold: [0xffc04a], cold: [0xc8dcff],
  multicolor: [0xff2a20, 0x20ff4a, 0x2a5cff, 0xffa31a, 0xff3ad0],
  candy: [0xff3b30, 0xffffff],
  forest: [0x2fbf5a, 0xffc04a, 0xfff4e0],
  ice: [0xf4fbff, 0x7fc4ff],
  sunset: [0xffb000, 0xff6f91, 0x9b5de5],
  heritage: [0xff2a20, 0x20c060, 0xffc04a],
  custom: [0xffc27b]
};

// « #ff0000, #fff, 00ff00 » -> [0xff0000, 0xffffff, 0x00ff00] ; entrées invalides ignorées, 6 couleurs au plus.
export function parseLightColors(text) {
  const colors = [];
  for (const part of String(text ?? '').split(',')) {
    const match = part.trim().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
    if (!match) continue;
    const hex = match[1].length === 3 ? [...match[1]].map(c => c + c).join('') : match[1];
    colors.push(parseInt(hex, 16));
    if (colors.length === 6) break;
  }
  return colors;
}

// Palette des ampoules pour un réglage lightColor ; « custom » utilise lightCustomColors, avec repli sur warm.
export function resolveLightPalette(name, customText) {
  if (name === 'custom') {
    const colors = parseLightColors(customText);
    return colors.length ? colors : lightPalettes.warm;
  }
  return Object.hasOwn(lightPalettes, name) ? lightPalettes[name] : lightPalettes.warm;
}

function starGeometry() {
  const positions = [], uvs = [];
  for (const side of [-1, 1]) for (let i = 0; i < 10; i++) {
    const points = [[0, 0, side * .1]];
    for (const j of [i, (i + 1) % 10]) {
      const r = j % 2 ? .092 : .21, a = Math.PI / 2 + j * Math.PI / 5;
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

// Lathe déformé : profil de révolution dont le rayon est modulé par (angle, hauteur) — douelles,
// tressage, martelage. Les normales sont recalculées après déformation.
function shapedLathe(profile, segments, relief) {
  const geometry = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), segments);
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = relief(Math.atan2(z, x), y);
    p.setXYZ(i, x * k, y, z * k);
  }
  geometry.computeVertexNormals();
  return geometry;
}
// Profil échantillonné : paroi conique de r0 (pied) à r1 (bord) sur la hauteur h, avec n rangs.
const wall = (r0, r1, h, n) => Array.from({ length: n + 1 }, (_, i) => [r0 + (r1 - r0) * i / n, h * i / n]);
const bump = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

// Jupe de sapin : disque de tissu écossais posé au sol, drapé en plis souples, ourlet ondulé.
function skirtGeometry(inner = .07, outer = .25, sectors = 72, rings = 7) {
  const positions = [], uvs = [], indices = [];
  for (let r = 0; r <= rings; r++) for (let s = 0; s <= sectors; s++) {
    const angle = s / sectors * Math.PI * 2, t = r / rings;
    const edge = 1 + .05 * Math.sin(angle * 9 + 1.3) + .025 * Math.sin(angle * 17);
    const radius = inner + (outer * edge - inner) * t;
    const fold = Math.sin(angle * 9 + 1.3) * .5 + .5;
    // Plis : bourrelets qui partent du pied et s'affaissent vers l'ourlet, posé à plat au sol.
    const y = .0015 + .008 * fold * Math.sin(Math.PI * Math.min(1, t * 1.15)) + .004 * (1 - t);
    positions.push(Math.cos(angle) * radius, y, -Math.sin(angle) * radius);
    uvs.push(Math.cos(angle) * radius * 4 + .5, Math.sin(angle) * radius * 4 + .5);
  }
  for (let r = 0; r < rings; r++) for (let s = 0; s < sectors; s++) {
    const a = r * (sectors + 1) + s, b = a + 1, c = a + sectors + 1, d = c + 1;
    indices.push(a, c, b, b, c, d);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}

function createBases(textures, metal, height) {
  const root = new THREE.Group(); root.name = 'tree-bases';
  const wood = new THREE.MeshStandardMaterial({ ...textures.pbr('planks', { tone: [.4, .26, .14], planks: 12, seed: 9 }), roughness: .85 });
  const wicker = new THREE.MeshStandardMaterial({ ...textures.pbr('wicker', { size: 256 }, [3, 1]), roughness: .9 });
  // Seau en zinc : métal galvanisé gris, satiné, martelé (les bosses accrochent des reflets).
  const zinc = new THREE.MeshPhysicalMaterial({ ...textures.pbr('ornament', { size: 256 }), color: 0xa7adb0, metalness: .9, roughness: .34,
    normalScale: new THREE.Vector2(.25, .25), clearcoat: .2, clearcoatRoughness: .4 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x2a2724, metalness: .75, roughness: .55 });
  const soil = new THREE.MeshStandardMaterial({ ...textures.pbr('bark', { size: 256 }), color: 0x3b3024, roughness: 1 });
  const variants = {};
  const add = (group, geometry, material, y = 0) => { const mesh = new THREE.Mesh(geometry, material); mesh.position.y = y; group.add(mesh); return mesh; };
  const ring = (radius, tube, material, y, group, segments = 64) => {
    const mesh = add(group, new THREE.TorusGeometry(radius, tube, 8, segments), material, y); mesh.rotation.x = Math.PI / 2; return mesh;
  };
  for (const name of ['wood', 'basket', 'pot', 'stand']) {
    const group = new THREE.Group(); group.name = `tree-base:${name}`; root.add(group); variants[name] = group;
    if (name === 'stand') {
      for (let i = 0; i < 4; i++) {
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(.009, .013, .21, 10), metal);
        foot.rotation.z = Math.PI / 2 - .18; foot.rotation.y = i * Math.PI / 2;
        foot.position.set(Math.cos(i * Math.PI / 2) * .1, .035, -Math.sin(i * Math.PI / 2) * .1);
        group.add(foot);
      }
      add(group, new THREE.CylinderGeometry(.035, .052, .1, 24), metal, .05);
      continue;
    }
    if (name === 'wood') {
      // Demi-tonneau : douelles bombées séparées par des joints creux, deux cercles de fer.
      const profile = wall(.1, .118, .112, 10).map(([x, y]) => [x * (1 + .045 * Math.sin(Math.PI * y / .112)), y]);
      add(group, shapedLathe([[0, 0], ...profile, [.112, .116]], 96, (a, y) =>
        1 - .02 * Math.pow(Math.abs(Math.cos(a * 7)), 40) + .004 * (bump(Math.floor(a * 14 / Math.PI), 1) - .5)), wood);
      for (const y of [.022, .09]) ring(y < .05 ? .108 : .121, .0028, iron, y, group);
    } else if (name === 'basket') {
      // Panier tressé : brins horizontaux qui passent alternativement devant et derrière les montants.
      add(group, shapedLathe([[0, 0], ...wall(.095, .122, .108, 24)], 96, (a, y) => {
        const row = Math.floor(y / .0045);
        return 1 + .028 * Math.sin(a * 24 + (row % 2) * Math.PI) * Math.sin(Math.PI * ((y / .0045) % 1));
      }), wicker);
      // Bord en torsade (deux brins enroulés).
      for (const phase of [0, Math.PI]) {
        const curve = new THREE.CatmullRomCurve3(Array.from({ length: 97 }, (_, i) => {
          const a = i / 96 * Math.PI * 2, w = a * 36 + phase;
          return new THREE.Vector3(Math.cos(a) * (.123 + .004 * Math.cos(w)), .109 + .004 * Math.sin(w), Math.sin(a) * (.123 + .004 * Math.cos(w)));
        }), true);
        add(group, new THREE.TubeGeometry(curve, 384, .0042, 6, true), wicker);
      }
    } else {
      // Seau en zinc martelé : paroi évasée, bosses de martelage, bord roulé, nervure et anses.
      add(group, shapedLathe([[0, 0], ...wall(.09, .12, .112, 22), [.1215, .114]], 96, (a, y) => {
        let dent = 0;
        for (let k = 0; k < 3; k++) {
          const u = a * (9 + k * 7) + k * 1.7, v = y * (130 + k * 90) + k * 2.3;
          dent += Math.pow(Math.max(0, Math.sin(u) * Math.sin(v)), 3) / (1 + k);
        }
        return 1 - .012 * dent + .012 * Math.exp(-Math.pow((y - .03) / .003, 2));
      }), zinc);
      ring(.1225, .0032, zinc, .1145, group, 96);
      for (const side of [-1, 1]) {
        const lug = add(group, new THREE.CylinderGeometry(.007, .007, .004, 12), zinc, .092);
        lug.rotation.z = Math.PI / 2; lug.position.x = side * .1215;
      }
      const handle = add(group, new THREE.TorusGeometry(.124, .0022, 6, 48, Math.PI), iron, .092);
      handle.rotation.x = -1.35;
    }
    const top = add(group, new THREE.CircleGeometry(.104, 32), soil, .097); top.rotation.x = -Math.PI / 2;
  }
  // Jupe de sapin en tissu écossais, sous tous les pieds (elle cache aussi les pattes du support).
  const skirt = add(root, skirtGeometry(), new THREE.MeshStandardMaterial({ ...textures.pbr('fabric', { plaid: true, size: 256 }), roughness: .95 }));
  skirt.name = 'tree-skirt';
  root.scale.setScalar(height);
  root.traverse(mesh => { if (mesh.isMesh) mesh.castShadow = mesh.receiveShadow = true; });
  return { root, setModel(name) { Object.entries(variants).forEach(([id, group]) => { group.visible = id === name; }); } };
}

// Ruban drapé : posé sur le bout des rameaux tous les cinquièmes de tour, il fléchit et s'enfonce dans
// la ramure entre deux appuis (on l'y perd de vue), se présente face au regard (largeur à peu près
// verticale) et vrille par endroits, avec un léger galbe en travers. Aucun ressort régulier.
function drapedRibbon(model, height, segments = 260) {
  const width = height * .013, positions = [], uvs = [], indices = [];
  const centre = [], frames = [];
  for (let i = 0; i <= segments; i++) {
    const s = i / segments, a = s * Math.PI * 7 + model.seed + 1;
    const rest = .5 + .5 * Math.cos(a * 5 + model.seed * .7);
    const y = .18 + s * .63 - .027 * Math.sin(a * 2) - .018 * (1 - rest) ** 2;
    const r = height * crownRadius(model, y) * (.86 + .17 * rest ** 2);
    centre.push(new THREE.Vector3(Math.cos(a) * r, y * height, Math.sin(a) * r));
  }
  const tangent = new THREE.Vector3(), out = new THREE.Vector3(), across = new THREE.Vector3(), normal = new THREE.Vector3();
  for (let i = 0; i <= segments; i++) {
    const s = i / segments, p = centre[i];
    tangent.subVectors(centre[Math.min(segments, i + 1)], centre[Math.max(0, i - 1)]).normalize();
    out.set(p.x, 0, p.z).normalize();
    across.crossVectors(out, tangent).normalize();
    // Vrille : roulis doux, et deux demi-tours francs le long de la spirale.
    const roll = .45 * Math.sin(s * Math.PI * 11 + model.seed) + Math.PI * (THREE.MathUtils.smoothstep(s, .31, .36) + THREE.MathUtils.smoothstep(s, .68, .72));
    across.applyAxisAngle(tangent, roll);
    normal.crossVectors(tangent, across).normalize();
    frames.push([across.clone(), normal.clone()]);
  }
  for (let i = 0; i <= segments; i++) {
    const [w, n] = frames[i], p = centre[i];
    for (const k of [-1, -.5, 0, .5, 1]) {
      // Galbe : les bords se relèvent un peu vers l'extérieur.
      const cup = width * .12 * (k * k - .3);
      positions.push(p.x + w.x * width * k / 2 + n.x * cup, p.y + w.y * width * k / 2 + n.y * cup, p.z + w.z * width * k / 2 + n.z * cup);
      uvs.push((k + 1) / 2, i / segments);
    }
    if (i < segments) for (let k = 0; k < 4; k++) {
      const a = i * 5 + k;
      indices.push(a, a + 1, a + 5, a + 1, a + 6, a + 5);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}

// Halo doux des ampoules : un petit disque toujours tourné vers la caméra, additif, à décroissance
// gaussienne (la diffusion de l'ampoule dépolie et de l'objectif), coloré par l'ampoule.
function haloMaterial(size, lift) {
  return new THREE.ShaderMaterial({
    uniforms: { size: { value: size }, lift: { value: lift } },
    vertexShader: `
      uniform float size; uniform float lift;
      varying vec2 vUv; varying vec3 vTint;
      void main() {
        vec4 centre = modelViewMatrix * instanceMatrix * vec4(0., lift, 0., 1.);
        centre.xy += position.xy * size;
        // Légèrement avancé vers la caméra : le halo n'est pas coupé par l'ampoule ni le rameau qui la porte.
        centre.xyz += normalize(-centre.xyz) * size * .3;
        gl_Position = projectionMatrix * centre;
        vUv = position.xy * 2.;
        vTint = vec3(1.);
        #ifdef USE_INSTANCING_COLOR
          vTint = instanceColor;
        #endif
      }`,
    fragmentShader: `
      varying vec2 vUv; varying vec3 vTint;
      void main() {
        float d2 = dot(vUv, vUv);
        if (d2 > 1.) discard;
        float glow = exp(-d2 * 7.) * .16 + exp(-d2 * 30.) * .22;
        gl_FragColor = vec4(vTint * glow, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
  });
}

export function createDecoratedTree({ textures, quality = 'medium', modelName = 'nordmann', height = 3.6, palette = 'classic', lightColor = 'warm', lightCustomColors = '', bulbs: bulbCount = 160 }) {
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
  // Finitions supplémentaires : verre miroir (argenture intérieure, reflets nets), mat (craie,
  // velours) et pailleté (facettes de paillettes orientées au hasard qui scintillent).
  const mirror = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 1, roughness: .045, clearcoat: 1, clearcoatRoughness: .02 });
  const matte = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: .82, sheen: .45, sheenRoughness: .7, sheenColor: 0xffffff });
  const glitter = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: .75, roughness: .3, clearcoat: .6, clearcoatRoughness: .12 });
  glitter.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGlitter;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlitter = position;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vGlitter;
      vec3 glitterHash(vec3 p) { return fract(sin(vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)))) * 43758.5453); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      normal = normalize(normal + (glitterHash(floor(vGlitter * 42.)) - .5) * 1.1);`);
  };
  glitter.customProgramCacheKey = () => 'tree-glitter';
  const sphere = new THREE.SphereGeometry(1, 32, 24);
  const balls = [
    instances('tree-baubles:lacquer', sphere, decor.lacquer, perFinish),
    instances('tree-baubles:satin', fluted, decor.satin, perFinish),
    instances('tree-baubles:glass', drop, decor.glass, perFinish),
    instances('tree-baubles:mirror', sphere, mirror, 8),
    instances('tree-baubles:matte', sphere, matte, 10),
    instances('tree-baubles:glitter', sphere, glitter, 10)
  ];
  balls[2].userData.noAO = true;
  const ornamentCount = balls.reduce((n, mesh) => n + mesh.count, 0);
  const capGeometry = new THREE.CylinderGeometry(.17, .24, .19, 32);
  const cp = capGeometry.attributes.position;
  for (let i = 0; i < cp.count; i++) {
    const factor = 1 + .09 * Math.cos(Math.atan2(cp.getX(i), cp.getZ(i)) * 16);
    cp.setXYZ(i, cp.getX(i) * factor, cp.getY(i), cp.getZ(i) * factor);
  }
  capGeometry.computeVertexNormals();
  const caps = instances('tree-caps', capGeometry, decor.metal, ornamentCount);
  const hooks = instances('tree-hooks', new THREE.TorusGeometry(.14, .025, 6, 16), decor.metal, ornamentCount);
  const cords = instances('tree-hanging-cords', new THREE.CylinderGeometry(1, 1, 1, 5), decor.metal, ornamentCount);
  const cones = instances('tree-pinecones', pineconeGeometry(),
    new THREE.MeshStandardMaterial({ ...textures.pbr('bark', { size: 256 }), color: 0xa18a6d, roughness: .9 }), 12);
  // Ruban en velours profond : la trame claire de la texture de tissu et l'éclairage chaud le
  // délavaient en saumon. Le velours absorbe : albédo assombri et saturé, sans changer sa couleur nominale.
  decor.ribbon.roughness = .66; decor.ribbon.sheen = .55; decor.ribbon.sheenRoughness = .55;
  decor.ribbon.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      { float l = dot(diffuseColor.rgb, vec3(.2126, .7152, .0722));
        diffuseColor.rgb = max(mix(vec3(l), diffuseColor.rgb, 1.35), 0.) * .55; }`);
  };
  decor.ribbon.customProgramCacheKey = () => 'tree-velvet-ribbon';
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
  const halos = instances('tree-led-halos', new THREE.PlaneGeometry(1, 1), haloMaterial(height * .022, height * .006), bulbCount, lights);
  halos.userData.noAO = true; halos.castShadow = halos.receiveShadow = false; halos.renderOrder = 2; halos.frustumCulled = false;
  // Quelques ampoules d'une guirlande sont toujours un peu plus faibles (diode vieillie, contact).
  const bulbLevel = Float32Array.from({ length: bulbCount }, (_, i) => bump(i, 11) < .14 ? .4 + .35 * bump(i, 13) : 1);
  const wire = new THREE.Mesh(new THREE.BufferGeometry(), decor.cable); wire.name = 'tree-cable'; lights.add(wire);
  const glowLights = [0, 1].map(i => {
    const light = new THREE.PointLight(0xffb46b, 2.2, 7, 2);
    light.position.set(i ? .55 : -.45, height * (i ? .62 : .32), height * .3); lights.add(light);
    return light;
  });

  function placeDecorations(model, skeleton) {
    ornamentData.length = 0;
    const supports = skeleton.filter(branch => branch.t > .18 && branch.t < .87);
    // Les 60 premières boules gardent l'alternance des trois finitions d'origine ; les suivantes
    // (miroir, mat, pailleté) prennent la suite. Toutes pendent au bout d'un rameau porteur.
    const used = balls.map(() => 0);
    for (let i = 0; i < ornamentCount; i++) {
      let f = i < perFinish * 3 ? i % 3 : 3 + (i % 3);
      while (used[f] >= balls[f].count) f = (f + 1) % balls.length;
      const index = used[f]++;
      const branch = supports[Math.floor(((i * .61803398875 + .17) % 1) * supports.length)];
      const anchor = branchPoint(branch, .88 + (i % 3) * .035);
      // Tailles variées (quelques grosses boules), plus grosses en bas du sapin où les branches portent.
      const h1 = bump(i, 3), h2 = bump(i, 7);
      const size = height * (.0105 + .013 * h1 * h1) * (1.35 - branch.t * .75);
      const cord = height * (.007 + .013 * h2);
      o.rotation.set((h2 - .5) * .12, branch.angle + h1 * 6.283, (h1 - .5) * .12); o.scale.setScalar(size);
      o.position.copy(anchor); o.position.y -= cord + size * 1.35;
      o.updateMatrix(); balls[f].setMatrixAt(index, o.matrix);
      o.rotation.set(0, branch.angle, 0);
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
    const points = [];
    for (let i = 0; i < bulbCount; i++) {
      const fraction = i / (bulbCount - 1), angle = fraction * Math.PI * 13 + model.seed;
      // Guirlande posée de rameau en rameau : elle s'enfonce un peu entre deux appuis et y fléchit.
      const rest = .5 + .5 * Math.cos(angle * 4 + model.seed);
      const t = .15 + .74 * fraction - .012 * Math.sin(angle * 3) - .006 * (1 - rest);
      const radius = height * crownRadius(model, t) * (.9 + .09 * rest);
      const p = new THREE.Vector3(Math.cos(angle) * radius, t * height, Math.sin(angle) * radius);
      points.push(p);
      o.position.copy(p);
      o.quaternion.setFromUnitVectors(up, new THREE.Vector3(Math.cos(angle), .4 + .4 * Math.sin(i * 7), Math.sin(angle)).normalize());
      o.scale.setScalar(1); o.updateMatrix();
      for (const mesh of [bulbs, glassBulbs, sockets, halos]) mesh.setMatrixAt(i, o.matrix);
    }
    wire.geometry.dispose(); wire.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), bulbCount * 2, height * .0007, 5, false);
    ribbon.geometry.dispose(); ribbon.geometry = drapedRibbon(model, height);
    for (const mesh of [...balls, caps, hooks, cords, cones, bows, bulbs, glassBulbs, sockets, halos]) {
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
    // Une carte interne par rameau, sur quatre profondeurs : elles comblent l'intérieur de la ramure,
    // cachent le tronc et les tiges nues, et s'assombrissent vers le cœur (occlusion de la masse).
    const newInner = new THREE.InstancedMesh(cardGeometry, innerMaterial, count);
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
      // Rameaux du cœur plus sombres (peu de lumière y parvient), bouts de branches plus clairs.
      const k = .48 + .52 * Math.pow(depth[i], .8), variation = Math.sin(i * 12.9898) * .5 + .5;
      newBranches.setColorAt(i, color.setRGB(k * (.94 + variation * .1), k, k * (.93 + (1 - variation) * .12)));
      const reach = [.68, .48, .22, .84][i % 4], grow = [1.15, 1.35, 1.6, 1][i % 4];
      interior.copy(m);
      interior.elements[12] *= reach; interior.elements[14] *= reach;
      for (const e of [0, 1, 2, 4, 5, 6]) interior.elements[e] *= grow;
      newInner.setMatrixAt(innerIndex, interior);
      const shade = .45 + .6 * reach;
      newInner.setColorAt(innerIndex++, color.setRGB(shade, shade, shade));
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
      if (f === 3) color.lerp(new THREE.Color(.92, .92, .95), .55);
      balls[f].setColorAt(index, color);
    });
    balls.forEach(mesh => { if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; });
    decor.ribbon.color.setHex(colors[0]); decor.metal.color.setHex(colors[1]);
    // Velours : le reflet rasant garde la teinte du ruban (et non un saumon pâle).
    decor.ribbon.sheenColor.copy(decor.ribbon.color).multiplyScalar(1.4);
    starMaterial.color.copy(decor.metal.color);
  }
  let bulbColors = lightPalettes.warm;
  function setLightColor(name, customText) {
    bulbColors = resolveLightPalette(name, customText);
    const mean = new THREE.Color(0, 0, 0);
    bulbColors.forEach(hex => mean.add(new THREE.Color(hex))); mean.multiplyScalar(1 / bulbColors.length);
    glowLights.forEach(light => light.color.copy(mean));
  }
  function animate(time, mode = 'twinkle', strength = 1) {
    let sum = 0;
    for (let i = 0; i < bulbCount; i++) {
      const level = lightLevel(time, mode, i);
      color.setHex(bulbColors[i % bulbColors.length]).multiplyScalar(4 * level * strength * bulbLevel[i]);
      bulbs.setColorAt(i, color); halos.setColorAt(i, color); sum += level;
    }
    bulbs.instanceColor.needsUpdate = true; halos.instanceColor.needsUpdate = true;
    glowLights.forEach(light => { light.intensity = 2.4 * sum / bulbCount * strength; });
  }
  setAppearance(quality, modelName); setPalette(palette); setLightColor(lightColor, lightCustomColors); animate(0);
  return {
    root, lights, ornaments, snowBranches, star,
    apply(settings) {
      setAppearance(treeDetail(settings), settings.treeModel);
      if (!root.visible) return;
      setPalette(settings.ornamentPalette); setLightColor(settings.lightColor, settings.lightCustomColors);
      lights.visible = settings.lights; ornaments.visible = settings.treeOrnaments; snowBranches.visible = settings.treeSnow;
    },
    animate(time, mode, strength) { if (root.visible && lights.visible) animate(time, mode, strength); },
    get branchCount() { return branches?.count ?? 0; },
    get branchMatrixBytes() {
      return [branches, innerFoliage, snowCaps, woodMesh].reduce((bytes, mesh) => bytes + (mesh?.instanceMatrix.array.byteLength ?? 0), 0);
    }
  };
}
