// Architecture extérieure décrite en volumes : murs, toits à deux pans, en appentis ou plats (enneigés),
// baies vitrées éclairées, terrasses, garde-corps, escaliers, cheminées. Mêmes matières photo que le reste
// de l'éditeur. Module pur : chaque volume devient un modèle séparé, modifiable seul.

const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };
const round = value => Math.round(value * 1000) / 1000 || 0;
const num = (value, fallback, low, high) => Math.max(low, Math.min(high, Number.isFinite(Number(value)) ? Number(value) : fallback));
const box = (size, position, props) => ({ shape: 'box', size: size.map(v => round(Math.max(.01, v))), position: position.map(round), ...props });

export const WALLS = {
  wood: { texture: 'planks', color: '#a8713f', roughness: .6 }, darkwood: { texture: 'planks', color: '#3a2a22', roughness: .65 },
  black: { texture: 'planks', color: '#22201f', roughness: .6 }, lightwood: { texture: 'planks', color: '#c79a66', roughness: .6 },
  stone: { texture: 'brick', color: '#8d8880', roughness: .8 }, white: { finish: 'plaster', color: '#e7e2d8', roughness: .9 }
};
const METAL = { finish: 'metal', color: '#23262b', metalness: .6, roughness: .45 };
const HEX = /^#[0-9a-f]{6}$/i;
const SNOW = { finish: 'plaster', color: '#eef3f8', roughness: .95 };
const WOOD = { texture: 'planks', color: '#96673d', roughness: .65 };
// Vitrage éclairé de l'intérieur.
const GLASS = { color: '#e9a95c', emissive: '#ffa648', emissiveIntensity: .55, roughness: .15, finish: 'none' };
export const ROOFS = ['gable', 'shed', 'flat', 'none'];

// Prisme vertical vu de face : points [x, y], épaisseur selon z.
const facade = (points, thickness, z, props) => ({ shape: 'extrude', size: [1, round(thickness), 1], position: [0, 0, round(z)], rotation: [90, 0, 0], outline: points.map(([x, y]) => [round(x), round(-y)]), ...props });

const isSloped = (block, raw) => (raw.to_roof === true || raw.gable === true) && (raw.face ?? 'front') === 'front' && block.rise > 0;
// Vitrage clair : un voile bleuté et un reflet, l'intérieur reste visible.
const CLEAR = { color: '#9fc0e0', opacity: .08, roughness: .03, metalness: .15, finish: 'none', castShadow: false };
// Surfaces intérieures : légèrement lumineuses, comme une pièce éclairée le soir.
const warm = (color, glow = .22) => ({ color, emissive: color, emissiveIntensity: glow, roughness: .8 });
const INNER = { floor: { texture: 'planks', ...warm('#a9764a') }, wall: { finish: 'plaster', ...warm('#e6d3b8', .3) }, ceiling: { texture: 'planks', ...warm('#c08a55', .3) } };

// Zones de façade avant à remplir autour des ouvertures (découpage en rectangles).
function frontHoles(block, openings) {
  return openings.filter(raw => (raw.face ?? 'front') === 'front').map(raw => {
    const width = num(raw.width, 1.2, .2, block.width), x = num(raw.x, 0, -block.width / 2 + width / 2, block.width / 2 - width / 2);
    const bottom = num(raw.y, raw.type === 'door' ? 0 : .8, 0, block.height + block.rise);
    return { x0: x - width / 2, x1: x + width / 2, y0: bottom, y1: isSloped(block, raw) ? block.height + block.rise : bottom + num(raw.height, raw.type === 'door' ? 2.1 : 1.3, .2, 12), sloped: isSloped(block, raw), door: raw.type === 'door' };
  });
}

