// Portails et portillons : bois à écharpe, barrière de pré, fer forgé, piquets ou grillage ; un ou deux
// vantaux qui s'ouvrent, piliers au choix, couronne, lanternes et neige. Façade vers +Z.
import * as THREE from 'three';
import { bump, disposeTree, foliage, material, mesh } from './props-kit.js';
import { bow, drift, freshSnow, satin, snowCap, wreathCurve } from './outdoor-kit.js';
import { photoMaterial } from './pbr-assets.js';
import { fxUpdater } from './motion-fx.js';
import { bucket } from './props-span-kit.js';
import { ironMaterial, lanterns, woodMaterial } from './props-span-fittings.js';

// Un vantail de largeur w, charnière en x = 0, lame libre en x = w.
function leaf(p, w, context, snow, group) {
  const parts = bucket(), H = p.height, metal = p.style === 'iron' || p.style === 'wire';
  const mat = metal ? ironMaterial(p.color) : woodMaterial(context, p.color), dark = ironMaterial();
  const low = .1, frame = metal ? .035 : .07, depth = metal ? .025 : .045;
  const stile = (x, top) => parts.box(mat, frame, top - low, depth, x, (top + low) / 2, 0, 0, 0, metal ? null : 'timber');
  const rail = (y, thick = frame) => parts.box(mat, w, thick, depth, w / 2, y, 0, 0, 0, metal ? null : 'timber');
  if (p.style === 'farm') {
    for (const y of [.16, .36, .58, .8, .98].map(f => H * f)) rail(y - .02, .075);
    stile(frame / 2, H); stile(w - frame / 2, H);
    parts.bar(mat, [0, H * .15, .045], [w, H * .95, .045], .03, .075, 'timber');
  } else if (p.style === 'planks') {
    const boards = Math.max(2, Math.round(w / .13));
    for (let i = 0; i < boards; i++) parts.box(mat, w / boards - .01, H - low, depth * .6, w * (i + .5) / boards, (H + low) / 2, 0, 0, 0, 'timber');
    for (const y of [low + .16, H - .16]) parts.box(mat, w, .11, .03, w / 2, y, depth * .5, 0, 0, 'timber');
    parts.bar(mat, [.02, low + .2, depth * .5], [w - .02, H - .2, depth * .5], .028, .1, 'timber');
  } else if (p.style === 'picket') {
    const count = Math.max(3, Math.round(w / .12));
    for (let i = 0; i < count; i++) {
      const x = w * (i + .5) / count, top = H * (.9 + .1 * Math.sin(Math.PI * (i + .5) / count));
      parts.box(mat, .07, top - low, .022, x, (top + low) / 2, .016, 0, 0, 'timber');
      parts.at(mat, new THREE.ConeGeometry(.05, .07, 4).rotateY(Math.PI / 4).scale(1, 1, .32), x, top + .035, .016);
    }
    rail(H * .28); rail(H * .72);
  } else if (p.style === 'iron') {
    const count = Math.max(3, Math.round(w / .12));
    // Barreaux à fers de lance, plus hauts vers la jonction des vantaux.
    const crest = t => H * (.82 + .18 * Math.sin(Math.PI / 2 * t));
    for (let i = 1; i < count; i++) {
      const x = w * i / count, top = crest(x / w);
      parts.rod(mat, [x, low, 0], [x, top, 0], .009, .009, 8);
      parts.at(mat, new THREE.ConeGeometry(.022, .085, 4).scale(1, 1, .4), x, top + .04, 0);
    }
    for (const y of [low, low + .16, H * .7]) rail(y, .028);
    stile(frame / 2, crest(0)); stile(w - frame / 2, H);
    for (let i = 0; i < count; i += 2) parts.at(mat, new THREE.TorusGeometry(.045, .006, 6, 20), w * (i + 1) / count, low + .08, 0);
    parts.wire(mat, Array.from({ length: 9 }, (_, i) => [w * i / 8, crest(i / 8) - .1, 0]), .012, 32, 6);
  } else {
    rail(low); rail(H); stile(frame / 2, H); stile(w - frame / 2, H); rail(H * .55, .02);
    for (let s = -(H - low); s < w; s += .11) for (const up of [true, false]) {
      const u0 = Math.max(0, s), u1 = Math.min(w, s + H - low);
      if (u1 - u0 < .02) continue;
      const y = u => up ? low + (u - s) : H - (u - s);
      parts.rod(mat, [u0, y(u0), 0], [u1, y(u1), 0], .003, .003, 3);
    }
  }
  // Pentures et loquet.
  for (const y of [H * .22, H * .76]) parts.box(dark, Math.min(.28, w * .5), .045, .012, Math.min(.14, w * .25), y, depth * .5 + .018);
  parts.box(dark, .1, .025, .03, w - .07, H * .6, depth * .5 + .02);
  if (snow && (p.style === 'farm' || p.style === 'wire' || p.style === 'planks'))
    snowCap(group, snow, w - .06, depth + .02, .025, w / 2, p.style === 'farm' ? H * .98 + .015 : H + .012, 0, 3);
  parts.flush(group);
}

