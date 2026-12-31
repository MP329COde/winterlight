// Les sept styles de pont : courbe du tablier (u = x / demi-longueur) et ce qui le porte ou le couvre.
import * as THREE from 'three';
import { bump } from './props-kit.js';
import { drift, snowCap, stoneGeometry } from './outdoor-kit.js';
import { photoMaterial, worldUv } from './pbr-assets.js';
import { brighter } from './props-span-kit.js';
import { ironMaterial, woodMaterial } from './props-span-fittings.js';

// Pierre : une à quatre arches en plein cintre surbaissé, claveaux, parapet et dalles de couronnement.
function stone({ parts, context, p, L, W, half, deckY, snow, slab, ramps, group }) {
  const ashlar = photoMaterial(context, 'ashlar', { roughness: .92, tint: p.stoneColor });
  const coping = photoMaterial(context, 'ashlar', { roughness: .85, tint: brighter(p.stoneColor, 1.25) });
  const paving = photoMaterial(context, 'cobble', { roughness: .85 });
  const pier = .24, count = p.arches, span = (L - pier * (count + 1)) / count, arches = [];
  for (let i = 0; i < count; i++) {
    const cx = -half + pier + span / 2 + i * (span + pier), a = span / 2;
    const b = Math.max(.1, Math.min(deckY(cx) - .2, (deckY(cx - a) - .1) * 1.7, (deckY(cx + a) - .1) * 1.7));
    arches.push({ cx, a, b });
  }
  // Flanc percé : dessus courbe, dessous découpé par les arches.
  const shape = new THREE.Shape();
  shape.moveTo(-half, 0); shape.lineTo(-half, deckY(-half));
  for (let i = 1; i <= 48; i++) { const x = -half + L * i / 48; shape.lineTo(x, deckY(x) - .01); }
  shape.lineTo(half, 0);
  for (let i = count - 1; i >= 0; i--) {
    const { cx, a, b } = arches[i];
    shape.lineTo(cx + a, 0);
    for (let k = 1; k <= 24; k++) { const t = k / 24 * Math.PI; shape.lineTo(cx + Math.cos(t) * a, Math.sin(t) * b); }
  }
  shape.closePath();
  parts.add(ashlar, worldUv(new THREE.ExtrudeGeometry(shape, { depth: W, bevelEnabled: false }).translate(0, 0, -W / 2), 'ashlar'));
  ramps(ashlar, 'ashlar');
  for (const { cx, a, b } of arches) {
    const stones = Math.max(7, Math.round(Math.PI * (a + b) / 2 / .14));
    for (let k = 0; k < stones; k++) {
      const t = (k + .5) / stones * Math.PI, length = Math.hypot(a * Math.sin(t), b * Math.cos(t)) * Math.PI / stones;
      const turn = Math.atan2(Math.sin(t) / b, Math.cos(t) / a);
      for (const side of [-1, 1]) parts.box(k % 2 ? coping : ashlar, .12, length * .93, .05,
        cx + Math.cos(t) * (a + .05), Math.sin(t) * (b + .05), side * (W / 2 + .012), 0, turn, 'ashlar');
    }
  }
  slab(paving, x => deckY(x) - .02, x => deckY(x) + .006, -W / 2 + .16, W / 2 - .16, -half, half, 'cobble');
  if (p.railing === 'auto' || p.railing === 'parapet') {
    for (const z of [-W / 2, W / 2 - .18]) {
      slab(ashlar, x => deckY(x) - .03, x => deckY(x) + .42, z, z + .18, -half, half, 'ashlar');
      slab(coping, x => deckY(x) + .42, x => deckY(x) + .5, z - .025, z + .205, -half, half, 'ashlar');
      if (snow) slab(snow, x => deckY(x) + .5, x => deckY(x) + .535 + .012 * Math.sin(x * 9 + z), z - .01, z + .19);
    }
    for (const x of [-half, half]) for (const z of [-W / 2 + .09, W / 2 - .09]) {
      parts.box(ashlar, .28, .54, .28, x, deckY(x) + .23, z, 0, 0, 'ashlar');
      parts.box(coping, .34, .08, .34, x, deckY(x) + .52, z, 0, 0, 'ashlar');
    }
  }
}

