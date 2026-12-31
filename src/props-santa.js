// Père Noël grandeur nature, posé au sol, face vers +z : manteau de velours drapé, fourrure, ceinture et
// bottes de cuir ; quatre poses. La tête est dans santa-head.js. Modélisé à 1,80 m puis mis à la taille.
import * as THREE from 'three';
import { buildSantaHead } from './santa-head.js';
import { fur, velvet, wrapUv } from './santa-materials.js';
import { disposeTree, fabric, material, mesh, smooth, srgb } from './props-kit.js';
import { blob, field, limb, sculpt } from './sculpt.js';
import { contactShadow } from './textile-decor.js';

const SIDES = [-1, 1];
const SEAT = -.32; // abaissement du buste, assis
const vec = p => new THREE.Vector3(...p);
const curveOf = (points, closed = false) => new THREE.CatmullRomCurve3(points.map(p => p.isVector3 ? p : vec(p)), closed);

// Creux et bourrelets d'étoffe autour de `at` : les sommets sont déplacés le long de leur normale.
function fold(geometry, at, reach, depth, frequency) {
  const position = geometry.attributes.position, normal = geometry.attributes.normal;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const near = Math.max(0, 1 - Math.hypot(x - at[0], y - at[1], z - at[2]) / reach);
    if (!near) continue;
    // Plis brisés : la phase tourne avec la place et l'amplitude s'éteint par endroits, jamais de rayures.
    const wave = Math.sin(y * frequency * .55 + Math.sin(x * 23 + z * 17) * 3 + Math.sin(z * 31 - x * 13) * 2);
    const d = depth * near * wave * Math.max(0, .35 + .65 * Math.sin(x * 19 + y * 11 + z * 27));
    position.setXYZ(i, x + normal.getX(i) * d, y + normal.getY(i) * d, z + normal.getZ(i) * d);
  }
  geometry.computeVertexNormals();
}

function cloth(parent, parts, color, { cell = .011, blend = .06, folds = [] } = {}) {
  const skin = sculpt(parent, { parts: parts.map(part => ({ ...part, color })), cell, blend, mottle: .035, fast: true });
  for (const f of folds) fold(skin.geometry, ...f);
  wrapUv(skin.geometry);
  skin.material.dispose();
  skin.material = velvet('#ffffff', [11, 11], { vertexColors: true, sheenColor: srgb(color).lerp(new THREE.Color(1, .7, .65), .3) });
  return skin;
}

const TORSO = [blob([0, 1.265, 0], [.2, .17, .148]), limb([-.155, 1.345, -.012], [.155, 1.345, -.012], .082, .082),
  blob([0, 1.09, .028], [.236, .195, .208]), blob([0, .955, .006], [.215, .12, .178]), limb([0, 1.38, -.012], [0, 1.44, -.006], .085, .07)];
const torsoField = field(TORSO.map(part => ({ ...part, color: '#000000' })), .06);

// Point de la surface du buste à la hauteur y, dans la direction a (0 : devant), écarté de `off`.
function onTorso(y, a, off = 0) {
  const sin = Math.sin(a), cos = Math.cos(a);
  let low = 0, high = .45;
  for (let i = 0; i < 24; i++) { const mid = (low + high) / 2; if (torsoField(sin * mid, y, cos * mid) < 0) low = mid; else high = mid; }
  return new THREE.Vector3(sin * (low + off), y, cos * (low + off));
}

// Bande fermée épousant le buste (ceinture).
function girdle(y, height, off, thickness) {
  const around = 96, position = [], index = [];
  const section = [[-height / 2, off], [-height / 2, off + thickness], [height / 2, off + thickness], [height / 2, off]];
  for (let i = 0; i <= around; i++) {
    const a = i / around * Math.PI * 2;
    for (let k = 0; k < 4; k++) {
      // Arêtes vives : chaque face a ses propres sommets.
      for (const [dy, o] of [section[k], section[(k + 1) % 4]]) position.push(...onTorso(y + dy, a, o).toArray());
    }
  }
  for (let i = 0; i < around; i++) for (let k = 0; k < 4; k++) {
    const a = i * 8 + k * 2, b = a + 1, c = a + 8, d = b + 8;
    index.push(a, c, b, b, c, d);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index); geometry.computeVertexNormals();
  return geometry;
}

