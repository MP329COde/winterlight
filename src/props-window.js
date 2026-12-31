// Fenêtres : six formes, vitres peintes (intérieur chaleureux, nuit, obscurité), givre, petits bois,
// rideaux, volets, rebord enneigé et décors. Origine : milieu du bas de l'ouverture, face vers +Z.
import { fenestraMaterial } from './props-fenestra.js';
import { roomMaterial } from './props-room.js';
import * as THREE from 'three';
import { bump, disposeTree, flameGeometry, foliage, glowMaterial, instances, material, mesh, mix, paintShared, smooth, srgb } from './props-kit.js';
import { WINDOW_SHAPES, cleanWindowOptions, shapeHeight } from './window-catalog.js';
import { bounds, contains, clipBox, cutSegment, inset as insetPoints, leavesFor } from './window-geometry.js';
import { glassMaterial } from './window-glass.js';
import { liveReflections } from './window-reflections.js';
import { openable } from './openable.js';
import { addHandle, addHinges, addShutters, addSurround, backdropMaterial, bar, flat, frameMaterial, ring } from './window-parts.js';
import { createParticles, flickerLevel, fxUpdater, scatterPoints, twinkle } from './motion-fx.js';

export { WINDOW_SHAPES as WINDOW_STYLES };

// Contour intérieur ou extérieur : inset rentre le bord vers le centre.
export function windowOutline(style, width, height, inset = 0) {
  const x = width / 2 - inset, bottom = inset, top = height - inset;
  const shape = new THREE.Shape();
  if (style === 'round' || style === 'oval') {
    shape.absellipse(0, height / 2, x, height / 2 - inset, 0, Math.PI * 2);
    return shape;
  }
  if (style === 'octagon' || style === 'hexagon' || style === 'triangle' || style === 'trapezoid') {
    const w = x, h = top - bottom;
    const points = style === 'octagon' ? [[-w * .42, 0], [w * .42, 0], [w, h * .29], [w, h * .71], [w * .42, h], [-w * .42, h], [-w, h * .71], [-w, h * .29]]
      : style === 'hexagon' ? [[-w * .5, 0], [w * .5, 0], [w, h / 2], [w * .5, h], [-w * .5, h], [-w, h / 2]]
        : style === 'triangle' ? [[-w, 0], [w, 0], [0, h]] : [[-w, 0], [w, 0], [w * .68, h], [-w * .68, h]];
    points.forEach(([px, py], i) => shape[i ? 'lineTo' : 'moveTo'](px, bottom + py));
    shape.closePath();
    return shape;
  }
  shape.moveTo(-x, bottom); shape.lineTo(x, bottom);
  if (style === 'segmental') {
    const spring = top - Math.min(width * .18, (top - bottom) * .4);
    shape.lineTo(x, spring);
    shape.quadraticCurveTo(0, spring + (top - spring) * 2, -x, spring);
  } else if (style === 'arched') {
    const spring = height - width / 2;
    shape.lineTo(x, spring); shape.absarc(0, spring, x, 0, Math.PI);
  } else if (style === 'gothic') {
    const spring = height - width * .7;
    shape.lineTo(x, spring);
    shape.quadraticCurveTo(x, spring + (top - spring) * .7, 0, top);
    shape.quadraticCurveTo(-x, spring + (top - spring) * .7, -x, spring);
  } else {
    shape.lineTo(x, top); shape.lineTo(-x, top);
  }
  shape.closePath();
  return shape;
}

// Vue dans la vitre : pièce éclairée (halo de lampe, sapin, guirlande floue), nuit ou noir.
function viewSampler(view, aspect, variant = 0) {
  if (view === 'dark') return (u, v) => [...mix([10, 14, 24], [30, 42, 66], v), 255];
  if (view === 'night') return (u, v) => {
    // Étoiles rondes, semées par cases carrées : des cases pleines se voyaient en pixels sur les grandes baies.
    const x = u * 90, y = v * 90 / aspect, cx = Math.floor(x), cy = Math.floor(y);
    const star = bump(cx, cy) > .993 ? smooth(.45, .2, Math.hypot(x - cx - .5, y - cy - .5)) : 0;
    return [...mix(mix([54, 74, 112], [9, 16, 38], v), [235, 240, 255], star), 255];
  };
  // Ampoules placées une fois pour toute l'image, et non à chaque pixel.
  const bulbs = variant % 5 ? [] : Array.from({ length: 46 }, (_, i) => {
    const at = .13 + .64 * bump(i, 1), spread = .23 * (1 - (at - .1) / .72);
    return [.3 + (bump(i, 2) - .5) * 2 * spread, at, .008 + .012 * bump(i, 3), [[255, 208, 128], [255, 164, 92], [255, 236, 196]][i % 3]];
  });
  const garland = Array.from({ length: 9 }, (_, i) => [.06 + .11 * i, .88 - .035 * Math.sin(i * 1.4 + variant), .016 + .008 * bump(i, variant)]);
  return (u, v) => roomPixel(u, v, aspect, variant, bulbs, garland);
}
export const paintView = (view, width, height, aspect, variant = 0) =>
  paintShared(`vue:${view}:${aspect}:${variant}`, width, height, () => viewSampler(view, aspect, variant));