function hollowWalls(block, openings) {
  const { width, depth, height, wall } = block, half = width / 2, holes = frontHoles(block, openings).filter(hole => !hole.door), parts = [];
  const xs = [...new Set([-half, half, ...holes.flatMap(h => [h.x0, h.x1])])].sort((a, b) => a - b);
  const ys = [...new Set([0, height, ...holes.flatMap(h => [h.y0, h.y1]).filter(y => y < height)])].sort((a, b) => a - b);
  for (let i = 1; i < xs.length; i++) for (let j = 1; j < ys.length; j++) {
    const x = (xs[i - 1] + xs[i]) / 2, y = (ys[j - 1] + ys[j]) / 2;
    if (holes.some(h => x > h.x0 && x < h.x1 && y > h.y0 && y < h.y1)) continue;
    parts.push(box([xs[i] - xs[i - 1], ys[j] - ys[j - 1], .14], [x, y, depth / 2 - .07], wall));
  }
  // Arrière et côtés pleins, doublés d'enduit clair à l'intérieur.
  parts.push(box([width, height, .14], [0, height / 2, -depth / 2 + .07], wall), box([width - .3, height - .1, .02], [0, height / 2, -depth / 2 + .16], INNER.wall));
  for (const side of [-1, 1]) parts.push(box([.14, height, depth - .02], [side * (half - .07), height / 2, 0], wall), box([.02, height - .1, depth - .3], [side * (half - .16), height / 2, 0], INNER.wall));
  parts.push(box([width - .2, .06, depth - .2], [0, .05, 0], INNER.floor));
  if (block.roof === 'flat' || block.roof === 'none') parts.push(box([width - .2, .04, depth - .2], [0, height - .04, 0], INNER.ceiling));
  // Étage : plancher en mezzanine sur la moitié arrière, avec garde-corps.
  if (height + block.rise > 4.6) {
    const level = Math.min(3, height - .1);
    parts.push(box([width - .3, .18, depth * .45], [0, level, -depth * .26], INNER.floor), box([width - .3, .06, .06], [0, level + .95, -depth * .04], METAL));
    for (let i = 0; i <= Math.round(width / .9); i++) parts.push(box([.04, .9, .04], [-half + .2 + i * (width - .4) / Math.round(width / .9), level + .5, -depth * .04], METAL));
  }
  // Suspensions et appliques allumées.
  for (const x of [-width * .22, width * .22]) parts.push(box([.015, .7, .015], [x, height - .4, 0], METAL), { shape: 'sphere', size: [.32, .26, .32], position: [round(x), round(height - .85), 0], color: '#ffe0a8', emissive: '#ffbf66', emissiveIntensity: 3.2, finish: 'none' });
  return parts;
}

// Meubles d'un volume habité : éléments séparés, modifiables un par un.
function furnishing(block, position, wanted) {
  const { width, depth, height } = block, [cx, floor, cz] = position;
  const at = (x, z, y = 0) => [round(cx + x), round(floor + .08 + y), round(cz + z)];
  const object = (kind, size, x, z, extra = {}) => ({ kind, size, position: at(x, z, extra.y ?? 0), rotation: [0, extra.yaw ?? 0, 0], color: extra.color, material: extra.material, name: extra.name });
  // Le modèle décrit ce qu'il voit : sa liste remplace l'aménagement par défaut.
  if (wanted?.length) {
    const inside = (value, span, fallback) => num(value, fallback, -span / 2 + .3, span / 2 - .3);
    const chosen = wanted.slice(0, 14).map(raw => ({ raw, x: inside(raw.x, width, 0), z: inside(raw.z, depth, -depth * .15), y: num(raw.y, 0, 0, height - .3) }));
    const trees = chosen.filter(({ raw }) => raw.kind === 'tree').map(({ raw, x, z }) => ({ type: 'tree', name: 'Sapin intérieur', position: at(x, z), params: { height: round(num(raw.height, 2, .5, height + block.rise - .3)), lights: true, ornaments: true } }));
    const items = chosen.filter(({ raw }) => raw.kind !== 'tree').map(({ raw, x, z, y }) => {
      const size = [raw.width, raw.height, raw.depth].map(Number);
      return { ...object(String(raw.kind), undefined, x, z, { y, color: raw.color, name: `${raw.kind} intérieur` }), size: size.every(v => v > 0) ? size : undefined };
    });
    const lights = (width > 5 ? [-.25, .25] : [0]).map(u => ({ type: 'light', name: 'Lumière intérieure', position: at(width * u, depth * .1, height - .7), params: { kind: 'point', color: '#ffb870', intensity: 9, distance: round(Math.max(width, depth)) } }));
    return { items, elements: [...trees, ...lights] };
  }
  const items = [];
  if (width >= 3) items.push(object('sofa', [Math.min(2.4, width * .45), .85, .95], -width * .2, -depth * .12, { color: '#d8cbb5', name: 'Canapé intérieur' }), object('rug', [Math.min(3, width * .55), .02, Math.min(2, depth * .4)], -width * .14, depth * .12, { name: 'Tapis intérieur' }),
    object('coffeetable', [1.1, .42, .6], -width * .14, depth * .14, { name: 'Table basse intérieure' }));
  if (width >= 5) items.push(object('armchair', [.85, .9, .85], width * .08, depth * .1, { yaw: -60, color: '#c8b59a', name: 'Fauteuil intérieur' }), object('shelf', [1.2, Math.min(2.1, height - .5), .35], -width * .36, -depth * .38, { name: 'Bibliothèque' }),
    object('fireplace', [1.4, 1.15, .45], width * .06, -depth * .38, { name: 'Cheminée intérieure' }), object('frame', [.9, .7, .04], -width * .14, -depth * .41, { y: 1.45, name: 'Tableau' }));
  const tree = width >= 3.5 ? { type: 'tree', name: 'Sapin intérieur', position: at(width * .3, depth * .02), params: { height: round(Math.min(2.4, height - .35)), lights: true, ornaments: true } } : null;
  const lamps = (width > 5 ? [-.25, .25] : [0]).map(x => ({ type: 'light', name: 'Lumière intérieure', position: at(width * x, depth * .1, height - .7), params: { kind: 'point', color: '#ffb870', intensity: 9, distance: round(Math.max(width, depth)) } }));
  return { items, elements: [...(tree ? [tree] : []), ...lamps] };
}

