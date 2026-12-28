// Jouets, suite : montgolfière, cerf-volant, circuit de billes et poste de radio.
import * as THREE from 'three';
import { fabric, material, mesh, srgb } from './props-kit.js';
import { V } from './outdoor-kit.js';
import { MUSIC } from './props-music.js';

export const TOYS_MORE = {
  ...MUSIC,
  // Montgolfière à douze fuseaux, nacelle d'osier, sur une tige.
  balloon(k, c) {
    k.lathe(c.wood.mat, [[0, 0], [.1, 0], [.105, .012], [.09, .028], [0, .028]]); k.rod({ mat: c.metal, name: 'timber' }, [0, .02, 0], [0, .2, 0], .004);
    const g = new THREE.Group(); g.position.y = .2; k.group.add(g);
    const outline = new THREE.CatmullRomCurve3([V(.045, .2), V(.1, .27), V(.185, .4), V(.2, .5), V(.15, .6), V(.07, .643), V(.001, .65)]).getPoints(40).map(p => new THREE.Vector2(p.x, p.y));
    const cloth = [c.hex, c.accent].map(hex => new THREE.MeshPhysicalMaterial({ color: srgb(hex), roughness: .5, sheen: .5, side: THREE.DoubleSide }));
    for (let i = 0; i < 12; i++) mesh(g, new THREE.LatheGeometry(outline, 6, i * Math.PI / 6, Math.PI / 6), cloth[i % 2]);
    const ring = (r, y, mat, t) => mesh(g, new THREE.TorusGeometry(r, t, 8, 48).rotateX(Math.PI / 2), mat, 0, y, 0);
    ring(.2, .49, c.lacquer(c.ribbon), .005); ring(.045, .2, c.metal, .003);
    const wicker = material('#8a6238', { roughness: .9, side: THREE.DoubleSide });
    k.lathe(wicker, [[0, 0], [.04, 0], [.05, .06], [.045, .06], [.037, .008], [0, .008]], 0, 0, 0, g); for (const y of [.015, .032, .049]) ring(.041 + y * .16, y, wicker, .003); ring(.049, .061, c.wood.mat, .005);
    for (let i = 0; i < 4; i++) { const a = i * 1.571 + .785, x = Math.cos(a), z = Math.sin(a); k.rod({ mat: material('#6d5a40', { roughness: 1 }), name: 'timber' }, [x * .047, .06, z * .047], [x * .045, .2, z * .045], .0015, {}, g); }
    k.motions.push((time, s) => { g.rotation.set(.03 * Math.sin(time * .8), .25 * Math.sin(time * .23), (.03 + .05 * Math.abs(s?.wind ?? 0)) * Math.sin(time * .63)); });
  },
  // Cerf-volant losange contre son piquet, queue à nœuds.
  kite(k, c) {
    k.lathe(c.wood.mat, [[0, 0], [.13, 0], [.13, .03], [.02, .04], [0, .04]]); k.rod(c.wood, [0, .03, 0], [0, .85, 0], .012);
    const g = new THREE.Group(); g.position.set(0, .85, .02); k.group.add(g); const top = V(0, .32), low = V(0, -.4), cloth = [c.hex, c.accent].map(hex => new THREE.MeshPhysicalMaterial({ color: srgb(hex), roughness: .55, sheen: .5, side: THREE.DoubleSide }));
    [[top, -1, 0], [top, 1, 1], [low, -1, 1], [low, 1, 0]].forEach(([tip, s, n]) => { const t = new THREE.BufferGeometry(); t.setAttribute('position', new THREE.Float32BufferAttribute([0, .06, .05, s * .27, .06, 0, tip.x, tip.y, 0], 3)); t.computeVertexNormals(); mesh(g, t, cloth[n]); });
    k.rod(c.wood, [0, .32, -.004], [0, -.4, -.004], .006, {}, g); k.rod(c.wood, [-.27, .06, -.004], [.27, .06, -.004], .006, {}, g);
    const bows = [], sat = fabric(c.ribbon, 'weave', [3, 3]);
    for (let i = 0; i < 6; i++) { const b = new THREE.Group(); g.add(b); for (const s of [-1, 1]) mesh(b, new THREE.ConeGeometry(.02, .042, 14).rotateZ(s * 1.571), sat, s * .021, 0, 0); if (i) k.rod({ mat: c.wood.mat, name: 'timber' }, [0, 0, 0], [0, .072, 0], .0015, {}, b); bows.push(b); }
    k.motions.push((time, s) => { const w = 1 + Math.abs(s?.wind ?? 0); g.rotation.z = .05 * w * Math.sin(time * 1.1); bows.forEach((b, i) => { b.position.set(.012 * (i + 1) * Math.sin(time * 2 - i * .8), -.41 - i * .067, .012 * i * Math.cos(time * 1.7 - i * .7)); b.rotation.z = .25 * Math.sin(time * 2 - i * .8); }); });
  },
  // Circuit : trois rampes croisées, une bille descend en boucle.
  marble(k, c) {
    k.box(c.wood, .62, .025, .2, 0, .0125, 0); for (const s of [-1, 1]) for (const z of [-.06, .06]) k.box(c.wood, .024, .56, .024, s * .28, .3, z);
    const ramps = [[-.25, .5, .23, .42], [.25, .35, -.23, .27], [-.25, .2, .23, .12]];
    for (const [x0, y0, x1, y1] of ramps) { const m = V((x0 + x1) / 2, (y0 + y1) / 2), a = Math.atan2(y1 - y0, x1 - x0) + (x1 < x0 ? Math.PI : 0), l = Math.hypot(x1 - x0, y1 - y0); for (const [w, h, y, z] of [[l, .01, -.005, 0], [l, .028, .009, .03], [l, .028, .009, -.03]]) { const p = k.box(c.wood, w, h, z ? .008 : .06, m.x, m.y + y, z); p.rotation.z = a; } }
    const glass = hex => new THREE.MeshPhysicalMaterial({ color: srgb(hex), roughness: .06, clearcoat: 1, transparent: true, opacity: .88 });
    k.box(c.wood, .3, .03, .01, .12, .04, .075); [[-.1, '#2b4f86'], [-.03, c.hex], [.05, '#2f6b4a'], [.12, c.ribbon], [.2, c.accent]].forEach(([x, hex], i) => k.ball(glass(hex), .018, x, .043, i % 2 ? .035 : -.03));
    const ball = k.ball(glass(c.hex), .018, 0, 0, 0); k.motions.push(time => {
      // Accélération sur chaque rampe, puis chute vers la suivante.
      const step = time * .55 % 3, i = Math.floor(step), f = step - i, [x0, y0, x1, y1] = ramps[i], q = Math.min(1, f / .86), s = q * q * .75 + q * .25, end = i < 2 ? ramps[i + 1][1] : .025, fall = Math.max(0, (f - .86) / .14);
      ball.position.set(x0 + (x1 - x0) * s, y0 + (y1 - y0) * s + .018 - fall * fall * (y1 - end), 0); ball.rotation.z = -s * 12 * Math.sign(x1 - x0);
    });
  },
  // Radio à lampes : coffre arrondi, toile, cadran éclairé.
  radio(k, c) {
    const s = new THREE.Shape(); s.moveTo(-.21, 0); s.lineTo(.21, 0); s.lineTo(.21, .17); s.absarc(.1, .17, .11, 0, Math.PI / 2); s.lineTo(-.1, .28); s.absarc(-.1, .17, .11, Math.PI / 2, Math.PI); s.closePath();
    mesh(k.group, new THREE.ExtrudeGeometry(s, { depth: .15, bevelEnabled: true, bevelSize: .008, bevelThickness: .01, bevelSegments: 4, curveSegments: 24 }), c.wood.mat, 0, .02, -.08); for (const x of [-.17, .17]) k.box(c.wood, .05, .016, .14, x, .008, 0);
    mesh(k.group, new THREE.PlaneGeometry(.31, .12), fabric('#b79a66', 'weave', [16, 7]), 0, .205, .0815); for (let i = -2; i < 3; i++) k.box(c.wood, .01, .125, .008, i * .058, .205, .085);
    mesh(k.group, new THREE.PlaneGeometry(.2, .042), material('#3b2814', { emissive: srgb('#ffb45e'), emissiveIntensity: 1.1 }), 0, .1, .0815); for (let i = 0; i < 17; i++) mesh(k.group, new THREE.PlaneGeometry(.0014, i % 4 ? .012 : .024), material('#22150a'), -.088 + i * .011, .1, .082);
    const needle = mesh(k.group, new THREE.PlaneGeometry(.0025, .04), material(c.hex), 0, .1, .0825); needle.position.x = .031;
    for (const x of [-.15, .15]) { const knob = k.lathe(c.metal, [[0, .024], [.018, .022], [.021, .004], [.024, 0]], x, .085, .081); knob.rotation.x = Math.PI / 2; }
  }
};
