// Mobilier d'ambiance : poêle, échelle à plaids, paravent, miroir et suspension.
import * as THREE from 'three';
import { material, mesh, srgb } from './props-kit.js';
import { moulded } from './props-joinery.js';
import { piping, roundedLoop, softBox, sweep, wrinkle } from './props-upholstery.js';

const iron = (k, color) => ({ mat: k.iron(color), name: 'timber' });
const brass = k => ({ mat: k.brass(), name: 'timber' });
const ball = (parent, mat, r, x, y, z, flat = 1) => mesh(parent, new THREE.SphereGeometry(r, 14, 10).scale(1, 1, flat), mat, x, y, z);

// Poêle en fonte : socle et dessus moulurés, porte vitrée à croisillons, tiroir à cendres, pieds galbés.
export function stove(k, c, lamp) {
  const black = iron(k, '#1c1b1b'), worn = k.iron('#34302d'), gold = brass(k);
  k.box(black, .6, .56, .44, 0, .52, 0, { bevel: .03 });
  moulded(k, black, .7, .54, .857, .035);
  moulded(k, black, .66, .5, .245, .03);
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    sweep(k.group, black.mat, [[x * .25, .22, z * .17], [x * .292, .14, z * .205], [x * .262, .06, z * .18], [x * .285, .012, z * .2]], t => .03 - .016 * t);
    ball(k.group, black.mat, .02, x * .285, .016, z * .2);
  }
  // Porte : cadre en relief, charnières à gauche, poignée à manchon de bois à droite.
  mesh(k.group, softBox(.46, .36, .035, .012), worn, 0, .585, .225);
  const glow = mesh(k.group, new THREE.BoxGeometry(.36, .26, .006), material('#1a0a04', { emissive: srgb('#ff6a18'), emissiveIntensity: c.lit ? .55 : 0, roughness: .12 }), 0, .59, .2445);
  piping(k.group, worn, roundedLoop(.37, .27, .03, (a, b) => [a, .59 + b, .25]), .011);
  for (const x of [-.06, .06]) k.rod(black, [x, .46, .253], [x, .72, .253], .004);
  for (const y of [.5, .68]) k.rod(gold, [-.228, y - .03, .25], [-.228, y + .03, .25], .012);
  k.rod(gold, [.205, .59, .24], [.205, .59, .285], .008); k.rod(c.wood, [.205, .52, .285], [.205, .66, .285], .014);
  mesh(k.group, softBox(.42, .09, .025, .008), worn, 0, .335, .222);
  k.rod(gold, [-.06, .335, .248], [.06, .335, .248], .007);
  for (const y of [.79, .775]) for (let i = 0; i < 9; i++) ball(k.group, k.brass(), .0055, (i - 4) * .065, y, .221, .6);
  // Flancs ajourés de fentes d'aération.
  for (const x of [-1, 1]) for (let i = 0; i < 5; i++) k.rod(iron(k, '#0b0a0a'), [x * .301, .42, -.1 + i * .05], [x * .301, .62, -.1 + i * .05], .008);
  // Conduit en trois tronçons à colliers, clé de tirage.
  mesh(k.group, new THREE.CylinderGeometry(.075, .075, 1.7, 40), black.mat, 0, 1.7, -.08);
  for (const [y, r, mat] of [[.9, .1, worn], [1.5, .079, k.brass()], [2.05, .079, worn], [2.54, .085, black.mat]]) mesh(k.group, new THREE.TorusGeometry(r, .011, 10, 40).rotateX(Math.PI / 2), mat, 0, y, -.08);
  k.rod(gold, [-.13, 1.22, -.08], [.13, 1.22, -.08], .006); ball(k.group, k.brass(), .016, .13, 1.22, -.08);
  if (!c.lit) return;
  const log = { mat: material('#150c07', { roughness: 1 }), name: 'timber' };
  for (let i = 0; i < 2; i++) k.rod(log, [-.13, .495 + i * .03, .251], [.13, .485 + i * .05, .252], .022);
  const flames = [[-.09, .09, '#ff7a1e'], [-.02, .15, '#ffb43a'], [.05, .11, '#ff8a22'], [.11, .08, '#ff6a14']].map(([x, h, color], i) => {
    const flame = mesh(k.group, new THREE.ConeGeometry(.032, h, 12).translate(0, h / 2, 0).scale(1, 1, .18), material('#000000', { emissive: srgb(color), emissiveIntensity: 2.4 }), x, .5, .25 + i * .0004);
    return flame;
  });
  k.motions.push(time => {
    glow.material.emissiveIntensity = .55 + .12 * Math.sin(time * 6.1) + .08 * Math.sin(time * 13.7 + 1);
    flames.forEach((f, i) => f.scale.set(1 + .12 * Math.sin(time * 9 + i), 1 + .22 * Math.sin(time * 7.3 + i * 2) + .1 * Math.sin(time * 15 + i), 1));
  });
  lamp(k, c, 0, .55, .5, 4);
}

