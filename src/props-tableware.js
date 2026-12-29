// Objets de table détaillés : pommes de pin, noix, fruits, livres.
import * as THREE from 'three';
import { bump, instances, material, mesh, srgb } from './props-kit.js';
import { V } from './outdoor-kit.js';
import { bowl, cane } from './props-tabletop-more.js';

const UP = new THREE.Vector3(0, 1, 0);
// Répartition en tas : un anneau au fond, quelques pièces posées dessus.
const heap = (i, base, r, y, step) => { const low = i < base, a = i * 2.39996, d = Math.sqrt((low ? i + .5 : (i - base) + .5) / (low ? base : base * .6)) * r * (low ? 1 : .55);
  return [Math.cos(a) * d, y + (low ? 0 : step), Math.sin(a) * d]; };

// Pomme de pin : écailles en spirale autour d'un cône, plus ouvertes en bas.
function cone(k, x, y, z, seed) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.set(1.25 + bump(seed, 1) * .5, bump(seed, 2) * 6.3, 0); k.group.add(g);
  const scale = new THREE.SphereGeometry(.009, 8, 6).scale(1, .32, 1.25).translate(0, 0, .007);
  const dark = new THREE.Color(), tones = ['#6b4020', '#7d4d27', '#8d5c31'];
  instances(g, scale, material('#ffffff', { roughness: .75 }), 46, (i, o) => {
    const t = i / 45, a = i * 2.39996, r = .017 * Math.sin(Math.PI * (.12 + t * .83));
    o.position.set(Math.sin(a) * r * .55, (t - .5) * .062, Math.cos(a) * r * .55);
    o.rotation.set(.55 - t * 1.1, a, 0, 'YXZ'); o.scale.setScalar(.55 + .55 * Math.sin(Math.PI * (.15 + t * .75)));
  }, tones);
  mesh(g, new THREE.ConeGeometry(.009, .06, 8), material(`#${dark.set('#4a2c14').getHexString()}`, { roughness: .9 }));
}
export function pineconebowl(k, c) {
  k.lathe(c.china, bowl(.13, .06));
  // Cinq au fond, deux posées dessus : chacune reste lisible.
  [[-.058, .04, -.02], [.008, .04, -.058], [.062, .04, -.01], [.028, .04, .056], [-.042, .04, .05], [-.012, .074, -.004], [.04, .07, .012]].forEach(([x, y, z], i) => cone(k, x, y, z, i + 1));
}

// Noix : coque plissée à couture, noisettes à calotte.
export function nuts(k, c) {
  k.lathe(c.china, bowl(.11, .07));
  const walnut = new THREE.SphereGeometry(.019, 40, 28), p = walnut.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const groove = Math.abs(Math.sin(v.x * 9 + Math.sin(v.y * 11) * 1.7) * Math.sin(v.z * 8 + Math.sin(v.x * 7) * 1.5));
    const seam = Math.exp(-((v.x / .07) ** 2));
    v.multiplyScalar(.019 * (.9 + .13 * Math.sqrt(groove) + .08 * seam)); p.setXYZ(i, v.x * .88, v.y * .86, v.z * 1.08);
  }
  walnut.computeVertexNormals();
  instances(k.group, walnut, material('#96673a', { roughness: .65 }), 13, (i, o) => { o.position.set(...heap(i, 9, .068, .05, .026)); o.rotation.set(bump(i, 2) * 6, bump(i, 3) * 6, bump(i, 4)); });
  const hazel = new THREE.LatheGeometry([[0, -.011], [.009, -.008], [.012, 0], [.009, .008], [0, .014]].map(q => new THREE.Vector2(...q)), 20);
  const at = i => heap(i * 2 + 1, 12, .06, .064, .012);
  instances(k.group, hazel, material('#8a4f24', { roughness: .35 }), 7, (i, o) => { o.position.set(...at(i)); o.rotation.set(bump(i, 6) * 2 - 1, 0, bump(i, 7) * 2 - 1); });
}

