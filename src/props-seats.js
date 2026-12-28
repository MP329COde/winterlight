// Mobilier, première partie : assises, lits et tables. Chaque fonction dessine dans le kit reçu.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { bump, mesh } from './props-kit.js';

// Coussin rebondi : boîte arrondie dont les faces gonflent au centre.
export function cushion(parent, mat, w, h, d, x, y, z = 0, puff = .16) {
  const g = new RoundedBoxGeometry(w, h, d, 6, Math.min(w, h, d) * .38), p = g.attributes.position, small = [w, h, d].indexOf(Math.min(w, h, d));
  for (let i = 0; i < p.count; i++) {
    const c = [p.getX(i) / w * 2, p.getY(i) / h * 2, p.getZ(i) / d * 2], [a, b] = [0, 1, 2].filter(k => k !== small);
    const k = 1 + puff * (1 - c[a] ** 2) * (1 - c[b] ** 2);
    if (small === 0) p.setX(i, p.getX(i) * k); else if (small === 1) p.setY(i, p.getY(i) * k); else p.setZ(i, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return mesh(parent, g, mat, x, y, z);
}
const LEG = [[.012, 0], [.02, .02], [.016, .05], [.026, .1], [.02, .13], [.03, .15]];
const legs = (k, wood, w, d, h) => { for (const x of [-1, 1]) for (const z of [-1, 1]) k.lathe(wood.mat, LEG.map(([r, y]) => [r, y / .15 * h]), x * w, 0, z * d); };
const square = (k, wood, w, d, h, s = .05) => { for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(wood, s, h, s, x * w, h / 2, z * d); };

// Canapés et fauteuils : même construction, n places.
function sofa(k, c, n, { back = .5, arm = .16, wing = false, tufted = false, seat = .62 } = {}) {
  const w = n * seat, { cloth, wood, extra } = c, g = k.group;
  legs(k, wood, w / 2 + arm * .4, .34, .12);
  cushion(g, cloth, w + arm * 1.7, .2, .82, 0, .22, 0, .02);
  const lean = cushion(g, cloth, w + arm * 1.2, back + .22, .2, 0, .32 + back / 2, -.34, .05); lean.rotation.x = -.12;
  for (const s of [-1, 1]) {
    cushion(g, cloth, arm, .36, .8, s * (w / 2 + arm / 2), .38, .01, .06);
    const roll = mesh(g, new THREE.CapsuleGeometry(arm * .62, .68, 8, 24).rotateX(Math.PI / 2), cloth, s * (w / 2 + arm / 2), .56, .01); roll.scale.y = .8;
    if (wing) { const ear = cushion(g, cloth, .11, back * .95, .36, s * (w / 2 + .05), .62 + back * .42, -.18, .1); ear.rotation.y = s * .18; }
  }
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * seat; cushion(g, cloth, seat - .015, .17, .64, x, .39, .07, .14);
    if (!tufted) { const b = cushion(g, cloth, seat - .03, back, .17, x, .48 + back / 2, -.2, .2); b.rotation.x = -.16; }
  }
  // Capitonnage : boutons recouverts du même tissu, enfoncés à fleur du dossier (qui penche vers l'arrière).
  if (tufted) {
    const button = cloth.clone(); button.color.multiplyScalar(.55);
    for (let r = 0; r < 3; r++) for (let i = 0; i < n * 4 - r % 2; i++) {
      const y = .54 + r * back * .27;
      mesh(g, new THREE.SphereGeometry(.016, 12, 8).scale(1, 1, .45), button, (i - (n * 4 - 1 - r % 2) / 2) * seat / 4, y, -.24 - (y - .32 - back / 2) * .121);
    }
  }
  if (c.festive) { const pillow = cushion(g, extra, .38, .38, .12, -w / 2 + .2, .65, .03, .5); pillow.rotation.set(-.25, .25, .1); }
}
const table = (k, wood, w, d, h, t = .04) => { k.box(wood, w, t, d, 0, h - t / 2, 0); k.box(wood, w - .16, .08, d - .16, 0, h - t - .04, 0); };
const chair = (k, c, x = 0, z = 0) => { const { wood, cloth, extra } = c; for (const s of [-1, 1]) { k.rod(wood, [x + s * .19, 0, z + .19], [x + s * .18, .44, z + .18], .017); k.rod(wood, [x + s * .19, 0, z - .22], [x + s * .17, 1, z - .24], .018); }
  k.box(wood, .44, .035, .44, x, .45, z); cushion(k.group, c.festive ? extra : cloth, .4, .05, .4, x, .49, z, .3);
  for (let i = 0; i < 3; i++) k.box(wood, .34, .06, .018, x, .66 + i * .13, z - .235); for (const s of [-1, 1]) k.rod(wood, [x + s * .185, .2, z + .18], [x + s * .185, .2, z - .22], .011); };

export const SEATS = {
  armchair: (k, c) => sofa(k, c, 1), wingchair: (k, c) => sofa(k, c, 1, { back: .72, wing: true, arm: .13 }), sofa2: (k, c) => sofa(k, c, 2), sofa3: (k, c) => sofa(k, c, 3),
  chesterfield: (k, c) => sofa(k, c, 3, { back: .36, arm: .22, tufted: true }),
  rocking(k, c) { const { wood } = c; for (const s of [-1, 1]) { const arc = Array.from({ length: 9 }, (_, i) => { const a = (i / 8 - .5) * 1.1; return [s * .27, 1.02 - Math.cos(a) * 1.0, Math.sin(a) * 1.0]; }); for (let i = 1; i < 9; i++) k.rod(wood, arc[i - 1], arc[i], .02);
      k.rod(wood, [s * .26, .05, .24], [s * .25, .68, .24], .019); k.rod(wood, [s * .25, .05, -.22], [s * .23, 1.18, -.38], .02); k.box(wood, .06, .03, .56, s * .27, .69, -.02); }
    k.box(wood, .52, .035, .5, 0, .43, 0); cushion(k.group, c.cloth, .48, .07, .46, 0, .48, 0, .3); for (let i = 0; i < 7; i++) k.rod(wood, [(i - 3) * .064, .44, -.23], [(i - 3) * .062, 1.1, -.365], .009); k.box(wood, .5, .11, .025, 0, 1.13, -.37);
    const base = k.group; k.motions.push(time => { const a = .035 * Math.sin(time * 1.15); for (const part of base.children) if (!part.userData.home) { part.userData.home = part.position.clone(); part.userData.spin = part.quaternion.clone(); }
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), a), centre = new THREE.Vector3(0, 1.02, 0); for (const part of base.children) { part.position.copy(part.userData.home).sub(centre).applyQuaternion(q).add(centre); part.quaternion.copy(part.userData.spin).premultiply(q); } }); },
  chair: (k, c) => chair(k, c),
  stool(k, c) { for (const a of [.785, 2.356, 3.927, 5.498]) k.rod(c.wood, [Math.cos(a) * .19, 0, Math.sin(a) * .19], [Math.cos(a) * .11, .6, Math.sin(a) * .11], .016); mesh(k.group, new THREE.TorusGeometry(.165, .009, 8, 40).rotateX(Math.PI / 2), k.iron(), 0, .2, 0); k.lathe(c.wood.mat, [[0, .6], [.17, .6], [.18, .615], [.175, .635], [0, .63]]); },
  pouf(k, c) { const g = new THREE.SphereGeometry(.3, 56, 28), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), r = 1 - .035 * Math.abs(Math.cos(a * 8)); p.setXYZ(i, p.getX(i) * r, p.getY(i) * .62, p.getZ(i) * r); } g.computeVertexNormals(); mesh(k.group, g, c.cloth, 0, .185, 0); mesh(k.group, new THREE.SphereGeometry(.025, 16, 10), c.extra, 0, .37, 0).scale.y = .4; },
  footbench(k, c) { legs(k, c.wood, .36, .15, .22); cushion(k.group, c.cloth, .86, .16, .42, 0, .3, 0, .2); },
  bench(k, c) { k.box(c.wood, 1.3, .045, .34, 0, .44, 0); for (const s of [-1, 1]) { k.box(c.wood, .05, .42, .3, s * .5, .21, 0); } k.box(c.wood, 1, .07, .03, 0, .22, 0); if (c.festive) cushion(k.group, c.extra, 1.2, .05, .32, 0, .485, 0, .2); },
  bed(k, c) { const { wood } = c; for (const s of [-1, 1]) { k.box(wood, .09, 1.15, .09, s * .84, .575, -1); k.box(wood, .09, .62, .09, s * .84, .31, 1); k.box(wood, .045, .2, 1.94, s * .84, .33, 0); k.ball(wood.mat, .06, s * .84, 1.19, -1); k.ball(wood.mat, .06, s * .84, .66, 1); }
    for (let i = 0; i < 8; i++) { k.box(wood, .19, .6, .03, (i - 3.5) * .2, .74, -1); k.box(wood, .19, .3, .03, (i - 3.5) * .2, .4, 1); } cushion(k.group, c.linen, 1.58, .24, 1.9, 0, .46, 0, .02); cushion(k.group, c.cloth, 1.72, .15, 1.36, 0, .56, .3, .12); cushion(k.group, c.extra, 1.74, .07, .4, 0, .645, .7, .1);
    for (const s of [-1, 1]) { const o = cushion(k.group, c.linen, .66, .17, .42, s * .38, .66, -.7, .35); o.rotation.x = -.3; } },
  coffeetable(k, c) { table(k, c.wood, 1.1, .6, .42, .045); square(k, c.wood, .47, .22, .38, .06); k.box(c.wood, .94, .022, .46, 0, .14, 0); },
  logtable(k, c) { k.lathe(c.wood.mat, [[0, 0], [.27, 0], [.29, .05], [.28, .34], [.3, .4], [0, .4]]); for (let i = 1; i < 6; i++) mesh(k.group, new THREE.TorusGeometry(i * .05, .0018, 5, 48).rotateX(Math.PI / 2), c.dark, bump(i, 1) * .006, .401, 0); },
  roundtable(k, c) { k.lathe(c.wood.mat, [[0, .7], [.56, .7], [.585, .715], [.58, .74], [0, .745]]); k.lathe(c.wood.mat, [[.09, .16], [.05, .22], [.045, .3], [.085, .42], [.05, .55], [.06, .62], [.16, .7]]); for (let i = 0; i < 3; i++) { const a = i * 2.094 + .5; k.rod(c.wood, [Math.cos(a) * .4, .02, Math.sin(a) * .4], [0, .24, 0], .03); } },
  diningtable(k, c) { table(k, c.wood, 1.9, .92, .76, .05); square(k, c.wood, .84, .36, .71, .085); if (c.festive) { cushion(k.group, c.extra, .34, .006, 1.02, 0, .764, 0, 0); } },
  diningset(k, c) { table(k, c.wood, 1.9, .92, .76, .05); square(k, c.wood, .84, .36, .71, .085); if (c.festive) cushion(k.group, c.extra, 1.96, .006, .32, 0, .764, 0, 0); const back = z => { for (const x of [-.45, .45]) { const first = k.group.children.length; chair(k, c); const seat = new THREE.Group(); seat.add(...k.group.children.slice(first)); seat.position.set(x, 0, z); seat.rotation.y = z > 0 ? Math.PI : 0; k.group.add(seat); } }; back(-.72); back(.72); },
  sidetable(k, c) { k.lathe(c.wood.mat, [[0, .54], [.23, .54], [.24, .555], [.23, .57], [0, .572]]); for (let i = 0; i < 3; i++) { const a = i * 2.094; k.rod(c.wood, [Math.cos(a) * .22, 0, Math.sin(a) * .22], [Math.cos(a) * .08, .55, Math.sin(a) * .08], .014); } },
  console(k, c) { table(k, c.wood, 1.2, .36, .8, .035); square(k, c.wood, .55, .13, .77, .045); k.box(c.wood, 1.06, .022, .28, 0, .18, 0); for (const x of [-.27, .27]) { k.box(c.wood, .48, .1, .016, x, .7, .15); k.ball(k.brass(), .013, x, .7, .168); } }
};
