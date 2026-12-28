// Mobilier (élément « furniture ») : rangements, luminaires et objets de salon ; assises et tables dans
// props-seats.js. Origine au sol, face vers +Z.
import * as THREE from 'three';
import { bump, fabric, instances, material, mesh, srgb } from './props-kit.js';
import { kit } from './props-build.js';
import { SEATS, cushion } from './props-seats.js';
import { V } from './outdoor-kit.js';

export { FURNITURE } from './element-collections.js';
const BOOKS = ['#6b1f1f', '#23402f', '#2a3a5c', '#8a6a3a', '#4a2f45', '#c2b08a', '#3a3a3a', '#7d3b1e'];
const drawer = (k, wood, w, h, x, y, z) => { k.box(wood, w, h, .02, x, y, z); k.box(wood, w - .07, h - .06, .012, x, y, z + .01); for (const s of w > .5 ? [-1, 1] : [0]) k.ball(k.brass(), .014, x + s * w * .27, y, z + .03); };
function books(k, x0, x1, y, z, seed, max = .25) {
  const list = []; for (let x = x0, i = 0; x < x1 - .02; i++) { const w = .018 + .026 * bump(i, seed); if (bump(i, seed + 9) > .1 && x + w < x1) list.push([x + w / 2, w, max * (.66 + .3 * bump(i, seed + 2)), .13 + .04 * bump(i, seed + 4)]); x += w + .002; }
  instances(k.group, new THREE.BoxGeometry(1, 1, 1), material('#ffffff', { roughness: .75 }), list.length, (i, o) => { const [x, w, h, d] = list[i]; o.position.set(x, y + h / 2, z); o.scale.set(w, h, d); }, BOOKS.map((_, i) => BOOKS[(i * 3 + seed) % BOOKS.length]));
}
const shade = (k, r1, r2, h, x, y, z, hex, on) => { const m = mesh(k.group, new THREE.CylinderGeometry(r1, r2, h, 48, 1, true), material(hex, { roughness: .95, side: THREE.DoubleSide, emissive: srgb('#ffb469'), emissiveIntensity: on ? .8 : 0 }), x, y, z); m.castShadow = false; };
// Vraie lumière portée, sans ombre calculée ; éteinte si le réglage « Allumé » est coupé.
const lamp = (k, c, x, y, z, power) => { if (!c.lit) return; const l = new THREE.PointLight(0xffb873, power, 5, 2); l.position.set(x, y, z); k.group.add(l); };

