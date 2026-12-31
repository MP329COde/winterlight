// Douceurs et petits décors de saison (élément « yarddecor »). Origine au sol, face vers +Z.
import * as THREE from 'three';
import { subsurface } from './subsurface.js';
import { bump, fabric, flameGeometry, foliage, glowMaterial, instances, material, mesh } from './props-kit.js';
import { beat, flickerLevel, pivot } from './motion-fx.js';
import { createPlume } from './life-common.js';
import { photoBox, photoMaterial } from './pbr-assets.js';
import { ball, box, cyl, gold, lathe, paint } from './props-yard.js';

const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const icing = () => material('#f7f3ea', { roughness: .55 });

// Cordon de glaçage le long d'une ligne brisée.
const piping = (group, points, radius = .007) => {
  for (let i = 1; i < points.length; i++) {
    const a = V(...points[i - 1]), b = V(...points[i]), axis = b.clone().sub(a);
    const bead = mesh(group, new THREE.CapsuleGeometry(radius, axis.length(), 4, 8), icing());
    bead.position.copy(a).addScaledVector(axis, .5);
    bead.quaternion.setFromUnitVectors(V(0, 1, 0), axis.normalize());
  }
};

function gingerbread({ group, main, accent }) {
  const dough = material('#a5642e', { roughness: .85 }), baked = material('#8d5024', { roughness: .85 });
  const w = .56, h = .34, d = .42, rise = .22;
  box(group, dough, w, h, d, 0, h / 2);
  const gable = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, rise)]);
  mesh(group, new THREE.ExtrudeGeometry(gable, { depth: d, bevelEnabled: false }).translate(0, h, -d / 2), dough);
  const slope = Math.atan2(rise, w / 2), length = Math.hypot(rise, w / 2) + .06;
  for (const side of [-1, 1]) {
    const roof = new THREE.Group(); roof.position.set(side * (w / 4 + .012), h + rise / 2 + .022, 0); roof.rotation.z = -side * slope; group.add(roof);
    box(roof, baked, length, .034, d + .1, 0, 0);
    // Dragées en rangs et glaçage qui festonne le bord.
    instances(roof, new THREE.SphereGeometry(.018, 12, 8), paint('#ffffff'), 20, (i, o) => {
      o.position.set(-length * .36 + (i % 4) * length * .24, .022, -d * .4 + Math.floor(i / 4) * d * .2); o.scale.y = .6;
    }, [main, '#2f7a4a', accent, '#f4f0e6']);
    instances(roof, new THREE.SphereGeometry(.016, 10, 8), icing(), 26, (i, o) => {
      o.position.set(side * (length / 2 - .008), -.012 - .014 * (i % 2), (i / 25 - .5) * (d + .09)); o.scale.set(1, 1 + .8 * bump(i, side + 3), 1);
    });
  }
  piping(group, [[0, h + rise + .05, -d / 2 - .05], [0, h + rise + .05, d / 2 + .05]], .016);
  const front = d / 2 + .008;
  piping(group, [[-.07, 0, front], [-.07, .15, front], [-.035, .19, front], [.035, .19, front], [.07, .15, front], [.07, 0, front]]);
  for (const x of [-.17, .17]) {
    mesh(group, new THREE.BoxGeometry(.1, .1, .006), glowMaterial('#ffb64d', 1.6), x, .18, d / 2 + .002);
    piping(group, [[x - .055, .125, front], [x + .055, .125, front], [x + .055, .235, front], [x - .055, .235, front], [x - .055, .125, front]]);
    piping(group, [[x, .125, front], [x, .235, front]], .004); piping(group, [[x - .055, .18, front], [x + .055, .18, front]], .004);
  }
  mesh(group, new THREE.TorusGeometry(.038, .009, 8, 28), icing(), 0, h + .08, front);
  ball(group, paint(main), .018, 0, .09, front + .006);
  cyl(group, material('#e9e4da', { roughness: .9 }), .4, .42, .025, 0, -.004, 0, 48);
}