// Intérieurs vus à travers la vitre : 0 sapin, 1 lampe et fauteuil, 2 étagère, 3 silhouette, 4 salon calme.
// Peints comme une photo prise de dehors : mise au point sur la vitre, donc la pièce est floue (bords
// fondus, guirlandes en disques de bokeh), plus sombre aux angles et au ras du plancher.
function roomPixel(u, v, aspect, variant, bulbs, garland) {
  const kind = variant % 5, flip = variant % 2 === 1, x = flip ? 1 - u : u;
  const tones = [[[96, 46, 20], [214, 142, 76]], [[82, 30, 20], [190, 108, 60]], [[66, 42, 28], [178, 134, 86]], [[104, 62, 34], [224, 170, 110]], [[44, 26, 22], [140, 88, 58]]][kind];
  const wall = patchNoise(u * 5 * aspect, v * 5);
  let color = mix(...tones, v * .55 + .25 * (1 - Math.abs(u - .5) * 2) + .28 * wall);
  // Masque flou : 1 à l'intérieur, fondu sur `soft` autour du contour (distance négative dedans).
  const paint = (distance, tint, opacity = 1, soft = .03) => { if (distance < soft) color = mix(color, tint, smooth(soft, -soft, distance) * opacity); };
  const box = (cx, cy, w, h) => Math.max(Math.abs(x - cx) * aspect - w * aspect, Math.abs(v - cy) - h);
  const oval = (cx, cy, rx, ry) => (Math.hypot((x - cx) / rx, (v - cy) / ry) - 1) * Math.min(rx, ry);
  const lamp = Math.hypot((x - .74) * aspect, v - .66), shine = kind === 4 ? 48 : 20;
  const halo = Math.exp(-lamp * lamp * shine);
  color = mix(color, [255, 214, 150], halo);
  if (halo > .002) color = mix(color, [255, 242, 212], Math.exp(-lamp * lamp * shine * 6));
  // Disques de bokeh : plus clairs au bord, comme à travers un objectif ouvert.
  const bokeh = (cx, cy, radius, tint, opacity) => {
    if (Math.abs(v - cy) > radius * 1.25) return;
    const d = Math.hypot((x - cx) * aspect, v - cy) / radius;
    if (d < 1.25) color = mix(color, tint, smooth(1.2, .8, d) * opacity * (.72 + .28 * smooth(.45, .9, d)));
  };
  if (kind === 0) {
    const height = (v - .1) / .72;
    // Loin du sapin, le contour déchiqueté n'a pas à être calculé.
    const near = v > .08 && Math.abs(x - .3) < .34 * Math.max(0, 1 - height) + .16;
    const ragged = near && (patchNoise(x * 38, v * 46) - .5) * .06 + (patchNoise(x * 13, v * 17) - .5) * .05;
    const branch = .25 * (1 - height) * (1 + .14 * Math.sin(v * 42)) + ragged;
    const needles = near && patchNoise(x * 60, v * 75);
    if (near) paint((Math.abs(x - .3) - branch) * aspect, mix([14, 30, 18], [52, 70, 34], needles * needles + .25 * (x - .2)), .96, .018);
    paint(box(.3, .09, .035, .05), [38, 20, 12]);
    for (const [cx, cy, radius, tint] of bulbs) bokeh(cx, cy, radius, tint, .92);
  } else if (kind === 1) {
    // Abat-jour, pied de lampe et dossier de fauteuil.
    paint(Math.max(Math.abs(x - .74) * aspect - (.08 + (.72 - v) * .5) * aspect, Math.abs(v - .64) - .08), [255, 208, 140], .92);
    paint(box(.74, .34, .008, .23), [50, 28, 18], .8, .012);
    paint(oval(.28, .2, .22, .28), [74, 24, 22], .9, .04);
    paint(oval(.28, .42, .16, .1), [96, 34, 28], .9, .04);
  } else if (kind === 2) {
    paint(box(.22, .49, .24, .37), [52, 30, 18], .86);
    const book = Math.floor(x * 26), row = Math.floor(v * 5), shelf = (v * 5) % 1;
    if (x < .44 && v > .14 && v < .84) {
      const tall = smooth(.06, .14, shelf) * smooth(.5 + .36 * bump(book, row), .42 + .36 * bump(book, row), shelf);
      const spine = smooth(0, .22, (x * 26) % 1) * smooth(1, .78, (x * 26) % 1);
      color = mix(color, [[124, 38, 32], [38, 70, 56], [42, 48, 82], [150, 114, 66]][Math.floor(bump(book, 3) * 4)], tall * spine * .72);
    }
  } else if (kind === 3) {
    paint(Math.min(oval(.36, .47, .085, .085 * Math.min(1.2, aspect)), oval(.36, .17, .17, .25)), [40, 20, 14], .8, .028);
  } else {
    paint(box(.3, .68, .13, .11), [120, 88, 44], .9);
    paint(box(.3, .68, .105, .086), [70, 62, 56], .9);
  }
  for (const [cx, cy, radius] of garland) bokeh(cx, cy, radius, [255, 212, 138], .72);
  paint(v - .12, [52, 26, 14], .8, .025);
  const corner = Math.hypot((u - .5) * 1.5, (v - .55) * 1.3);
  return [...mix(color, [24, 12, 8], smooth(.45, 1.1, corner) * .7).map(Math.round), 255];
}

