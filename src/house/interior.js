// Intérieur construit de la maison sur mesure : doublage des murs, planchers, plafond, éclairage et meubles.
// La coque (buildRoom) est fusionnée avec les façades ; les meubles (buildFurnishings) sont ajoutés ensuite.
import * as THREE from 'three';
import { mesh } from '../props-kit.js';
import { dyedMaterial, photoMaterial } from '../pbr-assets.js';
import { createDecoratedTree, treeDetail } from '../christmas-tree.js';
import { buildFurniture } from '../props-furniture.js';
import { buildTabletop } from '../props-tabletop.js';
import { buildToy } from '../props-toys.js';
import { buildPresent } from '../props-presents.js';
import { buildFixture } from '../props-fixtures.js';
import { buildNutcracker, buildStocking, buildWreath } from '../props-festive.js';
import { buildYardDecor } from '../props-yard-toys.js';
import { buildLightDecor } from '../props-lights.js';
import { ELEMENT_TYPES } from '../scene-data.js';
import { mergeElement } from '../element-merge.js';
import { slab } from './build-kit.js';
import { FLOOR_FINISHES } from './interior-plan.js';
import { lifeScale } from './life-scale.js';

export const WALL = .18;
const MAX_ROOM_LIGHTS = 4, MAX_ITEM_LIGHTS = 4;
const BUILDERS = { furniture: buildFurniture, tabletop: buildTabletop, toy: buildToy, present: buildPresent, fixture: buildFixture,
  nutcracker: buildNutcracker, stocking: buildStocking, wreath: buildWreath, yarddecor: buildYardDecor, lightdecor: buildLightDecor };

export const floorLevel = (block, floor) => floor ? floor * block.height / block.floors : block.ground ?? .035;

// Peinture intérieure : une lueur propre, pour que la pièce reste chaude vue de dehors, de nuit.
// Murs : la matière photographiée (enduit, ou lambris) teintée à la couleur choisie, jamais un aplat.
function paint(context, kind, color, light, lit, shine = .16) {
  const mat = dyedMaterial(context, kind, color, { normal: 1.4 });
  mat.roughness = .92;
  if (lit) { mat.emissive.copy(mat.color).multiply(new THREE.Color(light)); mat.emissiveMap = mat.map; mat.emissiveIntensity = shine; }
  return mat;
}

// Escalier droit contre le mur de droite, du fond vers le devant ; rien dans les maisons trop petites.
export function stairs(block) {
  const w = block.width / 2 - WALL, d = block.depth / 2 - WALL;
  if (block.floors < 2 || w < 1.8 || d < 1.6) return null;
  const length = Math.min(d * 2 - .9, block.height / block.floors * 1.15);
  return { x0: w - .95, x1: w - .02, z0: -d + .02, z1: -d + .02 + length };
}

function flight(context, root, well, y0, y1, mat, pbr) {
  const count = Math.max(8, Math.round((y1 - y0) / .19)), run = (well.z1 - well.z0) / count, rise = (y1 - y0) / count;
  const x = (well.x0 + well.x1) / 2, width = well.x1 - well.x0, wood = dyedMaterial(context, 'timber', '#5a3a26');
  // On monte vers le fond : la dernière marche touche le mur arrière.
  for (let i = 0; i < count; i++) {
    const z = well.z1 - (i + .5) * run;
    mesh(root, new THREE.BoxGeometry(width, .06, run + .03), mat, x, y0 + (i + 1) * rise - .03, z);
    mesh(root, new THREE.BoxGeometry(width, rise, .03), wood, x, y0 + (i + .5) * rise, z + run / 2);
    if (i % 3 === 0) mesh(root, new THREE.BoxGeometry(.04, .9, .04), wood, well.x0 + .03, y0 + (i + 1) * rise + .45, z);
  }
  const length = Math.hypot(well.z1 - well.z0, y1 - y0);
  const rail = mesh(root, new THREE.BoxGeometry(.06, .07, length), wood, well.x0 + .03, (y0 + y1) / 2 + .95, (well.z0 + well.z1) / 2);
  rail.rotation.x = Math.atan2(y1 - y0, well.z1 - well.z0);
}

// Nombre de pièces côte à côte : une pièce fait au moins 1,8 m de large.
export const cells = (plan, block) => 1 + Math.min(plan.interior.partitions ?? 0, Math.max(0, Math.floor((block.width - WALL * 2) / 1.8) - 1));

// Cloison percée d'un passage, près du devant de la maison.
function partition(root, x, y0, y1, d, mat, lining) {
  const door = Math.min(.8, d), top = Math.min(y0 + 1.25, y1 - .12), at = d * .3;
  const hole = [[x, y0 + .01, at - door / 2], [x, y0 + .01, at + door / 2], [x, top, at + door / 2], [x, top, at - door / 2]];
  slab(root, [[x, y0, -d], [x, y0, d], [x, y1, d], [x, y1, -d]], .05, [mat, mat], lining, { holes: [hole] });
}

