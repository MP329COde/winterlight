// Objets de jardin et de fête (élément « yarddecor »), première série. Origine au sol.
import * as THREE from 'three';
import { bump, glowMaterial, instances, material, mesh, mix, paintTexture, smooth } from './props-kit.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { photoBox, photoMaterial, worldUv } from './pbr-assets.js';
import { beam, bow, drift, freshSnow, pine, pole, ribbon, sagCurve, satin, signTexture, snowCap } from './outdoor-kit.js';

const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
export const paint = (hex, options = {}) => new THREE.MeshPhysicalMaterial({ color: new THREE.Color(hex), roughness: .35, clearcoat: .7, clearcoatRoughness: .2, ...options });
// Papier cadeau : motif imprimé sur fond uni, pliures légères et vernis satiné.
function wrapping(hex, pattern) {
  const value = parseInt(hex.slice(1), 16), base = [value >> 16, value >> 8 & 255, value & 255], ink = [238, 214, 160];
  const map = paintTexture(256, 256, (u, v) => {
    const x = (u * 6) % 1 - .5, y = (v * 6 + (Math.floor(u * 6) % 2) * .5) % 1 - .5;
    const print = pattern === 0 ? smooth(.17, .12, Math.hypot(x, y)) : pattern === 1 ? smooth(.55, .75, Math.sin((u + v) * Math.PI * 14))
      : smooth(.05, .02, Math.min(Math.abs(x), Math.abs(y), Math.abs(Math.abs(x) - Math.abs(y)))) * smooth(.28, .2, Math.hypot(x, y));
    const shade = .93 + .07 * Math.sin(u * 9 + v * 4) * Math.sin(v * 13 - u * 3) + .04 * (bump(u * 256 | 0, v * 256 | 0) - .5);
    return [...mix(base, ink, print * .8).map(part => Math.round(Math.min(255, part * shade))), 255];
  });
  map.anisotropy = 8;
  return new THREE.MeshPhysicalMaterial({ map, roughness: .42, clearcoat: .5, clearcoatRoughness: .25 });
}
export const iron = () => material('#3a3d42', { metalness: .8, roughness: .45 });
export const gold = () => material('#d8b25a', { metalness: .95, roughness: .25 });
export const box = (g, m, w, h, d, x, y, z = 0) => mesh(g, new THREE.BoxGeometry(w, h, d), m, x, y, z);
export const cyl = (g, m, r1, r2, h, x, y, z = 0, n = 28) => mesh(g, new THREE.CylinderGeometry(r1, r2, h, n), m, x, y, z);
export const ball = (g, m, r, x, y, z = 0) => mesh(g, new THREE.SphereGeometry(r, 32, 24), m, x, y, z);
export const wood = (context, tint = '#ffffff') => photoMaterial(context, 'planks', { tint });
export const plank = (g, m, w, h, d, x, y, z = 0) => mesh(g, photoBox('planks', w, h, d), m, x, y, z);
export const lathe = (g, m, profile, x = 0, y = 0, z = 0, uvName = null) => {
  const geometry = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 36);
  return mesh(g, uvName ? worldUv(geometry, uvName) : geometry, m, x, y, z);
};
export const rod = (g, m, a, b, r = .015) => {
  const from = V(...a), to = V(...b), axis = to.clone().sub(from);
  const part = cyl(g, m, r, r, axis.length(), 0, 0, 0, 8);
  part.position.copy(from).addScaledVector(axis, .5);
  part.quaternion.setFromUnitVectors(V(0, 1, 0), axis.normalize());
  return part;
};
const sprig = (g, x, y, z, r) => pine(g, new THREE.LineCurve3(V(x - r * .5, y, z), V(x + r * .5, y + r * .3, z)), r * .8, { density: 14, snow: .2 });
const gift = (g, m, ribbon, x, y, z, w, h, d, turn = 0) => {
  const set = new THREE.Group(); set.position.set(x, y, z); set.rotation.y = turn; g.add(set);
  const wide = Math.min(w, d) * .15;
  mesh(set, new RoundedBoxGeometry(w, h, d, 3, .012), m, 0, h / 2);
  mesh(set, new RoundedBoxGeometry(wide, h + .006, d + .006, 2, .006), ribbon, 0, h / 2);
  mesh(set, new RoundedBoxGeometry(w + .006, h + .006, wide, 2, .006), ribbon, 0, h / 2);
  // Nœud couché sur le couvercle, légèrement relevé vers l'avant.
  bow(set, ribbon, Math.min(w, d) * .3, 0, h + .012, 0, { tails: .55 }).rotation.x = -1.05;
};