// Couvert : plancher, parois à croisillons, charpente et toit à deux pentes.
function covered({ group, parts, context, p, L, W, half, arch, deckY, wood, dark, snow, planks, ramps }) {
  planks(.16); ramps(dark, 'timber');
  for (const z of [-W / 2 + .1, W / 2 - .1]) parts.box(dark, L, .2, .12, 0, deckY(0) - .15, z, 0, 0, 'timber');
  const eave = deckY(0) + 2.05, bays = Math.max(2, Math.round(L / 1.1)), x = i => -half + L * i / bays;
  const paint = woodMaterial(context, p.paint);
  for (const side of [-1, 1]) {
    const z = side * (W / 2 - .05);
    for (let i = 0; i <= bays; i++) parts.box(wood, .11, eave - deckY(x(i)) + .05, .11, x(i), (eave + deckY(x(i))) / 2, z, 0, 0, 'timber');
    parts.box(wood, L + .14, .12, .12, 0, eave, z, 0, 0, 'timber');
    for (let i = 0; i < bays; i++) {
      const a = x(i), b = x(i + 1), ya = deckY(a), yb = deckY(b);
      // Allège en planches verticales, puis deux écharpes dans la baie.
      const boards = Math.floor((b - a - .11) / .11);
      for (let k = 0; k < boards; k++) {
        const at = a + .055 + (b - a - .11) * (k + .5) / boards;
        parts.box(paint, (b - a - .11) / boards - .008, .86 + .01 * bump(k, i), .03, at, deckY(at) + .43, z, 0, 0, 'timber');
      }
      parts.bar(wood, [a, ya + .9, z], [b, yb + .9, z], .08, .06, 'timber');
      parts.bar(wood, [a, ya + .93, z], [(a + b) / 2, eave - .05, z], .06, .06, 'timber');
      parts.bar(wood, [b, yb + .93, z], [(a + b) / 2, eave - .05, z], .06, .06, 'timber');
    }
  }
  const run = W / 2 + .28, rise = run * .62, slope = Math.hypot(run, rise), angle = Math.atan2(rise, run);
  const roof = photoMaterial(context, 'timber', { tint: brighter(p.roofColor, 2), roughness: .95 });
  const rows = Math.ceil(slope / .16);
  for (const side of [-1, 1]) {
    // Bardeaux en rangs qui se recouvrent, du bord vers le faîte.
    for (let r = 0; r < rows; r++) {
      const t = (r + .5) / rows;
      parts.at(roof, worldUv(new THREE.BoxGeometry(L + .5, .035, slope / rows + .035), 'timber'),
        0, eave + rise * t + .025 * Math.cos(angle), side * run * (1 - t), 0, 0, side * (angle - .035));
    }
    if (snow) parts.at(snow, new THREE.BoxGeometry(L + .52, .07, slope * .96, 24, 1, 6), 0, eave + rise * .52 + .075, side * run * .48, 0, 0, side * angle);
    for (const end of [-half, half]) parts.bar(wood, [end, eave, side * run], [end, eave + rise, 0], .09, .09, 'timber');
  }
  parts.box(dark, L + .54, .09, .1, 0, eave + rise + .03, 0, 0, 0, 'timber');
  if (snow) parts.at(snow, new THREE.CylinderGeometry(.08, .08, L + .52, 12), 0, eave + rise + .09, 0, 0, Math.PI / 2);
  // Pignons pleins au-dessus des entrées.
  const gable = new THREE.Shape();
  gable.moveTo(-W / 2, 0); gable.lineTo(W / 2, 0); gable.lineTo(0, W / 2 * .62); gable.closePath();
  for (const end of [-half + .02, half - .02]) {
    parts.add(paint, worldUv(new THREE.ExtrudeGeometry(gable, { depth: .04, bevelEnabled: false }).rotateY(Math.PI / 2).translate(end - .02, eave + .05, 0), 'timber'));
    parts.box(wood, .12, .14, W + .1, end, eave, 0, 0, 0, 'timber');
  }
  const lampCount = Math.max(1, Math.round(L / 2.2));
  const lamps = Array.from({ length: lampCount }, (_, i) => [-half + L * (i + .5) / lampCount, eave - .28, 0]);
  for (const [lx] of lamps) parts.rod(ironMaterial(), [lx, eave - .08, 0], [lx, eave + rise, 0], .006);
  return {
    covered: true, lamps: p.lanterns ? lamps : [],
    eaves: [-1, 1].map(side => Array.from({ length: bays + 1 }, (_, i) => [x(i), eave - .06, side * run]))
  };
}

