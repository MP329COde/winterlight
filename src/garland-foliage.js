// Feuillages des guirlandes végétales : un rameau par essence (conifères : vraies aiguilles de
// conifer.js ; feuillus : feuilles galbées à nervure, sur tige), instancié le long du fil.
// Sans DOM : identique en test, dans l'application et au précalcul.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createNeedleShootGeometry } from './conifer.js';
import { bump, instances, srgb } from './props-kit.js';

const UP = new THREE.Vector3(0, 1, 0);
const CONIFERS = ['fir', 'spruce', 'pine', 'cedar'];
const MIX = ['fir', 'pine', 'cedar', 'eucalyptus'];
export const MAX_SPRIGS = 1600;

function tinted(geometry, color) {
  const n = geometry.attributes.position.count, data = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) data.set([color.r, color.g, color.b], i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(data, 3));
  if (!geometry.attributes.uv) geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return geometry;
}

// Feuille de longueur 1, base à l'origine, pointe vers +y : limbe plié sur sa nervure et recourbé.
// outline(t) : demi-largeur à la hauteur t (0 à 1).
function leaf(outline, { top, edge = top, vein = top, fold = .25, curl = .12, steps = 12 }) {
  const positions = [], colors = [], indices = [];
  const c = { top: srgb(top), edge: srgb(edge), vein: srgb(vein) };
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, w = i === steps ? 0 : Math.max(0, outline(t));
    const z = -curl * t * t;
    for (const [x, lift, color] of [[-w, fold * w, c.edge], [0, 0, c.vein], [w, fold * w, c.edge]]) {
      positions.push(x, t, z + lift);
      const shade = color === c.vein ? color : c.top.clone().lerp(color, .7);
      colors.push(shade.r, shade.g, shade.b);
    }
  }
  for (let i = 0; i < steps; i++) for (let k = 0; k < 2; k++) {
    const a = i * 3 + k, b = a + 3;
    indices.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(positions.length / 3 * 2), 2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}

const oval = (width, sharp = 1) => t => width * Math.sin(Math.PI * t ** .85) ** sharp;
const LEAVES = {
  // Houx : bord piquant, vert profond vernissé.
  holly: { outline: t => .34 * Math.sin(Math.PI * t) ** .7 * (1 + .36 * Math.abs(Math.sin(t * Math.PI * 4.5)) - .18), top: '#14441f', edge: '#1f5c2a', vein: '#7a9a4a', fold: .45, curl: .2, steps: 18, pairs: 4, size: .5, gloss: .35 },
  // Lierre : lobes, nervure claire.
  ivy: { outline: t => .48 * Math.sin(Math.PI * t ** .6) ** .8 * (1 + .28 * Math.cos(t * Math.PI * 5)) * (t > .72 ? (1 - t) * 3.4 : 1), top: '#22502a', edge: '#2f6a34', vein: '#a9c47c', fold: .2, curl: .18, steps: 18, pairs: 4, size: .46, gloss: .5 },
  mistletoe: { outline: t => .16 * Math.sin(Math.PI * t ** .9) ** .55, top: '#6b8b32', edge: '#8aa63f', vein: '#b5c46a', fold: .2, curl: .1, pairs: 5, size: .36, gloss: .55 },
  eucalyptus: { outline: t => .46 * Math.sin(Math.PI * t) ** .5, top: '#7d998a', edge: '#96ad9d', vein: '#c2cdb8', fold: .15, curl: .08, pairs: 6, size: .3, gloss: .7 },
  olive: { outline: oval(.12, .9), top: '#5d6f45', edge: '#7b8a62', vein: '#a9b087', fold: .5, curl: .14, pairs: 7, size: .4, gloss: .65 },
  laurel: { outline: oval(.24), top: '#1f4a28', edge: '#356535', vein: '#8aa45c', fold: .4, curl: .2, pairs: 4, size: .56, gloss: .4 },
  magnolia: { outline: oval(.3, .8), top: '#173c22', edge: '#2b5730', vein: '#a5824a', fold: .35, curl: .25, pairs: 3, size: .72, gloss: .25, under: '#8a5a2c' },
  boxwood: { outline: t => .34 * Math.sin(Math.PI * t) ** .6, top: '#2c5a2a', edge: '#477a37', vein: '#7ea052', fold: .35, curl: .1, pairs: 8, size: .22, gloss: .5 }
};

// Rameau de feuillu : tige le long de +y (longueur 1), feuilles alternées, une au bout.
function leafSprig(species) {
  const spec = LEAVES[species], parts = [];
  const blade = leaf(spec.outline, spec);
  const stem = tinted(new THREE.CylinderGeometry(.008, .014, .92, 5, 1, true).translate(0, .46, 0), srgb('#4d4526'));
  parts.push(stem);
  const q = new THREE.Quaternion(), e = new THREE.Euler(), m = new THREE.Matrix4(), at = new THREE.Vector3(), scale = new THREE.Vector3();
  const add = (y, side, azimuth, spread, size) => {
    e.set(0, azimuth, side * -spread, 'YXZ'); q.setFromEuler(e);
    m.compose(at.set(0, y, 0), q, scale.setScalar(size));
    parts.push(blade.clone().applyMatrix4(m));
  };
  for (let i = 0; i < spec.pairs; i++) {
    const t = .12 + .74 * i / spec.pairs;
    for (const side of [-1, 1]) add(t + (side > 0 ? .03 : 0), side, (bump(i, side + 3) - .5) * 1.6, .75 + bump(i, side + 7) * .5, spec.size * (1.05 - t * .35) * (.85 + bump(i, side + 11) * .3));
  }
  add(.9, 0, 0, 0, spec.size * .85);
  blade.dispose();
  const geometry = mergeGeometries(parts);
  parts.forEach(part => part.dispose());
  return geometry;
}

