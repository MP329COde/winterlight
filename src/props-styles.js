// Autres styles des objets d'extérieur (banc, clôture, boîte aux lettres, braséro, réverbère).
// Le style par défaut reste dans props-outdoor.js et props-village.js ; chaque fonction ajoute ses pièces au groupe.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { bump, instances, material, mesh, srgb } from './props-kit.js';
import { beam, drift, freshSnow, pole, signTexture, snowCap } from './outdoor-kit.js';
import { photoMaterial, worldUv } from './pbr-assets.js';

const lathe = (points, sides = 32) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), sides);
const brighter = (hex, k) => '#' + srgb(hex).multiplyScalar(k).getHexString();
const HALF = Math.PI / 2;

// Clôture : « rail » (ranch, deux à trois lisses rondes) ou « iron » (grille de fer à pointes).
export function fenceStyle(group, p, context) {
  const L = p.length, H = p.height, snow = p.snow ? freshSnow(context) : null;
  const posts = Math.max(2, Math.round(L / 1.5) + 1), at = k => (k / (posts - 1) - .5) * L;
  if (p.style === 'rail') {
    const wood = photoMaterial(context, 'timber', { tint: brighter(p.color, 2), roughness: .95 });
    const levels = H > .8 ? [.3, .6, .88] : [.4, .82];
    for (let k = 0; k < posts; k++) {
      pole(group, wood, [at(k), 0, 0], [at(k), H, 0], .06, { r2: .054 });
      if (snow) snowCap(group, snow, .13, .13, .045, at(k), H - .005, 0, k + 1);
    }
    for (let k = 0; k < posts - 1; k++) levels.forEach((level, i) => {
      const y = H * level, tilt = (bump(k, i) - .5) * .03;
      pole(group, wood, [at(k) - .05, y - tilt, 0], [at(k + 1) + .05, y + tilt, 0], .038, { r2: .032 });
      if (snow) snowCap(group, snow, L / (posts - 1) - .16, .05, .022, (at(k) + at(k + 1)) / 2, y + .026, 0, k * 3 + i).rotation.z = tilt;
    });
  } else {
    const iron = material(p.color, { metalness: .6, roughness: .45 }), count = Math.max(3, Math.round(L / .13));
    const x = i => (i / (count - 1) - .5) * L;
    instances(group, new THREE.CylinderGeometry(.009, .009, H * .92, 10), iron, count, (i, o) => o.position.set(x(i), H * .46, 0));
    instances(group, new THREE.ConeGeometry(.02, .08, 4), iron, count, (i, o) => o.position.set(x(i), H * .92 + .035, 0));
    for (const level of [.12, .8]) mesh(group, new THREE.BoxGeometry(L, .025, .014), iron, 0, H * level);
    for (let k = 0; k < posts; k++) {
      mesh(group, new THREE.BoxGeometry(.05, H, .05), iron, at(k), H / 2);
      mesh(group, new THREE.SphereGeometry(.036, 16, 12), iron, at(k), H + .03);
      if (snow) snowCap(group, snow, .075, .075, .03, at(k), H + .055, 0, k + 2);
    }
    if (snow) snowCap(group, snow, L, .03, .014, 0, H * .8 + .012, 0, 3);
  }
  if (snow) for (const [dx, seed] of [[-.3, 4], [.25, 7]]) drift(group, snow, L / 3 + .15, .24, .05, dx * L, 0, seed);
}

