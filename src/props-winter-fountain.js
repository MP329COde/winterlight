// Fontaine de place gelée : bassin de pierre, pied tourné, deux vasques et rideaux de glace.
// Origine au sol, au centre, face vers +Z. Déterministe (bump), sans DOM.
import * as THREE from 'three';
import { subsurface } from './subsurface.js';
import { bump, disposeTree, glowMaterial, instances, material, mesh, paintTexture } from './props-kit.js';
import { createParticles, fxUpdater } from './motion-fx.js';
import { photoMaterial, worldUv } from './pbr-assets.js';
import { drift, freshSnow, snowCap } from './outdoor-kit.js';

// Lathe : profil [rayon, hauteur] parcouru de l'intérieur vers l'extérieur.
const lathe = (points, sides = 48) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), sides);

// Pierre des vasques : photo teintée, grise et mate.
const stoneMat = context => photoMaterial(context, 'render', { tint: '#a3a8ad', roughness: .9, normal: 1.1 });

// Glace : bleutée, brillante, à peine translucide.
const iceMat = (options = {}) => subsurface(new THREE.MeshPhysicalMaterial({ color: '#cfe6f8', roughness: .06, clearcoat: 1,
  transparent: true, opacity: .6, envMapIntensity: 2.2, depthWrite: false, ...options }), 'ice');

