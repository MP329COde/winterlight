// Village d'hiver : renne, réverbère et clôture enneigée.
import * as THREE from 'three';
import { bump, disposeTree, glowMaterial, instances, material, mesh, srgb } from './props-kit.js';
import { beam, drift, freshSnow, snowCap } from './outdoor-kit.js';
import { photoMaterial } from './pbr-assets.js';
import { fenceStyle, lampCrook, lampGlobe } from './props-styles.js';
import { beat, createParticles, flickerLevel, fxUpdater, scatterPoints } from './motion-fx.js';
import { createSteam } from './life-common.js';
import { reindeerModel } from './props-animals.js';

// Objet animé : particules suivant le temps, puis les mouvements propres à l'objet.
function done(group, motion = null) {
  const particles = fxUpdater(group);
  return { object: group, animate(time, settings) { particles(time); motion?.(time, settings); }, dispose: () => disposeTree(group) };
}
const snowMat = () => material('#f3f7fc', { roughness: .92 });

export function buildReindeer(spec) {
  const p = spec.params, group = new THREE.Group();
  const { head, tail, nose } = reindeerModel(group, p);
  const breath = createSteam({ value: 0 }, { scale: .7, opacity: .12, color: 0xdfe8f5 });
  breath.position.set(.24, -.02, 0); breath.userData.fx = true; head.add(breath);
  let aura = null;
  if (p.redNose) { aura = createParticles('halo', [[.19, .01, 0]], { color: 0xff3020, size: .3, opacity: .35 }); head.add(aura); }
  head.add(createParticles('glint', [[-.02, .44, .16], [-.02, .44, -.16], [-.09, .56, .18], [-.09, .56, -.18]],
    { color: 0xfff0c8, boost: 1.8, size: .07 }));
  group.scale.setScalar(p.height / 1.6);
  const phase = p.height * 7;
  return done(group, time => {
    const graze = beat(time, 23, 6, phase);
    head.rotation.z = .03 * Math.sin(time * .9) - .55 * graze;
    head.rotation.y = .35 * Math.sin(time * .37 + phase) * (1 - graze);
    tail.rotation.z = .5 * beat(time, 7, .9, phase) * Math.sin(time * 18);
    if (p.redNose) nose.material.emissiveIntensity = 3 * (.8 + .25 * Math.sin(time * 2.2));
  });
}