// Oranges à la peau grenue, avec leur pédoncule et quelques feuilles.
export function fruitbowl(k, c) {
  k.lathe(c.china, bowl(.15, .085));
  const g = new THREE.SphereGeometry(.036, 56, 40), p = g.attributes.position, v = new THREE.Vector3(), colors = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const pore = bump(i % 397, 8), dimple = Math.exp(-((1 - v.y) / .04));
    v.multiplyScalar(.036 * (1 + (pore - .5) * .022 - dimple * .08)); p.setXYZ(i, v.x, v.y * .95, v.z);
    colors.fill(.9 + .14 * pore - dimple * .25, i * 3, i * 3 + 3);
  }
  g.computeVertexNormals(); g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const skin = new THREE.MeshPhysicalMaterial({ roughness: .45, clearcoat: .35, clearcoatRoughness: .4, vertexColors: true });
  const spots = Array.from({ length: 12 }, (_, i) => heap(i, 8, .1, .058, .052));
  const stem = material('#4d5a22', { roughness: .8 }), tilt = i => new THREE.Euler((bump(i, 1) - .5) * 1.1, bump(i, 2) * 6, (bump(i, 3) - .5) * 1.1);
  instances(k.group, g, skin, spots.length, (i, o) => { o.position.set(...spots[i]); o.rotation.copy(tilt(i)); }, ['#e8780f', '#f08a1c', '#dd6a0c']);
  instances(k.group, new THREE.CylinderGeometry(.0035, .006, .005, 7), stem, spots.length, (i, o) => { o.rotation.copy(tilt(i)); o.position.copy(UP).applyEuler(o.rotation).multiplyScalar(.032).add(V(...spots[i])); });
  for (let i = 0; i < 3; i++) leaf(k, material('#2c5a2a', { roughness: .4, side: THREE.DoubleSide }), [spots[8 + i][0], spots[8 + i][1] + .036, spots[8 + i][2]], [Math.cos(i * 2), .15, Math.sin(i * 2)], .065, .028, 0);
}

// Feuille pointue pliée le long de sa nervure ; `teeth` > 0 la découpe en houx.
export function leafGeometry(length, width, teeth) {
  const g = new THREE.PlaneGeometry(width, length, 8, 24).translate(0, length / 2, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / length, side = p.getX(i) / width * 2;
    const half = Math.sin(Math.PI * Math.min(1, t * .94 + .03)) ** .8 * (teeth ? .7 + .3 * Math.abs(Math.cos(t * teeth * Math.PI)) : 1) * (t > .97 ? .3 : 1);
    p.setXYZ(i, side * half * width / 2, p.getY(i), Math.abs(side) * width * .14 - Math.sin(t * 2.6) * length * .09);
  }
  g.computeVertexNormals();
  return g;
}
export function leaf(k, mat, at, toward, length, width, teeth) {
  const m = mesh(k.group, leafGeometry(length, width, teeth), mat, ...at);
  m.quaternion.setFromUnitVectors(UP, V(...toward).normalize());
  return m;
}