export function buildGate(spec, context = {}) {
  const p = spec.params, group = new THREE.Group(), parts = bucket(), H = p.height, W = p.width;
  const snow = p.snow ? freshSnow(context) : null;
  const double = p.leaves === 'double', thick = { wood: .16, stone: .34, brick: .3, none: .09 }[p.pillar];
  const pillarH = p.pillar === 'none' ? H + .08 : H + .28, edge = W / 2 + thick / 2 + .02;
  const pillar = p.pillar === 'stone' ? photoMaterial(context, 'ashlar', { roughness: .92, tint: p.pillarColor })
    : p.pillar === 'brick' ? photoMaterial(context, 'brick', { roughness: .9, tint: p.pillarColor })
    : p.pillar === 'wood' ? woodMaterial(context, p.pillarColor) : ironMaterial();
  const cap = p.pillar === 'stone' || p.pillar === 'brick' ? photoMaterial(context, 'ashlar', { roughness: .85, tint: '#f0ece2' }) : pillar;
  const grain = { wood: 'timber', stone: 'ashlar', brick: 'brick', none: null }[p.pillar];
  for (const side of [-1, 1]) {
    parts.box(pillar, thick, pillarH, thick, side * edge, pillarH / 2, 0, 0, 0, grain);
    if (p.pillar !== 'none') parts.box(cap, thick + .08, .07, thick + .08, side * edge, pillarH + .03, 0, 0, 0, p.pillar === 'wood' ? 'timber' : 'ashlar');
    if (snow && !p.lanterns) snowCap(group, snow, thick + .09, thick + .09, .06, side * edge, pillarH + .065, 0, side + 4);
    if (snow) drift(group, snow, thick + .22, thick + .14, .07, side * edge, 0, side + 6);
  }
  const w = double ? W / 2 - .008 : W - .01;
  for (const side of double ? [-1, 1] : [-1]) {
    const pivot = new THREE.Group(), blade = new THREE.Group();
    pivot.position.set(side * W / 2, 0, 0);
    // Le vantail de droite est le miroir de celui de gauche ; tous deux s'ouvrent vers l'arrière.
    pivot.rotation.y = -side * p.open * Math.PI / 180;
    pivot.scale.x = -side;
    leaf(p, w, context, snow, blade);
    pivot.add(blade); group.add(pivot);
    if (p.wreath && (double || side < 0)) wreath(blade, w / 2, H * .64, Math.min(.19, w * .3, H * .22));
  }
  if (p.lanterns) lanterns(group, parts, [-1, 1].map(side => [side * edge, pillarH + (p.pillar === 'none' ? 0 : .065), 0]));
  parts.flush(group);
  const particles = fxUpdater(group);
  return { object: group, animate(time) { particles(time); }, dispose: () => disposeTree(group) };
}

function wreath(parent, x, y, r) {
  foliage(parent, wreathCurve(r, x, y, .075), r * .34, 700);
  const red = satin('#b3121e');
  bow(parent, red, r * .5, x, y - r, .13);
  const berry = material('#a30f1c', { roughness: .35 });
  for (let i = 0; i < 9; i++) {
    const a = bump(i, 3) * Math.PI * 2;
    mesh(parent, new THREE.SphereGeometry(r * .07, 8, 6), berry, x + Math.cos(a) * r, y + Math.sin(a) * r, .075 + r * .28);
  }
}