// Hauteur intérieure sous toit à l'abscisse x (repère du volume).
function ceilingAt(block, x) {
  const { width, height, roof, rise } = block, half = width / 2, u = Math.max(-half, Math.min(half, x));
  if (roof === 'gable') return height + rise * (1 - Math.abs(u - block.apex) / (u < block.apex ? block.apex + half : half - block.apex));
  if (roof === 'shed') return height + rise * (block.high === 'left' ? half - u : u + half) / width;
  return height;
}

function opening(parts, block, raw) {
  const face = ['front', 'left', 'right', 'back'].includes(raw.face) ? raw.face : 'front';
  const span = face === 'front' || face === 'back' ? block.width : block.depth;
  const width = num(raw.width, 1.2, .2, span), x = num(raw.x, 0, -span / 2 + width / 2, span / 2 - width / 2);
  const bottom = num(raw.y, raw.type === 'door' ? 0 : .8, 0, block.height + block.rise);
  let height = num(raw.height, raw.type === 'door' ? 2.1 : 1.3, .2, 12);
  // Coordonnées (le long de la façade, hauteur, saillie) → repère du volume.
  const sign = face === 'left' || face === 'back' ? -1 : 1, side = face === 'left' || face === 'right';
  const place = (along, y, out, w, h, t, props) => parts.push(side
    ? box([t, h, w], [sign * (block.width / 2 + out), y, along], props)
    : box([w, h, t], [along, y, sign * (block.depth / 2 + out)], props));
  if (raw.type === 'door') {
    place(x, bottom + height / 2, .02, width + .14, height + .08, .05, METAL);
    place(x, bottom + height / 2, .05, width, height, .05, { finish: 'wood', color: /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : '#1f2226', roughness: .5 });
    place(x + width * .32, bottom + height * .48, .09, .05, .22, .03, { finish: 'metal', color: '#c8a45a', metalness: .9, roughness: .3 });
    return;
  }
  // Baie : panneaux vitrés séparés par des montants ; sous un toit en pente, le haut suit la pente.
  const columns = Math.max(1, Math.min(8, Math.round(num(raw.panes, width / .95, 1, 8)))), step = width / columns;
  const sloped = isSloped(block, raw);
  // Façade d'un volume habité : on voit réellement à travers.
  const pane = block.hollow && face === 'front' ? CLEAR : GLASS;
  for (let i = 0; i < columns; i++) {
    const a = x - width / 2 + i * step, b = a + step, z = block.depth / 2 + .03;
    if (sloped) {
      const top = u => Math.max(bottom + .15, Math.min(bottom + 12, ceilingAt(block, u) - .22));
      parts.push(facade([[a + .04, bottom], [b - .04, bottom], [b - .04, top(b - .04)], [a + .04, top(a + .04)]], .02, z, pane));
      parts.push(box([.07, top(a) - bottom, .08], [a, bottom + (top(a) - bottom) / 2, z + .02], METAL));
      if (i === columns - 1) parts.push(box([.07, top(b) - bottom, .08], [b, bottom + (top(b) - bottom) / 2, z + .02], METAL));
      height = block.height - bottom;
    } else {
      place((a + b) / 2, bottom + height / 2, .02, step - .07, height - .07, .02, pane);
      place(a, bottom + height / 2, .04, .06, height + .06, .06, METAL);
      if (i === columns - 1) place(b, bottom + height / 2, .04, .06, height + .06, .06, METAL);
    }
  }
  place(x, bottom, .05, width + .1, .08, .09, METAL);
  if (!sloped) place(x, bottom + height, .05, width + .1, .08, .09, METAL);
  // Traverses à mi-hauteur des grandes baies.
  for (let y = bottom + 2.1; y < bottom + height - .4; y += 2.1) place(x, y, .06, width, .07, .06, METAL);
}

