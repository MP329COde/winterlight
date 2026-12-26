// Animaux modelés (peau continue, pelage ou plumage), tournés vers +x sauf la chouette (+z).
import * as THREE from 'three';
import { fabric, glowMaterial, material, mesh, srgb } from './props-kit.js';
import { blob, eye, limb, patch, sculpt } from './sculpt.js';

const SIDES = [-1, 1];

const COATS = {
  wood: { back: '#5c3a22', body: '#7d5232', belly: '#bfa283', cream: '#e4d6bd', leg: '#4a2f1e', antler: '#9a7b56', tip: '#d9c6a0' },
  white: { back: '#d9d5cc', body: '#ece9e2', belly: '#f6f4ef', cream: '#fbfaf6', leg: '#b9b2a6', antler: '#a89272', tip: '#e2d4b4' },
  gold: { back: '#d8b25a', body: '#d8b25a', belly: '#d8b25a', cream: '#e6c673', leg: '#c29a45', antler: '#a98531', tip: '#e6c673' }
};

// Renne de 1,6 de haut ; renvoie les groupes articulés (tête, queue) et le nez.
export function reindeerModel(group, { finish = 'wood', redNose = false } = {}) {
  const c = COATS[finish] ?? COATS.wood, gold = finish === 'gold';
  const surface = gold ? { metalness: .9, roughness: .28, clearcoat: .5 } : {};
  const fur = (count, length, extra) => gold ? null : { count, length, ...extra };

  const parts = [
    blob([.16, .68, 0], [.2, .19, .145], c.body), blob([-.03, .665, 0], [.29, .165, .14], c.body),
    blob([-.23, .69, 0], [.175, .18, .14], c.body), limb([.23, .72, 0], [.43, 1.02, 0], .11, .066, c.body)
  ];
  for (const side of SIDES) {
    const z = side * .095;
    parts.push(limb([.2, .65, z * .85], [.23, .37, z], .072, .033, c.body), blob([.232, .36, z], .037, c.leg),
      limb([.23, .36, z], [.245, .095, z], .029, .022, c.leg), limb([.245, .095, z], [.262, .05, z], .025, .029, c.leg),
      limb([-.23, .7, z * .85], [-.19, .46, z], .105, .047, c.body), limb([-.19, .46, z], [-.29, .28, z], .044, .029, c.leg),
      limb([-.29, .28, z], [-.255, .08, z], .027, .022, c.leg), limb([-.255, .08, z], [-.235, .05, z], .025, .029, c.leg));
  }
  sculpt(group, { parts, cell: .012, blend: .06, surface, patches: gold ? [] : [
    patch([-.02, .88, 0], [.34, .075, .11], c.back, .5), patch([0, .5, 0], [.33, .09, .14], c.belly),
    patch([.36, .79, 0], [.11, .17, .11], c.cream, .45), patch([-.41, .73, 0], [.07, .13, .12], c.cream),
    patch([.245, .12, 0], [.1, .19, .2], c.leg), patch([-.26, .13, 0], [.1, .2, .2], c.leg)
  ], fur: fur(9000, .03) });
  const hoof = material(gold ? '#8a6a22' : '#1d1512', { roughness: .35, metalness: gold ? .9 : .1 });
  for (const x of [.266, -.232]) for (const side of SIDES) mesh(group, new THREE.CylinderGeometry(.028, .04, .058, 14), hoof, x, .03, side * .095);

  // Tête articulée à la base du crâne : les pièces sont décrites en coordonnées du corps.
  const head = new THREE.Group(), face = new THREE.Group();
  head.position.set(.43, 1.02, 0); face.position.set(-.43, -1.02, 0); head.add(face); group.add(head);
  const skull = [
    blob([.43, 1.02, 0], .068, c.body), limb([.43, 1.045, 0], [.49, 1.085, 0], .07, .066, c.body),
    limb([.49, 1.072, 0], [.6, 1.025, 0], .054, .036, c.body), limb([.45, 1.015, 0], [.56, .992, 0], .036, .022, c.belly),
    limb([.39, .97, 0], [.45, 1.03, 0], .062, .055, c.cream)
  ];
  for (const side of SIDES) skull.push(blob([.495, 1.108, side * .042], .024, c.body), limb([.42, 1.115, side * .055], [.365, 1.185, side * .135], .026, .006, c.body));
  sculpt(face, { parts: skull, cell: .008, blend: .03, surface, patches: gold ? [] : [
    patch([.575, 1.025, 0], [.05, .05, .06], c.cream, .4), patch([.625, 1.03, 0], [.022, .026, .032], '#1c1310', .3),
    patch([.4, .97, 0], [.07, .07, .09], c.cream, .5), patch([.5, 1.14, 0], [.07, .03, .05], c.back, .5),
    ...SIDES.flatMap(side => [patch([.385, 1.165, side * .118], [.026, .032, .018], '#c99a8a', .4), patch([.505, 1.095, side * .062], [.028, .022, .02], c.cream)])
  ], fur: fur(3200, .015, { width: .0016 }) });

  const antlers = [];
  for (const side of SIDES) {
    const at = (x, y, z) => [x, y, z * side];
    const branch = (a, b, r1, r2) => antlers.push(limb(at(...a), at(...b), r1, r2, c.antler));
    branch([.45, 1.12, .03], [.39, 1.24, .075], .019, .016); branch([.39, 1.24, .075], [.37, 1.35, .12], .016, .014);
    branch([.37, 1.35, .12], [.41, 1.46, .16], .014, .011); branch([.41, 1.46, .16], [.5, 1.535, .18], .011, .007);
    branch([.43, 1.16, .045], [.54, 1.21, .06], .012, .006); branch([.54, 1.21, .06], [.57, 1.26, .06], .007, .005);
    branch([.37, 1.35, .12], [.26, 1.4, .13], .012, .006); branch([.41, 1.46, .16], [.37, 1.58, .2], .01, .005);
    branch([.46, 1.5, .17], [.47, 1.61, .17], .008, .005);
  }
  sculpt(face, { parts: antlers, cell: .006, blend: .014, mottle: .14, surface: gold ? surface : { roughness: .65 }, patches: gold ? [] :
    SIDES.flatMap(side => [[.5, 1.535, .18], [.57, 1.26, .06], [.26, 1.4, .13], [.37, 1.58, .2], [.47, 1.61, .17]].map(([x, y, z]) => patch([x, y, z * side], [.035, .035, .035], c.tip, .5))) });
  for (const side of SIDES) eye(face, .512, 1.09, side * .058, .0145);
  const nose = mesh(face, new THREE.SphereGeometry(.026, 24, 18), redNose ? glowMaterial('#ff2a20', 3)
    : new THREE.MeshPhysicalMaterial({ color: srgb(gold ? '#8a6a22' : '#1c1310'), roughness: .3, clearcoat: .8 }), .626, 1.03);
  nose.scale.set(.9, .85, 1.1);

  // Collier et grelot.
  const collar = material('#8f1119', { roughness: .55 });
  mesh(group, new THREE.TorusGeometry(.09, .018, 10, 36).rotateX(Math.PI / 2), collar, .345, .895).rotation.z = -.58;
  mesh(group, new THREE.SphereGeometry(.032, 24, 18), material('#d8b25a', { metalness: .95, roughness: .2 }), .435, .85);

  const tail = new THREE.Group(); tail.position.set(-.37, .74, 0); group.add(tail);
  sculpt(tail, { parts: [limb([0, 0, 0], [-.085, .06, 0], .045, .028, c.cream)], cell: .008, surface, patches: gold ? [] : [patch([-.03, .06, 0], [.08, .03, .05], c.back, .5)], fur: fur(500, .03) });
  return { head, tail, nose };
}

