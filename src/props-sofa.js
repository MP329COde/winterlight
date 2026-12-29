// Canapés et fauteuils : une construction, des formes réglables.
import * as THREE from 'three';
import { instances, mesh } from './props-kit.js';
import { piping, puffed, roundedLoop, softBox, stitches, sweep, tuftDepth, tuftPoints, wrinkle } from './props-upholstery.js';

// Coussin rebondi : boîte molle dont les faces gonflent au centre.
export function cushion(parent, mat, w, h, d, x, y, z = 0, puff = .16) {
  const small = [w, h, d].indexOf(Math.min(w, h, d));
  return mesh(parent, softBox(w, h, d, Math.min(w, h, d) * .38, puffed(null, small, puff)), mat, x, y, z);
}
// Clous de tapissier en laiton, alignés sur une suite de points.
function nails(k, points) {
  instances(k.group, new THREE.SphereGeometry(.0085, 10, 6), k.brass(), points.length, (i, o) => { o.position.set(...points[i]); o.scale.z = .6; });
}
const row = (from, to, step = .026) => { const n = Math.max(2, Math.round(Math.hypot(...to.map((v, i) => v - from[i])) / step));
  return Array.from({ length: n + 1 }, (_, i) => from.map((v, j) => v + (to[j] - v) * i / n)); };

// Dossier : panneau cintré, capitonné en losanges (cuir et chesterfield) ou garni de coussins.
function backrest(k, c, { width, height, arch, tufts, columns, angle, line }) {
  const back = new THREE.Group(); back.position.set(0, .3 + height / 2, -.31); back.rotation.x = -angle; k.group.add(back);
  const rows = 4, spread = [width * .82, height * .68], points = tufts ? tuftPoints(...spread, columns, rows) : [];
  const lift = height * .08; // le capitonnage reste au-dessus de l'assise
  const depth = (x, y) => tufts ? tuftDepth(x, y - lift, points, width * .96, height * .9, columns * width * .96 / spread[0], rows * height * .9 / spread[1]) : 0;
  const thick = .18;
  mesh(back, softBox(width, height, thick, .07, (v, u, t, w) => {
    if (t > 0) v.y += arch * (1 - u * u) * t * t;
    if (w > .3) {
      const hollow = depth(v.x, v.y - arch * (1 - u * u) * Math.max(0, t) ** 2);
      v.z += .035 * (1 - u ** 4) * (1 - t ** 4) - hollow * 1.25;
      v.shade = 1 - hollow * 9;
    }
  }), c.cloth);
  line(back, c.cloth, roundedLoop(width - .02, height - .02, .06, (a, b) => [a, b, thick / 2 - .012], arch));
  if (!tufts) return;
  const button = c.cloth.clone(); button.color.multiplyScalar(.6);
  for (const [x, y] of points) {
    const u = x / (width / 2), t = (y + lift) / (height / 2);
    const z = thick / 2 + .035 * (1 - u ** 4) * (1 - t ** 4) - depth(x, y + lift) * 1.25;
    mesh(back, new THREE.SphereGeometry(.018, 14, 10).scale(1, 1, .55), button, x, y + lift + arch * (1 - u * u) * Math.max(0, t) ** 2, z + .009);
  }
}

// Oreille galbée : avant ventru à mi-hauteur, sommet arrondi qui s'évase vers l'extérieur.
function wingPanel(k, c, side, x, height, line) {
  const wing = new THREE.Group(); wing.position.set(side * x, .5 + height / 2, -.21); wing.rotation.x = -.1; k.group.add(wing);
  const shape = (v, u, t, w) => {
    const up = (t + 1) / 2, front = Math.max(0, w);
    v.z += front * (-.075 + .15 * Math.sin(Math.PI * (up * .74 + .16)));
    v.y -= front ** 3 * Math.max(0, t) ** 3 * .1;
    v.x += side * (.045 * front * front + .012 * Math.max(0, t));
  };
  mesh(wing, softBox(.09, height, .3, .042, shape), c.cloth);
  // Passepoil du chant avant, calculé avec la même déformation que le panneau.
  const edge = Array.from({ length: 15 }, (_, i) => { const t = -.94 + i / 14 * 1.88, v = new THREE.Vector3(0, t * height / 2, .15);
    shape(v, 0, t, 1); return [v.x, v.y, v.z + .002]; });
  line(wing, c.cloth, edge, .008, false);
  if (c.brass) instances(wing, new THREE.SphereGeometry(.0075, 10, 6), k.brass(), edge.length * 2 - 1, (i, o) => {
    const a = edge[Math.floor(i / 2)], b = edge[Math.ceil(i / 2)];
    o.position.set((a[0] + b[0]) / 2 + side * .016, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2 - .02);
  });
}