// Livres reliés : plats débordants, dos arrondi à nerfs dorés, tranche de pages ; lunettes posées dessus.
export function stackedbooks(k, c) {
  let y = 0;
  const paper = material('#efe6d0', { roughness: .9 }), ink = material('#d8ccb0', { roughness: .9 }), gold = material('#c9a24a', { metalness: .8, roughness: .35 });
  [['#7a1e2b', .16, .026, .11, 0], ['#2c4a6b', .14, .022, .1, .06], ['#8a6a2a', .15, .032, .11, -.05], ['#2f5a3a', .13, .02, .095, .03]].forEach(([hex, w, h, d, rot]) => {
    const book = new THREE.Group(); book.position.set(0, y, 0); book.rotation.y = rot; k.group.add(book); y += h;
    const cover = material(hex, { roughness: .55 });
    for (const at of [.0022, h - .0022]) mesh(book, new THREE.BoxGeometry(w, .0042, d), cover, 0, at, 0);
    mesh(book, new THREE.CylinderGeometry(h / 2, h / 2, w, 20, 1, false, Math.PI, Math.PI).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).scale(1, 1, .45), cover, 0, h / 2, -d / 2 + .002);
    mesh(book, new THREE.BoxGeometry(w - .007, h - .0084, d - .008), paper, 0, h / 2, .002);
    for (let i = 1; i < 4; i++) mesh(book, new THREE.BoxGeometry(w - .0068, .0006, d - .0078), ink, 0, .0042 + (h - .0084) * i / 4, .002);
    for (const x of [-.34, -.26, .26, .34]) mesh(book, new THREE.TorusGeometry(h / 2, .0012, 6, 16, Math.PI).rotateY(Math.PI / 2).scale(1, 1, .45), gold, x * w, h / 2, -d / 2 + .002);
  });
  for (const x of [-.024, .024]) {
    mesh(k.group, new THREE.TorusGeometry(.017, .0012, 8, 28).rotateX(Math.PI / 2), c.metal, x, y + .002, 0);
    mesh(k.group, new THREE.CircleGeometry(.016, 28).rotateX(-Math.PI / 2), k.glass(.3), x, y + .0025, 0);
  }
  mesh(k.group, new THREE.BoxGeometry(.012, .0012, .0012), c.metal, 0, y + .002, 0);
  for (const x of [-.05, .05]) mesh(k.group, new THREE.BoxGeometry(.022, .0012, .0012), c.metal, x * .9, y + .002, 0);
}

// Vase de houx : feuilles découpées et luisantes, baies en grappes.
export function vase(k, c) {
  k.lathe(c.china, [[0, 0], [.04, 0], [.052, .012], [.068, .07], [.072, .12], [.06, .17], [.034, .215], [.03, .232], [.042, .244], [.038, .252], [.028, .244], [0, .244]]);
  const twig = material('#4a3322', { roughness: .7 }), green = material('#1f5130', { roughness: .3, side: THREE.DoubleSide }), berry = new THREE.MeshPhysicalMaterial({ color: srgb('#c81d25'), roughness: .15, clearcoat: 1 });
  const curves = [[[0, .2, 0], [.02, .3, .02], [.06, .4, .03]], [[0, .2, 0], [-.03, .3, -.01], [-.08, .37, -.03]], [[0, .2, 0], [.01, .33, -.04], [.02, .44, -.08]]].map(q => new THREE.CatmullRomCurve3(q.map(p => V(...p))));
  curves.forEach((curve, c2) => {
    mesh(k.group, new THREE.TubeGeometry(curve, 24, .0035, 8), twig);
    for (let i = 0; i < 9; i++) { const at = curve.getPointAt(.4 + i * .072), a = i * 2.4 + c2; leaf(k, green, at.toArray(), [Math.cos(a), .25 + bump(i, c2 + 1) * .7, Math.sin(a)], .062, .036, 4); }
    const tip = curve.getPointAt(.72);
    for (let i = 0; i < 5; i++) mesh(k.group, new THREE.SphereGeometry(.0075, 12, 10), berry, tip.x + Math.cos(i * 1.9) * .01, tip.y + Math.sin(i * 2.7) * .008, tip.z + Math.sin(i * 1.9) * .01);
  });
}