// Bruit interpolé : des cases pleines découpaient le givre en carrés sur les grandes baies.
function patchNoise(x, y) {
  const cx = Math.floor(x), cy = Math.floor(y), sx = smooth(0, 1, x - cx), sy = smooth(0, 1, y - cy);
  const top = bump(cx, cy) * (1 - sx) + bump(cx + 1, cy) * sx;
  return top * (1 - sy) + (bump(cx, cy + 1) * (1 - sx) + bump(cx + 1, cy + 1) * sx) * sy;
}

function frostPixel(u, v, amount) {
  const edge = Math.min(u, 1 - u, v * 1.3, (1 - v) * 2.2);
  const grain = bump(Math.floor(u * 150), Math.floor(v * 200)), patch = patchNoise(u * 17, v * 23);
  const alpha = smooth(.24 * amount, 0, edge + (patch - .5) * .09) * (150 + 100 * grain);
  return [236, 244, 255, Math.round(alpha)];
}

// Contour en points distincts, sens direct.
export function outlinePoints(style, width, height) {
  const points = [];
  for (const { x, y } of windowOutline(style, width, height).getPoints(24)) {
    const last = points.at(-1);
    if (!last || Math.hypot(x - last[0], y - last[1]) > 1e-4) points.push([x, y]);
  }
  if (Math.hypot(points[0][0] - points.at(-1)[0], points[0][1] - points.at(-1)[1]) < 1e-4) points.pop();
  return points;
}

// Surface vitrée : uv ramenés à [0, 1] sur l'ouverture entière.
function pane(points, width, height) {
  const geometry = flat(points), position = geometry.attributes.position, uv = geometry.attributes.uv;
  for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / width + .5, position.getY(i) / height);
  return geometry;
}

// Petits bois des formes d'origine : [x, y, longueur, angle].
function muntins(style, width, height) {
  const bars = [], v = (x, from, to) => bars.push([x, (from + to) / 2, to - from, Math.PI / 2]);
  const h = (y, length = width) => bars.push([0, y, length, 0]);
  if (style === 'round' || style === 'oval' || style === 'octagon' || style === 'hexagon') { v(0, 0, height); h(height / 2); return bars; }
  if (style === 'classic' || style === 'segmental' || style === 'trapezoid') { v(0, 0, height); h(height * .64); return bars; }
  if (style === 'triangle') { v(0, 0, height); h(height * .4); return bars; }
  if (style === 'georgian') {
    for (const i of [-1, 1]) v(i * width / 6, 0, height);
    for (let i = 1; i < 4; i++) h(height * i / 4);
    return bars;
  }
  if (style === 'french') {
    for (const x of [-width / 4, 0, width / 4]) v(x, 0, height);
    for (let i = 1; i < 5; i++) h(height * i / 5);
    return bars;
  }
  const spring = height - width * (style === 'arched' ? .5 : .7);
  v(0, 0, spring); h(spring); h(spring / 2);
  for (const angle of style === 'arched' ? [Math.PI / 4, Math.PI / 2, Math.PI * .75] : [Math.PI / 2]) {
    const length = style === 'arched' ? width / 2 : height - spring;
    bars.push([Math.cos(angle) * length / 2, spring + Math.sin(angle) * length / 2, length, angle]);
  }
  return bars;
}