// Accoudoir : joue droite et rouleau débordant, dont la façade est cernée d'un passepoil.
function armrest(k, c, side, x, width, { dz, line, square }) {
  if (square) {
    const w = width * 1.25, d = .8 + dz, cx = side * (x + .01);
    mesh(k.group, softBox(w, .46, d, .045, (v, u, t) => { if (t > 0) v.y += (1 - u * u) * t * .014; }), c.cloth, cx, .39, .005 + dz / 2);
    line(k.group, c.cloth, roundedLoop(w - .02, .44, .04, (a, b) => [cx + a, .39 + b, .4 + dz]), .006);
    line(k.group, c.cloth, roundedLoop(w - .02, d - .02, .04, (a, b) => [cx + a, .612, .005 + dz / 2 - b]), .006);
    if (c.brass) nails(k, row([cx - w * .36, .19, .41 + dz], [cx - w * .36, .57, .41 + dz]).concat(row([cx + w * .36, .19, .41 + dz], [cx + w * .36, .57, .41 + dz])));
    return;
  }
  const roll = width * 1.3, radius = roll / 2, cx = side * (x + .012), cy = .53;
  mesh(k.group, softBox(width, .36, .8 + dz, .035), c.cloth, side * x, .34, .005 + dz / 2);
  mesh(k.group, softBox(roll, roll * .92, .83 + dz, .03, (v, u, t) => {
    // Section carrée ramenée à un disque : un vrai rouleau, à la façade plate où tiennent passepoil et clous.
    v.x *= Math.sqrt(1 - t * t / 2); v.y *= Math.sqrt(1 - u * u / 2);
    if (!c.leather) return;
    // Plis du cuir tendu sur le rouleau, plus marqués sur le dessus, là où le bras se pose.
    const fold = wrinkle(v.z * 2.4, v.x * .5, side + 3, .011) * Math.max(0, t);
    v.y += fold; v.shade = 1 + fold * 14;
  }), c.cloth, cx, cy, .012 + dz / 2);
  // Contour de la joue extérieure.
  const flank = side * (x + width / 2 + .001);
  line(k.group, c.cloth, roundedLoop(.74 + dz, .3, .03, (a, b) => [flank, .34 + b, .005 + dz / 2 - a]), .006);
  const ring = Array.from({ length: 20 }, (_, i) => { const a = i / 20 * Math.PI * 2; return [cx + Math.cos(a) * radius * .68, cy + Math.sin(a) * radius * .62, .424 + dz]; });
  line(k.group, c.cloth, ring, .007);
  if (!c.leather) return;
  stitches(k.group, c.thread, Array.from({ length: 20 }, (_, i) => { const a = i / 20 * Math.PI * 2; return [cx + Math.cos(a) * radius * .5, cy + Math.sin(a) * radius * .45, .4285 + dz]; }));
  if (!c.brass) return;
  nails(k, Array.from({ length: 16 }, (_, i) => { const a = i / 16 * Math.PI * 2; return [cx + Math.cos(a) * radius * .28, cy + Math.sin(a) * radius * .26, .43 + dz]; }));
  const face = .41 + dz;
  nails(k, [...row([side * x - width * .36, .19, face], [side * x - width * .36, cy - radius * .8, face]),
    ...row([side * x + width * .36, .19, face], [side * x + width * .36, cy - radius * .8, face])]);
}

// Réglages de forme (params.shape) : toute valeur absente ou hors liste garde la forme du modèle.
const LIMITS = { seats: [1, 5], seatWidth: [.45, .9], depth: [.65, 1.2], backHeight: [.25, .9], backAngle: [0, 20], armWidth: [.06, .35], legHeight: [.03, .3], cushions: [0, 6] };
const CHOICES = { backStyle: ['cushions', 'tufted', 'plain'], armStyle: ['rolled', 'square', 'none'], legStyle: ['turned', 'square', 'metal', 'none'] };
export function seatShape(model, custom = {}) {
  const out = { ...model };
  for (const [key, value] of Object.entries(custom ?? {})) {
    if (LIMITS[key] && Number.isFinite(value)) out[key] = Math.min(LIMITS[key][1], Math.max(LIMITS[key][0], value));
    else if (CHOICES[key]?.includes(value) || (['wings', 'piping', 'nails'].includes(key) && typeof value === 'boolean')) out[key] = value;
  }
  for (const key of ['seats', 'cushions']) if (out[key] !== undefined) out[key] = Math.round(out[key]);
  return out;
}

// Pieds : cambrés à patin (d'origine), fuseaux droits ou métal ; `h` est la hauteur sous l'assise.
function legs(k, wood, style, x, front, h) {
  const f = h / .135;
  for (const side of [-1, 1]) {
    const at = side * x;
    if (style === 'turned') {
      sweep(k.group, wood.mat, [[at - side * .02, .135 * f, front - .05], [at + side * .012, .095 * f, front - .015], [at - side * .006, .045 * f, front - .025], [at + side * .012, .012, front]], t => .036 - .024 * Math.sin(Math.PI * Math.min(1, t * 1.15)) * t + (t > .85 ? .006 : 0));
      k.lathe(wood.mat, [[0, 0], [.024, 0], [.028, .01], [.016, .022]], at + side * .012, 0, front);
      sweep(k.group, wood.mat, [[at, .14 * f, -.32], [at, .07 * f, -.355], [at, .008, -.4]], t => .028 - .012 * t);
    } else {
      const metal = style === 'metal', material = metal ? k.iron() : wood.mat;
      for (const [z, lean] of [[front - .06, .025], [-.34, -.03]]) sweep(k.group, material, [[at - side * .01, h, z], [at + side * .02, .004, z + lean]], t => metal ? .012 : .03 - .014 * t);
    }
  }
}

