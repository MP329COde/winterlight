// Jardin d'hiver, seconde moitié : abris, jeux de neige et objets que le vent anime.
import * as THREE from 'three';
import { bump, fabric, instances, material, mesh, paintTexture } from './props-kit.js';
import { bow, drift, sagCurve, signTexture, snowCap, stoneGeometry, V } from './outdoor-kit.js';

const P = (x, y) => new THREE.Vector2(x, y);
// Toit à deux pans : planches, puis neige épaisse posée dessus.
function roof(k, c, w, d, y, rise, over = .1, x = 0, z = 0) {
  const run = w / 2 + over, slope = Math.atan2(rise, w / 2), length = run / Math.cos(slope);
  for (const s of [-1, 1]) {
    const g = new THREE.Group(); g.position.set(x, y + rise, z); g.rotation.z = -s * slope; k.group.add(g);
    k.box(c.wood, length, .035, d + over * 2, s * length / 2, 0, 0, {}, g);
    if (c.snow) snowCap(g, c.snow, length * .97, d + over * 1.9, .09, s * length / 2, .018, 0, s + 3);
  }
}
// Petite silhouette drapée (santon) : robe, manteau, tête.
function santon(k, x, z, h, robe, cloak, skin = '#d9a882', turn = 0) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = turn; k.group.add(g);
  k.lathe(material(robe, { roughness: .9 }), [[0, 0], [h * .21, 0], [h * .19, h * .2], [h * .13, h * .55], [h * .12, h * .72], [h * .05, h * .79], [0, h * .8]], 0, 0, 0, g);
  const coat = new THREE.LatheGeometry([P(h * .235, 0), P(h * .21, h * .25), P(h * .155, h * .6), P(h * .13, h * .78), P(h * .1, h * .93), P(h * .03, h * 1.02)], 36, Math.PI * .2, Math.PI * 1.6);
  mesh(g, coat, material(cloak, { roughness: .9, side: THREE.DoubleSide })); mesh(g, new THREE.SphereGeometry(h * .085, 24, 18), material(skin, { roughness: .6 }), 0, h * .88, h * .02);
  for (const s of [-1, 1]) k.rod({ mat: g.children[0].material, name: 'timber' }, [s * h * .12, h * .68, h * .03], [s * h * .02, h * .56, h * .15], h * .035, {}, g);
  return g;
}

