import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { bump, disposeTree, glowMaterial, instances, material, mesh, srgb } from './props-kit.js';
import { createParticles, fxUpdater, instancePoints, twinkle } from './motion-fx.js';
import { photoMaterial, worldUv } from './pbr-assets.js';
import { bow, freshSnow, pine, pole, sagCurve, satin, snowCap, V } from './outdoor-kit.js';

// Kiosque à musique octogonal : soubassement de pierre, colonnes tournées, dentelle et toit en cloche.
// Toutes les cotes suivent R = width / 2 ; face vers +Z (marches et entrée). Sommets de l'octogone
// à θ = k·45°, θ = 0 sur +Z.
export function buildBandstand(spec, context = {}) {
  const p = spec.params, group = new THREE.Group(), R = p.width / 2, H = p.width * 1.15;
  const PLINTH = .45, FLOOR = PLINTH + .03, COL = H * .62 - FLOOR;
  const stone = photoMaterial(context, 'ashlar', { roughness: .9 });
  const floorMat = photoMaterial(context, 'pine', { roughness: .8 });
  const paint = new THREE.MeshPhysicalMaterial({ color: srgb(p.color), roughness: .45, clearcoat: .15 });
  const slate = photoMaterial(context, 'slate', { tint: p.roofColor, roughness: .6 });
  const snow = freshSnow(context);
  const vertex = k => V(R * Math.sin(k * Math.PI / 4), 0, R * Math.cos(k * Math.PI / 4));

  // Soubassement en pierre octogonale, corniche débordante et plancher de pin.
  mesh(group, worldUv(new THREE.CylinderGeometry(R * .94, R * .98, PLINTH, 8), 'ashlar'), stone, 0, PLINTH / 2, 0);
  mesh(group, worldUv(new THREE.CylinderGeometry(R * 1.04, R * 1.02, .07, 8), 'ashlar'), stone, 0, PLINTH + .035, 0);
  mesh(group, worldUv(new THREE.CylinderGeometry(R * .9, R * .9, .05, 8), 'pine'), floorMat, 0, FLOOR - .025, 0);

  // Trois marches côté +Z, en pierre aux arêtes adoucies.
  for (let s = 0; s < 3; s++) {
    const h = PLINTH * (s + 1) / 3, d = .3 * R / 1.7;
    mesh(group, worldUv(new RoundedBoxGeometry(R * .42, h, d, 2, .02), 'ashlar'), stone, 0, h / 2, R * .98 + d * (2 - s) + d / 2 - d * 0.5 + .01);
  }
  // Huit colonnes tournées (base, fût galbé, chapiteau) aux sommets ; garde-corps entre elles, sauf +Z.
  const column = new THREE.LatheGeometry([[2, 0], [2, .035], [1.5, .06], [1.2, .09], [1, .2], [.92, .5], [1, .85], [1.1, .9], [1.4, .93], [2.2, .97], [2.2, 1]]
    .map(([k, t]) => new THREE.Vector2(k * R * .03, t * COL)), 16);
  for (let k = 0; k < 8; k++) mesh(group, column, paint, vertex(k).x, FLOOR, vertex(k).z);
  // Garde-corps : lisse haute, lisse basse et balustres tournés en instances (segments 1 à 6).
  const segs = [1, 2, 3, 4, 5, 6], rail = (y, r) => segs.forEach(k => pole(group, paint, [vertex(k).x, y, vertex(k).z], [vertex(k + 1).x, y, vertex(k + 1).z], r));
  rail(FLOOR + .92, R * .012); rail(FLOOR + .25, R * .01);
  const baluster = new THREE.LatheGeometry([[.02, 0], [.035, .05], [.02, .12], [.03, .3], [.02, .5], [.035, .7], [.02, .85], [.03, .95], [.04, 1]]
    .map(([r, t]) => new THREE.Vector2(r * R, t * .67)), 10);
  instances(group, baluster, paint, segs.length * 6, (i, o) => {
    const k = segs[Math.floor(i / 6)], t = (i % 6 + .5) / 6, a = vertex(k), b = vertex(k + 1);
    o.position.set(a.x + (b.x - a.x) * t, FLOOR + .25, a.z + (b.z - a.z) * t);
  });
  // Entablature : frise octogonale et corniche débordante posées sur les chapiteaux.
  const top = FLOOR + COL;
  mesh(group, new THREE.CylinderGeometry(R * .97, R * .97, .16, 8), paint, 0, top + .08, 0).rotation.y = Math.PI / 8;
  mesh(group, new THREE.CylinderGeometry(R * 1.07, R * 1.05, .06, 8), paint, 0, top + .19, 0).rotation.y = Math.PI / 8;
  // Arches découpées en dentelle entre les colonnes : arc plein, ouverture et deux petits ronds.
  const lace = (w, a, t = w * .09) => {
    // Arche de largeur w, de base à base et de sommet à top (hauteur totale a).
    const arch = (s, base, width, top) => { const r = width / 2, h = top - base - r; s.moveTo(-r, base); s.lineTo(r, base); s.lineTo(r, base + h); s.absarc(0, base + h, r, 0, Math.PI, false); s.lineTo(-r, base); return s; };
    const shape = arch(new THREE.Shape(), 0, w, a), opening = arch(new THREE.Path(), t, w - 2 * t, a - t);
    shape.holes.push(opening);
    for (const sx of [-1, 1]) { const hole = new THREE.Path(); hole.absarc(sx * (w / 2 - t * .5), t * .5, t * .3, 0, Math.PI * 2); shape.holes.push(hole); }
    return new THREE.ExtrudeGeometry(shape, { depth: .02, bevelEnabled: true, bevelSize: .005, bevelThickness: .005, bevelSegments: 2, curveSegments: 14 });
  };
  for (let k = 0; k < 8; k++) {
    const a = vertex(k), b = vertex(k + 1), dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz), w = L - R * .14;
    const arch = mesh(group, lace(w, COL - 1.1 - .04), paint, (a.x + b.x) / 2, FLOOR + 1.1, (a.z + b.z) / 2);
    arch.rotation.y = Math.atan2(-dz, dx);
  }
  // Toit en cloche octogonal (profil tourné, 8 segments, facettes nettes), lambrequin, arêtiers, lanterneau et épi.
  const y0 = top + .22, Rb = R * 1.12, Hr = H - y0 - .02;
  const bell = (n, scale = 1, lift = 0) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n * (n === 14 ? 1 : .85);
    return new THREE.Vector2(Rb * scale * (1 - t ** 2.2) ** .85 + (lift ? .02 * bump(i, 4) : 0), y0 + lift + Hr * t); });
  slate.flatShading = true; slate.needsUpdate = true;
  mesh(group, new THREE.LatheGeometry(bell(14), 8), slate, 0, 0, 0);
  // Lambrequin : planchettes peintes en frise au débord, à hauteur variable.
  instances(group, new RoundedBoxGeometry(R * .14, .15, .02, 2, .004), paint, 48, (i, o) => {
    const k = Math.floor(i / 6), t = (i % 6 + .5) / 6, a = vertex(k), b = vertex(k + 1), x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, r = Math.hypot(x, z);
    o.position.set(x * Rb * .999 / r, y0 - .09, z * Rb * .999 / r); o.rotation.y = Math.atan2(-(b.z - a.z), b.x - a.x); o.scale.y = .8 + .3 * bump(i, 5);
  });
  // Arêtiers : huit baguettes du sommet aux angles de l'égout.
  for (let k = 0; k < 8; k++) { const a = vertex(k); pole(group, slate, [0, H - .03, 0], [a.x * Rb / R, y0, a.z * Rb / R], R * .014); }
  // Lanterneau, épi doré.
  const gold = material('#c9a24a', { metalness: .9, roughness: .28 });
  mesh(group, new THREE.CylinderGeometry(R * .1, R * .12, .22, 8), paint, 0, H, 0);
  mesh(group, new THREE.SphereGeometry(R * .05, 16, 12), gold, 0, H + .14, 0);
  pole(group, gold, [0, H + .11, 0], [0, H + .3, 0], R * .01);
  // Neige : même profil un peu plus épais, bosselé, couvrant les 85 % du haut ; marches et lisses enneigées.
  if (p.snow) {
    mesh(group, new THREE.LatheGeometry(bell(12, 1.03, .03), 8), snow, 0, 0, 0);
    [0, 1, 2].forEach(s => snowCap(group, snow, R * .42, .3 * R / 1.7, .03, 0, PLINTH * (s + 1) / 3, R * .98 + .3 * R / 1.7 * (2 - s) + .01, s + 1));
    for (const k of [1, 2, 3, 4, 5, 6]) pole(group, snow, [vertex(k).x, FLOOR + .945, vertex(k).z], [vertex(k + 1).x, FLOOR + .945, vertex(k + 1).z], R * .02);
  }
  // Guirlandes de pin sur les lisses, avec un nœud rouge à chaque colonne.
  if (p.greenery) {
    for (const k of [1, 2, 3, 4, 5, 6]) {
      const a = vertex(k), b = vertex(k + 1);
      pine(group, sagCurve([a.x, FLOOR + .98, a.z], [b.x, FLOOR + .98, b.z], .1), R * .05, { snow: p.snow ? .5 : 0, hang: .3, seed: k });
    }
    const red = satin('#b3151f');
    for (let k = 0; k < 8; k++) { const v = vertex(k), set = bow(group, red, R * .09, v.x * 1.02, FLOOR + COL * .8, v.z * 1.02); set.rotation.y = Math.atan2(v.x, v.z); }
  }
  // Ampoules : festons le long du bord du toit, spirales autour des colonnes, lueur chaude sous le toit.
  if (p.lights) {
    const Y = y0 - .12, festoons = Array.from({ length: 8 }, (_, k) => sagCurve([vertex(k).x * Rb / R, Y, vertex(k).z * Rb / R], [vertex(k + 1).x * Rb / R, Y, vertex(k + 1).z * Rb / R], .15 * R / 1.7));
    const lamp = glowMaterial('#ffc27b', 3), bulb = () => new THREE.SphereGeometry(.02, 8, 6);
    const garland = instances(group, bulb(), lamp, 96, (i, o) => festoons[Math.floor(i / 12)].getPointAt((i % 12 + .5) / 12, o.position));
    const rc = R * .045, spiral = instances(group, bulb(), lamp, 80, (i, o) => {
      const k = Math.floor(i / 10), j = i % 10, v = vertex(k), a = j * .7 + k;
      o.position.set(v.x + Math.cos(a) * rc, FLOOR + .15 + j / 9 * (COL - .3), v.z + Math.sin(a) * rc);
    });
    const light = new THREE.PointLight('#ffc27b', 2, R * 4);
    light.position.set(0, top - .1, 0); light.userData.liteSkip = true; group.add(light);
    group.add(createParticles('halo', [...instancePoints(garland, 2, [0, 0, .02]), ...instancePoints(spiral, 1, [0, 0, .02])], { color: 0xffb060, size: R * .1, opacity: .24 }));
  }
  const lamps = twinkle(group), particles = fxUpdater(group);
  // @@PARTIE
  return { object: group, animate(time, settings) { lamps(time, settings); particles(time); }, dispose: () => disposeTree(group) };
}
