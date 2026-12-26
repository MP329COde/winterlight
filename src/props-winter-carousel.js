// Manège à chevaux de bois : plateau, tambour à miroirs, chevaux sur barres torsadées, fronton à
// médaillons et toile rayée. Origine au sol, au centre ; 4,3 m de diamètre à l'échelle 1.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bump, disposeTree, glowMaterial, instances, material, mesh, srgb } from './props-kit.js';
import { drift, freshSnow, satin } from './outdoor-kit.js';
import { photoMaterial, worldUv } from './pbr-assets.js';
import { horseModel } from './props-animals.js';
import { createParticles, flickerLevel, fxUpdater, twinkle } from './motion-fx.js';

const TAU = Math.PI * 2, DECK = .36, CROWN = 2.62, R = 2.05;
const lathe = (points, n = 72) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), n);
const around = (n, r, y, shift = 0) => Array.from({ length: n }, (_, i) => { const a = (i + shift) / n * TAU; return [Math.sin(a) * r, y, Math.cos(a) * r, a]; });

// Toile : profil légèrement creusé entre le mât et le fronton, un secteur par bande, cousu et tendu.
function canopy(parity) {
  const geometry = new THREE.BufferGeometry(), position = [], index = [], cols = 6, rows = 14;
  for (let s = 0; s < 8; s++) {
    const base = position.length / 3;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const t = j / rows, u = i / cols, a = (s * 2 + parity + u) / 16 * TAU, r = .16 + (R + .1 - .16) * t;
      const y = CROWN + .34 + .95 * (1 - t) ** 1.45 - .035 * Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, t * 1.1));
      position.push(Math.sin(a) * r, y, Math.cos(a) * r);
      if (i < cols && j < rows) { const q = base + j * (cols + 1) + i; index.push(q, q + cols + 1, q + 1, q + 1, q + cols + 1, q + cols + 2); }
    }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); geometry.setIndex(index); geometry.computeVertexNormals();
  return geometry;
}

