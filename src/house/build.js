// Maison sur mesure : toits, détails, guirlandes et neige autour des façades (build-walls.js).
import * as THREE from 'three';
import { buildGarland } from '../garland-build.js';
import { buildRailing } from '../props-building.js';
import { dyedMaterial, photoBox, photoMaterial, snowSlab } from '../pbr-assets.js';
import { disposeTree, instances, material, mesh } from '../props-kit.js';
import { createChimneySmoke } from '../life-common.js';
import { drift, freshSnow } from '../outdoor-kit.js';
import { mergeStaticMeshes } from '../static-merge.js';
import { createParticles, fxUpdater, surfacePoints, twinkle } from '../motion-fx.js';
import { ROOF_FINISHES, WALL_FINISHES, cleanPlan, faceWidth, fitOpening, roofRise, topAt } from './plan.js';
import { roofHeightAt, roofMaterial, roofShape, rod, slab, wallMaterial } from './build-kit.js';
import { ROOF_MOUNTED } from './feature-catalog.js';
import { buildWalls, faceGroup } from './build-walls.js';
import { buildGlazing, buildWindow } from '../props-window.js';
import { buildFurnishings } from './interior.js';
import { CURVES, CURVED_ROOFS, NO_DORMER, curveRadius, curveRise } from './roofs.js';
import { EXTRA_BUILDERS, buildOrnaments } from './build-features.js';

// Réglages complets d'une guirlande : ceux d'un élément « Guirlande à tendre », sans les décors.
const GARLAND = { length: 3, sag: .1, swags: 3, density: 10, colors: 'warm', bulbColor: '#ffd23a', blink: 'scene', speed: 1, points: [], segments: [],
  bulb: 'mini', greenery: false, foliage: 'fir', fullness: .9, foliageSize: .8, foliageTint: '#ffffff', frost: 0, decor: [], decorDensity: 1, decorSize: 1,
  decorColors: [], lit: true, palette: [], bulbSize: 1, glow: 1, halo: .8, hang: 0, sockets: true, wire: 'single', wireColor: '#1c2a1e', wireWidth: 1 };

// Points intermédiaires : la guirlande retombe en festons d'environ 1,2 m.
function swagged(points) {
  const out = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], steps = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 1.2));
    for (let k = 1; k <= steps; k++) out.push(a.map((v, j) => v + (b[j] - v) * k / steps));
  }
  return out;
}

function garland(parent, plan, children, points, params = {}) {
  if (points.length < 2) return;
  const item = buildGarland({ params: { ...GARLAND, lit: plan.lit, ...params, points: swagged(points) } });
  parent.add(item.object);
  children.push(item);
}