// Terreau grumeleux au ras du pot.
const soil = (g, r, y) => { mesh(g, new THREE.CylinderGeometry(r, r, .02, 32), material('#2a1d14', { roughness: 1 }), 0, y);
  instances(g, new THREE.IcosahedronGeometry(.02, 0), material('#35251a', { roughness: 1 }), 60, (i, o) => { const a = i * 2.4, k = r * .92 * Math.sqrt(i / 60); o.position.set(Math.cos(a) * k, y + .008, Math.sin(a) * k); o.rotation.set(i, i * 2, 0); o.scale.setScalar(.5 + bump(i, 3)); }).castShadow = false; };

export const YARD_ITEMS_A = {
  giftpile: ['Pile de cadeaux', ({ group, main, accent }) => {
    const a = wrapping(main, 0), b = wrapping(accent, 1), c = wrapping('#1f5a3c', 2), ribbon = satin('#d9b25c', { metalness: .35 }), red = satin(main), cream = satin('#efe6d2');
    gift(group, a, ribbon, -.28, 0, 0, .55, .4, .5, .15); gift(group, c, red, .3, 0, .08, .45, .3, .42, -.25);
    gift(group, b, cream, -.2, .4, 0, .38, .28, .34, -.3); gift(group, a, cream, .32, .3, .08, .26, .24, .26, .4); gift(group, c, ribbon, -.18, .68, 0, .22, .18, .22, .5);
  }],
  baubles: ['Boules géantes', ({ group, main, accent }) => {
    [[0, .42, 0, .42, main], [.6, .26, .15, .26, accent], [-.55, .2, .25, .2, '#e8e8ea']].forEach(([x, y, z, r, hex]) => {
      ball(group, paint(hex, { metalness: .85, roughness: .12, clearcoat: 1 }), r, x, y, z);
      cyl(group, gold(), r * .2, r * .22, r * .2, x, y + r * 1.04, z);
      mesh(group, new THREE.TorusGeometry(r * .1, r * .025, 8, 20), gold(), x, y + r * 1.22, z);
    });
  }],
  topiary: ['Buis en spirale', ({ group, main }) => {
    lathe(group, paint(main), [[.2, 0], [.27, .06], [.24, .34], [.3, .38], [.27, .42]]);
    cyl(group, material('#4a3626'), .025, .03, 1.2, 0, 1);
    const spiral = new THREE.CatmullRomCurve3(Array.from({ length: 80 }, (_, i) => { const t = i / 79, a = t * Math.PI * 9, r = .26 * (1 - t * .8); return V(Math.cos(a) * r, .55 + t * 1.1, Math.sin(a) * r); }));
    soil(group, .28, .39); pine(group, spiral, .085, { density: 19, seed: 4, snow: .16 });
  }],
  pottedfir: ['Petit sapin en pot', ({ group, main }) => {
    lathe(group, paint(main), [[.16, 0], [.22, .04], [.27, .36], [.3, .4], [.28, .44]]);
    soil(group, .28, .41);
    for (let i = 0; i < 9; i++) {
      const t = i / 8, r = .34 * (1 - t) + .03, y = .52 + t * .85;
      pine(group, new THREE.CatmullRomCurve3(Array.from({ length: 12 }, (_, k) => V(Math.cos(k / 6 * Math.PI) * r * .6, y, Math.sin(k / 6 * Math.PI) * r * .6)), true), r * .5 + .03, { density: 7, seed: i + 1, snow: .3 });
    }
    ball(group, gold(), .045, 0, 1.46);
  }],
  barrel: ['Tonneau garni', ({ group, context }) => {
    lathe(group, wood(context), [[0, 0], [.27, 0], [.33, .2], [.35, .4], [.33, .6], [.27, .8], [0, .8]], 0, 0, 0, 'planks');
    for (const [y, r] of [[.08, .295], [.26, .345], [.54, .345], [.72, .3]]) mesh(group, new THREE.TorusGeometry(r, .016, 8, 48).rotateX(Math.PI / 2), iron(), 0, y);
    sprig(group, 0, .86, 0, .22); ball(group, paint('#a5141f', { metalness: .6 }), .07, .08, .9, .1); ball(group, gold(), .055, -.1, .89, .08);
  }],
  crate: ['Caisse de pommes', ({ group, context, main }) => {
    const m = photoMaterial(context, 'pine', { tint: '#e2cdb2' });
    for (const z of [-.24, .24]) for (const y of [.05, .17, .29]) beam(group, m, .72, .095, .022, 0, y, z, { name: 'pine', bevel: .004 });
    for (const x of [-.35, .35]) for (const y of [.05, .17, .29]) beam(group, m, .022, .095, .5, x, y, 0, { name: 'pine', bevel: .004 });
    for (const x of [-.32, .32]) for (const z of [-.215, .215]) beam(group, m, .045, .34, .045, x, .17, z, { name: 'pine', bevel: .006 });
    beam(group, m, .66, .02, .46, 0, .015, 0, { name: 'pine', bevel: .004 });
    // Pommes creusées au pédoncule, chacune d'une teinte un peu différente ; queues de bois.
    const apple = new THREE.LatheGeometry([[0, -.052], [.018, -.06], [.045, -.05], [.066, -.015], [.07, .015], [.06, .045], [.035, .058], [.014, .05], [0, .036]].map(([a, b]) => new THREE.Vector2(a, b)), 22);
    const place = (i, o) => {
      o.position.set((i % 5 - 2) * .13 + (bump(i, 1) - .5) * .05, .28 + Math.floor(i / 15) * .085 + (bump(i, 5) - .5) * .02, (Math.floor(i / 5) % 3 - 1) * .14 + (bump(i, 2) - .5) * .05);
      o.rotation.set((bump(i, 3) - .5) * 1.4, i, (bump(i, 4) - .5) * 1.4); o.scale.setScalar(.92 + .16 * bump(i, 6));
    };
    const tones = [0, .06, -.05, .03, -.02].map((shift, k) => '#' + new THREE.Color(main).offsetHSL(shift * .4, 0, shift + k * .008).getHexString());
    instances(group, apple, new THREE.MeshPhysicalMaterial({ roughness: .3, clearcoat: .6, clearcoatRoughness: .25 }), 34, place, tones);
    instances(group, new THREE.CylinderGeometry(.003, .002, .035, 6).translate(0, .055, 0), material('#4a3220'), 34, place);
  }],
  milkcan: ['Bidon à lait fleuri', ({ group, main }) => {
    lathe(group, paint(main, { metalness: .5, roughness: .4 }), [[0, 0], [.2, 0], [.21, .44], [.19, .5], [.1, .62], [.1, .72], [.13, .76], [0, .76]]);
    for (const side of [-1, 1]) mesh(group, new THREE.TorusGeometry(.06, .012, 8, 20, Math.PI), iron(), side * .17, .52).rotation.z = -side * Math.PI / 2;
    for (let i = 0; i < 5; i++) pine(group, new THREE.LineCurve3(V(0, .7), V((i - 2) * .14, 1.15 + .1 * bump(i, 4), (bump(i, 6) - .5) * .2)), .085, { density: 8, seed: i + 1, snow: .2 });
    instances(group, new THREE.SphereGeometry(.022, 10, 8), paint('#b3121c'), 20, (i, o) => o.position.set((bump(i, 1) - .5) * .4, .85 + bump(i, 2) * .28, (bump(i, 3) - .3) * .2));
  }],
  firewood: ['Panier de bûches', ({ group, context }) => {
    const m = wood(context, '#c8a070'), bark = photoMaterial(context, 'bark'), end = material('#c79a68', { roughness: .9 });
    lathe(group, m, [[0, 0], [.28, 0], [.34, .32], [.36, .34], [.33, .36]], 0, 0, 0, 'planks');
    for (let i = 0; i < 12; i++) {
      const x = (i % 4 - 1.5) * .12 + (Math.floor(i / 4) % 2) * .05, y = .3 + Math.floor(i / 4) * .1, z = (bump(i, 2) - .5) * .08;
      mesh(group, worldUv(new THREE.CylinderGeometry(.055, .06, .5, 12), 'bark'), [bark, end, end], x, y, z).rotation.x = Math.PI / 2;
    }
    mesh(group, new THREE.TorusGeometry(.36, .018, 8, 40, Math.PI), m, 0, .34);
  }],
  birdhouse: ['Nichoir sur piquet', ({ group, context, main }) => {
    const m = wood(context);
    const walls = photoMaterial(context, 'timber', { tint: '#' + new THREE.Color(main).multiplyScalar(2.6).getHexString(), roughness: .8 }), snow = freshSnow(context);
    pole(group, photoMaterial(context, 'timber'), [0, 0, 0], [0, 1.12, 0], .035, { r2: .045 });
    const front = new THREE.Shape([[-.17, 0], [.17, 0], [.17, .32], [0, .475], [-.17, .32]].map(([x, y]) => new THREE.Vector2(x, y)));
    mesh(group, worldUv(new THREE.ExtrudeGeometry(front, { depth: .28, bevelEnabled: true, bevelSize: .006, bevelThickness: .006, bevelSegments: 2 }).translate(0, 0, -.14), 'timber'), walls, 0, 1.1);
    beam(group, photoMaterial(context, 'timber'), .4, .025, .38, 0, 1.095, 0);
    mesh(group, new THREE.TorusGeometry(.056, .009, 10, 28), m, 0, 1.3, .148);
    for (const side of [-1, 1]) { plank(group, m, .29, .035, .4, side * .11, 1.5).rotation.z = -side * .7; snowCap(group, snow, .28, .4, .055, side * .125, 1.53, 0, side + 2).rotation.z = -side * .7; }
    ball(group, material('#1a1008'), .055, 0, 1.3, .14).scale.z = .25;
    rod(group, m, [0, 1.18, .15], [0, 1.18, .24], .012);
  }],
  signpost: ['Poteau du pôle Nord', ({ group, context, main, accent }) => {
    const m = photoMaterial(context, 'timber'), snow = freshSnow(context);
    pole(group, m, [0, 0, 0], [0, 1.72, 0], .048, { r2: .062 }); ball(group, paint(main), .075, 0, 1.78); snowCap(group, snow, .13, .13, .05, 0, 1.83);
    [[1.45, .18, main, 'NORD'], [1.2, -.3, accent, 'NOËL'], [.95, .42, '#1f5a3c', 'SANTA']].forEach(([y, turn, hex, word], i) => {
      const arm = new THREE.Group(); arm.position.y = y; arm.rotation.y = turn; group.add(arm);
      const side = i % 2 ? -1 : 1, wood = photoMaterial(context, 'timber', { tint: '#' + new THREE.Color(hex).multiplyScalar(2.4).getHexString(), roughness: .85 });
      // Planche fléchée d'une pièce, lettrage peint à la main, deux vis.
      const plate = new THREE.Shape([[-.06, -.085], [.5, -.085], [.64, 0], [.5, .085], [-.06, .085], [-.02, 0]].map(([x, v]) => new THREE.Vector2(x * side, v)));
      const geometry = worldUv(new THREE.ExtrudeGeometry(plate, { depth: .024, bevelEnabled: true, bevelSize: .004, bevelThickness: .004, bevelSegments: 2 }), 'timber');
      const uv = geometry.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getY(k) + i * .3, uv.getX(k));
      mesh(arm, geometry, wood, 0, 0, .05);
      const light = new THREE.Color(hex).getHSL({}).l > .45;
      mesh(arm, new THREE.PlaneGeometry(.42, .125), new THREE.MeshStandardMaterial({ map: signTexture(word, { ground: hex, ink: light ? '#4a1216' : '#f5ecd6', aspect: 3.36, border: false }), roughness: .7 }), side * .25, 0, .0795);
      for (const x of [0, .035]) mesh(arm, new THREE.SphereGeometry(.007, 10, 8), iron(), side * x, 0, .08);
      snowCap(arm, snow, .5, .045, .032, side * .24, .083, .062, i + 2);
    });
  }],
  skis: ['Skis et bâtons', ({ group, main }) => {
    for (const side of [-1, 1]) {
      const ski = new THREE.Group(); ski.position.set(side * .11, 0, 0); ski.rotation.z = side * .06; group.add(ski);
      // Ski galbé : spatule large et relevée, patin étroit, talon arrondi ; carres d'acier et fixation.
      const profile = [[0, .044], [.05, .05], [.5, .038], [.85, .034], [1.3, .044], [1.5, .05], [1.62, .044], [1.7, .024], [1.735, .003]];
      const bend = (geometry, lift) => { const at = geometry.attributes.position; for (let k = 0; k < at.count; k++) { const y = at.getY(k); at.setZ(k, at.getZ(k) + lift + Math.max(0, y - 1.38) ** 2 * 1.5); } geometry.computeVertexNormals(); return geometry; };
      const dense = shape => { const g = new THREE.PlaneGeometry(1, 1.735, 10, 60).translate(0, .8675, 0), at = g.attributes.position; for (let k = 0; k < at.count; k++) { const y = at.getY(k); let n = 1; while (n < profile.length - 1 && profile[n][0] < y) n++; const [a, wa] = profile[n - 1], [b, wb] = profile[n]; at.setX(k, at.getX(k) * 2 * (wa + (wb - wa) * (y - a) / (b - a)) * shape); } return g; };
      const lacquer = paint(main); lacquer.side = THREE.DoubleSide; const steel = material('#b9bec5', { metalness: .9, roughness: .3, side: THREE.DoubleSide });
      mesh(ski, bend(dense(1), .008), lacquer); mesh(ski, bend(dense(1.02), 0), steel); mesh(ski, bend(dense(.3), .0095), paint('#f2ead8', { side: THREE.DoubleSide }));
      for (const [y, h] of [[.66, .09], [.95, .07]]) mesh(ski, new RoundedBoxGeometry(.062, h, .035, 3, .008), iron(), 0, y, .026);
      mesh(ski, new RoundedBoxGeometry(.04, .3, .012, 2, .004), material('#c8ccd2', { metalness: .9, roughness: .3 }), 0, .8, .016);
      rod(group, material('#c8ccd2', { metalness: .9, roughness: .3 }), [side * .36, 0, .05], [side * .24, 1.25, 0]);
      mesh(group, new THREE.TorusGeometry(.055, .007, 6, 20).rotateX(Math.PI / 2), iron(), side * .35, .12, .045);
    }
  }],
  skates: ['Patins à glace suspendus', ({ group, main }) => {
    rod(group, iron(), [-.22, 1.2, 0], [.22, 1.2, 0], .012);
    for (const side of [-1, 1]) {
      const skate = new THREE.Group(); skate.position.set(side * .14, .72 + side * .05, side * .03); skate.rotation.z = side * .14; group.add(skate);
      rod(group, material('#a5141f'), [0, 1.2, 0], [side * .14, .95, side * .03], .006);
      // Bottine de patin : profil cousu et arrondi, semelle, lame d'acier à pointe crantée, laçage croisé.
      const leather = paint(main, { roughness: .5, clearcoat: .4 }), blade = material('#dfe4ea', { metalness: .95, roughness: .15 });
      const dark = material('#2b1d17', { roughness: .6 }), lace = material('#f2ead8', { roughness: .8 });
      const outline = points => new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
      const boot = new THREE.Shape();
      boot.moveTo(-.075, .25); boot.quadraticCurveTo(-.04, .235, .02, .25); boot.quadraticCurveTo(.025, .15, .06, .1);
      boot.quadraticCurveTo(.11, .065, .16, .055); boot.quadraticCurveTo(.215, .035, .19, -.02); boot.lineTo(-.09, -.02);
      boot.quadraticCurveTo(-.11, .04, -.085, .1); boot.quadraticCurveTo(-.07, .17, -.075, .25);
      mesh(skate, new THREE.ExtrudeGeometry(boot, { depth: .06, bevelEnabled: true, bevelThickness: .03, bevelSize: .016, bevelSegments: 5, curveSegments: 20 }).translate(0, 0, -.03), leather);
      mesh(skate, new THREE.TorusGeometry(.046, .013, 10, 28).rotateX(Math.PI / 2), lace, -.028, .258).scale.z = .8;
      box(skate, dark, .29, .016, .09, .045, -.045);
      for (const x of [-.06, .13]) box(skate, blade, .03, .04, .012, x, -.072);
      const steel = outline([[-.11, -.088], [.19, -.088], [.225, -.062], [.212, -.06], [.205, -.07], [.208, -.079], [.196, -.076], [.2, -.089],
        [.185, -.108], [-.095, -.108], [-.115, -.098]]);
      mesh(skate, new THREE.ExtrudeGeometry(steel, { depth: .008, bevelEnabled: false }).translate(0, 0, -.004), blade);
      for (const z of [-.061, .061]) for (let i = 0; i < 5; i++) {
        const t = i / 4, x = .1 - .09 * t - (i === 0 ? .01 : 0), y = .072 + .15 * t;
        for (const turn of [-.6, .6]) mesh(skate, new THREE.CapsuleGeometry(.0035, .055, 3, 6), lace, x - .025, y, z).rotation.z = Math.PI / 2 + turn;
        ball(skate, blade, .006, x + .001, y + .014, z); ball(skate, blade, .006, x + .001, y - .014, z);
      }
    }
  }],
  shovel: ['Pelle à neige', ({ group, context, main }) => {
    rod(group, wood(context), [0, .25, .05], [0, 1.35, -.22], .022);
    mesh(group, new THREE.TorusGeometry(.07, .015, 8, 24), paint(main), 0, 1.42, -.24);
    // Godet cintré à nervures, lame d'usure en acier, planté dans un tas de neige.
    const scoop = new THREE.PlaneGeometry(.44, .36, 40, 16), at = scoop.attributes.position;
    for (let k = 0; k < at.count; k++) { const x = at.getX(k) / .22, y = at.getY(k) / .18; at.setZ(k, .075 * x * x + .05 * Math.max(0, y) ** 2 + .006 * Math.cos(x * 12) ** 6); }
    scoop.computeVertexNormals();
    const blade = new THREE.Group(); blade.position.set(0, .2, .07); blade.rotation.x = -.2; group.add(blade);
    mesh(blade, scoop, paint(main, { metalness: .2, side: THREE.DoubleSide }));
    ribbon(blade, material('#c2c7cd', { metalness: .9, roughness: .3, side: THREE.DoubleSide }), Array.from({ length: 9 }, (_, k) => { const x = k / 4 - 1; return [x * .222, -.17, .078 * x * x + .004]; }), .035, V(0, 1, 0));
    drift(group, freshSnow(context), .55, .38, .2, .04, .14, 8);
  }]
};