// Planche de fromages : meule entamée à croûte, pointe à trous, bûche cendrée, couteau et grappe.
export function cheese(k, c) {
  k.box(c.wood, .3, .02, .2, 0, .01, 0, { bevel: .006 });
  const paste = material('#f3cf6e', { roughness: .55 }), rind = material('#c9812c', { roughness: .7 }), soft = material('#f4ecd8', { roughness: .8 });
  const wheel = new THREE.CylinderGeometry(.058, .058, .045, 48, 1, false, .6, 5.2);
  mesh(k.group, wheel, [rind, paste, rind], -.07, .0425, -.03);
  for (const a of [.6, 5.8]) mesh(k.group, new THREE.PlaneGeometry(.058, .045), material('#f3cf6e', { roughness: .55, side: THREE.DoubleSide }), -.07 + Math.sin(a) * .029, .0425, -.03 + Math.cos(a) * .029).rotation.y = a - Math.PI / 2;
  const shape = new THREE.Shape(); shape.moveTo(-.055, 0); shape.lineTo(.055, 0); shape.lineTo(.055, .02); shape.lineTo(-.055, .056); shape.closePath();
  for (const [x, y, r] of [[-.022, .022, .008], [.012, .012, .006], [.032, .02, .0045]]) shape.holes.push(new THREE.Path().absarc(x, y, r, 0, Math.PI * 2, true));
  mesh(k.group, new THREE.ExtrudeGeometry(shape, { depth: .05, bevelEnabled: true, bevelSize: .002, bevelThickness: .002, bevelSegments: 2, curveSegments: 20 }).translate(0, 0, -.025), paste, .065, .022, -.045).rotation.y = -.35;
  mesh(k.group, new THREE.CapsuleGeometry(.022, .06, 6, 24).rotateZ(Math.PI / 2), soft, .06, .042, .035).rotation.y = .5;
  mesh(k.group, new THREE.BoxGeometry(.09, .002, .014), k.iron('#c9ced4'), .095, .022, .078).rotation.y = .25;
  mesh(k.group, new THREE.CapsuleGeometry(.008, .045, 4, 10).rotateZ(Math.PI / 2), material('#5a3b25', { roughness: .45 }), .163, .027, .061).rotation.y = .25;
  const skin = new THREE.MeshPhysicalMaterial({ color: srgb('#5b2a6e'), roughness: .3, clearcoat: .5, sheen: 1, sheenColor: srgb('#b8a0d8') });
  instances(k.group, new THREE.SphereGeometry(.0115, 16, 12), skin, 24, (i, o) => {
    const row = i < 12 ? 0 : i < 20 ? 1 : 2, n = [12, 8, 4][row], j = i - [0, 12, 20][row], t = (j % Math.ceil(n / 2)) / Math.ceil(n / 2);
    o.position.set(-.1 + t * (.095 - row * .012) + row * .012 + bump(i, 1) * .006, .031 + row * .016, .055 + (j < n / 2 ? 0 : .02 - row * .005) + bump(i, 2) * .006);
  });
  k.rod({ mat: material('#4f5a24', { roughness: .8 }), name: 'timber' }, [-.11, .04, .065], [-.135, .055, .07], .0025);
  leaf(k, material('#3d6b2c', { roughness: .5, side: THREE.DoubleSide }), [-.112, .045, .067], [-.6, .25, -.7], .05, .04, 3);
}

