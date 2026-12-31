// Ce qui est tendu entre les poteaux, style par style. Chaque travée va de span.a à span.b.
import * as THREE from 'three';
import { bump, instances, material } from './props-kit.js';
import { snowCap } from './outdoor-kit.js';

// Point d'une travée : t le long (0…1), y la hauteur, off l'écart latéral.
const along = ({ a, b, length }, t, y, off = 0) => {
  const dx = (b.x - a.x) / length, dz = (b.z - a.z) / length;
  return [a.x + (b.x - a.x) * t - dz * off, y, a.z + (b.z - a.z) * t + dx * off];
};
const sagged = (span, y, sag, off = 0, steps = 6) => Array.from({ length: steps + 1 }, (_, i) => {
  const t = i / steps; return along(span, t, y - sag * 4 * t * (1 - t), off);
});
const levels = (H, count) => Array.from({ length: count }, (_, i) => H * (.18 + .8 * (count === 1 ? .5 : i / (count - 1))));

// Jambes de force aux extrémités, comme sur une vraie clôture tendue.
function braces({ parts, p, H, spans, post }) {
  if (p.post !== 'wood') return;
  for (const span of spans) {
    if (span.length < .6) continue;
    const reach = Math.min(.55, span.length * .35) / span.length;
    if (span.a.end) parts.rod(post, along(span, reach, 0), along(span, .02, H * .72), .032, .028, 7);
    if (span.b.end) parts.rod(post, along(span, 1 - reach, 0), along(span, .98, H * .72), .032, .028, 7);
  }
}

function strands(kit) {
  const { parts, p, H, spans, steel } = kit;
  for (const span of spans) for (const [i, y] of levels(H, p.strands).entries())
    parts.wire(steel, sagged(span, y, p.sag * .07 * (.7 + .6 * bump(i, span.a.x))), .0045, 10, 4);
  braces(kit);
}

function barbed(kit) {
  const { parts, p, H, spans, steel } = kit;
  for (const span of spans) for (const y of levels(H, p.strands)) {
    const sag = p.sag * .07;
    parts.wire(steel, sagged(span, y, sag), .0038, 10, 4);
    // Picots : deux brins croisés tous les 14 cm, sur la courbe du fil.
    const count = Math.floor(span.length / .16);
    for (let k = 1; k < count; k++) {
      const t = k / count, at = y - sag * 4 * t * (1 - t), turn = bump(k, y) * 3;
      for (const spin of [turn, turn + 1.7]) {
        const dy = Math.sin(spin) * .042, dz = Math.cos(spin) * .042;
        const from = along(span, t - .016 / span.length, at - dy, -dz), to = along(span, t + .016 / span.length, at + dy, dz);
        parts.rod(steel, from, to, .006, .0015, 4);
      }
    }
  }
  braces(kit);
}

// Grillage souple : deux familles de fils à 45°, coupées aux bords de la travée.
function diamond(kit) {
  const { parts, H, spans, steel } = kit, low = .04, high = H * .97, cell = .13, tall = high - low;
  for (const span of spans) {
    for (let s = -tall; s < span.length; s += cell) {
      for (const up of [true, false]) {
        const u0 = Math.max(0, s), u1 = Math.min(span.length, s + tall);
        if (u1 - u0 < .02) continue;
        const height = u => up ? low + (u - s) : high - (u - s);
        parts.rod(steel, along(span, u0 / span.length, height(u0)), along(span, u1 / span.length, height(u1)), .0026, .0026, 3);
      }
    }
    for (const y of [low, high]) parts.rod(steel, along(span, 0, y), along(span, 1, y), .0055, .0055, 5);
  }
  braces(kit);
}

// Panneaux rigides : barreaux fins serrés, lisses doubles et plis en V.
function welded({ parts, H, spans, steel }) {
  for (const span of spans) {
    const count = Math.max(2, Math.round(span.length / .075)), folds = H > .9 ? [.28, .72] : [.5];
    for (let i = 1; i < count; i++) {
      const t = i / count;
      let previous = along(span, t, .05);
      for (const fold of folds) for (const [dy, off] of [[-.05, 0], [0, .035], [.05, 0]]) {
        const next = along(span, t, H * fold + dy, off);
        parts.rod(steel, previous, next, .0032, .0032, 4);
        previous = next;
      }
      parts.rod(steel, previous, along(span, t, H), .0032, .0032, 4);
    }
    for (const y of [.07, H * .93]) parts.rod(steel, along(span, .01, y), along(span, .99, y), .005, .005, 5);
    for (const fold of folds) for (const [dy, off] of [[-.05, 0], [0, .035], [.05, 0]])
      parts.rod(steel, along(span, .01, H * fold + dy, off), along(span, .99, H * fold + dy, off), .004, .004, 4);
  }
}

