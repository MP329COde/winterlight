// Table et goûter, suite : objets supplémentaires (maison en pain d’épices, présentoirs, fromages, jeux, village).
// Les outils de forme (bol, pile, assiette, canne, cannelures) sont ici pour éviter tout import circulaire.
import * as THREE from 'three';
import { bump, fabric, instances, material, mesh, srgb } from './props-kit.js';
import { V } from './outdoor-kit.js';

export const bowl = (r, h) => [[0, 0], [r * .45, 0], [r * .5, h * .08], [r * .85, h * .5], [r, h], [r * .96, h], [r * .8, h * .52], [r * .4, h * .14], [0, h * .12]];
export const pile = (k, geometry, mat, n, r, y, size, colors) => instances(k.group, geometry, mat, n, (i, o) => { const a = i * 2.39996, d = Math.sqrt((i % Math.ceil(n * .62) + .5) / Math.ceil(n * .62)) * r * (i < n * .62 ? 1 : .55); o.position.set(Math.cos(a) * d, y + (i < n * .62 ? 0 : size * 1.35), Math.sin(a) * d); o.rotation.set(bump(i, 1) * 6, bump(i, 2) * 6, bump(i, 3) * 6); }, colors);
export const plate = (k, mat, r, x = 0, z = 0, y = 0) => k.lathe(mat, [[0, .004], [r * .6, .002], [r * .66, .006], [r, .02], [r * .99, .024], [r * .62, .01], [0, .009]], x, y, z);
export const cane = (k, x, y, z, s, turn = 0) => { const pts = [V(0, 0), V(0, .09), V(0, .115), V(.012, .132), V(.028, .132), V(.036, .118)], g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, .006, 10), n = g.attributes.position.count, colors = new Float32Array(n * 3), red = srgb('#b3121c');
  for (let i = 0; i < n; i++) { const ring = Math.floor(i / 11), on = (ring * .22 + i % 11 / 10) % 1 < .5; colors.set(on ? [red.r, red.g, red.b] : [.95, .93, .9], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(colors, 3)); const m = mesh(k.group, g, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .25, clearcoat: 1 }), x, y, z); m.scale.setScalar(s); m.rotation.y = turn; m.rotation.z = (bump(turn, 3) - .5) * .4; };
export const fluted = (k, r, y, x, z, mat) => { const m = k.lathe(mat, [[r * .7, 0], [r, r * 1.05]], x, y, z, k.group, 18); m.material.flatShading = true; };

