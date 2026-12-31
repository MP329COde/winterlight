// Étang gelé : glace bleu-gris rayée par les patins, bourrelet de neige soufflée sur la rive,
// cailloux pris dans la neige et touffes de roseaux givrés. Origine au sol, face vers +Z.
import * as THREE from 'three';
import { bump, disposeTree, instances, material, mesh } from './props-kit.js';
import { photoMaterial, worldUv } from './pbr-assets.js';
import { freshSnow, pole, stoneGeometry } from './outdoor-kit.js';
import { createParticles, fxUpdater } from './motion-fx.js';
import { createReflectiveSurface } from './reflective-surface.js';
import { WATER_KEYS } from './water-look.js';

const LIVE = [...WATER_KEYS, 'color', 'reflection'];

const TAU = Math.PI * 2;
const SEGMENTS = 160;

// Contour de la rive : ellipse modulée de ±12 % par sinus, selon la graine.
function shoreRadius(a, seed) {
  return 1 + .12 * Math.sin(a * 3 + seed) * .6 + .12 * Math.sin(a * 5 - seed * 1.7) * .4;
}
function shorePoint(a, width, depth, seed, scale = 1) {
  const r = shoreRadius(a, seed) * scale;
  return [Math.cos(a) * width / 2 * r, Math.sin(a) * depth / 2 * r];
}

export function buildIcePond(spec, context = {}) {
  const p = spec.params, group = new THREE.Group();
  const { width, depth, scratches, seed } = p, s = seed * .7;
  // Glace : disque suivant la rive, dans le plan XY puis couché ; elle reflète vraiment la scène.
  const shape = new THREE.Shape();
  for (let i = 0; i <= SEGMENTS; i++) {
    const [x, z] = shorePoint(i / SEGMENTS * TAU, width, depth, s, .985);
    i ? shape.lineTo(x, -z) : shape.moveTo(x, -z);
  }
  // Gelé ou dégelé : le même contour, en glace rayée ou en eau dormante.
  const thawed = p.surface === 'water';
  const ice = createReflectiveSurface(new THREE.ShapeGeometry(shape, 1), { kind: thawed ? 'water' : 'ice', color: p.color ?? '#1c3a4e',
    reflection: p.reflection ?? .6, dust: .3, scratches: scratches * .7, ripple: p.ripple, shore: thawed ? 'circle' : 'none',
    half: [width / 2, depth / 2], shoreIce: thawed ? .25 : 0, seed, resolution: 512, look: p });
  ice.mesh.rotation.x = -Math.PI / 2; ice.mesh.position.y = .015; ice.mesh.receiveShadow = true;
  group.add(ice.mesh);
  // Bourrelet de neige soufflée : de l'intérieur (y .01) monte vers .12–.2, redescend sous le sol à l'extérieur.
  const snow = freshSnow(context), rings = 6, rim = [];
  const ringIndex = [];
  for (let k = 0; k <= SEGMENTS; k++) {
    const a = k / SEGMENTS * TAU, lump = 1 + .2 * bump(k, s + 5);
    for (let r = 0; r <= rings; r++) {
      const t = r / rings;
      const [x, z] = shorePoint(a, width, depth, s, .97 + .18 * t);
      const h = t < .5 ? .01 + (.14 + .05 * Math.sin(k * .4 + s)) * (t / .5) * lump : (.14 + .05 * Math.sin(k * .4 + s)) * (1 - (t - .5) / .5) * lump - (t - .5) * .18;
      rim.push(x, h, z);
    }
  }
  for (let k = 0; k < SEGMENTS; k++) for (let r = 0; r < rings; r++) {
    const a = k * (rings + 1) + r, b = a + rings + 1;
    ringIndex.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const rimGeo = new THREE.BufferGeometry();
  rimGeo.setAttribute('position', new THREE.Float32BufferAttribute(rim, 3));
  rimGeo.setIndex(ringIndex); rimGeo.computeVertexNormals();
  mesh(group, worldUv(rimGeo, 'snow'), snow);
  // Cailloux à demi pris dans la neige, matière drystone.
  for (let kind = 0; kind < 3; kind++) instances(group, stoneGeometry(kind + 2, 'stone', .5), photoMaterial(context, 'stone'), 5, (i, o) => {
    const k = i + kind * 5, [x, z] = shorePoint((bump(k >> 1, s + 9) + (k % 2) * .025) * TAU, width, depth, s, 1.03 + .05 * bump(k, 10)), size = .1 + .16 * bump(k, 4) ** 2;
    o.position.set(x, .08, z); o.rotation.set(bump(k, 1), bump(k, 2) * 6, bump(k, 3)); o.scale.set(size * 1.3, size * .8, size);
  }, ['#c8c4bb', '#a6a29a', '#8f8a82']);
  // Roseaux : touffes de tiges fines courbées sur la rive, massettes brunes au centre.
  const reedsGroup = [];
  if (p.reeds) {
    const reedMat = material('#ffffff', { roughness: .85 }), head = material('#4a2f1c', { roughness: 1 });
    for (let t = 0; t < 9; t++) {
      const a = bump(t, s + 20) * TAU, [x, z] = shorePoint(a, width, depth, s, 1.04);
      const tuft = new THREE.Group(); tuft.position.set(x, 0, z); group.add(tuft); reedsGroup.push(tuft);
      instances(tuft, new THREE.ConeGeometry(.0045, 1, 4).translate(0, .5, 0), reedMat, 60, (i, o) => {
        o.position.set((bump(i, t) - .5) * .26, 0, (bump(i, t + 1) - .5) * .2);
        o.rotation.set((bump(i, t + 2) - .5) * .25, 0, (bump(i, t + 3) - .5) * .25);
        o.scale.set(1, .25 + .6 * bump(i, t + 4), 1);
      }, ['#c9b98a', '#b09a66', '#dfe3e2', '#a58d5c']);
      for (let k = 0; k < 4; k++) {
        const x0 = (bump(k, t + 7) - .5) * .2, z0 = (bump(k, t + 8) - .5) * .16, h = .62 + .3 * bump(k, t + 9), lean = (bump(k, t + 10) - .5) * .16;
        pole(tuft, reedMat, [x0, 0, z0], [x0 + lean, h, z0], .004, { sides: 5 });
        mesh(tuft, new THREE.CapsuleGeometry(.014, .085, 4, 10), head, x0 + lean, h, z0).rotation.z = -lean;
      }
    }
  }
  const reedAnim = reedsGroup.map((g, i) => (time) => { g.rotation.z = Math.sin(time * .9 + i) * .02; });
  // Brillances sur la glace.
  const glints = createParticles('glint', Array.from({ length: 12 }, (_, i) => shorePoint(bump(i, 40) * TAU, width, depth, s, .5 * bump(i, 41))
    .concat([.02])).map(([x, z, y]) => new THREE.Vector3(x, y, z)), { color: 0xdfeaf6, boost: 1.2, size: .05 });
  group.add(glints);
  const update = fxUpdater(group);
  return { object: group, tunable: LIVE, tune(params) { ice.tune(Object.fromEntries(LIVE.map(key => [key, params[key]]))); }, animate(time) { ice.animate(time); update(time); reedAnim.forEach(f => f(time)); }, dispose() { ice.dispose(); disposeTree(group); } };
}
