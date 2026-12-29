// Jardin d'hiver, première moitié : topiaires, bacs, treilles et mobilier de jardin enneigé.
// La suite (abris, jeux, objets animés) est dans props-garden-more.js.
import { surfaceGrain } from './wear.js';
import * as THREE from 'three';
import { bump, instances, material, mesh, srgb } from './props-kit.js';
import { bow, drift, freshSnow, pine, sagCurve, satin, snowCap, V } from './outdoor-kit.js';
import { kit } from './props-build.js';
import { GARDEN_MORE } from './props-garden-more.js';

// Boule ou cône de buis : une spirale serrée de rameaux couvre le volume.
function topiary(k, radiusAt, h, y, turns, thick) {
  const points = Array.from({ length: turns * 14 + 1 }, (_, i) => { const u = i / (turns * 14), a = u * turns * Math.PI * 2, r = radiusAt(u); return V(Math.cos(a) * r, y + u * h, Math.sin(a) * r); });
  const curve = new THREE.CatmullRomCurve3(points);
  pine(k.group, curve, thick, { density: 11 });
  return curve;
}
const pot = (k, c, r, h, x = 0, z = 0) => {
  k.lathe(c.pot, [[0, 0], [r * .7, 0], [r * .74, h * .06], [r * .92, h * .84], [r * 1.06, h * .86], [r * 1.06, h], [r * .92, h], [r * .88, h * .9], [0, h * .9]], x, 0, z);
  if (c.snow) drift(k.group, c.snow, r * .85, r * .85, h * .1, x, z, 3).position.y += h * .9;
};

