// Traîneau ancien du Père Noël : caisse galbée laquée, filets et volutes dorés, banquette capitonnée,
// patins relevés, lanternes et hotte. Avant vers +X, origine au sol.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { bump, disposeTree, glowMaterial, instances, material, mesh, srgb } from './props-kit.js';
import { photoMaterial, worldUv } from './pbr-assets.js';
import { bow, drift, freshSnow, pine, sagCurve, satin, V } from './outdoor-kit.js';
import { createParticles, fxUpdater, twinkle } from './motion-fx.js';

const HALF = .46;
const bezier = (...points) => new THREE.CubicBezierCurve(...points.map(([x, y]) => new THREE.Vector2(x, y)));
// Contour du flanc, en quatre galbes : ventre, proue enroulée, bord supérieur, dossier.
const BELLY = bezier([-.86, .4], [-.35, .3], [.45, .28], [.82, .42]), PROW = bezier([.82, .42], [1.2, .58], [1.24, 1.02], [1, 1.06]);
const RIM = [bezier([1, 1.06], [.84, 1.07], [.86, .84], [.55, .75]), bezier([.55, .75], [.15, .64], [-.4, .66], [-.62, 1.02]), bezier([-.62, 1.02], [-.74, 1.24], [-.8, 1.42], [-1, 1.42])];
const BACK = bezier([-1, 1.42], [-1.2, 1.4], [-1.02, 1], [-.86, .4]);
const tube = (g, mat, points, r, closed = false) => mesh(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed), points.length * 5, r, 10, closed), mat);
const scroll = (cx, cy, r, from, turns, z, n = 26) => Array.from({ length: n }, (_, i) => { const t = i / (n - 1), a = from + turns * Math.PI * 2 * t, k = r * (1 - .82 * t); return V(cx + Math.cos(a) * k, cy + Math.sin(a) * k, z); });

// Tôle cintrée entre les deux flancs, suivant une courbe du profil.
function shell(curve, inset, steps = 28) {
  const geometry = new THREE.PlaneGeometry(1, 1, 8, steps), at = geometry.attributes.position, p = new THREE.Vector2(), t = new THREE.Vector2();
  for (let i = 0; i < at.count; i++) {
    const u = .5 - at.getY(i); curve.getPoint(u, p); curve.getTangent(u, t);
    at.setXYZ(i, p.x - t.y * inset, p.y + t.x * inset, at.getX(i) * HALF * 2);
  }
  geometry.computeVertexNormals(); return geometry;
}