// Détail des aiguilles : maximal sur une guirlande courte, allégé sur un long tour de pièce.
const sprigGeometry = (species, detail) => CONIFERS.includes(species) ? createNeedleShootGeometry(species, detail) : leafSprig(species);

function sprigMaterial(species, tint) {
  return new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: CONIFERS.includes(species) ? .72 : LEAVES[species].gloss,
    color: tint ? srgb(tint) : new THREE.Color(1, 1, 1) });
}

// Longueur d'un rameau (m) pour une taille 1, et rameaux par mètre pour une épaisseur 1.
const SHAPE = species => species === 'pine' ? { length: .2, per: 62 } : species === 'spruce' || species === 'fir' ? { length: .19, per: 74 }
  : species === 'cedar' ? { length: .2, per: 62 } : species === 'magnolia' ? { length: .2, per: 30 } : species === 'boxwood' ? { length: .13, per: 80 } : { length: .18, per: 46 };

// Habille une courbe. Renvoie le rayon approximatif du volume végétal (pour poser décors et ampoules devant).
export function layFoliage(group, curve, { species = 'fir', fullness = 1, size = 1, tint = '', frost = 0, lite = false, budget = MAX_SPRIGS, seed = 1 } = {}) {
  const length = curve.getLength(), list = species === 'mixed' ? MIX : [species];
  if (length < .01 || budget <= 0) return 0;
  const o = new THREE.Object3D(), tangent = new THREE.Vector3(), radial = new THREE.Vector3(), side = new THREE.Vector3(), direction = new THREE.Vector3(), color = new THREE.Color();
  let radius = 0;
  list.forEach((kind, k) => {
    const shape = SHAPE(kind), count = Math.min(Math.ceil(budget / list.length), Math.max(3, Math.round(length * shape.per * fullness / list.length * (lite ? .6 : 1))));
    const reach = shape.length * size;
    radius = Math.max(radius, reach * .62);
    const set = instances(group, sprigGeometry(kind, lite ? 'low' : length > 6 ? 'medium' : 'high'), sprigMaterial(kind, tint), count, (i, obj) => {
      const s = seed + k * 17;
      const u = Math.min(1, (i + bump(i, s)) / count);
      curve.getPointAt(u, obj.position); curve.getTangentAt(u, tangent);
      side.crossVectors(tangent, UP);
      if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
      side.normalize();
      // Angle autour du fil : les rameaux s'ouvrent en couronne, un peu moins vers l'arrière (mur).
      const a = i * 2.39996 + bump(i, s + 2) * .9;
      radial.copy(UP).multiplyScalar(Math.sin(a)).addScaledVector(side, Math.cos(a));
      if (radial.z < -.35) radial.z *= -.45;
      radial.normalize();
      const along = (bump(i, s + 3) < .5 ? -1 : 1) * (.55 + bump(i, s + 4) * .7);
      direction.copy(radial).addScaledVector(tangent, along).normalize();
      obj.position.addScaledVector(radial, bump(i, s + 5) * reach * .16);
      obj.quaternion.setFromUnitVectors(UP, direction);
      obj.rotateY(bump(i, s + 6) * Math.PI * 2);
      const swell = .72 + bump(i, s + 7) * .55;
      obj.scale.setScalar(reach * swell);
    });
    set.name = 'garland-foliage';
    // Nuances d'une pousse à l'autre ; le givre blanchit une partie d'entre elles.
    for (let i = 0; i < count; i++) {
      const light = .82 + bump(i, seed + 21) * .34;
      color.setRGB(light, light * (.97 + bump(i, seed + 22) * .06), light * .96);
      if (frost > 0 && bump(i, seed + 23) < frost) color.lerp(new THREE.Color(5.5, 6.2, 7), .25 + frost * .55);
      set.setColorAt(i, color);
    }
    set.instanceColor.needsUpdate = true;
  });
  // Baies blanches du gui.
  if (species === 'mistletoe') {
    const count = Math.max(3, Math.round(length * 22 * fullness));
    instances(group, new THREE.SphereGeometry(.011 * size, 10, 8), new THREE.MeshPhysicalMaterial({ color: srgb('#f1eedb'), roughness: .3, clearcoat: 1 }), count, (i, obj) => {
      curve.getPointAt(Math.min(1, (i + bump(i, 31)) / count), obj.position);
      const a = bump(i, 32) * Math.PI * 2;
      obj.position.x += Math.cos(a) * radius * .5; obj.position.y += Math.sin(a) * radius * .5; obj.position.z += radius * .45;
    }).name = 'garland-mistletoe-berries';
  }
  return radius;
}