export const TABLETOP_MORE = {
  // Maison en pain d’épices : murs, toit glacé en prisme, fenêtres éclairées, bonbons.
  gingerhouse(k, c) {
    const bread = material('#9a5a2a', { roughness: .8 }), icing = material('#f7f3ea', { roughness: .35 }), lit = material('#3a2412', { emissive: srgb('#ffb860'), emissiveIntensity: 1.6 });
    // Murs bruns, toit à deux pans glacé (pentes à 33°), pignons glacés, porte sombre et fenêtres éclairées.
    const wall = material('#8a4a22', { roughness: .85 }), door = material('#4a2410', { roughness: .8 }), pitch = Math.atan2(.048, .0725), slope = .0725 / Math.cos(pitch);
    mesh(k.group, new THREE.BoxGeometry(.13, .07, .11), wall, 0, .035, 0);
    for (const s of [-1, 1]) mesh(k.group, new THREE.BoxGeometry(slope + .01, .012, .17), icing, s * .0362, .094, 0).rotation.z = -s * pitch;
    for (const z of [-.0555, .0555]) { const gable = new THREE.Shape(); gable.moveTo(-.0725, 0); gable.lineTo(.0725, 0); gable.lineTo(0, .048); gable.closePath();
      mesh(k.group, new THREE.ExtrudeGeometry(gable, { depth: .006, bevelEnabled: false }).translate(0, 0, -.003), icing, 0, .07, z); }
    mesh(k.group, new THREE.BoxGeometry(.028, .04, .006), door, 0, .02, .0555);
    for (const x of [-.04, .04]) mesh(k.group, new THREE.BoxGeometry(.022, .022, .006), lit, x, .045, .0555);
    instances(k.group, new THREE.SphereGeometry(.0065, 10, 8), material('#ffffff', { roughness: .3 }), 22, (i, o) => {
      const side = i % 2 ? 1 : -1; o.position.set((bump(i, 1) - .5) * .12, .085 + bump(i, 2) * .02, side * .054 * (i % 4 < 2 ? 1 : .5)); o.position.y -= (i % 3) * .004;
    }, ['#e62e2e', '#ffd23a', '#2eb85c', '#ffffff', '#3a7bff']);
  },
  // Présentoir à gâteaux : deux étages sur tige, caissettes et crème.
  cupcakes(k, c) {
    k.lathe(c.metal, [[.008, 0], [.008, .2], [.004, .2], [.004, .21], [0, .21]]);
    k.lathe(c.metal, [[0, 0], [.09, .004], [.09, .008], [.02, .012], [0, .014]]); mesh(k.group, new THREE.CylinderGeometry(.09, .09, .006, 40), c.china, 0, .14, 0);
    mesh(k.group, new THREE.CylinderGeometry(.06, .06, .006, 40), c.china, 0, .26, 0);
    const paper = material('#f3e0c7', { roughness: .8 }), cream = material('#f6c6d9', { roughness: .45 }), cherry = material('#b3121c', { roughness: .2 });
    const at = (n, r, y) => (i, o) => { const a = i / n * 6.283 + bump(i, 4) * .4; o.position.set(Math.cos(a) * r, y, Math.sin(a) * r); };
    for (const [n, r, y] of [[6, .06, .14], [3, .03, .26]]) {
      const pick = at(n, r, y);
      instances(k.group, new THREE.CylinderGeometry(.03, .022, .03, 24, 1, true), paper, n, (i, o) => { pick(i, o); o.position.y += .015; });
      instances(k.group, new THREE.SphereGeometry(.026, 20, 12), cream, n, (i, o) => { pick(i, o); o.position.y += .036; o.scale.set(1, .75, 1); });
      instances(k.group, new THREE.SphereGeometry(.007, 10, 8), cherry, n, (i, o) => { pick(i, o); o.position.y += .06; });
    }
  },
  // Bocal en verre : sucres d’orge (cane) et bonbons ronds au fond.
  candyjar(k, c) {
    k.lathe(k.glass(.2), [[0, 0], [.06, 0], [.066, .01], [.07, .11], [.06, .15], [.045, .17], [.036, .19], [.036, .195], [0, .195]]);
    k.lathe(c.metal, [[0, .19], [.04, .19], [.04, .21], [.02, .22], [0, .22]]);
    instances(k.group, new THREE.SphereGeometry(.012, 12, 8), material('#ffffff', { roughness: .3 }), 40, (i, o) => {
      const a = bump(i, 1) * 6.283, r = Math.sqrt(bump(i, 2)) * .05; o.position.set(Math.cos(a) * r, .012 + bump(i, 3) * .03, Math.sin(a) * r);
    }, ['#e62e2e', '#ffd23a', '#2eb85c', '#ffffff', '#3a7bff']);
    for (let i = 0; i < 8; i++) cane(k, Math.cos(i * .8) * .03, .03 + bump(i, 5) * .03, Math.sin(i * .8) * .03, .9, i * .7);
  },
  // Planche : trois fromages en coin, couteau et grappe de raisin.
  cheese(k, c) {
    k.box(c.wood, .3, .02, .2, 0, .01, 0);
    const shape = new THREE.Shape(); shape.moveTo(0, 0); shape.lineTo(.1, 0); shape.lineTo(0, .05); shape.closePath();
    const wedge = new THREE.ExtrudeGeometry(shape, { depth: .08, bevelEnabled: false }).translate(-.05, 0, -.04), cheese = material('#f2c14e', { roughness: .6 });
    for (const [x, z, a] of [[-.08, -.04, 0], [.02, .05, 1.2], [.08, -.05, -.5]]) { const m = mesh(k.group, wedge, cheese, x, .02, z); m.rotation.y = a; }
    mesh(k.group, new THREE.BoxGeometry(.09, .002, .014), k.iron('#c9ced4'), .1, .024, .06).rotation.y = .4;
    mesh(k.group, new THREE.BoxGeometry(.05, .012, .02), material('#5a3b25', { roughness: .5 }), .15, .03, .08).rotation.y = .4;
    instances(k.group, new THREE.SphereGeometry(.011, 12, 8), material('#5b2a6e', { roughness: .35 }), 18, (i, o) => {
      const row = Math.floor(i / 6), col = i % 6; o.position.set(-.1 + col * .018 + bump(i, 1) * .004, .03 + row * .018, .1 + bump(i, 2) * .01 - row * .004);
    });
  },
  // Bol de noix : coque, cerneaux et noisettes.
  nuts(k, c) {
    k.lathe(c.china, bowl(.11, .07));
    const shell = material('#8a5a33', { roughness: .6 });
    instances(k.group, new THREE.SphereGeometry(.018, 14, 10), shell, 16, (i, o) => { const a = i * 2.39996, d = Math.sqrt((i + .5) / 16) * .07; o.position.set(Math.cos(a) * d, .07 + bump(i, 1) * .01, Math.sin(a) * d); o.scale.set(1, .7, .9); o.rotation.set(bump(i, 2) * 6, bump(i, 3) * 6, 0); });
    instances(k.group, new THREE.SphereGeometry(.009, 10, 8), material('#c08a4e', { roughness: .7 }), 8, (i, o) => { o.position.set((bump(i, 4) - .5) * .06, .085, (bump(i, 5) - .5) * .06); });
  },
  // Étoile de Noël en pot : deux couronnes de bractées (c.color), feuilles vertes.
  poinsettia(k, c) {
    k.lathe(material('#b5562f', { roughness: .8 }), [[.035, 0], [.05, .004], [.06, .05], [.068, .09], [.072, .095], [.066, .1], [.06, .1], [.064, .09], [0, .09]]);
    mesh(k.group, new THREE.CylinderGeometry(.06, .06, .004, 36), material('#3b2a1e', { roughness: 1 }), 0, .09, 0);
    const leaf = material('#2d6a2e', { roughness: .5 }), bract = material(c.color, { roughness: .4, side: THREE.DoubleSide });
    const dir = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    // Feuilles vertes le long des tiges, puis deux couronnes de bractées penchées vers l’extérieur.
    instances(k.group, new THREE.SphereGeometry(.03, 12, 8), leaf, 16, (i, o) => { const a = i * 2.4, d = .02 + bump(i, 1) * .03; o.position.set(Math.cos(a) * d, .12 + bump(i, 2) * .08, Math.sin(a) * d); o.scale.set(.35, 1, .18); o.quaternion.setFromUnitVectors(up, dir.set(Math.cos(a), .5, Math.sin(a)).normalize()); });
    for (const [n, r, y, s] of [[7, .075, .19, .055], [7, .05, .27, .045]]) instances(k.group, new THREE.SphereGeometry(1, 16, 10), bract, n, (i, o) => {
      const a = i / n * 6.283 + (y > .2 ? .4 : 0); o.position.set(Math.cos(a) * r, y, Math.sin(a) * r); o.scale.set(s * .35, s, s * .12);
      o.quaternion.setFromUnitVectors(up, dir.set(Math.cos(a) * .9, .9, Math.sin(a) * .9).normalize());
    });
    k.ball(material('#f7d75a', { roughness: .4 }), .012, 0, .3, 0);
  },
  // Vase de houx : rameaux à feuilles piquantes et baies rouges.
  vase(k, c) {
    k.lathe(c.china, [[0, 0], [.04, 0], [.06, .05], [.07, .12], [.05, .2], [.03, .23], [.04, .24], [.035, .25], [0, .25]]);
    const twig = material('#4a3322', { roughness: .7 }), leaf = material('#1f5130', { roughness: .45 }), berry = new THREE.MeshPhysicalMaterial({ color: srgb('#c81d25'), roughness: .2, clearcoat: 1 });
    const curves = [[[0, .2, 0], [.02, .3, .02], [.05, .38, .03]], [[0, .2, 0], [-.03, .3, -.01], [-.07, .36, -.03]], [[0, .2, 0], [.01, .32, -.04], [.02, .4, -.08]]].map(p => new THREE.CatmullRomCurve3(p.map(([x, y, z]) => V(x, y, z))));
    curves.forEach(curve => mesh(k.group, new THREE.TubeGeometry(curve, 24, .004, 8), twig));
    instances(k.group, new THREE.SphereGeometry(.018, 12, 8), leaf, 24, (i, o) => { curves[i % 3].getPointAt(.35 + bump(i, 1) * .65, o.position); o.position.x += (bump(i, 2) - .5) * .03; o.scale.set(1.8, .22, 1); o.rotation.set(bump(i, 3) * 6, bump(i, 4) * 6, 0); });
    instances(k.group, new THREE.SphereGeometry(.007, 10, 8), berry, 14, (i, o) => { curves[i % 3].getPointAt(.5 + bump(i, 5) * .5, o.position); o.position.x += .006; });
  },
  // Coupe de pommes de pin : une dizaine de pommes de pin sur une coupe en bois.
  pineconebowl(k, c) {
    k.lathe(c.china, bowl(.13, .06));
    pile(k, new THREE.SphereGeometry(.022, 12, 8), material('#7a4e2b', { roughness: .7 }), 16, .08, .03, .02);
  },
  // Sablier : cadre en bois, deux ampoules de verre, sable.
  hourglass(k, c) {
    const sand = material('#e2b96a', { roughness: .9 });
    k.box(c.wood, .11, .012, .11, 0, .006, 0); k.box(c.wood, .11, .012, .11, 0, .2, 0);
    for (const [x, z] of [[-.04, -.04], [.04, -.04], [-.04, .04], [.04, .04]]) k.rod(c.wood, [x, .012, z], [x, .194, z], .006);
    k.lathe(k.glass(.25), [[0, 0], [.03, 0], [.035, .04], [.03, .07], [.006, .095], [.03, .12], [.035, .15], [.03, .18], [0, .18]], 0, .012, 0);
    k.lathe(sand, [[0, 0], [.026, 0], [.02, .05], [.004, .072], [0, .072]], 0, .014, 0);
    k.lathe(sand, [[0, 0], [.004, 0], [.018, .04], [.024, .06], [0, .06]], 0, .112, 0);
  },
  // Boîte à musique : couvercle ouvert, plateau en laiton et danseuse qui tourne.
  musicbox(k, c) {
    k.box(c.wood, .16, .07, .1, 0, .035, 0);
    const hinge = new THREE.Group(); hinge.position.set(0, .07, -.05); k.group.add(hinge); hinge.rotation.x = -1.3;
    mesh(hinge, new THREE.BoxGeometry(.16, .008, .1), c.wood.mat, 0, 0, .05);
    mesh(k.group, new THREE.CylinderGeometry(.035, .035, .004, 36), c.metal, 0, .072, 0);
    const figure = new THREE.Group(); figure.position.set(0, .074, 0); k.group.add(figure);
    mesh(figure, new THREE.LatheGeometry([new THREE.Vector2(.001, 0), new THREE.Vector2(.012, 0), new THREE.Vector2(.02, .03), new THREE.Vector2(.008, .05), new THREE.Vector2(.001, .05)], 24), material(c.color, { roughness: .4 }));
    k.ball(material('#f2d2b0', { roughness: .5 }), .008, 0, .062, 0, figure);
    k.motions.push(time => { figure.rotation.y = time * 1.6; });
  },
  // Gramophone : socle en bois, bras et pavillon en laiton, disque qui tourne.
  gramophone(k, c) {
    const disc = new THREE.Group(); disc.position.set(0, .034, 0); k.group.add(disc);
    mesh(disc, new THREE.CylinderGeometry(.06, .06, .002, 48), material('#141414', { roughness: .3 }));
    mesh(disc, new THREE.CylinderGeometry(.018, .018, .003, 24), material('#b3121c'));
    k.motions.push(time => { disc.rotation.y = time * 2.2; });
    // Caisse, support arrière, col de cygne et pavillon d'un seul tenant : le pavillon prolonge le col.
    k.box(c.wood, .17, .05, .17, 0, .025, 0); disc.position.y = .056;
    k.rod({ ...c.wood, mat: c.metal }, [0, .05, -.075], [0, .13, -.085], .007);
    const spine = new THREE.CatmullRomCurve3([V(.052, .064, .02), V(.03, .085, -.045), V(0, .13, -.085), V(0, .19, -.088), V(0, .235, -.05), V(0, .262, .02), V(0, .285, .1)]);
    const horn = new THREE.TubeGeometry(spine, 90, 1, 48), at = horn.attributes.position, centre = new THREE.Vector3(), point = new THREE.Vector3();
    for (let i = 0; i < at.count; i++) {
      const u = Math.floor(i / 49) / 90, petal = 1 + .05 * Math.max(0, u - .8) * 5 * Math.cos(i % 49 / 48 * Math.PI * 16);
      spine.getPointAt(u, centre); point.fromBufferAttribute(at, i).sub(centre).multiplyScalar((.004 + .012 * u + .085 * Math.max(0, (u - .5) / .5) ** 2.6) * petal).add(centre); at.setXYZ(i, point.x, point.y, point.z);
    }
    horn.computeVertexNormals(); const brass = c.metal.clone(); brass.side = THREE.DoubleSide; mesh(k.group, horn, brass);
    k.lathe(c.metal, [[0, 0], [.012, 0], [.012, .012], [.003, .02], [0, .02]], .052, .058, .02);
    k.rod({ ...c.wood, mat: c.metal }, [.085, .03, 0], [.115, .03, 0], .003); k.rod({ ...c.wood, mat: c.metal }, [.113, .03, 0], [.113, .062, 0], .003); k.ball(c.wood.mat, .007, .113, .066);
  },
  // Lettre et enveloppe au sceau de cire, plume posée à côté.
  letters(k, c) {
    const paper = material('#f7f1e1', { roughness: .9 }), seal = material('#a3131d', { roughness: .4 });
    mesh(k.group, new THREE.BoxGeometry(.2, .002, .14), paper, -.04, .001, .02).rotation.y = .15;
    mesh(k.group, new THREE.BoxGeometry(.18, .002, .12), material('#efe6cf', { roughness: .85 }), .06, .004, -.03).rotation.y = -.3;
    for (let i = 0; i < 5; i++) mesh(k.group, new THREE.BoxGeometry(.13, .0012, .002), material('#7a8aa0'), -.05, .0035, -.04 + i * .018).rotation.y = .15;
    mesh(k.group, new THREE.CylinderGeometry(.012, .012, .002, 28), seal, .06, .0055, -.03);
    k.lathe(c.metal, [[0, 0], [.006, 0], [.006, .002], [0, .002]], .06, .006, -.03);
    const quill = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(.1, .004, .08), V(.14, .008, .03), V(.16, .02, -.04)]), 16, .002, 6);
    mesh(k.group, quill, material('#f3eee6', { roughness: .6 }));
  },
  // Échiquier 8×8 : cases en deux jeux instanciés, pièces tournées (pions, tours, cavaliers, fous, dame, roi).
  chess(k, c) {
    const s = .028, at = (col, row) => [(col - 3.5) * s, .012, (row - 3.5) * s], lathe = pts => new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), 24);
    mesh(k.group, new THREE.BoxGeometry(.25, .012, .25), c.wood.mat, 0, .006, 0);
    const tile = new THREE.BoxGeometry(s * .98, .002, s * .98), light = material('#e9dcc0', { roughness: .5 }), dark = material('#5a3520', { roughness: .5 });
    for (const [mat, odd] of [[light, 0], [dark, 1]]) instances(k.group, tile, mat, 32, (i, o) => {
      const row = Math.floor(i / 4), col = (i % 4) * 2 + ((row + odd) % 2); o.position.set((col - 3.5) * s, .013, (row - 3.5) * s);
    });
    const shapes = {
      pawn: [[.001, 0], [.022, 0], [.02, .006], [.009, .016], [.012, .03], [.008, .04], [.017, .048], [.012, .052], [0, .052]],
      rook: [[.001, 0], [.024, 0], [.02, .008], [.014, .012], [.014, .04], [.018, .046], [.018, .06], [.02, .064], [0, .064]],
      bishop: [[.001, 0], [.022, 0], [.018, .008], [.01, .02], [.012, .04], [.02, .06], [.008, .075], [0, .082]],
      queen: [[.001, 0], [.024, 0], [.02, .008], [.01, .02], [.014, .05], [.022, .068], [.02, .07], [.008, .082], [0, .086]],
      king: [[.001, 0], [.024, 0], [.02, .008], [.01, .02], [.012, .05], [.02, .062], [.006, .07], [.005, .08], [0, .085]]
    };
    const knightBase = lathe([[.001, 0], [.02, 0], [.016, .01], [.01, .02], [0, .02]]), knightHead = new THREE.BoxGeometry(.012, .03, .022).translate(0, .035, 0).rotateZ(-.3);
    const side = (mat, back, pawnRow) => {
      instances(k.group, lathe(shapes.pawn), mat, 8, (i, o) => o.position.set(...at(i, pawnRow)));
      for (const [name, cols] of [['rook', [0, 7]], ['knight', [1, 6]], ['bishop', [2, 5]], ['queen', [3]], ['king', [4]]]) {
        const pos = (i, o) => o.position.set(...at(cols[i], back));
        if (name === 'knight') { instances(k.group, knightBase, mat, cols.length, pos); instances(k.group, knightHead, mat, cols.length, pos); }
        else instances(k.group, lathe(shapes[name]), mat, cols.length, pos);
      }
    };
    side(material('#f2ece0', { roughness: .35 }), 7, 6); side(material('#2a1d16', { roughness: .35 }), 0, 1);
  },
  // Mini village : cinq maisons éclairées, sapins enneigés, sol couvert de neige.
  minivillage(k, c) {
    k.box(c.wood, .26, .012, .2, 0, .006, 0);
    mesh(k.group, new THREE.BoxGeometry(.25, .003, .19), material('#ffffff', { roughness: .9 }), 0, .0135, 0);
    const wall = material('#e8dcc8', { roughness: .8 }), roof = material('#7a3a2a', { roughness: .6 }), snow = material('#ffffff', { roughness: .6 }), lit = material('#3a2412', { emissive: srgb('#ffb55a'), emissiveIntensity: 1.8 });
    for (const [x, z, w, h] of [[-.085, -.05, .035, .05], [-.02, -.06, .03, .042], [.05, -.04, .04, .055], [-.07, .05, .03, .045], [.03, .05, .035, .04]]) {
      const top = .012 + h;
      mesh(k.group, new THREE.BoxGeometry(w, h, w), wall, x, .012 + h / 2, z);
      mesh(k.group, new THREE.ConeGeometry(w * .8, .028, 4).rotateY(Math.PI / 4), roof, x, top + .014, z);
      mesh(k.group, new THREE.ConeGeometry(w * .42, .01, 4).rotateY(Math.PI / 4), snow, x, top + .029, z);
      mesh(k.group, new THREE.BoxGeometry(.008, .01, .002), lit, x, .012 + h * .55, z + w / 2 + .001);
      mesh(k.group, new THREE.BoxGeometry(.008, .01, .002), lit, x + w / 4, .012 + h * .3, z - w / 2 - .001);
    }
    const pine = material('#2c5a35', { roughness: .7 }), trees = [[.1, -.07], [-.11, .0], [.11, .07], [.0, .08], [-.02, -.09], [-.12, -.09]];
    instances(k.group, new THREE.ConeGeometry(.012, .045, 8), pine, trees.length, (i, o) => o.position.set(trees[i][0], .012 + .0225, trees[i][1]));
    instances(k.group, new THREE.ConeGeometry(.0065, .014, 8), snow, trees.length, (i, o) => o.position.set(trees[i][0], .012 + .05, trees[i][1]));
  },
  // Pile de livres et lunettes rondes posées dessus.
  stackedbooks(k, c) {
    let y = 0;
    for (const [hex, w, h, d, rot] of [['#7a1e2b', .16, .024, .11, 0], ['#2c4a6b', .14, .02, .1, .02], ['#c9a24a', .15, .03, .11, -.03], ['#2f5a3a', .13, .018, .095, .01]]) {
      mesh(k.group, new THREE.BoxGeometry(w, h, d), material(hex, { roughness: .7 }), 0, y + h / 2, 0).rotation.y = rot;
      y += h;
    }
    for (const x of [-.024, .024]) {
      mesh(k.group, new THREE.TorusGeometry(.017, .0012, 8, 28).rotateX(Math.PI / 2), c.metal, x, y + .002, 0);
      mesh(k.group, new THREE.CircleGeometry(.016, 28).rotateX(-Math.PI / 2), k.glass(.3), x, y + .0025, 0);
    }
    mesh(k.group, new THREE.BoxGeometry(.012, .0012, .0012), c.metal, 0, y + .002, 0);
    for (const x of [-.05, .05]) mesh(k.group, new THREE.BoxGeometry(.06, .0012, .0012), c.metal, x, y + .002, 0);
  },
};