function buckle(parent, y) {
  const brass = material('#d9ab52', { metalness: 1, roughness: .26, side: THREE.DoubleSide });
  const frame = (w, h, r) => new THREE.Shape().moveTo(-w + r, -h).lineTo(w - r, -h).quadraticCurveTo(w, -h, w, -h + r).lineTo(w, h - r)
    .quadraticCurveTo(w, h, w - r, h).lineTo(-w + r, h).quadraticCurveTo(-w, h, -w, h - r).lineTo(-w, -h + r).quadraticCurveTo(-w, -h, -w + r, -h);
  const shape = frame(.068, .056, .018); shape.holes.push(frame(.044, .034, .01));
  const front = onTorso(y, 0, .024);
  mesh(parent, new THREE.ExtrudeGeometry(shape, { depth: .012, bevelThickness: .004, bevelSize: .004, bevelSegments: 2 }), brass, 0, y, front.z);
  mesh(parent, new THREE.CylinderGeometry(.005, .005, .075, 10), brass, .012, y, front.z + .018).rotation.z = Math.PI / 2;
}

// Pan du manteau sous la ceinture : jupe évasée à plis, doublée d'un ourlet de fourrure.
function skirt(parent, color, { top, bottom, wide }) {
  const around = 120, rows = 14, position = [], uv = [], index = [], hem = [], front = [];
  const point = (a, t) => {
    const waist = onTorso(.955, a, .006), flare = 1 + (wide - 1) * t;
    const pleat = 1 + .055 * t * Math.sin(a * 11 + Math.sin(a * 3) * 2) + .02 * t * Math.sin(a * 23);
    return [waist.x * flare * pleat, top + (bottom - top) * t, waist.z * flare * pleat];
  };
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= around; i++) {
    const a = i / around * Math.PI * 2;
    position.push(...point(a, j / rows)); uv.push(i / around * 1.4, j / rows * .4);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < around; i++) {
    const a = j * (around + 1) + i, b = a + 1, c = a + around + 1, d = c + 1;
    index.push(a, c, b, b, c, d);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index); geometry.computeVertexNormals();
  mesh(parent, geometry, velvet(color, [11, 11], { side: THREE.DoubleSide }));
  for (let i = 0; i < 48; i++) hem.push(point(i / 48 * Math.PI * 2, .985));
  fur(parent, curveOf(hem, true), .028, { count: 4200, closed: true, seed: 51 });
  for (let j = 0; j <= 6; j++) { const [x, y, z] = point(0, j / 6); front.push(vec([x, y, z + .008])); }
  return front;
}

// Gant de cuir : poignet à l'origine, doigts vers +y, paume vers +z, pouce du côté `thumb`.
function glove(parent, wrist, fingers, palm, thumb) {
  const leather = '#2b1b15', y = vec(fingers).normalize(), z = vec(palm);
  z.addScaledVector(y, -z.dot(y)).normalize();
  const hand = new THREE.Group();
  hand.position.set(...wrist); hand.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z));
  parent.add(hand);
  const digits = [-.031, -.0105, .0105, .031].map((x, i) => {
    const length = [.045, .056, .058, .05][thumb > 0 ? 3 - i : i];
    return [limb([x, .07, 0], [x * 1.08, .07 + length * .62, .006], .0125, .0115, leather),
      limb([x * 1.08, .07 + length * .62, .006], [x * 1.1, .07 + length, .022], .0115, .0095, leather)];
  }).flat();
  sculpt(hand, { parts: [blob([0, .042, 0], [.047, .05, .025], leather), limb([0, -.02, 0], [0, .025, 0], .04, .042, leather), ...digits,
    limb([thumb * .028, .022, .006], [thumb * .06, .058, .018], .019, .014, leather), limb([thumb * .06, .058, .018], [thumb * .066, .088, .03], .014, .0105, leather)],
  cell: .0042, blend: .009, mottle: .05, surface: { roughness: .42, clearcoat: .3, clearcoatRoughness: .45 } });
}

