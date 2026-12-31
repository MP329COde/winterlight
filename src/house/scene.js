// Maisons hors de l'atelier : un fond complet autour d'un plan, et la conversion d'une maison de village
// en maison sur mesure (taille et forme libres). Module pur.
import { createSceneData, validateSceneData } from '../scene-data.js';
import { cleanPlan, roofRise } from './plan.js';
import { templatePlan } from './templates.js';

const round = v => Math.round(v * 100) / 100;

// Vue prise dans une pièce : caméra à hauteur d'yeux, dos au mur avant, tournée vers le fond.
export function insideCamera(plan, blockId, floor = 0) {
  const block = plan.blocks.find(b => b.id === blockId) ?? plan.blocks[0], level = block.height / block.floors;
  const rooms = (plan.interior.partitions ?? 0) + 1, x = rooms > 1 ? block.x - block.width / 2 + block.width / rooms / 2 : block.x;
  const base = Math.min(floor, block.floors - 1) * level;
  return { position: [x, base + Math.min(level * .75, 1.6), block.z + block.depth / 2 - .35].map(round),
    target: [x, base + Math.min(level * .38, .9), block.z - block.depth * .2].map(round), fov: 68 };
}

// camera : vue choisie (atelier ou éditeur), sinon la maison vue de dehors ; contents : éléments déjà
// sortis du plan (meubles et objets), dans le repère de la maison.
export function sceneFromHouse(plan, { id, label, camera, contents = [] }) {
  const house = cleanPlan(plan), data = createSceneData({ id, base: 'empty', label });
  const left = Math.min(...house.blocks.map(b => b.x - b.width / 2)), right = Math.max(...house.blocks.map(b => b.x + b.width / 2));
  const front = Math.max(...house.blocks.map(b => b.z + b.depth / 2)), back = Math.min(...house.blocks.map(b => b.z - b.depth / 2));
  const top = Math.max(...house.blocks.map(b => b.height + roofRise(b)));
  const centre = (left + right) / 2, span = Math.max(right - left, top * 1.3);
  const element = (key, type, name, position, params = {}, turn = 0) => ({ id: key, type, ...(name ? { name } : {}), position: position.map(round),
    rotation: [0, turn, 0], scale: [1, 1, 1], params });
  data.elements = [
    element('maison', 'customhouse', house.name || undefined, [0, 0, 0], { plan: house }),
    ...[[left - 1.6, back - .4, 3.6], [left - 2.8, back + 1.4, 2.7], [right + 1.6, back - .6, 3.9], [right + 3, back + 1.2, 2.5], [centre, back - 3, 4.4]]
      .map(([x, z, height], i) => element(`sapin-${i + 1}`, 'conifer', undefined, [x, 0, z], { height: round(height * Math.max(1, top / 4.5)) })),
    element('bonhomme', 'snowman', undefined, [right + .9, 0, front + 1.1], {}, -20),
    element('lanterne-1', 'lantern', undefined, [centre - 1.1, 0, front + 1], {}),
    element('lanterne-2', 'lantern', undefined, [centre + 1.1, 0, front + 1], {})
  ];
  // Les objets gardés suivent la maison dans le nouveau fond.
  const used = new Set(data.elements.map(item => item.id));
  for (const item of contents) {
    let key = item.id;
    while (used.has(key)) key += '-b';
    used.add(key);
    data.elements.push({ ...item, id: key, home: 'maison' });
  }
  data.camera = camera ?? { position: [round(centre + span * .45), round(top * .55 + 1), round(front + span * 1.5 + 3)],
    target: [round(centre), round(top * .42), round((front + back) / 2)], fov: 42 };
  return validateSceneData(data);
}

const TEMPLATE_OF = { cottage: 'cottage', colombage: 'colombage', brick: 'manoir', stone: 'longere', chalet: 'chalet', cabin: 'cabane', manor: 'manoir', shop: 'boutique', chapel: 'chapelle' };

// Le modèle d'atelier le plus proche, mis aux dimensions et aux couleurs de la maison de village.
export function planFromVillage(params) {
  const plan = templatePlan(TEMPLATE_OF[params.architecture] ?? 'cottage');
  const main = plan.blocks[0];
  const kx = params.width / main.width, kz = params.depth / main.depth, ky = (params.stories * 1.35 + .2) / main.height;
  for (const b of plan.blocks) Object.assign(b, { x: b.x * kx, z: b.z * kz, width: b.width * kx, depth: b.depth * kz, height: b.height * ky });
  for (const o of plan.openings) {
    const side = o.face === 'left' || o.face === 'right', k = side ? kz : kx;
    Object.assign(o, { x: o.x * k, width: o.width * Math.min(1, k), y: o.y * ky, height: o.height * Math.min(1, ky) });
    if (o.kind === 'door') o.color = params.doorColor;
  }
  for (const f of plan.features) if (f.kind !== 'chimney') { f.x *= kx; f.y *= ky; f.width *= kx; }
  for (const b of plan.blocks) {
    if (['render', 'plaster', 'paint'].includes(b.wall.finish)) b.wall.color = params.wallColor;
    if (params.roofColor !== '#ffffff') b.roof.color = params.roofColor;
  }
  plan.lit = params.lit;
  plan.snow = params.snow ? .8 : 0;
  Object.assign(plan.interior, { glass: params.glassColor, tint: params.glassTint });
  delete plan.interior.items;
  return cleanPlan(plan);
}
