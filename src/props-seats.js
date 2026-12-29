// Mobilier, première partie : assises, lits et tables. Chaque fonction dessine dans le kit reçu.
import * as THREE from 'three';
import { bump, instances, mesh } from './props-kit.js';
import { diningTable, drawer, moulded, stump, turnedLeg } from './props-joinery.js';
import { cushion, sofa } from './props-sofa.js';
import { duvet, piping, puffed, roundedLoop, softBox, stitches, sweep, tuftDepth, tuftPoints, wrinkle } from './props-upholstery.js';

export { cushion };

// Chaise : pieds avant tournés, dossier cintré à traverses galbées, assise creusée et barreaux.
const chair = (k, c, x = 0, z = 0) => {
  const { wood, cloth, extra } = c, seat = c.festive ? extra : cloth;
  for (const s of [-1, 1]) {
    turnedLeg(k, wood, x + s * .185, z + .185, .44, .025);
    sweep(k.group, wood.mat, [[x + s * .19, 0, z - .25], [x + s * .185, .24, z - .205], [x + s * .183, .46, z - .2], [x + s * .175, .74, z - .23], [x + s * .172, 1, z - .275]], t => .023 - .006 * t);
    k.rod(wood, [x + s * .185, .16, z + .175], [x + s * .185, .17, z - .21], .011);
  }
  k.rod(wood, [x - .185, .17, z], [x + .185, .17, z], .01);
  k.box(wood, .44, .04, .43, x, .45, z, { bevel: .012 }); for (const s of [-1, 1]) k.box(wood, .02, .055, .36, x + s * .19, .41, z); for (const s of [-1, 1]) k.box(wood, .36, .055, .02, x, .41, z + s * .185);
  mesh(k.group, softBox(.4, .055, .39, .025, (v, u, t, w) => { if (t > 0) v.y += (1 - u * u) * (1 - w * w) * .018; }), seat, x, .495, z + .008);
  piping(k.group, seat, roundedLoop(.39, .38, .03, (a, b) => [x + a, .48, z + .008 + b]), .004);
  // Traverses du dossier : cintrées vers l'arrière, la plus haute en chapeau arrondi.
  [[.66, .045, -.217], [.79, .045, -.236], [.95, .09, -.266]].forEach(([y, height, back], i) => {
    mesh(k.group, softBox(.36, height, .018, .008, (v, u, t) => { v.z -= .03 * (1 - u * u); if (i === 2 && t > 0) v.y += .028 * (1 - u * u) * t; }), wood.mat, x, y, z + back);
  });
};