// Barres d'un carreau : petits bois découpés au contour de la vitre.
function addDivisions(group, p, glass, frame, lead) {
  if (glass.length < 3) return;
  const box = bounds(glass);
  const line = (x, y, dx, dy, thickness, mat) => {
    const cut = cutSegment(glass, x, y, dx, dy);
    if (cut) bar(group, cut[0], cut[1], thickness, thickness * 1.3, mat);
  };
  let division = p.division;
  if (division === 'auto' && ['louver', 'folding', 'sliding'].includes(p.opening)) division = 'none';
  if (division === 'auto') {
    for (const [x, y, length, angle] of muntins(p.style, p.width, p.height)) {
      const dx = Math.cos(angle), dy = Math.sin(angle), steps = 80;
      let from = null, to = null;
      for (let i = 0; i <= steps; i++) {
        const s = (i / steps - .5) * length;
        if (contains(glass, x + dx * s * .995, y + dy * s * .995)) { from ??= s; to = s; }
      }
      if (from !== null && to - from > .03) bar(group, [x + dx * from, y + dy * from], [x + dx * to, y + dy * to], .032, .045, frame);
    }
  } else if (division === 'cross' || division === 'grid') {
    const cols = division === 'cross' ? 2 : p.gridCols, rows = division === 'cross' ? 2 : p.gridRows;
    for (let i = 1; i < cols; i++) line(box.x0 + (box.x1 - box.x0) * i / cols, box.y0, 0, 1, .026, frame);
    for (let i = 1; i < rows; i++) line(box.x0, box.y0 + (box.y1 - box.y0) * i / rows, 1, 0, .026, frame);
  } else if (division === 'border') {
    const gap = Math.min(.09, (box.x1 - box.x0) * .2);
    line(box.x0 + gap, box.y0, 0, 1, .018, frame); line(box.x1 - gap, box.y0, 0, 1, .018, frame);
    line(box.x0, box.y0 + gap, 1, 0, .018, frame); line(box.x0, box.y1 - gap, 1, 0, .018, frame);
  } else if (division === 'diamonds') {
    const step = .17, slope = 1.45, w = box.x1 - box.x0, h = box.y1 - box.y0;
    for (let c = -Math.ceil(h / slope / step) - 1; c <= Math.ceil((w + h / slope) / step) + 1; c++) {
      const x = box.x0 + c * step;
      line(x, box.y0, 1 / Math.hypot(1, slope), slope / Math.hypot(1, slope), .007, lead);
      line(x, box.y0, -1 / Math.hypot(1, slope), slope / Math.hypot(1, slope), .007, lead);
    }
  }
}

function addCurtains(group, p, textures) {
  const fabric = textures?.pbr ? textures.pbr('fabric', { tone: [.8, .8, .8] }, [2, 4]) : {};
  const mat = new THREE.MeshPhysicalMaterial({ ...fabric, color: srgb(p.curtainColor), roughness: p.curtains === 'linen' ? .9 : .75,
    sheen: p.curtains === 'velvet' ? 1 : .2, sheenColor: srgb(p.curtainColor), side: THREE.DoubleSide,
    transparent: p.curtains === 'sheer', opacity: p.curtains === 'sheer' ? .55 : 1 });
  const height = p.height + .28, outer = p.width / 2 + .16;
  for (const side of [-1, 1]) {
    const geometry = new THREE.PlaneGeometry(1, 1, 36, 30), position = geometry.attributes.position;
    for (let i = 0; i < position.count; i++) {
      const u = position.getX(i) + .5, t = position.getY(i) + .5;
      // Embrasse : le rideau se resserre au tiers bas puis s'évase jusqu'à l'ourlet.
      const span = p.width * (.16 + .2 * Math.min(1, Math.abs(t - .34) * 1.8));
      const fold = Math.sin(u * Math.PI * 12) * .032 + Math.sin(u * Math.PI * 5 + t * 2) * .012;
      position.setXYZ(i, side * (outer - u * span), t * height - .14, .12 + fold);
    }
    geometry.computeVertexNormals();
    mesh(group, geometry, mat);
    mesh(group, new THREE.TorusGeometry(p.width * .085, .018, 8, 24), material('#c9a24a', { metalness: .8, roughness: .3 }),
      side * (outer - p.width * .08), height * .34 - .14, .12).scale.set(1, .5, 1);
  }
  const brass = material('#8a6a32', { metalness: .85, roughness: .35 });
  mesh(group, new THREE.CylinderGeometry(.018, .018, p.width + .55, 12).rotateZ(Math.PI / 2), brass, 0, height - .12, .14);
  for (const side of [-1, 1]) mesh(group, new THREE.SphereGeometry(.035, 16, 12), brass, side * (p.width / 2 + .29), height - .12, .14);
}

