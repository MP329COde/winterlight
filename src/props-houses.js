// Maisons du village : neuf architectures aux murs et toitures photographiques, neige en relief,
// stalactites, cheminée, porte et fenêtres éclairées.
import * as THREE from 'three';
import { bump, disposeTree, glowMaterial, instances, material, mesh } from './props-kit.js';
import { photoBox, dyedMaterial, photoMaterial, snowSlab, worldUv } from './pbr-assets.js';
import { buildWindow } from './props-window.js';
import { createParticles, flickerLevel, fxUpdater, instancePoints, surfacePoints, twinkle } from './motion-fx.js';
import { createChimneySmoke } from './life-common.js';
import { furnish } from './house/interior-plan.js';
import { buildFurnishings, buildRoom, WALL } from './house/interior.js';
import { faceGroup, holeOf } from './house/build-walls.js';
import { gaps, slab } from './house/build-kit.js';
import { beam as plank, bow, drift, freshSnow, pine, satin, snowCap, wreathCurve } from './outdoor-kit.js';

// walls : [matière, teinté par wallColor] ; roof : matière ; window : forme des fenêtres.
export const ARCHITECTURES = {
  cottage: { walls: ['render', true], roof: 'slate', window: 'classic', rise: .42, over: .22, shutters: true },
  colombage: { walls: ['render', true], roof: 'tile', window: 'georgian', rise: .58, over: .24, beams: true },
  brick: { walls: ['brick'], roof: 'slate', window: 'georgian', rise: .38, over: .18, lintels: true },
  stone: { walls: ['stone'], roof: 'tile', window: 'classic', rise: .4, over: .2, shutters: true, lintels: true },
  chalet: { walls: ['planks'], base: 'stone', roof: 'slate', window: 'classic', rise: .3, over: .6, balcony: true, shutters: true },
  cabin: { walls: ['bark'], roof: 'planks', window: 'classic', rise: .36, over: .35, logs: true },
  manor: { walls: ['brick'], base: 'stone', roof: 'slate', window: 'arched', rise: .34, over: .2, lintels: true, dormers: true, porch: true },
  shop: { walls: ['paint', true], roof: 'tile', window: 'georgian', rise: .36, over: .2, awning: true },
  chapel: { walls: ['stone'], roof: 'slate', window: 'gothic', rise: .62, over: .16, steeple: true }
};

const windowParams = {
  width: .55, height: .75, frameWidth: .05, frameColor: '#e9e2cf', glow: 1.3, frost: .7, curtains: 'none',
  curtainColor: '#8c1d26', shutterColor: '#2f5d46', sill: true, sillSnow: true, decor: 'none'
};

// Ameublement sobre d'une maison de village : salon en bas, chambre à l'étage.
function villageFurniture(p, room) {
  if (p.architecture === 'chapel') return [];
  return furnish([{ ...room, floors: Math.min(2, room.floors) }]).filter(item => item.type !== 'present');
}