// Banc : « log » (demi-rondin sur billots) ou « plain » (bois massif sans dossier).
export function benchStyle(group, p, context) {
  const w = p.width, snow = p.snow ? freshSnow(context) : null, wood = photoMaterial(context, 'timber', { tint: brighter(p.wood, 2), roughness: .9 });
  let top = .46, depth = .36;
  if (p.style === 'log') {
    const bark = photoMaterial(context, 'bark', { tint: '#a08c7c' });
    const half = new THREE.CylinderGeometry(.2, .2, w, 28, 1, false, 0, Math.PI).rotateZ(HALF).rotateX(Math.PI);
    half.computeBoundingBox(); if (half.boundingBox.max.y > .1) half.rotateX(Math.PI);
    mesh(group, worldUv(half, 'bark'), bark, 0, top - .03);
    beam(group, wood, w, .035, .4, 0, top - .0175);
    for (const side of [-1, 1]) mesh(group, worldUv(new THREE.CylinderGeometry(.15, .17, .3, 24), 'bark'), bark, side * (w / 2 - .25), .15);
  } else {
    depth = .4;
    for (const z of [-.105, .105]) beam(group, wood, w, .06, .195, 0, top - .03, z);
    for (const side of [-1, 1]) {
      const x = side * (w / 2 - .18);
      for (const z of [-.14, .14]) beam(group, wood, .075, .4, .075, x, .2, z);
      beam(group, wood, .06, .07, .34, x, .365);
    }
    beam(group, wood, w - .36, .06, .045, 0, .17);
  }
  if (snow) snowCap(group, snow, w - .12, depth - .06, .05, 0, top - .004, 0, 3);
}

// Boîte aux lettres : « pillar » (borne postale en fonte) ou « house » (petite maison sur poteau).
export function mailboxStyle(group, p, context) {
  const h = p.height, snow = p.snow ? freshSnow(context) : null, dark = material('#141316', { roughness: .8 });
  const paint = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(p.color), roughness: .42, metalness: .2, clearcoat: .6, clearcoatRoughness: .25, side: THREE.DoubleSide });
  const label = new THREE.MeshStandardMaterial({ map: signTexture('NOËL', { ground: '#f1e8d2', ink: '#7a1a1e', aspect: 2.2 }), roughness: .75 });
  const letter = (y, z) => { mesh(group, new RoundedBoxGeometry(.12, .07, .004, 1, .001), material('#f3ecdc', { roughness: .95 }), .005, y, z).rotation.set(-.9, 0, .06); };
  if (p.style === 'pillar') {
    const r = .2;
    mesh(group, lathe([[0, 0], [r + .03, 0], [r + .03, .06], [r + .008, .08], [r, .1], [r, h - .2], [r + .03, h - .185], [r + .035, h - .15], [r + .01, h - .11], [r * .7, h - .035], [0, h]], 48), paint);
    mesh(group, new THREE.TorusGeometry(r + .003, .008, 8, 48).rotateX(HALF), paint, 0, h * .3);
    const slot = h - .3;
    mesh(group, new RoundedBoxGeometry(.2, .05, .06, 2, .012), paint, 0, slot, r - .012);
    mesh(group, new THREE.BoxGeometry(.15, .014, .004), dark, 0, slot, r + .019);
    letter(slot + .012, r + .03);
    // Étiquette courbée sur le fût.
    const plate = new THREE.CylinderGeometry(r + .004, r + .004, .085, 16, 1, true, -.47, .94);
    mesh(group, plate, label, 0, slot - .12);
    if (snow) {
      mesh(group, lathe([[r + .03, h - .15], [r + .032, h - .115], [r * .75, h - .005], [r * .35, h + .035], [0, h + .042]], 40), snow).material.side = THREE.DoubleSide;
      drift(group, snow, .4, .34, .09, 0, 0, 3);
    }
    return;
  }
  const wood = photoMaterial(context, 'timber', { roughness: .95 }), w = .32, d = .4, base = h - .4, wall = .2, rise = .15;
  beam(group, wood, .095, base, .095, 0, base / 2);
  beam(group, wood, w + .06, .035, d + .06, 0, base);
  const shape = new THREE.Shape(); shape.moveTo(-w / 2, 0); shape.lineTo(w / 2, 0); shape.lineTo(w / 2, wall); shape.lineTo(0, wall + rise); shape.lineTo(-w / 2, wall); shape.closePath();
  mesh(group, new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2), paint, 0, base + .0175);
  const slope = Math.atan2(rise, w / 2), length = Math.hypot(rise, w / 2) + .06, y0 = base + .0175 + wall + rise;
  for (const side of [-1, 1]) {
    const cx = side * Math.cos(slope) * length / 2, cy = y0 - Math.sin(slope) * length / 2 + .012;
    beam(group, wood, length, .024, d + .1, cx, cy).rotation.z = -side * slope;
    if (snow) snowCap(group, snow, length + .02, d + .12, .05, cx + side * Math.sin(slope) * .012, cy + Math.cos(slope) * .008, 0, side + 4).rotation.z = -side * slope;
  }
  const front = d / 2 + .001, slot = base + wall - .01;
  mesh(group, new RoundedBoxGeometry(.18, .035, .01, 2, .003), material('#c9a24a', { metalness: .9, roughness: .28 }), 0, slot, front + .004);
  mesh(group, new THREE.BoxGeometry(.14, .01, .003), dark, 0, slot, front + .01);
  letter(slot + .014, front + .018);
  mesh(group, new THREE.PlaneGeometry(.17, .077), label, 0, base + .085, front + .004);
  if (snow) drift(group, snow, .34, .28, .1, 0, 0, 3);
}