function addDecor(group, p) {
  const gold = material('#d8b25a', { metalness: .85, roughness: .25 }), red = material('#a5141f', { roughness: .45 });
  const bulbs = (curve, count) => instances(group, new THREE.SphereGeometry(.014, 10, 8), glowMaterial('#ffc27b', 3.5), count,
    (i, o) => curve.getPointAt((i + .5) / count, o.position));
  if (p.decor === 'wreath') {
    const r = Math.min(p.width, p.height) * .24, cy = p.style === 'round' ? p.height / 2 : p.height * .66;
    const ring = new THREE.CatmullRomCurve3(Array.from({ length: 24 }, (_, i) => {
      const a = i / 24 * Math.PI * 2;
      return new THREE.Vector3(Math.cos(a) * r, cy + Math.sin(a) * r, .085);
    }), true);
    foliage(group, ring, r * .24, 700);
    instances(group, new THREE.SphereGeometry(r * .055, 12, 8), red, 18, (i, o) => {
      ring.getPointAt((i + bump(i, 3) * .6) / 18, o.position); o.position.z += r * .16; o.position.x += (bump(i, 7) - .5) * r * .18;
    });
    for (const side of [-1, 1]) {
      mesh(group, new THREE.TorusGeometry(r * .2, r * .055, 8, 20), red, side * r * .2, cy - r, .14).rotation.z = side * .5;
      mesh(group, new THREE.BoxGeometry(r * .1, r * .5, .012), red, side * r * .14, cy - r * 1.3, .135).rotation.z = side * .25;
    }
  }
  if (p.decor === 'garland' || p.decor === 'lights') {
    const top = p.height + p.frameWidth, x = p.width / 2 + p.frameWidth;
    const arch = p.style === 'round'
      ? Array.from({ length: 17 }, (_, i) => { const a = i / 16 * Math.PI; return [Math.cos(a) * (x + .02), p.height / 2 + Math.sin(a) * (p.height / 2 + p.frameWidth), .1]; })
      : [[-x, top * .45, .09], [-x, top * .8, .09], [-x * .9, top, .1], [-x * .45, top - .09, .11], [0, top + .02, .11], [x * .45, top - .09, .11], [x * .9, top, .1], [x, top * .8, .09], [x, top * .45, .09]];
    const curve = new THREE.CatmullRomCurve3(arch.map(point => new THREE.Vector3(...point)));
    if (p.decor === 'garland') {
      foliage(group, curve, .085, 1400);
      instances(group, new THREE.SphereGeometry(.026, 14, 10), gold, 16, (i, o) => { curve.getPointAt((i + .5) / 16, o.position); o.position.z += .07; o.position.y -= .02; });
    } else mesh(group, new THREE.TubeGeometry(curve, 120, .004, 5), material('#1c2a1e'));
    bulbs(curve, 34);
  }
  if (p.decor === 'candles') {
    const wax = material('#f1e7d0', { roughness: .5 });
    for (let i = 0; i < 7; i++) {
      const x = (i - 3) * p.width / 8, h = .24 - Math.abs(i - 3) * .045;
      mesh(group, new THREE.CylinderGeometry(.016, .016, h, 12), wax, x, h / 2 + .02, .15);
      const flame = mesh(group, flameGeometry(.014, .06).translate(0, -.016, 0), glowMaterial('#ffb04a', 4), x, h + .045, .15);
      flame.scale.set(.7, 1, .7); flame.userData.flame = true;
    }
    mesh(group, new THREE.BoxGeometry(p.width * .85, .04, .08), gold, 0, .02, .15);
  }
  if (p.decor === 'flakes') {
    const white = new THREE.MeshBasicMaterial({ color: 0xf2f7ff });
    for (let f = 0; f < 6; f++) {
      const size = .045 + .04 * bump(f, 2), cx = (bump(f, 5) - .5) * p.width * .6, cy = p.height * (.2 + .6 * (f + bump(f, 9) * .5) / 6);
      instances(group, new THREE.BoxGeometry(size * 2, size * .09, .004), white, 6, (i, o) => { o.position.set(cx, cy, .035); o.rotation.z = i * Math.PI / 6; });
      instances(group, new THREE.BoxGeometry(size * .5, size * .07, .004), white, 12, (i, o) => {
        const a = Math.floor(i / 2) * Math.PI / 3;
        o.position.set(cx + Math.cos(a) * size * .65, cy + Math.sin(a) * size * .65, .035); o.rotation.z = a + (i % 2 ? .8 : -.8);
      });
    }
  }
}