export function buildCarousel(spec, context = {}) {
  const p = spec.params, group = new THREE.Group(), turn = new THREE.Group(); group.add(turn);
  const gilt = material(p.accent, { metalness: .92, roughness: .27 }), brass = material('#d2ab55', { metalness: .95, roughness: .2 });
  const lacquer = hex => new THREE.MeshPhysicalMaterial({ color: srgb(hex), roughness: .38, clearcoat: .8, clearcoatRoughness: .15 });
  const cloth = hex => new THREE.MeshPhysicalMaterial({ color: srgb(hex), roughness: .82, sheen: .4, sheenRoughness: .6, side: THREE.DoubleSide });
  const cream = lacquer('#f1e7d0'), red = lacquer(p.color), pine = photoMaterial(context, 'pine', { tint: '#e8d2b4', roughness: .8 });
  const glass = new THREE.MeshStandardMaterial({ color: 0xe2e8ee, metalness: 1, roughness: .06, envMapIntensity: 1.8 });

  // Socle fixe à deux marches, puis plateau tournant et sa jupe moulurée.
  mesh(group, worldUv(lathe([[0, 0], [R + .42, 0], [R + .42, .1], [R + .4, .12], [R + .22, .12], [R + .22, .22], [R + .2, .24], [0, .24]]), 'pine'), pine);
  mesh(turn, lathe([[R - .02, .25], [R + .06, .27], [R + .06, .33], [R + .02, .345]]), red);
  mesh(turn, worldUv(new THREE.CylinderGeometry(R + .02, R + .02, .02, 72), 'pine'), pine, 0, DECK - .01);
  for (const y of [.265, .335]) mesh(turn, new THREE.TorusGeometry(R + .06, .012, 8, 96).rotateX(Math.PI / 2), gilt, 0, y);

  // Tambour central : dix miroirs biseautés, pilastres dorés, plinthe et corniche.
  mesh(turn, lathe([[.6, DECK], [.68, DECK], [.68, DECK + .1], [.62, DECK + .14], [.6, DECK + .5], [.63, DECK + .54], [.6, DECK + .58], [.58, CROWN - .3], [.64, CROWN - .24], [.7, CROWN - .1], [.72, CROWN]], 40), cream);
  for (const [x, y, z, a] of around(10, .6, 0, .5)) {
    mesh(turn, new RoundedBoxGeometry(.27, 1.2, .02, 2, .008), glass, x, DECK + 1.24, z).rotation.y = a;
    for (const [w, h, dy] of [[.31, .03, .62], [.31, .03, -.62]]) mesh(turn, new RoundedBoxGeometry(w, h, .035, 2, .01), gilt, x * 1.01, DECK + 1.24 + dy, z * 1.01).rotation.y = a;
    mesh(turn, new THREE.TorusGeometry(.075, .014, 8, 28, Math.PI), gilt, x * 1.03, DECK + 1.87, z * 1.03).rotation.y = a;
    mesh(turn, new RoundedBoxGeometry(.2, .26, .02, 2, .006), red, x * 1.03, DECK + .32, z * 1.03).rotation.y = a;
  }
  instances(turn, lathe([[0, 0], [.03, 0], [.035, .04], [.022, .08], [.022, 1.3], [.036, 1.35], [0, 1.38]], 12), gilt, 10, (i, o) => { const [x, , z] = around(10, .625, 0)[i]; o.position.set(x, DECK + .56, z); });

  // Chevaux : deux modèles, copies à géométries partagées ; harnais doré, plumet, tapis de selle.
  const coats = ['#8a1c24', '#2b2f3a'].map(mane => { const horse = new THREE.Group(); horseModel(horse, { mane }); return horse; });
  const twist = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 80 }, (_, i) => { const t = i / 79; return new THREE.Vector3(Math.cos(t * 60) * .004, t, Math.sin(t * 60) * .004); })), 240, .012, 6);
  const riders = [];
  for (let i = 0; i < p.horses; i++) {
    const a = i / p.horses * TAU, x = Math.sin(a) * 1.42, z = Math.cos(a) * 1.42, seat = new THREE.Group(), ride = satin(['#a3161f', '#1f4d3a', '#24406e', '#7a2a5a'][i % 4]);
    seat.position.set(x, 0, z); seat.rotation.y = a + Math.PI; turn.add(seat);
    mesh(turn, twist, brass, x, DECK, z).scale.y = CROWN - DECK + .1;
    seat.add(coats[i % 2].clone());
    mesh(seat, new THREE.SphereGeometry(1, 28, 18), ride, -.02, .675).scale.set(.17, .09, .142);
    mesh(seat, new THREE.SphereGeometry(1, 24, 14), material('#5a2c1a', { roughness: .45 }), -.02, .735).scale.set(.12, .045, .09);
    for (const side of [-1, 1]) mesh(seat, new THREE.TorusGeometry(.03, .006, 6, 18), brass, .01, .5, side * .15);
    for (const [px, r] of [[.1, .135], [-.13, .14]]) mesh(seat, new THREE.TorusGeometry(r, .008, 8, 36).rotateY(Math.PI / 2), gilt, px, .6);
    mesh(seat, new THREE.TorusGeometry(.066, .006, 6, 24).rotateY(Math.PI / 2 - .5), gilt, .49, .96);
    mesh(seat, new THREE.ConeGeometry(.026, .13, 10), ride, .4, 1.16).rotation.z = .25; mesh(seat, new THREE.SphereGeometry(.014, 10, 8), gilt, .385, 1.1);
    riders.push({ seat, phase: i * 2.4 });
  }

  // Fronton : panneaux peints alternés, médaillons à miroir, moulures ; toile rayée et lambrequin.
  for (let k = 0; k < 16; k++) {
    const [x, , z, a] = around(16, R + .1, 0, .5)[k];
    mesh(turn, new RoundedBoxGeometry(.85, .32, .035, 2, .012), k % 2 ? cream : red, x, CROWN + .16, z).rotation.y = a;
    mesh(turn, new THREE.CylinderGeometry(.09, .09, .012, 28).rotateX(Math.PI / 2).rotateY(a), glass, x * 1.012, CROWN + .16, z * 1.012);
    mesh(turn, new THREE.TorusGeometry(.098, .015, 8, 32), gilt, x * 1.014, CROWN + .16, z * 1.014).rotation.y = a;
    for (const side of [-1, 1]) mesh(turn, new THREE.TorusGeometry(.055, .009, 6, 20, 4.4), gilt, x * 1.012 + Math.cos(a) * side * .22, CROWN + .16, z * 1.012 - Math.sin(a) * side * .22).rotation.set(0, a, side * 1.2);
  }
  for (const [y, r] of [[CROWN - .01, .026], [CROWN + .34, .03]]) mesh(turn, new THREE.TorusGeometry(R + .13, r, 10, 96).rotateX(Math.PI / 2), gilt, 0, y);
  const scallop = shift => mergeGeometries(Array.from({ length: 16 }, (_, k) => {
    const g = new THREE.PlaneGeometry(1, 1, 12, 4), at = g.attributes.position;
    for (let i = 0; i < at.count; i++) { const u = at.getX(i) + .5, v = .5 - at.getY(i), a = (k * 2 + shift + u) / 32 * TAU; at.setXYZ(i, Math.sin(a) * (R + .1), CROWN - .02 - v * (.06 + .13 * Math.sqrt(Math.max(0, Math.sin(Math.PI * u)))), Math.cos(a) * (R + .1)); }
    g.computeVertexNormals(); return g;
  }));
  const main = cloth(p.color), pale = cloth('#f3ead8');
  mesh(turn, scallop(0), main); mesh(turn, scallop(1), pale); mesh(turn, canopy(0), main); mesh(turn, canopy(1), pale);
  mesh(turn, new THREE.CircleGeometry(R + .08, 64).rotateX(Math.PI / 2), photoMaterial(context, 'pine', { tint: '#c9a884' }), 0, CROWN + .01).castShadow = false;
  mesh(turn, lathe([[0, 0], [.2, 0], [.22, .05], [.12, .1], [.09, .18], [.13, .24], [.1, .31], [.03, .36], [.02, .48], [0, .56]], 32), gilt, 0, CROWN + 1.27);

  // Ampoules : fronton haut et bas, arêtes de la toile, corniche du tambour.
  const lamps = [...around(48, R + .16, CROWN - .01), ...around(48, R + .17, CROWN + .34), ...around(24, .74, CROWN - .06)];
  for (let k = 0; k < 16; k++) for (let j = 1; j < 9; j++) { const t = j / 9, a = k / 16 * TAU, r = .16 + (R - .06) * t; lamps.push([Math.sin(a) * r, CROWN + .36 + .95 * (1 - t) ** 1.45, Math.cos(a) * r]); }
  instances(turn, new THREE.SphereGeometry(.02, 10, 8), glowMaterial('#ffc27b', 3.2), lamps.length, (i, o) => o.position.set(lamps[i][0], lamps[i][1], lamps[i][2])).castShadow = false;
  turn.add(createParticles('halo', lamps.filter((_, i) => i % 2 === 0).map(q => q.slice(0, 3)), { color: 0xffb060, size: .2, opacity: .22 }));
  const warm = new THREE.PointLight(0xffbe78, 4, 7, 1.7); warm.position.set(0, CROWN - .25, 0); warm.userData.liteSkip = true;
  const rim = new THREE.Group(); rim.position.set(0, 0, 0); rim.add(warm); warm.position.z = 1.6; group.add(rim);

  if (p.snow) {
    const snow = freshSnow(context), cap = new THREE.PlaneGeometry(1, 1, 96, 16), at = cap.attributes.position, uv = cap.attributes.uv;
    for (let i = 0; i < at.count; i++) {
      const a = (at.getX(i) + .5) * TAU, v = .5 - at.getY(i), reach = .56 + .1 * Math.sin(a * 3 + 1) + .06 * Math.sin(a * 7) + .03 * Math.sin(a * 13), t = .05 + reach * v, r = .16 + (R - .06) * t;
      const y = CROWN + .345 + .95 * (1 - t) ** 1.45 + .055 * Math.sqrt(Math.max(0, 1 - v ** 4)) * (1 + .3 * Math.sin(a * 5 + v * 6)) - (v > .99 ? .01 : 0);
      at.setXYZ(i, Math.sin(a) * r, y, Math.cos(a) * r); uv.setXY(i, Math.sin(a) * r * .4, Math.cos(a) * r * .4);
    }
    cap.computeVertexNormals(); snow.side = THREE.DoubleSide; mesh(turn, cap, snow);
    for (let i = 0; i < 9; i++) { const a = (i + bump(i, 3) * .5) / 9 * TAU; if (Math.cos(a) < .8) drift(group, snow, .75, .4, .12 + .08 * bump(i, 5), Math.sin(a) * (R + .5), Math.cos(a) * (R + .5), i + 2).rotation.y = a; }
  }
  group.scale.setScalar(p.size);
  const bulbs = twinkle(group), particles = fxUpdater(group);
  return {
    object: group,
    animate(time, settings) {
      turn.rotation.y = -time * p.speed * .35;
      for (const { seat, phase } of riders) seat.position.y = DECK + .13 + (p.speed ? .12 * Math.sin(time * p.speed * 2.6 + phase) : .1 * Math.sin(phase));
      bulbs(time, settings); particles(time); warm.intensity = 4 * flickerLevel(time * .3, 2);
    },
    dispose: () => disposeTree(group)
  };
}
