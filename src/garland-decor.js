// Décors accrochés le long d'une guirlande : boules, nœuds, ruban enroulé, pommes de pin, baies,
// agrumes, cannelle, cloches, étoiles, flocons, sucres d'orge, bonshommes, poinsettias, perles.
import * as THREE from 'three';
import * as shapes from './tree-ornament-shapes.js';
import { bump, instances, srgb } from './props-kit.js';

const BAUBLES = ['#a3121c', '#c9932e', '#1f5a3a', '#d9d9d9'];
const UP = new THREE.Vector3(0, 1, 0);

const painted = (extra = {}) => new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .35, clearcoat: .8, side: THREE.DoubleSide, ...extra });
const tintable = (extra = {}) => new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .25, clearcoat: 1, side: THREE.DoubleSide, ...extra });

function pinecone() {
  const points = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20, ridge = i % 2 ? .72 : 1;
    points.push(new THREE.Vector2(Math.sin(Math.PI * t ** .8) * .5 * (1 - .35 * t) * ridge + .02, t * 1.5 - .75));
  }
  const geometry = new THREE.LatheGeometry(points, 14), p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + .2 * Math.max(0, Math.sin(a * 7 + p.getY(i) * 11));
    p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k);
  }
  geometry.computeVertexNormals();
  return geometry;
}

// Fleur de poinsettia : deux couronnes de bractées autour d'un cœur jaune.
function poinsettia(hex) {
  const bract = (length, width, lift, angle, color) => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.quadraticCurveTo(width, length * .45, 0, length);
    shape.quadraticCurveTo(-width, length * .45, 0, 0);
    return shapes.paint(new THREE.ShapeGeometry(shape, 10).rotateX(lift).rotateZ(angle), color);
  };
  const dark = new THREE.Color(hex).multiplyScalar(.75).getHex(), light = new THREE.Color(hex).getHex();
  const parts = [];
  for (let i = 0; i < 6; i++) parts.push(bract(1, .42, .22, i * Math.PI / 3, dark));
  for (let i = 0; i < 6; i++) parts.push(bract(.68, .3, .5, i * Math.PI / 3 + .5, light));
  for (let i = 0; i < 6; i++) parts.push(shapes.paint(new THREE.SphereGeometry(.07, 8, 6).translate(Math.cos(i) * .13, Math.sin(i) * .13, .22), 0xe8c33c));
  return shapes.merge(parts);
}

// Espacement (éléments par mètre), taille (m), avance devant le fil et retombée, en unités du rayon végétal.
const PLAN = {
  baubles: { per: 4.5, size: .046, forward: .9, drop: .5 }, bows: { per: 1.3, size: .085, forward: 1.05, drop: .1 },
  pinecones: { per: 2.6, size: .05, forward: .85, drop: .35 }, berries: { per: 7, size: .013, forward: .95, drop: .1 },
  oranges: { per: 2, size: .06, forward: 1, drop: .3 }, cinnamon: { per: 1.6, size: .045, forward: .95, drop: .45 },
  bells: { per: 2.2, size: .045, forward: .95, drop: .7 }, stars: { per: 2.4, size: .048, forward: 1, drop: .2 },
  snowflakes: { per: 1.8, size: .05, forward: 1.05, drop: .15 }, candycanes: { per: 1.7, size: .05, forward: 1, drop: .5 },
  gingerbread: { per: 1.4, size: .055, forward: 1, drop: .65 }, poinsettias: { per: 1.2, size: .085, forward: 1.05, drop: 0 }
};

