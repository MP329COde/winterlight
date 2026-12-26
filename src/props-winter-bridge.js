// Passerelle arquée en bois : longerons courbes, planches, rambardes, culées de pierre, neige et guirlandes.
import * as THREE from 'three';
import { bump, disposeTree, glowMaterial, instances, material, mesh } from './props-kit.js';
import { createParticles, fxUpdater, twinkle, flickerLevel } from './motion-fx.js';
import { photoMaterial, worldUv } from './pbr-assets.js';
import { beam, drift, freshSnow, pole, sagCurve, snowCap, V } from './outdoor-kit.js';

// Tablier : y(x) = cambrure * (1 - (2x/L)²) + .12 ; pente dy/dx associée.
const deckY = (x, L, arch) => arch * (1 - (2 * x / L) ** 2) + .12;
const deckSlope = (x, L, arch) => -8 * arch * x / (L * L);

// Balayage d'un profil fermé [dz, dn] le long d'une courbe plane [x, y] : dn suit la normale, dz la largeur.
function sweep(path, profile) {
  const position = [], index = [], m = profile.length;
  path.forEach(([x, y], i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
    const tx = b[0] - a[0], ty = b[1] - a[1], len = Math.hypot(tx, ty) || 1;
    for (const [dz, dn] of profile) position.push(x - ty / len * dn, y + tx / len * dn, dz);
  });
  for (let i = 0; i < path.length - 1; i++) for (let k = 0; k < m; k++) {
    const k2 = (k + 1) % m, a = i * m + k, b = i * m + k2, c = (i + 1) * m + k, d = (i + 1) * m + k2;
    index.push(a, b, c, b, d, c);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index); geometry.computeVertexNormals();
  return geometry;
}
// Section rectangulaire à arêtes chanfreinées (octogone), centrée sur (dz, dn).
const octagon = (dz, dn, w, h, c = .2) => [[-w, -h + c * h], [-w, h - c * h], [-w + c * w, h], [w - c * w, h], [w, h - c * h], [w, -h + c * h], [w - c * w, -h], [-w + c * w, -h]]
  .map(([a, b]) => [dz + a, dn + b]);

