// Façades d'un volume : murs percés, soubassement, colombages, rondins et ouvertures.
// Chaque façade a son repère : x le long du mur (vu de dehors), y depuis le sol, z vers l'extérieur.
import * as THREE from 'three';
import { buildGlazing, buildWindow, windowOutline } from '../props-window.js';
import { cleanWindowOptions } from '../window-catalog.js';
import { buildFrontDoor } from '../props-outdoor.js';
import { dyedMaterial, worldUv } from '../pbr-assets.js';
import { material, mesh } from '../props-kit.js';
import { FACES, WALL_FINISHES, facadeTop, faceWidth, fitOpening, topAt } from './plan.js';
import { gaps, rod, slab, wallMaterial } from './build-kit.js';
import { WALL, buildRoom } from './interior.js';

export { WALL };

export function faceGroup(parent, block, face) {
  const group = new THREE.Group(), w = block.width / 2, d = block.depth / 2;
  const [x, z, turn] = { front: [0, d, 0], right: [w, 0, Math.PI / 2], back: [0, -d, Math.PI], left: [-w, 0, -Math.PI / 2] }[face];
  group.position.set(x, 0, z); group.rotation.y = turn; parent.add(group);
  return group;
}

const overlaps = (a, b) => Math.abs(a.x - b.x) < (a.width + b.width) / 2 && a.y < b.y + b.height && b.y < a.y + a.height;
const taken = (openings, y0, y1, margin = .06) => openings.filter(o => o.y < y1 && o.y + o.height > y0)
  .map(o => [o.x - o.width / 2 - margin, o.x + o.width / 2 + margin]);

export function holeOf(o) {
  if (o.kind === 'window' && !['classic', 'georgian', 'french'].includes(o.shape)) {
    const height = o.shape === 'round' ? o.width : o.height;
    return windowOutline(o.shape, o.width, height, .01).getPoints(20).slice(0, -1).map(p => [o.x + p.x, o.y + p.y, 0]);
  }
  const x0 = o.x - o.width / 2 + .01, x1 = o.x + o.width / 2 - .01, y0 = o.y + .01, y1 = o.y + o.height - .01;
  return [[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]];
}