function arm(parent, color, s, { elbow, wrist, fingers, palm }) {
  const shoulder = [s * .2, 1.345, -.008];
  cloth(parent, [limb(shoulder, elbow, .083, .066), limb(elbow, wrist, .066, .056)], color,
    { cell: .009, blend: .05, folds: [[elbow, .12, .009, 150], [shoulder, .13, .005, 120]] });
  const way = vec(wrist).sub(vec(elbow)).normalize(), centre = vec(wrist).addScaledVector(way, -.018);
  const u = new THREE.Vector3().crossVectors(way, new THREE.Vector3(0, 0, 1)).normalize(), v = new THREE.Vector3().crossVectors(way, u);
  fur(parent, curveOf(Array.from({ length: 12 }, (_, i) => centre.clone()
    .addScaledVector(u, Math.cos(i / 12 * Math.PI * 2) * .056).addScaledVector(v, Math.sin(i / 12 * Math.PI * 2) * .056)), true),
  .022, { count: 1100, closed: true, seed: 61 + s });
  glove(parent, wrist, fingers, palm, -s);
}

const rest = s => ({ elbow: [s * .325, 1.12, -.01], wrist: [s * .338, .9, .065], fingers: [-s * .03, -1, .22], palm: [-s, 0, .12] });
const ARMS = {
  debout: { [-1]: rest(-1), [1]: rest(1) },
  salue: { [-1]: { elbow: [-.43, 1.27, .02], wrist: [-.45, 1.5, .1], fingers: [-.12, 1, .05], palm: [0, -.05, 1] }, [1]: rest(1) },
  hotte: { [-1]: { elbow: [-.355, 1.15, .1], wrist: [-.23, 1.3, .2], fingers: [.45, .55, -.5], palm: [0, -.4, -1] }, [1]: rest(1) },
  assis: Object.fromEntries(SIDES.map(s => [s, { elbow: [s * .33, 1.11, .03], wrist: [s * .2, 1.055, .22], fingers: [-s * .12, -.1, 1], palm: [0, -1, -.1] }]))
};

function legs(parent, color, seated) {
  for (const s of SIDES) {
    const x = s * .122, path = seated
      ? { hip: [s * .11, .62, -.02], knee: [s * .165, .6, .37], ankle: [s * .18, .3, .43] }
      : { hip: [s * .108, .9, 0], knee: [x, .62, .012], ankle: [x * 1.04, .34, 0] };
    cloth(parent, [limb(path.hip, path.knee, .112, .088), limb(path.knee, path.ankle, .086, .072)], color, { folds: [[path.knee, .14, .007, 130], [path.ankle, .12, .008, 170]] });
    const foot = seated ? [s * .182, 0, .45] : [x * 1.05, 0, 0];
    const at = (dx, y, dz) => [foot[0] + dx, y, foot[2] + dz];
    const leather = '#2a1a14';
    sculpt(parent, { parts: [limb(at(0, seated ? .36 : .39, seated ? -.015 : 0), at(0, .1, 0), .086, .07, leather), limb(at(0, .062, -.008), at(s * .016, .056, .13), .066, .056, leather),
      blob(at(s * .018, .056, .14), [.062, .046, .066], leather)], cell: .0075, blend: .03, mottle: .09, surface: { roughness: .36, clearcoat: .45, clearcoatRoughness: .35 } });
    const sole = mesh(parent, new THREE.CylinderGeometry(1, 1, .024, 36), material('#100c0a', { roughness: .8 }), ...at(s * .008, .012, .062));
    sole.scale.set(.074, 1, .152); sole.rotation.y = s * .09;
    const top = seated ? .35 : .38;
    fur(parent, curveOf(Array.from({ length: 12 }, (_, i) => at(Math.sin(i / 12 * Math.PI * 2) * .088, top, Math.cos(i / 12 * Math.PI * 2) * .088 - (seated ? .014 : 0))), true),
      .025, { count: 1400, closed: true, seed: 71 + s });
  }
}

