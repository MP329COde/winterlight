// Sculpture de glace éclairée par-dessous : bloc aux arêtes fondues sur une congère, sujet au-dessus.
// Origine au sol, au centre, face vers +Z. Sans transmission (trop coûteuse) : glace simulée.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { bump, disposeTree, glowMaterial, instances, mesh, paintTexture, srgb } from './props-kit.js';
import { createParticles, fxUpdater, surfacePoints } from './motion-fx.js';
import { drift, freshSnow } from './outdoor-kit.js';

// Bruit de fondu pour la normalMap de la glace (détails fins, sans coût).
const iceNormal = () => paintTexture(128, 128, (u, v) => {
  const n = .5 + .25 * Math.sin(u * 37 + v * 11) * Math.cos(v * 29 - u * 7) + .25 * Math.sin((u + v) * 61);
  return [128 + (n - .5) * 90, 128 + (Math.cos(u * 23) * .5) * 60, 255, 255];
});

// Matière glace : surface lisse, reflets d'environnement, lueur interne légère.
function iceMaterial(color, glow, inner = false) {
  const m = new THREE.MeshPhysicalMaterial({
    color: srgb('#b9d9ec'), roughness: .08, metalness: 0, clearcoat: 1, transparent: true,
    opacity: inner ? .5 : .5, envMapIntensity: 2.4, emissive: srgb(color), emissiveIntensity: (inner ? .34 : .22) * glow,
    side: THREE.FrontSide, normalMap: iceNormal(), normalScale: new THREE.Vector2(.15, .15)
  });
  m.normalMap.colorSpace = THREE.NoColorSpace;
  return m;
}

// Volume de glace : enveloppe extérieure et copie intérieure plus petite (autour de son centre), plus
// opaque et plus émissive. Matières partagées par toute la sculpture.
let shared = null;
function iceVolume(group, geometry, color, glow, layer) {
  if (shared?.group !== group) shared = { group, outer: iceMaterial(color, glow), inner: iceMaterial(color, glow, true) };
  const outer = new THREE.Mesh(geometry, shared.outer), inner = new THREE.Mesh(geometry, shared.inner);
  geometry.computeBoundingBox(); inner.position.copy(geometry.boundingBox.getCenter(new THREE.Vector3())).multiplyScalar(.12); inner.scale.setScalar(.88);
  outer.renderOrder = layer + 1; inner.renderOrder = layer; outer.add(inner); group.add(outer); outer.castShadow = true;
  return outer;
}

// Socle : bloc de glace aux arêtes fondues, posé sur une congère de neige.
function base(group, context, color, glow) {
  const snow = freshSnow(context);
  drift(group, snow, .7, .55, .09, 0, 0, 5);
  const block = new RoundedBoxGeometry(.9, .28, .5, 4, .06);
  iceVolume(group, block, color, glow, 2).position.y = .14;
  // Lumière sous le bloc : disque lumineux et, si la lueur est active, une lampe ponctuelle.
  mesh(group, new THREE.CircleGeometry(.5, 40).rotateX(-Math.PI / 2), glowMaterial(color, 2 * glow), 0, .01, 0);
  if (glow > 0) {
    const lamp = new THREE.PointLight(srgb(color), 2 * glow, 5);
    lamp.position.set(0, .05, 0); lamp.userData.liteSkip = true; group.add(lamp);
  }
  return block;
}

