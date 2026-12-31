// Décorations extérieures : arche lumineuse, sucre d’orge, étoile, porte d’entrée, boîte aux lettres,
// banc, braséro, stalactites et étal de marché. Origine au sol, face vers +Z
// (sauf les stalactites : origine sur le bord auquel elles pendent).
import * as THREE from 'three';
import { subsurface } from './subsurface.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { bump, disposeTree, glowMaterial, instances, material, mesh, mix, paintTexture, smooth } from './props-kit.js';
import { createParticles, flickerLevel, fxUpdater, instancePoints, pivot, scatterPoints, twinkle } from './motion-fx.js';
import { createPlume } from './life-common.js';
import { enhanceMaterial } from './materials.js';
import { photoBox, dyedMaterial, photoMaterial, snowSlab, worldUv } from './pbr-assets.js';
import { benchStyle, brazierStyle, mailboxStyle } from './props-styles.js';
import { beam, bow, createFire, drift, freshSnow, pine, pole, sagCurve, satin, snowCap, signTexture, wreathCurve } from './outdoor-kit.js';

// Objet animé : ampoules et particules suivent le temps, puis les mouvements propres à l'objet.
function done(group, motion = null) {
  const lamps = twinkle(group), particles = fxUpdater(group);
  return { object: group, animate(time, settings) { lamps(time, settings); particles(time); motion?.(time, settings); },
    dispose: () => disposeTree(group) };
}

// Halos doux autour de toutes les ampoules posées dans le groupe.
function addHalos(group, size = .17, color = 0xffb060) {
  const points = group.children.filter(child => child.isInstancedMesh && child.material.userData.bulb)
    .flatMap(bulbs => instancePoints(bulbs, 1, [0, 0, .02]));
  if (points.length) group.add(createParticles('halo', points, { color, size, opacity: .24 }));
}
const glints = (group, points, size = .05, color = 0xe6f0ff) =>
  group.add(createParticles('glint', points, { color, boost: 1.9, size }));
const BULBS = { warm: ['#ffc27b'], multicolor: ['#ff3a2a', '#2aff55', '#3a6cff', '#ffa31a'], cold: ['#cfe0ff'], candy: ['#ff3b30', '#ffffff'] };
const snowMat = () => enhanceMaterial(material('#f2f5fa', { roughness: .88 }), { glints: .8, grain: true });
const box = (group, mat, w, h, d, x, y, z = 0) => mesh(group, new THREE.BoxGeometry(w, h, d), mat, x, y, z);
const cyl = (group, mat, r1, r2, h, x, y, z = 0, sides = 24) => mesh(group, new THREE.CylinderGeometry(r1, r2, h, sides), mat, x, y, z);

// Teinte d'une photo pour approcher la couleur choisie : la photo assombrit, on compense.
// Baies rouges vernies ; at(i) → [x, y, z].
const berries = (group, count, at, radius = .012) => instances(group, new THREE.SphereGeometry(radius, 12, 9),
  new THREE.MeshPhysicalMaterial({ color: 0xa3101a, roughness: .22, clearcoat: 1 }), count, (i, o) => { o.position.set(...at(i)); o.scale.setScalar(.8 + .45 * bump(i, 31)); });

// Ampoules réparties le long d’une courbe, une série d’instances par couleur.
function bulbs(group, curve, count, palette, radius, offset) {
  const colors = BULBS[palette];
  colors.forEach((hex, c) => {
    const n = Math.ceil((count - c) / colors.length);
    if (n > 0) instances(group, new THREE.SphereGeometry(radius, 10, 8), glowMaterial(hex, 3), n, (i, o) => {
      curve.getPointAt((i * colors.length + c + .5) / count, o.position);
      o.position.add(offset(i * colors.length + c));
    });
  });
}

export function buildLightArch(spec, context = {}) {
  const p = spec.params, group = new THREE.Group();
  const half = p.width / 2, legs = Math.max(0, p.height - half), points = [];
  for (let i = 0; i <= 8; i++) points.push(new THREE.Vector3(-half, legs * i / 8, 0));
  for (let i = 1; i < 24; i++) {
    const a = Math.PI * (1 - i / 24);
    points.push(new THREE.Vector3(Math.cos(a) * half, legs + Math.sin(a) * Math.min(half, p.height), 0));
  }
  for (let i = 0; i <= 8; i++) points.push(new THREE.Vector3(half, legs * (1 - i / 8), 0));
  const curve = new THREE.CatmullRomCurve3(points, false, 'catmullrom', .1), length = curve.getLength();
  mesh(group, new THREE.TubeGeometry(curve, 160, .025, 10), material('#23272b', { metalness: .7, roughness: .5 }));
  if (p.greenery) {
    pine(group, curve, .2, { density: 13, seed: 2, snow: .16 });
    const at = new THREE.Vector3(), n = Math.round(length * 8);
    berries(group, n, i => { curve.getPointAt((i + .5) / n, at); return [at.x + (bump(i, 7) - .5) * .2, at.y + (bump(i, 8) - .5) * .2, .12]; }, .014);
    for (const side of [-1, 1]) bow(group, satin('#a5141f'), .16, side * half, legs, .17);
  }
  bulbs(group, curve, Math.round(length * 14), p.colors, p.greenery ? .017 : .024,
    i => new THREE.Vector3((bump(i, 2) - .5) * (p.greenery ? .24 : .06), (bump(i, 3) - .5) * (p.greenery ? .24 : .06), (p.greenery ? .14 : .04) * (i % 3 ? 1 : -1)));
  const snow = freshSnow(context);
  for (const side of [-1, 1]) drift(group, snow, .34, .28, .12, side * half, 0, side + 4);
  addHalos(group);
  return done(group);
}

