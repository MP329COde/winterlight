// Cadeaux (élément « present ») : forme, papier et nœud au choix. Origine au sol, centré.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { bump, instances, material, mesh, mix, paintTexture, srgb } from './props-kit.js';
import { bow, freshSnow, ribbon, satin, snowCap, V } from './outdoor-kit.js';
import { fbm, voronoi } from './texture-noise.js';
import { kit } from './props-build.js';
import { createParticles } from './motion-fx.js';

export { PRESENTS } from './element-collections.js';
export { PAPERS } from './element-collections.js';

const rgb = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255]; };
const step = (d, w = .02) => Math.min(1, Math.max(0, .5 - d / w));
// Part de la seconde couleur au point (u, v) du motif, répété sans raccord visible.
const PATTERNS = {
  plain: () => 0, foil: () => 0, kraft: () => 0,
  stripes: u => step(Math.abs((u * 6) % 1 - .5) - .2, .08), diagonal: (u, v) => step(Math.abs(((u + v) * 5) % 1 - .5) - .2, .08),
  dots: (u, v) => { const r = Math.floor(v * 6), x = (u * 6 + r % 2 * .5) % 1 - .5, y = (v * 6) % 1 - .5; return step(Math.hypot(x, y) - .2, .06); },
  plaid: (u, v) => { const a = step(Math.abs((u * 3) % 1 - .5) - .16, .03), b = step(Math.abs((v * 3) % 1 - .5) - .16, .03), l = step(Math.abs((u * 3 + .5) % 1 - .5) - .025, .02) + step(Math.abs((v * 3 + .5) % 1 - .5) - .025, .02); return Math.min(1, a * .5 + b * .5 + l * .8); },
  gingham: (u, v) => (step(Math.abs((u * 6) % 1 - .5) - .25, .03) + step(Math.abs((v * 6) % 1 - .5) - .25, .03)) / 2,
  flakes: (u, v) => { const r = Math.floor(v * 4), x = (u * 4 + r % 2 * .5) % 1 - .5, y = (v * 4) % 1 - .5, d = Math.hypot(x, y), a = Math.atan2(y, x), k = Math.abs(((a / (Math.PI / 3)) % 1 + 1) % 1 - .5) * Math.PI / 3;
    const arm = Math.PI / 6 - k, side = Math.abs(Math.sin(arm) * d); return d < .36 ? Math.max(step(side - .018, .03), step(Math.abs(d - .2) - .016, .03) * step(side - .1, .03)) : 0; },
  stars: (u, v) => { const r = Math.floor(v * 4), x = (u * 4 + r % 2 * .5) % 1 - .5, y = (v * 4) % 1 - .5, a = Math.atan2(x, y), k = Math.abs(((a / (Math.PI * .4)) % 1 + 1) % 1 - .5) * 2; return step(Math.hypot(x, y) - (.13 + .17 * k ** 1.6), .05); },
  firs: (u, v) => { const r = Math.floor(v * 4), x = Math.abs((u * 4 + r % 2 * .5) % 1 - .5), y = (v * 4) % 1; if (y > .12 && y < .22) return step(x - .03, .02); const t = (y - .22) / .62; return t > 0 && t < 1 ? step(x - (.27 * (1 - t) + .06 * (1 - (t * 3) % 1)), .04) : 0; },
  chevron: (u, v) => step(Math.abs((v * 7 + Math.abs((u * 6) % 1 - .5)) % 1 - .5) - .22, .08)
};
// Froissé du papier : facettes aux arêtes marquées et fin grain, partagé par tous les emballages.
let creases;
function creaseMap() {
  if (creases) return creases;
  const size = 256, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size;
    const fold = Math.min(.45, voronoi(u * 5, v * 5, [5, 5], 41).edge), grain = fbm(u * 24, v * 24, [24, 24], 3, 7);
    const height = Math.round(255 * Math.min(1, fold * 1.3 + grain * .4));
    data.set([height, height, height, 255], (y * size + x) * 4);
  }
  creases = new THREE.DataTexture(data, size, size);
  creases.wrapS = creases.wrapT = THREE.RepeatWrapping; creases.magFilter = THREE.LinearFilter;
  creases.minFilter = THREE.LinearMipmapLinearFilter; creases.generateMipmaps = true; creases.needsUpdate = true;
  return creases;
}
const CREASE = { kraft: 4.5, foil: 5.5 };
function paper(kind, a, b) {
  const A = rgb(kind === 'kraft' ? '#b98f5e' : a), B = rgb(b), pattern = PATTERNS[kind] ?? PATTERNS.plain;
  const map = paintTexture(256, 256, (u, v) => { const g = kind === 'kraft' ? .88 + .2 * bump(Math.floor(u * 256), Math.floor(v * 64)) : 1; return [...mix(A, B, pattern(u, v)).map(c => Math.min(255, Math.round(c * g))), 255]; });
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = 8;
  return new THREE.MeshPhysicalMaterial({ map, roughness: kind === 'kraft' ? .92 : kind === 'foil' ? .24 : .42, metalness: kind === 'foil' ? .85 : 0, clearcoat: kind === 'kraft' ? 0 : .35, clearcoatRoughness: .3, side: THREE.DoubleSide, bumpMap: creaseMap(), bumpScale: CREASE[kind] ?? 2 });
}
// uv en mètres (motif de 40 cm) par face dominante.
function wrapUv(geometry, size = .4) {
  const p = geometry.attributes.position, n = geometry.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { const [x, y, z] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
    uv.set(y >= x && y >= z ? [p.getX(i) / size, p.getZ(i) / size] : x >= z ? [p.getZ(i) / size, p.getY(i) / size] : [p.getX(i) / size, p.getY(i) / size], i * 2); }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return geometry;
}
const tileUv = (geometry, u, v) => { const uv = geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v); return geometry; };