export function buildStreetlamp(spec, context = {}) {
  const p = spec.params, group = new THREE.Group(), h = p.height;
  // Fonte : métal mat, légèrement patiné.
  const iron = material(p.metal, { metalness: .6, roughness: .45 });
  // Socle à moulures tourné, fût cannelé (douze gorges), bague ornée et traverse porte-échelle.
  const profile = [[0, 0], [.15, 0], [.16, .03], [.13, .05], [.11, .07], [.12, .1], [.1, .13], [.08, .18], [.06, .26], [.05, .3], [0, .3]];
  mesh(group, new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 28), iron, 0, .0);
  const shaft = new THREE.LatheGeometry(Array.from({ length: 9 }, (_, i) => new THREE.Vector2(.045 - .012 * i / 8, .3 + (h - (p.style === 'crook' ? .8 : .585)) * i / 8)), 24);
  const at = shaft.attributes.position;
  for (let k = 0; k < at.count; k++) { const a = Math.atan2(at.getZ(k), at.getX(k)), f = 1 - .08 * (Math.cos(a * 12) ** 2); at.setXYZ(k, at.getX(k) * f, at.getY(k), at.getZ(k) * f); }
  shaft.computeVertexNormals();
  mesh(group, shaft, iron, 0, 0);
  for (const y of [.24, h * .35, h - .32]) mesh(group, new THREE.TorusGeometry(.065, .018, 8, 24).rotateX(Math.PI / 2), iron, 0, y);
  mesh(group, new THREE.TorusGeometry(.052, .011, 8, 24).rotateX(Math.PI / 2), iron, 0, h - .5);
  mesh(group, new THREE.BoxGeometry(.2, .02, .02), iron, 0, h * .35 + .05);
  // La tête (lanterne, ampoule, lumière) est un groupe : au sommet du fût, ou pendue au bout de la crosse.
  const crook = p.style === 'crook', globe = p.style === 'globe', head = new THREE.Group(), top = crook ? h - .82 : h - .3;
  if (crook) { lampCrook(group, iron, h - .52, .36); head.position.x = .36; }
  group.add(head);
  if (globe) lampGlobe(head, p, iron, top);
  else {
  // Lanterne à six pans : verre en dégradé chaud (plus clair en bas), montants fins, couronne ajourée.
  mesh(head, new THREE.CylinderGeometry(.14, .09, .03, 6), iron, 0, top);
  const glass = new THREE.CylinderGeometry(.15, .1, .3, 6, 1, true), colors = [];
  for (let k = 0; k < glass.attributes.position.count; k++) {
    const t = glass.attributes.position.getY(k) / .3 + .5, c = srgb(p.lightColor).lerp(new THREE.Color('#ffffff'), .15).lerp(new THREE.Color('#fff4dc'), t);
    colors.push(c.r, c.g, c.b);
  }
  glass.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  mesh(head, glass, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .1, transparent: true, opacity: .4, emissive: srgb(p.lightColor),
    emissiveIntensity: p.lit ? .8 : 0, depthWrite: false }), 0, top + .17);
  instances(head, new THREE.BoxGeometry(.012, .31, .012), iron, 6, (i, o) => {
    const a = i * Math.PI / 3;
    o.position.set(Math.cos(a) * .125, top + .17, Math.sin(a) * .125); o.rotation.set(-Math.sin(a) * .16, 0, Math.cos(a) * .16);
  });
  mesh(head, new THREE.TorusGeometry(.13, .012, 8, 6).rotateX(Math.PI / 2), iron, 0, top + .33);
  // Chapeau galbé à deux étages et épi.
  const roof = new THREE.LatheGeometry([[0, .0], [.2, 0], [.22, .02], [.2, .05], [.14, .1], [.07, .13], [.0, .15]].map(([r, y]) => new THREE.Vector2(r, y)), 6);
  mesh(head, roof, iron, 0, top + .33);
  mesh(head, new THREE.CylinderGeometry(.05, .06, .03, 6), iron, 0, top + .48);
  mesh(head, new THREE.SphereGeometry(.03, 14, 10), iron, 0, top + .52);
  mesh(head, new THREE.ConeGeometry(.012, .08, 8), iron, 0, top + .585);
  }
  if (p.snow) {
    // Coiffe de neige moulée sur le chapeau, plus épaisse au centre, et congère au pied.
    // Profil légèrement plus large que le chapeau : la neige épouse le galbe.
    const cap = new THREE.LatheGeometry([[.21, .0], [.23, .02], [.2, .05], [.15, .09], [.08, .125], [0, .15]].map(([r, y]) => new THREE.Vector2(r, y)), 24);
    const snow = freshSnow(context), cp = cap.attributes.position;
    for (let k = 0; k < cp.count; k++) cp.setY(k, cp.getY(k) * (1 + .15 * Math.sin(Math.atan2(cp.getZ(k), cp.getX(k)) * 3)));
    cap.computeVertexNormals();
    if (globe) cap.scale(.55, .6, .55);
    else cap.scale(1.06, 1.25, 1.06);
    mesh(head, cap, snow, 0, top + (globe ? .355 : .338));
    drift(group, snow, .3, .26, .07, 0, 0, 5);
  }
  let bulb = null, lamp = null;
  if (p.lit) {
    bulb = mesh(head, new THREE.SphereGeometry(.05, 16, 12), glowMaterial('#' + srgb(p.lightColor).lerp(new THREE.Color('#ffffff'), .12).getHexString(), 5), 0, top + .14);
    bulb.scale.set(1, 1.5, 1);
    head.add(createParticles('halo', [[0, top + .16, 0]], { color: srgb(p.lightColor), size: 1.5, opacity: .3 }),
      createParticles('flake', scatterPoints(34, rand => {
        const a = rand(1) * 6.2832, r = .65 * Math.sqrt(rand(2));
        return [Math.cos(a) * r, top + .05, Math.sin(a) * r];
      }, 12), { color: 0xffe2b8, size: .022, life: 5, travel: top, opacity: .8 }));
    if (p.glow > 0) {
      const light = new THREE.PointLight(srgb(p.lightColor), 3 * p.glow, 7, 2);
      light.position.set(0, top + .15, 0); light.userData.liteSkip = true; head.add(light);
      lamp = light;
    }
  }
  return done(group, p.lit ? time => {
    const level = .94 + .6 * (flickerLevel(time, h) - .9);
    bulb.material.emissiveIntensity = 5 * level;
    if (lamp) lamp.intensity = 3 * p.glow * level;
  } : null);
}

