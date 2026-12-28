// Jouets et instruments (élément « toy ») : peluche, robot, piano, guitare… Origine au sol, sous l'objet.
import * as THREE from 'three';
import { bump, fabric, instances, material, mesh, srgb } from './props-kit.js';
import { bow, satin, V } from './outdoor-kit.js';
import { kit } from './props-build.js';
import { TOYS_MORE } from './props-toys-more.js';

const lacquer = hex => new THREE.MeshPhysicalMaterial({ color: srgb(hex), roughness: .28, clearcoat: .9, clearcoatRoughness: .12 });
const BRIGHT = ['#b3202a', '#2f6b4a', '#2b4f86', '#d9a032', '#e9e1d0'];

const MAKE = {
  // Ours en peluche assis, coutures et nœud.
  teddy(k, c) {
    const fur = fabric(c.hex, 'knit', [5, 5], { roughness: 1 }), pale = fabric(c.accent, 'knit', [6, 6], { roughness: 1 }), black = lacquer('#17120f');
    const part = (mat, r, x, y, z, sx = 1, sy = 1, sz = 1, rz = 0) => { const m = k.ball(mat, r, x, y, z); m.scale.set(sx, sy, sz); m.rotation.z = rz; return m; };
    part(fur, .17, 0, .2, 0, 1, 1.12, .9); part(pale, .12, 0, .19, .07, 1, 1.15, .8); part(fur, .135, 0, .46, .02, 1.08, .98, .98);
    part(pale, .06, 0, .43, .13, 1.15, .85, .9); part(black, .018, 0, .455, .18, 1.3, .9, .8);
    for (const s of [-1, 1]) {
      part(fur, .05, s * .1, .57, 0, 1, 1, .6); part(pale, .032, s * .1, .572, .022, 1, 1, .5); part(black, .012, s * .05, .49, .138);
      part(fur, .062, s * .17, .25, .06, .85, 1.75, .85, s * .75); part(fur, .075, s * .12, .07, .17, .95, .95, 1.55); part(pale, .05, s * .12, .075, .28, 1, 1, .25);
    }
    const mouth = new THREE.CatmullRomCurve3([V(-.022, .408, .181), V(0, .417, .187), V(.022, .408, .181)]); mesh(k.group, new THREE.TubeGeometry(mouth, 14, .0022, 6), black);
    bow(k.group, satin(c.ribbon), .075, 0, .335, .14);
  },
  // Robot de fer-blanc à remontoir : bras animés.
  robot(k, c) {
    const tin = lacquer(c.hex), steel = material('#b9bfc6', { metalness: 1, roughness: .28 }), t = { mat: tin, name: 'timber' }, st = { mat: steel, name: 'timber' };
    k.box(t, .24, .24, .16, 0, .27, 0); k.box(t, .17, .13, .14, 0, .47, 0); k.lathe(steel, [[.03, 0], [.03, .02]], 0, .39, 0); k.box(st, .15, .07, .006, 0, .29, .083);
    [['#e0473a', -.045], ['#e8b13a', 0], ['#4aa66a', .045]].forEach(([hex, x]) => k.ball(material('#111111', { emissive: srgb(hex), emissiveIntensity: 1.6 }), .011, x, .295, .088));
    for (const s of [-1, 1]) {
      const eye = k.lathe(material('#221a10', { emissive: srgb('#ffc85a'), emissiveIntensity: 2 }), [[0, .012], [.02, .01], [.024, 0]], s * .04, .485, .071); eye.rotation.x = Math.PI / 2;
      k.box(st, .07, .13, .08, s * .06, .1, 0); k.box(t, .085, .045, .13, s * .06, .023, .015);
      const arm = new THREE.Group(); arm.position.set(s * .15, .36, 0); k.group.add(arm); k.ball(steel, .03, 0, 0, 0, arm); k.box(t, .045, .17, .055, 0, -.1, 0, {}, arm);
      mesh(arm, new THREE.TorusGeometry(.026, .009, 10, 24, 4.4).rotateZ(-.64), steel, 0, -.21, 0); k.motions.push(time => { arm.rotation.x = s * .32 * Math.sin(time * 1.5); });
    }
    k.rod(st, [0, .53, 0], [0, .6, 0], .004); k.ball(lacquer(c.ribbon), .013, 0, .61, 0);
    const key = new THREE.Group(); key.position.set(0, .28, -.085); k.group.add(key); k.rod(st, [0, 0, 0], [0, 0, -.05], .006, {}, key); for (const s of [-1, 1]) mesh(key, new THREE.TorusGeometry(.018, .005, 8, 24), steel, s * .02, 0, -.055);
    k.motions.push(time => { key.rotation.z = time * .7; });
  },
  // Cubes en bois à lettres en relief.
  blocks(k, c) {
    const tones = [c.hex, c.accent, c.ribbon, '#2b4f86', '#2f6b4a', '#d9a032'];
    [[-.13, 0, 0, .1], [.02, 0, .03, -.2], [.17, 0, -.02, .35], [-.05, 1, .01, .3], [.1, 1, 0, -.12], [.03, 2, .01, .5]].forEach(([x, y, z, r], i) => {
      const g = new THREE.Group(); g.position.set(x, .065 + y * .131, z); g.rotation.y = r; k.group.add(g); k.box(c.wood, .13, .13, .13, 0, 0, 0, {}, g);
      for (let f = 0; f < 4; f++) { const face = new THREE.Group(); face.rotation.y = f * 1.571; g.add(face); const paint = lacquer(tones[(i + f) % 6]); for (const [w, h, u, v] of [[.1, .009, 0, .046], [.1, .009, 0, -.046], [.009, .1, .046, 0], [.009, .1, -.046, 0]]) mesh(face, new THREE.BoxGeometry(w, h, .004), paint, u, v, .066); glyph(face, paint, (i * 3 + f) % 5); }
    });
  },
  // Toupie ronflante sur sa pointe.
  top(k, c) {
    const g = new THREE.Group(); g.position.y = .01; k.group.add(g); const bands = [c.hex, c.accent, c.hex, c.ribbon, c.hex], profile = [[.006, 0], [.05, .045], [.12, .1], [.15, .145], [.12, .185], [.03, .215]];
    for (let i = 0; i < 5; i++) k.lathe(lacquer(bands[i]), [profile[i], profile[i + 1]], 0, 0, 0, g, 64); k.lathe(c.metal, [[.03, .213], [.012, .23], [.009, .33], [.022, .34], [.022, .356], [0, .36]], 0, 0, 0, g);
    instances(g, new THREE.SphereGeometry(.009, 12, 8), c.metal, 16, (i, o) => { const a = i * Math.PI / 8; o.position.set(Math.cos(a) * .149, .145, Math.sin(a) * .149); });
    k.motions.push(time => { g.rotation.set(.13 * Math.cos(time * 1.7), time * 9, .13 * Math.sin(time * 1.7), 'XZY'); });
  },
  // Diable à ressort sorti de sa boîte.
  jackbox(k, c) {
    k.box({ mat: lacquer(c.hex), name: 'timber' }, .26, .24, .26, 0, .12, 0); for (const y of [.012, .234]) k.box({ mat: lacquer(c.ribbon), name: 'timber' }, .275, .022, .275, 0, y, 0);
    for (let f = 0; f < 4; f++) { const s = mesh(k.group, new THREE.CylinderGeometry(.06, .06, .006, 5).rotateX(Math.PI / 2), lacquer(c.accent), Math.sin(f * 1.571) * .131, .122, Math.cos(f * 1.571) * .131); s.rotation.y = f * 1.571; }
    const lid = k.box({ mat: lacquer(c.hex), name: 'timber' }, .27, .02, .27, 0, .37, -.16); lid.rotation.x = -1.25;
    const spring = new THREE.CatmullRomCurve3(Array.from({ length: 73 }, (_, i) => V(Math.cos(i * .7) * .05, i / 72 * .24, Math.sin(i * .7) * .05))), g = new THREE.Group(); g.position.y = .24; k.group.add(g);
    mesh(g, new THREE.TubeGeometry(spring, 360, .005, 7), c.metal); const head = new THREE.Group(); head.position.y = .3; g.add(head); k.ball(material('#e8b48c', { roughness: .6 }), .075, 0, 0, 0, head); k.ball(lacquer('#c22a2a'), .016, 0, -.005, .078, head);
    for (const s of [-1, 1]) { k.ball(lacquer('#17120f'), .009, s * .027, .02, .068, head); k.ball(material('#d9776a'), .013, s * .042, -.018, .056, head).scale.z = .5; }
    const hat = k.lathe(satin(c.accent), [[.078, 0], [.07, .04], [.04, .11], [.008, .17], [0, .172]], 0, .025, 0, head); hat.rotation.z = -.12; k.ball(c.metal, .014, .021, .197, 0, head); mesh(head, new THREE.TorusGeometry(.062, .02, 10, 28).rotateX(Math.PI / 2), satin(c.ribbon), 0, -.07, 0);
    k.motions.push(time => { g.scale.y = 1 + .05 * Math.sin(time * 3.4); g.rotation.z = .1 * Math.sin(time * 2.1); });
  },
  // Avion de bois à hélice.
  plane(k, c) {
    const body = lacquer(c.hex), wing = { mat: lacquer(c.accent), name: 'timber' }; mesh(k.group, new THREE.LatheGeometry([[0, -.26], [.018, -.25], [.045, -.08], [.055, .08], [.048, .17], [0, .175]].map(p => new THREE.Vector2(...p)), 36).rotateX(Math.PI / 2), body, 0, .17, 0);
    k.box(wing, .62, .012, .12, 0, .15, .07); k.box(wing, .56, .012, .11, 0, .29, .08); for (const x of [-.22, -.09, .09, .22]) for (const z of [.04, .11]) k.rod(c.wood, [x, .155, z], [x, .286, z], .005);
    k.box(wing, .22, .009, .07, 0, .18, -.22); k.box({ mat: lacquer(c.ribbon), name: 'timber' }, .009, .1, .075, 0, .225, -.225); for (const x of [-.09, .09]) { const w = mesh(k.group, new THREE.TorusGeometry(.03, .012, 12, 28).rotateY(Math.PI / 2), lacquer('#1f1c1a'), x, .042, .09); w.castShadow = true; k.rod(c.wood, [x, .042, .09], [x * .4, .14, .08], .005); }
    const prop = new THREE.Group(); prop.position.set(0, .17, .185); k.group.add(prop); k.ball(c.metal, .016, 0, 0, 0, prop); const blade = k.box(c.wood, .24, .02, .006, 0, 0, 0, {}, prop); blade.rotation.x = .3; k.motions.push(time => { prop.rotation.z = time * 5; });
  },
  // Maison de poupée illuminée, façade ouverte sur quatre pièces.
  dollhouse(k, c) {
    const wall = lacquer(c.accent), w = { mat: wall, name: 'timber' }, roof = lacquer(c.hex); k.box(w, .6, .52, .012, 0, .27, -.12); for (const x of [-.3, 0, .3]) k.box(w, .012, .52, .25, x, .27, 0); for (const y of [.012, .27, .53]) k.box(c.wood, .64, .014, .27, 0, y, 0);
    for (const s of [-1, 1]) { const r = k.box({ mat: roof, name: 'timber' }, .43, .016, .31, s * .165, .645, 0); r.rotation.z = -s * .62; } const gable = new THREE.Shape([[-.3, 0], [.3, 0], [0, .215]].map(p => new THREE.Vector2(...p))); mesh(k.group, new THREE.ShapeGeometry(gable), new THREE.MeshPhysicalMaterial({ color: srgb(c.accent), roughness: .3, side: THREE.DoubleSide }), 0, .535, .05);
    [['#7d9a86', -.15, .27], ['#c98a8c', .15, .27], ['#d8c48e', -.15, .012], ['#7f98b8', .15, .012]].forEach(([hex, x, y], i) => { mesh(k.group, new THREE.PlaneGeometry(.284, .244), material(hex, { emissive: srgb(hex), emissiveIntensity: .16, roughness: .9 }), x, y + .13, -.112); const lamp = k.ball(material('#111111', { emissive: srgb('#ffc88a'), emissiveIntensity: 4 }), .011, x, y + .215, .0); lamp.castShadow = false; k.rod({ mat: c.metal, name: 'timber' }, [x, y + .25, 0], [x, y + .222, 0], .002);
      if (i === 0) { k.box(c.wood, .15, .035, .09, x, y + .035, -.03); k.box({ mat: satin(c.ribbon), name: 'timber' }, .1, .02, .085, x + .02, y + .06, -.03); } else if (i === 1) { k.box(c.wood, .08, .12, .04, x - .06, y + .068, -.08); k.ball(satin(c.ribbon), .025, x + .06, y + .03, 0); } else if (i === 2) { k.lathe(c.wood.mat, [[0, .06], [.06, .06], [.06, .07], [0, .07]], x, y, 0); k.rod(c.wood, [x, y, 0], [x, y + .06, 0], .008); } else { const fir = material('#24502f', { roughness: 1 }); for (let j = 0; j < 3; j++) mesh(k.group, new THREE.ConeGeometry(.05 - j * .012, .07, 18), fir, x, y + .05 + j * .038, 0); k.ball(c.metal, .008, x, y + .17, 0); } });
  }
};
// Motifs des cubes : cœur, étoile, rond, sapin, croix.
function glyph(face, mat, kind) {
  const s = new THREE.Shape(), r = .028;
  if (kind === 0) { s.moveTo(0, -r); s.bezierCurveTo(r * 1.7, 0, r, r * 1.2, 0, r * .45); s.bezierCurveTo(-r, r * 1.2, -r * 1.7, 0, 0, -r); }
  else if (kind === 1) for (let i = 0; i < 10; i++) { const q = i % 2 ? r * .45 : r, a = i * Math.PI / 5 + Math.PI / 2; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * q, Math.sin(a) * q); }
  else if (kind === 2) s.absarc(0, 0, r * .85, 0, Math.PI * 2);
  else if (kind === 3) [[0, r], [r * .8, -r * .6], [r * .2, -r * .6], [r * .2, -r], [-r * .2, -r], [-r * .2, -r * .6], [-r * .8, -r * .6]].forEach((p, i) => s[i ? 'lineTo' : 'moveTo'](...p));
  else [[-.3, 1], [.3, 1], [.3, .3], [1, .3], [1, -.3], [.3, -.3], [.3, -1], [-.3, -1], [-.3, -.3], [-1, -.3], [-1, .3], [-.3, .3]].forEach((p, i) => s[i ? 'lineTo' : 'moveTo'](p[0] * r, p[1] * r));
  mesh(face, new THREE.ExtrudeGeometry(s, { depth: .004, bevelEnabled: false, curveSegments: 16 }), mat, 0, 0, .065);
}
export function buildToy(spec, context) {
  const p = spec.params, k = kit(context);
  ({ ...MAKE, ...TOYS_MORE })[p.item](k, { wood: k.wood(p.wood), hex: p.color, accent: p.accent, ribbon: p.ribbon, metal: k.brass(), iron: k.iron(), lacquer, bright: BRIGHT, bump });
  return k.done(p.size);
}