export function buildCandyCane(spec) {
  const p = spec.params, group = new THREE.Group(), h = p.height, hook = h * .17, r = h * .035;
  const points = [];
  for (let i = 0; i <= 10; i++) points.push(new THREE.Vector3(0, (h - hook) * i / 10, 0));
  for (let i = 1; i <= 16; i++) {
    const a = Math.PI * (1 - i / 16);
    points.push(new THREE.Vector3(hook + Math.cos(a) * hook, h - hook + Math.sin(a) * hook, 0));
  }
  points.push(new THREE.Vector3(hook * 2, h - hook * 1.6, 0));
  const curve = new THREE.CatmullRomCurve3(points), segments = 180, sides = 16;
  // Rayures hélicoïdales peintes dans une texture : bords nets et réguliers, quel que soit le maillage.
  const geometry = new THREE.TubeGeometry(curve, segments, r, sides);
  const rgb = hex => { const value = parseInt(hex.slice(1), 16); return [value >> 16, value >> 8 & 255, value & 255]; };
  const stripe = rgb(p.color), white = rgb('#f7f4ee'), turns = h / (r * 9);
  const candy = paintTexture(1024, 64, (u, v) => {
    const phase = u * turns + v, thin = Math.sin(phase * Math.PI * 6);
    const t = Math.max(smooth(-.1, .1, Math.sin(phase * Math.PI * 2)), smooth(.9, .96, thin));
    return [...mix(white, stripe, t), 255];
  });
  candy.anisotropy = 8;
  const lacquer = new THREE.MeshPhysicalMaterial({ map: candy, roughness: .22, clearcoat: 1, clearcoatRoughness: .08,
    ...(p.lit ? { emissive: 0xffffff, emissiveMap: candy, emissiveIntensity: .1 } : {}) });
  mesh(group, geometry, lacquer);
  mesh(group, new THREE.SphereGeometry(r, 16, 12), material(p.color), hook * 2, h - hook * 1.6, 0);
  if (p.snow) mesh(group, new THREE.SphereGeometry(r * 2.6, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), snowMat()).scale.y = .5;
  glints(group, scatterPoints(9, rand => [(rand(1) - .5) * r, rand(2) * (h - hook), r * 1.15], 5), h * .09);
  return done(group, p.lit ? time => { lacquer.emissiveIntensity = .1 + .05 * Math.sin(time * 1.8); } : null);
}

export function buildLightStar(spec) {
  const p = spec.params, group = new THREE.Group(), outer = p.size / 2, inner = outer * .42;
  const lift = p.stake + outer, glowHue = new THREE.Color().setStyle(p.color, THREE.SRGBColorSpace);
  // Étoile de Moravie : pointes à arête centrale, papier translucide plus lumineux au cœur, joncs dorés.
  const rays = [], shades = [], tips = [], apex = outer * .2;
  for (let i = 0; i < p.points * 2; i++) {
    const at = k => { const a = Math.PI / 2 + k * Math.PI / p.points, r = k % 2 ? inner : outer; return [Math.cos(a) * r, Math.sin(a) * r, 0]; };
    tips.push(at(i));
    for (const side of [1, -1]) { const a = at(i), b = at(i + 1); rays.push(...(side > 0 ? [0, 0, apex, ...a, ...b] : [0, 0, -apex, ...b, ...a])); for (const far of side > 0 ? [0, i % 2 ? 0 : 1, i % 2 ? 1 : 0] : [0, i % 2 ? 1 : 0, i % 2 ? 0 : 1]) { const k = (far ? .28 : 1) * (i % 2 ? .82 : 1); shades.push(k, k * k ** .3, k * k ** .5); } }
  }
  const facets = new THREE.BufferGeometry(); facets.setAttribute('position', new THREE.Float32BufferAttribute(rays, 3)); facets.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3)); facets.computeVertexNormals();
  const paper = new THREE.MeshStandardMaterial({ color: 0x6b5526, roughness: .5, vertexColors: true, emissive: glowHue, emissiveIntensity: p.glow });
  // L'émission suit la couleur par sommet : cœur vif, pointes plus sombres.
  paper.onBeforeCompile = shader => { shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;'); };
  subsurface(paper, 'paper');
  const star = mesh(group, facets, paper, 0, lift), wire = material('#c9a24a', { metalness: .9, roughness: .3 });
  tips.forEach((tip, i) => { const next = tips[(i + 1) % tips.length]; pole(star, wire, tip, next, outer * .011, { sides: 8 }); for (const z of [apex, -apex]) pole(star, wire, tip, [0, 0, z], outer * .008, { sides: 6 }); });
  if (p.stake > 0) cyl(group, material('#2b2118'), .02, .025, p.stake + outer * .62, 0, (p.stake + outer * .62) / 2, 0, 10);
  // Neige sur les arêtes tournées vers le ciel.
  if (p.snow) tips.forEach((tip, i) => {
    const next = tips[(i + 1) % tips.length], dx = next[0] - tip[0], dy = next[1] - tip[1], length = Math.hypot(dx, dy);
    if (-dx / length < .35) return;
    const flake = mesh(group, new THREE.SphereGeometry(1, 16, 10), snowMat(), (tip[0] + next[0]) / 2, lift + (tip[1] + next[1]) / 2 + outer * .02, 0);
    flake.scale.set(length * .46, outer * .055, outer * .09); flake.rotation.z = Math.atan2(-dy, -dx);
  });
  const aura = createParticles('halo', [[0, lift, outer * .2]], { color: p.color, size: p.size * 1.6, opacity: Math.min(.45, .2 * p.glow) });
  group.add(aura);
  glints(group, Array.from({ length: p.points }, (_, i) => {
    const a = Math.PI / 2 + i * Math.PI * 2 / p.points;
    return [Math.cos(a) * outer, lift + Math.sin(a) * outer, outer * .2];
  }), p.size * .22, 0xfff3c8);
  return done(group, time => { star.material.emissiveIntensity = p.glow * (.9 + .12 * Math.sin(time * 1.4)); });
}