// Cygne : corps lathé, cou en S (sphères dégressives), tête, bec et deux ailes en plumes biseautées.
function swan(group, color, glow) {
  // Corps en goutte couché vers +X : poitrine pleine, queue relevée.
  const body = new THREE.SphereGeometry(1, 48, 32), at = body.attributes.position;
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i), y = at.getY(i), z = at.getZ(i), slim = x < 0 ? 1 + .55 * x * Math.abs(x) : 1 - .08 * x;
    at.setXYZ(i, x * .46, y * .2 * slim * (y < 0 ? .85 : 1) + (x < -.3 ? (x + .3) ** 2 * .34 : 0), z * .25 * slim);
  }
  body.computeVertexNormals(); iceVolume(group, body, color, glow, 3).position.set(0, .46, 0);
  // Cou en S, effilé, d'une seule coulée jusqu'à la tête et au bec.
  const line = new THREE.CatmullRomCurve3([[.26, .44], [.44, .6], [.42, .8], [.27, .96], [.24, 1.12], [.34, 1.235], [.46, 1.2], [.56, 1.135], [.625, 1.1]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
  const widths = [.13, .1, .068, .056, .052, .056, .06, .03, .008], neck = new THREE.TubeGeometry(line, 90, 1, 20), np = neck.attributes.position, center = new THREE.Vector3();
  for (let i = 0; i <= 90; i++) {
    const t = i / 90, f = t * (widths.length - 1), k = Math.min(widths.length - 2, Math.floor(f)), r = widths[k] + (widths[k + 1] - widths[k]) * (f - k); line.getPointAt(t, center);
    for (let j = 0; j <= 20; j++) { const n = i * 21 + j; np.setXYZ(n, center.x + (np.getX(n) - center.x) * r, center.y + (np.getY(n) - center.y) * r, (np.getZ(n)) * r * .9); }
  }
  neck.computeVertexNormals(); iceVolume(group, neck, color, glow, 5);
  // Ailes : trois rangs de plumes galbées, en éventail vers l'arrière et le haut.
  const feather = new THREE.SphereGeometry(1, 16, 20).translate(-.9, 0, 0), fp = feather.attributes.position;
  for (let i = 0; i < fp.count; i++) { const x = fp.getX(i); fp.setXYZ(i, x, fp.getY(i) + .35 * x * x * .3, fp.getZ(i) + .06 * x * x); }
  feather.computeVertexNormals(); iceVolume(group, new THREE.SphereGeometry(.001, 4, 3), color, glow, 3);
  for (const side of [-1, 1]) for (let row = 0; row < 3; row++) {
    const count = 7 - row;
    instances(group, feather, shared.outer, count, (i, o) => {
      const t = i / (count - 1), size = (.3 - .06 * row) * (.72 + .5 * Math.sin(Math.PI * (.2 + .7 * t)));
      o.position.set(.13 - .05 * row - .05 * t, .53 + .055 * t + .025 * row, side * (.2 + .02 * row));
      o.rotation.set(side * -.25, side * -(.16 + .05 * row), -.12 - .95 * t); o.scale.set(size, .05, .017);
    }).renderOrder = 6 + row;
  }
}

// Étoile à cinq branches : relief central facetté, pointes effilées en biseau.
function star(group, color, glow) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? .3 : .62;
    i ? shape.lineTo(Math.cos(a) * r, Math.sin(a) * r + .5) : shape.moveTo(Math.cos(a) * r, Math.sin(a) * r + .5);
  }
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: .14, bevelEnabled: true, bevelSize: .05, bevelThickness: .06, bevelSegments: 3 });
  iceVolume(group, geometry.translate(0, 0, -.07), color, glow, 3).position.set(0, .45, 0);
}

// Sapin : cinq cônes à huit pans, festonnés, empilés en diminuant ; étoile au sommet.
function tree(group, color, glow) {
  for (let i = 0; i < 5; i++) {
    const r = .5 - i * .08, y = .32 + i * .2;
    // Jupe à dix pans creusés, bord retroussé en pointes de glace.
    const cone = new THREE.ConeGeometry(r, .42, 60, 8, true).translate(0, .21, 0), at = cone.attributes.position;
    for (let k = 0; k < at.count; k++) {
      const x = at.getX(k), z = at.getZ(k), a = Math.atan2(z, x) + i * .3, low = 1 - at.getY(k) / .42, lobe = Math.abs(Math.cos(a * 5)), grow = 1 - .2 * low + .3 * low * lobe;
      at.setXYZ(k, x * grow, at.getY(k) - .07 * low ** 3 * lobe + .035 * Math.sin(low * Math.PI), z * grow);
    }
    cone.computeVertexNormals();
    iceVolume(group, cone, color, glow, 3 + i).position.set(0, y, 0);
  }
  const spark = new THREE.Shape(Array.from({ length: 10 }, (_, k) => { const a = Math.PI / 2 + k * Math.PI / 5, q = k % 2 ? .045 : .11; return new THREE.Vector2(Math.cos(a) * q, Math.sin(a) * q); }));
  iceVolume(group, new THREE.ExtrudeGeometry(spark, { depth: .02, bevelEnabled: true, bevelSize: .012, bevelThickness: .02, bevelSegments: 2 }).translate(0, 0, -.01), color, glow, 9).position.y = 1.6;
}