function buildRoof(context, plan, block, root, children, snow) {
  const shape = roofShape(block), group = new THREE.Group();
  group.rotation.y = shape.turn; root.add(group);
  const { finish, color, type } = block.roof;
  const pbr = ROOF_FINISHES[finish].pbr, roof = roofMaterial(context, finish, color);
  const trim = dyedMaterial(context, 'timber', plan.trim);
  // La neige accroche davantage sur un toit peu pentu et rugueux ; le métal l'évacue plus vite.
  const pitch = type === 'flat' ? 0 : block.roof.pitch;
  const finishGrip = { metal: .48, tile: .92, slate: .82, planks: 1.08, thatch: 1.28 }[finish] ?? 1;
  const snowLevel = Math.min(1.5, plan.snow * block.roof.snowCatch * finishGrip * (1 - .38 * Math.sin(pitch * Math.PI / 180)));
  const uvScale = block.roof.textureScale;
  for (const panel of shape.panels) {
    slab(group, panel, .1, [roof, roof], pbr, { faceUp: true, uvScale });
    if (snowLevel > .05) {
      const centre = panel.reduce((sum, p) => sum.map((v, i) => v + p[i] / panel.length), [0, 0, 0]);
      const depth = .035 + snowLevel * .12;
      const covered = panel.map(p => p.map((v, i) => i === 1 ? v + depth : v + (centre[i] - v) * Math.min(.2, .08 / (Math.abs(centre[i] - v) || 1))));
      slab(group, covered, depth, [snow, snow], 'snow', { faceUp: true });
    }
  }
  for (const [a, b] of [...shape.rakes, ...shape.eaves]) rod(group, [a[0], a[1] - .09, a[2]], [b[0], b[1] - .09, b[2]], .07, .13, trim);
  if (snowLevel > .05) for (const [a, b] of shape.ridges) rod(group, [a[0], a[1] + snowLevel * .13, a[2]], [b[0], b[1] + snowLevel * .13, b[2]], .16, .06 + snowLevel * .07, snow);
  if (type === 'flat' || CURVED_ROOFS.includes(type)) for (const [a, b] of shape.eaves) rod(group, [a[0], a[1] + .08, a[2]], [b[0], b[1] + .08, b[2]], .12, .18, trim);
  if (type === 'crenel') buildMerlons(context, plan, block, group, shape, snow);
  if (CURVED_ROOFS.includes(type)) buildCurved(context, plan, block, root, snow, snowLevel);

  const hanging = line => line.map(([x, y, z]) => [x, y - .17, z]);
  const colors = plan.decor.colors;
  if (plan.decor.eaves) for (const [a, b] of shape.eaves) garland(group, plan, children, hanging([a, b]), { colors, bulbSize: .65, halo: .45 });
  if (plan.decor.gables) for (const [a, b] of shape.rakes) garland(group, plan, children, hanging([a, b]), { colors, sag: .04, bulbSize: .65, halo: .45 });
  if (plan.decor.icicles) {
    const ice = new THREE.MeshPhysicalMaterial({ color: 0xdcecff, roughness: .06, metalness: .15, clearcoat: 1, transparent: true, opacity: .75 });
    for (const [a, b] of shape.eaves) {
      const count = Math.max(2, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) * 9));
      const set = instances(group, new THREE.ConeGeometry(.018, 1, 6).rotateX(Math.PI), ice, count, (i, o) => {
        const t = (i + .5) / count, size = .05 + .2 * Math.abs(Math.sin(i * 12.9898) * 43758.5453 % 1) ** 2;
        o.position.set(a[0] + (b[0] - a[0]) * t, a[1] - .12 - size / 2, a[2] + (b[2] - a[2]) * t); o.scale.set(1, size, 1);
      });
      set.castShadow = false;
    }
  }
}

// Parapet crénelé sur les quatre côtés.
function buildMerlons(context, plan, block, group, shape, snow) {
  const wall = wallMaterial(context, block.wall.finish, block.wall.color), pbr = WALL_FINISHES[block.wall.finish].pbr;
  for (const [a, b] of shape.eaves) {
    const length = Math.hypot(b[0] - a[0], b[2] - a[2]), count = Math.max(2, Math.round(length / .9)), turn = Math.atan2(a[2] - b[2], b[0] - a[0]);
    const piece = (width, height, t, y, mat, geometry = photoBox(pbr, width, height, .24)) => {
      const item = mesh(group, geometry, mat, a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t);
      item.rotation.y = turn;
    };
    piece(length, .32, .5, a[1] + .14, wall);
    for (let i = 0; i < count; i++) {
      const t = (i + .5) / count, width = length / count * .56;
      piece(width, .42, t, a[1] + .5, wall);
      if (plan.snow > .05) piece(width, .08, t, a[1] + .74, snow, snowSlab(width, .24, .08, i + 2));
    }
  }
}