// Canapés et fauteuils : même construction, n places.
export function sofa(k, c, n, model = {}) {
  const o = seatShape(model, c.shape);
  const { back = .5, arm = .16, wing = false, tufted = false, seat = .62, depth = .8, angle = 7, armStyle = 'rolled', legStyle = 'turned', legHeight = .135 } =
    { ...o, back: o.backHeight ?? o.back, arm: o.armWidth ?? o.arm, wing: o.wings ?? o.wing, seat: o.seatWidth ?? o.seat, angle: o.backAngle ?? o.angle };
  const places = o.seats ?? n, w = places * seat, { cloth, wood, extra } = c, g = k.group, dz = depth - .8;
  const style = o.backStyle ?? (tufted || (wing && c.leather) ? 'tufted' : 'cushions');
  const line = o.piping === false ? () => {} : piping, arms = armStyle !== 'none', side = arms ? arm : .02;
  const cc = { ...c, brass: c.leather && o.nails !== false };
  const lift = legStyle === 'none' ? -.115 : legHeight - .135;
  if (legStyle !== 'none') legs(k, wood, legStyle, w / 2 + side * .55, .36 + dz, legHeight);
  // Tout le garni est dessiné à la hauteur d'origine puis posé sur les pieds choisis.
  const first = g.children.length;
  mesh(g, softBox(w + side * 1.9, .22, depth, .04), cloth, 0, .225, dz / 2);
  if (cc.brass) nails(k, row([-w / 2 + .01, .14, .402 + dz], [w / 2 - .01, .14, .402 + dz]));
  backrest(k, cc, { width: wing ? w + .05 : w + side * 1.3, height: back + .14, arch: wing ? .07 : .025, tufts: style === 'tufted', columns: tufted ? places * 4 : 3 * places, angle: angle * Math.PI / 180, line });
  for (const s of [-1, 1]) {
    if (arms) armrest(k, cc, s, w / 2 + arm / 2, arm, { dz, line, square: armStyle === 'square' });
    if (wing) wingPanel(k, cc, s, w / 2 + .06, back * .98, line);
  }
  const count = o.cushions ?? places, width = w / Math.max(1, count);
  for (let i = 0; i < Math.max(1, count); i++) {
    const x = (i - (Math.max(1, count) - 1) / 2) * width, cw = width - .012, cd = .63 + dz, z = .08 + dz / 2;
    // Coussin d'assise : bombé dessus, avec le léger creux laissé par l'usage. Sans coussin : assise tendue.
    mesh(g, softBox(cw, .15, cd, count ? .055 : .03, (v, u, t, d) => {
      if (t <= 0 || !count) return;
      const dip = Math.exp(-(u * u + d * d) / .16), fold = c.leather ? wrinkle(v.x * .7, v.z * 2, i + 11, .016) * u * u * (1 - u ** 8) : 0;
      v.y += t * ((1 - u * u) * (1 - d * d) * .045 - dip * .016) + fold;
      v.shade = 1 + fold * 16 - dip * .08;
    }), cloth, x, .405, z);
    for (const y of [.357, .457]) line(g, cloth, roundedLoop(cw - .016, cd - .016, .06, (a, b) => [x + a, y, z + b]), .0065);
    if (c.leather) for (const y of [.372, .442]) stitches(g, c.thread, roundedLoop(cw + .001, cd + .001, .06, (a, b) => [x + a, y, z + b]));
    if (style === 'cushions') { const b = cushion(g, cloth, width - .03, back - .015, .16, x, .462 + back / 2, -.19, .3); b.rotation.x = -.16 - (angle - 7) * Math.PI / 180; }
  }
  if (c.festive) {
    const pillow = new THREE.Group(); pillow.position.set(-w / 2 + .2, .64, .0); pillow.rotation.set(-.25, .25, .1); g.add(pillow);
    // Côtés creusés et coins pointus, comme une housse bourrée de plumes ; le passepoil suit la même forme.
    const pinch = (x, y) => [x * (1 - .09 * (1 - (y / .19) ** 2)), y * (1 - .09 * (1 - (x / .19) ** 2))];
    mesh(pillow, softBox(.38, .38, .15, .02, (v, u, t) => { [v.x, v.y] = pinch(v.x, v.y); v.z *= .1 + 1.15 * Math.sqrt(Math.max(0, (1 - u * u) * (1 - t * t))); }), extra);
    piping(pillow, extra, roundedLoop(.375, .375, .02, (a, b) => [...pinch(a, b), 0]), .006);
  }
  if (!lift) return;
  const body = new THREE.Group(); body.position.y = lift; body.add(...g.children.slice(first)); g.add(body);
}