function roofParts(parts, block) {
  const { width, depth, height, roof, rise, overhang } = block, half = width / 2, wall = block.wall, METAL = block.metal;
  const panel = (from, to, z, length) => {
    const dx = to[0] - from[0], dy = to[1] - from[1], size = Math.hypot(dx, dy), angle = Math.atan2(dy, dx) * 180 / Math.PI;
    const centre = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    const normal = [-dy / size, dx / size], up = normal[1] < 0 ? -1 : 1;
    parts.push(box([size, .14, length], [centre[0], centre[1], z], { ...METAL, rotation: [0, 0, round(angle)] }));
    if (block.hollow) parts.push(box([size * .96, .04, length * .92], [centre[0] - normal[0] * up * .1, centre[1] - normal[1] * up * .1, z], { ...INNER.ceiling, rotation: [0, 0, round(angle)] }));
    // Neige posée sur le pan.
    parts.push(box([size * .94, .09, length * .96], [centre[0] + normal[0] * up * .11, centre[1] + normal[1] * up * .11, z], { ...SNOW, bevel: .04, rotation: [0, 0, round(angle)] }));
  };
  const length = depth + overhang * 2;
  const extend = (from, to, by) => { const d = [to[0] - from[0], to[1] - from[1]], s = Math.hypot(...d); return [from[0] - d[0] / s * by, from[1] - d[1] / s * by]; };
  if (roof === 'gable') {
    const apex = [block.apex, height + rise], left = [-half, height], right = [half, height];
    parts.push(facade([left, right, apex], .12, -depth / 2 + .06, wall));
    const glazed = block.glazed;
    if (!glazed) parts.push(facade([left, right, apex], .12, depth / 2 - .06, wall));
    else for (const [from, to] of [[-half, glazed.x0], [glazed.x1, half]]) {
      if (to - from < .1) continue;
      const tops = [to, ...(block.apex > from && block.apex < to ? [block.apex] : []), from].map(x => [x, Math.max(height + .02, ceilingAt(block, x))]);
      parts.push(facade([[from, height], [to, height], ...tops], .12, depth / 2 - .06, wall));
    }
    panel(extend(left, apex, overhang), apex, 0, length);
    panel(apex, extend(right, apex, overhang), 0, length);
  } else if (roof === 'shed') {
    const l = height + (block.high === 'left' ? rise : 0), r = height + (block.high === 'left' ? 0 : rise);
    for (const z of [depth / 2 - .06, -depth / 2 + .06]) parts.push(facade([[-half, height - .01], [half, height - .01], [half, r], [-half, l]], .12, z, wall));
    panel(extend([-half, l], [half, r], overhang), extend([half, r], [-half, l], overhang), 0, length);
  } else if (roof === 'flat') {
    parts.push(box([width + overhang * 2, .22, length], [0, height + .11, 0], { ...METAL, bevel: .02 }));
    parts.push(box([width + overhang * 1.9, .1, length * .97], [0, height + .27, 0], { ...SNOW, bevel: .05 }));
    // Sous-face en bois et spots encastrés.
    parts.push(box([width + overhang * 1.8, .03, length * .95], [0, height - .01, 0], WOOD));
    for (let i = 0; i < Math.max(2, Math.round(width / 1.8)); i++) parts.push(box([.12, .02, .12], [-half + (i + .5) * width / Math.max(2, Math.round(width / 1.8)), height - .03, depth / 2 + overhang * .5], { color: '#ffe0a8', emissive: '#ffc46a', emissiveIntensity: 3, finish: 'none' }));
  }
}

