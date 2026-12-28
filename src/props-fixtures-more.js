// Luminaires, suite : lampadaires et lampes d'ambiance à poser.
import * as THREE from 'three';
import { bump, instances, material, mesh, srgb } from './props-kit.js';
import { V } from './outdoor-kit.js';
import { createParticles } from './motion-fx.js';

export const FIXTURES_MORE = {
  // Trépied de bois, grand abat-jour d'étoffe.
  tripod(k, c) {
    for (let i = 0; i < 3; i++) { const a = i * 2.094 + .5; k.rod(c.wood, [Math.cos(a) * .3, 0, Math.sin(a) * .3], [Math.cos(a) * .03, 1.12, Math.sin(a) * .03], .017); }
    k.lathe(c.metal, [[0, 0], [.05, 0], [.055, .03], [.02, .05], [.014, .16], [0, .16]], 0, 1.09, 0);
    k.lathe(c.linen, [[.2, 0], [.165, .3]], 0, 1.2, 0, k.group, 64); for (const [r, y] of [[.2, 1.2], [.165, 1.5]]) mesh(k.group, new THREE.TorusGeometry(r, .005, 8, 64).rotateX(Math.PI / 2), c.metal, 0, y, 0);
    c.bulb(0, 1.33, 0, .032); c.light(0, 1.36, 0, 1.5);
  },
  // Lampadaire à arc, socle de marbre, cloche au bout.
  arc(k, c) {
    k.lathe(material('#e9e6e0', { roughness: .22 }), [[0, 0], [.17, 0], [.175, .01], [.175, .06], [.165, .07], [0, .07]], -.45, 0, 0, k.group, 56);
    const arc = new THREE.CatmullRomCurve3([V(-.45, .06), V(-.45, .9), V(-.36, 1.45), V(-.05, 1.78), V(.32, 1.72), V(.47, 1.5)]);
    mesh(k.group, new THREE.TubeGeometry(arc, 80, .012, 12), c.metal);
    k.lathe(c.shade, [[.02, 0], [.06, -.01], [.13, -.07], [.165, -.16], [.17, -.19], [.163, -.19], [.155, -.16], [.12, -.075], [.05, -.018]], .47, 1.51, 0, k.group, 56);
    c.bulb(.47, 1.38, 0, .032); c.light(.47, 1.24, 0, 1.4);
  },
  // Lanterne de papier plissé sur armature.
  paperlamp(k, c) {
    const g = new THREE.SphereGeometry(.24, 56, 72), at = g.attributes.position;
    for (let i = 0; i < at.count; i++) { const y = at.getY(i), rib = 1 + .022 * Math.abs(Math.sin(y * 52)) + .008 * bump(i, 2), t = 1 + .22 * Math.sin(y * 7); at.setXYZ(i, at.getX(i) * rib * t, y * 1.7 + .52, at.getZ(i) * rib * t); }
    g.computeVertexNormals(); mesh(k.group, g, c.lit(.5)).castShadow = false;
    for (let i = 0; i < 3; i++) { const a = i * 2.094; k.rod({ mat: c.metal, name: 'timber' }, [Math.cos(a) * .15, 0, Math.sin(a) * .15], [Math.cos(a) * .1, .18, Math.sin(a) * .1], .006); }
    // Source au cœur de la lanterne : devant, elle brûlait le papier en blanc.
    c.light(0, .5, 0, .45);
  },
  // Champignon de verre opalin.
  mushroom(k, c) {
    k.lathe(c.metal, [[0, 0], [.1, 0], [.1, .012], [.035, .025], [.026, .12], [.03, .25], [0, .25]]);
    k.lathe(c.lit(.55), [[.155, 0], [.165, .012], [.16, .05], [.125, .1], [.07, .13], [0, .14]], 0, .22, 0, k.group, 56).castShadow = false; c.light(0, .26, 0, .3);
  },
  // Lampe en cristal de sel sur socle de bois.
  saltlamp(k, c) {
    k.lathe(c.wood.mat, [[0, 0], [.1, 0], [.108, .01], [.1, .03], [0, .03]]);
    const g = new THREE.IcosahedronGeometry(.1, 4), at = g.attributes.position, p = V(0, 0);
    for (let i = 0; i < at.count; i++) { p.fromBufferAttribute(at, i); const d = p.clone().normalize(), facet = Math.max(...Array.from({ length: 26 }, (_, j) => { const u = V(bump(j, 1) - .5, bump(j, 2) - .5, bump(j, 3) - .5).normalize(); return d.dot(u) / (.86 + .2 * bump(j, 4)); })); p.copy(d).multiplyScalar(.1 / facet); at.setXYZ(i, p.x, p.y * 1.5 + .16, p.z); }
    g.computeVertexNormals(); const salt = c.lit(.45); salt.roughness = .6; mesh(k.group, g, salt); c.light(0, .17, 0, .25);
  },
  // Lampe à pétrole : réservoir de verre, mèche et cheminée.
  oillamp(k, c) {
    k.lathe(c.metal, [[0, 0], [.075, 0], [.078, .012], [.04, .03], [.025, .055], [.03, .07], [0, .07]]);
    k.lathe(c.tinted, [[.02, .07], [.07, .09], [.085, .125], [.07, .16], [.03, .175]], 0, 0, 0, k.group, 48); k.lathe(c.metal, [[0, .172], [.036, .172], [.04, .19], [.034, .205], [.045, .212], [.042, .22], [0, .22]]);
    k.lathe(c.glass, [[.036, .22], [.052, .255], [.05, .29], [.03, .34], [.026, .43], [.029, .45]], 0, 0, 0, k.group, 44).castShadow = false;
    k.rod({ mat: c.metal, name: 'timber' }, [.036, .195, 0], [.075, .195, 0], .003); k.lathe(c.metal, [[0, 0], [.012, 0], [.012, .005], [0, .005]], .078, .19, 0);
    c.flameBulb(0, .225, 0); c.light(0, .27, 0, .15);
  },
  // Poutre suspendue et ampoules à filament.
  edison(k, c) {
    for (const s of [-1, 1]) k.rod(c.rope, [s * .45, 0, 0], [s * .45, -.42, 0], .008); k.box(c.wood, 1.25, .09, .11, 0, -.46, 0);
    [-.5, -.25, 0, .25, .5].forEach((x, i) => { const y = -.68 - .1 * bump(i, 7) - (i % 2) * .09; k.rod(c.rope, [x, -.5, 0], [x, y, 0], .0045); k.lathe(c.metal, [[0, .05], [.016, .05], [.02, 0], [0, 0]], x, y - .04, 0); k.lathe(c.glass, [[.014, 0], [.02, -.03], [.045, -.075], [.047, -.1], [.03, -.135], [0, -.145]], x, y - .04, 0, k.group, 30).castShadow = false; c.flameBulb(x, y - .15, 0); });
    c.light(0, -1.25, .12, 1.5);
  },
  // Bocal de lucioles : fil de cuivre et points de lumière.
  fairyjar(k, c) {
    k.lathe(c.glass, [[0, 0], [.085, 0], [.095, .012], [.095, .19], [.07, .225], [.07, .245]], 0, 0, 0, k.group, 52).castShadow = false; k.lathe(c.metal, [[.074, .235], [.076, .27], [.07, .276], [0, .276]]);
    const wire = new THREE.CatmullRomCurve3(Array.from({ length: 40 }, (_, i) => V(Math.cos(i * .95) * (.03 + .045 * bump(i, 5)), .02 + i * .0048, Math.sin(i * .95) * (.03 + .045 * bump(i, 6)))));
    mesh(k.group, new THREE.TubeGeometry(wire, 220, .0011, 5), material('#b8704a', { metalness: 1, roughness: .3 }));
    instances(k.group, new THREE.SphereGeometry(.0042, 12, 8), c.lit(4), 46, (i, o) => wire.getPointAt((i + .5) / 46, o.position)).castShadow = false;
    const h = createParticles('halo', Array.from({ length: 23 }, (_, i) => wire.getPointAt((i * 2 + .5) / 46)), { color: srgb('#ffc27b').getHex(), size: .05, opacity: .5 }); k.group.add(h);
    c.light(0, .14, 0, .08);
  }
};