// faces : pour chaque façade, son repère, le contour intérieur du mur et les trous (ouvertures).
export function buildRoom(context, plan, block, root, faces, openRoof) {
  const interior = plan.interior, lit = plan.lit;
  // Peinture lisse par défaut : le plâtre photographié est écaillé et donne l'air d'une ruine.
  const lining = interior.lining ?? 'enamel';
  const wall = paint(context, lining, interior.wall, interior.light, lit, plan.shine);
  for (const { group, outline, holes } of faces) {
    const half = Math.max(...outline.map(([x]) => x)), side = Math.abs(group.rotation.y) === Math.PI / 2;
    const inner = side ? half : half - WALL, fit = x => Math.max(-inner, Math.min(inner, x));
    slab(group, outline.map(([x, y]) => [fit(x), y, -WALL]), .012, [wall, wall], lining, { holes });
  }
  const finish = FLOOR_FINISHES[interior.floor];
  const floor = finish.dyed ? dyedMaterial(context, finish.pbr, finish.color) : photoMaterial(context, finish.pbr, { tint: finish.color });
  const w = block.width / 2 - WALL, d = block.depth / 2 - WALL;
  const level = (y, thickness, mat, pbr) => slab(root, [[-w, y, -d], [-w, y, d], [w, y, d], [w, y, -d]], thickness, [mat, mat], pbr, { faceUp: true });
  const levels = interior.removed?.includes('floors') ? 1 : block.floors, well = levels > 1 ? stairs(block) : null;
  for (let i = 0; i < levels; i++) {
    const y = floorLevel(block, i);
    // Plancher d'étage : ouvert au-dessus de l'escalier, et plâtré par-dessous.
    const hole = y0 => well && i ? [[[well.x0, y0, well.z0], [well.x0, y0, well.z1], [well.x1, y0, well.z1], [well.x1, y0, well.z0]]] : [];
    slab(root, [[-w, y, -d], [-w, y, d], [w, y, d], [w, y, -d]], .06, [floor, floor], finish.pbr, { faceUp: true, holes: hole(y) });
    if (i) slab(root, [[-w, y - .07, -d], [-w, y - .07, d], [w, y - .07, d], [w, y - .07, -d]], .012, [wall, wall], lining, { faceUp: true, holes: hole(y - .07) });
    if (i < levels - 1 && well) flight(context, root, well, y, floorLevel(block, i + 1), floor, finish.pbr);
  }
  const count = interior.removed?.includes('partitions') ? 1 : cells(plan, block);
  for (let i = 1; i < count; i++) {
    const x = -w + (w * 2) * i / count;
    for (let floor = 0; floor < block.floors; floor++) partition(root, x, floorLevel(block, floor), (floor + 1) * block.height / block.floors - .06, d, wall, lining);
  }
  // Sans fenêtre dans les pignons, un plafond ferme les combles.
  if (!(openRoof && block.height / block.floors < 2.2) && !interior.removed?.includes('floors') && !interior.removed?.includes('roof')) level(block.height - .01, .03, wall, lining);
}

// Lumière des pièces : quelques lampes sans ombre, les plus grandes pièces d'abord.
function roomLights(plan, root) {
  if (!plan.lit || plan.glow <= 0) return;
  const rooms = plan.blocks.flatMap(block => Array.from({ length: block.floors }, (_, floor) => ({ block, floor })))
    .sort((a, b) => a.floor - b.floor || b.block.width * b.block.depth - a.block.width * a.block.depth).slice(0, MAX_ROOM_LIGHTS);
  for (const { block, floor } of rooms) {
    const level = block.height / block.floors;
    const light = new THREE.PointLight(plan.interior.light, 1.6 * plan.glow * Math.max(1, level / 1.8) ** 2, Math.max(block.width, block.depth) * 1.1, 2);
    light.position.set(block.x, floor * level + level * .82, block.z);
    root.add(light);
  }
}

// Sans bibliothèque de textures (aperçu de l'atelier, tests) : un sapin simplifié tient sa place.
function sketchTree(height) {
  const group = new THREE.Group(), green = new THREE.MeshStandardMaterial({ color: 0x1f4a2a, roughness: .9 });
  for (let i = 0; i < 3; i++) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(height * (.27 - i * .05), height * .42, 14), green);
    cone.position.y = height * (.3 + i * .23); group.add(cone);
  }
  const star = new THREE.Mesh(new THREE.SphereGeometry(height * .035), new THREE.MeshBasicMaterial({ color: 0xffd36a }));
  star.position.y = height * .98; group.add(star);
  return { object: group };
}

