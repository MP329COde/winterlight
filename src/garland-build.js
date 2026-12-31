// Construction d'une guirlande : fil, rameaux (garland-foliage.js), décors (garland-decor.js),
// ampoules et douilles (garland-bulbs.js). Chaque segment peut avoir ses propres réglages.
import * as THREE from 'three';
import { disposeTree, glowMaterial, instances, material, mesh, srgb } from './props-kit.js';
import { blinkLevel, segmentStyle, segmentWire, wirePoints } from './garland-wire.js';
import { layFoliage, MAX_SPRIGS } from './garland-foliage.js';
import { layDecor } from './garland-decor.js';
import { bulbGeometry, socketGeometry } from './garland-bulbs.js';
import { createParticles, fxUpdater, twinkle } from './motion-fx.js';

const BULBS = { warm: ['#ffc27b'], multicolor: ['#ff3a2a', '#2aff55', '#3a6cff', '#ffa31a'], cold: ['#cfe0ff'], candy: ['#ff3b30', '#ffffff'] };
const MAX_BULBS = 1600;
const CURVED = shape => !['zigzag', 'straight', 'icicles', 'curtain'].includes(shape);
const vec = q => new THREE.Vector3(...q);

export const bulbColors = style => style.colors === 'custom'
  ? (style.palette?.length ? style.palette : [style.bulbColor]) : BULBS[style.colors] ?? BULBS.warm;

function curveOf(points, smooth) {
  if (smooth) return new THREE.CatmullRomCurve3(points.map(vec), false, 'centripetal');
  const path = new THREE.CurvePath();
  for (let i = 1; i < points.length; i++) path.add(new THREE.LineCurve3(vec(points[i - 1]), vec(points[i])));
  return path;
}

// Guirlande droite (sans tracé) : « swags » festons sur « length » mètres.
function straight(p) {
  return Array.from({ length: 49 }, (_, i) => {
    const u = i / 48, local = (u * p.swags) % 1 || (i ? 1 : 0);
    // Aucun feston posé à la main n'a exactement la même flèche : ±12 %, et le fil ondule un peu.
    const swag = Math.min(p.swags - 1, Math.floor(u * p.swags)), slack = 1 + .12 * Math.sin(swag * 2.4 + 1);
    return [(u - .5) * p.length, -p.sag * slack * 4 * local * (1 - local) + .006 * Math.sin(u * p.length * 9), .008 * Math.sin(u * p.length * 5.3)];
  });
}

function wireTube(group, curve, points, style, mat, width) {
  if (style === 'none') return;
  const steps = Math.min(900, Math.max(12, points * 3));
  const length = curve.getLength();
  if (style !== 'twisted') {
    mesh(group, new THREE.TubeGeometry(curve, steps, (style === 'rope' ? .016 : .006) * width, style === 'rope' ? 8 : 5), mat).name = 'garland-wire';
    return;
  }
  // Deux brins torsadés autour du tracé.
  const turns = Math.max(2, length * 9), count = Math.min(1400, Math.max(32, Math.round(turns * 8)));
  const up = new THREE.Vector3(0, 1, 0), tangent = new THREE.Vector3(), side = new THREE.Vector3(), normal = new THREE.Vector3();
  for (const phase of [0, Math.PI]) {
    const strand = Array.from({ length: count + 1 }, (_, i) => {
      const u = i / count, a = u * turns * Math.PI * 2 + phase, at = curve.getPointAt(u);
      curve.getTangentAt(u, tangent); side.crossVectors(tangent, up);
      if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
      side.normalize(); normal.crossVectors(side, tangent).normalize();
      return at.addScaledVector(side, Math.cos(a) * .006 * width).addScaledVector(normal, Math.sin(a) * .006 * width);
    });
    mesh(group, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(strand), count, .0034 * width, 4), mat).name = 'garland-wire';
  }
}