function blockPiece(raw, index) {
  const width = num(raw.width, 6, 1, 24), depth = num(raw.depth, 5, 1, 16), height = num(raw.height, 2.8, .5, 9);
  const roof = ROOFS.includes(raw.roof) ? raw.roof : 'flat';
  const rise = roof === 'gable' || roof === 'shed' ? num(raw.rise, roof === 'gable' ? width * .38 : width * .18, .2, 8) : 0;
  const block = { width, depth, height, roof, rise, high: raw.high === 'left' ? 'left' : 'right', overhang: num(raw.overhang, .4, 0, 2),
    apex: num(raw.apex, 0, -width * .35, width * .35), wall: { ...(WALLS[raw.wall] ?? WALLS.wood), ...(HEX.test(raw.color) ? { color: raw.color } : {}) },
    metal: { ...METAL, ...(HEX.test(raw.roof_color) ? { color: raw.roof_color } : {}) } };
  const openings = (Array.isArray(raw.openings) ? raw.openings : []).slice(0, 14).map(item => item ?? {});
  // Une grande baie en façade : on construit et on meuble l'intérieur.
  block.hollow = height >= 2.3 && openings.some(item => (item.face ?? 'front') === 'front' && item.type !== 'door' && Number(item.width) >= 1.5);
  const parts = block.hollow ? hollowWalls(block, openings) : [box([width, height, depth], [0, height / 2, 0], block.wall)];
  for (const x of [-1, 1]) for (const z of [-1, 1]) parts.push(box([.1, height, .1], [x * width / 2, height / 2, z * depth / 2], METAL));
  block.glazed = block.hollow ? frontHoles(block, openings).find(hole => hole.sloped) : null;
  roofParts(parts, block);
  for (const item of openings) opening(parts, block, item);
  const base = num(raw.floor, 0, 0, 12), position = [num(raw.x, 0, -30, 30), base, num(raw.z, -6, -40, 20)];
  return { interior: block.hollow ? furnishing(block, position, Array.isArray(raw.interior) ? raw.interior : null) : null, key: `volume-${index}`, name: String(raw.name ?? `Volume ${index + 1}`).slice(0, 50), parts, position,
    info: { width, depth, height, rise, roof } };
}

function deckPiece(raw, index) {
  const width = num(raw.width, 6, 1, 30), depth = num(raw.depth, 2.4, .6, 12), height = num(raw.height, .6, .1, 8);
  const x = num(raw.x, 0, -30, 30), z = num(raw.z, -3, -40, 20), parts = [], lines = [];
  parts.push(box([width, .14, depth], [0, height - .07, 0], { ...WOOD, bevel: .02 }), box([width, .05, depth * .98], [0, height + .02, 0], { ...SNOW, opacity: .55 }));
  for (let i = 0; i <= Math.ceil(width / 2); i++) for (const side of [-1, 1]) parts.push(box([.14, height - .1, .14], [-width / 2 + .1 + i * (width - .2) / Math.ceil(width / 2), (height - .1) / 2, side * (depth / 2 - .1)], WOOD));
  // Véranda : un toit plat enneigé porté par des poteaux à l'avant.
  const canopy = Number(raw.canopy) > 0 ? Number(raw.canopy) : 0;
  if (canopy) {
    parts.push(box([width + .3, .16, depth + .25], [0, height + canopy, 0], { ...METAL, bevel: .02 }), box([width + .2, .1, depth + .15], [0, height + canopy + .13, 0], SNOW));
    for (let i = 0, n = Math.max(1, Math.round(width / 2.2)); i <= n; i++) parts.push(box([.13, canopy, .13], [-width / 2 + .1 + i * (width - .2) / n, height + canopy / 2, depth / 2 - .1], WOOD));
  }
  const stairs = raw.stairs ? { x: num(raw.stairs.x, 0, -width / 2, width / 2), width: num(raw.stairs.width, 1.6, .6, width) } : null;
  if (raw.railing !== false && raw.railing !== 'none') {
    const glass = raw.railing === 'metal', material = glass ? METAL : WOOD, top = height + 1;
    // Côtés avant, gauche, droit ; l'escalier ouvre le devant.
    const runs = [[[-width / 2, depth / 2], [-width / 2, -depth / 2]], [[width / 2, depth / 2], [width / 2, -depth / 2]]];
    if (stairs) runs.push([[-width / 2, depth / 2], [stairs.x - stairs.width / 2, depth / 2]], [[stairs.x + stairs.width / 2, depth / 2], [width / 2, depth / 2]]);
    else runs.push([[-width / 2, depth / 2], [width / 2, depth / 2]]);
    for (const [from, to] of runs) {
      const dx = to[0] - from[0], dz = to[1] - from[1], size = Math.hypot(dx, dz);
      if (size < .3) continue;
      const flat = Math.abs(dz) < .01, centre = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
      parts.push(box(flat ? [size, .08, .1] : [.1, .08, size], [centre[0], top, centre[1]], material));
      const bars = Math.max(2, Math.round(size / (glass ? 1.1 : .22)));
      for (let i = 0; i <= bars; i++) parts.push(box([.05, 1, .05], [from[0] + dx * i / bars, height + .5, from[1] + dz * i / bars], material));
      lines.push([[x + from[0], top + .04, z + from[1]], [x + to[0], top + .04, z + to[1]]]);
    }
  }
  if (stairs) {
    const steps = Math.max(2, Math.round(height / .18)), tread = .3;
    for (let i = 0; i < steps; i++) {
      const y = height * (1 - (i + 1) / (steps + 1)), at = depth / 2 + tread * (i + .5);
      parts.push(box([stairs.width, .1, tread + .04], [stairs.x, y, at], WOOD), box([stairs.width * .96, .04, tread * .8], [stairs.x, y + .07, at], { ...SNOW, opacity: .7 }));
      parts.push(box([stairs.width * .9, y, .05], [stairs.x, y / 2, at - tread / 2], WOOD));
    }
  }
  return { key: `terrasse-${index}`, name: String(raw.name ?? `Terrasse ${index + 1}`).slice(0, 50), parts, position: [x, 0, z], lines, info: { width, depth, height } };
}