const GARDEN = {
  topiaryball(k, c) {
    pot(k, c, .24, .36); k.rod(c.wood, [0, .3, 0], [0, .72, 0], .028);
    const ball = topiary(k, u => Math.sin(Math.PI * Math.min(.97, Math.max(.03, u))) * .27, .56, .68, 6, .11);
    k.bulbs(ball, { colors: c.bulbs, radius: .011, lift: 0, spacing: .24 }); bow(k.group, c.satin, .13, 0, .7, .1);
  },
  topiarycone(k, c) {
    pot(k, c, .26, .34);
    const cone = topiary(k, u => .3 * (1 - u) + .012, 1.25, .38, 8, .12);
    k.bulbs(cone, { colors: c.bulbs, radius: .011, spacing: .26 }); k.ball(c.metal, .045, 0, 1.7);
  },
  urn(k, c) {
    k.box({ mat: c.stone, name: 'timber' }, .42, .12, .42, 0, .06);
    k.lathe(c.stone, [[0, .12], [.15, .12], [.07, .2], [.06, .3], [.14, .36], [.26, .5], [.29, .62], [.34, .66], [.34, .69], [.27, .68], [.24, .6], [0, .58]]);
    for (let i = 0; i < 9; i++) { const a = i * .698, r = .3 + bump(i, 2) * .12; pine(k.group, new THREE.CatmullRomCurve3([V(0, .62, 0), V(Math.cos(a) * r * .6, .82, Math.sin(a) * r * .6), V(Math.cos(a) * r * 1.15, .68 + bump(i, 4) * .2, Math.sin(a) * r * 1.15)]), .085, { density: 8, snow: c.snowy, seed: i }); }
    for (let i = 0; i < 7; i++) { const a = i * 2.4, x = Math.cos(a) * .09, z = Math.sin(a) * .09; k.rod(c.wood, [x * .3, .6, z * .3], [x * 2.2, 1.15 + bump(i, 1) * .25, z * 2.2], .009); }
    instances(k.group, new THREE.SphereGeometry(.016, 12, 8), c.berry, 60, (i, o) => { const a = i * 2.4, u = .4 + bump(i, 3) * .6, r = .09 * (.3 + 1.9 * u); o.position.set(Math.cos(a) * r, .62 + u * .62, Math.sin(a) * r); });
    bow(k.group, c.satin, .15, 0, .58, .27);
  },
  windowbox(k, c) {
    for (const z of [-.12, .12]) k.box(c.wood, 1.2, .24, .025, 0, .14, z);
    for (const x of [-.6, .6]) k.box(c.wood, .025, .24, .26, x, .14, 0);
    k.box(c.wood, 1.18, .02, .22, 0, .03, 0);
    k.garland(new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => V((i / 8 - .5) * 1.16, .29 + (i % 2) * .05, .02))), { radius: .13, colors: c.bulbs, snow: c.snowy, hang: .5 });
    for (let i = 0; i < 3; i++) { bow(k.group, c.satin, .1, (i - 1) * .4, .17, .145); }
    instances(k.group, new THREE.IcosahedronGeometry(.045, 2), c.gold, 7, (i, o) => o.position.set((i / 6 - .5) * 1.02, .39 + bump(i, 2) * .04, .07));
  },
  basketpost(k, c) {
    k.rod(c.wood, [0, 0, 0], [0, 1.9, 0], .045); k.ball(c.wood.mat, .06, 0, 1.94);
    const arm = { mat: c.iron, name: 'timber' };
    for (const s of [-1, 1]) {
      k.rod(arm, [0, 1.7, 0], [s * .46, 1.78, 0], .012); k.rod(arm, [0, 1.45, 0], [s * .3, 1.75, 0], .009);
      for (let i = 0; i < 3; i++) { const a = i * 2.094; k.rod(arm, [s * .46, 1.77, 0], [s * .46 + Math.cos(a) * .17, 1.36, Math.sin(a) * .17], .004); }
      k.lathe(c.wicker, [[0, 1.14], [.08, 1.15], [.16, 1.24], [.185, 1.36], [.17, 1.36], [.14, 1.26], [0, 1.2]], s * .46);
      for (let i = 0; i < 8; i++) { const a = i * .785; pine(k.group, new THREE.CatmullRomCurve3([V(s * .46, 1.36, 0), V(s * .46 + Math.cos(a) * .16, 1.44, Math.sin(a) * .16), V(s * .46 + Math.cos(a) * .25, 1.26 - bump(i, s) * .14, Math.sin(a) * .25)]), .065, { density: 8, snow: c.snowy, seed: i }); }
      bow(k.group, c.satin, .1, s * .46, 1.35, .22);
    }
  },
  arbor(k, c) {
    const top = x => 2.05 + .42 * Math.sqrt(Math.max(0, 1 - (x / .75) ** 2)), arch = (z, foot = 0) => new THREE.CatmullRomCurve3([V(-.75, foot, z), V(-.75, 1.1, z), ...Array.from({ length: 9 }, (_, i) => { const x = Math.cos(Math.PI * (1 - i / 8)) * .75; return V(x, top(x), z); }), V(.75, 1.1, z), V(.75, foot, z)]);
    for (const z of [-.25, .25]) mesh(k.group, new THREE.TubeGeometry(arch(z), 80, .022, 10), c.iron);
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) k.rod({ mat: c.iron, name: 'timber' }, [s * .75, .3 + i * .33, -.25], [s * .75, .3 + i * .33, .25], .009);
    k.garland(arch(.27, .22), { radius: .12, colors: c.bulbs, snow: c.snowy, hang: .35 });
    bow(k.group, c.satin, .24, 0, 2.46, .42);
    if (c.snow) for (const s of [-1, 1]) drift(k.group, c.snow, .32, .42, .12, s * .75, 0, s + 4);
  },
  trellis(k, c) {
    for (let i = 0; i < 5; i++) k.box(c.wood, .035, 1.7, .025, (i - 2) * .22, .85, 0);
    for (let i = 0; i < 6; i++) k.box(c.wood, 1, .035, .02, 0, .2 + i * .28, .022);
    k.garland(new THREE.CatmullRomCurve3([V(-.4, .08, .06), V(.32, .45, .07), V(-.34, .85, .07), V(.34, 1.25, .07), V(-.1, 1.68, .06)]), { radius: .09, colors: c.bulbs, snow: c.snowy });
    if (c.snow) snowCap(k.group, c.snow, 1.02, .05, .04, 0, 1.62, .02, 2);
  },
  birdbath(k, c) {
    k.lathe(c.stone, [[0, 0], [.2, 0], [.2, .05], [.11, .09], [.075, .2], [.09, .42], [.07, .6], [.12, .68], [.3, .74], [.36, .82], [.34, .83], [.27, .78], [0, .755]]);
    mesh(k.group, new THREE.CylinderGeometry(.3, .29, .012, 48), new THREE.MeshPhysicalMaterial({ color: srgb('#b9d6e4'), roughness: .12, clearcoat: 1 }), 0, .797, 0);
    for (let i = 0; i < 12; i++) { const a = i * .5236, l = .06 + bump(i, 3) * .12; mesh(k.group, new THREE.ConeGeometry(.012, l, 8), c.ice, Math.cos(a) * .35, .81 - l / 2, Math.sin(a) * .35).rotation.x = Math.PI; }
    if (c.snow) drift(k.group, c.snow, .17, .1, .06, -.14, .05, 2).position.y += .8;
    // Rouge-gorge posé sur le bord.
    mesh(k.group, new THREE.SphereGeometry(.05, 24, 18), material('#6d5a45'), .25, .885, .12).scale.set(1, .95, 1.25);
    mesh(k.group, new THREE.SphereGeometry(.038, 20, 16), material('#d1581f'), .25, .885, .16); mesh(k.group, new THREE.SphereGeometry(.034, 20, 16), material('#6d5a45'), .25, .94, .155);
    mesh(k.group, new THREE.ConeGeometry(.007, .024, 8), material('#2b2119'), .25, .938, .197).rotation.x = Math.PI / 2; mesh(k.group, new THREE.BoxGeometry(.028, .006, .08), material('#54432f'), .25, .89, .045).rotation.x = .3;
    for (const s of [-1, 1]) { k.ball(material('#0c0a09', { roughness: .2 }), .005, .25 + s * .022, .95, .18); k.rod({ mat: material('#3a2a1c'), name: 'timber' }, [.25 + s * .014, .815, .12], [.25 + s * .014, .85, .12], .003); }
  },
  sundial(k, c) {
    k.lathe(c.stone, [[0, 0], [.22, 0], [.22, .07], [.13, .11], [.095, .3], [.1, .62], [.15, .74], [.2, .78], [.2, .82], [0, .82]]);
    k.lathe(c.metal, [[0, .82], [.17, .82], [.17, .832], [0, .834]]);
    const s = new THREE.Shape([[-.1, 0], [.11, 0], [-.1, .15]].map(p => new THREE.Vector2(...p)));
    mesh(k.group, new THREE.ExtrudeGeometry(s, { depth: .008, bevelEnabled: false }), c.metal, 0, .832, -.004);
    instances(k.group, new THREE.BoxGeometry(.026, .004, .005), c.iron, 12, (i, o) => { const a = i * .5236; o.position.set(Math.cos(a) * .145, .834, Math.sin(a) * .145); o.rotation.y = -a; });
    if (c.snow) drift(k.group, c.snow, .11, .07, .05, -.06, .09, 5).position.y += .825;
  },
  barreltable(k, c) {
    k.lathe(c.wood.mat, [[0, 0], [.24, 0], [.29, .22], [.31, .42], [.29, .62], [.24, .84], [0, .84]]);
    for (const [y, r] of [[.08, .263], [.27, .302], [.57, .302], [.76, .263]]) mesh(k.group, new THREE.CylinderGeometry(r + .004, r + .004, .04, 48, 1, true), c.iron, 0, y, 0);
    mesh(k.group, new THREE.CylinderGeometry(.42, .42, .035, 56), c.wood.mat, 0, .858, 0);
    for (const [x, z] of [[-.17, .1], [.16, .14]]) { k.lathe(k.glaze(c.hex), [[0, .876], [.036, .876], [.04, .965], [.036, .965], [.033, .885], [0, .884]], x, 0, z); mesh(k.group, new THREE.CylinderGeometry(.034, .034, .003, 28), material('#5a3017', { roughness: .35 }), x, .95, z); mesh(k.group, new THREE.TorusGeometry(.021, .006, 8, 24), k.glaze(c.hex), x + .043, .92, z); }
    k.candle(0, .876, -.12, .04, .15); if (c.snow) snowCap(k.group, c.snow, .3, .16, .04, .08, .876, -.26, 6);
  },
  weathervane(k, c) {
    const iron = { mat: c.iron, name: 'timber' }; k.lathe(c.stone, [[0, 0], [.18, 0], [.16, .12], [.06, .16], [0, .16]]); k.rod(iron, [0, .1, 0], [0, 1.62, 0], .016);
    for (const [x, z] of [[1, 0], [0, 1]]) k.rod(iron, [-.26 * x, 1.2, -.26 * z], [.26 * x, 1.2, .26 * z], .008);
    for (let i = 0; i < 4; i++) k.ball(c.metal, .026, Math.cos(i * 1.571) * .27, 1.2, Math.sin(i * 1.571) * .27);
    // Renne bondissant découpé dans la tôle, au bout d'une flèche.
    const turn = new THREE.Group(); turn.position.y = 1.62; k.group.add(turn); k.rod(iron, [-.4, .02, 0], [.42, .02, 0], .009, {}, turn);
    mesh(turn, new THREE.ConeGeometry(.04, .11, 4), c.metal, .46, .02, 0).rotation.z = -Math.PI / 2;
    const deer = new THREE.Shape([[-.26, .06], [-.17, .15], [-.16, .24], [.02, .25], [.12, .33], [.1, .44], [.13, .36], [.16, .46], [.16, .36], [.24, .34], [.25, .31], [.18, .29], [.12, .2], [.24, .15], [.29, .08], [.26, .07], [.21, .13], [.08, .16], [-.06, .16], [-.13, .11], [-.22, .04]].map(p => new THREE.Vector2(...p)));
    mesh(turn, new THREE.ExtrudeGeometry(deer, { depth: .01, bevelEnabled: true, bevelSize: .003, bevelThickness: .003, bevelSegments: 1 }), c.metal, 0, 0, -.005); k.rod(iron, [0, .02, 0], [0, .17, 0], .006, {}, turn);
    k.motions.push((time, s) => { turn.rotation.y = (s?.wind ?? 0) * .9 + .22 * Math.sin(time * .5) + .06 * Math.sin(time * 1.7); });
  },
  gate(k, c) {
    for (const s of [-1, 1]) { k.box({ mat: c.stone, name: 'timber' }, .3, 1.35, .3, s * .85, .675); k.box({ mat: c.stone, name: 'timber' }, .38, .08, .38, s * .85, 1.39); if (c.snow) snowCap(k.group, c.snow, .36, .36, .09, s * .85, 1.42, 0, s + 3); else k.ball(c.stone, .1, s * .85, 1.51); }
    for (const s of [-1, 1]) { const g = new THREE.Group(); g.position.set(s * .69, 0, 0); g.rotation.y = s * .5; k.group.add(g);
      for (let i = 0; i < 6; i++) { const x = -s * (.03 + i * .125), h = .82 + .22 * Math.sin(i / 5 * Math.PI / 2); k.box(c.wood, .075, h, .025, x, .1 + h / 2, 0, {}, g); }
      for (const y of [.28, .78]) k.box(c.wood, .68, .07, .03, -s * .34, y, -.026, {}, g); }
    k.garland(sagCurve(V(-.7, 1.28, .17), V(.7, 1.28, .17), .3), { radius: .09, colors: c.bulbs, snow: c.snowy });
  }
};

export function buildGarden(spec, context) {
  const p = spec.params, k = kit(context), snow = p.snow ? freshSnow(context) : null;
  ({ ...GARDEN, ...GARDEN_MORE })[p.item](k, {
    wood: k.wood(p.wood), hex: p.color, paint: k.paint(p.color), satin: satin(p.color), accent: satin(p.accent), bulbs: p.bulbs, lit: p.lit, snow, snowy: p.snow ? .5 : 0,
    pot: surfaceGrain(material('#a5593a', { roughness: .85 }), 'terracotta'), stone: surfaceGrain(material('#a7a39b', { roughness: .95 }), 'stone'), wicker: surfaceGrain(material('#8a6238', { roughness: .9, side: THREE.DoubleSide }), 'weave'),
    iron: k.iron(), metal: k.brass(), cream: material('#efe6d6', { roughness: .8 }), glaze: k.glaze(p.color), gold: material('#d3a548', { metalness: 1, roughness: .3 }), berry: material('#a3131d', { roughness: .25 }),
    ice: new THREE.MeshPhysicalMaterial({ color: srgb('#d4ecf8'), roughness: .1, transparent: true, opacity: .75, clearcoat: 1 })
  });
  return k.done(p.size);
}
