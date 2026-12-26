// Objets de fête à placer dans les scènes : couronne, chaussette, casse-noisette, guirlande tendue.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { bump, disposeTree, foliage, glowMaterial, instances, material, mesh, fabric, paintTexture } from './props-kit.js';
import { layFoliage } from './garland-foliage.js';
import { layDecor } from './garland-decor.js';
import { beat, createParticles, fxUpdater, instancePoints, pivot, scatterPoints, twinkle } from './motion-fx.js';

// Objet animé : ampoules et particules suivent le temps, puis les mouvements propres à l'objet.
function done(group, motion = null) {
  const lamps = twinkle(group), particles = fxUpdater(group);
  return { object: group, animate(time, settings) { lamps(time, settings); particles(time); motion?.(time, settings); },
    dispose: () => disposeTree(group) };
}
const BULBS = { warm: ['#ffc27b'], multicolor: ['#ff3a2a', '#2aff55', '#3a6cff', '#ffa31a'], cold: ['#cfe0ff'], candy: ['#ff3b30', '#ffffff'] };

function bow(group, mat, x, y, z, size) {
  mesh(group, new THREE.SphereGeometry(size * .18, 16, 12), mat, x, y, z);
  for (const side of [-1, 1]) {
    mesh(group, new THREE.TorusGeometry(size * .32, size * .1, 10, 28), mat, x + side * size * .36, y + size * .08, z).scale.set(1, .65, .6);
    mesh(group, new THREE.BoxGeometry(size * .18, size * .85, size * .04), mat, x + side * size * .22, y - size * .5, z - size * .02).rotation.z = side * .3;
  }
}

export function buildWreath(spec) {
  const p = spec.params, group = new THREE.Group(), r = p.diameter / 2;
  const ring = new THREE.CatmullRomCurve3(Array.from({ length: 32 }, (_, i) => {
    const a = i / 32 * Math.PI * 2;
    return new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0);
  }), true);
  // La couronne dorée garde des aiguilles peintes ; les autres styles prennent le feuillage des guirlandes.
  const species = { berries: 'holly' }[p.style] ?? p.style;
  if (p.style === 'golden') foliage(group, ring, r * .27, 1500 * (p.fullness ?? 1), ['#c9a44a', '#e0c46e', '#a8842e']);
  else layFoliage(group, ring, { species, fullness: (p.fullness ?? 1) * 1.25, size: Math.min(2.2, r * 3.1), frost: p.frost ?? 0 });
  if (p.decor?.length) layDecor(group, ring, { decor: p.decor, colors: p.decorColors ?? [], size: Math.min(1.6, r * 3), radius: r * .2 });
  const along = (count, geometry, mat, lift, colors, scale = 1) => instances(group, geometry, mat, count, (i, o) => {
    const a = (i + bump(i, 3) * .7) / count * Math.PI * 2, radial = r + (bump(i, 5) - .5) * r * .3;
    o.position.set(Math.cos(a) * radial, Math.sin(a) * radial, lift + bump(i, 8) * r * .05);
    o.scale.setScalar(scale * (.8 + .4 * bump(i, 11)));
  }, colors);
  if (p.ornaments !== false) {
    const shiny = new THREE.MeshPhysicalMaterial({ roughness: .2, clearcoat: 1, metalness: .4 });
    if (p.style === 'berries') along(54, new THREE.SphereGeometry(r * .045, 14, 10), shiny, r * .2, ['#b3121c', '#8e0d16']);
    else along(14, new THREE.SphereGeometry(r * .075, 24, 16), shiny, r * .2, ['#9a1016', '#c9932e', '#e8e8e8']);
    along(8, new THREE.ConeGeometry(r * .06, r * .2, 9, 4), material('#6b4526', { roughness: .9 }), r * .15);
  }
  let knot = null;
  if (p.bow) {
    const first = group.children.length;
    bow(group, material(p.bowColor, { roughness: .4 }), 0, -r, r * .24, r * .55);
    knot = pivot(group, [0, -r, r * .24], group.children.slice(first));
  }
  if (p.lights) {
    const lamps = along(28, new THREE.SphereGeometry(r * .022, 10, 8), glowMaterial('#ffc27b', 4), r * .28);
    group.add(createParticles('halo', instancePoints(lamps, 1, [0, 0, r * .03]), { color: 0xffb060, size: r * .22, opacity: .3 }));
  }
  group.add(createParticles('glint', scatterPoints(16, rand => {
    const a = rand(1) * 6.2832, radial = r * (.88 + .24 * rand(2));
    return [Math.cos(a) * radial, Math.sin(a) * radial, r * .3];
  }), { color: 0xfff2d0, boost: 2, size: r * .14 }));
  return done(group, (time, s) => {
    if (knot) knot.rotation.z = .035 * Math.sin(time * 2.1) * (1 + 2 * Math.abs(s?.wind ?? 0));
  });
}

