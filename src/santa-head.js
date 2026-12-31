// Tête du père Noël, décrite autour du centre du crâne : face vers +z. Peau modelée (sculpt.js),
// yeux vitreux à paupières, barbe, moustache, sourcils et cheveux brin par brin, bonnet bordé de fourrure.
import * as THREE from 'three';
import { fur, strands, velvet } from './santa-materials.js';
import { material, mesh, smooth, srgb } from './props-kit.js';
import { blob, carve, limb, sculpt } from './sculpt.js';

const SIDES = [-1, 1];
const SKIN = '#c58c74', LOCK = '#d8d2c6', HAIR = '#f1ece1';

const HEAD = [
  blob([0, .01, -.006], [.1, .125, .108], SKIN), blob([0, -.052, .024], [.078, .06, .072], SKIN),
  ...SIDES.flatMap(s => [blob([s * .052, -.024, .07], [.037, .032, .033], SKIN), limb([s * .014, .036, .092], [s * .064, .034, .076], .018, .012, SKIN),
    blob([s * .101, -.008, -.008], [.012, .031, .021], SKIN), blob([s * .015, -.022, .112], [.012, .0105, .012], SKIN)]),
  limb([0, .026, .098], [0, -.012, .122], .011, .016, SKIN), blob([0, -.018, .124], [.019, .0175, .018], SKIN),
  blob([0, -.063, .094], [.022, .0085, .011], '#a3564f'), limb([0, -.09, -.01], [0, -.16, -.015], .058, .066, SKIN)
];
const CUTS = [...SIDES.map(s => carve(blob([s * .037, .012, .108], [.02, .0125, .023], SKIN), .007)),
  carve(limb([-.018, -.0545, .104], [.018, -.0545, .104], .0035, .0035), .004)];

const ROSY = srgb('#b0524b'), SHADE = srgb('#7d4a3c');
function skinPaint(x, y, z, color) {
  const side = Math.abs(x);
  const cheek = smooth(.042, .006, Math.hypot(side - .052, y + .022, z - .1));
  const nose = smooth(.034, .006, Math.hypot(x, y + .018, z - .142));
  color.lerp(ROSY, Math.min(.55, cheek * .5 + nose * .42));
  // Orbites et plis : un peu d'ombre ; rides du front.
  color.lerp(SHADE, smooth(.03, .012, Math.hypot(side - .037, y - .012, z - .092)) * .45);
  color.lerp(SHADE, smooth(.03, .045, y) * smooth(.085, .068, y) * smooth(.05, .09, z) * Math.max(0, Math.sin(y * 520 + x * 30)) * .2);
}
skinPaint.key = 'santa-peau';

function eyes(head) {
  const white = new THREE.MeshPhysicalMaterial({ color: srgb('#b9b0a4'), roughness: .2, clearcoat: 1, clearcoatRoughness: .05 });
  const iris = new THREE.MeshPhysicalMaterial({ color: srgb('#34546b'), roughness: .1, clearcoat: 1 });
  const pupil = material('#07080a', { roughness: .1 }), lid = material('#b87d68', { roughness: .75 });
  const spark = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const s of SIDES) {
    const x = s * .037, y = .012, z = .087, r = .0128;
    mesh(head, new THREE.SphereGeometry(r, 24, 16), white, x, y, z);
    mesh(head, new THREE.CircleGeometry(.0058, 24), iris, x, y - .0006, z + r + .0001);
    mesh(head, new THREE.CircleGeometry(.0027, 16), pupil, x, y - .0006, z + r + .0003);
    mesh(head, new THREE.CircleGeometry(.0011, 8), spark, x + .0021, y + .0017, z + r + .0005);
    // Paupières : calottes au-dessus et au-dessous, le regard reste rieur.
    mesh(head, new THREE.SphereGeometry(r * 1.13, 24, 10, 0, Math.PI * 2, 0, 1.36), lid, x, y, z);
    mesh(head, new THREE.SphereGeometry(r * 1.11, 24, 8, 0, Math.PI * 2, 1.96, Math.PI - 1.96), lid, x, y, z);
  }
}