const STORAGE = {
  bookshelf(k, c) { const { wood } = c, W = 1.2, H = 2; for (const s of [-1, 1]) k.box(wood, .04, H, .3, s * (W / 2 - .02), H / 2, 0); k.box(wood, W, H, .012, 0, H / 2, -.144); k.box(wood, W + .06, .05, .34, 0, H + .02, 0); k.box(wood, W, .09, .28, 0, .045, 0);
    for (let i = 0; i < 6; i++) { const y = .1 + i * .37; if (y < H) k.box(wood, W - .08, .028, .29, 0, y, 0); if (i < 5) books(k, -W / 2 + .05, i % 2 ? .12 : W / 2 - .08, y + .014, -.02, i + 3); }
    for (const [x, y] of [[.3, .484], [.35, 1.224]]) k.lathe(c.glaze, [[0, 0], [.05, .005], [.075, .07], [.06, .14], [.03, .18], [.036, .2]], x, y, 0); if (c.festive) k.garland(k.sag([-.62, H + .06, .15], [.62, H + .06, .15], .13), { radius: .07 }); },
  dresser(k, c) { const { wood } = c; k.box(wood, 1.3, .86, .46, 0, .45, 0); k.box(wood, 1.36, .035, .5, 0, .9, 0); for (const x of [-.42, 0, .42]) { drawer(k, wood, .39, .16, x, .76, .232); k.box(wood, .39, .54, .018, x, .38, .234); k.box(wood, .27, .42, .014, x, .38, .244); }
    for (const s of [-1, 1]) k.box(wood, .035, 1.05, .28, s * .62, 1.44, -.09); k.box(wood, 1.27, 1.05, .012, 0, 1.44, -.225); k.box(wood, 1.4, .055, .36, 0, 1.99, -.07);
    for (let r = 0; r < 3; r++) { const y = .925 + r * .35; if (r) k.box(wood, 1.21, .025, .26, 0, y, -.09); for (let i = 0; i < 5; i++) { const plate = k.lathe(c.glaze, [[0, 0], [.055, .002], [.105, .016], [.112, .02]], (i - 2) * .235, y + .13, -.2); plate.rotation.x = Math.PI / 2 - .16; if (r) k.lathe(c.glaze, [[0, 0], [.026, 0], [.038, .04], [.036, .07]], (i - 2) * .235 + .06, y + .013, -.02); } } },
  chest(k, c) { k.box(c.wood, 1.05, .78, .48, 0, .47, 0); k.box(c.wood, 1.12, .035, .53, 0, .875, 0); for (const x of [-1, 1]) for (const z of [-1, 1]) k.lathe(c.wood.mat, [[.02, 0], [.045, .03], [.03, .08]], x * .46, 0, z * .18); for (let i = 0; i < 3; i++) drawer(k, c.wood, .96, .22, 0, .22 + i * .245, .242); },
  nightstand(k, c) { k.box(c.wood, .44, .46, .36, 0, .35, 0); k.box(c.wood, .49, .03, .4, 0, .59, 0); drawer(k, c.wood, .38, .16, 0, .47, .182); for (const x of [-1, 1]) for (const z of [-1, 1]) k.rod(c.wood, [x * .18, 0, z * .14], [x * .18, .13, z * .14], .018); },
  trunk(k, c) { const iron = k.iron('#3a322a'); k.box(c.wood, .95, .36, .5, 0, .2, 0); const lid = mesh(k.group, new THREE.CylinderGeometry(.25, .25, .95, 40, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(Math.PI * 1.5), c.wood.mat, 0, .385, 0); lid.scale.y = .7;
    for (const x of [-.36, 0, .36]) { mesh(k.group, new THREE.BoxGeometry(.05, .37, .515), iron, x, .2, 0); const strap = mesh(k.group, new THREE.TorusGeometry(.252, .008, 6, 40, Math.PI).rotateY(Math.PI / 2), iron, x, .385, 0); strap.scale.set(3, .7, 1); } mesh(k.group, new THREE.BoxGeometry(.1, .13, .02), k.brass(), 0, .36, .26); },
  desk(k, c) { k.box(c.wood, 1.35, .04, .62, 0, .76, 0); for (const s of [-1, 1]) { k.box(c.wood, .36, .68, .54, s * .46, .4, 0); for (let i = 0; i < 3; i++) drawer(k, c.wood, .3, .19, s * .46, .18 + i * .215, .272); for (const x of [-.15, .15]) for (const z of [-.23, .23]) k.box(c.wood, .045, .065, .045, s * .46 + x, .032, z); } k.box(c.wood, .52, .1, .02, 0, .69, .25); mesh(k.group, new THREE.BoxGeometry(.6, .004, .4), material('#23402f', { roughness: .8 }), 0, .782, .04); for (let i = 0; i < 3; i++) k.box({ mat: material(BOOKS[i]), name: 'pine' }, .24 - i * .02, .035, .17, -.45, .8 + i * .036, -.1).rotation.y = i * .2; },
  clock(k, c) { const { wood } = c, brass = k.brass(); k.box(wood, .52, .5, .32, 0, .25, 0); k.box(wood, .36, .95, .24, 0, .97, 0); k.box(wood, .5, .5, .3, 0, 1.69, 0); k.box(wood, .58, .05, .36, 0, 1.96, 0); k.box(wood, .3, .1, .2, 0, 2.03, 0); mesh(k.group, new THREE.BoxGeometry(.2, .74, .01), material('#14100c'), 0, .98, .122);
    mesh(k.group, new THREE.CylinderGeometry(.18, .18, .014, 48).rotateX(Math.PI / 2), material('#f0e6cf', { roughness: .5 }), 0, 1.7, .155); mesh(k.group, new THREE.TorusGeometry(.185, .013, 12, 56), brass, 0, 1.7, .162); const ink = material('#1a1510');
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, tick = mesh(k.group, new THREE.BoxGeometry(.008, i % 3 ? .018 : .034, .003), ink, Math.sin(a) * .15, 1.7 + Math.cos(a) * .15, .164); tick.rotation.z = -a; }
    const hand = (l, w) => { const g = new THREE.Group(); g.position.set(0, 1.7, .169); mesh(g, new THREE.BoxGeometry(w, l, .003), ink, 0, l * .42, 0); k.group.add(g); return g; }, hour = hand(.09, .01), minute = hand(.14, .006);
    const swing = new THREE.Group(); swing.position.set(0, 1.34, .132); mesh(swing, new THREE.CylinderGeometry(.004, .004, .52, 8), brass, 0, -.26, 0); mesh(swing, new THREE.CylinderGeometry(.06, .06, .012, 40).rotateX(Math.PI / 2), brass, 0, -.55, 0); k.group.add(swing);
    k.motions.push(time => { swing.rotation.z = .1 * Math.sin(time * Math.PI); minute.rotation.z = -(time / 3600 + 58 / 60) * Math.PI * 2; hour.rotation.z = -(time / 43200 + 11.97 / 12) * Math.PI * 2; }); },
  floorlamp(k, c) { const b = k.brass(); k.lathe(b, [[0, 0], [.15, .004], [.15, .018], [.03, .035], [.011, .06], [.011, 1.4]]); shade(k, .14, .23, .27, 0, 1.5, 0, c.tint, c.lit); lamp(k, c, 0, 1.45, 0, 5); },
  tablelamp(k, c) { k.lathe(c.glaze, [[0, 0], [.07, .004], [.1, .07], [.085, .15], [.035, .21], [.018, .25]]); shade(k, .09, .16, .18, 0, .36, 0, c.tint, c.lit); lamp(k, c, 0, .35, 0, 3); },
  chandelier(k, c) { const iron = { mat: k.iron(), name: 'timber' }, y = 2.1; mesh(k.group, new THREE.TorusGeometry(.46, .018, 10, 72).rotateX(Math.PI / 2), iron.mat, 0, y, 0); for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, x = Math.cos(a) * .46, z = Math.sin(a) * .46; k.lathe(iron.mat, [[0, .015], [.045, .02], [.05, .032]], x, y, z); if (c.lit) k.candle(x, y + .03, z, .017, .1); if (i % 2) k.rod(iron, [x, y, z], [0, y + .55, 0], .005); }
    k.rod(iron, [0, y + .55, 0], [0, y + .9, 0], .007); for (const a of [0, 1.571]) k.rod(iron, [Math.cos(a) * .46, y, Math.sin(a) * .46], [-Math.cos(a) * .46, y, -Math.sin(a) * .46], .01); lamp(k, c, 0, y + .15, 0, 7); },
  antlerlamp(k, c) { const iron = k.iron(), y = 2.1; for (let i = 0; i < 3; i++) { const x = (i - 1) * .42; mesh(k.group, new THREE.CylinderGeometry(.005, .005, .5, 8), iron, x, y + .45, 0); k.lathe(material('#23211f', { metalness: .6, roughness: .45, side: THREE.DoubleSide }), [[.03, .22], [.05, .2], [.09, .13], [.16, .03], [.165, 0]], x, y, 0); k.ball(material('#2a1c10', { emissive: srgb('#ffb469'), emissiveIntensity: c.lit ? 3 : 0 }), .042, x, y + .05); } k.box(c.wood, 1.2, .07, .09, 0, y + .73, 0); lamp(k, c, 0, y - .05, 0, 6); },
  ladder(k, c) { for (const s of [-1, 1]) k.rod(c.wood, [s * .25, 0, .22], [s * .21, 1.8, -.2], .022); for (let i = 0; i < 5; i++) { const t = .15 + i * .18; k.rod(c.wood, [-.25 + .04 * t, 1.8 * t, .22 - .42 * t], [.25 - .04 * t, 1.8 * t, .22 - .42 * t], .014); if (i > 0 && i < 4) cushion(k.group, i % 2 ? c.cloth : c.extra, .36, .4, .05, 0, 1.8 * t - .17, .25 - .42 * t, .25).rotation.x = -.1; } },
  coatrack(k, c) { k.rod(c.wood, [0, .1, 0], [0, 1.75, 0], .024); k.ball(c.wood.mat, .04, 0, 1.78); for (let i = 0; i < 4; i++) { const a = i * 1.571 + .4, x = Math.cos(a), z = Math.sin(a); k.rod(c.wood, [0, .2, 0], [x * .27, .01, z * .27], .017); k.rod(c.wood, [0, 1.55, 0], [x * .17, 1.7, z * .17], .012); } // Écharpe drapée sur une patère et bonnet posé sur une autre.
    // Écharpe : bande de laine plissée passée sur la patère, deux pans inégaux terminés par des franges.
    const hook = V(Math.cos(.4) * .16, 1.69, Math.sin(.4) * .16), across = V(-Math.sin(.4), 0, Math.cos(.4)), out = V(Math.cos(.4), 0, Math.sin(.4)), drape = new THREE.PlaneGeometry(1, 1, 14, 70), at = drape.attributes.position;
    const pan = (u, v) => { const front = v > .42, d = front ? (v - .42) * 1.45 : (.42 - v) * 1.45, over = Math.min(1, d / .06), w = .035 + .05 * Math.min(1, d / .35);
      return hook.clone().addScaledVector(across, u * w * 2 + Math.sin(d * 5) * .008).addScaledVector(out, (front ? 1 : -1) * over * .028 + Math.cos(u * 19 + d * 2) * .011 * (1.2 - Math.min(1, d))).add(V(0, .018 - d * over - .02 * over, 0)); };
    for (let i = 0; i < at.count; i++) { const q = pan(at.getX(i), at.getY(i) + .5); at.setXYZ(i, q.x, q.y, q.z); }
    drape.computeVertexNormals(); const wool = c.cloth.clone(); wool.side = THREE.DoubleSide; mesh(k.group, drape, wool);
    for (const v of [0, 1]) for (let i = 0; i < 11; i++) { const q = pan((i - 5) / 10.5, v); mesh(k.group, new THREE.CylinderGeometry(.0035, .005, .06, 6), c.cloth, q.x, q.y - .028, q.z).rotation.z = (i % 3 - 1) * .09; }
    k.lathe(c.extra, [[0, 0], [.075, .004], [.09, .05], [.086, .1], [.062, .12], [.03, .126], [0, .126]], -.157, 1.7, -.06);
    mesh(k.group, new THREE.SphereGeometry(.026, 16, 12), c.linen, -.157, 1.83, -.06); },
  mirror(k, c) { const g = new THREE.Group(); g.rotation.x = -.09; k.group.add(g); for (const s of [-1, 1]) k.box(c.wood, .07, 1.7, .04, s * .3, .85, 0, {}, g); for (const y of [.04, 1.67]) k.box(c.wood, .62, .07, .04, 0, y, 0, {}, g); mesh(g, new THREE.PlaneGeometry(.55, 1.6), new THREE.MeshStandardMaterial({ color: 0xd8dee4, metalness: 1, roughness: .03 }), 0, .85, .004); mesh(g, new THREE.BoxGeometry(.55, 1.6, .01), c.dark, 0, .85, -.008); k.rod(c.wood, [0, 0, -.42], [0, 1.45, -.14], .018); },
  screen(k, c) { for (let i = 0; i < 4; i++) { const g = new THREE.Group(); g.position.set((i - 1.5) * .44, 0, 0); g.rotation.y = i % 2 ? .42 : -.42; k.group.add(g); for (const s of [-1, 1]) k.box(c.wood, .035, 1.7, .03, s * .22, .85, 0, {}, g); for (const y of [.12, 1.68]) k.box(c.wood, .44, .035, .03, 0, y, 0, {}, g); mesh(g, new THREE.BoxGeometry(.41, 1.53, .008), i % 2 ? c.cloth : c.linen, 0, .9, 0); } },
  stove(k, c) { const iron = k.iron('#1c1b1b'); k.box({ mat: iron, name: 'timber' }, .62, .6, .46, 0, .52, 0); k.box({ mat: iron, name: 'timber' }, .7, .035, .54, 0, .84, 0); for (const x of [-1, 1]) for (const z of [-1, 1]) k.rod({ mat: iron, name: 'timber' }, [x * .27, 0, z * .19], [x * .25, .22, z * .17], .022); mesh(k.group, new THREE.CylinderGeometry(.075, .075, 1.7, 32), iron, 0, 1.7, -.08); mesh(k.group, new THREE.TorusGeometry(.078, .009, 8, 36).rotateX(Math.PI / 2), k.brass(), 0, 1.5, -.08);
    mesh(k.group, new THREE.BoxGeometry(.44, .36, .02), iron, 0, .56, .235); const glow = mesh(k.group, new THREE.BoxGeometry(.36, .27, .01), material('#120804', { emissive: srgb('#ff7a24'), emissiveIntensity: c.lit ? 1.5 : 0 }), 0, .57, .243); k.rod({ mat: k.brass(), name: 'timber' }, [.2, .5, .27], [.2, .64, .27], .008);
    if (c.lit) { for (let i = 0; i < 2; i++) k.rod({ mat: material('#150c07', { roughness: 1 }), name: 'timber' }, [-.13, .47 + i * .04, .252], [.13, .46 + i * .05, .254], .022); k.motions.push(time => { glow.material.emissiveIntensity = 1.35 + .28 * Math.sin(time * 6.1) + .2 * Math.sin(time * 13.7 + 1); }); lamp(k, c, 0, .55, .5, 4); } }
};

export function buildFurniture(spec, context) {
  const p = spec.params, k = kit(context), make = { ...SEATS, ...STORAGE }[p.item];
  const covers = { knit: hex => fabric(hex, 'knit', [5, 5]), linen: hex => fabric(hex, 'weave', [7, 7]), velvet: hex => fabric(hex, 'weave', [14, 14], { sheen: 1, sheenRoughness: .35, roughness: .8 }),
    leather: hex => new THREE.MeshPhysicalMaterial({ color: srgb(hex), roughness: .42, clearcoat: .25, clearcoatRoughness: .5 }) };
  const cover = covers[p.fabric] ?? covers.linen;
  make(k, { wood: k.wood(p.wood), cloth: cover(p.color), extra: p.fabric === 'leather' ? covers.leather(p.accent) : covers.knit(p.accent), linen: covers.linen('#ece5d8'), glaze: k.glaze(p.accent), dark: material('#1c140e', { roughness: 1 }), tint: '#f2e4c8', lit: p.lit, festive: p.festive });
  return k.done(p.size);
}