// Plaid plié sur un barreau : pan avant et pan arrière plus court, plis verticaux et franges.
function throwOver(k, mat, width, y, z, front, back, seed) {
  const g = new THREE.PlaneGeometry(1, 1, 24, 60), p = g.attributes.position, total = front + back;
  const point = (u, v) => {
    const s = v * total - back, side = s >= 0 ? 1 : -1, d = Math.abs(s), turn = Math.min(1, d / .045);
    const fold = (Math.cos(u * 19 + seed + d * 4) * .009 + wrinkle(u * 2, d, seed, .006)) * Math.min(1, d / .12);
    return [-u * width * (1 - .05 * Math.sin(Math.min(1, d / front) * Math.PI)), y + .018 - d * turn - .018 * turn, z + side * (.022 * turn + d * .22) + fold];
  };
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...point(p.getX(i), p.getY(i) + .5));
  g.computeVertexNormals();
  const cloth = mat.clone(); cloth.side = THREE.DoubleSide; cloth.userData = { ...mat.userData }; mesh(k.group, g, cloth);
  for (const v of [0, 1]) for (let i = 0; i < 14; i++) { const [x, fy, fz] = point((i - 6.5) / 14, v);
    mesh(k.group, new THREE.CylinderGeometry(.003, .0045, .045, 5), mat, x, fy - .022, fz).rotation.z = (i % 3 - 1) * .08; }
}

export function ladder(k, c) {
  for (const s of [-1, 1]) sweep(k.group, c.wood.mat, [[s * .25, 0, .22], [s * .23, .9, .01], [s * .21, 1.8, -.2]], () => .022);
  for (let i = 0; i < 5; i++) {
    const t = .15 + i * .18, y = 1.8 * t, z = .22 - .42 * t, half = .25 - .04 * t;
    k.rod(c.wood, [-half, y, z], [half, y, z], .016);
    if (i > 0 && i < 4) throwOver(k, i % 2 ? c.cloth : c.extra, .36, y, z, .27 - (i % 2) * .02, .12, i * 7);
  }
}

// Paravent : quatre feuilles à cadre, traverse médiane, tissu tendu à plis et charnières de laiton.
export function screen(k, c) {
  for (let i = 0; i < 4; i++) {
    const g = new THREE.Group(); g.position.set((i - 1.5) * .44, 0, 0); g.rotation.y = i % 2 ? .42 : -.42; k.group.add(g);
    for (const s of [-1, 1]) { k.box(c.wood, .035, 1.7, .032, s * .22, .85, 0, {}, g); ball(g, c.wood.mat, .024, s * .22, 1.72, 0); }
    for (const y of [.12, .56, 1.66]) k.box(c.wood, .44, .035, .03, 0, y, 0, {}, g);
    const cloth = i % 2 ? c.cloth : c.linen;
    mesh(g, softBox(.405, 1.07, .012, .004, v => { v.z += .006 * Math.cos(v.x * 75); v.shade = .93 + .07 * Math.cos(v.x * 75); }), cloth, 0, 1.11, 0);
    mesh(g, softBox(.405, .4, .014, .004), cloth, 0, .34, 0);
    piping(g, c.wood.mat, roundedLoop(.34, .34, .03, (a, b) => [a, .34 + b, .012]), .006);
    if (i < 3) for (const y of [.35, 1.45]) k.rod(brass(k), [.238, y - .035, 0], [.238, y + .035, 0], .008);
  }
}