// Présentoir à gâteaux : caissettes plissées, crème en spirale et cerises à queue.
export function cupcakes(k, c) {
  k.lathe(c.metal, [[0, 0], [.09, .004], [.092, .009], [.03, .016], [.012, .03], [.007, .07], [.011, .11], [.007, .134], [.007, .2], [.011, .23], [.006, .254], [.004, .29], [0, .292]]);
  for (const [r, y] of [[.092, .14], [.064, .26]]) { k.lathe(c.china, [[0, y - .003], [r, y - .002], [r + .006, y + .005], [r - .002, y + .006], [0, y + .003]]); }
  mesh(k.group, new THREE.TorusGeometry(.012, .0022, 8, 24), c.metal, 0, .304, 0);
  const paper = new THREE.CylinderGeometry(.028, .021, .028, 72, 1, true), p = paper.attributes.position;
  for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), f = 1 + .06 * Math.cos(a * 18); p.setX(i, p.getX(i) * f); p.setZ(i, p.getZ(i) * f); }
  paper.computeVertexNormals();
  const swirl = new THREE.SphereGeometry(.027, 56, 40), q = swirl.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < q.count; i++) {
    v.fromBufferAttribute(q, i); const up = Math.max(0, v.y / .027), a = Math.atan2(v.z, v.x);
    const twist = 1 + .14 * Math.abs(Math.sin(a * 3.5 + up * 6)) - .07;
    q.setXYZ(i, v.x * twist * (1 - .45 * up ** 2), v.y > 0 ? up * .034 : v.y * .3, v.z * twist * (1 - .45 * up ** 2));
  }
  swirl.computeVertexNormals();
  const cup = material('#d8b48a', { roughness: .85, side: THREE.DoubleSide }), sponge = material('#b9793e', { roughness: .9 });
  const cherry = new THREE.MeshPhysicalMaterial({ color: srgb('#a80f1a'), roughness: .1, clearcoat: 1 }), stalk = material('#3f5a1e');
  for (const [n, r, y] of [[6, .062, .145], [3, .034, .265]]) {
    const spot = i => { const a = i / n * 6.283 + .3; return [Math.cos(a) * r, Math.sin(a) * r]; };
    const put = (geometry, mat, dy, colors) => instances(k.group, geometry, mat, n, (i, o) => { const [x, z] = spot(i); o.position.set(x, y + dy, z); o.rotation.y = i * 1.7; }, colors);
    put(paper, cup, .014);
    put(new THREE.SphereGeometry(.027, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, .35, 1), sponge, .026);
    put(swirl, material('#ffffff', { roughness: .4 }), .034, ['#f6c6d9', '#fbf3e4', '#f3b7c9']);
    put(new THREE.SphereGeometry(.0075, 16, 12), cherry, .07);
    put(new THREE.TorusGeometry(.008, .0008, 5, 12, 1.6).rotateZ(.9).translate(.004, 0, 0), stalk, .074);
  }
}

// Étoile de Noël : tiges, feuilles vertes puis trois verticilles de bractées pointues autour des fleurons dorés.
export function poinsettia(k, c) {
  k.lathe(material('#b5562f', { roughness: .8 }), [[0, 0], [.044, 0], [.05, .006], [.062, .076], [.07, .078], [.073, .094], [.068, .1], [.06, .098], [.058, .09], [0, .09]]);
  mesh(k.group, new THREE.CylinderGeometry(.059, .059, .004, 36), material('#3b2a1e', { roughness: 1 }), 0, .09, 0);
  const green = material('#2d6a2e', { roughness: .45, side: THREE.DoubleSide }), bract = material(c.color, { roughness: .4, side: THREE.DoubleSide }), stem = material('#4f6a2a', { roughness: .7 });
  const gold = material('#d9b23a', { roughness: .35, metalness: .4 });
  [[0, .23, 0, 1], [.052, .18, .026, .72], [-.048, .19, -.02, .78]].forEach(([x, y, z, size], head) => {
    k.rod({ mat: stem, name: 'timber' }, [x * .2, .09, z * .2], [x, y, z], .0035);
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + head; leaf(k, green, [x * .7, y - .05 - (i % 2) * .02, z * .7], [Math.cos(a), .12, Math.sin(a)], .085 * size, .046 * size, 2); }
    [[7, .085, .1], [6, .06, .45], [5, .036, 1]].forEach(([n, length, lift], ring) => {
      for (let i = 0; i < n; i++) { const a = i / n * 6.283 + ring * .5 + head; leaf(k, bract, [x, y + ring * .004, z], [Math.cos(a), lift, Math.sin(a)], length * size, length * size * .46, 0); }
    });
    for (let i = 0; i < 6; i++) mesh(k.group, new THREE.SphereGeometry(.0045 * size, 10, 8), gold, x + Math.cos(i * 1.05) * .007 * (i < 5), y + .018, z + Math.sin(i * 1.05) * .007 * (i < 5));
  });
}