export function buildFrontDoor(spec, context = {}) {
  const p = spec.params, group = new THREE.Group(), w = p.width, h = p.height, floor = .14;
  // Bois peint : le veinage photographié reste lisible sous la laque.
  const painted = dyedMaterial(context, 'veneer', p.color, { roughness: .75, normal: 1.3 });
  const frame = dyedMaterial(context, 'timber', p.frameColor, { roughness: .9, normal: .6 });
  const brass = material('#c9a24a', { metalness: .95, roughness: .22 }), dark = material('#17120e', { roughness: .9 });
  mesh(group, worldUv(new RoundedBoxGeometry(w + .7, floor, .56, 3, .022), 'ashlar'), photoMaterial(context, 'ashlar'), 0, floor / 2, .17);
  // Encadrement mouluré : montants à socle, linteau et corniche en surplomb.
  for (const side of [-1, 1]) {
    beam(group, frame, .15, h + .02, .15, side * (w / 2 + .075), floor + h / 2, 0);
    beam(group, frame, .055, h, .05, side * (w / 2 + .115), floor + h / 2, .085);
    beam(group, frame, .19, .2, .19, side * (w / 2 + .08), floor + .1, .01);
  }
  beam(group, frame, w + .32, .17, .17, 0, floor + h + .09, .005);
  beam(group, frame, w + .44, .05, .25, 0, floor + h + .2, .035);
  beam(group, frame, w + .5, .035, .3, 0, floor + h + .24, .05);
  // Ouvrant en retrait : traverses, montants et panneaux à plate-bande.
  mesh(group, new THREE.BoxGeometry(w, h, .02), dark, 0, floor + h / 2, -.02);
  const stile = w * .14, rails = [[.07, .14], [.45, .1], [.95, .1]];
  for (const x of [-1, 0, 1]) beam(group, painted, x ? stile : stile * .8, h - .012, .055, x * (w / 2 - stile / 2 - .006), floor + h / 2, .02, { name: 'varnish', bevel: .006 });
  for (const [y, k] of rails) beam(group, painted, w - .012, h * k, .053, 0, floor + h * y, .02, { name: 'varnish', bevel: .006 });
  for (const side of [-1, 1]) for (const [from, to] of [[.14, .4], [.5, .9]]) {
    const pw = w / 2 - stile * 1.4 - .006, ph = h * (to - from), x = side * (stile * .4 + pw / 2), y = floor + h * (from + to) / 2;
    beam(group, painted, pw, ph, .025, x, y, .008, { name: 'varnish', bevel: .003 });
    beam(group, painted, pw - .08, ph - .08, .034, x, y, .02, { name: 'varnish', bevel: .014 });
  }
  // Quincaillerie : plaque, poignée ronde, heurtoir à anneau, plinthe et paumelles.
  const hx = w / 2 - stile / 2, hy = floor + h * .47;
  mesh(group, new RoundedBoxGeometry(.05, .2, .012, 3, .005), brass, hx, hy, .052);
  mesh(group, new THREE.LatheGeometry([[0, .07], [.022, .068], [.031, .052], [.026, .036], [.011, .026], [.011, 0]].map(([r, y]) => new THREE.Vector2(r, y)), 28).rotateX(Math.PI / 2), brass, hx, hy + .03, .056);
  mesh(group, new THREE.CylinderGeometry(.007, .007, .004, 14).rotateX(Math.PI / 2), dark, hx, hy - .05, .059);
  mesh(group, new RoundedBoxGeometry(w - .06, .16, .008, 2, .003), brass, 0, floor + .11, .05);
  for (const y of [.12, .5, .88]) mesh(group, new THREE.CylinderGeometry(.011, .011, .11, 12), brass, -w / 2 + .004, floor + h * y, .055);
  if (!p.wreath) {
    mesh(group, new THREE.SphereGeometry(.024, 20, 14), brass, 0, floor + h * .7, .06);
    mesh(group, new THREE.TorusGeometry(.046, .008, 10, 32), brass, 0, floor + h * .7 - .05, .07);
  }
  if (p.wreath) {
    const r = w * .24, y = floor + h * .72;
    pine(group, wreathCurve(r, 0, y, .1), r * .42, { density: 13, seed: 3, snow: .12 });
    berries(group, 34, i => { const a = i * 2.39996; return [Math.cos(a) * (r + (bump(i, 1) - .5) * r * .4), y + Math.sin(a) * (r + (bump(i, 1) - .5) * r * .4), .1 + r * (.22 + .1 * bump(i, 2))]; }, r * .055);
    bow(group, satin('#a5141f'), r * .52, 0, y - r * .98, .1 + r * .3);
  }
  if (p.garland) {
    const top = floor + h + .22, side = w / 2 + .13;
    const arch = new THREE.CatmullRomCurve3([[-side, .3], [-side, h * .6], [-side, top], [0, top + .06], [side, top], [side, h * .6], [side, .3]]
      .map(([x, y]) => new THREE.Vector3(x, y, .16)), false, 'catmullrom', .15);
    const length = arch.getLength(), at = new THREE.Vector3();
    pine(group, arch, .15, { density: 12, seed: 5, snow: .15 });
    bulbs(group, arch, Math.round(length * 9), 'warm', .015, i => new THREE.Vector3((bump(i, 4) - .5) * .16, (bump(i, 5) - .5) * .1, .1 + .03 * bump(i, 6)));
    berries(group, Math.round(length * 9), i => { arch.getPointAt((i + .5) / Math.round(length * 9), at); return [at.x + (bump(i, 7) - .5) * .16, at.y + (bump(i, 8) - .5) * .12, at.z + .09]; }, .012);
    bow(group, satin('#a5141f'), .15, 0, top + .06, .27);
    addHalos(group, .14);
  }
  glints(group, [[hx, hy + .03, .13], [0, floor + .13, .06]], .07, 0xfff0c0);
  return done(group);
}