function adventwreath({ group, main, accent }) {
  const R = .3;
  foliage(group, new THREE.CatmullRomCurve3(Array.from({ length: 16 }, (_, i) => V(Math.cos(i / 16 * Math.PI * 2) * R, .07, Math.sin(i / 16 * Math.PI * 2) * R)), true), .1, 1700);
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + .4, x = Math.cos(a) * R, z = Math.sin(a) * R, height = .2 + .035 * i;
    cyl(group, gold(), .06, .055, .02, x, .14, z);
    cyl(group, material(main, { roughness: .5 }), .04, .042, height, x, .15 + height / 2, z, 24);
    cyl(group, material('#1b1410'), .002, .002, .025, x, .16 + height, z, 6);
    const flame = mesh(group, flameGeometry(.016, .075), glowMaterial('#ffb04a', 5), x, .165 + height, z);
    flame.userData.flame = true; flame.castShadow = false;
  }
  instances(group, new THREE.SphereGeometry(.022, 12, 10), paint('#ffffff'), 22, (i, o) => {
    const a = i * 2.39996, r = R + (bump(i, 1) - .5) * .14;
    o.position.set(Math.cos(a) * r, .12 + .05 * bump(i, 2), Math.sin(a) * r); o.scale.setScalar(.6 + .6 * bump(i, 3));
  }, ['#a5141f', '#a5141f', accent]);
}

function cocoa({ group, main }) {
  cyl(group, photoMaterial(null, 'planks', { tint: '#d8b48c' }), .34, .34, .035, 0, .018, 0, 48);
  const mug = new THREE.Group(); mug.position.set(-.09, .035, 0); group.add(mug);
  const glaze = paint(main, { roughness: .2, side: THREE.DoubleSide });
  lathe(mug, glaze, [[0, 0], [.085, 0], [.095, .02], [.095, .17], [.088, .178], [.082, .17], [.082, .03], [0, .025]]);
  mesh(mug, new THREE.TorusGeometry(.05, .014, 10, 28, Math.PI * 1.3).rotateZ(-Math.PI * .65), glaze, .097, .09);
  cyl(mug, material('#4a2614', { roughness: .25 }), .082, .082, .004, 0, .155, 0, 40);
  instances(mug, new THREE.CylinderGeometry(.018, .018, .024, 12), subsurface(material('#fdf6ee', { roughness: .8 }), 'sugar'), 7, (i, o) => {
    const a = i * 2.39996, r = .045 * Math.sqrt(i / 7);
    o.position.set(Math.cos(a) * r, .163, Math.sin(a) * r); o.rotation.set(bump(i, 1) - .5, a, bump(i, 2) - .5);
  });
  const candy = paint('#b3202c');
  mesh(mug, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(.02, .1, 0), V(.05, .23, .01), V(.07, .265, .015), V(.098, .25, .02), V(.1, .225, .02)]), 24, .009, 8), candy);
  // Biscuits au sucre glace et bâtons de cannelle.
  const biscuit = material('#c98a47', { roughness: .9 }), star = new THREE.Shape(Array.from({ length: 10 }, (_, i) => {
    const a = i / 10 * Math.PI * 2, r = i % 2 ? .032 : .068; return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r);
  }));
  [[.14, -.07, 0], [.16, .09, .4], [.05, .17, 1.1]].forEach(([x, z, turn], k) => {
    const cookie = mesh(group, new THREE.ExtrudeGeometry(star, { depth: .018, bevelEnabled: true, bevelThickness: .006, bevelSize: .006, bevelSegments: 2 }).rotateX(-Math.PI / 2), biscuit, x, .042 + k * .001, z);
    cookie.rotation.y = turn;
    instances(group, new THREE.SphereGeometry(.0055, 8, 6), icing(), 9, (i, o) => o.position.set(x + Math.cos(i * 2.4) * .025 * Math.sqrt(i / 3), .067, z + Math.sin(i * 2.4) * .025 * Math.sqrt(i / 3)));
  });
  for (let i = 0; i < 3; i++) {
    const stick = cyl(group, material('#7a3f1e', { roughness: .95 }), .012, .012, .15, -.04 + i * .012, .048 + (i === 1 ? .018 : 0), -.19 + i * .02, 10);
    stick.rotation.set(Math.PI / 2, 0, 1.1 + i * .08);
  }
}