export const GARDEN_MORE = {
  nativity(k, c) {
    k.box(c.wood, 1.5, .05, .8, 0, .025, 0);
    for (const x of [-.7, .7]) for (const z of [-.34, .34]) k.box(c.wood, .06, .95, .06, x, .5, z);
    for (let i = 0; i < 6; i++) k.box(c.wood, 1.4, .14, .02, 0, .13 + i * .15, -.36);
    roof(k, c, 1.4, .72, .97, .38, .14);
    const straw = material('#d3a94f', { roughness: 1 });
    instances(k.group, new THREE.CylinderGeometry(.003, .003, .16, 5), straw, 420, (i, o) => { o.position.set((bump(i, 1) - .5) * 1.34, .058 + bump(i, 5) * .018, (bump(i, 2) - .5) * .66); o.rotation.set(Math.PI / 2 + (bump(i, 3) - .5) * .4, 0, bump(i, 4) * 6.3); });
    for (const [x, turn] of [[-.27, .5], [.27, -.5]]) { const g = x < 0 ? santon(k, x, 0, .56, '#e9e2d2', '#33548c', undefined, turn) : santon(k, x, 0, .62, '#7a5a3a', '#5c3a24', '#c99870', turn); g.position.y = .05; }
    for (const s of [-1, 1]) { k.strut(c.wood, [s * .09, .06, .1], [-s * .05, .2, .1], .018, .018); k.strut(c.wood, [s * .09, .06, -.06], [-s * .05, .2, -.06], .018, .018); }
    k.box(c.wood, .14, .014, .24, 0, .17, .02); instances(k.group, new THREE.CylinderGeometry(.003, .003, .1, 5), straw, 90, (i, o) => { o.position.set((bump(i, 1) - .5) * .14, .19 + bump(i, 3) * .02, .02 + (bump(i, 2) - .5) * .22); o.rotation.set(1.57, 0, bump(i, 4) * 6.3); });
    mesh(k.group, new THREE.CapsuleGeometry(.032, .09, 8, 18), material('#f4efe4', { roughness: .95 }), 0, .225, .01).rotation.x = Math.PI / 2; k.ball(material('#e3b492'), .028, 0, .235, .09);
    const star = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? .05 : .12, a = i * .6283 + 1.571; star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } star.closePath();
    mesh(k.group, new THREE.ExtrudeGeometry(star, { depth: .02, bevelSize: .008, bevelThickness: .008, bevelSegments: 2 }), material('#d3a548', { metalness: .6, roughness: .3, emissive: new THREE.Color('#ffb648'), emissiveIntensity: c.lit ? 1.4 : 0 }), 0, 1.5, .5);
    k.bulbs(new THREE.CatmullRomCurve3([V(-.82, .95, .5), V(-.4, 1.18, .5), V(0, 1.37, .5), V(.4, 1.18, .5), V(.82, .95, .5)]), { colors: c.bulbs, radius: .013, spacing: .13 });
  },
  igloo(k, c) {
    // Blocs de neige en assises, avec une ouverture et un tunnel d'entrée.
    const block = stoneGeometry(3, 'snow', .2), snow = c.snow ?? material('#e8eef6', { roughness: .9 }), R = 1.05, rows = 8, spots = [];
    mesh(k.group, new THREE.SphereGeometry(R * .95, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), snow);
    for (let r = 0; r < rows; r++) { const lat = (r + .5) / rows * Math.PI / 2, ring = Math.cos(lat) * R, n = Math.max(3, Math.round(ring * 6.283 / .36)); for (let i = 0; i < n; i++) { const a = (i + (r % 2) * .5) / n * 6.283; if (Math.sin(a) > 0 && Math.abs(Math.cos(a) * ring) < .5 && Math.sin(lat) * R < .62) continue; spots.push([a, lat, ring, ring * 6.283 / n]); } }
    block.computeBoundingBox(); const size = block.boundingBox.getSize(V(0, 0));
    instances(k.group, block, snow, spots.length, (i, o) => { const [a, lat, ring, w] = spots[i]; o.position.set(Math.cos(a) * ring, Math.sin(lat) * R, Math.sin(a) * ring); o.rotation.set(0, -a + Math.PI / 2, 0); o.rotateX(-lat); o.scale.set(w * .97 / size.x, R * 1.571 / rows * .97 / size.y, .2 / size.z); });
    // Tunnel creux : arceau de neige, parois et sol éclairés du fond vers l'entrée, lueur au bout.
    const rim = new THREE.Shape(); rim.moveTo(.42, 0); rim.lineTo(.42, .12); rim.absarc(0, .12, .42, 0, Math.PI); rim.lineTo(-.42, 0); rim.lineTo(-.29, 0); rim.lineTo(-.29, .12); rim.absarc(0, .12, .29, Math.PI, 0, true); rim.lineTo(.29, 0); rim.closePath();
    mesh(k.group, new THREE.ExtrudeGeometry(rim, { depth: .6, bevelEnabled: true, bevelSize: .025, bevelThickness: .03, bevelSegments: 4, curveSegments: 28 }), snow, 0, 0, .85);
    const inside = (sample, side = THREE.FrontSide, color = 0x5a6880) => new THREE.MeshStandardMaterial({ color, roughness: 1, side, emissive: 0xffffff, emissiveMap: paintTexture(64, 64, sample), emissiveIntensity: c.lit ? .75 : 0 });
    const warm = (b, joint = 1) => [Math.min(255, 250 * b * joint), Math.min(255, 158 * b * joint), Math.min(255, 78 * b * joint), 255].map(Math.round);
    // Joints des blocs, au fond comme le long du passage.
    const seam = (u, v) => { const row = Math.floor(v * 5), x = u * 4 + (row % 2) * .5; return .88 + .12 * Math.min(1, Math.min(x % 1, 1 - x % 1) * 9) * Math.min(1, Math.min(v * 5 % 1, 1 - v * 5 % 1) * 8); };
    const glow = mesh(k.group, new THREE.PlaneGeometry(.64, .46), inside((u, v) => warm(.18 + .82 * Math.exp(-(((u - .5) / .3) ** 2) - (((v - .22) / .42) ** 2)), seam(u, v))), 0, .2, 1.01);
    const liner = mesh(k.group, new THREE.CylinderGeometry(.261, .261, .44, 28, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2), inside((u, v) => warm(.05 + .5 * (1 - v) ** 2, seam(u * 1.5 % 1, v * .6)), THREE.BackSide), 0, .12, 1.23);
    const floor = mesh(k.group, new THREE.PlaneGeometry(.54, .5).rotateX(-Math.PI / 2), inside((u, v) => warm(.04 + .6 * v * v * (1 - Math.abs(u - .5))), THREE.FrontSide, 0xdde6f2), 0, .05, 1.25);
    for (const part of [glow, liner, floor]) part.castShadow = false;
    for (const [x, z] of [[-.95, .75], [.95, .7], [0, -1.05]]) drift(k.group, snow, .6, .4, .18, x, z, x + 5);
  },
  snowfort(k, c) {
    const snow = c.snow ?? material('#e8eef6', { roughness: .9 }), brick = stoneGeometry(5, 'snow', .22); brick.computeBoundingBox(); const size = brick.boundingBox.getSize(V(0, 0)), cells = [];
    for (let r = 0; r < 4; r++) for (let i = 0; i < 9; i++) { if (r === 3 && i % 2) continue; const u = (i + (r % 2) * .5 - 4.2) / 4.5; if (Math.abs(u) > 1) continue; cells.push([u * 1.15, r * .2 + .1]); }
    instances(k.group, brick, snow, cells.length, (i, o) => { const [a, y] = cells[i]; o.position.set(Math.sin(a) * 1.3, y, Math.cos(a) * 1.3 - 1.1); o.rotation.y = a + (bump(i, 2) - .5) * .06; o.scale.set(.32 / size.x, .205 / size.y, .26 / size.z); });
    const balls = [[0, 0], [.17, 0], [.34, 0], [.085, .15], [.255, .15], [.17, .3], [.085, .05, .13], [.255, .05, .13], [.17, .1, .19]];
    instances(k.group, new THREE.IcosahedronGeometry(.085, 3), snow, balls.length, (i, o) => { const [x, y, z = 0] = balls[i]; o.position.set(x - .95, y * .95 + .08, z + .55); });
    k.rod(c.wood, [.95, .5, -.45], [.95, 1.6, -.45], .016);
    const flag = new THREE.PlaneGeometry(.5, .3, 18, 6).translate(.25, 0, 0), base = flag.attributes.position.array.slice(), cloth = mesh(k.group, flag, new THREE.MeshStandardMaterial({ color: c.satin.color, roughness: .8, side: THREE.DoubleSide }), .96, 1.42, -.45);
    k.motions.push((time, s) => { const p = cloth.geometry.attributes.position, w = .35 + Math.abs(s?.wind ?? 0); for (let i = 0; i < p.count; i++) { const x = base[i * 3]; p.setZ(i, Math.sin(x * 11 - time * (3 + w * 3)) * x * .16 * w); p.setY(i, base[i * 3 + 1] - x * x * .35 * Math.max(0, 1 - w)); } p.needsUpdate = true; });
    drift(k.group, snow, 1.35, .35, .12, 0, .22, 4);
  },
  kennel(k, c) {
    const paint = c.paint; for (const z of [-.45, .45]) { const s = new THREE.Shape([P(-.4, 0), P(.4, 0), P(.4, .55), P(0, .9), P(-.4, .55)]); if (z > 0) { const door = new THREE.Path(); door.moveTo(-.17, .05); door.lineTo(-.17, .36); door.absarc(0, .36, .17, Math.PI, 0, true); door.lineTo(.17, .05); door.closePath(); s.holes.push(door); } mesh(k.group, new THREE.ExtrudeGeometry(s, { depth: .025, bevelEnabled: false }), paint.mat, 0, .05, z - .012); }
    for (const x of [-.4, .4]) k.box(paint, .025, .55, .9, x, .325, 0); k.box(c.wood, .84, .05, .94, 0, .025, 0); mesh(k.group, new THREE.BoxGeometry(.76, .5, .02), material('#120d0a', { roughness: 1 }), 0, .32, -.3);
    roof(k, c, .8, .9, .6, .35, .11); const plate = signTexture('MÉDOR', { aspect: 3.4 }); mesh(k.group, new THREE.PlaneGeometry(.32, .094), new THREE.MeshStandardMaterial({ map: plate, roughness: .7 }), 0, .67, .482);
    k.garland(new THREE.CatmullRomCurve3([V(-.5, .6, .57), V(-.25, .8, .58), V(0, 1, .58), V(.25, .8, .58), V(.5, .6, .57)]), { radius: .06, colors: c.bulbs, snow: c.snowy });
    k.lathe(k.glaze('#c9c2b4'), [[0, 0], [.11, 0], [.12, .06], [.105, .06], [.09, .02], [0, .02]], .6, 0, .5);
  },
  woodshed(k, c) {
    for (const [x, z, h] of [[-.95, .3, 1.55], [.95, .3, 1.55], [-.95, -.3, 1.3], [.95, -.3, 1.3]]) k.box(c.wood, .08, h, .08, x, h / 2, z);
    for (let i = 0; i < 7; i++) k.box(c.wood, 1.86, .13, .02, 0, .16 + i * .17, -.33); k.box(c.wood, 1.9, .05, .64, 0, .1, 0);
    const g = new THREE.Group(); g.position.set(0, 1.46, 0); g.rotation.x = .37; k.group.add(g); k.box(c.wood, 2.2, .04, 1.02, 0, 0, 0, {}, g); if (c.snow) snowCap(g, c.snow, 2.16, .98, .12, 0, .02, 0, 4);
    const spots = []; for (let r = 0; r < 8; r++) for (let i = 0; i < 13 - (r % 2); i++) spots.push([(i - 6 + (r % 2) * .5) * .135, .19 + r * .118]);
    const bark = material('#5b4636', { roughness: 1 }), cut = material('#c79f6d', { roughness: .85 }), each = lift => (i, o) => { const [x, y] = spots[i], s = .72 + bump(i, 3) * .4; o.position.set(x, y, bump(i, 5) * .05 + lift); o.rotation.set(Math.PI / 2, bump(i, 7) * 6.3, 0); o.scale.set(s, 1, s); };
    instances(k.group, new THREE.CylinderGeometry(.064, .066, .5, 11), bark, spots.length, each(0)); instances(k.group, new THREE.CylinderGeometry(.056, .056, .006, 14), cut, spots.length, each(.251));
    k.rod(c.wood, [1.12, 0, .42], [.99, .95, .36], .017); k.box({ mat: c.iron, name: 'timber' }, .16, .09, .025, 1.03, .94, .36);
  },
  sentry(k, c) {
    const paint = c.paint, w = .82; for (const x of [-w / 2, w / 2]) k.box(paint, .04, 2, .7, x, 1, 0); k.box(paint, w, 2, .04, 0, 1, -.35); k.box(c.wood, .95, .08, .85, 0, .04, 0);
    const s = new THREE.Shape([P(-.43, 1.45), P(.43, 1.45), P(.43, 2.02), P(-.43, 2.02)]), hole = new THREE.Path(); hole.moveTo(-.31, 1.452); hole.lineTo(.31, 1.452); hole.absarc(0, 1.52, .31, 0, Math.PI, false); hole.closePath(); s.holes.push(hole);
    mesh(k.group, new THREE.ExtrudeGeometry(s, { depth: .04, bevelEnabled: false }), paint.mat, 0, 0, .32);
    mesh(k.group, new THREE.ConeGeometry(.68, .5, 4).rotateY(Math.PI / 4), c.wood.mat, 0, 2.27, 0); if (c.snow) mesh(k.group, new THREE.ConeGeometry(.6, .46, 4, 6).rotateY(Math.PI / 4), c.snow, 0, 2.35, 0); k.ball(c.metal, .06, 0, 2.6);
    // Petit soldat de bois au garde-à-vous.
    const red = material(c.hex, { roughness: .45 }), black = material('#161412', { roughness: .4 }), skin = material('#e0ae88', { roughness: .5 }), white = material('#efe9dc', { roughness: .6 });
    for (const x of [-.075, .075]) k.lathe(white, [[0, .1], [.062, .1], [.066, .62], [0, .62]], x); for (const x of [-.075, .075]) k.lathe(black, [[0, .08], [.07, .08], [.066, .32], [0, .32]], x);
    k.lathe(red, [[0, .6], [.17, .6], [.145, .74], [.18, 1.02], [.12, 1.1], [0, 1.12]]); k.lathe(c.metal, [[.152, .72], [.158, .75], [.152, .78]]); k.ball(skin, .1, 0, 1.2); k.lathe(black, [[0, 1.24], [.115, 1.24], [.13, 1.36], [.12, 1.5], [.07, 1.56], [0, 1.57]]);
    for (const x of [-1, 1]) { k.rod({ mat: red, name: 'timber' }, [x * .19, 1.02, 0], [x * .21, .66, .03], .042); k.ball(white, .043, x * .21, .62, .03); k.ball(black, .011, x * .035, 1.21, .094); mesh(k.group, new THREE.CylinderGeometry(.05, .035, .02, 20), c.metal, x * .17, 1.07, 0); }
    instances(k.group, new THREE.SphereGeometry(.013, 12, 8), c.metal, 8, (i, o) => o.position.set(i % 2 ? .05 : -.05, .82 + Math.floor(i / 2) * .065, .165)); k.ball(skin, .016, 0, 1.19, .1);
  },
  teepee(k, c) {
    const canvas = fabric('#e9dfca', 'weave', [10, 10], { side: THREE.DoubleSide }); mesh(k.group, new THREE.CylinderGeometry(.1, .85, 1.7, 48, 12, true, .42, Math.PI * 2 - .84), canvas, 0, .85, 0);
    for (let i = 0; i < 6; i++) { const a = i * 1.047 + .52; k.rod(c.wood, [Math.sin(a) * .88, 0, Math.cos(a) * .88], [-Math.sin(a) * .16, 2.05, -Math.cos(a) * .16], .02); }
    const rug = fabric(c.hex, 'knit', [6, 6]); k.lathe(rug, [[0, .05], [.62, .05], [.7, .025], [.68, 0], [0, 0]]); for (const [x, z, hex] of [[-.28, -.2, c.hex], [.2, -.3, '#efe6d6'], [.02, -.05, '#50674f']]) { const q = mesh(k.group, new THREE.SphereGeometry(.2, 28, 20), fabric(hex, 'knit', [4, 4]), x, .2, z); q.scale.set(1, .75, .42); q.rotation.x = -.5; }
    k.bulbs(new THREE.CatmullRomCurve3(Array.from({ length: 15 }, (_, i) => { const u = i / 14, a = .5 + u * 5.28, r = .75 - .03 * Math.sin(u * 25); return V(Math.sin(a) * r * .87, .52 + .06 * Math.cos(u * 25), Math.cos(a) * r * .87); })), { colors: c.bulbs, radius: .012, spacing: .14 }); bow(k.group, c.satin, .15, 0, 1.62, .15);
  }
};
import { GARDEN_LAST } from './props-garden-last.js';
Object.assign(GARDEN_MORE, GARDEN_LAST);
