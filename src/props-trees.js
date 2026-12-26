// Arbres d'hiver (élément « deciduous ») : ramure ramifiée en tubes effilés, neige posée sur les branches,
// fruits ou feuilles persistantes selon l'essence, guirlande facultative. Sans DOM, comme props-kit.js.
import * as THREE from 'three';
import { bump, disposeTree, glowMaterial, instances, mesh, paintShared } from './props-kit.js';
import { freshSnow } from './outdoor-kit.js';
import { dyedMaterial } from './pbr-assets.js';

// levels : niveaux de ramification ; kids : rameaux par branche ; angle : écart à la branche mère (rad) ;
// up : redressement (+) ou retombée (−) ; bole : hauteur du fût libre (part de la hauteur).
const SPECIES = {
  oak: { bark: '#776253', girth: .036, bole: .26, levels: 5, kids: [9, 5, 4, 2], angle: 1.05, length: .44, up: .12, wobble: .34 },
  birch: { bark: 'birch', girth: .02, bole: .3, levels: 4, kids: [17, 6, 4], angle: .8, length: .28, up: .24, wobble: .2 },
  beech: { bark: '#8a8078', girth: .03, bole: .22, levels: 5, kids: [11, 5, 4, 2], angle: .9, length: .4, up: .26, wobble: .2 },
  willow: { bark: '#8a7446', girth: .045, bole: .3, levels: 4, kids: [9, 7, 8], angle: .95, length: .4, up: .3, wobble: .26 },
  poplar: { bark: '#867a67', girth: .026, bole: .08, levels: 4, kids: [30, 6, 3], angle: .42, length: .24, up: .55, wobble: .12 },
  apple: { bark: '#6d5546', girth: .046, bole: .24, levels: 5, kids: [7, 5, 4, 2], angle: 1.1, length: .46, up: .08, wobble: .45 },
  rowan: { bark: '#6e635a', girth: .028, bole: .28, levels: 4, kids: [10, 6, 4], angle: .8, length: .36, up: .3, wobble: .22 },
  dogwood: { bark: '#a3232a', girth: .009, bole: 0, levels: 2, kids: [3, 2], angle: .42, length: .34, up: .4, wobble: .3, stems: 34 },
  holly: { bark: '#4d463c', girth: .03, bole: .06, levels: 3, kids: [18, 5, 3], angle: 1.15, length: .3, up: .2, wobble: .25 },
  pine: { bark: '#9a6440', girth: .032, bole: .52, levels: 3, kids: [11, 5, 4], angle: 1.25, length: .34, up: .2, wobble: .3 }
};
export const WINTER_TREE_SPECIES = Object.keys(SPECIES);

const UP = new THREE.Vector3(0, 1, 0);

// Branches : polylignes { points, radii, depth }, construites de proche en proche.
function grow(spec, height, seed) {
  const branches = [], random = (() => { let n = 0; return () => bump(seed + 1, ++n * .618); })();
  const around = new THREE.Vector3(), side = new THREE.Vector3();
  const branch = (start, direction, length, radius, depth) => {
    const segments = [10, 6, 4, 3, 2][depth], points = [start.clone()], radii = [radius];
    const heading = direction.clone(), at = start.clone();
    const hanging = spec === SPECIES.willow && depth === spec.levels - 1;
    for (let i = 1; i <= segments; i++) {
      const t = i / segments;
      heading.x += (random() - .5) * spec.wobble * (depth ? 1 : .35);
      heading.z += (random() - .5) * spec.wobble * (depth ? 1 : .35);
      heading.y += (random() - .5) * spec.wobble * .5 + (hanging ? -.75 : depth ? spec.up * .35 : .12);
      heading.normalize();
      at.addScaledVector(heading, length / segments);
      // Les rameaux ne traînent pas dans la neige.
      if (at.y < height * .05 && depth) { at.y = height * .05; heading.y = Math.abs(heading.y); }
      points.push(at.clone()); radii.push(Math.max(.0022, radius * (1 - t * (depth ? .72 : .93))));
    }
    branches.push({ points, radii, depth });
    if (depth >= spec.levels - 1) return;
    const count = spec.kids[depth];
    for (let k = 0; k < count; k++) {
      // Départs étagés ; l'angle d'or répartit les rameaux autour de la mère sans alignement.
      const from = depth ? .18 : spec.bole;
      const t = from + (1 - from) * ((k + .35 + .4 * random()) / count) * .96;
      const i = Math.min(segments - 1, Math.floor(t * segments)), f = t * segments - i;
      const origin = points[i].clone().lerp(points[i + 1], f);
      const along = points[i + 1].clone().sub(points[i]).normalize();
      side.set(1, 0, 0); if (Math.abs(along.x) > .9) side.set(0, 0, 1);
      side.cross(along).normalize();
      around.copy(side).applyAxisAngle(along, k * 2.39996 + random() * .7);
      const angle = spec.angle * (.75 + .5 * random());
      const heading2 = along.clone().multiplyScalar(Math.cos(angle)).addScaledVector(around, Math.sin(angle)).normalize();
      if (spec === SPECIES.willow && depth === spec.levels - 2) heading2.y -= .25;
      // Houppier : les branches basses sont longues, celles de la cime courtes.
      const taper = depth ? 1 - .35 * t : 1 - (spec === SPECIES.holly ? .85 : .62) * Math.max(0, (t - from) / (1 - from)) ** (spec === SPECIES.holly ? .9 : 1.4);
      const reach = (depth ? length * .56 : height * spec.length) * taper * (.8 + .4 * random())
        * (spec === SPECIES.willow && depth === spec.levels - 2 ? 1.5 : 1);
      branch(origin, heading2, reach, (radii[i] * (1 - f) + radii[i + 1] * f) * (depth ? .68 : .56), depth + 1);
    }
  };
  if (spec.stems) {
    // Cépée : des tiges droites jaillissent du sol.
    for (let s = 0; s < spec.stems; s++) {
      const a = s * 2.39996, r = height * .16 * Math.sqrt((s + .5) / spec.stems);
      const origin = new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
      const heading = new THREE.Vector3(origin.x * 1.3 / height * 2, 1, origin.z * 1.3 / height * 2).normalize();
      branch(origin, heading, height * (.72 + .3 * random()), height * spec.girth, 0);
    }
  } else branch(new THREE.Vector3(), new THREE.Vector3(0, 1, 0), height * (spec === SPECIES.willow ? .66 : spec === SPECIES.oak || spec === SPECIES.apple ? .76 : .9), height * spec.girth, 0);
  return branches;
}