export function buildGarland(spec) {
  const p = spec.params, group = new THREE.Group();
  const routed = p.points?.length > 1;
  const pieces = []; // { curve, points, style, drape }
  if (routed && p.segments?.length) {
    for (let i = 1; i < p.points.length; i++) {
      const style = segmentStyle(p, i - 1), { main, strands } = segmentWire(p.points[i - 1], p.points[i], style);
      pieces.push({ points: main, style, smooth: CURVED(style.shape), drape: true });
      for (const strand of strands) pieces.push({ points: strand, style: { ...style, density: Math.max(6, style.density) }, smooth: false, drape: false });
    }
  } else {
    const points = routed ? wirePoints(p.points, p.sag) : straight(p);
    pieces.push({ points, style: segmentStyle(p, -1), smooth: true, drape: true });
  }
  for (const piece of pieces) { piece.curve = curveOf(piece.points, piece.smooth); piece.length = piece.curve.getLength(); }
  const clothed = pieces.filter(piece => piece.drape && piece.style.greenery).reduce((sum, piece) => sum + piece.length, 0);

  const wireMat = material(p.wireColor ?? '#1c2a1e', { roughness: .5, metalness: .2 });
  const bulbs = new Map(), drops = [];
  let total = 0, seed = 1;
  for (const { curve, points, style, length, drape } of pieces) {
    if (length < .01) continue;
    wireTube(group, curve, points.length, p.wire ?? 'single', wireMat, p.wireWidth ?? 1);
    let radius = 0;
    if (drape && style.greenery) radius = layFoliage(group, curve, { species: style.foliage, fullness: style.fullness, size: style.foliageSize,
      tint: style.foliageTint === '#ffffff' ? '' : style.foliageTint, frost: style.frost, seed: seed += 13,
      budget: Math.round(MAX_SPRIGS * Math.min(1, Math.max(.05, length / clothed))) });
    if (drape && style.decor?.length) layDecor(group, curve, { decor: style.decor, density: style.decorDensity, size: style.decorSize,
      colors: style.decorColors, radius: radius || .03, seed: seed += 7 });
    if (style.lit === false) continue;
    const colors = bulbColors(style), count = Math.max(1, Math.round(length * style.density)), hang = p.hang ?? 0;
    for (let b = 0; b < count && total < MAX_BULBS; b++, total++) {
      const at = curve.getPointAt((b + .5) / count), hex = colors[total % colors.length];
      if (radius) {
        // Dans le feuillage, les ampoules tournent autour de la guirlande au lieu de former une ligne.
        const turn = Math.sin(total * 2.39996);
        at.y += turn * radius * .55;
        at.z += radius * (.78 - .34 * Math.abs(turn)) + .008; // nichées dans les rameaux, pas devant
      } else at.y -= .04;
      if (hang > 0) {
        const drop = hang * (.45 + .55 * ((b * 7919) % 11) / 10);
        drops.push([at.clone(), drop]); at.y -= drop;
      }
      // Sous les rameaux, les ampoules sont des miniatures : le végétal reste lisible.
      const size = style.bulbSize * (radius ? .66 : 1);
      const key = `${style.bulb}|${size}|${hex}|${style.glow}|${style.halo}`;
      if (!bulbs.has(key)) bulbs.set(key, { style, size, hex, list: [] });
      bulbs.get(key).list.push({ at, index: total, mode: style.blink, speed: style.speed, program: style.program });
    }
  }
  if (drops.length) instances(group, new THREE.CylinderGeometry(.0022, .0022, 1, 4), wireMat, drops.length, (i, o) => {
    const [from, drop] = drops[i];
    o.position.copy(from); o.position.y -= drop / 2; o.scale.y = drop;
  });

  // Accroches : un clou de laiton au-dessus des rameaux et le cordon qui y suspend le fil, à chaque point.
  const hooks = routed ? p.points : Array.from({ length: Math.round(p.swags) + 1 }, (_, i) => [(i / Math.round(p.swags) - .5) * p.length, 0, 0]);
  if ((p.wire ?? 'single') !== 'none' && clothed) {
    const brass = material('#c9a35a', { roughness: .28, metalness: .85 }), rise = .15;
    instances(group, new THREE.SphereGeometry(.026, 14, 10), brass, hooks.length, (i, o) => o.position.set(hooks[i][0], hooks[i][1] + rise, hooks[i][2] + .012)).name = 'garland-hooks';
    instances(group, new THREE.CylinderGeometry(.005, .005, rise, 6), brass, hooks.length, (i, o) => o.position.set(hooks[i][0], hooks[i][1] + rise / 2, hooks[i][2] + .012)).name = 'garland-loops';
  }

  const animated = [], sockets = new Map();
  for (const { style, size, hex, list } of bulbs.values()) {
    const set = instances(group, bulbGeometry(style.bulb, size), glowMaterial(hex, 3 * style.glow), list.length, (i, o) => o.position.copy(list[i].at));
    set.castShadow = false; set.name = 'garland-bulbs';
    if (list.some(b => b.mode !== 'scene')) animated.push([set, list]);
    const id = `${style.bulb}|${size}`;
    if (!sockets.has(id)) sockets.set(id, { style, size, list: [] });
    sockets.get(id).list.push(...list);
    // Halo permanent : seulement autour des ampoules qui ne s'éteignent pas.
    const still = list.filter(b => b.mode === 'scene' || b.mode === 'steady').map(b => b.at.clone().add(new THREE.Vector3(0, 0, .02)));
    if (still.length && style.halo > 0 && style.glow > 0) group.add(createParticles('halo', still,
      { color: srgb(hex).getHex(), size: .2 * size * Math.sqrt(style.halo), opacity: Math.min(.6, .22 * style.halo) }));
  }
  if (p.sockets !== false) for (const { style, size, list } of sockets.values()) {
    const set = instances(group, socketGeometry(style.bulb, size), wireMat, list.length, (i, o) => o.position.copy(list[i].at));
    set.castShadow = false; set.name = 'garland-sockets';
  }

  const lamps = twinkle(group), particles = fxUpdater(group);
  return {
    object: group,
    animate(time, settings) {
      lamps(time, settings); particles(time);
      for (const [set, list] of animated) {
        const glow = set.geometry.getAttribute('glow');
        if (!glow) continue;
        for (let i = 0; i < list.length; i++) if (list[i].mode !== 'scene') glow.array[i] = blinkLevel(list[i].mode, time, list[i].index, list[i].speed, list[i].program);
        glow.needsUpdate = true;
      }
      // Les deux extrémités restent accrochées : la retombée se balance autour de l'axe qui les joint.
      if (routed) return;
      const wind = settings?.wind ?? .3;
      group.rotation.x = wind * .1 + (.02 + .05 * Math.abs(wind)) * Math.sin(time * 1.7);
    },
    dispose: () => disposeTree(group)
  };
}
