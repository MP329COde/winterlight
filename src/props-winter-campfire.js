// Feu de camp d'hiver : cercle de pierres, cendres, bûches en tipi, flammes, chaudron et bancs en
// rondins. Origine au sol, au centre du foyer, face vers +Z, unités en mètres.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { bump, disposeTree, glowMaterial, instances, material, mesh, paintTexture } from './props-kit.js';
import { createParticles, flickerLevel, fxUpdater, scatterPoints } from './motion-fx.js';
import { createPlume } from './life-common.js';
import { createFire, freshSnow, pole, snowCap, drift, stoneGeometry } from './outdoor-kit.js';
import { photoMaterial, worldUv } from './pbr-assets.js';

// Objet animé : particules, puis flammes, fumée et lumière selon le réglage.
function done(group, motion = null) {
  const particles = fxUpdater(group);
  return { object: group, animate(time, settings) { particles(time); motion?.(time, settings); }, dispose: () => disposeTree(group) };
}

export function buildCampfire(spec, context = {}) {
  const p = spec.params, group = new THREE.Group(), s = p.size;
  const snow = p.snow ? freshSnow(context) : null;

  // Cercle de 13 pierres (diamètre 1 m), tailles variées ; la face intérieure est noircie par la suie.
  const stoneMat = photoMaterial(context, 'stone', { tint: '#9a948a', roughness: .95 });
  const stoneGeo = stoneGeometry(4, 'stone', .5).scale(.23, .17, .19);
  instances(group, stoneGeo, stoneMat, 13, (i, o) => {
    const a = i / 13 * Math.PI * 2 + bump(i, 3) * .15, r = s * (.5 + .03 * bump(i, 4));
    o.position.set(Math.cos(a) * r, .06 * s, Math.sin(a) * r);
    o.rotation.set(bump(i, 5) * .3, -a, bump(i, 6) * .2);
    o.scale.set(s * (.7 + .5 * bump(i, 7)), s * (.7 + .5 * bump(i, 8)), s * (.8 + .4 * bump(i, 9)));
  }, ['#8a847a', '#6f6a62', '#9d978c']);

  // Sol de cendres et de terre noircie : disque irrégulier qui se fond dans la neige.
  const soot = paintTexture(128, 128, (u, v) => {
    const d = Math.hypot(u - .5, v - .5) * 2, n = bump(Math.floor(u * 40), Math.floor(v * 40));
    const k = 1 - Math.min(1, Math.max(0, (d - .72 - .1 * n) / .2));
    return [24 + 30 * n, 20 + 24 * n, 18 + 20 * n, 255 * k];
  });
  const ground = new THREE.MeshStandardMaterial({ map: soot, transparent: true, depthWrite: false, roughness: 1 });
  mesh(group, new THREE.CircleGeometry(s * .95, 48).rotateX(-Math.PI / 2), ground, 0, .004 * s, 0);

  // Bûches en tipi : sept rondins, bouts coupés clairs.
  const bark = photoMaterial(context, 'bark', { tint: '#8a7a70' });
  for (let i = 0; i < 7; i++) {
    const a = i * 2.39996, from = [Math.cos(a) * s * .3, s * .02, Math.sin(a) * s * .3];
    pole(group, bark, from, [-Math.cos(a) * s * .05, s * .6, -Math.sin(a) * s * .05], s * .045, { name: 'bark' });
  }
  // Deux bûches au sol et braises incandescentes.
  for (const a of [.6, 2.9]) pole(group, bark, [Math.cos(a) * s * .15, s * .045, Math.sin(a) * s * .15], [Math.cos(a) * s * .22, s * .045, Math.sin(a) * s * .22 + s * .25], s * .045, { name: 'bark' });

  let fires = [], smoke = null, light = null;
  if (p.lit) {
    fires = [[0, 0, .95, 1.1, 1], [-.12, .1, .5, .75, .8], [.14, -.08, .45, .8, .8]].map(([x, z, w, h, k], i) =>
      createFire(group, { width: s * w, height: s * h, x: s * x, y: s * .3, z: s * z, seed: i * 1.7 + 2, strength: k }));
    group.add(createParticles('spark', scatterPoints(30, rand => [(rand(1) - .5) * s * .4, s * .35, (rand(2) - .5) * s * .4], 4),
      { color: 0xff8a2a, boost: 3, size: s * .04, life: 1.8, travel: s * 1.8, drift: [s * .3, 0, 0] }));
    group.add(createParticles('halo', [[0, s * .4, 0]], { color: 0xff7a28, size: s * 2.4, opacity: .2 }));
    smoke = createPlume({ time: { value: 0 }, count: 16, life: 5, rise: s * 2.8, spread: s * .3, sizeStart: s * .18,
      sizeEnd: s * .9, curl: s * .2, drift: [s * .5, 0, 0], color: 0x6d7482, opacity: .14, name: 'fx-smoke' });
    smoke.position.y = s * .7; smoke.userData.fx = true; group.add(smoke);
    if (p.glow > 0) {
      light = new THREE.PointLight(0xff8a30, 3 * p.glow, 6, 2);
      light.position.y = s * .5; light.userData.liteSkip = true; group.add(light);
    }
  }
  // Bancs : demi-rondins de 1,3 m sur deux billots, en arc à 1,55 m, tournés vers le feu, côté +Z libre.
  const cut = paintTexture(64, 64, (u, v) => {
    const d = Math.hypot(u - .5, v - .5) * 2, ring = .5 + .5 * Math.sin(d * 40);
    return [200 - 30 * ring, 170 - 35 * ring, 120 - 30 * ring, 255];
  });
  const plank = new THREE.MeshStandardMaterial({ map: cut, roughness: .8 });
  const pine = photoMaterial(context, 'pine', { tint: '#c9a477', roughness: .9 });
  for (let i = 0; i < p.benches; i++) {
    const a = -Math.PI * .5 + (i + 1) / (p.benches + 1) * Math.PI * 1.1 - Math.PI * .55 + Math.PI * .5 * (i % 2 ? .05 : -.05);
    const x = Math.cos(a) * 1.55 * s, z = Math.sin(a) * 1.55 * s, facing = -a + Math.PI / 2;
    const half = new THREE.CylinderGeometry(.13 * s, .13 * s, 1.3 * s, 20, 1, false, 0, Math.PI).rotateZ(Math.PI / 2);
    const bench = mesh(group, worldUv(half, 'bark'), bark, x, .3 * s, z);
    bench.rotation.y = facing; bench.position.y = .3 * s;
    mesh(group, new THREE.BoxGeometry(1.3 * s, .02 * s, .24 * s), pine, x, .43 * s, z).rotation.y = facing;
    for (const side of [-1, 1]) {
      const bx = Math.cos(facing) * side * .45 * s, bz = -Math.sin(facing) * side * .45 * s;
      mesh(group, new THREE.CylinderGeometry(.14 * s, .16 * s, .3 * s, 14), plank, x + bx, .15 * s, z + bz);
    }
    if (p.snow && i % 2 === 0) snowCap(group, snow, 1.1 * s, .18 * s, .025 * s, x, .43 * s + .01, z, i + 3).rotation.y = facing;
  }
  // Couverture écossaise drapée sur le premier banc.
  if (p.benches > 0) {
    const tartan = paintTexture(64, 64, (u, v) => {
      const a = Math.abs(Math.sin(u * Math.PI * 6)) > .8 || Math.abs(Math.sin(v * Math.PI * 6)) > .8;
      const b = Math.abs(Math.sin(u * Math.PI * 12 + 1)) > .9 || Math.abs(Math.sin(v * Math.PI * 12 + 1)) > .9;
      return a ? [150, 30, 40, 255] : b ? [40, 90, 60, 255] : [200, 190, 170, 255];
    });
    const a = -Math.PI * .5 + (1 / (p.benches + 1)) * Math.PI * 1.1 - Math.PI * .55 - Math.PI * .5 * .05;
    const x = Math.cos(a) * 1.55 * s, z = Math.sin(a) * 1.55 * s;
    const blanket = new THREE.MeshStandardMaterial({ map: tartan, roughness: .9, side: THREE.DoubleSide });
    // Couverture posée à plat sur le dessus du banc, longueur dans le sens du rondin.
    mesh(group, new RoundedBoxGeometry(.9 * s, .02 * s, .42 * s, 2, .008 * s), blanket, x, .45 * s, z).rotation.y = -a + Math.PI / 2;
  }
  // Neige : petites calottes sur les pierres extérieures et congère derrière les bancs.
  if (snow) {
    for (let i = 0; i < 13; i += 2) {
      const a = i / 13 * Math.PI * 2, r = s * .58;
      snowCap(group, snow, .12 * s, .09 * s, .025 * s, Math.cos(a) * r, .12 * s, Math.sin(a) * r, i + 1);
    }
    if (p.benches > 0) drift(group, snow, 1.6 * s, .5 * s, .12 * s, 0, -1.9 * s, 5);
  }
  // Chaudron : trépied de trois perches de 1,5 m liées en haut, chaîne et chaudron en fonte à y ≈ .75.
  if (p.kettle) {
    const iron = material('#202022', { metalness: .6, roughness: .5 }), top = s * 1.35;
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI * 2 / 3 + .3;
      pole(group, bark, [Math.cos(a) * s * .75, 0, Math.sin(a) * s * .75], [0, top, 0], s * .022, { name: 'bark' });
    }
    pole(group, bark, [.4 * s, top - .02, 0], [-.4 * s, top - .02, 0], s * .012, { name: 'bark' });
    instances(group, new THREE.TorusGeometry(s * .014, s * .004, 6, 12), iron, 22, (i, o) => {
      o.position.set(0, top - s * .05 - i * s * .028, 0); o.rotation.set(i % 2 ? 0 : Math.PI / 2, 0, 0);
    });
    const pot = new THREE.LatheGeometry([[0, 0], [.1, .005], [.19, .08], [.2, .2], [.17, .3], [.11, .33], [.12, .345], [.0, .35]]
      .map(([r, y]) => new THREE.Vector2(r * s, y * s)), 32);
    mesh(group, pot, iron, 0, .75 * s - .17 * s, 0);
    mesh(group, new THREE.TorusGeometry(s * .2, s * .012, 8, 24, Math.PI).rotateY(Math.PI / 2), iron, 0, .75 * s + .14 * s, 0);
    if (p.lit) group.add(createParticles('halo', [[0, .9 * s, 0]], { color: 0xdedede, size: s * .5, opacity: .12 }));
  }
  return done(group, p.lit ? (time, settings) => {
    // Réglage « Fumée » : par l'opacité, la visibilité restant au rendu allégé.
    if (smoke) smoke.material.uniforms.opacity.value = settings?.smoke === false ? 0 : .14;
    fires.forEach(fire => fire.animate(time));
    if (light) light.intensity = 3 * p.glow * flickerLevel(time, 1);
  } : null);
}