export function buildMailbox(spec, context = {}) {
  const p = spec.params, group = new THREE.Group(), h = p.height;
  if (p.style !== 'tunnel') { mailboxStyle(group, p, context); return done(group); }
  const body = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(p.color), roughness: .42, metalness: .25, clearcoat: .6, clearcoatRoughness: .25 });
  const wood = photoMaterial(context, 'timber', { roughness: .95 }), brass = material('#c9a24a', { metalness: .9, roughness: .28 }), dark = material('#141316', { roughness: .8 });
  // Potence de bois : poteau planté, bras, jambe de force et chapeau.
  beam(group, wood, .095, h - .27, .095, 0, (h - .27) / 2, -.02);
  beam(group, wood, .085, .07, .56, 0, h - .3, 0);
  beam(group, wood, .05, .3, .05, 0, h - .43, .11).rotation.x = .75;
  // Tôle cintrée d'une pièce : profil en tunnel, porte emboutie, jonc et charnière.
  const tunnel = (r, base) => { const s = new THREE.Shape(); s.moveTo(-r, base); s.lineTo(r, base); s.lineTo(r, 0); s.absarc(0, 0, r, 0, Math.PI); s.lineTo(-r, base); return s; };
  const y = h - .1;
  mesh(group, new THREE.ExtrudeGeometry(tunnel(.155, -.155), { depth: .48, bevelEnabled: true, bevelSize: .006, bevelThickness: .006, bevelSegments: 3, curveSegments: 28 }).translate(0, 0, -.24), body, 0, y);
  mesh(group, new THREE.ExtrudeGeometry(tunnel(.166, -.166), { depth: .022, bevelEnabled: true, bevelSize: .005, bevelThickness: .005, bevelSegments: 3, curveSegments: 28 }), body, 0, y, .238);
  mesh(group, new THREE.ExtrudeGeometry(tunnel(.128, -.128), { depth: .006, bevelEnabled: true, bevelSize: .008, bevelThickness: .006, bevelSegments: 3, curveSegments: 28 }), body, 0, y, .262);
  mesh(group, new RoundedBoxGeometry(.17, .03, .008, 2, .003), brass, 0, y + .05, .275);
  mesh(group, new THREE.BoxGeometry(.135, .008, .002), dark, 0, y + .05, .28);
  mesh(group, new THREE.TorusGeometry(.02, .005, 8, 24, Math.PI).rotateX(-.5), brass, 0, y + .115, .275);
  const label = new THREE.MeshStandardMaterial({ map: signTexture('NOËL', { ground: '#f1e8d2', ink: '#7a1a1e', aspect: 2.2 }), roughness: .75 });
  mesh(group, new THREE.PlaneGeometry(.17, .077), label, 0, y - .045, .277);
  // Une lettre dépasse de la fente.
  mesh(group, new RoundedBoxGeometry(.12, .07, .004, 1, .001), material('#f3ecdc', { roughness: .95 }), .005, y + .072, .285).rotation.set(-.9, 0, .06);
  const pole = mesh(group, new RoundedBoxGeometry(.008, .2, .022, 2, .003), brass, .172, h - .02, -.1);
  const banner = mesh(group, new RoundedBoxGeometry(.006, .075, .12, 2, .002), material('#b3151f', { roughness: .4 }), .172, h + .05, -.05);
  const flag = pivot(group, [.17, h - .12, -.1], [pole, banner]);
  if (p.snow) {
    const snow = freshSnow(context);
    // Neige moulée sur la voûte : même galbe que la tôle, plus épaisse au sommet.
    const cap = new THREE.CylinderGeometry(1, 1, .5, 40, 14, true, -Math.PI * .36, Math.PI * .72).rotateX(-Math.PI / 2), at = cap.attributes.position;
    for (let i = 0; i < at.count; i++) {
      const a = Math.atan2(at.getX(i), at.getY(i)), z = at.getZ(i), edge = Math.max(0, 1 - (Math.abs(a) / (Math.PI * .36)) ** 4) * Math.max(0, 1 - (Math.abs(z) / .25) ** 8);
      const r = .152 + .062 * Math.sqrt(edge) * (1 + .18 * Math.sin(z * 17 + 1) + .1 * Math.sin(a * 6 + z * 9));
      at.setXYZ(i, Math.sin(a) * r, Math.cos(a) * r, z); cap.attributes.uv.setXY(i, a * .08, z * .4);
    }
    cap.computeVertexNormals(); snow.side = THREE.DoubleSide;
    mesh(group, cap, snow, 0, y, 0);
    drift(group, snow, .34, .28, .1, 0, 0, 3);
    glints(group, scatterPoints(8, rand => [(rand(1) - .5) * .2, y + .2, (rand(2) - .5) * .4], 9), .04);
  }
  bow(group, satin('#b3151f'), .075, 0, h - .36, .04);
  return done(group, (time, s) => {
    const wind = Math.abs(s?.wind ?? .3);
    flag.rotation.x = -.04 - wind * .07 * (1 + Math.sin(time * 6.3) * Math.sin(time * 1.1));
  });
}