// Braséro : « bowl » (vasque) ou « cage » (panier à barreaux). Le bord reste à la hauteur du feu.
export function brazierStyle(group, p, iron) {
  const s = p.size, ring = (r, y, t = .02) => mesh(group, new THREE.TorusGeometry(s * r, s * t, 8, 40).rotateX(HALF), iron, 0, s * y);
  if (p.style === 'bowl') {
    mesh(group, lathe([[0, .4], [.16, .42], [.34, .52], [.46, .66], [.53, .8], [.56, .8], [.55, .77], [.48, .63], [.35, .49], [.17, .385], [0, .37]].map(([r, y]) => [r * s, y * s]), 48), iron);
    mesh(group, lathe([[0, 0], [.32, 0], [.32, .03], [.12, .07], [.07, .14], [.07, .3], [.14, .39], [0, .39]].map(([r, y]) => [r * s, y * s]), 40), iron);
    ring(.545, .79);
    return;
  }
  instances(group, new THREE.CylinderGeometry(s * .014, s * .014, s * .42, 8), iron, 16, (i, o) => {
    const a = i * Math.PI / 8; o.position.set(Math.cos(a) * s * .44, s * .63, Math.sin(a) * s * .44); o.rotation.set(Math.sin(a) * .25, 0, -Math.cos(a) * .25);
  });
  ring(.49, .83); ring(.44, .62, .014); ring(.39, .43);
  mesh(group, new THREE.CylinderGeometry(s * .4, s * .39, s * .025, 32), iron, 0, s * .43);
  for (let i = 0; i < 4; i++) {
    const a = i * HALF + Math.PI / 4;
    pole(group, iron, [Math.cos(a) * s * .37, s * .43, Math.sin(a) * s * .37], [Math.cos(a) * s * .44, 0, Math.sin(a) * s * .44], s * .024, { sides: 10 });
  }
}

// Globe de verre dépoli et son chapeau ; `top` : base de la tête du réverbère.
export function lampGlobe(parent, p, iron, top) {
  mesh(parent, lathe([[0, 0], [.07, 0], [.1, .035], [.085, .05], [0, .05]], 28), iron, 0, top - .01);
  mesh(parent, new THREE.SphereGeometry(.17, 36, 24), new THREE.MeshPhysicalMaterial({ color: 0xfff6e6, roughness: .35, transparent: true, opacity: .62,
    emissive: srgb(p.lightColor), emissiveIntensity: p.lit ? 1.1 : 0, depthWrite: false }), 0, top + .2);
  mesh(parent, lathe([[.075, 0], [.08, .012], [.045, .04], [.015, .06], [0, .1]], 24), iron, 0, top + .355);
}

// Crosse : col de cygne partant du haut du fût, la lanterne pend au bout.
export function lampCrook(group, iron, from, reach) {
  const path = new THREE.CatmullRomCurve3([[0, from], [0, from + .24], [reach * .22, from + .47], [reach * .7, from + .5], [reach, from + .33], [reach, from + .22]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
  mesh(group, new THREE.TubeGeometry(path, 48, .02, 12), iron);
  mesh(group, new THREE.SphereGeometry(.034, 16, 12), iron, 0, from);
}