function buildItem(context, item, sketch) {
  const defaults = ELEMENT_TYPES[item.type]?.defaults;
  if (!defaults) return null;
  const values = { ...defaults, ...structuredClone(item.params) };
  if (item.type === 'tree') {
    if (sketch || !context.textures) return sketchTree(values.height);
    const settings = context.settings ?? {};
    const tree = createDecoratedTree({ textures: context.textures, quality: treeDetail(settings), modelName: 'nordmann',
      height: values.height, palette: values.palette, lightColor: values.lightColor, bulbs: values.bulbs });
    const local = s => ({ ...s, treeModel: 'nordmann', ornamentPalette: values.palette, lightColor: values.lightColor,
      treeOrnaments: values.ornaments, treeSnow: false });
    if (context.settings) tree.apply(local(context.settings));
    return { object: tree.root, apply: s => tree.apply(local(s)), animate: (time, s) => tree.animate(time, s.lightAnimation, 1),
      dispose: () => tree.root.traverse(node => node.geometry?.dispose()) };
  }
  const built = BUILDERS[item.type]?.({ id: item.id, type: item.type, params: values }, context);
  if (built) mergeElement(built, { settings: context.settings ?? {} });
  return built ?? null;
}

// Pose un meuble dans sa pièce : réduit s'il dépasse, et jamais à travers un mur.
function settle(holder, block, item, count) {
  const level = block.height / block.floors, y = floorLevel(block, item.floor);
  const inner = block.width - WALL * 2, room = inner / count;
  const index = Math.max(0, Math.min(count - 1, Math.floor((item.x + inner / 2) / room)));
  const middle = -inner / 2 + room * (index + .5);
  const W = room - .08, D = block.depth - WALL * 2 - .06, H = level - .14;
  holder.rotation.y = item.turn * Math.PI / 180;
  holder.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(holder);
  if (box.isEmpty()) return;
  const size = box.getSize(new THREE.Vector3());
  // Catalogue ramené à la taille des gens (sinon la maison a l'air d'une maison de poupée), puis à la pièce.
  const scale = Math.min(lifeScale(block, item), W / (size.x || 1), D / (size.z || 1), H / (size.y || 1)) * item.scale;
  holder.scale.setScalar(scale);
  box.min.multiplyScalar(scale); box.max.multiplyScalar(scale);
  const keep = (at, min, max, half) => Math.max(-half - min, Math.min(half - max, at));
  // Suspensions : leur point d'accroche est en haut, elles pendent au plafond.
  const hanging = box.max.y < .05;
  const well = stairs(block);
  let x = middle + keep(item.x - middle, box.min.x, box.max.x, W / 2);
  if (well && x + box.max.x > well.x0 - .05 && keep(item.z, box.min.z, box.max.z, D / 2) + box.min.z < well.z1) x = well.x0 - .05 - box.max.x;
  holder.position.set(block.x + x, hanging ? y + level - .08 : y - Math.min(0, box.min.y),
    block.z + keep(item.z, box.min.z, box.max.z, D / 2));
}

// Lueur propre des meubles, à la place d'une vraie lampe : ils restent lisibles de nuit sans rien coûter.
function warmUp(object, light, seen) {
  const tint = new THREE.Color(light);
  object.traverse(node => {
    if (!node.isMesh || Array.isArray(node.material) || !node.material.emissive || node.material.emissive.getHex() || node.material.transparent) return;
    let copy = seen.get(node.material);
    if (!copy) {
      copy = node.material.clone();
      copy.emissive.copy(copy.color).multiply(tint); copy.emissiveMap = copy.map; copy.emissiveIntensity = .55;
      seen.set(node.material, copy);
    }
    node.material = copy;
  });
}

// lamps faux : aucune vraie lumière (maisons de village, posées par rues entières) ; sketch : sapin simplifié.
export function buildFurnishings(context, plan, root, { lamps = true, sketch = false } = {}) {
  if (lamps) roomLights(plan, root);
  const glowing = new Map();
  const built = [], lights = [];
  for (const item of plan.interior.items) {
    const block = plan.blocks.find(b => b.id === item.block);
    const part = block && buildItem(context, item, sketch);
    if (!part) continue;
    const holder = new THREE.Group();
    holder.name = `interieur:${item.id}`;
    holder.add(part.object); root.add(holder);
    settle(holder, block, item, cells(plan, block));
    // L'éditeur en fait un élément de la scène.
    holder.userData.item = item;
    if (!lamps && plan.lit) warmUp(holder, plan.interior.light, glowing);
    holder.traverse(node => { if (node.isLight) lights.push(node); });
    built.push(part);
  }
  // Chaque lampe réelle coûte du temps à toute la scène : les suivantes gardent seulement leur éclat.
  for (const light of lights.slice(lamps ? MAX_ITEM_LIGHTS : 0)) light.removeFromParent();
  for (const light of lights) light.castShadow = false;
  return built;
}