function books({ group, main, accent }) {
  const pages = material('#eee4cc', { roughness: .95 });
  let y = 0;
  [[.44, .075, .31, main, .08], [.4, .06, .28, '#1f4a39', -.14], [.36, .085, .27, '#20304f', .2], [.3, .045, .22, accent, -.05]].forEach(([w, h, d, hex, turn]) => {
    const book = new THREE.Group(); book.position.y = y; book.rotation.y = turn; group.add(book); y += h;
    const leather = fabric(hex, 'velvet', [3, 3], { roughness: .65 });
    for (const at of [.007, h - .007]) box(book, leather, w, .014, d, 0, at);
    box(book, leather, .02, h, d, -w / 2 + .01, h / 2);
    box(book, pages, w - .045, h - .028, d - .03, .004, h / 2);
    for (const at of [-.28, .28]) box(book, gold(), .004, h * .08, d * .9, -w / 2 - .001, h / 2 + at * h);
  });
  // Lunettes rondes posées sur la pile.
  const wire = gold();
  for (const x of [-.055, .055]) mesh(group, new THREE.TorusGeometry(.042, .004, 8, 32).rotateX(Math.PI / 2), wire, x, y + .006, .03);
  box(group, wire, .03, .004, .004, 0, y + .008, .03);
  for (const side of [-1, 1]) box(group, wire, .004, .004, .14, side * .097, y + .006, -.035);
}

// Pomme de pin : écailles en spirale, serrées vers la pointe.
function pinecone(group, mat, x, y, z, size, turn) {
  const cone = new THREE.Group(); cone.position.set(x, y, z); cone.rotation.set(turn[0], turn[1], turn[2]); group.add(cone);
  const scale = new THREE.SphereGeometry(1, 8, 6).scale(.5, .16, .32).translate(.45, 0, 0);
  instances(cone, scale, mat, 70, (i, o) => {
    const t = i / 69, a = i * 2.39996, width = Math.sin(Math.PI * (.14 + .82 * t)) * size * (1 - .35 * t);
    o.position.set(0, (t - .5) * size * 2.1, 0); o.rotation.set(0, a, .35 + .5 * t); o.scale.setScalar(width);
  });
}

function pinecones(parts) {
  const { group, context } = parts;
  const wicker = photoMaterial(context, 'bark', { tint: '#c99a6a' });
  lathe(group, wicker, [[0, 0], [.2, 0], [.27, .14], [.285, .17], [.265, .17], [.245, .13], [.19, .03], [0, .03]]);
  for (let i = 0; i < 3; i++) mesh(group, new THREE.TorusGeometry(.2 + i * .035, .011, 8, 56).rotateX(Math.PI / 2), material('#8a5c33'), 0, .025 + i * .062);
  const brown = material('#7a4a2a', { roughness: .9 });
  Array.from({ length: 11 }, (_, i) => {
    const a = i * 2.39996, r = .17 * Math.sqrt(i / 11);
    pinecone(group, brown, Math.cos(a) * r, .17 + .07 * (1 - r / .2) + .02 * bump(i, 1), Math.sin(a) * r, .075 + .02 * bump(i, 2), [bump(i, 3) * 2 - 1, a, bump(i, 4) * 2 - 1]);
  });
  foliage(group, new THREE.LineCurve3(V(-.24, .17, .1), V(.05, .2, .26)), .07, 500);
  for (let i = 0; i < 5; i++) ball(group, paint('#a5141f'), .018, -.08 + i * .028, .215 + .012 * (i % 2), .22 - .012 * (i % 3));
}