// Chaussette de cheminée : silhouette extrudée et revers ; origine au point d'accroche.
export function buildStocking(spec, { textures } = {}) {
  const p = spec.params, group = new THREE.Group(), h = p.height;
  const boot = new THREE.Shape();
  boot.moveTo(-.2 * h, 0); boot.lineTo(.2 * h, 0); boot.lineTo(.17 * h, -.55 * h);
  boot.quadraticCurveTo(.2 * h, -.72 * h, .42 * h, -.76 * h);
  boot.quadraticCurveTo(.6 * h, -.84 * h, .48 * h, -.97 * h);
  boot.quadraticCurveTo(.2 * h, -1.04 * h, -.1 * h, -.94 * h);
  boot.quadraticCurveTo(-.24 * h, -.86 * h, -.19 * h, -.6 * h);
  boot.closePath();
  // Légère lueur propre : sous le manteau, la chaussette est à contre-jour du feu.
  // Jersey tricoté (relief des mailles) ; le revers est un tricot plus gros et plus épais.
  // Mailles en V, visibles de loin : ombre au creux de chaque colonne et fil chiné.
  const stitches = paintTexture(128, 128, (u, v) => {
    const column = (u * 8) % 1, row = (v * 10 + Math.abs(column - .5) * 1.6) % 1;
    const shade = 255 * (.72 + .28 * Math.sin(column * Math.PI) ** .5) * (.86 + .14 * Math.sin(row * Math.PI))
      * (.94 + .12 * bump(u * 64 | 0, v * 64 | 0));
    return [shade, shade, shade, 255].map(part => Math.round(Math.min(255, part)));
  });
  stitches.wrapS = stitches.wrapT = THREE.RepeatWrapping;
  const knit = (hex, repeat, relief) => {
    const wool = fabric(hex, 'knit', repeat, { roughness: 1, emissive: new THREE.Color(hex), emissiveIntensity: .1 });
    wool.normalScale.set(relief, relief);
    wool.map = stitches.clone(); wool.map.repeat.set(...repeat);
    return wool;
  };
  const depth = .07 * h;
  mesh(group, new THREE.ExtrudeGeometry(boot, { depth, bevelEnabled: true, bevelThickness: .045 * h, bevelSize: .035 * h, bevelSegments: 4, curveSegments: 24 })
    .translate(0, 0, -depth / 2), knit(p.color, [11, 11], 1.4));
  const cuff = knit(p.cuffColor, [4, 1.4], 2.2), front = depth / 2 + .046 * h;
  mesh(group, new RoundedBoxGeometry(.5 * h, .18 * h, depth + .12 * h, 4, .045 * h), cuff, 0, -.08 * h, 0);
  if (p.pattern === 'striped') for (const y of [-.28, -.42, -.56]) mesh(group, new THREE.BoxGeometry(.35 * h, .05 * h, .01), cuff, 0, y * h, front);
  if (p.pattern === 'dotted') instances(group, new THREE.CircleGeometry(.025 * h, 12), cuff, 14, (i, o) => {
    o.position.set(((i % 3) - 1) * .1 * h + (i % 2 ? .02 : -.02) * h, (-.24 - Math.floor(i / 3) * .12) * h, front + .001);
  });
  if (p.pattern === 'flake') instances(group, new THREE.BoxGeometry(.24 * h, .022 * h, .008), cuff, 4, (i, o) => { o.position.set(0, -.42 * h, front); o.rotation.z = i * Math.PI / 4; });
  mesh(group, new THREE.TorusGeometry(.05 * h, .01 * h, 8, 20), material('#c9a24a', { metalness: .8, roughness: .3 }), -.18 * h, .05 * h, 0);
  group.add(createParticles('glint', [[-.18 * h, .05 * h, .03 * h], [.1 * h, -.08 * h, front + .02], [.3 * h, -.88 * h, front + .02]],
    { color: 0xfff0c0, boost: 2, size: .12 * h }));
  const hanging = pivot(group, [-.18 * h, .05 * h, 0], [...group.children]);
  return done(group, time => {
    hanging.rotation.z = .025 * Math.sin(time * 1.3) + .09 * beat(time, 17, 2.5) * Math.sin(time * 5);
  });
}