export function buildHouse(spec, context = {}) {
  const p = spec.params, style = ARCHITECTURES[p.architecture] ?? ARCHITECTURES.cottage;
  const group = new THREE.Group(), children = [];
  const w = p.width, d = p.depth, h = p.stories * 1.35 + .2, rise = w * style.rise, over = style.over;
  const [wallName, tinted] = style.walls;
  const wall = photoMaterial(context, wallName, { tint: tinted ? p.wallColor : p.tint });
  const roof = photoMaterial(context, style.roof, { tint: p.roofColor });
  const timber = photoMaterial(context, 'timber', { tint: '#8a6a52' });
  const stone = photoMaterial(context, 'stone');
  const snow = freshSnow(context);
  const front = d / 2 + (style.logs ? .075 : .02);
  // Le soubassement de pierre déborde du mur : portes et fenêtres du rez-de-chaussée s'y posent en avant.
  const sill = style.base ? .06 : 0, entry = front + sill + .03;
  const block = (mat, name, sx, sy, sz, x, y, z = 0) => mesh(group, photoBox(name, sx, sy, sz), mat, x, y, z);
  // Maison ouverte : murs creux, percés là où sont les fenêtres ; la pièce se voit à travers les vitres.
  const open = p.interior !== false;
  const room = { id: 'v1', x: 0, z: 0, width: w - .02, depth: d - .02, height: h, floors: p.stories, ground: .26 };
  const holes = { front: [], right: [], back: [], left: [] };

  if (style.logs) {
    // Rondins empilés, bouts dépassant aux angles.
    const radius = .105, rows = Math.ceil(h / (radius * 1.8));
    const log = length => worldUv(new THREE.CylinderGeometry(radius, radius, length, 14), 'bark').rotateZ(Math.PI / 2);
    if (!open) block(wall, 'bark', w - .12, h, d - .12, 0, h / 2);
  } else if (!open) block(wall, wallName, w, h, d, 0, h / 2);
  if (style.base && !open) block(stone, 'stone', w + .12, 1.35, d + .12, 0, .675);
  else block(stone, 'stone', w + .1, .24, d + .1, 0, .12);

  // Les murs creux sont montés une fois toutes les fenêtres connues (voir plus bas).
  // Volume creux sur les combles (lucarne, clocher) : façade percée, côtés, et fond éclairé.
  const hollow = (x, y0, y1, width, z0, z1, win) => {
    const half = width / 2, depth = z1 - z0;
    const hole = holeOf({ kind: 'window', shape: win.shape, x, y: win.y, width: win.width, height: win.height }).map(([a, b]) => [a, b, z1]);
    slab(group, [[x - half, y0, z1], [x + half, y0, z1], [x + half, y1, z1], [x - half, y1, z1]], .06, [wall, wall], wallName, { holes: [hole] });
    for (const side of [-1, 1]) block(wall, wallName, .06, y1 - y0, depth - .06, x + side * (half - .03), (y0 + y1) / 2, (z0 + z1) / 2 - .03);
    block(wall, wallName, width, .05, depth - .06, x, y1 - .025, (z0 + z1) / 2 - .03);
    mesh(group, new THREE.PlaneGeometry(width - .12, y1 - y0 - .06), glowMaterial('#a9764a', p.lit ? .7 : .05), x, (y0 + y1) / 2, z0 + .02);
  };
  const shell = () => {
    const rooms = [];
    for (const face of ['front', 'right', 'back', 'left']) {
      const side = face === 'left' || face === 'right', half = side ? d / 2 - WALL : w / 2;
      const wallGroup = faceGroup(group, { width: w, depth: d }, face);
      const outline = [[-half, 0, 0], [half, 0, 0], [half, h, 0], [-half, h, 0]];
      const pierced = holes[face].map(o => o.hole);
      slab(wallGroup, outline, WALL, [wall, wall], wallName, { holes: pierced });
      rooms.push({ group: wallGroup, outline, holes: pierced });
      if (style.base) {
        const reach = side ? d / 2 : w / 2 + .06, low = holes[face].filter(o => o.y < 1.35);
        const cut = [[-reach, .2, .06], [reach, .2, .06], [reach, 1.35, .06], [-reach, 1.35, .06]];
        slab(wallGroup, cut, .06, [stone, stone], 'stone', { holes: low.map(o => holeOf({ ...o, height: Math.min(o.height, 1.33 - o.y) }).map(([x, y]) => [x, y, .06])) });
      }
      if (style.logs) {
        const radius = .105;
        for (let i = 0; i < Math.ceil(h / (radius * 1.8)); i++) {
          const y = radius + i * radius * 1.8 + (side ? radius * .9 : 0);
          const taken = holes[face].filter(o => o.y < y + radius && o.y + o.height > y - radius).map(o => [o.x - o.width / 2 - .06, o.x + o.width / 2 + .06]);
          const reach = (side ? d : w) / 2 + .15;
          for (const [a, b] of gaps(-reach, reach, taken)) {
            mesh(wallGroup, worldUv(new THREE.CylinderGeometry(radius, radius, b - a, 12), 'bark').rotateZ(Math.PI / 2), wall, (a + b) / 2, y, -.03);
          }
        }
      }
    }
    const plan = { lit: p.lit, glow: 1, shine: .85, interior: { wall: p.architecture === 'chalet' ? '#b98a5c' : '#efe0c4', lining: p.architecture === 'chalet' ? 'planks' : 'plaster', light: '#ffbd73', floor: 'oak', items: p.furnished === false ? [] : villageFurniture(p, room) }, blocks: [room] };
    buildRoom(context, plan, room, group, rooms, true);
    return plan;
  };

  // Pignons et toit.
  const gable = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, rise)]);
  if (!open) mesh(group, worldUv(new THREE.ExtrudeGeometry(gable, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2), wallName), wall, 0, h);
  else {
    const size = Math.min(.5, rise * .4);
    const attic = holeOf({ kind: 'window', shape: 'round', x: 0, y: h + rise * .18, width: size, height: size });
    for (const [z, pierced] of [[d / 2, [attic]], [-d / 2 + .12, []]]) slab(group, [[-w / 2, h, z], [w / 2, h, z], [0, h + rise, z]], .12, [wall, wall], wallName, { holes: pierced });
  }
  const slope = Math.atan2(rise, w / 2), length = Math.hypot(w / 2, rise) + over;
  const ice = new THREE.MeshPhysicalMaterial({ color: 0xdcecff, roughness: .06, metalness: .15, clearcoat: 1, transparent: true, opacity: .75 });
  for (const side of [-1, 1]) {
    const panel = new THREE.Group();
    panel.position.set(0, h + rise, 0); panel.rotation.z = -side * slope; group.add(panel);
    mesh(panel, photoBox(style.roof, length, .09, d + over * 2), roof, side * length / 2, .03, 0);
    plank(panel, timber, .07, .15, d + over * 2 + .03, side * (length - .03), 0, 0, { bevel: .012 });
    // Planches de rive sur les deux pignons et bouts de chevrons sous l'avancée.
    for (const end of [-1, 1]) plank(panel, timber, length, .15, .045, side * length / 2, -.015, end * (d / 2 + over + .01), { bevel: .01 });
    for (let i = 0; i <= Math.round(d / .45); i++) plank(panel, timber, over + .1, .075, .06, side * (length - over / 2 - .06), -.055, (i / Math.round(d / .45) - .5) * (d - .1), { bevel: .008 });
    if (p.snow) {
      mesh(panel, snowSlab(length - .12, d + over * 2 + .05, .13, side + 2), snow, side * (length - .12) / 2, .13, 0);
      instances(panel, new THREE.ConeGeometry(.02, 1, 6).rotateX(Math.PI), ice, 46, (i, o) => {
        const size = .04 + .2 * bump(i, 4 + side) ** 2;
        o.position.set(side * (length + .02), -.02 - size / 2, (i / 45 - .5) * (d + over * 1.9)); o.scale.set(1, size, 1);
      });
    }
  }
  if (p.snow) mesh(group, new THREE.CapsuleGeometry(.1, d + over * 2 - .2, 8, 16).rotateX(Math.PI / 2), snow, 0, h + rise + .14);

  // Cheminée maçonnée.
  const chimneyTop = h + rise * .75 + .5;
  block(photoMaterial(context, 'brick'), 'brick', .32, .95, .32, w * .26, chimneyTop - .47, -d * .18);
  block(stone, 'stone', .4, .07, .4, w * .26, chimneyTop, -d * .18);
  if (p.snow) mesh(group, snowSlab(.38, .38, .09, 5), snow, w * .26, chimneyTop + .07, -d * .18);

  if (style.beams) {
    const beam = (length, x, y, angle = 0) => plank(group, timber, length, .085 + .02 * bump(x, y), .055, x, y, front, { bevel: .01 }).rotateZ(angle);
    for (let floor = 0; floor <= p.stories; floor++) beam(w + .02, 0, .26 + floor * (h - .3) / p.stories);
    for (const x of [-w / 2 + .05, -.42, .42, w / 2 - .05]) beam(h - .2, x, h / 2 + .1, Math.PI / 2);
    for (const side of [-1, 1]) {
      beam(length - over, side * w / 4, h + rise / 2, -side * slope);
      beam((h - .3) / p.stories, side * (w / 2 - .22), h - (h - .3) / p.stories / 2, side * 1.15);
    }
    beam(rise, 0, h + rise / 2, Math.PI / 2);
  }

  let windowCount = 0;
  const addWindow = (x, y, z, rotation, params = {}) => {
    // Intérieur différent d'une fenêtre à l'autre, quelques pièces éteintes.
    const variant = Math.floor(bump(++windowCount, p.width + p.architecture.length) * 40);
    if (variant % 9 === 4 && !params.decor) params = { ...params, view: 'dark' };
    params = { variant, glow: .85 + .65 * bump(windowCount, 17), ...params };
    if (open && y < h) {
      // Fenêtre sur la pièce : vitre claire et mur percé à cet endroit.
      const face = rotation ? (rotation > 0 ? 'right' : 'left') : 'front';
      const o = { kind: 'window', shape: params.style ?? style.window, x: rotation ? 0 : x, y, width: params.width ?? windowParams.width, height: params.height ?? windowParams.height };
      o.hole = holeOf(o);
      holes[face].push(o);
    }
    if (open) params = { ...params, frost: .2, view: 'clear', glass: p.glassColor, tint: p.glassTint, glassLit: p.lit };
    const item = buildWindow({ params: { ...windowParams, style: style.window, view: p.lit ? 'warm' : 'dark', shutters: false, ...params } }, context);
    item.object.position.set(x, y, z); item.object.rotation.y = rotation; group.add(item.object); children.push(item);
    if (style.lintels && !params.noLintel) {
      const opening = params.width ?? windowParams.width;
      block(stone, 'stone', opening + .18, .1, .1, x, y + (params.height ?? windowParams.height) + .11, z).rotation.y = rotation;
    }
  };

  // Porte à panneaux dans son encadrement, couronne de pin nouée de satin.
  const door = dyedMaterial(context, 'veneer', p.doorColor, { roughness: .8 });
  const doorHeight = style.steeple ? 1.25 : 1.02, brass = material('#d8b25a', { metalness: .9, roughness: .25 });
  plank(group, door, .62, doorHeight, .05, 0, .2 + doorHeight / 2, entry - .01, { name: 'varnish', bevel: .006 });
  for (const side of [-1, 1]) for (const [y, k] of [[.24, .34], [.7, .46]]) {
    plank(group, door, .2, doorHeight * k, .03, side * .135, .2 + doorHeight * y, entry + .012, { name: 'varnish', bevel: .013 });
  }
  for (const side of [-1, 1]) plank(group, timber, .085, doorHeight + .04, .13, side * .352, .2 + doorHeight / 2, entry - .01, { bevel: .01 });
  plank(group, timber, .86, .1, .15, 0, .25 + doorHeight, entry - .005, { bevel: .012 });
  block(stone, 'stone', .95, .1, .4, 0, .05, entry + .16); block(stone, 'stone', .8, .1, .2, 0, .15, entry + .07);
  pine(group, wreathCurve(.115, 0, .2 + doorHeight * .72, entry + .045), .062, { density: 5, seed: 3, snow: p.snow ? .25 : 0 });
  bow(group, satin('#b3121c'), .062, 0, .2 + doorHeight * .72 - .115, entry + .085);
  mesh(group, new THREE.SphereGeometry(.024, 16, 12), brass, .25, .2 + doorHeight * .46, entry + .035);
  mesh(group, new THREE.CylinderGeometry(.03, .03, .008, 16).rotateX(Math.PI / 2), brass, .25, .2 + doorHeight * .46, entry + .018);
  if (p.snow) snowCap(group, snow, .3, .22, .035, -.33, .1, entry + .24, 5);
  // Applique à côté de la porte.
  const sconce = mesh(group, new THREE.BoxGeometry(.1, .16, .1), glowMaterial('#ffc878', p.lit ? 2.6 : 0), .5, 1.12, entry + .07);
  mesh(group, new THREE.ConeGeometry(.1, .08, 4), material('#20252a', { metalness: .7, roughness: .4 }), .5, 1.24, entry + .07);

  const columns = Math.max(1, Math.floor((w / 2 - .45) / .95)), span = (w / 2 - .45) / columns;
  for (let floor = 0; floor < p.stories; floor++) {
    if (floor === 0 && style.awning) {
      for (const side of [-1, 1]) addWindow(side * (w / 4 + .16), .42, front + sill + .02, 0, { width: w / 2 - .62, height: .85, decor: 'lights' });
      continue;
    }
    for (let i = 1; i <= columns; i++) for (const side of [-1, 1]) {
      addWindow(side * (.45 + (i - .5) * span), .55 + floor * 1.35, front + (floor ? 0 : sill) + .02, 0,
        { width: Math.min(.6, span * .6), shutters: !!style.shutters && columns === 1, decor: !floor && i === 1 && side < 0 ? 'candles' : 'none' });
    }
    if (floor) addWindow(0, .55 + floor * 1.35, front + .02, 0, { width: .4 });
  }
  for (const side of [-1, 1]) for (let floor = 0; floor < p.stories; floor++) {
    addWindow(side * (w / 2 + (style.logs ? .1 : .04) + (floor ? 0 : sill)), .55 + floor * 1.35, 0, side * Math.PI / 2, {});
  }
  addWindow(0, h + rise * .18, front + .02, 0, { style: 'round', width: Math.min(.5, rise * .4), sill: false, noLintel: true });

  if (style.balcony && p.stories > 1) {
    const y = 1.45;
    block(timber, 'planks', w + .5, .09, .5, 0, y, front + .22);
    block(timber, 'planks', w + .5, .07, .08, 0, y + .5, front + .45);
    instances(group, photoBox('planks', .09, .46, .04), timber, Math.floor(w / .18) + 1, (i, o) => o.position.set(-w / 2 - .18 + i * .18 * (w + .36) / (Math.floor(w / .18) * .18), y + .26, front + .45));
    if (p.snow) mesh(group, snowSlab(w + .5, .12, .07, 9), snow, 0, y + .57, front + .45);
  }
  if (style.porch) {
    for (const side of [-1, 1]) mesh(group, new THREE.LatheGeometry([[0, 0], [.12, 0], [.12, .06], [.095, .09], [.1, .13], [.078, .17], [.082, .6], [.066, 1.5], [.085, 1.54], [.085, 1.58], [.11, 1.62], [.11, 1.66], [0, 1.66]].map(([a, b]) => new THREE.Vector2(a, b)), 28), material('#ece6d6', { roughness: .5 }), side * .6, 0, front + .46);
    block(wall, wallName, 1.45, .14, .62, 0, 1.72, front + .28);
    if (p.snow) mesh(group, snowSlab(1.5, .66, .1, 3), snow, 0, 1.85, front + .28);
  }
  if (style.dormers) for (const side of [-1, 1]) {
    const x = side * w * .25, y = h + rise * .28;
    if (!open) block(wall, wallName, .5, .46, .6, x, y + .14, d / 2 - .26);
    else hollow(x, y - .09, y + .39, .5, d / 2 - .56, d / 2 + .04, { shape: 'arched', y, width: .3, height: .36 });
    addWindow(x, y, d / 2 + .06, 0, { style: 'arched', width: .3, height: .36, sill: false, noLintel: true });
    mesh(group, photoBox(style.roof, .62, .07, .7), roof, x, y + .42, d / 2 - .24);
    if (p.snow) mesh(group, snowSlab(.62, .7, .09, side), snow, x, y + .5, d / 2 - .24);
  }
  if (style.awning) {
    const stripes = 14, width = w - .1;
    for (let i = 0; i < stripes; i++) {
      const part = mesh(group, new THREE.BoxGeometry(width / stripes, .035, .55), material(i % 2 ? '#f2ead8' : p.doorColor, { roughness: .9 }),
        -width / 2 + (i + .5) * width / stripes, 1.42, front + .26);
      part.rotation.x = .38;
    }
    block(timber, 'planks', w * .6, .26, .06, 0, 1.72, front + .02);
    instances(group, new THREE.SphereGeometry(.022, 10, 8), glowMaterial('#ffc27b', 3.5), 16, (i, o) => o.position.set((i / 15 - .5) * w * .56, 1.87, front + .07));
  }
  if (style.steeple) {
    const tower = w * .34, top = h + rise + .9;
    if (!open) block(wall, wallName, tower, top - h, tower, 0, (top + h) / 2, d / 2 - tower / 2 - .03);
    else hollow(0, h, top, tower, d / 2 - tower - .03, d / 2 - .03, { shape: style.window, y: top - .7, width: tower * .45, height: .55 });
    addWindow(0, top - .7, d / 2 - .01, 0, { width: tower * .45, height: .55, sill: false, noLintel: true });
    const spire = mesh(group, new THREE.ConeGeometry(tower * .82, 1.35, 4), roof, 0, top + .67, d / 2 - tower / 2 - .03);
    spire.rotation.y = Math.PI / 4;
    const gold = material('#d8b25a', { metalness: .95, roughness: .2 });
    mesh(group, new THREE.BoxGeometry(.04, .4, .04), gold, 0, top + 1.52, d / 2 - tower / 2 - .03);
    mesh(group, new THREE.BoxGeometry(.24, .04, .04), gold, 0, top + 1.6, d / 2 - tower / 2 - .03);
  }
  // Congères au pied des murs.
  if (p.snow) {
    for (const side of [-1, 1]) {
      const width = (w / 2 - .5) / 2;
      drift(group, snow, Math.max(.35, width + .3), .55, .15, side * (w / 2 + .1 - width), front + .06, side + 7);
      drift(group, snow, .6, d * .62, .2, side * (w / 2 + .1), -.05, side * 3 + 11);
    }
    drift(group, snow, w * .6, .55, .2, 0, -d / 2 - .08, 5);
  }

  if (open) {
    const plan = shell();
    children.push(...buildFurnishings(context, plan, group, { lamps: !!p.detail, sketch: !p.detail }));
  }
  // Vie de la maison : fumée, applique vacillante, ampoules de l'auvent et givre sur la neige.
  if (p.lit) {
    const smoke = createChimneySmoke({ value: 0 }, { scale: .55, opacity: .28 });
    smoke.position.set(w * .26, chimneyTop + .12, -d * .18); smoke.userData.fx = true; group.add(smoke);
    group.add(createParticles('halo', [[.5, 1.12, entry + .15]], { color: 0xffc070, size: .6, opacity: .3 }));
    const awning = group.children.filter(child => child.isInstancedMesh && child.material.userData.bulb)
      .flatMap(bulbs => instancePoints(bulbs, 1, [0, 0, .02]));
    if (awning.length) group.add(createParticles('halo', awning, { color: 0xffb060, size: .15, opacity: .25 }));
  }
  const depth = p.snowDepth ?? 1;
  if (depth !== 1) group.traverse(node => { if (node.isMesh && node.material === snow) node.scale.y *= depth; });
  if (p.snow) group.add(createParticles('glint', surfacePoints(group, 90, child => child.material === snow),
    { color: 0xdfeaff, boost: 1.8, size: .07 }));
  const lamps = twinkle(group), particles = fxUpdater(group);
  return {
    object: group,
    animate(time, settings) {
      children.forEach((child, i) => child.animate?.(time + i * 3.7, settings));
      lamps(time, settings); particles(time);
      if (p.lit) sconce.material.emissiveIntensity = 2.6 * flickerLevel(time, w);
    },
    dispose: () => disposeTree(group)
  };
}