export const SEATS = {
  armchair: (k, c) => sofa(k, c, 1), wingchair: (k, c) => sofa(k, c, 1, { back: .72, wing: true, arm: .13 }), sofa2: (k, c) => sofa(k, c, 2), sofa3: (k, c) => sofa(k, c, 3),
  chesterfield: (k, c) => sofa(k, c, 3, { back: .36, arm: .22, tufted: true }), sofa4: (k, c) => sofa(k, c, 4, { seat: .6 }),
  clubchair: (k, c) => sofa(k, c, 1, { back: .34, arm: .25, seat: .6, depth: .92, angle: 12, backStyle: 'plain', legHeight: .07 }),
  slipper: (k, c) => sofa(k, c, 1, { back: .56, seat: .66, depth: .78, armStyle: 'none', backStyle: 'tufted', legStyle: 'square', legHeight: .19 }),
  bergere: (k, c) => sofa(k, c, 1, { back: .62, arm: .11, seat: .64, wing: true, armStyle: 'square', backStyle: 'plain', legStyle: 'square', legHeight: .17 }),
  modernsofa: (k, c) => sofa(k, c, 3, { back: .36, arm: .14, seat: .68, depth: .92, armStyle: 'square', legStyle: 'metal', legHeight: .15 }),
  lowsofa: (k, c) => sofa(k, c, 2, { back: .3, arm: .28, seat: .78, depth: 1.08, angle: 10, armStyle: 'square', legStyle: 'none' }),
  banquette: (k, c) => sofa(k, c, 2, { back: .34, seat: .66, depth: .72, angle: 3, armStyle: 'none', backStyle: 'tufted', legStyle: 'square', legHeight: .2 }),
  rocking(k, c) { const { wood } = c; for (const s of [-1, 1]) {
      const arc = Array.from({ length: 9 }, (_, i) => { const a = (i / 8 - .5) * 1.1; return [s * .27, 1.02 - Math.cos(a), Math.sin(a)]; });
      sweep(k.group, wood.mat, arc, t => .024 - .008 * Math.abs(t - .5) * 2);
      turnedLeg(k, wood, s * .262, .24, .46, .026); k.rod(wood, [s * .262, .44, .24], [s * .255, .68, .235], .017);
      sweep(k.group, wood.mat, [[s * .25, .05, -.22], [s * .245, .44, -.225], [s * .24, .75, -.28], [s * .235, 1.2, -.385]], t => .023 - .006 * t);
      sweep(k.group, wood.mat, [[s * .24, .69, -.29], [s * .27, .7, -.05], [s * .285, .7, .2], [s * .275, .68, .31]], t => .018 + .012 * t);
      k.rod(wood, [s * .262, .2, .23], [s * .248, .2, -.22], .011); }
    k.rod(wood, [-.26, .22, .23], [.26, .22, .23], .011);
    k.box(wood, .52, .035, .5, 0, .43, 0, { bevel: .012 }); cushion(k.group, c.cloth, .46, .07, .44, 0, .48, .01, .3); piping(k.group, c.cloth, roundedLoop(.455, .435, .05, (a, b) => [a, .48, .01 + b]), .005);
    for (let i = 0; i < 6; i++) { const x = (i - 2.5) * .068; sweep(k.group, wood.mat, [[x, .44, -.22], [x, .7, -.245], [x, .9, -.31], [x, 1.1, -.362]], () => .0085); }
    mesh(k.group, softBox(.52, .11, .026, .01, (v, u, t) => { v.z -= .035 * (1 - u * u); if (t > 0) v.y += .035 * (1 - u * u) * t; }), wood.mat, 0, 1.13, -.335);
    const base = k.group; k.motions.push(time => { const a = .035 * Math.sin(time * 1.15); for (const part of base.children) if (!part.userData.home) { part.userData.home = part.position.clone(); part.userData.spin = part.quaternion.clone(); }
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), a), centre = new THREE.Vector3(0, 1.02, 0); for (const part of base.children) { part.position.copy(part.userData.home).sub(centre).applyQuaternion(q).add(centre); part.quaternion.copy(part.userData.spin).premultiply(q); } }); },
  chair: (k, c) => chair(k, c),
  // Tabouret : pieds fuselés évasés, doubles entretoises, repose-pied en fer et assise creusée.
  stool(k, c) {
    const at = (a, y) => { const r = .2 - .09 * y / .6; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
    const corners = [0, 1, 2, 3].map(i => i * Math.PI / 2 + Math.PI / 4);
    for (const a of corners) sweep(k.group, c.wood.mat, [at(a, 0), at(a, .1), at(a, .3), at(a, .5), at(a, .6)], t => .014 + .008 * Math.sin(Math.PI * Math.min(1, t * 1.1)));
    corners.forEach((a, i) => k.rod(c.wood, at(a, i % 2 ? .39 : .43), at(corners[(i + 1) % 4], i % 2 ? .39 : .43), .009));
    mesh(k.group, new THREE.TorusGeometry(.163, .009, 10, 48).rotateX(Math.PI / 2), k.iron(), 0, .2, 0);
    k.lathe(c.wood.mat, [[0, .585], [.13, .585], [.168, .595], [.186, .612], [.184, .628], [.17, .638], [.12, .633], [.06, .628], [0, .627]]);
  },
  // Pouf en huit quartiers cousus : coutures rentrées, passepoils et bouton central.
  pouf(k, c) {
    const squash = (a, y, r) => { const seam = Math.pow(Math.abs(Math.sin(a * 4)), .35); const k2 = .9 + .1 * seam; return [Math.cos(a) * r * k2, .19 + y * (.93 + .07 * seam), Math.sin(a) * r * k2]; };
    const profile = t => { const c2 = Math.cos(t), s2 = Math.sin(t); return [.31 * Math.sign(c2) * Math.abs(c2) ** .6, .19 * Math.sign(s2) * Math.abs(s2) ** .75]; };
    const g = new THREE.SphereGeometry(1, 128, 48), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i)), t = Math.asin(Math.max(-1, Math.min(1, p.getY(i)))), [r, y] = profile(t);
      p.setXYZ(i, ...squash(a, y - Math.max(0, Math.sin(t)) ** 8 * .025, r));
    }
    g.computeVertexNormals(); mesh(k.group, g, c.cloth);
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2;
      piping(k.group, c.cloth, Array.from({ length: 17 }, (_, j) => { const t = -1.3 + j / 16 * 2.75, [r, y] = profile(Math.min(t, 1.45)); return squash(a, y - Math.max(0, Math.sin(t)) ** 8 * .025, r + .002); }), .0055, false); }
    mesh(k.group, new THREE.SphereGeometry(.032, 24, 14).scale(1, .45, 1), c.extra, 0, .356, 0);
  },
  // Repose-pieds : ceinture de bois, pieds tournés et dessus capitonné cerné d'un passepoil.
  footbench(k, c) {
    for (const x of [-1, 1]) for (const z of [-1, 1]) turnedLeg(k, c.wood, x * .37, z * .16, .2, .03);
    k.box(c.wood, .84, .05, .4, 0, .215, 0, { bevel: .01 });
    const points = tuftPoints(.6, .2, 5, 2), depth = (x, z) => tuftDepth(x, z, points, .86, .42, 6.9, 4.2), crown = (x, z) => (1 - (x / .43) ** 4) * (1 - (z / .21) ** 4) * .03;
    mesh(k.group, softBox(.86, .14, .42, .05, (v, u, t) => { if (t <= 0) return; const hollow = depth(v.x, v.z); v.y += t * (crown(v.x, v.z) - hollow); v.shade = 1 - hollow * 8; }), c.cloth, 0, .31, 0);
    piping(k.group, c.cloth, roundedLoop(.845, .405, .05, (a, b) => [a, .252, b]), .007);
    const button = c.cloth.clone(); button.color.multiplyScalar(.6);
    for (const [x, z] of points) mesh(k.group, new THREE.SphereGeometry(.014, 14, 10).scale(1, .5, 1), button, x, .38 + crown(x, z) - depth(x, z), z);
  },
  // Banc : plateau à deux lames, piétement en planches chantournées et traverse chevillée.
  bench(k, c) {
    for (const z of [-.086, .086]) k.box(c.wood, 1.3, .045, .166, 0, .44, z, { bevel: .012 });
    for (const s of [-1, 1]) {
      mesh(k.group, softBox(.05, .42, .3, .012, (v, u, t) => { v.z *= 1 - .3 * Math.exp(-((t + .05) ** 2) / .12); }), c.wood.mat, s * .5, .21, 0);
      k.box(c.wood, .075, .05, .05, s * .545, .22, 0, { bevel: .008 });
    }
    k.box(c.wood, 1.08, .07, .03, 0, .22, 0);
    if (c.festive) { cushion(k.group, c.extra, 1.2, .055, .32, 0, .49, 0, .2); piping(k.group, c.extra, roundedLoop(1.19, .31, .03, (a, b) => [a, .49, b]), .005); }
  },
  bed(k, c) { const { wood } = c; for (const s of [-1, 1]) { k.box(wood, .09, 1.15, .09, s * .84, .575, -1); k.box(wood, .09, .62, .09, s * .84, .31, 1); k.box(wood, .045, .2, 1.94, s * .84, .33, 0); k.ball(wood.mat, .06, s * .84, 1.19, -1); k.ball(wood.mat, .06, s * .84, .66, 1); }
    for (let i = 0; i < 8; i++) { k.box(wood, .19, .6, .03, (i - 3.5) * .2, .74, -1); k.box(wood, .19, .3, .03, (i - 3.5) * .2, .4, 1); } // Matelas à passepoils, drap, couette drapée, plaid plié au pied et oreillers gonflés.
    mesh(k.group, softBox(1.58, .22, 1.9, .06, puffed(null, 1, .08)), c.linen, 0, .45, 0);
    for (const y of [.37, .535]) piping(k.group, c.linen, roundedLoop(1.565, 1.885, .07, (a, b) => [a, y, b]), .006);
    const cover = c.cloth.clone(); cover.side = THREE.DoubleSide; mesh(k.group, duvet(1.5, 1.3, .565, .22), cover, 0, 0, .3);
    mesh(k.group, softBox(1.66, .07, .24, .032, (v, u, t) => { v.y += wrinkle(v.x, v.z, 9, .03) - .02 * u ** 8 * (t > 0 ? 1 : 0); }), c.linen, 0, .645, -.34);
    const plaid = c.extra.clone(); plaid.side = THREE.DoubleSide; mesh(k.group, duvet(1.54, .36, .645, .2, 23), plaid, 0, 0, .68);
    for (const s of [-1, 1]) {
      const pillow = new THREE.Group(); pillow.position.set(s * .38, .7, -.69); pillow.rotation.set(-.28, s * .05, s * .02); k.group.add(pillow);
      const pinch = (x, z) => [x * (1 - .07 * (1 - (z / .23) ** 2)), z * (1 - .09 * (1 - (x / .35) ** 2))];
      mesh(pillow, softBox(.7, .2, .46, .03, (v, u, t, w) => { [v.x, v.z] = pinch(v.x, v.z); v.y *= .12 + 1.05 * Math.sqrt(Math.max(0, (1 - u ** 4) * (1 - w * w))); if (t > 0) v.y += wrinkle(v.x, v.z, 17 + s, .022); }), c.linen);
      piping(pillow, c.linen, roundedLoop(.69, .45, .03, (a, b) => { const [x, z] = pinch(a, b); return [x, 0, z]; }), .004);
    }
  },
  coffeetable(k, c) { diningTable(k, c.wood, 1.1, .6, .42, .042, .038); k.box(c.wood, .94, .022, .46, 0, .14, 0); },
  logtable(k, c) { stump(k, c.wood, c.dark, .29, .4); },
  roundtable(k, c) { k.lathe(c.wood.mat, [[0, .7], [.56, .7], [.585, .715], [.58, .74], [0, .745]]); k.lathe(c.wood.mat, [[0, .15], [.075, .155], [.085, .19], [.05, .22], [.042, .27], [.058, .33], [.082, .39], [.085, .43], [.062, .5], [.046, .55], [.062, .575], [.05, .6], [.058, .66], [.17, .685], [.17, .7], [0, .7]]);
    for (let i = 0; i < 3; i++) { const a = i * 2.094 + .5, at = (r, y) => [Math.cos(a) * r, y, Math.sin(a) * r]; sweep(k.group, c.wood.mat, [at(.05, .23), at(.18, .22), at(.3, .11), at(.4, .026), at(.45, .022)], t => .036 - .015 * t); } },
  diningtable(k, c) { diningTable(k, c.wood, 1.9, .92, .76, .05); if (c.festive) { cushion(k.group, c.extra, .34, .006, 1.02, 0, .764, 0, 0); } },
  diningset(k, c) { diningTable(k, c.wood, 1.9, .92, .76, .05); if (c.festive) cushion(k.group, c.extra, 1.96, .006, .32, 0, .764, 0, 0); const back = z => { for (const x of [-.45, .45]) { const first = k.group.children.length; chair(k, c); const seat = new THREE.Group(); seat.add(...k.group.children.slice(first)); seat.position.set(x, 0, z); seat.rotation.y = z > 0 ? Math.PI : 0; k.group.add(seat); } }; back(-.72); back(.72); },
  sidetable(k, c) { k.lathe(c.wood.mat, [[0, .528], [.17, .528], [.19, .538], [.235, .546], [.245, .556], [.238, .568], [.225, .572], [.215, .566], [0, .566]]); k.lathe(c.wood.mat, [[0, .2], [.11, .2], [.12, .21], [.11, .22], [0, .22]]);
    for (let i = 0; i < 3; i++) { const a = i * 2.094, at = (r, y) => [Math.cos(a) * r, y, Math.sin(a) * r]; sweep(k.group, c.wood.mat, [at(.14, .53), at(.1, .38), at(.11, .2), at(.18, .06), at(.23, .016)], t => .019 - .006 * Math.sin(Math.PI * t)); } },
  console(k, c) { moulded(k, c.wood, 1.24, .39, .82, .03); k.box(c.wood, 1.1, .1, .3, 0, .72, -.01); for (const x of [-.55, .55]) for (const z of [-.13, .12]) turnedLeg(k, c.wood, x, z, .76, .028); k.box(c.wood, 1.06, .022, .28, 0, .18, 0); for (const x of [-.27, .27]) drawer(k, c.wood, .46, .08, x, .72, .148); }
};