export function buildSantaSleigh(spec, context = {}) {
  const p = spec.params, group = new THREE.Group(), body = new THREE.Group(); group.add(body);
  const lacquer = new THREE.MeshPhysicalMaterial({ color: srgb(p.color), roughness: .34, clearcoat: 1, clearcoatRoughness: .07, side: THREE.DoubleSide });
  const gold = material('#d3a748', { metalness: .95, roughness: .24 }), iron = material('#2a2c30', { metalness: .85, roughness: .4 });
  const outline = [BELLY, PROW, ...RIM, BACK].flatMap(curve => curve.getPoints(18).slice(0, -1));
  for (const side of [-1, 1]) {
    mesh(body, new THREE.ExtrudeGeometry(new THREE.Shape(outline), { depth: .03, bevelEnabled: true, bevelSize: .012, bevelThickness: .01, bevelSegments: 4 }).translate(0, 0, -.015), lacquer, 0, 0, side * HALF);
    const z = side * (HALF + .024);
    // Jonc doré du bord, filet intérieur et arabesques.
    tube(body, gold, outline.map(q => V(q.x, q.y, side * HALF)), .02, true);
    const middle = new THREE.Vector2(.02, .62);
    tube(body, gold, outline.filter((_, i) => i % 3 === 0).map(q => V(middle.x + (q.x - middle.x) * .86, middle.y + (q.y - middle.y) * .78 - .02, z)), .006, true);
    tube(body, gold, scroll(.42, .53, .13, 2.6, -1.4, z), .009); tube(body, gold, scroll(-.36, .53, .13, .5, 1.4, z), .009);
    tube(body, gold, [V(.31, .57, z), V(.15, .63, z), V(.02, .52, z), V(-.1, .45, z), V(-.25, .57, z)], .009);
    tube(body, gold, scroll(-.86, 1.18, .1, -1.2, 1.3, z), .008); tube(body, gold, scroll(1, .86, .1, -1.6, -1.3, z), .008);
    for (const [x, y, r] of [[.02, .52, .026], [.42, .53, .02], [-.36, .53, .02]]) mesh(body, new THREE.SphereGeometry(r, 18, 12), gold, x, y, z).scale.z = .5;
    // Patin en fer doré, relevé en volute, jambettes galbées.
    const runner = [V(-1.2, .06, side * .4), V(-1.1, .025, side * .4), V(-.6, .02, side * .4), V(0, .02, side * .4), V(.7, .02, side * .4), V(1.08, .07, side * .4), V(1.36, .28, side * .4), V(1.42, .56, side * .4), V(1.26, .74, side * .4), V(1.1, .66, side * .4), V(1.12, .52, side * .4), V(1.22, .54, side * .4)];
    tube(group, gold, runner, .024);
    for (const x of [-.72, .02, .72]) for (const lean of [-1, 1]) tube(group, iron, [V(x + lean * .15, .03, side * .4), V(x + lean * .07, .12, side * .43), V(x + lean * .09, .24, side * .4), V(x + lean * .02, .4, side * .36)], .013);
  }
  for (const x of [-.72, .02, .72]) tube(group, iron, [V(x, .16, -.42), V(x, .2, 0), V(x, .16, .42)], .012);
  mesh(body, shell(BELLY, .01), lacquer); mesh(body, shell(PROW, .012), lacquer); mesh(body, shell(BACK, .012), lacquer);
  for (const [curve, t] of [[PROW, .98], [BACK, .03]]) { const q = curve.getPoint(t); tube(body, gold, [V(q.x, q.y, -HALF), V(q.x, q.y, 0), V(q.x, q.y, HALF)], .022); }
  mesh(body, worldUv(new RoundedBoxGeometry(1.5, .03, HALF * 1.92, 2, .008), 'pine'), photoMaterial(context, 'pine'), .02, .43);

  // Banquette et dossier capitonnés : creux aux boutons, bourrelets entre eux.
  const velvet = photoMaterial(context, 'velvet', { tint: '#' + new THREE.Color(p.velvet).multiplyScalar(2.6).getHexString(), roughness: 1 }); velvet.side = THREE.DoubleSide;
  const tufted = (w, h, depth) => {
    const geometry = new RoundedBoxGeometry(w, h, depth, 14, .045), at = geometry.attributes.position;
    for (let i = 0; i < at.count; i++) if (at.getZ(i) > 0) { const x = at.getX(i) / w * 5, y = at.getY(i) / h * 3; at.setZ(i, at.getZ(i) + .022 * Math.abs(Math.cos((x + y) * Math.PI / 1) * Math.cos((x - y) * Math.PI / 1))); }
    geometry.computeVertexNormals(); return worldUv(geometry, 'velvet');
  };
  mesh(body, new RoundedBoxGeometry(.5, .2, HALF * 1.9, 3, .02), lacquer, -.42, .53);
  mesh(body, tufted(HALF * 1.86, .52, .13).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), velvet, -.4, .68);
  const rest = mesh(body, tufted(HALF * 1.86, .62, .12).rotateY(Math.PI / 2), velvet, -.76, 1); rest.rotation.z = .2;
  instances(rest, new THREE.SphereGeometry(.013, 12, 8), gold, 13, (i, o) => o.position.set(.068, ((i % 3) - 1) * .19, (Math.floor(i / 3) - 2 + (i % 3 === 1 ? .5 : 0)) * .17));

  if (p.gifts) {
    // Hotte ventrue ficelée sur le plancher avant, paquets et sucre d'orge.
    const sack = new THREE.LatheGeometry(new THREE.SplineCurve([[0, 0], [.2, .01], [.29, .16], [.27, .36], [.15, .52], [.085, .57], [.15, .66], [.17, .69]].map(([r, y]) => new THREE.Vector2(r, y))).getPoints(40), 60), at = sack.attributes.position;
    for (let i = 0; i < at.count; i++) { const a = Math.atan2(at.getZ(i), at.getX(i)), y = at.getY(i), k = 1 + (.02 + .1 * Math.min(1, y * 1.6)) * Math.sin(a * 9 + y * 6) * .7 + .05 * Math.sin(a * 2 + 1); at.setX(i, at.getX(i) * k); at.setZ(i, at.getZ(i) * k); }
    sack.computeVertexNormals(); const cloth = photoMaterial(context, 'hessian', { tint: '#e8d6b4' }); cloth.side = THREE.DoubleSide; for (const map of [cloth.map, cloth.normalMap, cloth.roughnessMap]) map?.repeat.set(6, 3);
    mesh(body, sack, cloth, .32, .44, -.13).rotation.z = -.08; mesh(body, new THREE.TorusGeometry(.092, .014, 8, 28).rotateX(Math.PI / 2), satin('#a5141f'), .365, 1.005, -.13); bow(body, satin('#a5141f'), .1, .37, 1, -.02);
    [[.3, .58, .26, .27, .24, .24, '#1f5a3c', '#e4c36a', .3], [.62, .56, .12, .24, .2, .26, '#efe4cc', '#a5141f', -.2], [.3, .8, .27, .19, .15, .18, '#a5141f', '#f1e8d2', -.4], [.62, .74, -.2, .2, .17, .2, '#24406e', '#e8e8ea', .5]].forEach(([x, y, z, w, h, d, hex, tie, turn]) => {
      const gift = new THREE.Group(); gift.position.set(x, y, z); gift.rotation.y = turn; body.add(gift); const ribbon = satin(tie);
      mesh(gift, new RoundedBoxGeometry(w, h, d, 3, .01), new THREE.MeshPhysicalMaterial({ color: srgb(hex), roughness: .45, clearcoat: .4 }));
      mesh(gift, new RoundedBoxGeometry(w * .16, h + .005, d + .005, 2, .005), ribbon); mesh(gift, new RoundedBoxGeometry(w + .005, h + .005, d * .16, 2, .005), ribbon);
      bow(gift, ribbon, w * .32, 0, h / 2 + .008, 0, { tails: .5 }).rotation.x = -1;
    });
  }
  // Guirlande de pin en feston sur chaque flanc.
  for (const side of [-1, 1]) { pine(body, sagCurve([.98, 1.02, side * (HALF + .05)], [-.66, 1.06, side * (HALF + .05)], .26, 16), .085, { density: 7, seed: side + 3, snow: p.snow ? .3 : 0 }); bow(body, satin('#a5141f'), .11, -.66, 1.05, side * (HALF + .09)).rotation.y = side < 0 ? Math.PI : 0; }

  const lamps = [];
  if (p.lights) for (const side of [-1, 1]) {
    const at = [1.02, 1.2, side * HALF];
    mesh(body, new THREE.CylinderGeometry(.008, .008, .14, 10), gold, at[0], 1.12, at[2]);
    mesh(body, new THREE.CylinderGeometry(.04, .05, .02, 6), gold, at[0], at[1] - .02, at[2]); mesh(body, new THREE.ConeGeometry(.062, .055, 6), gold, at[0], at[1] + .145, at[2]);
    mesh(body, new THREE.CylinderGeometry(.045, .038, .12, 6, 1, true), new THREE.MeshPhysicalMaterial({ color: 0xfff0d0, roughness: .1, transparent: true, opacity: .3, side: THREE.DoubleSide, depthWrite: false }), at[0], at[1] + .055, at[2]);
    instances(body, new THREE.CylinderGeometry(.003, .003, .125, 5), gold, 6, (i, o) => o.position.set(at[0] + Math.cos(i * Math.PI / 3) * .042, at[1] + .055, at[2] + Math.sin(i * Math.PI / 3) * .042));
    mesh(body, new THREE.SphereGeometry(.016, 14, 10), glowMaterial('#ffc27b', 5), at[0], at[1] + .045, at[2]).scale.y = 1.7; lamps.push([at[0], at[1] + .05, at[2]]);
  }
  if (lamps.length) body.add(createParticles('halo', lamps, { color: 0xffb060, size: .5, opacity: .3 }));
  if (p.snow) {
    const snow = freshSnow(context);
    // Bourrelets sur le dossier, la proue et le bord supérieur.
    for (const [q, r] of [[BACK.getPoint(.02), .042], [PROW.getPoint(.97), .036]]) mesh(body, new THREE.CapsuleGeometry(r, HALF * 1.9, 8, 16).rotateX(Math.PI / 2), snow, q.x, q.y + .025, 0).scale.y = .8;
    for (const side of [-1, 1]) mesh(body, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(RIM[1].getPoints(9).map((q, i) => V(q.x, q.y + .016 + .008 * bump(i, side + 3), side * HALF))), 40, .023, 8), snow);
    for (const side of [-1, 1]) drift(group, snow, 1.1, .22, .055, -.1, side * .42, side + 4);
  }
  body.add(createParticles('glint', [[1, 1.06, HALF], [-1, 1.42, HALF], [.02, .52, HALF + .04], [1.2, .7, .4], [-.4, .8, 0]], { color: 0xfff0c8, boost: 1.8, size: .07 }));
  group.scale.setScalar(p.size);
  const bulbs = twinkle(group), particles = fxUpdater(group);
  return { object: group, animate(time, settings) { bulbs(time, settings); particles(time); body.rotation.z = .004 * Math.sin(time * .9); }, dispose: () => disposeTree(group) };
}