export function penguinModel(group, { scarf = '#b3202c' } = {}) {
  const black = '#171b24', white = '#f3f3ee';
  const parts = [blob([0, .33, 0], [.2, .27, .185], black), limb([0, .42, 0], [0, .6, 0], .168, .126, black), blob([0, .72, .008], .14, black),
    limb([0, .14, -.13], [0, .075, -.25], .05, .014, black)];
  for (const side of SIDES) parts.push(limb([side * .165, .53, 0], [side * .265, .22, .015], .046, .017, black));
  sculpt(group, { parts, cell: .01, blend: .035, mottle: .04, surface: { roughness: .6, sheen: .6, sheenColor: srgb('#8fa6c8') }, patches: [
    patch([0, .33, .17], [.145, .27, .11], white, .12), patch([0, .57, .13], [.11, .055, .08], '#f2b63c', .5),
    ...SIDES.map(side => patch([side * .06, .745, .12], [.062, .06, .06], white, .2))
  ], fur: { count: 6500, length: .016, width: .0022, flow: [0, -1, -.1], lie: 3, gloss: .55 } });
  sculpt(group, { parts: [limb([0, .708, .12], [0, .682, .235], .034, .006, '#ee8d22')], cell: .005, mottle: .03,
    surface: { roughness: .35 }, patches: [patch([0, .728, .18], [.02, .014, .07], '#2a2226', .4)] });
  const feet = [];
  for (const side of SIDES) for (const toe of [-.05, 0, .05]) feet.push(limb([side * .085, .04, .06], [side * .1 + toe, .016, .19], .027, .012, '#e8861f'));
  sculpt(group, { parts: feet, cell: .007, blend: .024, surface: { roughness: .45 } });
  for (const side of SIDES) eye(group, side * .056, .755, .137, .018);

  const wool = fabric(scarf, 'knit', [7, 2]);
  const ring = mesh(group, new THREE.TorusGeometry(.128, .036, 14, 48).rotateX(Math.PI / 2), wool, 0, .605);
  ring.rotation.x = .07;
  mesh(group, new THREE.CapsuleGeometry(.032, .15, 8, 16), wool, .085, .505, .16).rotation.set(-.18, 0, .12);
  for (let i = 0; i < 5; i++) mesh(group, new THREE.CylinderGeometry(.004, .004, .045, 5), wool, .073 + i * .011, .412, .175);
  const hat = mesh(group, new THREE.ConeGeometry(.118, .2, 32), wool, -.012, .925);
  hat.rotation.z = .24;
  const trim = fabric('#f4f2ec', 'knit', [10, 2]);
  mesh(group, new THREE.TorusGeometry(.108, .022, 12, 40).rotateX(Math.PI / 2), trim, .012, .83).rotation.z = .24;
  mesh(group, new THREE.IcosahedronGeometry(.038, 2), trim, -.045, 1.028);
}