export function buildBench(spec, context = {}) {
  const p = spec.params, group = new THREE.Group(), w = p.width;
  if (p.style !== 'slats') { benchStyle(group, p, context); return done(group); }
  // Planches photographiées, éclaircies vers la teinte choisie ; fer forgé.
  const tint = '#' + new THREE.Color(p.wood).lerp(new THREE.Color('#ffffff'), .45).getHexString();
  const wood = photoMaterial(context, 'planks', { tint }), iron = material('#20252a', { metalness: .8, roughness: .5 });
  const lath = (width, height, depth, x, y, z) => mesh(group, photoBox('planks', width, height, depth), wood, x, y, z);
  for (let i = 0; i < 4; i++) lath(w, .035, .095, 0, .45, -.16 + i * .11);
  for (let i = 0; i < 3; i++) lath(w, .095, .03, 0, .58 + i * .13, -.23 - i * .025).rotation.x = -.16;
  for (const side of [-1, 1]) {
    const x = side * (w / 2 - .09);
    for (const z of [-.19, .16]) box(group, iron, .045, .45, .045, x, .225, z);
    box(group, iron, .045, .5, .045, x, .66, -.26).rotation.x = -.16;
    box(group, iron, .05, .035, .44, x, .66, -.02);
    box(group, iron, .045, .2, .045, x, .55, .16);
  }
  // Neige tombée d'un seul tenant : une couche bosselée sur l'assise, un liseré sur le dossier.
  if (p.snow) {
    const snow = photoMaterial(context, 'snow', { roughness: .9 });
    mesh(group, snowSlab(w - .24, .34, .05, 3), snow, 0, .493, .01);
    mesh(group, snowSlab(w - .04, .055, .032, 7), snow, 0, .897, -.28);
  }
  if (p.snow) glints(group, scatterPoints(Math.round(w * 9), rand => [(rand(1) - .5) * (w - .2), .51, -.12 + rand(2) * .24], 4), .035);
  return done(group);
}