// Château : courtine, quatre tours crénelées à toits coniques, porte en arc et donjon.
function castle(group, color, glow) {
  const wall = new RoundedBoxGeometry(.9, .3, .16, 2, .02);
  iceVolume(group, wall, color, glow, 3).position.set(0, .4, 0);
  const archShape = new THREE.Shape().moveTo(-.07, 0).lineTo(-.07, .14).absarc(0, .14, .07, Math.PI, 0, true).lineTo(.07, 0).lineTo(-.07, 0);
  iceVolume(group, new THREE.ExtrudeGeometry(archShape, { depth: .04, bevelEnabled: false }).translate(0, 0, -.02), color, glow, 4).position.set(0, .28, .08);
  for (const [x, z, h] of [[-.42, 0, .48], [.42, 0, .48]]) {
    const tower = new THREE.LatheGeometry([[0, 0], [.1, 0], [.11, .02], [.1, h], [.12, h + .02], [0, h + .02]].map(([r, y]) => new THREE.Vector2(r, y)), 20);
    iceVolume(group, tower, color, glow, 3).position.set(x, .28, z);
    iceVolume(group, new THREE.ConeGeometry(.12, .22, 20).translate(0, .11, 0), color, glow, 4).position.set(x, .28 + h + .02, z);
  }
  // Créneaux de la courtine, des tours et du donjon.
  const merlon = new RoundedBoxGeometry(1, 1, 1, 2, .12);
  instances(group, merlon, shared.outer, 9, (i, o) => { o.position.set((i - 4) * .08, .58, .05); o.scale.set(.045, .06, .05); }).renderOrder = 6;
  for (const [x, z, y, r] of [[-.42, 0, .8, .115], [.42, 0, .8, .115], [0, -.02, .9, .145]]) instances(group, merlon, shared.outer, 10, (i, o) => {
    const a = i / 10 * Math.PI * 2; o.position.set(x + Math.cos(a) * r, y, z + Math.sin(a) * r); o.rotation.y = -a; o.scale.set(.03, .06, .04);
  }).renderOrder = 6;
  // Donjon central, plus haut, avec son toit conique.
  iceVolume(group, new THREE.LatheGeometry([[0, 0], [.14, 0], [.15, .02], [.14, .6], [0, .6]].map(([r, y]) => new THREE.Vector2(r, y)), 24), color, glow, 4).position.set(0, .28, -.02);
  iceVolume(group, new THREE.ConeGeometry(.17, .3, 24).translate(0, .15, 0), color, glow, 5).position.set(0, .88, -.02);
}

// Cœur : profil extrudé à gros biseau arrondi.
function heart(group, color, glow) {
  const shape = new THREE.Shape().moveTo(0, -.3).bezierCurveTo(-.05, -.15, -.45, -.1, -.45, .15)
    .bezierCurveTo(-.45, .38, -.15, .45, 0, .25).bezierCurveTo(.15, .45, .45, .38, .45, .15)
    .bezierCurveTo(.45, -.1, .05, -.15, 0, -.3);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: .12, bevelEnabled: true, bevelSize: .09, bevelThickness: .1, bevelSegments: 6, curveSegments: 32 });
  iceVolume(group, geometry.translate(0, 0, -.06), color, glow, 3).position.set(0, .75, 0);
}

const SUBJECTS = { swan, star, tree, castle, heart };

export function buildIceSculpture(spec, context = {}) {
  const p = spec.params, group = new THREE.Group(), s = p.size;
  group.scale.setScalar(s);
  base(group, context, p.color, p.glow);
  const subject = SUBJECTS[p.shape] ?? SUBJECTS.swan;
  subject(group, p.color, p.glow);
  if (p.glow > 0) group.add(createParticles('halo', [[0, .1, .1]], { color: p.color, size: 1.5, opacity: Math.min(.3, .16 * p.glow) }));
  group.add(createParticles('glint', surfacePoints(group, 26), { color: 0xf0f8ff, boost: 1.9, size: .06 }));
  const particles = fxUpdater(group);
  // Émission qui respire de ±6 % : chaque matière garde son niveau de base.
  const lit = [];
  group.traverse(child => { if (child.material?.emissiveIntensity > 0 && !lit.includes(child.material)) lit.push(child.material); });
  return { object: group, animate(time) {
    particles(time);
    const breath = 1 + .06 * Math.sin(time * 1.7);
    for (const m of lit) m.emissiveIntensity = (m.userData.base ??= m.emissiveIntensity) * breath;
  }, dispose: () => disposeTree(group) };
}