export function rabbitModel(group) {
  const white = '#efece5';
  const parts = [blob([-.1, .17, 0], [.17, .16, .135], white), blob([.07, .2, 0], [.11, .14, .1], white), limb([.08, .26, 0], [.13, .34, 0], .08, .07, white),
    blob([.16, .38, 0], [.1, .09, .084], white), blob([.228, .352, 0], [.055, .046, .056], white), blob([-.27, .19, 0], .058, white)];
  for (const side of SIDES) parts.push(blob([-.08, .11, side * .095], [.13, .1, .058], white),
    limb([-.08, .034, side * .11], [.13, .026, side * .11], .032, .028, white), limb([.1, .2, side * .045], [.15, .03, side * .055], .036, .025, white),
    blob([.17, .025, side * .055], [.04, .026, .032], white), limb([.135, .445, side * .034], [.085, .6, side * .07], .026, .036, white),
    limb([.085, .6, side * .07], [.06, .665, side * .08], .036, .01, white));
  sculpt(group, { parts, cell: .009, blend: .032, patches: [
    patch([-.12, .34, 0], [.18, .07, .12], '#c9bba6', .6), patch([.14, .48, 0], [.09, .04, .08], '#d5c9b6', .6),
    ...SIDES.map(side => patch([.128, .565, side * .063], [.035, .085, .018], '#dfa3a4', .35)),
    patch([.283, .362, 0], [.018, .016, .022], '#d98a92', .3)
  ], fur: { count: 8000, length: .012, width: .0014, flow: [-1, -.5, 0], lie: 2.4 } });
  for (const side of SIDES) eye(group, .222, .402, side * .069, .018, '#2a100c');
  const whisker = material('#d9d5cc', { roughness: .6 });
  for (const side of SIDES) for (let i = 0; i < 3; i++) {
    const hair = mesh(group, new THREE.CylinderGeometry(.0007, .0012, .11, 4), whisker, .255, .345 + (i - 1) * .012, side * .095);
    hair.rotation.set(side * (Math.PI / 2 - .15), 0, (i - 1) * .18 - .25); hair.castShadow = false;
  }
}