export function buildBrazier(spec, context = {}) {
  const p = spec.params, group = new THREE.Group(), s = p.size;
  const iron = material(p.metal, { metalness: .8, roughness: .55, side: THREE.DoubleSide });
  if (p.style !== 'drum') brazierStyle(group, p, iron);
  else {
  mesh(group, new THREE.CylinderGeometry(s * .5, s * .34, s * .36, 24, 1, true), iron, 0, s * .62);
  cyl(group, iron, s * .34, s * .34, s * .04, 0, s * .45);
  mesh(group, new THREE.TorusGeometry(s * .5, s * .022, 8, 32).rotateX(Math.PI / 2), iron, 0, s * .8);
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3;
    cyl(group, iron, s * .025, s * .025, s * .5, Math.cos(a) * s * .32, s * .23, Math.sin(a) * s * .32, 10)
      .rotation.set(-Math.sin(a) * .25, 0, Math.cos(a) * .25);
  }
  }
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3 + .2, bark = photoMaterial(context, 'bark', { tint: '#8a7a70' });
    pole(group, bark, [Math.cos(a) * s * .36, s * (.66 + i * .012), Math.sin(a) * s * .36], [-Math.cos(a) * s * .1, s * (.84 + i * .012), -Math.sin(a) * s * .1], s * .05, { name: 'bark', r2: s * .06 });
  }
  // Lit de braises : charbons sombres au cœur incandescent.
  for (const [hot, seed, n] of [[false, 1, 46], [true, 40, p.lit ? 30 : 0]]) if (n) instances(group, new THREE.DodecahedronGeometry(s * .045, 0),
    hot ? new THREE.MeshStandardMaterial({ color: 0x1a0a05, emissive: 0xff4a10, emissiveIntensity: 2.2, roughness: 1 }) : material('#1b1715', { roughness: 1 }), n, (i, o) => {
      const a = (i + seed) * 2.39996, r = s * .38 * Math.sqrt((i + .5) / n);
      o.position.set(Math.cos(a) * r, s * (.66 + .05 * bump(i, seed)), Math.sin(a) * r); o.rotation.set(i, i * 2, i * 3); o.scale.setScalar(.6 + .7 * bump(i, seed + 1));
    });
  let light = null, smoke = null, fires = [];
  if (p.lit) {
    fires = [[0, 0, .95, 1.25, 1], [-.14, .1, .55, .8, .8], [.16, -.06, .5, .9, .8]].map(([x, z, width, height, strength], i) =>
      createFire(group, { width: s * width, height: s * height, x: s * x, y: s * .68, z: s * z, seed: i * 1.7 + 1, strength }));
    if (p.glow > 0) {
      light = new THREE.PointLight(0xff8a30, 4 * p.glow, 8, 2);
      light.position.y = s * 1.1; light.userData.liteSkip = true; group.add(light);
    }
    group.add(
      createParticles('spark', scatterPoints(46, rand => [(rand(1) - .5) * s * .5, s * .82, (rand(2) - .5) * s * .5], 2),
        { color: 0xff8a2a, boost: 3, size: s * .045, life: 1.9, travel: s * 2.1, drift: [s * .35, 0, 0] }),
      createParticles('halo', [[0, s * .98, 0]], { color: 0xff7a28, size: s * 2.6, opacity: .22 }));
    // Dans une cheminée, le conduit évacue la fumée : le panache se coupe (`smoke`).
    if (p.smoke) {
      smoke = createPlume({ time: { value: 0 }, count: 18, life: 5, rise: s * 3.2, spread: s * .35, sizeStart: s * .2,
        sizeEnd: s * 1.1, curl: s * .2, drift: [s * .7, 0, 0], color: 0x6d7482, opacity: .16, name: 'fx-smoke' });
      smoke.position.y = s * 1.15; smoke.userData.fx = true; group.add(smoke);
    }
  }
  return done(group, p.lit ? (time, settings) => {
    // Réglage « Fumée » : par l'opacité, la visibilité appartenant au rendu allégé.
    if (smoke) smoke.material.uniforms.opacity.value = settings?.smoke === false ? 0 : .16;
    fires.forEach(fire => { fire.animate(time); fire.object.position.y = s * .68; });
    if (light) light.intensity = 4 * p.glow * flickerLevel(time, 1);
  } : null);
}

export function buildIcicles(spec) {
  const p = spec.params, group = new THREE.Group(), count = Math.max(2, Math.round(p.length * p.density));
  // Assez dense et bleutée pour se détacher d'un fond de neige ou d'un ciel pâle.
  const ice = subsurface(new THREE.MeshPhysicalMaterial({ color: 0xa9cdee, roughness: .04, metalness: .1, transparent: true, opacity: .74, clearcoat: 1,
    clearcoatRoughness: .02, envMapIntensity: 2.2, ior: 1.31, emissive: 0x2a4260, emissiveIntensity: .2, depthWrite: false }), 'ice');
  // Profil d'une stalactite : col épais, bourrelets de regel, pointe fine et ronde.
  const profile = new THREE.LatheGeometry([[0, -1], [.0028, -.985], [.005, -.9], [.0075, -.74], [.0068, -.66], [.0112, -.52], [.0105, -.43],
    [.0165, -.27], [.0155, -.2], [.022, -.07], [.028, 0]].map(([r, y]) => new THREE.Vector2(r, y)), 10);
  const spikes = instances(group, profile, ice, count, (i, o) => {
    o.position.set((i / (count - 1) - .5) * p.length + (bump(i, 2) - .5) * .03, 0, (bump(i, 3) - .5) * .05);
    const size = .25 + .75 * bump(i, 5) ** 2;
    o.scale.set(.6 + size, p.drop * size, .6 + size);
  });
  if (p.snow) instances(group, new THREE.SphereGeometry(.07, 12, 8), snowMat(), Math.round(p.length * 9) + 1, (i, o) => {
    o.position.set((i / Math.round(p.length * 9) - .5) * p.length, .01, 0); o.scale.set(1.3, .5 + .3 * bump(i, 8), .9);
  });
  const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3();
  const tips = Array.from({ length: spikes.count }, (_, i) => {
    spikes.getMatrixAt(i, matrix); matrix.decompose(position, turn, size);
    return new THREE.Vector3(position.x, position.y - size.y, position.z);
  });
  group.add(createParticles('drip', tips.filter((_, i) => i % 3 === 0),
    { color: 0xbfe0ff, boost: 1.4, size: .028, life: 4.5, travel: 1.2, opacity: .85 }));
  glints(group, tips.filter((_, i) => i % 2 === 0).map(tip => tip.clone().add(new THREE.Vector3(0, p.drop * .2, .025))), .06);
  return done(group);
}