// Maison en pain d'épices : murs et pignons biscuit, toit à tuiles de glace, festons, portes et fenêtres cernées.
export function gingerhouse(k, c) {
  const bread = material('#a5622c', { roughness: .8 }), icing = material('#f7f3ea', { roughness: .35 }), door = material('#5a2c12', { roughness: .7 });
  const lit = material('#3a2412', { emissive: srgb('#ffb860'), emissiveIntensity: 1.6 }), pitch = Math.atan2(.052, .0725), slope = .0725 / Math.cos(pitch);
  const line = (points, r = .0022, closed = false) => mesh(k.group, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => V(...p)), closed, 'catmullrom', 0), Math.max(8, points.length * 6), r, 8, closed), icing);
  mesh(k.group, new THREE.CylinderGeometry(.11, .112, .008, 48), material('#fbfaf6', { roughness: .9 }), 0, .004, 0);
  const front = new THREE.Shape(); [[-.065, 0], [.065, 0], [.065, .07], [0, .117], [-.065, .07]].forEach(([x, y], i) => front[i ? 'lineTo' : 'moveTo'](x, y)); front.closePath();
  mesh(k.group, new THREE.ExtrudeGeometry(front, { depth: .108, bevelEnabled: true, bevelSize: .0015, bevelThickness: .0015, bevelSegments: 2 }).translate(0, 0, -.054), bread, 0, .008, 0);
  for (const s of [-1, 1]) {
    const roof = new THREE.Group(); roof.position.set(s * .0368, .107, 0); roof.rotation.z = -s * pitch; k.group.add(roof);
    mesh(roof, new THREE.BoxGeometry(slope + .012, .009, .142), bread, 0, 0, 0);
    // Tuiles : rangées de demi-disques de glace, du bas vers le faîte.
    instances(roof, new THREE.CylinderGeometry(.0105, .0105, .0028, 18), icing, 42, (i, o) => {
      const row = Math.floor(i / 7), col = i % 7; o.position.set(s * (slope / 2 - .006 - row * .015), .0055 + row * .0006, (col - 3) * .0195 + (row % 2) * .006 - .003);
    });
    for (const z of [-.072, .072]) line([[0, .138, z], [s * .078, .082, z]], .0036);
  }
  line([[0, .137, -.074], [0, .137, .074]], .0055);
  for (const x of [-.066, .066]) for (const z of [-.055, .055]) line([[x, .01, z], [x, .076, z]], .003);
  const arch = [[-.016, .008, .0575], [-.016, .042, .0575], [0, .056, .0575], [.016, .042, .0575], [.016, .008, .0575]];
  mesh(k.group, new THREE.BoxGeometry(.03, .04, .004), door, 0, .028, .0555); mesh(k.group, new THREE.CircleGeometry(.015, 24, 0, Math.PI), door, 0, .048, .0577); line(arch);
  mesh(k.group, new THREE.SphereGeometry(.0028, 8, 8), c.metal, .009, .03, .059);
  const window = (x, y, z, turn) => { const w = new THREE.Group(); w.position.set(x, y, z); w.rotation.y = turn; k.group.add(w);
    mesh(w, new THREE.BoxGeometry(.023, .023, .004), lit, 0, 0, 0);
    for (const [bw, bh, dx, dy] of [[.028, .003, 0, .0127], [.028, .003, 0, -.0127], [.003, .028, -.0127, 0], [.003, .028, .0127, 0], [.0018, .024, 0, 0], [.024, .0018, 0, 0]]) mesh(w, new THREE.BoxGeometry(bw, bh, .005), icing, dx, dy, .0006); };
  for (const x of [-.04, .04]) window(x, .045, .0567, 0);
  window(0, .082, .0567, 0);
  for (const s of [-1, 1]) window(s * .0667, .042, 0, s * Math.PI / 2);
  const colors = ['#e62e2e', '#ffd23a', '#2eb85c', '#3a7bff'];
  instances(k.group, new THREE.SphereGeometry(.0062, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), material('#ffffff', { roughness: .25 }), 9, (i, o) => { o.position.set(0, .141, (i - 4) * .0165); }, colors);
  for (const s of [-1, 1]) { cane(k, s * .082, .008, .05, .42, s > 0 ? Math.PI : 0); k.lathe(material('#2f6b3a', { roughness: .6 }), [[0, 0], [.014, .006], [.008, .02], [.011, .022], [0, .045]], s * .086, .008, -.035, k.group, 9); }
}