function sack(parent) {
  const hex = '#80603c';
  const bag = sculpt(parent, { parts: [blob([-.07, 1.08, -.38], [.25, .27, .19], hex), blob([-.04, .95, -.4], [.23, .18, .18], hex), blob([-.11, 1.25, -.33], [.15, .15, .13], hex),
    limb([-.14, 1.3, -.3], [-.195, 1.47, -.12], .075, .042, hex), limb([-.195, 1.47, -.12], [-.215, 1.4, .13], .042, .03, hex), limb([-.215, 1.4, .13], [-.22, 1.35, .21], .03, .045, hex)],
  cell: .011, blend: .06, mottle: .14 });
  fold(bag.geometry, [-.07, 1.05, -.45], .42, .014, 58);
  fold(bag.geometry, [-.17, 1.36, -.25], .2, .008, 190);
  wrapUv(bag.geometry);
  bag.material.dispose();
  bag.material = fabric('#ffffff', 'weave', [24, 24], { vertexColors: true, sheen: .15 });
  const rope = material('#c8ad7a', { roughness: .9 });
  for (const off of [0, .016]) mesh(parent, new THREE.TorusGeometry(.042, .007, 8, 32), rope, -.213, 1.412 - off * .3, .11 + off).rotation.x = -.45;
}

export function buildSanta(spec) {
  const p = spec.params, pose = ARMS[p.pose] ? p.pose : 'debout', seated = pose === 'assis';
  const group = new THREE.Group(), model = new THREE.Group(), upper = new THREE.Group();
  group.add(model); model.add(upper);
  upper.position.y = seated ? SEAT : 0;

  cloth(upper, TORSO, p.color, { cell: .012, folds: [[[0, .98, .2], .2, .006, 130], [[.19, 1.24, .08], .13, .006, 110], [[-.19, 1.24, .08], .13, .006, 110]] });
  const lower = skirt(upper, p.color, seated ? { top: .945, bottom: .875, wide: 1.2 } : { top: .945, bottom: .64, wide: 1.27 });
  const placket = [1.39, 1.3, 1.21, 1.12, 1.05, .97].map(y => onTorso(y, 0, .008));
  fur(upper, curveOf([...placket, ...lower.slice(1, -1)]), .03, { count: 2600, seed: 81 });
  mesh(upper, girdle(.975, .085, .004, .016), material('#1c1411', { roughness: .4, side: THREE.DoubleSide }));
  buckle(upper, .975);
  for (const s of SIDES) arm(upper, p.color, s, ARMS[pose][s]);
  legs(model, p.color, seated);
  if (pose === 'hotte') sack(upper);

  const head = buildSantaHead(upper, { color: p.color, spectacles: p.glasses });
  head.position.set(0, 1.575, .05);
  head.scale.setScalar(1.06);
  head.rotation.set(.04, pose === 'salue' ? -.1 : 0, pose === 'salue' ? .06 : 0);

  model.scale.setScalar(p.height / 1.82);
  const shade = contactShadow(.75 * p.height / 1.8, (seated ? .8 : .5) * p.height / 1.8, { kind: 'round', opacity: .5 });
  shade.position.z = seated ? .2 : .04; group.add(shade);
  return { object: group, dispose: () => disposeTree(group) };
}