// Flèche, coupole ou bulbe posé sur la terrasse haute du volume.
function buildCurved(context, plan, block, root, snow, snowLevel = plan.snow) {
  const { type, finish, color } = block.roof, radius = curveRadius(block), rise = curveRise(block);
  const segments = type === 'spire' ? 8 : 40, base = block.height + .14;
  const points = (from = 0, grow = 0) => CURVES[type].filter(([, y]) => y >= from).map(([r, y]) => new THREE.Vector2(r * radius + (r ? grow : 0), y * rise + grow));
  const turn = type === 'spire' ? Math.PI / 8 : 0, wide = type === 'spire' ? 1 / Math.cos(Math.PI / 8) : 1;
  const surface = (line, mat) => {
    const geometry = new THREE.LatheGeometry(line, segments, turn), uv = geometry.attributes.uv, size = 1.2;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * radius * 6.3 / size * block.roof.textureScale, uv.getY(i) * (rise + radius) / size * block.roof.textureScale);
    const item = mesh(root, type === 'spire' ? geometry.toNonIndexed() : geometry, mat, 0, base, 0);
    if (type === 'spire') item.geometry.computeVertexNormals();
    item.scale.set(wide, 1, wide);
  };
  surface(points(), roofMaterial(context, finish, color));
  if (snowLevel > .05) {
    const cap = points({ spire: 1 - snowLevel * .45, dome: 1 - snowLevel * .3, onion: 1 - snowLevel * .4 }[type], .02 + snowLevel * .04);
    if (cap.length > 1) surface(cap, snow);
  }
  const gold = material('#c9a24a', { metalness: .85, roughness: .3 }), tip = base + rise * CURVES[type].at(-1)[1];
  mesh(root, new THREE.SphereGeometry(Math.min(.22, radius * .11), 16, 12), gold, 0, tip + .06, 0);
  mesh(root, new THREE.ConeGeometry(.04, Math.min(1, radius * .5), 8), gold, 0, tip + Math.min(.5, radius * .25) + .1, 0);
}

function buildChimney(context, plan, block, f, root, snow) {
  const x = f.x * block.width / 2, z = f.z * block.depth / 2, base = roofHeightAt(block, x, z);
  const brick = photoMaterial(context, 'brick'), stone = photoMaterial(context, 'stone');
  const top = base + f.height;
  mesh(root, photoBox('brick', f.width, f.height + .5, f.width), brick, x, top - (f.height + .5) / 2, z);
  mesh(root, photoBox('stone', f.width + .1, .09, f.width + .1), stone, x, top, z);
  if (plan.snow > .05) mesh(root, snowSlab(f.width + .06, f.width + .06, .09, 5), snow, x, top + .08, z);
  if (plan.decor.smoke && plan.lit) {
    const smoke = createChimneySmoke({ value: 0 }, { scale: .5, opacity: .26 });
    smoke.position.set(x, top + .15, z); smoke.userData.fx = true; root.add(smoke);
  }
}

function buildPorch(context, plan, block, f, root, snow) {
  const group = faceGroup(root, block, f.face), trim = dyedMaterial(context, 'timber', plan.trim);
  const roof = roofMaterial(context, block.roof.finish, block.roof.color);
  mesh(group, photoBox(ROOF_FINISHES[block.roof.finish].pbr, f.width, .09, f.depth), roof, f.x, f.y, f.depth / 2);
  for (const s of [-1, 1]) mesh(group, new THREE.BoxGeometry(.11, f.y, .11), trim, f.x + s * (f.width / 2 - .1), f.y / 2, f.depth - .1);
  rod(group, [f.x - f.width / 2, f.y - .1, f.depth - .1], [f.x + f.width / 2, f.y - .1, f.depth - .1], .08, .1, trim);
  if (plan.snow > .05) mesh(group, snowSlab(f.width + .05, f.depth + .04, .06 + plan.snow * .07, 3), snow, f.x, f.y + .1, f.depth / 2);
}

function buildBalcony(context, plan, block, f, root, children, snow) {
  const group = faceGroup(root, block, f.face), wood = dyedMaterial(context, 'timber', plan.trim);
  const half = f.width / 2, out = f.depth;
  mesh(group, photoBox('planks', f.width, .1, out), wood, f.x, f.y, out / 2);
  for (const s of [-1, 1]) rod(group, [f.x + s * (half - .2), f.y - .5, .02], [f.x + s * (half - .2), f.y - .08, out * .8], .09, .09, wood);
  const rail = buildRailing({ params: { points: [[f.x - half, f.y + .05, 0], [f.x - half, f.y + .05, out - .05], [f.x + half, f.y + .05, out - .05], [f.x + half, f.y + .05, 0]],
    height: .65, spacing: .16, color: plan.trim, texture: 'none', textureRepeat: 1, snow: plan.snow > .05 ? .04 : 0 } }, context);
  group.add(rail.object); children.push(rail);
  if (plan.decor.eaves) garland(group, plan, children, [[f.x - half, f.y + .68, out], [f.x + half, f.y + .68, out]], { colors: plan.decor.colors, greenery: true, sag: .18 });
}