export function buildWindow(spec, { textures } = {}) {
  const p = { ...spec.params, ...cleanWindowOptions(spec.params) };
  p.height = shapeHeight(p.style, p.width, p.height);
  const group = new THREE.Group();
  const outline = outlinePoints(p.style, p.width, p.height), box = bounds(outline);
  const frame = frameMaterial(p.material, p.frameColor), metal = frameMaterial(p.material === 'iron' ? 'iron' : 'brass');
  const lead = material('#33363b', { metalness: .7, roughness: .5 });
  const aspect = p.width / p.height, depth = p.frameDepth;

  // Définition suivant la taille réelle (≈ 240 px/m, plafonnée) : une fenêtre agrandie reste nette.
  const texels = size => Math.round(Math.min(768, Math.max(192, size * 240)));
  const clear = p.view === 'clear';
  const glow = p.view === 'warm' ? p.glow ?? 1.2 : .6;
  // Sans pièce construite, la vue est peinte sur un fond en retrait, derrière les vitres.
  let backdrop = null;
  if (!clear) {
    backdrop = mesh(group, pane(outline, p.width, p.height),
      backdropMaterial(paintView(p.view, texels(p.width), texels(p.height), aspect, p.variant), glow), 0, 0, -depth / 2 + .006);
    backdrop.castShadow = false; backdrop.userData.noAO = true;
    // Vue sur la nuit : la neige tombe de l'autre côté de la vitre.
    if (p.view !== 'warm' && p.view !== 'dark') {
      group.add(createParticles('flake', scatterPoints(Math.round(60 * p.width * p.height) + 12,
        rand => [(rand(1) - .5) * p.width * .72, p.height * (.82 + .12 * rand(2)), -depth / 2 + .014], 6),
        { color: 0xdfeaff, size: .016, life: 6, travel: p.height * .8, opacity: .8 }));
    }
  }
  const glassMat = glassMaterial({ type: p.glassType, colour: p.glass ?? '#cfe2f2', tint: p.tint ?? .08, tintColor: p.tintColor,
    lit: clear ? p.glassLit !== false : p.view === 'warm', reflect: 1 });
  const frost = p.frost > 0 && new THREE.MeshStandardMaterial({ map: paintShared(`givre:${p.frost}`, texels(p.width), texels(p.height), () => (u, v) => frostPixel(u, v, p.frost)),
    transparent: true, depthWrite: false, roughness: .9 });
  const glaze = (parent, points) => {
    if (points.length < 3) return;
    const sheet = mesh(parent, pane(points, p.width, p.height), glassMat);
    sheet.castShadow = false; sheet.renderOrder = 2; sheet.userData.noAO = true; sheet.userData.glass = true;
    liveReflections(sheet);
    if (frost) {
      const layer = mesh(parent, sheet.geometry, frost, 0, 0, .004);
      layer.castShadow = false; layer.renderOrder = 3; layer.userData.glass = clear; layer.userData.noAO = true;
    }
  };

  // Dormant autour de l'ouverture.
  const outer = insetPoints(outline, -p.frameWidth);
  mesh(group, ring(outer, outline, depth, .01), frame);
  if (p.surround !== 'none') addSurround(group, p.surround, outer, depth, frame);

  // Imposte fixe au-dessus des ouvrants.
  const top = p.transom > 0 ? box.y1 - (box.y1 - box.y0) * p.transom : null;
  const sashWidth = Math.max(.028, p.frameWidth * .7), rail = Math.max(.035, p.frameWidth * .8);
  if (top !== null) {
    const above = clipBox(outline, box.x0, box.x1, top + rail / 2, box.y1);
    glaze(group, above);
    addDivisions(group, { ...p, opening: 'fixed' }, above, frame, lead);
    const cut = cutSegment(outline, 0, top, 1, 0);
    if (cut) bar(group, cut[0], cut[1], rail, depth * .9, frame);
  }

  const inward = p.direction === 'in' ? -1 : 1;
  const leaves = value => leavesFor({ opening: p.opening, open: value, hinge: p.hinge, direction: p.direction, outline, top: top === null ? undefined : top - rail / 2 });
  const hinged = p.opening === 'casement' || p.opening === 'double' || p.opening === 'turntilt';
  // Chaque vantail a son pivot : ses pièces sont construites une fois, puis placées selon l'ouverture.
  const sashes = leaves(p.open).map(leaf => {
    const pivot = new THREE.Group(), sash = new THREE.Group();
    pivot.userData.moving = true;
    pivot.add(sash); group.add(pivot);
    if (leaf.points.length < 3) return { pivot, sash };
    if (p.opening === 'fixed') {
      glaze(sash, leaf.points);
      addDivisions(sash, p, leaf.points, frame, lead);
    } else if (leaf.slat) {
      glaze(sash, insetPoints(leaf.points, -.004));
      const slat = bounds(leaf.points);
      for (const x of [slat.x0 + .012, slat.x1 - .012]) mesh(sash, new THREE.BoxGeometry(.024, slat.y1 - slat.y0, .014), frame, x, (slat.y0 + slat.y1) / 2, 0);
    } else {
      const glass = insetPoints(leaf.points, sashWidth);
      if (glass.length >= 3) mesh(sash, ring(leaf.points, glass, Math.min(.055, depth * .6)), frame);
      glaze(sash, glass);
      addDivisions(sash, p, glass, frame, lead);
      const handle = leaf.handle ?? leaves(1)[0]?.handle;
      if (handle) addHandle(sash, handle, -.028, metal);
    }
    if (hinged) addHinges(group, leaf.pivot[0], box.y0, top ?? box.y1, inward * .03, metal);
    return { pivot, sash };
  });
  const pose = value => leaves(value).forEach((leaf, i) => {
    const item = sashes[i];
    if (!item || leaf.points.length < 3) return;
    let { rx, ry } = leaf;
    const move = [...leaf.move];
    // Façade sans pièce construite : un vantail qui rentrerait dans le mur s'ouvre vers la rue.
    if (!clear && p.direction === 'in' && p.opening !== 'folding') { rx = -rx; ry = -ry; }
    item.pivot.position.set(...leaf.pivot);
    item.pivot.rotation.set(rx, ry, 0);
    item.sash.position.set(-leaf.pivot[0], -leaf.pivot[1], -leaf.pivot[2]);
    // Sans pièce derrière, rien ne doit passer à travers le mur : le vantail est avancé d'autant.
    if (!clear) {
      const lowest = Math.min(...leaf.points.map(([x, y]) => new THREE.Vector3(x - leaf.pivot[0], y - leaf.pivot[1], 0).applyEuler(item.pivot.rotation).z + leaf.pivot[2] + move[2]));
      if (lowest < -depth / 2 + .035) move[2] += -depth / 2 + .035 - lowest;
    }
    item.pivot.position.x += move[0]; item.pivot.position.y += move[1]; item.pivot.position.z += move[2];
  });
  pose(p.open);
  // Sans pièce derrière, les vantaux s'ouvrent vers la rue : ils ne traversent pas des volets fermés,
  // chacun écarte donc l'autre.
  let sashApi = null, shutterApi = null;
  if (p.opening !== 'fixed') sashApi = openable(group, { value: p.open, opened: p.opening === 'turntilt' ? .7 : .85,
    pose: value => { if (!clear && value > .001 && shutterApi && shutterApi.target < 1) shutterApi.set(1); pose(value); } });

  if (p.sill) {
    const width = p.width + p.frameWidth * 2 + .14, front = Math.max(.05, depth / 2);
    mesh(group, new THREE.BoxGeometry(width, .07, depth + .13), p.surround === 'stone' || p.surround === 'brick' ? material('#aaa394', { roughness: .9 }) : frame, 0, -p.frameWidth - .02, front);
    if (p.sillSnow) {
      const geometry = new THREE.CapsuleGeometry(.06, width - .2, 8, 20).rotateZ(Math.PI / 2), position = geometry.attributes.position;
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i), lift = 1 + .28 * Math.sin(x * 9 + 1) + .18 * Math.sin(x * 23);
        position.setY(i, Math.max(-.012, position.getY(i) * .55 * lift));
      }
      geometry.computeVertexNormals();
      mesh(group, geometry, material('#f3f7fc', { roughness: .92 }), 0, -p.frameWidth + .025, front + .04);
    }
  }
  if (p.shutters) {
    const shutters = new THREE.Group();
    group.add(shutters);
    const swing = addShutters(shutters, p);
    shutterApi = openable(shutters, { value: p.shutterOpen, closed: 1, opened: 0, kind: 'shutter',
      pose: value => { if (!clear && value < .999 && sashApi && sashApi.target > 0) sashApi.set(0); swing(value); } });
  }
  if (p.curtains !== 'none') {
    const hung = new THREE.Group();
    // Vraie vitre : les rideaux pendent dans la pièce, derrière le mur.
    if (clear) hung.position.z = -.36;
    group.add(hung); addCurtains(hung, p, textures);
  }
  if (p.decor !== 'none') addDecor(group, p);
  const lamps = twinkle(group), particles = fxUpdater(group);
  const flames = group.children.filter(child => child.userData.flame);
  return {
    object: group,
    animate(time, settings) {
      lamps(time, settings); particles(time);
      // Foyer derrière la vitre : la lueur respire doucement ; les bougies du rebord vacillent.
      if (p.view === 'warm' && backdrop) backdrop.material.emissiveIntensity = glow * (.93 + .05 * Math.sin(time * 2.7 + p.width * 9) + .03 * Math.sin(time * 7.9));
      flames.forEach((flame, i) => flame.scale.set(.7, flickerLevel(time, i * 2), .7));
    },
    dispose: () => disposeTree(group)
  };
}

