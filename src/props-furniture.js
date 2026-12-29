// Mobilier (élément « furniture ») : rangements, luminaires et objets de salon ; assises et tables dans
// props-seats.js. Origine au sol, face vers +Z.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { carcase, domedLid, drawer, knob, moulded, raised, turnedFoot } from './props-joinery.js';
import { PBR, dyedMaterial } from './pbr-assets.js';
import { bump, fabric, instances, material, mesh, srgb } from './props-kit.js';
import { WOODS, kit } from './props-build.js';
import { antlerlamp, ladder, mirror, screen, stove } from './props-hearth.js';
import { SEATS, cushion } from './props-seats.js';
import { faceUv, patina } from './props-upholstery.js';
import { setWear } from './wear.js';
import { LEATHER } from './material-recipes.js';
import { V } from './outdoor-kit.js';

export { FURNITURE } from './element-collections.js';
const LEATHER_MEAN = .54; // réflectance moyenne (linéaire) de la recette
const BOOKS = ['#6b1f1f', '#23402f', '#2a3a5c', '#8a6a3a', '#4a2f45', '#c2b08a', '#3a3a3a', '#7d3b1e'];
function books(k, x0, x1, y, z, seed, max = .25) {
  const list = []; for (let x = x0, i = 0; x < x1 - .02; i++) { const w = .018 + .026 * bump(i, seed); if (bump(i, seed + 9) > .1 && x + w < x1) list.push([x + w / 2, w, max * (.66 + .3 * bump(i, seed + 2)), .13 + .04 * bump(i, seed + 4)]); x += w + .002; }
  instances(k.group, new THREE.BoxGeometry(1, 1, 1), material('#ffffff', { roughness: .75 }), list.length, (i, o) => { const [x, w, h, d] = list[i]; o.position.set(x, y + h / 2, z); o.scale.set(w, h, d); }, BOOKS.map((_, i) => BOOKS[(i * 3 + seed) % BOOKS.length]));
}
const shade = (k, r1, r2, h, x, y, z, hex, on) => { const m = mesh(k.group, new THREE.CylinderGeometry(r1, r2, h, 48, 1, true), material(hex, { roughness: .95, side: THREE.DoubleSide, emissive: srgb('#ffb469'), emissiveIntensity: on ? .8 : 0 }), x, y, z); m.castShadow = false; };
// Vraie lumière portée, sans ombre calculée ; éteinte si le réglage « Allumé » est coupé.
const lamp = (k, c, x, y, z, power) => { if (!c.lit) return; const l = new THREE.PointLight(0xffb873, power, 5, 2); l.position.set(x, y, z); k.group.add(l); };