// Miroir sur pied : cadre mouluré à fronton cintré, pivots de laiton et béquille.
export function mirror(k, c) {
  const g = new THREE.Group(); g.rotation.x = -.09; k.group.add(g);
  for (const s of [-1, 1]) {
    k.box(c.wood, .07, 1.64, .045, s * .3, .85, 0, {}, g);
    mesh(g, new THREE.CylinderGeometry(.009, .009, 1.54, 12), c.wood.mat, s * .268, .85, .024);
    ball(g, c.wood.mat, .03, s * .3, .03, .005); ball(g, k.brass(), .018, s * .343, .92, 0);
  }
  for (const y of [.075, 1.63]) { k.box(c.wood, .66, .07, .05, 0, y, 0, {}, g); mesh(g, new THREE.CylinderGeometry(.008, .008, .54, 12).rotateZ(Math.PI / 2), c.wood.mat, 0, y + (y < 1 ? .042 : -.042), .024); }
  mesh(g, softBox(.6, .08, .04, .012, (v, u, t) => { if (t > 0) v.y += .055 * (1 - u * u) * t; else v.y -= 0; }), c.wood.mat, 0, 1.69, 0);
  ball(g, c.wood.mat, .028, 0, 1.785, 0, .6);
  mesh(g, new THREE.PlaneGeometry(.55, 1.52), new THREE.MeshStandardMaterial({ color: 0xd8dee4, metalness: 1, roughness: .03 }), 0, .85, .004);
  mesh(g, new THREE.BoxGeometry(.55, 1.52, .01), c.dark, 0, .85, -.008);
  k.rod(c.wood, [0, 0, -.42], [0, 1.45, -.14], .018);
}

// Suspension : poutre à ferrures, chaînes à maillons, abat-jour rivetés à ourlet de laiton.
export function antlerlamp(k, c, lamp) {
  const black = k.iron(), y = 2.1;
  const shade = material('#23211f', { metalness: .6, roughness: .45, side: THREE.DoubleSide });
  const inner = material('#e8d9b8', { roughness: .7, side: THREE.BackSide, emissive: srgb('#ffb469'), emissiveIntensity: c.lit ? .7 : 0 });
  const profile = [[.165, 0], [.163, .02], [.14, .05], [.1, .11], [.065, .17], [.045, .2], [.03, .22]].map(([r, h]) => new THREE.Vector2(r, h));
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * .42;
    for (let j = 0; j < 12; j++) mesh(k.group, new THREE.TorusGeometry(.012, .0032, 6, 14).scale(1, 1.8, 1).rotateY(j % 2 ? Math.PI / 2 : 0), black, x, y + .25 + j * .0375, 0);
    mesh(k.group, new THREE.LatheGeometry(profile, 56), shade, x, y, 0);
    mesh(k.group, new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(p.x * .965, p.y)), 56), inner, x, y, 0);
    mesh(k.group, new THREE.TorusGeometry(.165, .006, 8, 56).rotateX(Math.PI / 2), k.brass(), x, y + .004, 0);
    mesh(k.group, new THREE.CylinderGeometry(.028, .034, .04, 20), k.brass(), x, y + .235, 0);
    for (let j = 0; j < 8; j++) { const a = j / 8 * Math.PI * 2; ball(k.group, k.brass(), .006, x + Math.cos(a) * .146, y + .042, Math.sin(a) * .146); }
    k.ball(material('#2a1c10', { emissive: srgb('#ffb469'), emissiveIntensity: c.lit ? 3 : 0 }), .042, x, y + .05);
  }
  k.box(c.wood, 1.2, .07, .09, 0, y + .73, 0, { bevel: .01 });
  for (const x of [-.42, 0, .42]) mesh(k.group, softBox(.05, .085, .1, .006), black, x, y + .73, 0);
  lamp(k, c, 0, y - .05, 0, 6);
}