export function layDecor(group, curve, { decor = [], density = 1, size = 1, colors = [], radius = .06, seed = 3 } = {}) {
  const length = curve.getLength();
  if (length < .05 || !decor.length) return;
  const pick = (i, fallback) => (colors.length ? colors : fallback)[i % (colors.length || fallback.length)];
  const clear = Math.max(radius, .03);

  decor.forEach((kind, k) => {
    const s = seed + k * 41;
    if (kind === 'ribbon') return ribbon(group, curve, clear * 1.12, .02 * size, colors[0] ?? '#a81420', density);
    if (kind === 'pearls') return pearls(group, curve, clear * 1.05, .011 * size, colors[colors.length - 1] ?? '#f4ecd8');
    const plan = PLAN[kind];
    if (!plan) return;
    const count = Math.max(1, Math.min(260, Math.round(length * plan.per * density)));
    const unit = plan.size * size * 1.3;
    const place = (i, o, lift = 0) => {
      // Décalage propre à chaque décor : deux décors choisis ensemble ne se superposent pas.
      const u = Math.min(.995, Math.max(.005, (i + .25 + ((k * .37) % .5) + (bump(i, s) - .5) * .4) / count));
      curve.getPointAt(u, o.position);
      o.position.y += (bump(i, s + 1) - .5 - plan.drop * .5) * clear + lift;
      o.position.z += clear * plan.forward * (1.02 + bump(i, s + 2) * .25) + unit * .25;
      o.rotation.set((bump(i, s + 3) - .5) * .35, (bump(i, s + 4) - .5) * .7, (bump(i, s + 5) - .5) * .5);
      o.scale.setScalar(unit * (.82 + bump(i, s + 6) * .36));
    };
    const set = (geometry, material, each = place, palette) => {
      const out = instances(group, geometry, material, count, each, palette);
      out.name = `garland-${kind}`;
      return out;
    };
    if (kind === 'baubles') {
      set(new THREE.SphereGeometry(1, 24, 18), tintable({ metalness: .75, roughness: .16 }), place, Array.from({ length: count }, (_, i) => pick(i, BAUBLES)));
      set(new THREE.CylinderGeometry(.28, .3, .34, 12).translate(0, 1.08, 0), new THREE.MeshStandardMaterial({ color: srgb('#c9a44a'), metalness: 1, roughness: .3 }));
    } else if (kind === 'berries') {
      // Grappes de trois baies de houx.
      instances(group, new THREE.SphereGeometry(1, 10, 8), tintable({ roughness: .2 }), count * 3, (i, o) => {
        const bunch = Math.floor(i / 3), a = (i % 3) * 2.1 + bunch;
        place(bunch, o);
        o.position.x += Math.cos(a) * unit * .9; o.position.y += Math.sin(a) * unit * .9;
      }, Array.from({ length: count * 3 }, (_, i) => pick(Math.floor(i / 3), ['#a3121c']))).name = 'garland-berries';
    } else if (kind === 'pinecones') {
      set(pinecone(), new THREE.MeshStandardMaterial({ color: srgb(colors[0] ?? '#6b4526'), roughness: .85 }), (i, o) => { place(i, o); o.rotation.x += Math.PI * .85; });
    } else if (kind === 'bows') {
      // Une géométrie par couleur : les nœuds gardent leurs ombres peintes.
      const set2 = colors.length ? colors.slice(0, 4) : ['#9a1016'];
      set2.forEach((hex, c) => {
        const n = Math.ceil((count - c) / set2.length);
        if (n > 0) instances(group, shapes.velvetBow(new THREE.Color(hex).getHex()), painted({ roughness: .6 }), n, (i, o) => place(i * set2.length + c, o)).name = 'garland-bows';
      });
    } else if (kind === 'cinnamon') {
      set(shapes.merge([-1, 0, 1].map(n => shapes.paint(new THREE.CylinderGeometry(.14, .14, 2.3, 10).translate(n * .25, 0, Math.abs(n) * -.08), n ? 0x7a4320 : 0x8f5228))), painted({ roughness: .85, clearcoat: 0 }),
        (i, o) => { place(i, o); o.rotation.z += 1.1 + (bump(i, 9) - .5); });
    } else if (kind === 'poinsettias') {
      const set2 = colors.length ? colors.slice(0, 3) : ['#c4121f'];
      set2.forEach((hex, c) => {
        const n = Math.ceil((count - c) / set2.length);
        if (n > 0) instances(group, poinsettia(hex), painted({ roughness: .7, clearcoat: 0 }), n, (i, o) => place(i * set2.length + c, o)).name = 'garland-poinsettias';
      });
    } else {
      const geometry = { oranges: shapes.orangeSlice, bells: shapes.bell, stars: shapes.strawStar, snowflakes: shapes.snowflake, candycanes: shapes.candyCane, gingerbread: shapes.gingerbread }[kind]();
      set(geometry, painted(kind === 'bells' ? { metalness: .85, roughness: .22 } : {}));
    }
  });
}

// Ruban enroulé en hélice autour du feuillage.
function ribbon(group, curve, radius, width, hex, density) {
  const length = curve.getLength(), turns = Math.max(1, length * 2.4 * density), steps = Math.min(900, Math.max(40, Math.round(turns * 22)));
  const positions = [], indices = [], point = new THREE.Vector3(), tangent = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), radial = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const u = i / steps, a = u * turns * Math.PI * 2;
    curve.getPointAt(u, point); curve.getTangentAt(u, tangent);
    side.crossVectors(tangent, UP);
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    side.normalize(); up.crossVectors(side, tangent).normalize();
    radial.copy(up).multiplyScalar(Math.sin(a)).addScaledVector(side, Math.cos(a));
    point.addScaledVector(radial, radius);
    for (const w of [-width, width]) positions.push(point.x + tangent.x * w, point.y + tangent.y * w, point.z + tangent.z * w);
    if (i < steps) { const n = i * 2; indices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial({ color: srgb(hex), roughness: .5, sheen: 1, sheenRoughness: .35, sheenColor: srgb(hex), side: THREE.DoubleSide }));
  mesh.name = 'garland-ribbon'; mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
}

// Chapelet de perles en petites guirlandes, devant le feuillage.
function pearls(group, curve, radius, size, hex) {
  const length = curve.getLength(), swags = Math.max(1, Math.round(length / .45)), count = Math.min(900, Math.max(6, Math.round(length / (size * 2.3))));
  instances(group, new THREE.SphereGeometry(size, 12, 10), new THREE.MeshPhysicalMaterial({ color: srgb(hex), roughness: .18, clearcoat: 1, metalness: .15, iridescence: .5 }), count, (i, o) => {
    const u = (i + .5) / count, local = (u * swags) % 1;
    curve.getPointAt(u, o.position);
    o.position.y -= radius * 1.1 * 4 * local * (1 - local) - radius * .3;
    o.position.z += radius;
  }).name = 'garland-pearls';
}