// Tubes de toutes les branches en une géométrie. arc < 1 : demi-manchon posé sur le dessus (neige).
function tubes(branches, { sides, arc = 1, lift = 0, swell = 1, keep = () => true, size = 1 }) {
  const position = [], normal = [], uv = [], index = [];
  const tangent = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  for (const { points, radii, depth } of branches) {
    const radial = sides[depth], rows = points.length;
    let previous = null, run = 0, length = 0;
    for (let i = 0; i < rows; i++) {
      tangent.copy(points[Math.min(rows - 1, i + 1)]).sub(points[Math.max(0, i - 1)]).normalize();
      if (i) length += points[i].distanceTo(points[i - 1]);
      if (!keep(tangent, depth, i, points[i])) { previous = null; continue; }
      // Repère stable : a regarde vers le haut, perpendiculairement à la branche.
      a.copy(UP).addScaledVector(tangent, -tangent.y);
      if (a.lengthSq() < 1e-4) a.set(1, 0, 0).addScaledVector(tangent, -tangent.x);
      a.normalize(); b.crossVectors(tangent, a);
      // Le manchon de neige s'amincit aux deux bouts.
      const end = arc < 1 ? Math.min(1, .35 + .65 * Math.min(i, rows - 1 - i)) : 1;
      const radius = radii[i] * swell * end, rise = radii[i] * lift;
      const start = position.length / 3;
      for (let k = 0; k <= radial; k++) {
        const angle = (k / radial - .5) * Math.PI * 2 * arc;
        n.copy(a).multiplyScalar(Math.cos(angle)).addScaledVector(b, Math.sin(angle));
        position.push(points[i].x + n.x * radius, points[i].y + n.y * radius + rise * end, points[i].z + n.z * radius);
        normal.push(n.x, n.y, n.z);
        uv.push(k / radial * Math.max(1, Math.round(radius * 6.3 / size)), length / size);
      }
      if (previous !== null) for (let k = 0; k < radial; k++) {
        index.push(previous + k, start + k, previous + k + 1, previous + k + 1, start + k, start + k + 1);
      }
      previous = start; run++;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return geometry;
}

// Écorce de bouleau : blanc crayeux, lenticelles en traits couchés et crevasses sombres.
const birchBark = () => paintShared('birch', 256, 512, () => (u, v) => {
  const row = Math.floor(v * 90), cell = Math.floor(u * 7 + bump(row, 3) * 7);
  const dash = bump(row, cell) > .84 && Math.abs((v * 90) % 1 - .5) < .22 + .2 * bump(cell, row);
  const patch = bump(Math.floor(u * 9), Math.floor(v * 21 + bump(Math.floor(u * 9), 5) * 3)) > .93;
  const grain = bump(Math.floor(u * 256), Math.floor(v * 512)) * 16 + Math.sin(v * 37 + Math.sin(u * 12.566) * 2) * 6;
  const shade = patch ? 46 : dash ? 80 : 214 + grain;
  return [shade, shade - 2, shade - (patch ? 6 : 10), 255];
});

// Feuille (contour en amande, dents pour le houx), légèrement pliée le long de la nervure.
function leafGeometry(length, width, teeth = 0) {
  const steps = teeth ? teeth * 2 : 8, position = [], index = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, tooth = teeth ? (i % 2 ? 1.25 : .72) : 1;
    const w = Math.sin(Math.PI * Math.min(.98, t * .94 + .03)) * width / 2 * tooth;
    position.push(-w, t * length, w * .35, 0, t * length, 0, w, t * length, w * .35);
  }
  for (let i = 0; i < steps; i++) {
    const k = i * 3;
    index.push(k, k + 1, k + 3, k + 1, k + 4, k + 3, k + 1, k + 2, k + 4, k + 2, k + 5, k + 4);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index); geometry.computeVertexNormals();
  return geometry;
}

// Touffe d'aiguilles de pin : brins fins rayonnant d'un point.
function tuftGeometry() {
  const position = [], direction = new THREE.Vector3(), side = new THREE.Vector3();
  for (let i = 0; i < 46; i++) {
    const y = 1 - 1.7 * (i + .5) / 46, r = Math.sqrt(1 - y * y), a = i * 2.39996;
    direction.set(Math.cos(a) * r, y * .8 + .35, Math.sin(a) * r).normalize();
    side.crossVectors(direction, UP).normalize().multiplyScalar(.035);
    const length = .75 + .25 * bump(i, 4);
    position.push(-side.x, 0, -side.z, side.x, 0, side.z, direction.x * length, direction.y * length, direction.z * length);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.computeVertexNormals();
  return geometry;
}

// Points portés par les rameaux des niveaux demandés, répartis de façon reproductible.
function twigPoints(branches, minDepth, count, seed) {
  const twigs = branches.filter(item => item.depth >= minDepth);
  return Array.from({ length: count }, (_, i) => {
    const twig = twigs[Math.floor(bump(seed, i + 1) * twigs.length)];
    const last = twig.points.length - 1, t = .25 + .75 * bump(i + 2, seed + 7);
    const k = Math.min(last - 1, Math.floor(t * last));
    return twig.points[k].clone().lerp(twig.points[k + 1], t * last - k);
  });
}

export function buildWinterTree(spec, context = {}) {
  const p = spec.params, kind = SPECIES[p.species] ? p.species : 'oak', shape = SPECIES[kind];
  const group = new THREE.Group(), H = p.height, seed = p.seed;
  const branches = grow(shape, H, seed);

  const bark = kind === 'birch' ? new THREE.MeshStandardMaterial({ map: birchBark(), roughness: .82 })
    : kind === 'dogwood' ? new THREE.MeshStandardMaterial({ color: new THREE.Color(shape.bark), roughness: .55 })
      : dyedMaterial(context, 'bark', shape.bark, { normal: 1.3 });
  // Chez le bouleau, seuls le tronc et les charpentières sont blancs : les rameaux sont bruns et sombres.
  const trunkDepth = kind === 'birch' ? 2 : 9;
  const sides = [12, 7, 4, 3, 3];
  mesh(group, tubes(branches.filter(item => item.depth < trunkDepth), { sides, size: .5 }), bark);
  if (trunkDepth < 9) mesh(group, tubes(branches.filter(item => item.depth >= trunkDepth), { sides, size: .5 }),
    new THREE.MeshStandardMaterial({ color: 0x3a2a26, roughness: .8 }));

  if (p.snow > 0) {
    const snow = freshSnow(context);
    // La neige tient sur les portions peu pentues, par plaques.
    const keep = (tangent, depth, i, at) => depth < 4 && Math.abs(tangent.y) < .55 + .4 * p.snow && !(shape.stems && at.y < H * .3)
      && bump(depth * 7 + Math.floor(at.x * 9), Math.floor(at.z * 9) + i) < .6 + .4 * p.snow;
    mesh(group, tubes(branches, { sides: [8, 6, 4, 3, 3], arc: .55, lift: .5 + .4 * p.snow, swell: 1 + 1.1 * p.snow, keep, size: 1.2 }), snow);
    // Bourrelet au pied : le tronc sort de la neige au lieu d'être posé dessus.
    const radius = shape.stems ? H * .2 : branches[0].radii[0] * 3.4;
    const mound = mesh(group, new THREE.SphereGeometry(radius, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2), snow);
    mound.scale.y = .22 + .14 * p.snow;
  }

  const q = new THREE.Quaternion(), heading = new THREE.Vector3();
  const scatter = (geometry, material, points, scale, tilt = 1, colors) => {
    if (!points.length) return;
    instances(group, geometry, material, points.length, (i, o) => {
      o.position.copy(points[i]);
      heading.set(bump(i, 11) - .5, (bump(i, 12) - .5) * tilt + (1 - tilt), bump(i, 13) - .5).normalize();
      o.quaternion.copy(q.setFromUnitVectors(UP, heading));
      o.rotateY(bump(i, 14) * 6.283);
      o.scale.setScalar(scale * (.75 + .5 * bump(i, 15)));
    }, colors);
  };
  const leafy = options => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .7, ...options });
  // Grappes : quelques fruits serrés autour de chaque point.
  const clusters = (count, per, spread, radius, color, minDepth = 2) => {
    const points = [];
    twigPoints(branches, minDepth, count, seed + 3).forEach((at, c) => {
      for (let k = 0; k < per; k++) points.push(new THREE.Vector3(at.x + (bump(c, k) - .5) * spread,
        at.y - bump(k, c + 1) * spread * .8, at.z + (bump(c + 2, k) - .5) * spread));
    });
    const berry = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(color), roughness: .3, clearcoat: .8 });
    scatter(new THREE.SphereGeometry(radius, 8, 6), berry, points, 1, 1);
  };

  if (kind === 'holly') {
    const greens = ['#1d4a27', '#245a30', '#173d22', '#2c6236'];
    scatter(leafGeometry(.11, .062, 5), leafy({ roughness: .32 }), twigPoints(branches, 1, Math.round(1500 * Math.sqrt(H / 2.5)), seed), H / 2.6 * 1.25, 1.6, greens);
    clusters(46, 5, .06 * H / 2.5, .016 * Math.sqrt(H / 2.5), '#b3121c', 1);
  }
  if (kind === 'rowan') clusters(54, 14, .13, .017, '#c4291b');
  if (kind === 'apple') clusters(30, 1, .02, .042, '#8f1a1e');
  // Feuilles sèches qui restent tout l'hiver (marcescence).
  if (kind === 'beech') scatter(leafGeometry(.085, .048), leafy(), twigPoints(branches, 3, 900, seed + 5), H / 4.5, 2, ['#a8672f', '#8d5426', '#bd8244']);
  if (kind === 'oak') scatter(leafGeometry(.095, .056, 3), leafy(), twigPoints(branches, 3, 260, seed + 5), H / 4.5, 2, ['#8a5a2c', '#6f4522']);
  if (kind === 'pine') {
    const tips = branches.filter(item => item.depth >= 1).flatMap(item => {
      const n = item.points.length - 1;
      return (item.depth === 1 ? [n] : [n, n - 1, Math.ceil(n / 2)]).map(i => item.points[i]);
    });
    const needle = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .75 });
    scatter(tuftGeometry(), needle, tips, H * .042, .7, ['#2f5138', '#3d6045', '#274730', '#48694c']);
    if (p.snow > .3) {
      // Plusieurs petits paquets irréguliers par touffe plutôt qu'une galette.
      const cap = tips.filter((_, i) => bump(i, 21) < p.snow * .6).flatMap((at, i) => [0, 1, 2].map(k => new THREE.Vector3(
        at.x + (bump(i, k + 31) - .5) * H * .05, at.y + (bump(k + 2, i) - .5) * H * .014, at.z + (bump(i + 5, k) - .5) * H * .05)));
      instances(group, new THREE.IcosahedronGeometry(1, 1), freshSnow(context), cap.length, (i, o) => {
        o.position.copy(cap[i]); o.position.y += H * .022;
        o.scale.set(H * .017, H * .007, H * .014).multiplyScalar(.6 + .8 * bump(i, 23)); o.rotation.set((bump(i, 24) - .5) * .5, bump(i, 22) * 6.283, (bump(i, 25) - .5) * .5);
      });
    }
  }

  if (p.lights) {
    const points = twigPoints(branches, 1, Math.min(520, Math.round(90 * H)), seed + 9);
    const color = { warm: '#ffc37a', cold: '#dceaff', gold: '#ffb140' }[p.lightColor] ?? '#ffc37a';
    scatter(new THREE.SphereGeometry(.014, 8, 6), glowMaterial(color, 3.2), points, 1, 1);
    const glow = new THREE.PointLight(new THREE.Color(color), .2 * H, H * 1.6, 2);
    glow.position.set(0, H * .5, H * .22); group.add(glow);
  }
  return { object: group, dispose: () => disposeTree(group) };
}