export function buildFrozenFountain(spec, context = {}) {
  const p = spec.params, group = new THREE.Group(), s = 1;
  // Tout est modelé à la taille 1 ; l'échelle s'applique une seule fois, au groupe.
  group.scale.setScalar(p.size);
  const stone = stoneMat(context), glass = iceMat(), snow = freshSnow(context);

  // Bassin bas : paroi moulurée, margelle large à y .5, intérieur creusé (lathe).
  const basin = lathe([[0, .06], [.98, .06], [1, .14], [1, .2], [1.04, .3], [1.06, .42], [1.08, .5], [.9, .5],
    [.86, .46], [.84, .3], [.8, .12], [0, .12]]);
  mesh(group, worldUv(basin, 'ashlar'), photoMaterial(context, 'ashlar', { tint: '#e8e4dc' }), 0, 0, 0).scale.setScalar(s);

  // Plaque de glace dans le bassin, à y .4.
  const plate = mesh(group, new THREE.CircleGeometry(.84, 40).rotateX(-Math.PI / 2),
    new THREE.MeshPhysicalMaterial({ color: '#bfe0f2', roughness: .15, clearcoat: 1, transparent: true, opacity: .7 }), 0, .4 * s, 0);
  plate.scale.setScalar(s);

  // Pied central en balustre, puis vasques moyenne (y 1.05) et haute (y 1.6), bord ourlé.
  const pedestal = lathe([[.2, .12], [.16, .2], [.1, .32], [.14, .42], [.09, .56], [.12, .7], [.09, .84], [.13, .96],
    [.2, 1.02], [.0, 1.02]], 32);
  mesh(group, worldUv(pedestal, 'render'), stone, 0, 0, 0).scale.setScalar(s);
  const bowl = (radius, y) => lathe([[0, y - .06], [radius * .9, y - .06], [radius, y], [radius + .03, y + .04],
    [radius + .02, y + .08], [radius - .03, y + .1], [radius - .05, y + .05], [0, y + .03]], 40);
  const mid = mesh(group, bowl(.62, 1.05), stone, 0, 0, 0); mid.scale.setScalar(s);
  const high = mesh(group, bowl(.32, 1.6), stone, 0, 0, 0); high.scale.setScalar(s);
  // Pomme de pin en pierre au sommet.
  const cone = mesh(group, lathe([[0, 0], [.07, .02], [.09, .08], [.06, .16], [.04, .22], [0, .26]], 20), stone, 0, 1.68, 0);
  cone.scale.setScalar(s);
  // Rideaux de stalactites sous le bord de chaque vasque : profil effilé à bourrelets.
  const icicle = lathe([[0, 0], [.035, .02], [.03, .1], [.02, .3], [.034, .4], [.016, .6], [.006, .8], [0, .84]], 10);
  const curtain = (count, radius, y, seed) => instances(group, icicle, glass, count, (i, o) => {
    const a = i / count * Math.PI * 2 + bump(i, seed) * .1, bulge = bump(i, seed + 1);
    o.position.set(Math.cos(a) * (radius - .02), y, Math.sin(a) * (radius - .02));
    o.rotation.x = Math.PI; // pendent vers le bas
    o.scale.set(.6 + .8 * bulge, .25 + .75 * bulge * bulge * p.ice, .6 + .8 * bulge);
  });
  if (p.ice > 0) { curtain(60, .62, 1.0, 8).scale.setScalar(s); curtain(34, .32, 1.55, 9).scale.setScalar(s); }
  // Colonnes de glace : l'eau figée jusqu'à l'étage du dessous, là où elle débordait le plus.
  if (p.ice > 0) {
    const column = lathe([[0, 0], [.05, 0], [.034, .12], [.026, .35], [.03, .6], [.045, .85], [.08, .97], [.1, 1], [0, 1]], 12);
    const columns = (count, radius, top, bottom, seed) => instances(group, column, glass, count, (i, o) => {
      const a = (i + bump(i, seed) * .5) / count * Math.PI * 2, w = (.7 + .6 * bump(i, seed + 1)) * (.5 + .5 * p.ice);
      o.position.set(Math.cos(a) * radius, top, Math.sin(a) * radius);
      o.rotation.set(Math.PI, a, 0);
      o.scale.set(w, top - bottom, w * (1.1 + .5 * bump(i, seed + 2)));
    });
    columns(9, .61, 1.04, .4, 21); columns(5, .31, 1.6, 1.12, 27);
  }
  // Neige : margelle, vasques et pomme, congère au pied.
  if (p.snow) {
    const rim = new THREE.TorusGeometry(.97, .05, 10, 64).rotateX(Math.PI / 2);
    const rimAt = rim.attributes.position;
    for (let i = 0; i < rimAt.count; i++) rimAt.setY(i, rimAt.getY(i) * (1 + .3 * bump(i, 4)));
    mesh(group, rim, snow, 0, .52 * s, 0).scale.setScalar(s);
    snowCap(group, snow, .3, .3, .05, 0, 1.64, 0, 3).scale.setScalar(s);
    for (const [r, y, seed] of [[.6, 1.1, 5], [.31, 1.64, 6]]) {
      const dome = new THREE.SphereGeometry(r, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2 - .1).scale(1, .12, 1);
      mesh(group, dome, snow, 0, y * s, 0).scale.setScalar(s);
    }
    drift(group, snow, .9 * s, .9 * s, .14 * s, 0, 0, 7);
  }
  // Éclats sur la glace, gouttes lentes au bout de quelques stalactites.
  group.add(createParticles('glint', Array.from({ length: 10 }, (_, i) => [(bump(i, 12) - .5) * .8 * s, .3 * s, (bump(i, 13) - .5) * .8 * s]),
    { color: 0xe6f0ff, boost: 1.9, size: .04 * s }));
  const drips = Array.from({ length: 6 }, (_, i) => [Math.cos(i) * .6 * s, .14 * s, Math.sin(i) * .6 * s]);
  group.add(createParticles('drip', drips, { color: 0xbfe0ff, size: .03 * s, life: 4, travel: .25 }));
  // Lueur bleu-blanc dans le bassin : halo doux et une lumière ponctuelle.
  if (p.lights) {
    group.add(createParticles('halo', [[0, .5 * s, 0]], { color: 0xbfe0ff, size: .9 * s, opacity: .18 }));
    const light = new THREE.PointLight('#bfe0ff', 2 * p.size, 5 * p.size);
    light.position.set(0, .7 * s, 0); light.userData.liteSkip = true; group.add(light);
    glass.emissive = new THREE.Color('#9fc8e8'); glass.emissiveIntensity = .15;
  }
  const update = fxUpdater(group);
  return { object: group, animate(time) { update(time); }, dispose: () => disposeTree(group) };
}