export function buildWoodBridge(spec, context = {}) {
  const p = spec.params, group = new THREE.Group(), L = p.length, W = p.width, arch = p.arch, half = L / 2;
  // Matières : bois brut pour les longerons, planches brunes, vernis pour les mains courantes, pierre des culées.
  const timber = photoMaterial(context, 'timber', { roughness: .95, tint: '#d8c6aa' });
  const planksTint = photoMaterial(context, 'timber', { roughness: .95, tint: '#b89a74' });
  const varnish = photoMaterial(context, 'varnish', { roughness: .55 });
  const ashlar = photoMaterial(context, 'ashlar', { roughness: .9 });
  const iron = material('#24272b', { metalness: .7, roughness: .45 });
  const snow = freshSnow(context);
  // Courbe du tablier, échantillonnée finement.
  const path = Array.from({ length: 81 }, (_, i) => { const x = -half + L * i / 80; return [x, deckY(x, L, arch)]; });
  // Longerons : deux poutres courbes de .09 x .2, posées sous les planches.
  for (const side of [-1, 1]) {
    const z = side * (W / 2 - .07);
    const stringer = path.map(([x, y]) => [x, y - .12]);
    mesh(group, sweep(stringer, octagon(z, 0, .045, .1)), timber);
  }
  // Planches transversales : écart .012, largeur .13, légère irrégularité de longueur et de teinte.
  const count = Math.floor(L / .142);
  for (let i = 0; i < count; i++) {
    const x = -half + .07 + i * .142 + bump(i, 1) * .004, y = deckY(x, L, arch), angle = Math.atan(deckSlope(x, L, arch));
    const len = W + .12 + bump(i, 2) * .06;
    const plank = beam(group, timber, .13, .03, len, x, y - .005, 0, { name: 'timber' });
    plank.rotation.z = -angle;
    plank.material = i % 3 ? timber : planksTint;
  }
  // Rambardes : poteaux carrés .09 tous les ~.9 m, tête taillée en pyramide, des deux côtés.
  const posts = Math.max(2, Math.round(L / .9));
  for (const side of [-1, 1]) {
    const z = side * (W / 2 - .07);
    for (let i = 0; i <= posts; i++) {
      const x = -half + L * i / posts, y = deckY(x, L, arch) - .02, h = .95 + bump(i, side + 3) * .02;
      beam(group, timber, .09, h, .09, x, y + h / 2, z, { name: 'timber' });
      mesh(group, new THREE.ConeGeometry(.065, .06, 4).rotateY(Math.PI / 4), timber, x, y + h + .03, z);
    }
    // Main courante lisse (balayage elliptique) et lisse intermédiaire, suivant la courbe.
    const ellipse = Array.from({ length: 8 }, (_, k) => { const a = k / 8 * Math.PI * 2; return [z + Math.cos(a) * .04, Math.sin(a) * .035]; });
    mesh(group, sweep(path.map(([x, y]) => [x, y + .95]), ellipse.map(([dz, dn]) => [dz, dn])), varnish);
    mesh(group, sweep(path.map(([x, y]) => [x, y + .48]), ellipse.map(([dz, dn]) => [dz, dn * .8])), varnish);
    // Croix de Saint-André entre deux poteaux : deux diagonales dans le plan de la rambarde.
    for (let i = 0; i < posts; i++) {
      const x0 = -half + L * i / posts, x1 = -half + L * (i + 1) / posts, xm = (x0 + x1) / 2;
      const y0 = deckY(x0, L, arch) + .1, y1 = deckY(x1, L, arch) + .1, t0 = y0 + .75, t1 = y1 + .75;
      for (const [a, b] of [[[x0, y0], [x1, t1]], [[x1, y1], [x0, t0]]]) {
        const dx = b[0] - a[0], dy = b[1] - a[1], brace = beam(group, timber, Math.hypot(dx, dy), .05, .05, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z, { name: 'timber' });
        brace.rotation.z = Math.atan2(dy, dx);
      }
    }
  }
  // Culées de pierre aux deux bouts : bloc d'appui en moellons jusqu'au dessous du tablier.
  for (const side of [-1, 1]) {
    const x = side * (half + .12);
    mesh(group, new THREE.BoxGeometry(.45, .2 + .12, W + .6), ashlar, x, .12 / 2, 0);
  }
  // Neige : couche bosselée sur le tablier (passage tassé au milieu), bourrelets et capuchons, congères aux culées.
  if (p.snow) {
    // Couche du tablier : profil en bosse, bords arrondis (sections fines aux extrémités de la largeur).
    const bed = path.map(([x, y]) => [x, y + .03]);
    mesh(group, sweep(bed, [[-W / 2 + .06, -.03], [-W / 2 + .02, .02], [0, .04], [W / 2 - .02, .02], [W / 2 - .06, -.03]]), snow);
    for (const side of [-1, 1]) {
      const z = side * (W / 2 - .07);
      mesh(group, sweep(path.map(([x, y]) => [x, y + .96]), octagon(z, 0, .05, .02)), snow);
      for (let i = 0; i <= posts; i++) snowCap(group, snow, .12, .12, .03, -half + L * i / posts, deckY(-half + L * i / posts, L, arch) + .93, z, i + side);
    }
    drift(group, snow, .5, .35, .08, -half - .3, 0, 3);
    drift(group, snow, .5, .35, .08, half + .3, 0, 5);
  }
  // Guirlandes : ampoules en festons entre poteaux (sagCurve), halos doux autour.
  const halos = [];
  if (p.lights) {
    for (const side of [-1, 1]) {
      const z = side * (W / 2 - .07);
      for (let i = 0; i < posts; i++) {
        const x0 = -half + L * i / posts, x1 = -half + L * (i + 1) / posts;
        const from = [x0, deckY(x0, L, arch) + .95, z], to = [x1, deckY(x1, L, arch) + .95, z];
        const curve = sagCurve(from, to, .08, 10), count = 12;
        instances(group, new THREE.SphereGeometry(.017, 10, 8), glowMaterial('#ffc27b', 3), count, (k, o) => {
          curve.getPointAt((k + .5) / count, o.position);
          o.position.y -= .02; o.userData.k = k;
        });
        for (let k = 0; k < count; k++) halos.push(curve.getPointAt((k + .5) / count).toArray());
      }
    }
    // Lanternes en fer sur les quatre poteaux d'extrémité : cage, toit et verre lumineux.
    for (const x of [-half, half]) for (const side of [-1, 1]) {
      const z = side * (W / 2 - .07), y = deckY(x, L, arch) + .95;
      mesh(group, new THREE.CylinderGeometry(.05, .035, .03, 6), iron, x, y + .02, z);
      mesh(group, new THREE.CylinderGeometry(.03, .03, .1, 6, 1, true), glowMaterial('#ffc27b', 3), x, y + .08, z);
      mesh(group, new THREE.ConeGeometry(.06, .05, 6), iron, x, y + .15, z);
      halos.push([x, y + .08, z]);
    }
    group.add(createParticles('halo', halos, { color: 0xffb060, size: .17, opacity: .24 }));
  }
  const lamps = twinkle(group), particles = fxUpdater(group);
  return {
    object: group,
    animate(time, settings) { lamps(time, settings); particles(time); },
    dispose: () => disposeTree(group),
  };
}