// Suspendu : quatre mâts, deux câbles porteurs, suspentes, haubans ancrés au sol, planches espacées.
function suspension({ parts, context, L, W, half, deckY, wood, dark, snow, planks, ramps, group }) {
  planks(.17); ramps(dark, 'timber');
  const rope = woodMaterial(context, '#8c7048'), tower = deckY(half) + 1.55;
  for (const z of [-W / 2 - .06, W / 2 + .06]) {
    for (const end of [-1, 1]) {
      parts.rod(wood, [end * half, 0, z], [end * half, tower, z], .09, .07, 10);
      parts.rod(rope, [end * half, tower - .05, z], [end * (half + 1.1), 0, z], .022, .022, 6);
      parts.box(dark, .12, .14, .12, end * (half + 1.1), .06, z, 0, 0, 'timber');
      if (snow) snowCap(group, snow, .18, .18, .05, end * half, tower, z, end + 3);
    }
    const low = deckY(0) + 1.02, cable = x => low + (tower - .08 - low) * (x / half) ** 2;
    parts.wire(rope, Array.from({ length: 21 }, (_, i) => { const x = -half + L * i / 20; return [x, cable(x), z]; }), .028, 80, 6);
    const hangers = Math.max(2, Math.floor(L / .36));
    for (let i = 1; i < hangers; i++) {
      const x = -half + L * i / hangers;
      parts.rod(rope, [x, deckY(x) - .05, z], [x, cable(x), z], .008, .008, 5);
    }
    parts.wire(rope, Array.from({ length: 17 }, (_, i) => { const x = -half + L * i / 16; return [x, deckY(x) - .06, z * .96]; }), .03, 48, 6);
  }
  for (const end of [-1, 1]) parts.box(wood, .1, .1, W + .3, end * half, tower - .2, 0, 0, 0, 'timber');
}

// Fer : deux arcs sous le tablier, montants, entretoises et culées de pierre.
function iron({ parts, context, p, L, W, half, deckY, planks, ramps, dark }) {
  planks(.15); ramps(dark, 'timber');
  const metal = ironMaterial(p.paint), ashlar = photoMaterial(context, 'ashlar', { roughness: .9, tint: p.stoneColor });
  const top = deckY(0) - .13, arc = x => top * (1 - (x / half) ** 2) + .01;
  for (const z of [-W / 2 + .1, W / 2 - .1]) {
    const steps = 36, at = i => -half + L * i / steps;
    for (let i = 0; i < steps; i++) {
      parts.bar(metal, [at(i), arc(at(i)), z], [at(i + 1), arc(at(i + 1)), z], .06, .07);
      parts.bar(metal, [at(i), deckY(at(i)) - .08, z], [at(i + 1), deckY(at(i + 1)) - .08, z], .05, .07);
    }
    const struts = Math.max(3, Math.round(L / .32));
    for (let i = 1; i < struts; i++) {
      const x = -half + L * i / struts;
      parts.rod(metal, [x, arc(x), z], [x, deckY(x) - .08, z], .014);
    }
  }
  for (let i = 1; i < 6; i++) { const x = -half + L * i / 6; parts.bar(metal, [x, arc(x), -W / 2 + .1], [x, arc(x), W / 2 - .1], .04); }
  for (const end of [-1, 1]) parts.box(ashlar, .4, .3, W + .3, end * (half + .08), .12, 0, 0, 0, 'ashlar');
}