function chimneyPiece(raw, index) {
  const size = num(raw.size, .5, .2, 2), height = num(raw.height, 1.2, .3, 10);
  return { key: `cheminee-${index}`, name: 'Cheminée', position: [num(raw.x, 0, -30, 30), num(raw.y, 3, 0, 20), num(raw.z, -6, -40, 20)],
    parts: [box([size, height, size], [0, height / 2, 0], METAL), box([size * 1.3, .1, size * 1.3], [0, height, 0], METAL)], smoke: true, info: { height } };
}

// Rambardes renvoyées dans le repère de la scène : on peut y accrocher une guirlande telle quelle.
export function planExterior({ blocks = [], decks = [], chimneys = [] } = {}) {
  const pieces = [
    ...(Array.isArray(blocks) ? blocks : []).slice(0, 10).map(blockPiece),
    ...(Array.isArray(decks) ? decks : []).slice(0, 8).map(deckPiece),
    ...(Array.isArray(chimneys) ? chimneys : []).slice(0, 4).map(chimneyPiece)
  ];
  // Repères pour le décor : façade avant de chaque volume, dans la scène.
  for (const piece of pieces) if (piece.key.startsWith('volume')) {
    const [x, y, z] = piece.position, { width, depth, height } = piece.info;
    piece.facade = `${piece.name} : façade z=${round(z + depth / 2)}, x de ${round(x - width / 2)} à ${round(x + width / 2)}, bord du toit y=${round(y + height)}`;
  }
  if (!pieces.length) fail('blocks : [{name, x, z, width, depth, height, roof, rise, wall, openings:[{face, x, y, width, height, type, to_roof}]}].');
  if (pieces.some(piece => piece.parts.length > 200)) fail('Volume trop détaillé : moins d’ouvertures ou plus petit.');
  return { pieces };
}