const STORAGE = {
  bookshelf(k, c) { const { wood } = c, W = 1.2, H = 2; for (const s of [-1, 1]) k.box(wood, .04, H, .3, s * (W / 2 - .02), H / 2, 0); k.box(wood, W, H, .012, 0, H / 2, -.144); moulded(k, wood, W + .1, .36, H + .045, .034); k.box(wood, W + .04, .09, .31, 0, .045, .005); k.box(wood, W + .05, .022, .32, 0, .1, .008, { bevel: .008 }); for (const s of [-1, 1]) k.box(wood, .022, H - .14, .014, s * (W / 2 - .02), H / 2 + .02, .152, { bevel: .006 });
    for (let i = 0; i < 6; i++) { const y = .1 + i * .37; if (y < H) k.box(wood, W - .08, .028, .29, 0, y, 0); if (i < 5) books(k, -W / 2 + .05, i % 2 ? .12 : W / 2 - .08, y + .014, -.02, i + 3); }
    for (const [x, y] of [[.3, .484], [.35, 1.224]]) k.lathe(c.glaze, [[0, 0], [.05, .005], [.075, .07], [.06, .14], [.03, .18], [.036, .2]], x, y, 0); if (c.festive) k.garland(k.sag([-.62, H + .06, .15], [.62, H + .06, .15], .13), { radius: .07 }); },
  dresser(k, c) { const { wood } = c; carcase(k, wood, 1.3, .46, .12, .92);
    for (const x of [-.4, 0, .4]) { drawer(k, wood, .37, .15, x, .74, .222); raised(k, wood, .37, .46, x, .39, .222); knob(k, x + (x > 0 ? -.11 : .11), .42, .232, .012); }
    for (const s of [-1, 1]) k.box(wood, .045, 1.05, .28, s * .62, 1.445, -.09); k.box(wood, 1.24, 1.05, .012, 0, 1.445, -.225); for (let i = -5; i <= 5; i++) k.box(wood, .008, 1.03, .006, i * .11, 1.445, -.216); moulded(k, wood, 1.42, .38, 2.04, .036, -.07);
    for (let r = 0; r < 3; r++) { const y = .925 + r * .35; if (r) { k.box(wood, 1.2, .025, .26, 0, y, -.09); k.box(wood, 1.2, .018, .012, 0, y + .06, .035); } for (let i = 0; i < 5; i++) { const plate = k.lathe(c.glaze, [[0, 0], [.055, .002], [.105, .016], [.112, .02]], (i - 2) * .235, y + .13, -.2); plate.rotation.x = Math.PI / 2 - .16; if (r) k.lathe(c.glaze, [[0, 0], [.026, 0], [.038, .04], [.036, .07]], (i - 2) * .235 + .06, y + .013, -.02); } } },
  chest(k, c) { carcase(k, c.wood, 1.05, .48, .12, .92); for (let i = 0; i < 3; i++) drawer(k, c.wood, .93, .215, 0, .26 + i * .235, .232); },
  nightstand(k, c) { carcase(k, c.wood, .46, .36, .16, .62, { foot: .026 }); drawer(k, c.wood, .36, .13, 0, .47, .172); raised(k, c.wood, .36, .2, 0, .28, .172, .032); knob(k, .1, .28, .18, .01); },
  trunk(k, c) { const iron = k.iron('#3a322a'), brass = k.brass(); for (let i = 0; i < 5; i++) for (const z of [-.247, .247]) k.box(c.wood, .95, .068, .014, 0, .06 + i * .07, z, { bevel: .005 });
    k.box(c.wood, .93, .34, .485, 0, .2, 0); k.box(c.wood, .99, .035, .53, 0, .022, 0);
    domedLid(k, c.wood, .95, .5, .17, .37);
    for (const x of [-.36, 0, .36]) { for (const z of [-.257, .257]) mesh(k.group, new THREE.BoxGeometry(.055, .37, .008), iron, x, .2, z); const strap = mesh(k.group, new THREE.TorusGeometry(.257, .007, 8, 56, Math.PI).rotateY(Math.PI / 2), iron, x, .37, 0); strap.scale.set(4, .7, 1);
      for (let i = 0; i < 5; i++) k.ball(brass, .008, x, .06 + i * .07, .263); }
    for (const x of [-.47, .47]) for (const z of [-.247, .247]) mesh(k.group, new THREE.BoxGeometry(.04, .37, .04), iron, x, .2, z);
    mesh(k.group, new THREE.BoxGeometry(.1, .13, .02), brass, 0, .36, .27); for (const x of [-.487, .487]) mesh(k.group, new THREE.TorusGeometry(.045, .008, 8, 32).rotateY(Math.PI / 2), iron, x, .24, 0); },
  desk(k, c) { moulded(k, c.wood, 1.42, .66, .78); for (const s of [-1, 1]) { const x = s * .46; k.box(c.wood, .36, .6, .54, x, .4, -.01); for (let i = 0; i < 3; i++) drawer(k, c.wood, .31, .175, x, .2 + i * .19, .27);
      for (const dx of [-.15, .15]) for (const z of [-.23, .22]) turnedFoot(k, c.wood, x + dx, z, .1, .026); }
    drawer(k, c.wood, .5, .1, 0, .665, .27); k.box(c.wood, .56, .4, .014, 0, .45, -.27); mesh(k.group, new THREE.BoxGeometry(.6, .004, .4), material('#23402f', { roughness: .55 }), 0, .782, .04); for (let i = 0; i < 3; i++) k.box({ mat: material(BOOKS[i]), name: 'pine' }, .24 - i * .02, .035, .17, -.45, .8 + i * .036, -.1).rotation.y = i * .2; },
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
  antlerlamp: (k, c) => antlerlamp(k, c, lamp),
  ladder,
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
  mirror,
  screen,
  stove: (k, c) => stove(k, c, lamp)
};

// Cuir : la recette grainée, à sa taille réelle. Sans bibliothèque de textures (tests Node), un aplat.
function leather(context, hex) {
  // 512 px au plus : au-delà le grain ne s'affine plus et le calcul quadruple.
  const set = context.textures?.pbr('leather', { size: Math.min(512, context.textures.size) });
  const material = new THREE.MeshPhysicalMaterial({ ...set, color: srgb(hex), roughness: set ? 1 : .42, clearcoat: .3, clearcoatRoughness: .32 });
  // La recette est grise, de clarté moyenne connue : on la compense pour garder la couleur choisie.
  material.userData.wet = 'leather';
  if (set) { material.color.multiplyScalar(1 / LEATHER_MEAN); material.userData.uvMetres = LEATHER.size; material.vertexColors = true; }
  return material;
}