export function buildFacade(context, plan, block, face, root, children, rooms) {
  const group = faceGroup(root, block, face);
  const side = face === 'left' || face === 'right';
  const half = faceWidth(block, face) / 2 - (side ? WALL : 0);
  const open = plan.interior.open;
  // Bow-windows : le mur est percé derrière, et les ouvertures qu'ils recouvrent disparaissent.
  const bows = plan.features.filter(f => f.kind === 'bow' && f.block === block.id && f.face === face)
    .map(f => ({ kind: 'bow', x: f.x, y: f.y, width: Math.min(f.width, faceWidth(block, face) - (side ? WALL * 2 : 0) - .1), height: Math.min(f.height, block.height - f.y - .1) }));
  const openings = plan.openings.filter(o => o.block === block.id && o.face === face).map(o => fitOpening(o, block)).filter(o => !bows.some(b => overlaps(o, b)))
    // Près d'un angle, l'ouverture est ramenée devant la pièce : la vitre ne donne jamais sur la tranche d'un mur.
    .map(o => open && side && o.kind !== 'door' && o.kind !== 'garage' ? { ...o, x: Math.max(-half + o.width / 2 + .03, Math.min(half - o.width / 2 - .03, o.x)), width: Math.min(o.width, half * 2 - .08) } : o);
  const finish = WALL_FINISHES[block.wall.finish];
  const wall = wallMaterial(context, block.wall.finish, block.wall.color);
  const trim = dyedMaterial(context, 'timber', plan.trim);

  // Paroi percée (les ouvertures qui en chevauchent une autre ne percent pas).
  const top = facadeTop(block, face).filter(([x]) => Math.abs(x) < half - .01);
  const outline = [[-half, 0, 0], [half, 0, 0], [half, topAt(block, face, half), 0],
    ...[...top].reverse().map(([x, y]) => [x, y, 0]), [-half, topAt(block, face, -half), 0]];
  const pierced = [];
  for (const o of openings) if ((o.kind === 'window' || o.kind === 'bay' || (open && o.kind === 'door' && o.open)) && (open || o.y > .03) && !pierced.some(p => overlaps(o, p))
    && Math.abs(o.x) + o.width / 2 < half - .02) pierced.push(o);
  if (open) pierced.push(...bows.filter(b => Math.abs(b.x) + b.width / 2 < half - .02));
  const holes = pierced.map(holeOf);
  slab(group, outline, WALL, [wall, wall], finish.pbr, { holes });
  if (open) rooms.push({ group, outline, holes });

  // Soubassement, interrompu devant les portes et les baies basses.
  const base = plan.base.height;
  if (base > 0) {
    const stone = wallMaterial(context, plan.base.finish, plan.base.color);
    const pbr = WALL_FINISHES[plan.base.finish].pbr, full = faceWidth(block, face) / 2 + (side ? 0 : .05);
    const cut = [...openings, ...bows];
    const levels = [...new Set([0, base, ...cut.map(o => o.y).filter(y => y > .03 && y < base)])].sort((a, b) => a - b);
    for (let i = 1; i < levels.length; i++) {
      for (const [a, b] of gaps(-full, full, taken(cut, levels[i - 1], levels[i]))) {
        slab(group, [[a, levels[i - 1], .05], [b, levels[i - 1], .05], [b, levels[i], .05], [a, levels[i], .05]], .07, [stone, stone], pbr);
      }
    }
    for (const [a, b] of gaps(-full, full, taken(cut, base - .02, base + .05))) rod(group, [a, base + .02, .05], [b, base + .02, .05], .05, .05, stone);
  }

  if (block.wall.finish === 'logs') {
    const radius = .09;
    for (let y = base + radius; y < block.height; y += radius * 1.85) {
      for (const [a, b] of gaps(-half - .12, half + .12, taken(openings, y - radius, y + radius, .03))) {
        const log = new THREE.CylinderGeometry(radius, radius, b - a, 10);
        mesh(group, worldUv(log, 'bark').rotateZ(Math.PI / 2), wall, (a + b) / 2, y, .01);
      }
    }
  } else if (block.wall.finish === 'timbered') {
    const beam = (a, b) => rod(group, [a[0], a[1], .02], [b[0], b[1], .02], .1, .04, trim);
    const level = block.height / block.floors;
    for (let floor = 0; floor <= block.floors; floor++) {
      const y = Math.max(base + .05, floor * level);
      for (const [a, b] of gaps(-half, half, taken(openings, y - .04, y + .04, 0))) beam([a, y], [b, y]);
    }
    const reach = o => o.kind === 'door' ? .42 : .11;
    const posts = [];
    for (const x of [-half + .06, half - .06, ...openings.flatMap(o => [o.x - o.width / 2 - reach(o), o.x + o.width / 2 + reach(o)])]) {
      const blocked = openings.some(o => Math.abs(x - o.x) < o.width / 2 + reach(o) - .02);
      if (Math.abs(x) < half && !blocked && !posts.some(p => Math.abs(p - x) < .3)) posts.push(x);
    }
    for (const x of posts) beam([x, base], [x, topAt(block, face, x) - .05]);
    if (openings.every(o => Math.abs(o.x) + o.width / 2 < half - .7)) for (const s of [-1, 1]) beam([s * (half - .1), base], [s * (half - .6), block.height]);
  }
  if (!['stone', 'ashlar', 'drystone', 'brick', 'logs'].includes(block.wall.finish)) {
    for (const s of [-1, 1]) rod(group, [s * (faceWidth(block, face) / 2 - .04), base, .015], [s * (faceWidth(block, face) / 2 - .04), topAt(block, face, s * half), .015], .09, .05, trim);
  }

  // Sous une gouttière, le débord du toit redescend devant la façade : la porte s'arrête plus bas.
  const eaves = !['flat', 'crenel', 'spire', 'dome', 'onion'].includes(block.roof.type) && (block.roof.axis === 'x') !== side;
  const drop = eaves ? Math.max(0, Math.min(.24, block.roof.overhang) * Math.tan(block.roof.pitch * Math.PI / 180) - .06) : 0;
  openings.forEach((o, index) => buildOpening(context, plan, o, group, children, index, topAt(block, face, o.x) - drop));
}

function place(group, item, x, y, z, children) {
  item.object.position.set(x, y, z);
  group.add(item.object);
  children.push(item);
}