// Japonais : pilotis et traverses sous un arc marqué, planches bordées de deux rives laquées.
function japanese({ parts, p, L, W, half, deckY, planks, slab }) {
  planks(.135);
  const lacquer = ironMaterial(p.paint);
  lacquer.metalness = .15; lacquer.roughness = .32;
  for (const z of [-W / 2, W / 2 - .07]) slab(lacquer, x => deckY(x) - .16, x => deckY(x) - .025, z, z + .07);
  for (const x of [-half * .55, -half * .18, half * .18, half * .55]) {
    for (const z of [-W / 2 + .12, W / 2 - .12]) parts.rod(lacquer, [x, -.25, z], [x, deckY(x) - .14, z], .065, .06, 12);
    parts.box(lacquer, .09, .08, W - .06, x, deckY(x) - .2, 0);
  }
}

// Rondins : deux troncs porteurs, tablier de rondins en travers, pierres de calage.
function logs({ parts, context, p, L, W, half, deckY, dark, group, snow }) {
  const bark = photoMaterial(context, 'bark', { tint: brighter(p.color, 3), roughness: .95 });
  const count = Math.max(6, Math.round(L / .15));
  for (let i = 0; i < count; i++) {
    const x = -half + L * (i + .5) / count, r = L / count / 2 * (.92 + .12 * bump(i, 3)), skew = (bump(i, 7) - .5) * .05;
    const len = W / 2 + .05 + .07 * bump(i, 4);
    parts.rod(i % 4 ? bark : dark, [x - skew, deckY(x) - r, -len], [x + skew, deckY(x) - r, len], r, r * .9, 9);
  }
  for (const z of [-W / 2 + .15, W / 2 - .15]) {
    const steps = 14, at = i => -half - .15 + (L + .3) * i / steps;
    for (let i = 0; i < steps; i++) parts.rod(bark, [at(i), deckY(at(i)) - .23, z], [at(i + 1), deckY(at(i + 1)) - .23, z], .095, .095, 10);
  }
  const rock = photoMaterial(context, 'stone', { roughness: .95, tint: p.stoneColor });
  for (const end of [-1, 1]) for (let k = 0; k < 5; k++) {
    const s = .24 + .16 * bump(k, end + 4), z = -W / 2 + W * k / 4;
    parts.add(rock, stoneGeometry(k + 1).scale(s * 1.2, s * .8, s).translate(end * (half + .1 + .08 * bump(k, 2)), s * .2, z));
  }
}

// Ponton : passerelle plate sur pieux enfoncés, moises croisées.
function ponton({ parts, L, W, half, deckY, wood, dark, planks, ramps, snow, group }) {
  planks(.15); ramps(dark, 'timber');
  const bays = Math.max(2, Math.round(L / 1.2)), x = i => -half + L * i / bays;
  for (const z of [-W / 2 + .08, W / 2 - .08]) {
    parts.box(dark, L, .12, .09, 0, deckY(0) - .1, z, 0, 0, 'timber');
    for (let i = 0; i <= bays; i++) {
      parts.rod(wood, [x(i), -.3, z], [x(i), deckY(x(i)) - .03, z], .09, .08, 10);
      if (i < bays && deckY(0) > .25) parts.bar(dark, [x(i), .02, z], [x(i + 1), deckY(0) - .14, z], .04, .05, 'timber');
    }
    if (snow) for (let i = 0; i <= bays; i++) drift(group, snow, .22, .2, .05, x(i), z, i + 2);
  }
}

export const BRIDGE_STYLES = {
  stone: { deck: (u, arch) => .42 + arch * (1 - u * u), build: stone },
  covered: { deck: (u, arch) => .26 + arch * .18, build: covered },
  suspension: { deck: (u, arch) => .3 + arch * .7 * u * u, build: suspension },
  iron: { deck: (u, arch) => .34 + arch * (1 - u * u), build: iron },
  japanese: { deck: (u, arch) => .17 + arch * 1.25 * (1 - u * u), build: japanese },
  logs: { deck: (u, arch) => .34 + arch * .35 * (1 - u * u), build: logs },
  ponton: { deck: (u, arch) => .16 + arch * .5, build: ponton }
};