// Lucarne : petit pignon sorti du pan, au quart de sa montée.
function buildDormer(context, plan, block, f, root, children, snow) {
  const rise = roofRise(block);
  if (rise < .5 || NO_DORMER.includes(block.roof.type)) return;
  const group = faceGroup(root, block, f.face);
  const span = f.face === 'front' || f.face === 'back' ? block.depth : block.width;
  const inset = span * .12, y = block.height + rise * .22, height = f.height, width = f.width, depth = span * .28;
  const wall = wallMaterial(context, block.wall.finish, block.wall.color), roof = roofMaterial(context, block.roof.finish, block.roof.color);
  const x = f.x, front = -inset;
  mesh(group, new THREE.BoxGeometry(width, height, depth), wall, x, y + height / 2, front - depth / 2);
  const peak = y + height + width * .38, e = y + height, over = width / 2 + .1;
  const gable = new THREE.Shape([new THREE.Vector2(-width / 2, e), new THREE.Vector2(width / 2, e), new THREE.Vector2(0, peak - .04)]);
  mesh(group, new THREE.ShapeGeometry(gable), wall, x, 0, front + .002);
  for (const s of [-1, 1]) slab(group, [[x + s * over, e - .06, front + .14], [x, peak + .03, front + .14], [x, peak + .03, front - depth], [x + s * over, e - .06, front - depth]],
    .07, [roof, roof], ROOF_FINISHES[block.roof.finish].pbr, { faceUp: true });
  if (plan.snow > .05) rod(group, [x, peak + .08, front + .14], [x, peak + .08, front - depth], .14, .08, snow);
  const window = buildWindowAt(context, plan, width * .62, height * .75, block);
  window.object.position.set(x, y + height * .14, front + .03); group.add(window.object); children.push(window);
}

function buildWindowAt(context, plan, width, height, block) {
  return buildWindow({ params: { style: 'classic', width, height, frameWidth: .045, frameColor: '#f2ead8', view: plan.lit ? 'warm' : 'dark', glow: 1.2 * plan.glow,
    frost: .4, curtains: 'none', curtainColor: '#8c1d26', shutters: false, shutterColor: '#2f5d46', sill: false, sillSnow: false, decor: 'none', variant: block.id.length * 5 } }, context);
}

// Bow-window : trois pans vitrés en saillie, entre un plancher et un petit toit.
function buildBow(context, plan, block, f, root, children, snow) {
  const group = faceGroup(root, block, f.face), trim = dyedMaterial(context, 'timber', plan.trim);
  const height = Math.min(f.height, block.height - f.y - .1), half = Math.min(f.width, faceWidth(block, f.face) - .1) / 2;
  const depth = f.depth, inner = Math.max(.2, half - depth * .8);
  const outline = [[f.x - half, 0], [f.x - inner, depth], [f.x + inner, depth], [f.x + half, 0]];
  for (let i = 1; i < outline.length; i++) {
    const [ax, az] = outline[i - 1], [bx, bz] = outline[i], length = Math.hypot(bx - ax, bz - az);
    const pane = buildGlazing({ params: { points: [[-length / 2, 0, 0], [-length / 2, height, 0], [length / 2, height, 0], [length / 2, 0, 0]],
      cols: Math.max(1, Math.round(length / .8)), rows: 1, frameWidth: .07, frameColor: plan.openings.find(o => o.block === block.id && o.kind !== 'garage')?.frame ?? '#f2ead8',
      view: plan.interior.open ? 'clear' : plan.lit ? 'warm' : 'dark', glow: 1.3 * plan.glow, glass: plan.interior.glass, tint: plan.interior.tint, glassLit: plan.lit,
      variant: i * 7, door: false, doorColor: '#3a2a20' } }, context);
    pane.object.position.set((ax + bx) / 2, f.y, (az + bz) / 2);
    pane.object.rotation.y = Math.atan2(az - bz, bx - ax);
    group.add(pane.object); children.push(pane);
  }
  const plate = (y, thickness, mat, pbr, grow) => slab(group, outline.map(([x, z]) => [x + Math.sign(x - f.x) * grow, y, z ? z + grow : -.02]).reverse(), thickness, [mat, mat], pbr, { faceUp: true });
  plate(f.y + .02, .08, trim, 'timber', .04);
  plate(f.y + height + .12, .12, roofMaterial(context, block.roof.finish, block.roof.color), ROOF_FINISHES[block.roof.finish].pbr, .08);
  if (plan.snow > .05) plate(f.y + height + .2, .08, snow, 'snow', .03);
  // Allège pleine sous le bow-window quand il ne descend pas jusqu'au sol.
  if (f.y > .05) {
    const wall = wallMaterial(context, block.wall.finish, block.wall.color);
    for (let i = 1; i < outline.length; i++) {
      const [ax, az] = outline[i - 1], [bx, bz] = outline[i];
      slab(group, [[ax, 0, az], [bx, 0, bz], [bx, f.y, bz], [ax, f.y, az]], .08, [wall, wall], WALL_FINISHES[block.wall.finish].pbr);
    }
  }
}