export function buildPresent(spec, context) {
  const p = spec.params, k = kit(context), wrap = paper(p.paper, p.color, p.accent), silk = satin(p.ribbon), S = .4;
  const lace = p.bow === 'twine' ? material('#a98a5c', { roughness: 1 }) : silk, wide = p.bow === 'twine' ? .012 : .042;
  const parts = [];
  const box = (w, h, d, y = 0, mat = wrap, lid = true, turn = 0) => {
    const g = new THREE.Group(); g.position.y = y; g.rotation.y = turn; k.group.add(g);
    mesh(g, wrapUv(new RoundedBoxGeometry(w, h, d, 3, .008)), mat, 0, h / 2, 0);
    if (lid) mesh(g, wrapUv(new RoundedBoxGeometry(w + .016, Math.min(.07, h * .25), d + .016, 3, .007)), mat, 0, h - Math.min(.07, h * .25) / 2 + .004, 0);
    if (p.bow !== 'none') { const e = .011; mesh(g, new RoundedBoxGeometry(wide, h + .012, d + e * 2, 2, .003), lace, 0, h / 2 + .003, 0); mesh(g, new RoundedBoxGeometry(w + e * 2, h + .012, wide, 2, .003), lace, 0, h / 2 + .003, 0); }
    parts.push({ g, h }); return g;
  };
  const drum = (r, h, sides = 64) => { const flat = sides < 12, reach = (flat ? r * Math.cos(Math.PI / sides) : r) + .013, turns = Math.max(1, Math.round(Math.PI * 2 * r / S));
    const body = mesh(k.group, tileUv(new THREE.CylinderGeometry(r, r, h, sides, 1, true), turns, h / S), wrap, 0, h / 2, 0), lid = mesh(k.group, tileUv(new THREE.CylinderGeometry(r + .009, r + .009, h * .22, sides, 1, true), turns, h * .22 / S), wrap, 0, h * .89 + .004, 0);
    mesh(k.group, wrapUv(new THREE.CylinderGeometry(r + .009, r + .009, .006, sides)), wrap, 0, h + .004, 0); if (flat) body.material.flatShading = lid.material.flatShading = true;
    if (p.bow !== 'none') for (const a of [0, Math.PI / 2]) { const band = mesh(k.group, new THREE.BoxGeometry(wide, h + .016, reach * 2), lace, 0, h / 2 + .003, 0); band.rotation.y = a; } };
  const prism = (shape, h) => { const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: true, bevelSize: .006, bevelThickness: .006, bevelSegments: 2, curveSegments: 24 }).rotateX(-Math.PI / 2); mesh(k.group, wrapUv(g), wrap, 0, .006, 0);
    const lid = mesh(k.group, wrapUv(g.clone()), wrap, 0, h * .8, 0); lid.scale.set(1.035, .22, 1.035); };
  let top = .4, bowSize = .11;
  switch (p.item) {
    case 'flat': box(.5, .11, .36); top = .11; break;
    case 'tall': box(.24, .52, .24); top = .52; break;
    case 'long': box(.72, .16, .2); top = .16; break;
    case 'round': drum(.2, .22); top = .23; break;
    case 'hexagon': drum(.21, .26, 6); top = .27; break;
    case 'hatbox': drum(.27, .3); top = .31; bowSize = .15; break;
    case 'cone': { // Cornet debout : pointe posée sur un petit socle, bouche évasée, papier de soie froissé et ruban.
      mesh(k.group, tileUv(new THREE.ConeGeometry(.16, .6, 48, 1, true), 3, 2), wrap, 0, .33, 0).rotation.x = Math.PI;
      const tissue = material('#f4efe6', { roughness: .9, side: THREE.DoubleSide, emissive: srgb('#f4e6d0'), emissiveIntensity: .1 });
      // Papier de soie : corolle plissée resserrée par le ruban, bord irrégulier en pointes molles.
      const ruff = new THREE.CylinderGeometry(1, 1, 1, 120, 14, true), at = ruff.attributes.position;
      for (let i = 0; i < at.count; i++) {
        const u = at.getY(i) + .5, a = Math.atan2(at.getZ(i), at.getX(i)), fold = Math.sin(a * 11 + Math.sin(a * 3) * 1.6), tip = .5 + .5 * Math.sin(a * 5 + 1.2 * Math.sin(a * 2));
        const neck = Math.abs(u - .42) / .5, r = .045 + .115 * Math.min(1, neck) ** 1.3 + fold * (.003 + .013 * Math.max(0, u - .42)) - (u < .1 ? .004 : 0);
        at.setXYZ(i, Math.cos(a) * r, .585 + u * (.2 + (u > .42 ? .06 * tip * (u - .42) : 0)), Math.sin(a) * r);
      }
      ruff.computeVertexNormals(); mesh(k.group, ruff, tissue);
      mesh(k.group, new THREE.TorusGeometry(.05, .009, 10, 40).rotateX(Math.PI / 2), silk, 0, .67, 0);
      if (p.bow !== 'none') bow(k.group, silk, .1, 0, .67, .055);
      mesh(k.group, new THREE.TorusGeometry(.165, .008, 10, 48).rotateX(Math.PI / 2), silk, 0, .6, 0);
      mesh(k.group, new THREE.CylinderGeometry(.09, .1, .02, 28), material('#4a3a2c', { roughness: .8 }), 0, .01, 0); top = null; break; }
    case 'cracker': { const r = .085, prof = [[r * 1.15, -.34], [r * .95, -.27], [r * .32, -.21], [r, -.15], [r, .15], [r * .32, .21], [r * .95, .27], [r * 1.15, .34]];
      const g = new THREE.LatheGeometry(new THREE.SplineCurve(prof.map(([a, b]) => new THREE.Vector2(a, b))).getPoints(60), 40); g.rotateZ(Math.PI / 2); mesh(k.group, tileUv(g, 2, 2), wrap, 0, r * 1.15, 0);
      for (const x of [-.21, .21]) mesh(k.group, new THREE.TorusGeometry(r * .36, .012, 10, 28).rotateY(Math.PI / 2), silk, x, r * 1.15, 0); top = r * 2.14; bowSize = .08; break; }
    case 'bottle': k.lathe(wrap, [[0, 0], [.06, 0], [.066, .02], [.066, .24], [.05, .3], [.022, .35], [.02, .39], [.045, .45], [.058, .5]]); mesh(k.group, new THREE.TorusGeometry(.026, .009, 10, 32).rotateX(Math.PI / 2), silk, 0, .38, 0); top = null; if (p.bow !== 'none') bow(k.group, silk, .075, 0, .38, .03); break;
    case 'bag': { const w = .32, h = .4, d = .15; for (const [bw, bd, x, z] of [[w, .006, 0, d / 2], [w, .006, 0, -d / 2], [.006, d, w / 2, 0], [.006, d, -w / 2, 0]]) mesh(k.group, wrapUv(new THREE.BoxGeometry(bw, h, bd)), wrap, x, h / 2, z); mesh(k.group, new THREE.BoxGeometry(w, .006, d), wrap, 0, .004, 0);
      const tissue = material('#ffffff', { roughness: .9, side: THREE.DoubleSide }); for (let i = 0; i < 7; i++) { const t = mesh(k.group, new THREE.ConeGeometry(.055, .16, 5, 1, true), tissue, (i - 3) * .042, h + .02, (i % 2 - .5) * .05); t.rotation.set(Math.PI + bump(i, 2) * .5 - .25, i, bump(i, 5) * .6 - .3); }
      for (const z of [-1, 1]) mesh(k.group, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(-.08, h - .02, z * d / 2), V(-.07, h + .1, z * d * .4), V(0, h + .14, z * d * .35), V(.07, h + .1, z * d * .4), V(.08, h - .02, z * d / 2)]), 28, .006, 8), silk); top = null; if (p.bow !== 'none') bow(k.group, silk, .08, 0, h * .72, d / 2 + .01); break; }
    case 'pouch': k.lathe(wrap, [[0, 0], [.12, .004], [.16, .05], [.17, .12], [.14, .2], [.07, .27], [.04, .3], [.07, .34], [.11, .39], [.115, .4]]); mesh(k.group, new THREE.TorusGeometry(.044, .012, 10, 32).rotateX(Math.PI / 2), silk, 0, .3, 0); top = null; if (p.bow !== 'none') bow(k.group, silk, .1, 0, .3, .045); break;
    case 'star': { const s = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? .13 : .27, a = i / 10 * Math.PI * 2 + Math.PI / 2; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } s.closePath(); prism(s, .13); top = .165; break; }
    case 'heart': { const s = new THREE.Shape(); s.moveTo(0, -.22); s.bezierCurveTo(-.06, -.14, -.25, -.04, -.25, .09); s.bezierCurveTo(-.25, .24, -.05, .25, 0, .12); s.bezierCurveTo(.05, .25, .25, .24, .25, .09); s.bezierCurveTo(.25, -.04, .06, -.14, 0, -.22); prism(s, .13); top = .165; break; }
    case 'stack': { let y = 0; const other = paper(p.paper === 'plain' ? 'dots' : 'plain', p.accent, p.color); [[.5, .2, .42], [.38, .17, .33], [.26, .14, .24], [.16, .11, .15]].forEach(([w, h, d], i) => { box(w, h, d, y, i % 2 ? other : wrap, true, (bump(i, 7) - .5) * .5); y += h; }); top = y; bowSize = .08; break; }
    case 'open': { const inside = material(p.accent, { roughness: .8 }); for (const [w, d, x, z] of [[.4, .012, 0, .17], [.4, .012, 0, -.17], [.012, .34, .2, 0], [.012, .34, -.2, 0]]) mesh(k.group, wrapUv(new THREE.BoxGeometry(w, .26, d)), wrap, x, .13, z); mesh(k.group, new THREE.BoxGeometry(.39, .01, .33), inside, 0, .1, 0);
      const lid = box(.43, .06, .37, .02, wrap, false); lid.position.set(.33, .19, .1); lid.rotation.z = 1.05; const shine = new THREE.MeshPhysicalMaterial({ roughness: .18, metalness: .45, clearcoat: 1 });
      instances(k.group, new THREE.SphereGeometry(.05, 24, 16), shine, 14, (i, o) => o.position.set((i % 5 - 2) * .075 + bump(i, 3) * .02, .19 + (i > 9 ? .07 : 0) + bump(i, 2) * .02, (Math.floor(i / 5) - 1) * .1), [p.color, p.accent, p.ribbon, '#e9e4da']);
      k.group.add(createParticles('glint', Array.from({ length: 10 }, (_, i) => [(bump(i, 1) - .5) * .34, .24 + bump(i, 2) * .14, (bump(i, 3) - .5) * .28]), { color: 0xffe0a0, boost: 2.2, size: .05 })); top = null; break; }
    default: box(.36, .34, .36); top = .34;
  }
  if (top !== null && p.bow !== 'none') {
    if (p.bow === 'rosette') { for (let i = 0; i < 16; i++) { const a = i * 2.39996, r = bowSize * (.95 - .045 * i), lift = i * .0028; ribbon(k.group, silk, [[0, top + lift, 0], [Math.cos(a) * r * .8, top + .045 + lift, Math.sin(a) * r * .8], [Math.cos(a) * r, top + .02 + lift, Math.sin(a) * r], [Math.cos(a) * r * .4, top + .004 + lift, Math.sin(a) * r * .4]], .035, V(-Math.sin(a), 0, Math.cos(a))); } }
    else if (p.bow === 'pompom') instances(k.group, new THREE.ConeGeometry(.007, bowSize * .9, 4).translate(0, bowSize * .45, 0), material(p.ribbon, { roughness: .9 }), 170, (i, o) => { const y = 1 - (i + .5) / 170 * 1.25, a = i * 2.39996, r = Math.sqrt(Math.max(0, 1 - y * y)); o.position.set(0, top + bowSize * .35, 0); o.quaternion.setFromUnitVectors(V(0, 1), V(Math.cos(a) * r, y, Math.sin(a) * r).normalize()); });
    else if (p.bow === 'sprig') { k.garland(new THREE.CatmullRomCurve3([V(-.1, top + .02, .01), V(0, top + .035, 0), V(.1, top + .02, -.01)]), { radius: .05, lights: false }); for (let i = 0; i < 3; i++) k.ball(material('#a3131d', { roughness: .2 }), .012, (i - 1) * .018, top + .06, .02 + (i % 2) * .01); }
    else { const knot = bow(k.group, lace, p.bow === 'twine' ? bowSize * .7 : bowSize, 0, top + .012, 0, { tails: .55 }); knot.rotation.x = -1.15; }
  }
  if (p.tag) { // Étiquette suspendue au nœud par un fil fin, pour ne pas flotter sur les formes rondes ou inclinées.
    const tagY = Math.max(.06, (top ?? .3) * .62), knotY = top ?? .3, t = mesh(k.group, new RoundedBoxGeometry(.07, .045, .002, 2, .0009), material('#f4ead2', { roughness: .95 }), .07, tagY, .2);
    t.rotation.set(-.15, .1, -.35);
    mesh(k.group, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, knotY, 0), V(.035, knotY + .02, .09), V(.07, tagY + .024, .2)]), 14, .0014, 6), material('#c9b98a', { roughness: .9 })); }
  if (p.snow && top) snowCap(k.group, freshSnow(context), .3, .28, .025, 0, top + .002, 0, 4);
  return k.done(p.size);
}
