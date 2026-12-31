// Garde-corps des ponts : suivent la courbe du tablier deckY(x), de chaque côté.
import * as THREE from 'three';
import { bump } from './props-kit.js';
import { snowCap } from './outdoor-kit.js';
import { ironMaterial, woodMaterial } from './props-span-fittings.js';

export const RAIL_HEIGHT = .95;
export const AUTO_RAIL = { stone: 'parapet', covered: 'none', suspension: 'rope', iron: 'balusters', japanese: 'japanese', logs: 'wood', ponton: 'rope' };

export function buildRails({ group, parts, context, p, kind, deckY, half, sides, snow }) {
  if (kind === 'none' || kind === 'parapet') return;
  const metal = kind === 'wire' || (kind === 'balusters' && p.style === 'iron');
  const lacquer = kind === 'japanese';
  const main = metal ? ironMaterial(p.paint) : lacquer ? ironMaterial(p.paint) : woodMaterial(context, p.paint);
  if (lacquer) { main.metalness = .15; main.roughness = .32; }
  const posts = Math.max(1, Math.round(2 * half / (lacquer ? .8 : metal ? 1.1 : .9)));
  const x = i => -half + 2 * half * i / posts;
  const line = (dy, z, from = -half, to = half, steps = 32) => Array.from({ length: steps + 1 }, (_, i) => {
    const at = from + (to - from) * i / steps; return [at, deckY(at) + dy, z];
  });
  const along = (dy, z, r, from, to) => {
    const points = line(dy, z, from, to);
    for (let i = 0; i + 1 < points.length; i++) parts.rod(main, points[i], points[i + 1], r, r, 8);
  };
  const size = lacquer ? .12 : metal ? .045 : .09;
  for (const z of sides) {
    for (let i = 0; i <= posts; i++) {
      const y = deckY(x(i)) - .06, h = RAIL_HEIGHT + .06;
      if (kind === 'rope' && !metal) parts.rod(main, [x(i), y, z], [x(i), y + h, z], .055, .045, 9);
      else parts.box(main, size, h, size, x(i), y + h / 2, z, 0, 0, metal || lacquer ? null : 'timber');
      if (lacquer) {
        // Giboshi : bague et bulbe pointu en laiton sombre.
        const brass = ironMaterial('#8a6a2a');
        parts.at(brass, new THREE.CylinderGeometry(.075, .075, .05, 16), x(i), y + h + .02, z);
        parts.at(brass, new THREE.SphereGeometry(.062, 16, 12), x(i), y + h + .1, z);
        parts.at(brass, new THREE.ConeGeometry(.028, .07, 12), x(i), y + h + .18, z);
      } else if (metal) parts.at(main, new THREE.SphereGeometry(.035, 12, 8), x(i), y + h + .02, z);
      else parts.at(main, new THREE.ConeGeometry(size * .72, .06, 4).rotateY(Math.PI / 4), x(i), y + h + .03, z);
      if (snow) snowCap(group, snow, size + .03, size + .03, .025, x(i), y + h + (lacquer ? .13 : .035), z, i + 1);
    }
    if (kind === 'rope') {
      for (const [dy, sag] of [[RAIL_HEIGHT - .1, .1], [.45, .07]]) {
        const rope = woodMaterial(context, '#a88a5c');
        for (let i = 0; i < posts; i++) parts.wire(rope, [0, .25, .5, .75, 1].map(t => {
          const at = x(i) + (x(i + 1) - x(i)) * t; return [at, deckY(at) + dy - 4 * sag * t * (1 - t), z];
        }), .018, 14, 6);
      }
      continue;
    }
    if (kind === 'wire') {
      for (const dy of [.2, .4, .6, .8]) along(dy, z, .006);
      along(RAIL_HEIGHT, z, .022);
      continue;
    }
    if (lacquer) {
      along(RAIL_HEIGHT - .04, z, .045, -half - .22, half + .22);
      along(.62, z, .025);
      along(.14, z, .03);
      // Extrémités de la main courante relevées en crosse.
      for (const end of [-1, 1]) {
        const at = end * (half + .22), y = deckY(at) + RAIL_HEIGHT - .04;
        parts.wire(main, [[at, y, z], [at + end * .09, y + .03, z], [at + end * .13, y + .11, z]], .042, 8, 8);
      }
      continue;
    }
    along(RAIL_HEIGHT, z, metal ? .028 : .042);
    along(metal ? .14 : .48, z, metal ? .018 : .03);
    for (let i = 0; i < posts; i++) {
      const x0 = x(i), x1 = x(i + 1);
      if (kind === 'cross') {
        parts.bar(main, [x0, deckY(x0) + .1, z], [x1, deckY(x1) + .85, z], .045, .045, 'timber');
        parts.bar(main, [x1, deckY(x1) + .1, z], [x0, deckY(x0) + .85, z], .045, .045, 'timber');
      }
      if (kind === 'balusters') {
        const count = Math.max(1, Math.floor((x1 - x0) / .13));
        for (let k = 1; k < count; k++) {
          const at = x0 + (x1 - x0) * k / count, y = deckY(at);
          parts.rod(main, [at, y + (metal ? .14 : .48), z], [at, y + RAIL_HEIGHT, z], metal ? .008 : .018, metal ? .008 : .018, 6);
        }
        // Volute au milieu de chaque travée de fer.
        if (metal) {
          const mid = (x0 + x1) / 2;
          parts.at(main, new THREE.TorusGeometry(.11 + .01 * bump(i, 2), .009, 6, 24), mid, deckY(mid) + .55, z);
        }
      }
    }
  }
}