// Piquet : planche à sommet en pointe adouci, arêtes biseautées. Trois variantes (apex et flanc).
// Hauteur de référence h ; le fil vertical suit la planche (0,5 m par répétition de la photo).
function picketGeometry(variant, h, width = .085, depth = .026) {
  const s = new THREE.Shape(), w = width / 2, apex = [.9, 1, 1.04][variant], lean = [-.012, .01, 0][variant];
  s.moveTo(-w, 0); s.lineTo(w, 0); s.lineTo(w, apex - .07); s.quadraticCurveTo(w * .7, apex - .01, lean, apex);
  s.quadraticCurveTo(-w * .7, apex - .01, -w, apex - .07); s.closePath();
  const geometry = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: .004, bevelThickness: .004, bevelSegments: 2, curveSegments: 6 })
    .translate(0, 0, -depth / 2).scale(1, h, 1), at = geometry.attributes.position, uv = geometry.attributes.uv, size = .5;
  // Fil vertical : u suit la largeur, v la hauteur en mètres.
  for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i) / size + variant * .31, at.getY(i) / size);
  return geometry;
}

export function buildFence(spec, context = {}) {
  const p = spec.params, group = new THREE.Group();
  if (p.style !== 'picket') { fenceStyle(group, p, context); return done(group); }
  const wood = photoMaterial(context, 'timber', { tint: '#' + srgb(p.color).multiplyScalar(2).getHexString(), roughness: .9 }), snow = freshSnow(context);
  const count = Math.max(2, Math.round(p.length / .2));
  const x = i => (i / (count - 1) - .5) * p.length, height = i => p.height * (.92 + .12 * bump(i, 6));
  const pickets = [0, 1, 2].map(v => picketGeometry(v, p.height));
  pickets.forEach((geometry, v) => instances(group, geometry, wood, Math.ceil((count - v) / 3), (j, o) => {
    const i = j * 3 + v;
    o.position.set(x(i), 0, 0); o.scale.set(1, height(i) / p.height, 1); o.rotation.z = (bump(i, 2) - .5) * .06;
  }));
  // Deux lisses derrière les piquets, poteaux carrés plus gros tous les 1,5 m coiffés d'un chapeau, clous en tête.
  for (const y of [.25, .72]) beam(group, wood, p.length + .1, .07, .04, 0, p.height * y, -.035, { name: 'timber' });
  const posts = Math.max(2, Math.round(p.length / 1.5) + 1);
  for (let k = 0; k < posts; k++) {
    const px = (k / (posts - 1) - .5) * p.length;
    beam(group, wood, .11, p.height + .06, .11, px, (p.height + .06) / 2, -.07);
    beam(group, wood, .13, .03, .13, px, p.height + .075, -.07, { bevel: .01 });
  }
  const nails = count * 2;
  instances(group, new THREE.SphereGeometry(.007, 8, 6), material('#3a3530', { metalness: .6, roughness: .5 }), nails, (i, o) => {
    o.position.set(x(Math.floor(i / 2)), p.height * (i % 2 ? .25 : .72), .016);
  });
  if (p.snow) {
    // Coiffes irrégulières moulées sur chaque pointe : demi-sphères déformées, pas des boules.
    const cap = new THREE.SphereGeometry(.052, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), at = cap.attributes.position;
    for (let k = 0; k < at.count; k++) {
      const a = Math.atan2(at.getZ(k), at.getX(k)), t = at.getY(k) / .052;
      at.setXYZ(k, at.getX(k) * (1 + .12 * Math.sin(a * 3 + 1)), at.getY(k) * (.55 + .2 * Math.sin(a * 2 + t)), at.getZ(k) * .7);
    }
    cap.computeVertexNormals();
    const apex = [.9, 1, 1.04];
    instances(group, cap, snow, count, (i, o) => {
      o.position.set(x(i), apex[i % 3] * height(i) - .006, .004 * (bump(i, 5) - .5));
      o.rotation.z = (bump(i, 2) - .5) * .06; o.scale.set(.9 + .25 * bump(i, 8), 1 + .3 * bump(i, 9), 1.1);
    });
    // Liseré de neige sur les lisses et congère continue au pied.
    for (const y of [.25, .72]) snowCap(group, snow, p.length, .05, .012, 0, p.height * y + .035, -.035, Math.round(y * 9));
    for (const [dx, seed] of [[-.3, 4], [.25, 7]]) drift(group, snow, p.length / 3 + .15, .24, .05, dx * p.length, 0, seed);
  }
  if (p.snow) group.add(createParticles('glint', Array.from({ length: Math.ceil(count / 2) }, (_, i) => [x(i * 2), height(i * 2) + .05, .05]),
    { color: 0xdfeaff, boost: 1.8, size: .045 }));
  return done(group);
}