function buildOpening(context, plan, o, group, children, index, ceiling) {
  const snowy = plan.snow > .05;
  if (o.kind === 'window') {
    const lit = plan.lit && o.lit;
    place(group, buildWindow({ params: {
      ...cleanWindowOptions(o), style: o.shape, width: o.width, height: o.height, frameWidth: o.frameWidth ?? .055, frameColor: o.frame, view: plan.interior.open ? 'clear' : lit ? 'warm' : 'dark',
      glass: plan.interior.glass, tint: plan.interior.tint, glassLit: lit,
      glow: 1.25 * plan.glow, frost: snowy ? (plan.interior.open ? .25 : .5) : 0, curtains: o.curtains ? 'velvet' : 'none', curtainColor: '#8c1d26',
      shutters: o.shutters, shutterColor: o.shutterColor, sill: o.sill, sillSnow: snowy, decor: o.decor,
      variant: (index * 7 + o.id.length * 3) % 40
    } }, context), o.x, o.y, .03, children);
  } else if (o.kind === 'bay' && o.opening !== 'fixed') {
    // Baie ouvrante : une grande fenêtre, avec ses vantaux et son quadrillage.
    const lit = plan.lit && o.lit;
    place(group, buildWindow({ params: {
      ...cleanWindowOptions(o), style: 'classic', division: o.cols > 1 || o.rows > 1 ? 'grid' : 'none',
      gridCols: o.opening === 'sliding' || o.opening === 'folding' ? 1 : o.cols, gridRows: o.rows,
      width: o.width, height: o.height, frameWidth: o.frameWidth, frameColor: o.frame, view: plan.interior.open ? 'clear' : lit ? 'warm' : 'dark',
      glass: plan.interior.glass, tint: plan.interior.tint, glassLit: lit, glow: 1.3 * plan.glow, frost: 0, curtains: 'none', curtainColor: '#8c1d26',
      shutters: false, shutterColor: '#2f5d46', sill: false, sillSnow: false, decor: 'none', variant: (index * 11) % 40
    } }, context), o.x, o.y, .03, children);
  } else if (o.kind === 'bay') {
    const item = buildGlazing({ params: { points: [[-o.width / 2, 0, 0], [-o.width / 2, o.height, 0], [o.width / 2, o.height, 0], [o.width / 2, 0, 0]],
      cols: o.cols, rows: o.rows, frameWidth: o.frameWidth ?? .065, frameColor: o.frame, material: o.material, glassType: o.glassType, tintColor: o.tintColor, view: plan.interior.open ? 'clear' : plan.lit && o.lit ? 'warm' : 'dark', glow: 1.3 * plan.glow,
      glass: plan.interior.glass, tint: plan.interior.tint, glassLit: plan.lit && o.lit,
      variant: (index * 11) % 40, door: false, doorColor: '#3a2a20' } }, context);
    place(group, item, o.x, o.y, .03, children);
  } else if (o.kind === 'door' && o.open && plan.interior.open) {
    openDoor(context, o, group);
  } else if (o.kind === 'door') {
    // L'encadrement et sa corniche dépassent le battant de 0,4 m : ils doivent rester sous le toit.
    const height = Math.max(1, Math.min(o.height - .26, ceiling - .45));
    const item = buildFrontDoor({ params: { width: o.width, height, color: o.color, frameColor: o.frame, wreath: o.wreath, garland: o.garland } }, context);
    // Murs trop bas, ou petite porte : toute la porte est réduite à la place disponible.
    const scale = Math.min(o.height < 1.6 ? o.height / 1.86 : 1, (ceiling - .03) / (height + .4));
    item.object.scale.setScalar(scale);
    place(group, item, o.x, 0, .09, children);
  } else {
    const wood = dyedMaterial(context, 'veneer', o.color), frame = material(o.frame, { roughness: .6 }), iron = material('#22262b', { metalness: .8, roughness: .4 });
    const planks = Math.max(3, Math.round(o.height / .28)), step = o.height / planks;
    for (let i = 0; i < planks; i++) mesh(group, new THREE.BoxGeometry(o.width, step - .012, .06), wood, o.x, (i + .5) * step, .03);
    for (const s of [-1, 1]) mesh(group, new THREE.BoxGeometry(.09, o.height + .08, .12), frame, o.x + s * (o.width / 2 + .045), (o.height + .08) / 2, .04);
    mesh(group, new THREE.BoxGeometry(o.width + .18, .1, .12), frame, o.x, o.height + .05, .04);
    for (const s of [-1, 1]) mesh(group, new THREE.BoxGeometry(.05, .12, .04), iron, o.x + s * .16, o.height * .45, .08);
  }
}

// Porte entrouverte : encadrement, et battant tourné vers l'intérieur autour de ses gonds.
function openDoor(context, o, group) {
  const wood = dyedMaterial(context, 'veneer', o.color), frame = material(o.frame, { roughness: .6 }), brass = material('#c9a24a', { metalness: .9, roughness: .25 });
  for (const s of [-1, 1]) mesh(group, new THREE.BoxGeometry(.09, o.height + .08, .26), frame, o.x + s * (o.width / 2 + .045), (o.height + .08) / 2, -.07);
  mesh(group, new THREE.BoxGeometry(o.width + .18, .1, .26), frame, o.x, o.height + .05, -.07);
  const hinge = new THREE.Group();
  hinge.position.set(o.x - o.width / 2 + .02, 0, -WALL); hinge.rotation.y = 1.35; group.add(hinge);
  mesh(hinge, new THREE.BoxGeometry(o.width - .05, o.height - .04, .05), wood, (o.width - .05) / 2, (o.height - .04) / 2 + .02, 0);
  mesh(hinge, new THREE.SphereGeometry(.03, 14, 10), brass, o.width - .16, o.height * .47, .05);
}

export function buildWalls(context, plan, block, root, children) {
  const rooms = [];
  const { removed } = plan.interior;
  FACES.filter(face => !removed.includes(face)).forEach(face => buildFacade(context, plan, block, face, root, children, rooms));
  if (!plan.interior.open) return;
  const openRoof = removed.includes('roof') || plan.openings.some(o => o.block === block.id && o.kind !== 'door' && o.y + o.height > block.height + .05);
  buildRoom(context, plan, block, root, rooms, openRoof);
}