// Casse-noisette en bois peint ; hauteur totale = height, posé sur son socle.
export function buildNutcracker(spec) {
  const p = spec.params, group = new THREE.Group();
  const paint = hex => new THREE.MeshPhysicalMaterial({ color: new THREE.Color(hex), roughness: .35, clearcoat: .8 });
  const coat = paint(p.coatColor), hat = paint(p.hatColor), gold = material('#d8b25a', { metalness: .9, roughness: .25 });
  const black = paint('#17161a'), white = paint('#f2efe6'), skin = paint('#e9b990'), red = paint('#a5141f');
  const box = (mat, w, h, d, x, y, z = 0) => mesh(group, new THREE.BoxGeometry(w, h, d), mat, x, y, z);
  const cyl = (mat, r1, r2, h, x, y, z = 0) => mesh(group, new THREE.CylinderGeometry(r1, r2, h, 32), mat, x, y, z);
  cyl(red, .17, .19, .05, 0, .025); cyl(gold, .172, .172, .012, 0, .056);
  for (const side of [-1, 1]) {
    box(black, .085, .1, .13, side * .06, .11, .015);
    cyl(white, .04, .038, .17, side * .058, .245);
    cyl(coat, .036, .036, .24, side * .158, .485);
    mesh(group, new THREE.SphereGeometry(.05, 20, 14), gold, side * .15, .61);
    cyl(white, .04, .04, .028, side * .158, .365); mesh(group, new THREE.SphereGeometry(.033, 16, 12), skin, side * .158, .335);
    mesh(group, new THREE.SphereGeometry(.013, 12, 8), black, side * .033, .725, .078);
    mesh(group, new THREE.CapsuleGeometry(.012, .055, 4, 8).rotateZ(Math.PI / 2), white, side * .035, .678, .085).rotation.z = -side * .35;
  }
  cyl(coat, .105, .095, .29, 0, .48);
  cyl(black, .099, .099, .045, 0, .36); box(gold, .05, .038, .012, 0, .36, .1);
  for (let i = 0; i < 4; i++) {
    mesh(group, new THREE.SphereGeometry(.013, 12, 8), gold, 0, .42 + i * .055, .104);
    box(gold, .11, .008, .006, 0, .42 + i * .055, .099);
  }
  cyl(gold, .075, .085, .03, 0, .63);
  cyl(skin, .085, .085, .13, 0, .705);
  mesh(group, new THREE.SphereGeometry(.02, 14, 10), skin, 0, .702, .09);
  box(white, .075, .085, .03, 0, .62, .083);
  box(red, .06, .014, .01, 0, .665, .099);
  cyl(white, .1, .1, .05, 0, .73, -.02);
  cyl(gold, .095, .095, .025, 0, .775); cyl(hat, .085, .092, .17, 0, .872); cyl(gold, .09, .09, .018, 0, .965);
  mesh(group, new THREE.SphereGeometry(.028, 16, 12), gold, 0, .99);
  mesh(group, new THREE.SphereGeometry(.022, 16, 12), red, 0, .875, .093).scale.set(1, 1.3, .5);
  const head = pivot(group, [0, .65, 0], group.children.filter(child => child.position.y >= .65));
  const jaw = group.children.find(child => child.position.y === .62 && child.position.z === .083);
  group.add(createParticles('glint', [[0, .99, .03], [-.15, .61, .05], [.15, .61, .05], [0, .36, .11], [0, .87, .11]],
    { color: 0xfff0c0, boost: 2, size: .08 }));
  group.scale.setScalar(p.height);
  return done(group, time => {
    head.rotation.y = .45 * beat(time, 11, 3.5) * Math.sin(time * 1.6);
    jaw.position.y = .62 - .022 * beat(time, 8, 1.2, 5) * Math.abs(Math.sin(time * 10));
  });
}

// Guirlande à tendre : voir garland-build.js.
export { buildGarland as buildStringLights } from './garland-build.js';