// Terrasse en bois devant une façade, garde-corps ouvert au milieu.
function buildTerrace(context, plan, block, f, root, children, snow) {
  const group = faceGroup(root, block, f.face), wood = dyedMaterial(context, 'timber', plan.trim);
  const half = f.width / 2, y = f.height, out = f.depth, gate = Math.min(.8, half * .5);
  mesh(group, photoBox('planks', f.width, y, out), wood, f.x, y / 2, out / 2);
  for (const [from, to] of [[[-half, 0], [-half, out]], [[-half, out], [-gate, out]], [[gate, out], [half, out]], [[half, out], [half, 0]]]) {
    const rail = buildRailing({ params: { points: [from, to].map(([x, z]) => [f.x + x, y, z]), height: .9, spacing: .18, color: plan.trim, texture: 'none', textureRepeat: 1, snow: plan.snow > .05 ? .04 : 0 } }, context);
    group.add(rail.object); children.push(rail);
  }
  if (plan.snow > .05) for (const s of [-1, 1]) mesh(group, snowSlab(half * .55, out * .5, .03 + plan.snow * .03, 3), snow, f.x + s * half * .66, y + .02, out * .68);
}

const FEATURES = { chimney: buildChimney, porch: buildPorch };

// Point d'une guirlande tracée sur une façade : plaqué au mur ou, plus haut que lui, couché sur le pan de toit.
function onHouse(block, face, [x, y]) {
  const half = faceWidth(block, face) / 2, at = Math.max(-half - .2, Math.min(half + .2, x));
  if (y <= topAt(block, face, at) + .05 || block.roof.type === 'flat') return [at, Math.min(y, topAt(block, face, at) + .2), .14];
  const front = face === 'front' || face === 'back', span = front ? block.depth : block.width;
  let z = .14, height = y;
  for (let inside = -block.roof.overhang; inside <= span / 2; inside += .05) {
    const wx = { front: at, back: -at, right: block.width / 2 - inside, left: -block.width / 2 + inside }[face];
    const wz = { front: block.depth / 2 - inside, back: -block.depth / 2 + inside, right: -at, left: at }[face];
    height = roofHeightAt(block, wx, wz); z = -inside + .06;
    if (height + .08 >= y) break;
  }
  return [at, Math.min(y, height + .12), z];
}

// Encadrements lumineux des fenêtres et des baies.
function frameGarlands(plan, block, root, children) {
  if (!plan.decor.frames) return;
  for (const raw of plan.openings) {
    if (raw.block !== block.id || plan.interior.removed.includes(raw.face) || (raw.kind !== 'window' && raw.kind !== 'bay')) continue;
    const o = fitOpening(raw, block), group = faceGroup(root, block, o.face), half = o.width / 2 + .09, top = o.y + o.height + .09;
    garland(group, plan, children, [[o.x - half, o.y - .05, .13], [o.x - half, top, .13], [o.x + half, top, .13], [o.x + half, o.y - .05, .13]],
      { colors: plan.decor.colors, sag: 0, density: 13, bulbSize: .42, halo: .22 });
  }
}