// Étoffes d'ameublement : matière de la bibliothèque à sa taille réelle, avec le reflet rasant du tissu.
// size : largeur d'une répétition (m) ; mean : clarté moyenne (linéaire) du motif gris, compensée.
const CLOTHS = {
  velvet: { kind: 'velour', size: .45, mean: .44, sheen: 1, sheenRoughness: .3, normal: 2 },
  linen: { kind: 'fabric', size: .22, mean: .49, sheen: .35, sheenRoughness: .7, normal: 2.6, options: { tone: [1, 1, 1] } },
  knit: { kind: 'knit', size: .2, mean: .475, sheen: .5, sheenRoughness: .6, normal: 1.3 }
};
function cloth(context, name, hex) {
  const { kind, size, mean, sheen, sheenRoughness, normal, options } = CLOTHS[name];
  const set = context.textures?.pbr(kind, { ...options, size: Math.min(512, context.textures.size) });
  if (!set) return null;
  const material = new THREE.MeshPhysicalMaterial({ ...set, color: srgb(hex), roughness: 1, sheen, sheenRoughness,
    sheenColor: srgb(hex).lerp(new THREE.Color(1, 1, 1), name === 'velvet' ? .18 : .1), normalScale: new THREE.Vector2(normal, normal), vertexColors: true });
  material.color.multiplyScalar(1 / mean);
  material.userData.uvMetres = size; material.userData.wet = 'absorbent';
  return material;
}

// Bois d'ébénisterie : placage à fil fin teinté. La photo de vieille poutre fissurée reste au bois « vieilli ».
function cabinetWood(context, finish) {
  const [name, hex] = WOODS[finish] ?? WOODS.oak, fine = finish === 'aged' || !PBR.veneer ? name : 'veneer';
  const mat = dyedMaterial(context, fine, hex, { roughness: .85, normal: .7 });
  mat.userData.wet = 'wood';
  return { mat, name: fine };
}

// Cuisine et salle de bains : émail blanc, inox et plan de travail de bois.
const white = () => material('#eef0ee', { roughness: .18, metalness: .05 });
const steel = () => material('#b9bfc4', { roughness: .3, metalness: .85 });
const block = (k, mat, w, h, d, x, y, z = 0) => mesh(k.group, new RoundedBoxGeometry(w, h, d, 2, Math.min(.012, Math.min(w, h, d) * .3)), mat, x, y, z);
const disc = (k, mat, r, h, x, y, z) => mesh(k.group, new THREE.CylinderGeometry(r, r, h, 32), mat, x, y, z);
const tap = (k, x, y, z) => { const s = steel(); disc(k, s, .018, .24, x, y + .12, z); block(k, s, .03, .03, .16, x, y + .24, z + .07); };
const doors = (k, c, count, width, x0, y, z, h) => { for (let i = 0; i < count; i++) { const x = x0 + (i + .5) * width / count; raised(k, c.wood, width / count - .06, h, x, y, z, .03); knob(k, x + width / count / 2 - .09, y + h * .25, z + .03, .012); } };
const ROOMS = {
  kitchencounter(k, c) { const w = 2.1; carcase(k, c.wood, w, .6, .1, .86); doors(k, c, 4, w, -w / 2, .48, .3, .66); block(k, material('#4a3424', { roughness: .45 }), w + .04, .05, .66, 0, .9); block(k, steel(), .5, .02, .38, -.45, .93, 0); block(k, material('#20262b', { metalness: .7, roughness: .3 }), .4, .02, .28, -.45, .935, 0); tap(k, -.45, .92, -.2);
    block(k, c.wood.mat, w, .62, .34, 0, 1.78, -.13); doors(k, c, 4, w, -w / 2, 1.78, .045, .54); },
  cooker(k) { const body = white(), dark = material('#15181b', { roughness: .2, metalness: .5 }); block(k, body, .7, .86, .62, 0, .43); block(k, dark, .54, .4, .02, 0, .36, .315); block(k, steel(), .52, .025, .03, 0, .62, .34); block(k, dark, .7, .02, .62, 0, .87);
    for (const x of [-.18, .18]) for (const z of [-.15, .15]) disc(k, steel(), .09, .012, x, .885, z); for (let i = 0; i < 4; i++) disc(k, dark, .025, .03, -.2 + i * .133, .75, .32).rotation.x = Math.PI / 2; block(k, body, .72, .14, .04, 0, .95, -.29); block(k, steel(), .76, .12, .5, 0, 1.7, -.05); block(k, steel(), .26, .5, .24, 0, 2.0, -.18); },
  fridge(k) { const body = white(), s = steel(); block(k, body, .72, 1.85, .66, 0, .925); block(k, material('#8f959a'), .72, .012, .01, 0, 1.2, .336); for (const [y, h] of [[1.5, .34], [.85, .5]]) block(k, s, .025, h, .03, .28, y, .35); },
  bathtub(k) { const w = white(); for (const z of [-.37, .37]) block(k, w, 1.7, .42, .07, 0, .36, z); for (const x of [-.82, .82]) block(k, w, .07, .42, .68, x, .36); block(k, w, 1.64, .05, .7, 0, .17); block(k, material('#9fd0de', { roughness: .05, metalness: .2 }), 1.58, .02, .66, 0, .46);
    for (const x of [-.72, .72]) for (const z of [-.3, .3]) disc(k, steel(), .035, .15, x, .075, z); tap(k, -.7, .52, -.34); },
  toilet(k) { const w = white(); disc(k, w, .15, .36, 0, .18, .05); disc(k, w, .21, .07, 0, .39, .1).scale.z = 1.25; block(k, w, .42, .42, .17, 0, .66, -.22); block(k, steel(), .08, .025, .04, 0, .885, -.22); },
  washbasin(k, c) { carcase(k, c.wood, .9, .46, .12, .72); doors(k, c, 2, .9, -.45, .41, .23, .48); const w = white(); block(k, w, .96, .08, .52, 0, .76); disc(k, w, .2, .12, 0, .86, .03); disc(k, material('#c9e2ea', { roughness: .05 }), .17, .01, 0, .918, .03); tap(k, 0, .8, -.19);
    block(k, c.wood.mat, .7, .82, .04, 0, 1.55, -.23); block(k, material('#cfdbe4', { metalness: 1, roughness: .04 }), .6, .72, .01, 0, 1.55, -.205); }
};