export function owlModel(group) {
  const brown = '#6b4a30', dark = '#3f2a1a', cream = '#e6d5b2';
  const parts = [blob([0, .62, 0], [.148, .19, .132], brown), blob([0, .83, .008], [.136, .12, .118], brown), limb([0, .53, -.08], [0, .38, -.145], .062, .026, dark)];
  for (const side of SIDES) parts.push(blob([side * .132, .6, -.022], [.052, .165, .095], dark), limb([side * .072, .91, 0], [side * .122, 1, -.012], .03, .004, dark));
  const speckles = Array.from({ length: 26 }, (_, i) => {
    const column = i % 5, row = Math.floor(i / 5);
    return patch([(column - 2) * .036 + (row % 2) * .018, .5 + row * .03, .125], [.008, .016, .04], '#77512f', .5);
  });
  sculpt(group, { parts, cell: .008, blend: .03, mottle: .2, patches: [
    patch([0, .57, .12], [.108, .16, .075], cream, .35), ...speckles,
    ...SIDES.map(side => patch([side * .056, .838, .11], [.074, .074, .05], '#4a3020', .2)),
    ...SIDES.map(side => patch([side * .055, .836, .115], [.06, .062, .05], cream, .2)),
    ...SIDES.flatMap(side => [.66, .59, .52].map(y => patch([side * .18, y, 0], [.05, .013, .11], '#c7ab80', .5)))
  ], fur: { count: 7000, length: .028, width: .0045, flow: [0, -1, -.25], lie: 3.2 } });
  for (const side of SIDES) {
    eye(group, side * .054, .84, .113, .031, '#f0a818');
    eye(group, side * .054, .84, .1345, .0155, '#0a0806');
  }
  sculpt(group, { parts: [limb([0, .82, .128], [0, .772, .158], .019, .003, '#c8922c')], cell: .004, surface: { roughness: .3 } });
  const talons = [];
  for (const side of SIDES) for (const toe of [-.028, 0, .028]) talons.push(limb([side * .06, .47, .08], [side * .06 + toe, .45, .158], .016, .005, '#b98a3a'));
  sculpt(group, { parts: talons, cell: .005, blend: .012 });
}

// Cheval de bois peint : robe pommelée vernie, crins en brins.
export function horseModel(group, { mane = '#8a1c24' } = {}) {
  const coat = '#e6ddcc', hoof = '#3a2a20';
  const parts = [blob([0, .6, 0], [.28, .145, .125], coat), blob([.17, .62, 0], [.14, .15, .12], coat), blob([-.2, .63, 0], [.155, .15, .128], coat),
    limb([.21, .66, 0], [.37, .95, 0], .1, .056, coat), limb([.38, .985, 0], [.45, .99, 0], .064, .058, coat), limb([.45, .985, 0], [.56, .912, 0], .05, .036, coat)];
  for (const side of SIDES) {
    parts.push(limb([.39, 1.03, side * .034], [.36, 1.125, side * .058], .022, .004, coat));
    for (const x of [-1, 1]) parts.push(limb([x * .2, .56, side * .07], [x * .27, .34, side * .12], .058, .03, coat),
      limb([x * .27, .34, side * .12], [x * .31, .13, side * .16], .03, .025, coat), limb([x * .31, .13, side * .16], [x * .316, .09, side * .162], .03, .035, hoof));
  }
  const dapples = Array.from({ length: 34 }, (_, i) => {
    const x = -.3 + (i % 9) * .062 + (i % 2) * .02, y = .55 + ((i * 7) % 11) * .017;
    return patch([x, y, (i % 2 ? 1 : -1) * .125], [.026, .023, .05], '#a9a196', .6);
  });
  sculpt(group, { parts, cell: .01, blend: .04, mottle: .05, surface: { roughness: .38, clearcoat: .8, clearcoatRoughness: .2 },
    patches: [...dapples, patch([.565, .91, 0], [.05, .045, .06], '#8d847a', .4), ...SIDES.flatMap(side => [-1, 1].map(x => patch([x * .316, .09, side * .16], [.06, .045, .06], hoof, .25)))] });
  for (const side of SIDES) eye(group, .458, 1.005, side * .055, .014);
  sculpt(group, { parts: [limb([.2, .76, 0], [.35, 1.035, 0], .022, .02, mane), limb([.35, 1.04, 0], [.45, 1.05, 0], .02, .012, mane)], cell: .007,
    fur: { count: 1400, length: .085, width: .0035, flow: [-1, -.55, 0], lie: 3 } });
  sculpt(group, { parts: [limb([-.33, .68, 0], [-.45, .6, 0], .03, .042, mane), limb([-.45, .6, 0], [-.52, .4, 0], .042, .014, mane)], cell: .008,
    fur: { count: 1500, length: .12, width: .0035, flow: [-.4, -1, 0], lie: 3 } });
}