// Baie libre : quatre coins (bas gauche, haut gauche, haut droit, bas droit), donc aussi sous un toit en
// pente. Carreaux, cadre et intérieur éclairé des fenêtres ; face vers +Z.
export function buildGlazing(spec) {
  const p = spec.params;
  const corners = p.points?.length === 4 ? p.points.map(([x, y]) => new THREE.Vector2(x, y))
    : [[-1, 0], [-1, 1.8], [1, 1.8], [1, 0]].map(([x, y]) => new THREE.Vector2(x, y));
  const [bl, tl, tr, br] = corners, group = new THREE.Group();
  const minX = Math.min(bl.x, tl.x), maxX = Math.max(br.x, tr.x), minY = Math.min(bl.y, br.y), maxY = Math.max(tl.y, tr.y);
  const width = Math.max(.1, maxX - minX), height = Math.max(.1, maxY - minY);
  const frame = frameMaterial(cleanWindowOptions(p).material, p.frameColor);
  const rail = (a, b, thick, z) => {
    const item = mesh(group, new THREE.BoxGeometry(a.distanceTo(b) + thick, thick, .07), frame, (a.x + b.x) / 2, (a.y + b.y) / 2, z);
    item.rotation.z = Math.atan2(b.y - a.y, b.x - a.x);
  };
  const geometry = new THREE.ShapeGeometry(new THREE.Shape(corners)), position = geometry.attributes.position, uv = geometry.attributes.uv;
  for (let i = 0; i < position.count; i++) uv.setXY(i, (position.getX(i) - minX) / width, (position.getY(i) - minY) / height);
  if (p.door) {
    mesh(group, geometry, material(p.doorColor, { roughness: .65 }), 0, 0, 0);
  } else if (p.view === 'photo' || p.view === 'room' || p.view === 'outdoor') {
    const frameOf = { left: minX, bottom: minY, width, height };
    // Les pièces photo se repèrent depuis le centre de la baie ; la découpe suit ses quatre coins.
    const glass = p.view === 'photo' ? mesh(group, geometry.translate(-minX - width / 2, -minY - height / 2, 0), fenestraMaterial(frameOf, p), minX + width / 2, minY + height / 2, 0)
      : mesh(group, geometry, roomMaterial(frameOf, p), 0, 0, 0);
    glass.castShadow = false;
    const at = (a, b, t) => a.clone().lerp(b, t);
    for (let i = 1; i < p.cols; i++) rail(at(bl, br, i / p.cols), at(tl, tr, i / p.cols), p.frameWidth * .6, .03);
    for (let i = 1; i < p.rows; i++) rail(at(bl, tl, i / p.rows), at(br, tr, i / p.rows), p.frameWidth * .6, .03);
  } else if (p.view === 'clear') {
    const options = cleanWindowOptions(p);
    const glass = mesh(group, geometry, glassMaterial({ type: options.glassType, colour: p.glass ?? '#cfe2f2', tint: p.tint ?? .08,
      tintColor: options.tintColor, lit: p.glassLit !== false }), 0, 0, 0);
    glass.castShadow = false; glass.renderOrder = 2; glass.userData.glass = true; glass.userData.noAO = true;
    liveReflections(glass);
    const at = (a, b, t) => a.clone().lerp(b, t);
    for (let i = 1; i < p.cols; i++) rail(at(bl, br, i / p.cols), at(tl, tr, i / p.cols), p.frameWidth * .6, .03);
    for (let i = 1; i < p.rows; i++) rail(at(bl, tl, i / p.rows), at(br, tr, i / p.rows), p.frameWidth * .6, .03);
  } else {
    const texels = size => Math.round(Math.min(768, Math.max(192, size * 220)));
    const view = paintView(p.view, texels(width), texels(height), width / height, p.variant);
    const glass = mesh(group, geometry, new THREE.MeshStandardMaterial({ color: 0x0a0c10, roughness: .08, metalness: .4,
      emissive: 0xffffff, emissiveMap: view, emissiveIntensity: p.view === 'warm' ? p.glow : .6 }), 0, 0, 0);
    glass.castShadow = false;
    const at = (a, b, t) => a.clone().lerp(b, t);
    for (let i = 1; i < p.cols; i++) rail(at(bl, br, i / p.cols), at(tl, tr, i / p.cols), p.frameWidth * .6, .03);
    for (let i = 1; i < p.rows; i++) rail(at(bl, tl, i / p.rows), at(br, tr, i / p.rows), p.frameWidth * .6, .03);
  }
  corners.forEach((corner, i) => rail(corner, corners[(i + 1) % 4], p.frameWidth, .04));
  return { object: group, dispose: () => disposeTree(group) };
}
