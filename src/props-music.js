// Instruments de musique (élément « toy ») : piano, guitare, violon, harpe, trompette.
import * as THREE from 'three';
import { instances, material, mesh } from './props-kit.js';
import { V } from './outdoor-kit.js';

const tube = (parent, points, r, mat, closed = false, n = 90) => mesh(parent, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed), n, r, 12, closed), mat);
// Caisse d'instrument : demi-contour [x, y] lissé, puis symétrique.
function bodyShape(half) {
  const right = new THREE.CatmullRomCurve3(half.map(([x, y]) => V(x, y))).getPoints(70), s = new THREE.Shape();
  [...right, ...right.slice(1, -1).reverse().map(p => V(-p.x, p.y))].forEach((p, i) => s[i ? 'lineTo' : 'moveTo'](p.x, p.y)); s.closePath(); return s;
}
const solid = (parent, shape, depth, mat, z, bevel = .006) => mesh(parent, new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4 }), mat, 0, 0, z);
const varnish = mat => { const m = new THREE.MeshPhysicalMaterial(); THREE.MeshStandardMaterial.prototype.copy.call(m, mat); m.clearcoat = .8; m.clearcoatRoughness = .15; m.roughness = .4; return m; };

export const MUSIC = {
  // Piano droit : 52 touches blanches, 36 noires, pupitre, pédales, tabouret.
  piano(k, c) {
    const b = { mat: c.lacquer(c.hex), name: 'timber' }, brass = { mat: c.metal, name: 'timber' };
    k.box(b, 1.4, 1.14, .3, 0, .6, -.13); k.box(b, 1.46, .035, .36, 0, 1.185, -.12); k.box(b, 1.4, .1, .3, 0, .6, .14); k.box(b, 1.4, .05, .36, 0, .055, -.1);
    for (const s of [-1, 1]) { k.box(b, .06, .2, .3, s * .67, .69, .14); k.box(b, .06, .55, .07, s * .66, .28, .24); k.box(b, .09, .05, .5, s * .66, .025, .05); }
    const w = 1.26 / 52, ivory = new THREE.MeshPhysicalMaterial({ color: 0xf4efe2, roughness: .25, clearcoat: .6 });
    instances(k.group, new THREE.BoxGeometry(w * .93, .022, .15), ivory, 52, (i, o) => o.position.set(-.63 + (i + .5) * w, .665, .195));
    // Le clavier commence au la : une noire suit la, do, ré, fa et sol.
    const black = Array.from({ length: 51 }, (_, i) => i).filter(i => [0, 2, 3, 5, 6].includes(i % 7));
    instances(k.group, new THREE.BoxGeometry(w * .55, .02, .095), c.lacquer('#0f0d0c'), black.length, (i, o) => o.position.set(-.63 + (black[i] + 1) * w, .684, .167));
    k.box({ mat: material(c.ribbon, { roughness: 1 }), name: 'timber' }, 1.27, .006, .01, 0, .679, .117); const lid = k.box(b, 1.28, .15, .018, 0, .765, .085); lid.rotation.x = -.18;
    for (const s of [-1, 1]) k.box(b, .5, .02, .012, s * .32, 1.06, .025); const rest = k.box(b, .6, .24, .014, 0, .97, .06); rest.rotation.x = -.2; k.box(b, .6, .018, .05, 0, .86, .095);
    for (const s of [-1, 1]) { const page = mesh(k.group, new THREE.PlaneGeometry(.16, .21), material('#f3ecd9', { side: THREE.DoubleSide }), s * .081, .975, .076); page.rotation.set(-.2, -s * .08, 0); for (let i = 0; i < 25; i++) mesh(page, new THREE.PlaneGeometry(.13, .001), material('#3a342c'), 0, .08 - Math.floor(i / 5) * .036 - (i % 5) * .0045, .001).castShadow = false;
      for (let i = 0; i < 22; i++) mesh(page, new THREE.CircleGeometry(.0028, 10), material('#1d1915'), -.058 + (i * 37 % 60) / 520, .078 - (i % 5) * .036 - c.bump(i, s + 3) * .016, .0015).castShadow = false; }
    for (const x of [-.1, 0, .1]) k.box(brass, .03, .012, .12, x, .06, .11);
    for (const x of [-.24, .24]) for (const z of [.5, .72]) k.rod(b, [x, 0, z], [x * .9, .4, z], .016); k.box(b, .56, .04, .3, 0, .42, .61); k.box({ mat: material(c.ribbon, { roughness: .85 }), name: 'timber' }, .53, .05, .28, 0, .463, .61, { bevel: .02 });
  },
  // Guitare folk sur son pied.
  guitar(k, c) {
    const g = new THREE.Group(); g.position.set(0, .09, 0); g.rotation.x = -.16; k.group.add(g); const top = varnish(c.wood.mat), dark = c.lacquer('#2a1710'), board = { mat: material('#241811', { roughness: .5 }), name: 'timber' };
    const s = bodyShape([[0, 0], [.12, .008], [.2, .09], [.185, .19], [.122, .275], [.14, .36], [.13, .43], [.06, .475], [0, .478]]); solid(g, s, .09, dark, -.05); solid(g, s, .002, top, .045, .002);
    const hole = mesh(g, new THREE.CircleGeometry(.05, 48), material('#0d0907'), 0, .315, .05); hole.castShadow = false; for (const r of [.055, .062]) mesh(g, new THREE.TorusGeometry(r, .0016, 6, 64), c.lacquer('#e9dcc0'), 0, .315, .05);
    k.box(board, .15, .024, .012, 0, .13, .055, {}, g); k.box(c.wood, .052, .44, .026, 0, .63, .04, {}, g); k.box(board, .05, .5, .008, 0, .61, .056, {}, g); for (let i = 0; i < 17; i++) k.box({ mat: c.metal, name: 'timber' }, .05, .0018, .0025, 0, .85 - .5 * (1 - Math.pow(2, -i / 12)) * 1.5, .061, { bevel: .0002 }, g);
    const head = k.box(c.wood, .068, .14, .016, 0, .92, .036, {}, g); head.rotation.x = -.14;
    for (let i = 0; i < 6; i++) { const x = (i - 2.5) * .0076; k.rod({ mat: c.metal, name: 'timber' }, [x * 1.4, .13, .063], [x, .86, .064], .0007, { sides: 5 }, g); const p = i < 3 ? -1 : 1, y = .885 + (i % 3) * .035; k.rod({ mat: c.metal, name: 'timber' }, [p * .03, y, .036], [p * .052, y, .036], .003, {}, g); k.ball(c.lacquer('#e9dcc0'), .008, p * .056, y, .036, g); }
    for (const q of [-1, 1]) { k.rod({ mat: c.iron, name: 'timber' }, [q * .15, 0, .1], [q * .1, .1, .06], .007); k.rod({ mat: c.iron, name: 'timber' }, [q * .1, .1, .06], [q * .06, .34, -.14], .007); k.rod({ mat: c.iron, name: 'timber' }, [q * .06, .34, -.14], [q * .15, 0, -.26], .007); k.rod({ mat: c.iron, name: 'timber' }, [q * .1, .085, .1], [q * .1, .085, -.06], .008); }
  },
  // Violon et son archet, sur un petit chevalet.
  violin(k, c) {
    const g = new THREE.Group(); g.position.y = .05; g.rotation.x = -.18; k.group.add(g); const top = varnish(c.wood.mat), ebony = { mat: c.lacquer('#17110e'), name: 'timber' };
    const s = bodyShape([[0, 0], [.07, .006], [.103, .06], [.1, .105], [.088, .122], [.062, .155], [.062, .195], [.079, .222], [.083, .27], [.055, .335], [0, .345]]); solid(g, s, .03, top, -.015);
    for (const q of [-1, 1]) { tube(g, [V(q * .03, .215, .0215), V(q * .038, .205, .022), V(q * .036, .175, .022), V(q * .044, .145, .022), V(q * .05, .135, .0215)], .002, ebony.mat, false, 30); k.ball(ebony.mat, .0038, q * .029, .211, .021, g); k.ball(ebony.mat, .0045, q * .052, .139, .021, g); }
    k.box(ebony, .034, .27, .008, 0, .36, .034, {}, g).rotation.x = .02; k.box(c.wood, .024, .15, .02, 0, .41, .017, {}, g); k.box(c.wood, .045, .03, .004, 0, .165, .036, {}, g); const tail = mesh(g, new THREE.CylinderGeometry(.018, .009, .1, 24), ebony.mat, 0, .07, .032); tail.scale.z = .25;
    k.box(c.wood, .022, .065, .024, 0, .515, .012, {}, g); tube(g, Array.from({ length: 22 }, (_, i) => V(0, .555 + Math.sin(i * .5) * (.02 - i * .0008), .008 + Math.cos(i * .5) * (.02 - i * .0008))), .0075, top, false, 80);
    for (let i = 0; i < 4; i++) { const x = (i - 1.5) * .0065, q = i % 2 ? 1 : -1, y = .5 + i * .012; k.rod({ mat: c.metal, name: 'timber' }, [x * 1.3, .1, .036], [x * 1.4, .165, .053], .0006, { sides: 5 }, g); k.rod({ mat: c.metal, name: 'timber' }, [x * 1.4, .165, .053], [x * .7, .49, .036], .0006, { sides: 5 }, g); k.rod(ebony, [0, y, .012], [q * .04, y, .012], .003, {}, g); k.ball(ebony.mat, .0075, q * .043, y, .012, g).scale.x = .6; }
    k.rod(c.wood, [.15, .005, .09], [.08, .7, -.09], .0035); k.rod({ mat: material('#efe8d8'), name: 'timber' }, [.137, .02, .1], [.071, .69, -.075], .0022, { sides: 6 }); k.box(ebony, .018, .04, .016, .142, .045, .09).rotation.x = -.25;
    for (const q of [-1, 1]) { k.rod(c.wood, [q * .1, 0, .08], [q * .04, .4, -.09], .008); k.rod(c.wood, [q * .083, .045, .075], [q * .083, .05, -.02], .006); } k.rod(c.wood, [0, 0, -.24], [0, .4, -.09], .008); k.rod(c.wood, [-.088, .05, .02], [.088, .05, .02], .007);
  },
  // Harpe : colonne, console en col de cygne, caisse et vingt-quatre cordes.
  harp(k, c) {
    const gold = c.lacquer(c.hex), g = { mat: gold, name: 'timber' }; k.box(g, .56, .06, .3, 0, .03, 0, { bevel: .02 }); k.box(g, .42, .05, .22, 0, .08, 0, { bevel: .015 });
    k.lathe(gold, [[0, 0], [.045, 0], [.05, .03], [.03, .05], [.024, .1], [.024, 1.02], [.034, 1.05], [.036, 1.1], [.05, 1.14], [.04, 1.17], [0, 1.18]], -.24, .1, 0); for (let i = 0; i < 8; i++) { const a = i * .785; k.rod(g, [-.24 + Math.cos(a) * .024, .22, Math.sin(a) * .024], [-.24 + Math.cos(a) * .024, 1.1, Math.sin(a) * .024], .005); }
    const neck = new THREE.CatmullRomCurve3([V(-.24, 1.23), V(-.13, 1.25), V(-.02, 1.13), V(.1, 1.02), V(.22, 1.03), V(.29, .96)]); for (const z of [-.012, .012]) mesh(k.group, new THREE.TubeGeometry(neck, 90, .024, 14), gold, 0, 0, z); tube(k.group, Array.from({ length: 18 }, (_, i) => V(-.24 + Math.sin(i * .5) * (.05 - i * .0025), 1.29 - Math.cos(i * .5) * (.05 - i * .0025))), .013, gold);
    const low = V(-.17, .12), high = V(.29, .97), board = high.clone().sub(low), boxy = mesh(k.group, new THREE.CylinderGeometry(.045, .11, board.length(), 32), varnish(c.wood.mat)); boxy.position.copy(low).addScaledVector(board, .5); boxy.quaternion.setFromUnitVectors(V(0, 1, 0), board.clone().normalize()); boxy.translateX(.035);
    for (let i = 0; i < 24; i++) { const t = .06 + i / 23 * .84, foot = low.clone().addScaledVector(board, t), up = neck.getPoint(Math.min(.98, .1 + t * .92)); if (up.y - foot.y > .02) { const hex = i % 7 === 0 ? '#b3202a' : i % 7 === 3 ? '#20252e' : '#e9e1d0'; k.rod({ mat: material(hex, { roughness: .4 }), name: 'timber' }, foot.toArray(), [foot.x + (up.x - foot.x) * .55, up.y, 0], .0014, { sides: 6 }); } }
  },
  // Trompette posée sur son support.
  trumpet(k, c) {
    const m = c.metal, y = .17, brass = { mat: m, name: 'timber' }; k.lathe(c.wood.mat, [[0, 0], [.075, 0], [.08, .01], [.07, .025], [0, .025]], .03); for (const x of [-.05, .1]) { k.rod(c.wood, [.03, .02, 0], [x, .118, 0], .007); }
    k.rod(c.wood, [-.05, .118, 0], [.1, .118, 0], .007);
    const bell = mesh(k.group, new THREE.LatheGeometry([[.0065, 0], [.0075, .08], [.011, .13], [.02, .175], [.036, .2], [.06, .213], [.0615, .2135], [.0585, .211], [.034, .197], [.018, .172]].map(p => new THREE.Vector2(...p)), 64).rotateZ(-Math.PI / 2), m, .1, y, 0); bell.material = m.clone(); bell.material.side = THREE.DoubleSide;
    const loop = [V(.1, y), V(-.12, y), V(-.16, y - .005), V(-.178, y - .022), V(-.16, y - .04), V(-.12, y - .045), V(.13, y - .045), V(.158, y - .04), V(.17, y - .024), V(.156, y - .006)]; tube(k.group, loop, .0062, m, false, 160);
    k.rod(brass, [.15, y - .006, 0], [-.24, y - .006, .02], .0055); k.lathe(m, [[.004, 0], [.0055, .022], [.013, .034], [.0135, .042], [.01, .042], [.004, .032]], -.235, y - .006, .02).rotation.z = Math.PI / 2;
    for (let i = 0; i < 3; i++) { const x = -.045 + i * .027; k.lathe(m, [[0, 0], [.0115, 0], [.0115, .006], [.0105, .008], [.0105, .096], [.0118, .098], [.0118, .106], [.003, .108], [.003, .124], [.0095, .125], [.0095, .13], [0, .131]], x, y - .078, .004); k.ball(c.lacquer('#f2eadb'), .0065, x, y + .053, .004).scale.y = .3; }
    for (const x of [-.09, .06]) k.rod(brass, [x, y, 0], [x, y - .045, 0], .003); mesh(k.group, new THREE.TorusGeometry(.012, .0022, 8, 28), m, .06, y - .062, 0);
  }
};