export function buildFurniture(spec, context) {
  const p = spec.params, k = kit(context), make = { ...SEATS, ...STORAGE, ...ROOMS }[p.item];
  // Meubles : arêtes adoucies de quelques millimètres (et non en proportion de la pièce, qui les gonfle).
  const box = k.box;
  k.box = (wood, w, h, d, x, y, z = 0, options = {}, parent) => box(wood, w, h, d, x, y, z, { bevel: Math.min(.006, Math.min(w, h, d) * .2), ...options }, parent);
  // Sans bibliothèque de textures (tests Node), les étoffes gardent leur simple relief.
  const covers = { knit: hex => cloth(context, 'knit', hex) ?? fabric(hex, 'knit', [5, 5]), linen: hex => cloth(context, 'linen', hex) ?? fabric(hex, 'weave', [7, 7]),
    velvet: hex => cloth(context, 'velvet', hex) ?? fabric(hex, 'weave', [14, 14], { sheen: 1, sheenRoughness: .35, roughness: .8 }),
    leather: hex => leather(context, hex) };
  const cover = covers[p.fabric] ?? covers.linen;
  make(k, { wood: cabinetWood(context, p.wood), cloth: cover(p.color), extra: p.fabric === 'leather' ? covers.leather(p.accent) : covers.knit(p.accent), linen: covers.linen('#ece5d8'), glaze: k.glaze(p.accent), dark: material('#1c140e', { roughness: 1 }), tint: '#f2e4c8', lit: p.lit, festive: p.festive, leather: p.fabric === 'leather', thread: material('#c9a878', { roughness: .8 }), shape: p.shape });
  k.group.traverse(object => {
    const size = object.material?.userData.uvMetres;
    if (!size) return;
    const geometry = faceUv(object.geometry, size);
    if (geometry !== object.geometry) { object.geometry.dispose(); object.geometry = geometry; }
    if (object.material.vertexColors) patina(object.geometry);
  });
  // Usure : sur tout ce qui s'use, pas sur les abat-jour, les bougies ni le verre.
  if (p.wear) k.group.traverse(object => {
    for (const m of [object.material ?? []].flat())
      if (m.isMeshStandardMaterial && !m.transparent && !m.userData.bulb && !m.emissive.getHex()) setWear(m, p.wear);
  });
  return k.done(p.size);
}