function beard(head) {
  const base = sculpt(head, { parts: [blob([0, -.122, .058], [.082, .058, .05], LOCK), blob([0, -.19, .082], [.052, .07, .034], LOCK),
    ...SIDES.flatMap(s => [limb([s * .093, -.005, .012], [s * .07, -.09, .05], .017, .033, LOCK), blob([s * .052, -.11, .068], [.042, .046, .032], LOCK)])],
  cell: .0065, blend: .035, mottle: .1, surface: { roughness: 1 } });
  strands(head, base.geometry, { count: 4200, color: HAIR, width: .0008, curl: .13, seed: 3, jitter: .2,
    long: p => .03 + .05 * smooth(-.02, -.2, p.y),
    keep: (p, n) => n.z > -.45,
    flow: (p, n, out) => out.set(p.x * 1.2, -1, .12).addScaledVector(n, .22) });
  for (const s of SIDES) {
    const curve = new THREE.CatmullRomCurve3([[0, -.04, .122], [.026, -.047, .122], [.055, -.062, .1], [.082, -.052, .072]].map(([x, y, z]) => new THREE.Vector3(s * x, y, z)));
    const core = new THREE.TubeGeometry(curve, 24, .0075, 8);
    mesh(head, core, material(LOCK, { roughness: 1 }));
    strands(head, core, { count: 750, color: HAIR, width: .00065, curl: .1, seed: 11 + s, jitter: .16,
      long: p => .028 - .1 * Math.max(0, Math.abs(p.x) - .06), flow: (p, n, out) => out.set(s, -.45, -.2).addScaledVector(n, .3) });
    const brow = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[.014, .034, .11], [.038, .045, .104], [.064, .036, .09]].map(([x, y, z]) => new THREE.Vector3(s * x, y, z))), 12, .0035, 6);
    mesh(head, brow, material(LOCK, { roughness: 1 }));
    strands(head, brow, { count: 220, color: HAIR, width: .00045, curl: .1, seed: 21 + s, jitter: .22, long: () => .017, flow: (p, n, out) => out.set(s, .15, .1).addScaledVector(n, .5) });
  }
}

function hair(head) {
  const base = sculpt(head, { parts: [blob([0, -.028, -.062], [.098, .085, .058], LOCK), ...SIDES.map(s => blob([s * .082, -.05, -.038], [.034, .07, .045], LOCK))],
    cell: .009, blend: .04, mottle: .1, surface: { roughness: 1 } });
  strands(head, base.geometry, { count: 2200, color: HAIR, width: .0008, curl: .16, seed: 5, jitter: .2,
    long: p => .04 + .035 * smooth(.02, -.1, p.y), keep: (p, n) => n.z < .6 && p.y < .045,
    flow: (p, n, out) => out.set(p.x * .8, -1, -.1).addScaledVector(n, .2) });
}

// Bonnet : manche de velours qui s'affine et retombe sur le côté, revers de fourrure, pompon.
function hat(head, color) {
  const path = new THREE.CatmullRomCurve3([[0, .07, -.008], [0, .155, -.022], [.042, .212, -.045], [.115, .2, -.062], [.158, .128, -.052], [.17, .058, -.035]].map(p => new THREE.Vector3(...p)));
  const tubular = 48, radial = 32, cap = new THREE.TubeGeometry(path, tubular, 1, radial), at = cap.attributes.position, centre = new THREE.Vector3(), q = new THREE.Vector3();
  for (let i = 0; i < at.count; i++) {
    const row = Math.floor(i / (radial + 1)), t = row / tubular, a = (i % (radial + 1)) / radial * Math.PI * 2;
    path.getPointAt(t, centre);
    const radius = (.014 + .091 * Math.pow(1 - t, 1.25)) * (1 + .07 * Math.sin(a * 3 + t * 17) * Math.min(1, t * 3));
    q.fromBufferAttribute(at, i).sub(centre).multiplyScalar(radius).add(centre); at.setXYZ(i, q.x, q.y, q.z);
  }
  cap.computeVertexNormals();
  mesh(head, cap, velvet(color, [14, 5], { side: THREE.DoubleSide }));
  const rim = new THREE.CatmullRomCurve3(Array.from({ length: 12 }, (_, i) => {
    const a = i / 12 * Math.PI * 2;
    return new THREE.Vector3(Math.sin(a) * .103, .068 + Math.cos(a) * .017, -.006 + Math.cos(a) * .11);
  }), true);
  fur(head, rim, .022, { count: 2600, long: .016, closed: true, seed: 31 });
  const end = path.getPointAt(1), ball = new THREE.SphereGeometry(.03, 24, 16);
  ball.translate(end.x, end.y - .022, end.z);
  mesh(head, ball, material('#e6e0d3', { roughness: 1 }));
  strands(head, ball, { count: 800, color: HAIR, width: .001, curl: .3, seed: 41, jitter: .5, long: () => .019, flow: (p, n, out) => out.copy(n) });
}

function glasses(head) {
  const gold = material('#c89b4a', { metalness: 1, roughness: .28 });
  const wire = points => mesh(head, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))), 24, .0012, 6), gold);
  for (const s of SIDES) {
    const rim = mesh(head, new THREE.TorusGeometry(.0205, .0017, 8, 40), gold, s * .034, -.003, .138);
    rim.scale.y = .72; rim.rotation.y = s * .12;
    wire([[s * .054, -.001, .135], [s * .09, .006, .09], [s * .106, .006, .02], [s * .108, -.012, -.01]]);
  }
  wire([[-.0135, .001, .14], [0, .009, .141], [.0135, .001, .14]]);
}

export function buildSantaHead(parent, { color, spectacles }) {
  const head = new THREE.Group(); head.name = 'santa-head'; parent.add(head);
  sculpt(head, { parts: HEAD, cuts: CUTS, cell: .0042, blend: .016, mottle: .035, fast: true, paint: skinPaint, surface: { roughness: .62, sheen: .25, sheenColor: srgb('#c0705a') } });
  eyes(head); beard(head); hair(head); hat(head, color);
  if (spectacles) glasses(head);
  return head;
}