function mushrooms({ group, main }) {
  const stem = material('#eee6d6', { roughness: .85 }), cap = paint(main, { roughness: .28 }), dots = material('#f6f1e4', { roughness: .8 });
  [[0, 0, .3, .16], [-.2, .08, .19, .11], [.18, .12, .13, .085], [.1, -.14, .09, .06]].forEach(([x, z, h, r], k) => {
    const one = new THREE.Group(); one.position.set(x, 0, z); one.rotation.z = -x * .4; one.userData.mushroom = true; group.add(one);
    lathe(one, stem, [[0, 0], [r * .42, 0], [r * .3, h * .35], [r * .24, h], [0, h]]);
    lathe(one, material('#d9cbb2', { side: THREE.DoubleSide }), [[r * .24, h * .96], [r * .96, h]]);
    const profile = [[r * .96, 0], [r, r * .12], [r * .86, r * .46], [r * .55, r * .68], [r * .2, r * .76], [0, r * .77]];
    lathe(one, cap, profile, 0, h);
    instances(one, new THREE.SphereGeometry(r * .11, 10, 8), dots, 13, (i, o) => {
      const a = i * 2.39996 + k, q = Math.sqrt((i + .5) / 14) * .92;
      o.position.set(Math.cos(a) * r * q, h + r * .77 * Math.sqrt(1 - q * q * .82) - r * .015, Math.sin(a) * r * q);
      o.scale.set(.6 + .7 * bump(i, k), .35, .6 + .7 * bump(i, k + 5));
    });
  });
  const moss = material('#4d6b2a', { roughness: 1 });
  instances(group, new THREE.ConeGeometry(.006, .05, 4), moss, 700, (i, o) => {
    const a = i * 2.39996, r = .34 * Math.sqrt(i / 700);
    o.position.set(Math.cos(a) * r, .018, Math.sin(a) * r); o.rotation.set(bump(i, 1) - .5, 0, bump(i, 2) - .5);
  });
}

function boots({ group, main, accent }) {
  const rubber = paint(main, { roughness: .22 }), sole = material('#2a211c', { roughness: .8 });
  [[-.13, .02, .12], [.13, -.02, -.18]].forEach(([x, z, turn]) => {
    const boot = new THREE.Group(); boot.position.set(x, 0, z); boot.rotation.y = turn; group.add(boot);
    lathe(boot, paint(main, { roughness: .22, side: THREE.DoubleSide }), [[.07, .08], [.072, .2], [.086, .38], [.092, .39], [.078, .39]], 0, 0, -.03);
    const foot = mesh(boot, new THREE.CapsuleGeometry(.072, .11, 12, 24).rotateX(Math.PI / 2), rubber, 0, .085, .035);
    foot.scale.y = .92;
    const base = mesh(boot, new THREE.CapsuleGeometry(.078, .12, 8, 24).rotateX(Math.PI / 2), sole, 0, .028, .033);
    base.scale.y = .36;
    mesh(boot, new THREE.TorusGeometry(.087, .022, 12, 36).rotateX(Math.PI / 2), fabric(accent, 'knit', [8, 2]), 0, .385, -.03);
  });
  foliage(group, new THREE.LineCurve3(V(-.15, .38, -.01), V(-.12, .6, -.06)), .09, 700);
  ball(group, paint('#d8a93c', { metalness: .9 }), .03, -.11, .5, .02);
}

export const TREAT_ITEMS = {
  gingerbread: ['Maison en pain d’épices', gingerbread],
  adventwreath: ['Couronne de l’Avent', adventwreath],
  cocoa: ['Chocolat chaud et biscuits', cocoa],
  books: ['Pile de livres de contes', books],
  pinecones: ['Panier de pommes de pin', pinecones],
  mushrooms: ['Champignons des bois', mushrooms],
  boots: ['Bottes fleuries', boots]
};

export const TREAT_GESTURES = {
  adventwreath(group) {
    const flames = group.children.filter(child => child.userData.flame);
    return time => flames.forEach((flame, i) => { const f = flickerLevel(time, i * 3); flame.scale.set(.92 + .08 * f, f, .92 + .08 * f); });
  },
  cocoa(group) {
    const steam = createPlume({ time: { value: 0 }, count: 18, life: 3.2, rise: .36, spread: .05, sizeStart: .05, sizeEnd: .17,
      curl: .04, drift: [.03, 0, 0], color: 0xfff1e0, opacity: .16, fog: false, name: 'fx-steam' });
    steam.position.set(-.09, .22, 0); steam.userData.fx = true; group.add(steam);
  },
  mushrooms(group) {
    const caps = group.children.filter(child => child.userData.mushroom);
    return time => caps.forEach((one, i) => { one.scale.y = 1 + .05 * beat(time, 10, 1.4, i * .6) * Math.sin(time * 9); });
  },
  boots: (group, items) => {
    const sprig = pivot(group, [-.13, .38, -.02], items.filter(child => child.isInstancedMesh));
    return (time, s) => { sprig.rotation.z = (.02 + .04 * Math.abs(s?.wind ?? .3)) * Math.sin(time * 1.6); };
  }
};