export function buildCustomHouse(spec, context = {}) {
  const plan = cleanPlan(spec.params.plan), root = new THREE.Group(), children = [];
  const snow = freshSnow(context);
  for (const [index, block] of plan.blocks.entries()) {
    const volume = new THREE.Group();
    volume.position.set(block.x, 0, block.z); volume.scale.set(1 - index * .004, 1, 1 - index * .004); root.add(volume);
    buildWalls(context, plan, block, volume, children);
    const { removed } = plan.interior, roofed = !removed.includes('roof');
    if (roofed) buildRoof(context, plan, block, volume, children, snow);
    frameGarlands(plan, block, volume, children);
    buildOrnaments(context, plan, block, volume);
    for (const f of plan.features) {
      // Ce qui tient à un mur ou au toit retiré part avec lui.
      if (f.block !== block.id || removed.includes(f.face) || (!roofed && (f.kind === 'dormer' || ROOF_MOUNTED.includes(f.kind)))) continue;
      if (f.kind === 'balcony') buildBalcony(context, plan, block, f, volume, children, snow);
      else if (f.kind === 'dormer') buildDormer(context, plan, block, f, volume, children, snow);
      else if (f.kind === 'bow') buildBow(context, plan, block, f, volume, children, snow);
      else if (f.kind === 'terrace') buildTerrace(context, plan, block, f, volume, children, snow);
      else if (EXTRA_BUILDERS[f.kind]) EXTRA_BUILDERS[f.kind](context, plan, block, f, volume, children, snow);
      else FEATURES[f.kind](context, plan, block, f, volume, snow);
    }
    for (const g of plan.garlands) {
      if (g.block !== block.id || removed.includes(g.face)) continue;
      const points = g.points.map(point => onHouse(block, g.face, point));
      garland(faceGroup(volume, block, g.face), plan, children, points, { colors: g.colors, sag: g.sag, greenery: g.greenery });
    }
    if (plan.decor.drifts && plan.snow > .05) {
      const { width: w, depth: d } = block, h = .08 + plan.snow * .14;
      // Entièrement dehors : « out » garde le bord de la congère (ondulation comprise) au pied du mur.
      const out = r => r * 1.18, has = face => !plan.interior.removed.includes(face);
      for (const s of [-1, 1]) {
        const rx = Math.max(.3, w * .22);
        if (has('front')) drift(volume, snow, rx, .4, h, s * w * .34, d / 2 + out(.4), s + 7);
        if (has(s > 0 ? 'right' : 'left')) drift(volume, snow, .4, d * .42, h * 1.2, s * (w / 2 + out(.4)), 0, s * 3 + 11);
      }
      if (has('back')) drift(volume, snow, w * .45, .4, h * 1.2, 0, -d / 2 - out(.4), 5);
    }
  }

  // Lueur devant l'entrée.
  if (plan.lit && plan.glow > 0) {
    const door = plan.openings.find(o => o.kind === 'door' && o.face === 'front') ?? plan.openings[0];
    const block = plan.blocks.find(b => b.id === door?.block) ?? plan.blocks[0];
    const light = new THREE.PointLight(0xffbd73, 3.2 * plan.glow, 7, 2);
    light.position.set(block.x + (door?.face === 'front' ? door.x : 0), 1.5, block.z + block.depth / 2 + 1.1);
    root.add(light);
  }
  // Les effets animés (fumée) restent à la racine : dans un volume, ils empêcheraient d'en fusionner les murs.
  const effects = [];
  root.traverse(node => { if (node.userData.fx && node.parent !== root) effects.push(node); });
  for (const node of effects) root.attach(node);
  // Une maison compte des centaines de pièces fixes : assemblées par matière, elles restent légères à afficher.
  mergeStaticMeshes(root);
  if (plan.snow > .05) root.add(createParticles('glint', surfacePoints(root, 70, child => child.material === snow), { color: 0xdfeaff, boost: 1.6, size: .07 }));

  const lamps = twinkle(root), particles = fxUpdater(root);
  // Les meubles viennent après la fusion des murs : chacun garde ses parties animées.
  const furnishings = plan.interior.open ? buildFurnishings(context, plan, root) : [];
  children.push(...furnishings);
  const dressed = furnishings.filter(item => item.apply);
  return {
    object: root,
    ...(dressed.length ? { apply: settings => dressed.forEach(item => item.apply(settings)) } : {}),
    animate(time, settings) {
      children.forEach((child, i) => child.animate?.(time + i * 3.7, settings));
      lamps(time, settings); particles(time);
    },
    dispose: () => disposeTree(root)
  };
}