// Électrique : rubans clairs, isolateurs colorés, petite plaque d'avertissement.
function electric({ parts, p, H, posts, spans }) {
  const tape = material('#e9e4d2', { roughness: .6 }), insulator = material('#e8751f', { roughness: .4 }), plate = material('#f2c21a', { roughness: .5 });
  const rows = levels(H, Math.min(4, p.strands));
  for (const span of spans) for (const y of rows) {
    const points = sagged(span, y, p.sag * .09, .07, 8);
    for (let i = 0; i + 1 < points.length; i++) parts.bar(tape, points[i], points[i + 1], .004, .022);
  }
  for (const span of spans) for (const t of [0, 1]) for (const y of rows) {
    parts.rod(insulator, along(span, t, y), along(span, t, y, .075), .016, .016, 8);
  }
  const middle = spans[Math.floor(spans.length / 2)];
  if (middle && posts.length) {
    const [x, y, z] = along(middle, .5, rows[rows.length - 1] - .1, .08), turn = Math.atan2(middle.a.z - middle.b.z, middle.b.x - middle.a.x);
    parts.box(plate, .16, .12, .012, x, y, z, turn);
    parts.box(material('#1c1c1c'), .03, .065, .016, x, y, z, turn, .5);
  }
}

// Ganivelle : lattes de châtaignier fendues, liées par des fils torsadés.
function chestnut({ group, parts, H, spans, wood, steel, snow }) {
  const stakes = [];
  for (const span of spans) {
    const count = Math.max(2, Math.round(span.length / .085));
    for (let i = 0; i < count; i++) stakes.push(along(span, (i + .5) / count, 0));
    for (const y of [H * .25, H * .75]) {
      parts.rod(steel, along(span, 0, y, .017), along(span, 1, y, .017), .004, .004, 4);
      parts.rod(steel, along(span, 0, y, -.017), along(span, 1, y, -.017), .004, .004, 4);
    }
  }
  const stake = new THREE.CylinderGeometry(.017, .022, 1, 5).translate(0, .5, 0);
  const tip = new THREE.ConeGeometry(.017, .06, 5).translate(0, .03, 0);
  const place = (i, o, lift) => {
    const height = H * (.9 + .12 * bump(i, 6));
    o.position.set(stakes[i][0], lift ? height : 0, stakes[i][2]);
    o.rotation.set((bump(i, 2) - .5) * .05, bump(i, 4) * 3, (bump(i, 3) - .5) * .06);
    if (!lift) o.scale.set(1, height, 1);
  };
  instances(group, stake, wood, stakes.length, (i, o) => place(i, o, false));
  instances(group, tip, wood, stakes.length, (i, o) => place(i, o, true));
  if (snow) for (const span of spans) snowCap(group, snow, .1, .06, .03, span.a.x, H, span.a.z, 2);
}

// Potelets et gros cordage : la clôture d'allée d'un jardin ou d'un ponton.
function cord({ parts, p, H, posts, spans, wood }) {
  const rope = wood.clone();
  rope.color.set(p.wireColor);
  rope.map = null; rope.normalMap = null; rope.roughnessMap = null;
  for (const span of spans) {
    const sag = .03 + p.sag * Math.min(.26, span.length * .14);
    parts.wire(rope, sagged(span, H * .92, sag, 0, 10), .022, 24, 7);
    if (H > .8) parts.wire(rope, sagged(span, H * .5, sag * .7, 0, 10), .018, 24, 7);
  }
  for (const at of posts) parts.at(wood, new THREE.TorusGeometry(.062, .012, 6, 16), at.x, H * .92, at.z, 0, 0, Math.PI / 2);
}

export const FENCE_STYLES = { strands, barbed, diamond, welded, electric, chestnut, cord };
