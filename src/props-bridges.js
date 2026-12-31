// Ponts : sept styles (pierre à arches, couvert, suspendu, fer, japonais, rondins, ponton). Origine au sol,
// au centre, longueur selon X. Chaque tablier est une courbe y = deckY(x) que suivent planches et rambardes.
import * as THREE from 'three';
import { bump, disposeTree } from './props-kit.js';
import { drift, freshSnow } from './outdoor-kit.js';
import { worldUv } from './pbr-assets.js';
import { fxUpdater, twinkle } from './motion-fx.js';
import { brighter, bucket } from './props-span-kit.js';
import { festoon, lanterns, woodMaterial } from './props-span-fittings.js';
import { AUTO_RAIL, buildRails, RAIL_HEIGHT } from './props-bridge-rails.js';
import { BRIDGE_STYLES } from './props-bridge-styles.js';

export function buildBridge(spec, context = {}) {
  const p = spec.params, group = new THREE.Group(), parts = bucket();
  const L = p.length, W = p.width, half = L / 2, arch = p.arch;
  const style = BRIDGE_STYLES[p.style] ?? BRIDGE_STYLES.stone;
  const deckY = x => style.deck(Math.max(-1.15, Math.min(1.15, x / half)), arch);
  const snow = p.snow ? freshSnow(context) : null;
  const wood = woodMaterial(context, p.color), dark = woodMaterial(context, brighter(p.color, .65));

  // Profil vu de côté (entre deux courbes), extrudé en largeur de z0 à z1.
  const slab = (mat, bottom, top, z0, z1, from = -half, to = half, name = null) => {
    const steps = 48, at = i => from + (to - from) * i / steps, shape = new THREE.Shape();
    shape.moveTo(from, bottom(from));
    for (let i = 1; i <= steps; i++) shape.lineTo(at(i), bottom(at(i)));
    for (let i = steps; i >= 0; i--) shape.lineTo(at(i), top(at(i)));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: z1 - z0, bevelEnabled: false }).translate(0, 0, z0);
    parts.add(mat, name ? worldUv(geometry, name) : geometry);
  };
  const planks = (step = .142) => {
    const count = Math.max(2, Math.floor(L / step));
    for (let i = 0; i < count; i++) {
      const x = -half + (i + .5) * L / count, slope = Math.atan((deckY(x + .01) - deckY(x - .01)) / .02);
      parts.box(i % 3 ? wood : dark, L / count - .013, .035, W + .08 + .05 * bump(i, 2), x, deckY(x) - .018, 0, 0, slope, 'timber');
    }
  };
  // Rampes d'accès quand le tablier finit au-dessus du sol.
  const ramps = (mat, name) => {
    for (const side of [-1, 1]) {
      const y = deckY(side * half), run = Math.max(.15, y * 2);
      if (y < .08) continue;
      const shape = new THREE.Shape();
      shape.moveTo(side * half, -.02); shape.lineTo(side * (half + run), -.02); shape.lineTo(side * half, y); shape.closePath();
      parts.add(mat, worldUv(new THREE.ExtrudeGeometry(shape, { depth: W, bevelEnabled: false }).translate(0, 0, -W / 2), name));
    }
  };

  const kit = { group, parts, context, p, L, W, half, arch, deckY, wood, dark, snow, slab, planks, ramps };
  const extra = style.build(kit) ?? {};

  const railKind = p.style === 'covered' ? 'none' : p.railing === 'auto' ? AUTO_RAIL[p.style] : p.railing;
  const inset = p.style === 'stone' ? .09 : .06;
  const sides = [-(W / 2 - inset), W / 2 - inset];
  // Le parapet maçonné appartient au style « pierre » ; les autres styles retombent sur le bois.
  buildRails({ ...kit, kind: railKind === 'parapet' && p.style !== 'stone' ? 'wood' : railKind, sides });

  // Neige : tapis sur le tablier (sauf sous un toit) et congères aux quatre coins.
  if (snow) {
    if (p.style === 'logs') {
      // Plaques irrégulières entre les rondins : un tapis lisse se lisait comme une planche blanche.
      const count = Math.round(L * 5);
      for (let k = 0; k < count; k++) {
        const x = -half + .2 + (L - .4) * (k + bump(k, 1)) / count, patch = drift(group, snow, .12 + .12 * bump(k, 2), .1 + .14 * bump(k, 3), .025, x, (bump(k, 4) - .5) * W * .55, k + 1);
        patch.position.y = deckY(x);
      }
    } else if (!extra.covered) {
      const edge = railKind === 'parapet' ? .19 : .1;
      slab(snow, x => deckY(x) + .002, x => deckY(x) + .03 + .012 * Math.sin(x * 7.3) * Math.sin(x * 2.9), -W / 2 + edge, W / 2 - edge);
    }
    for (const end of [-1, 1]) for (const side of [-1, 1])
      drift(group, snow, .42, .3, .09, end * (half + .25), side * (W / 2 + .12), end * 3 + side + 5);
  }

  // Ampoules le long des mains courantes (ou du toit), lanternes aux quatre extrémités.
  const top = railKind === 'none' ? .12 : railKind === 'parapet' ? .5 : RAIL_HEIGHT - .02;
  if (p.lights) {
    if (extra.eaves) for (const line of extra.eaves) festoon(group, line);
    else {
      const count = Math.max(1, Math.round(L / .9));
      for (const z of sides) festoon(group, Array.from({ length: count + 1 }, (_, i) => {
        const x = -half + L * i / count; return [x, deckY(x) + top, z];
      }));
    }
  }
  if (p.lanterns) {
    const rise = railKind === 'none' ? 0 : railKind === 'parapet' ? .53 : RAIL_HEIGHT + (railKind === 'japanese' ? .2 : .06);
    const spots = [];
    // Sous le toit, les lanternes sont suspendues au faîte (extra.lamps).
    if (!extra.covered) for (const x of [-half, half]) for (const z of sides) spots.push([x, deckY(x) + rise, z]);
    lanterns(group, parts, [...spots, ...(extra.lamps ?? [])]);
  }

  parts.flush(group);
  const lamps = twinkle(group), particles = fxUpdater(group);
  return {
    object: group,
    animate(time, settings) { lamps(time, settings); particles(time); },
    dispose: () => disposeTree(group),
  };
}