export function buildMarketStall(spec, context = {}) {
  const p = spec.params, group = new THREE.Group(), w = p.width;
  const wood = photoMaterial(context, 'timber', { tint: '#c9a988' }), boards = photoMaterial(context, 'pine', { tint: '#c79f78' });
  const fabric = hex => new THREE.MeshPhysicalMaterial({ color: new THREE.Color(hex), roughness: .85, sheen: .3, sheenRoughness: .7, side: THREE.DoubleSide });
  const cloth = fabric(p.awning), white = fabric('#f2ead8');
  // Comptoir : bardage de planches, plateau débordant, étagère à gradins ; ossature à jambes de force.
  const slats = Math.max(4, Math.round(w / .16));
  for (let i = 0; i < slats; i++) beam(group, boards, w / slats - .006, .8 + .02 * bump(i, 2), .022, ((i + .5) / slats - .5) * w, .45, .37 + .004 * bump(i, 5), { name: 'pine', bevel: .004 });
  for (const side of [-1, 1]) beam(group, boards, .022, .8, .74, side * (w / 2 - .012), .45, 0, { name: 'pine', bevel: .004 });
  for (let i = 0; i < 4; i++) beam(group, boards, w + .14, .035, .22, 0, .885 + .003 * bump(i, 4), -.33 + i * .226, { name: 'pine', bevel: .007 });
  for (const [y, z, d] of [[.98, -.14, .24], [1.08, -.34, .2]]) { beam(group, boards, w - .2, .025, d, 0, y, z, { name: 'pine', bevel: .006 }); beam(group, boards, w - .2, .09, .02, 0, y - .05, z + d / 2 - .02, { name: 'pine', bevel: .004 }); }
  for (const x of [-1, 1]) {
    for (const z of [-.38, .4]) beam(group, wood, .075, z < 0 ? 2.42 : 2.14, .075, x * (w / 2 + .01), z < 0 ? 1.21 : 1.07, z);
    beam(group, wood, .06, .38, .05, x * (w / 2 - .11), 1.98, .4).rotation.z = x * -.75;
    beam(group, wood, .06, .07, 1.2, x * (w / 2 + .01), 2.27, .06).rotation.x = .3;
  }
  beam(group, wood, w + .16, .075, .06, 0, 2.12, .44); beam(group, wood, w + .16, .075, .06, 0, 2.42, -.38);
  // Auvent de toile rayée : tendu entre les chevrons, légèrement creusé, lambrequin festonné.
  const bands = Math.max(4, Math.round(w / .25)), step = (w + .36) / bands, scallops = [];
  for (let i = 0; i < bands; i++) {
    const x = (i + .5) * step - (w + .36) / 2, mat = i % 2 ? white : cloth, sheet = new THREE.PlaneGeometry(step, 1.3, 4, 16).rotateX(-Math.PI / 2), at = sheet.attributes.position;
    for (let k = 0; k < at.count; k++) { const t = at.getZ(k) / 1.3 + .5, u = (at.getX(k) + x) / w; at.setY(k, -.04 * Math.sin(Math.PI * t) * (1 - .3 * Math.cos(u * 6.3)) - .006 * Math.cos(at.getX(k) / step * Math.PI * 2)); }
    sheet.computeVertexNormals(); mesh(group, sheet, mat, x, 2.325, .13).rotation.x = .3;
    const drop = new THREE.Shape(); drop.moveTo(-step / 2, 0); drop.lineTo(step / 2, 0); drop.lineTo(step / 2, -.09); drop.absarc(0, -.09, step / 2, 0, Math.PI, true); drop.lineTo(-step / 2, 0);
    scallops.push(mesh(group, new THREE.ShapeGeometry(drop, 16), mat, x, 2.135, .752));
  }
  if (p.snow) {
    const snow = freshSnow(context);
    snowCap(group, snow, w + .34, .95, .11, 0, 2.36, -.03, 4).rotation.x = .3;
    for (const x of [-1, 1]) drift(group, snow, .5, .42, .13, x * (w / 2 + .08), .1, x + 5);
    snowCap(group, snow, .5, .12, .03, -w / 2 + .3, .905, .39, 7);
  }
  // Enseigne peinte pendue à l'avant et guirlande de pin.
  const board = new THREE.Group(); board.position.set(0, 1.9, .53); group.add(board);
  mesh(board, new RoundedBoxGeometry(.66, .19, .025, 2, .006), wood); mesh(board, new THREE.PlaneGeometry(.63, .165), new THREE.MeshStandardMaterial({ map: signTexture('* NOËL *', { ground: '#5c1518', aspect: 3.8 }), roughness: .7 }), 0, 0, .0135);
  for (const x of [-.27, .27]) mesh(board, new THREE.CylinderGeometry(.004, .004, .14, 6), material('#2a2c30', { metalness: .8, roughness: .4 }), x, .16);
  pine(group, sagCurve([-w / 2, 2.1, .5], [w / 2, 2.1, .5], .07), .1, { density: 9, seed: 6, snow: p.snow ? .25 : 0 });
  for (const x of [-1, 1]) bow(group, satin('#a5141f'), .12, x * (w / 2), 2.08, .57);
  // Marchandises : cagettes de boules, pains d'épices, bocaux de sucres d'orge, paquets, bougies.
  const crates = Math.max(2, Math.round(w / .5)), count = crates * 14, tones = ['#9a1016', '#c9932e', '#1f4a2c', '#2b4f8c', '#e8e2d4'];
  for (let i = 0; i < crates; i++) { const x = ((i + .5) / crates - .5) * (w - .1); for (const z of [.17, .43]) beam(group, boards, w / crates - .08, .07, .012, x, .94, z, { name: 'pine', bevel: .002 }); for (const s of [-1, 1]) beam(group, boards, .012, .07, .26, x + s * (w / crates / 2 - .045), .94, .3, { name: 'pine', bevel: .002 }); }
  const spot = i => { const c = Math.floor(i / 14), k = i % 14, layer = k < 10 ? 0 : 1; return [((c + .5) / crates - .5) * (w - .1) + ((layer ? k - 10 : k % 5) - (layer ? 1.5 : 2)) * (w / crates - .16) / 4.6, .945 + layer * .055, .3 + (layer ? 0 : (k < 5 ? -.055 : .06))]; };
  instances(group, new THREE.SphereGeometry(.046, 22, 16), new THREE.MeshPhysicalMaterial({ roughness: .16, clearcoat: 1, metalness: .55 }), count, (i, o) => { o.position.set(...spot(i)); o.scale.setScalar(.86 + .2 * bump(i, 3)); }, tones);
  instances(group, new THREE.CylinderGeometry(.012, .012, .014, 10), material('#d8b25a', { metalness: .9, roughness: .25 }), count, (i, o) => { const [x, y, z] = spot(i); o.position.set(x, y + .046, z); });
  const jars = Math.max(2, Math.round(w * 2.4)), jarX = i => ((i + .5) / jars - .5) * (w - .35);
  instances(group, new THREE.LatheGeometry([[0, 0], [.055, 0], [.06, .02], [.06, .11], [.045, .135], [.045, .15]].map(([a, b]) => new THREE.Vector2(a, b)), 24), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .04, transparent: true, opacity: .26, clearcoat: 1, depthWrite: false }), jars, (i, o) => o.position.set(jarX(i), .993, -.14)).renderOrder = 2;
  instances(group, new THREE.CylinderGeometry(.049, .049, .022, 24), material('#c9a24a', { metalness: .85, roughness: .3 }), jars, (i, o) => o.position.set(jarX(i), 1.152, -.14));
  instances(group, new THREE.SphereGeometry(.016, 10, 8), new THREE.MeshPhysicalMaterial({ roughness: .25, clearcoat: .8 }), jars * 26, (i, o) => { const k = i % 26, a = k * 2.4; o.position.set(jarX(Math.floor(i / 26)) + Math.cos(a) * .035 * (k % 3) / 2, 1.012 + Math.floor(k / 7) * .024, -.14 + Math.sin(a) * .035 * (k % 3) / 2); }, ['#c3202b', '#f3ece0', '#3b8a4a', '#e6a63a']);
  const gifts = Math.max(2, Math.round(w * 2.6));
  instances(group, new RoundedBoxGeometry(.17, .15, .15, 3, .008), new THREE.MeshPhysicalMaterial({ roughness: .45, clearcoat: .4 }), gifts, (i, o) => { o.position.set(((i + .5) / gifts - .5) * (w - .35), 1.17, -.34); o.rotation.y = (bump(i, 4) - .5) * .7; o.scale.y = .7 + .6 * bump(i, 8); }, ['#8e1520', '#2e5b3a', '#d8c39a', '#2b3f66']);
  instances(group, new RoundedBoxGeometry(.03, .152, .153, 2, .004), satin('#e2c070'), gifts, (i, o) => { o.position.set(((i + .5) / gifts - .5) * (w - .35), 1.17, -.34); o.rotation.y = (bump(i, 4) - .5) * .7; o.scale.y = (.7 + .6 * bump(i, 8)) * 1.01; });
  if (p.lights) {
    const string = new THREE.CatmullRomCurve3([-.5, -.25, 0, .25, .5].map((u, i) => new THREE.Vector3(u * w, i % 2 ? 1.97 : 2.05, .6)));
    bulbs(group, string, Math.round(w * 9), 'warm', .025, () => new THREE.Vector3());
    addHalos(group, .15);
  }
  glints(group, scatterPoints(count, rand => [(rand(1) - .5) * (w - .25), 1.08, .2 + (rand(2) - .5) * .2], 8), .06, 0xfff0c0);
  return done(group, (time, s) => {
    const wind = s?.wind ?? .3;
    scallops.forEach((scallop, i) => { scallop.rotation.x = -.06 - wind * .12 + (.05 + .12 * Math.abs(wind)) * Math.sin(time * 3.2 + i * .8); });
  });
}
