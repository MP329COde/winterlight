// Charpente (élément « timber ») : poutres, poteaux, fermes, solives, pergola… Origine au sol, centrée.
import * as THREE from 'three';
import { material, mesh } from './props-kit.js';
import { drift, freshSnow, snowCap, V } from './outdoor-kit.js';
import { kit } from './props-build.js';

export { TIMBERS } from './element-collections.js';

export function buildTimber(spec, context) {
  const p = spec.params, k = kit(context), wood = k.wood(p.wood), W = p.width, H = p.height, D = p.depth, S = p.section, iron = k.iron();
  const box = (w, h, d, x, y, z) => k.box(wood, w, h, d, x, y, z), strut = (a, b, s = S * .7) => k.strut(wood, a, b, s, s);
  // Boulons et platines de fer aux assemblages.
  const plate = (x, y, z = S / 2) => { mesh(k.group, new THREE.BoxGeometry(S * .55, S * .55, .008), iron, x, y, z + .004);
    for (const [a, b] of [[-1, -1], [1, 1]]) mesh(k.group, new THREE.SphereGeometry(S * .055, 10, 8), iron, x + a * S * .16, y + b * S * .16, z + .01); };
  let rail = [[-W / 2, H, S / 2], [W / 2, H, S / 2]], tops = [];   // rail : ligne à décorer ; tops : dessus enneigeables
  const braces = (x, side, y = H - S) => strut([x, y - S * 3, 0], [x + side * S * 3, y, 0]);
  switch (p.item) {
    case 'post': box(S, H, S, 0, H / 2, 0); box(S * 1.5, S * .4, S * 1.5, 0, S * .2, 0); box(S * 1.4, S * .3, S * 1.4, 0, H - S * .15, 0); rail = null; tops = [[0, H, S * 1.4, S * 1.4]]; break;
    case 'bracedpost': box(S, H - S, S, 0, (H - S) / 2, 0); box(Math.min(W, S * 9), S, S, 0, H - S / 2, 0); braces(0, 1); braces(0, -1); plate(0, H - S / 2);
      rail = [[-Math.min(W, S * 9) / 2, H, S / 2], [Math.min(W, S * 9) / 2, H, S / 2]]; tops = [[0, H, Math.min(W, S * 9), S]]; break;
    case 'portal': case 'mantelbeam': {
      const thick = p.item === 'portal' ? S : S * 1.35;
      box(W, thick, thick, 0, H - thick / 2, 0);
      for (const side of [-1, 1]) { box(S, H - thick, S, side * (W / 2 - S), (H - thick) / 2, 0); if (p.item === 'portal') braces(side * (W / 2 - S), -side); else box(S * 1.4, S * .5, S * 1.4, side * (W / 2 - S), H - thick - S * .25, 0); plate(side * (W / 2 - S), H - thick / 2, thick / 2); }
      rail = [[-W / 2, H, thick / 2], [W / 2, H, thick / 2]]; tops = [[0, H, W, thick]]; break;
    }
    case 'corbelbeam': box(W, S, S, 0, H - S / 2, 0);
      for (const side of [-1, 1]) { box(S * .9, S * 1.6, S * .5, side * W * .4, H - S * 1.8, -S * .25); strut([side * W * .4, H - S * 2.4, -S * .2], [side * W * .4, H - S, S * .35], S * .55); } break;
    case 'joists': case 'coffered': {
      for (const z of [-D / 2, D / 2]) box(W, S, S, 0, H - S / 2, z);
      const n = Math.max(2, Math.round(W / .55));
      for (let i = 0; i <= n; i++) box(S * .55, S * .7, D, -W / 2 + i / n * W, H - S * .35, 0);
      if (p.item === 'coffered') for (let i = 1; i < Math.max(2, Math.round(D / .6)); i++) box(W, S * .6, S * .5, 0, H - S * .32, -D / 2 + i / Math.max(2, Math.round(D / .6)) * D);
      const planks = Math.max(3, Math.round(D / .19)); for (let i = 0; i < planks; i++) k.box(wood, W, .022, D / planks - .006, 0, H + .012, -D / 2 + (i + .5) / planks * D, { bevel: .003 });
      rail = [[-W / 2, H - S, D / 2 + S / 2], [W / 2, H - S, D / 2 + S / 2]]; break;
    }
    case 'truss': case 'archedtruss': case 'crosstruss': {
      const base = Math.max(S, H * .55), top = H; box(W, S, S, 0, base, 0);
      for (const side of [-1, 1]) strut([side * W / 2, base, 0], [0, top, 0], S * .9);
      if (p.item === 'truss') { box(S * .9, top - base, S * .9, 0, (base + top) / 2, 0); for (const side of [-1, 1]) strut([0, base + S * .5, 0], [side * W * .25, (base + top) / 2, 0]); }
      if (p.item === 'crosstruss') for (const side of [-1, 1]) strut([side * W / 2, base, 0], [-side * W * .22, base + (top - base) * .56, S * .3 * side]);
      if (p.item === 'archedtruss') {
        const arc = new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => { const a = Math.PI * i / 12; return V(-Math.cos(a) * W * .4, base + Math.sin(a) * (top - base) * .62, 0); }));
        let last = arc.getPointAt(0); for (let i = 1; i <= 12; i++) { const next = arc.getPointAt(i / 12); strut(last.toArray(), next.toArray(), S * .62); last = next; }
      }
      plate(0, base); plate(-W * .44, base + S * .1); plate(W * .44, base + S * .1); rail = [[-W / 2, base + S / 2, S / 2], [W / 2, base + S / 2, S / 2]]; break;
    }
    case 'halftimber': {
      const plaster = material(p.panel, { roughness: .95 }), n = Math.max(1, Math.round(W / 1.1)); mesh(k.group, new THREE.BoxGeometry(W - S, H - S, S * .6), plaster, 0, H / 2, 0);
      for (const y of [S / 2, H * .5, H - S / 2]) box(W, S * .8, S * .8, 0, y, 0);
      for (let i = 0; i <= n; i++) box(S * .8, H, S * .82, -W / 2 + i / n * W, H / 2, 0);
      for (let i = 0; i < n; i++) { const a = -W / 2 + i / n * W, b = a + W / n; strut(i % 2 ? [a, H * .5, 0] : [b, H * .5, 0], i % 2 ? [b, S, 0] : [a, S, 0], S * .74); } tops = [[0, H, W, S]]; break;
    }
    case 'crossbrace': for (const side of [-1, 1]) { box(S, H, S, side * W / 2, H / 2, 0); strut([side * W / 2, S, side * S * .15], [-side * W / 2, H - S, side * S * .15]); }
      box(W, S * .8, S * .8, 0, H - S * .4, 0); box(W, S * .8, S * .8, 0, S * .4, 0); plate(0, H / 2, S * .45); tops = [[0, H, W, S]]; break;
    case 'hangingbeam': {
      const y = H - .9; box(W, S, S, 0, y, 0);
      for (const side of [-1, 1]) { mesh(k.group, new THREE.CylinderGeometry(.008, .008, .9 - S / 2, 8), iron, side * W * .36, y + .45 + S / 4, 0); mesh(k.group, new THREE.BoxGeometry(.03, S * 1.08, S * 1.08), iron, side * W * .36, y, 0); }
      const n = Math.max(2, Math.round(W / .5)), glow = material('#2a1c10', { emissive: 0xffa650, emissiveIntensity: 2.6 });
      for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * W * .8 / n, l = .16 + .1 * (i % 3); mesh(k.group, new THREE.CylinderGeometry(.004, .004, l, 6), iron, x, y - S / 2 - l / 2, 0); k.lathe(glow, [[.001, -.075], [.03, -.055], [.036, -.03], [.016, .005], [.012, .02]], x, y - S / 2 - l, 0); k.lathe(iron, [[.013, .01], [.014, .04], [.004, .045]], x, y - S / 2 - l, 0); }
      rail = [[-W / 2, y + S / 2, S / 2], [W / 2, y + S / 2, S / 2]]; break;
    }
    case 'pergola': {
      for (const x of [-1, 1]) for (const z of [-1, 1]) { box(S, H - S, S, x * (W / 2 - S), (H - S) / 2, z * (D / 2 - S)); strut([x * (W / 2 - S), H - S * 4, z * (D / 2 - S)], [x * (W / 2 - S * 4), H - S, z * (D / 2 - S)]); }
      for (const z of [-1, 1]) box(W, S, S * .7, 0, H - S / 2, z * (D / 2 - S));
      const n = Math.max(3, Math.round(W / .45)); for (let i = 0; i <= n; i++) box(S * .4, S * .8, D + S * 2, -W / 2 + i / n * W, H + S * .3, 0);
      rail = [[-W / 2, H, D / 2 - S * .5], [W / 2, H, D / 2 - S * .5]]; if (p.snow) for (let i = 0; i <= n; i++) snowCap(k.group, freshSnow(context), S * .44, D + S * 2, .05, -W / 2 + i / n * W, H + S * .7, 0, i); break;
    }
    default: box(W, S, S, 0, H - S / 2, 0); if (p.item === 'hewnbeam') for (let i = 0; i < W * 5; i++) k.box(wood, .16, S * .5, .012, -W / 2 + .1 + i / (W * 5) * (W - .2), H - S * (.3 + .4 * (i * .618 % 1)), S / 2, { bevel: .005 }); tops = [[0, H, W, S]];
  }
  if (rail && p.decor !== 'none') {
    const span = Math.abs(rail[1][0] - rail[0][0]), n = Math.max(1, Math.round(span / 1.1)), points = [];
    for (let i = 0; i <= n * 8; i++) { const t = i / (n * 8), u = t * n % 1; points.push(V(rail[0][0] + span * t, rail[0][1] - .02 - .16 * 4 * u * (1 - u), rail[0][2] + .05)); }
    const curve = new THREE.CatmullRomCurve3(points);
    if (p.decor === 'lights') { mesh(k.group, new THREE.TubeGeometry(curve, n * 24, .004, 5), material('#1c2a1e')); k.bulbs(curve, { colors: p.colors, drop: .018 }); }
    else k.garland(curve, { colors: p.colors, lights: p.decor === 'both' });
  }
  if (p.snow) { const snow = freshSnow(context); tops.forEach(([x, y, w, d], i) => snowCap(k.group, snow, w, d, .05, x, y - .008, 0, i + 1)); if (['post', 'portal', 'bracedpost', 'crossbrace'].includes(p.item)) for (const x of p.item === 'portal' ? [-1, 1] : [0]) drift(k.group, snow, S * 2.2, S * 2, S * .7, x * (W / 2 - S), 0, 2); }
  return k.done();
}