// Rive naturelle : congères et rochers le long du lac, pour casser le bord net.
export function shorePiece({ side = 'front', edge } = {}) {
  const at = Number.isFinite(Number(edge)) ? Number(edge) : side === 'front' ? 3 : 7;
  const parts = [], noise = (i, k) => (Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1;
  for (let i = 0; i < 90; i++) {
    const u = -22 + i * .5 + noise(i, 1) * .4, jitter = noise(i, 2) * .7;
    const rock = i % 4 === 0, w = .7 + Math.abs(noise(i, 3)) * 1.6, h = (rock ? .35 : .22) + Math.abs(noise(i, 4)) * .3;
    const position = side === 'front' ? [u, h * .2, at + jitter] : [(side === 'right' ? at : -at) + jitter, h * .2, u - 8];
    parts.push({ shape: 'sphere', size: [round(w), round(h), round(w * .75)], position: position.map(round), rotation: [0, round(noise(i, 5) * 180), round(noise(i, 6) * 14)], ...(rock ? { color: '#5b5e66', finish: 'stone', roughness: .9 } : SNOW) });
  }
  return { key: 'rive', name: 'Rive enneigée', parts, position: [0, 0, 0] };
}

// Forêt d'encadrement : un rideau de grands sapins derrière et sur les côtés, sauf côté lac.
export function forestSpecs(pieces, { lake = null } = {}) {
  const spans = pieces.map(piece => ({ x0: piece.position[0] - (piece.info.width ?? 1) / 2, x1: piece.position[0] + (piece.info.width ?? 1) / 2, z0: piece.position[2] - (piece.info.depth ?? 1) / 2 }));
  const left = Math.min(...spans.map(s => s.x0)), right = Math.max(...spans.map(s => s.x1)), back = Math.min(...spans.map(s => s.z0));
  const noise = (i, k) => Math.abs((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1);
  const at = (i, x, z, low, high) => ({ type: 'conifer', name: 'Sapin', position: [round(x), 0, round(z)], rotation: [0, round(noise(i, 9) * 360), 0], params: { height: round(low + noise(i, 3) * (high - low)) } });
  const trees = [];
  // Quelques arbres modélisés parmi les sapins : pins hauts et bouleaux, côté rive surtout.
  const near = side => side < 0 ? left - 5 : right + 5;
  trees.push({ model: 'pine', size: [4, 10.5, 4], position: [round(near(-1) - 1), 0, round(back + 1)] }, { model: 'birch', size: [3, 8, 3], position: [round(near(1) + 1.5), 0, round(back)] },
    { model: 'pine', size: [3.4, 8.5, 3.4], position: [round(near(1)), 0, round(back - 3)] }, { model: 'birch', size: [2.6, 6.5, 2.6], position: [round(near(-1) + 1.5), 0, round(back - 4)] });
  for (let i = 0; i < 26; i++) {
    const x = left - 12 + i * (right - left + 24) / 25 + noise(i, 1) - .5;
    if (lake?.side === 'left' && x < left - 4 || lake?.side === 'right' && x > right + 4) continue;
    trees.push(at(i, x, back - 3 - noise(i, 2) * 8, 6, 11));
  }
  for (const side of [-1, 1]) {
    if (lake?.side === (side < 0 ? 'left' : 'right')) continue;
    for (let i = 0; i < 5; i++) trees.push(at(40 + i + side * 7, side < 0 ? left - 3.5 - noise(i, 4) * 6 : right + 3.5 + noise(i, 5) * 6, back + i * 1.7 - 1, 6.5, 12));
  }
  return trees;
}

// Lac gelé : une plaque sombre et lisse, devant ou sur un côté.
export function lakeSpec({ side = 'front', edge, shore } = {}) {
  const at = Number.isFinite(Number(edge)) ? Number(edge) : side === 'front' ? 3 : 7;
  const look = { reflection: Number.isFinite(Number(arguments[0]?.reflection)) ? Math.max(0, Math.min(1, Number(arguments[0].reflection))) : .75, ...(/^#[0-9a-f]{6}$/i.test(arguments[0]?.color) ? { color: arguments[0].color } : {}) };
  // Rive tracée : le lac en suit le contour.
  if (shore?.length > 1) return { type: 'icelake', name: 'Lac gelé', position: [0, .03, 0], params: { side, dust: .04, color: '#1a2238', shore: shore.slice(0, 64).map(([x, z, open = 0]) => [round(Math.max(-79, Math.min(79, x))), round(Math.max(-79, Math.min(79, z))), open]), ...look } };
  const position = side === 'right' ? [at + 30, .03, -8] : side === 'left' ? [-at - 30, .03, -8] : [0, .03, at + 14];
  return { type: 'icelake', name: 'Lac gelé', position, params: { width: side === 'front' ? 80 : 60, depth: side === 'front' ? 28 : 70,
    reflection: Number.isFinite(Number(arguments[0]?.reflection)) ? Math.max(0, Math.min(1, Number(arguments[0].reflection))) : .75, ...(/^#[0-9a-f]{6}$/i.test(arguments[0]?.color) ? { color: arguments[0].color } : {}) } };
}
