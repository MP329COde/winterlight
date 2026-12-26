// La maison, pièce par pièce, d'après les contours que le modèle trace sur la photo : chaque sommet est
// rétroprojeté, la pièce 3D se superpose donc au tracé. Blender monte ces maillages. Module pur.
import { decksFrom, onGround, onPlane } from './drawing.js';
import { beam, lerp, prism, verticalSpans } from './house-geometry.js';

const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };
const round = value => Math.round(value * 100) / 100 || 0;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const list = value => Array.isArray(value) ? value : [];
const points = (value, least, what) => {
  const found = list(value).filter(p => Array.isArray(p) && p.length >= 2 && p.every(v => Number.isFinite(Number(v)))).map(p => [p[0] / 1000, p[1] / 1000]);
  if (found.length < least) fail(`${what} : au moins ${least} points [x, y] de 0 à 1000.`);
  return found;
};
const HEX = /^#[0-9a-f]{6}$/i;

export const MATERIALS = {
  wood: { color: '#9a6b42', finish: 'wood', roughness: .7, boards: true }, darkwood: { color: '#4a3326', finish: 'wood', roughness: .75, boards: true },
  black: { color: '#23252a', finish: 'wood', roughness: .65, boards: true }, white: { color: '#d9d5cc', finish: 'plaster', roughness: .9 },
  plaster: { color: '#cfc6b6', finish: 'plaster', roughness: .95 }, stone: { color: '#77736d', finish: 'stone', roughness: .9 },
  metal: { color: '#2a2d33', finish: 'metal', metalness: .7, roughness: .4 }, concrete: { color: '#8b8a87', finish: 'concrete', roughness: .85 }
};
const SNOW = { color: '#eef2f8', finish: 'plaster', roughness: .92 };
const GLASS = { color: '#a9c4d8', opacity: .18, roughness: .04, metalness: .1 };
const skin = (name, color, fallback = 'wood') => ({ ...(MATERIALS[name] ?? MATERIALS[fallback]), ...(HEX.test(color) ? { color } : {}) });

// Corps de bâtiment : contour de la façade avant ; son point le plus bas donne la distance.
function volumeOf(view, raw, index, decks = []) {
  const name = String(raw?.name ?? `Volume ${index + 1}`).slice(0, 40);
  const outline = points(raw?.outline, 3, `Volume « ${name} », outline (contour de la façade, faîte compris)`);
  const low = Math.max(...outline.map(p => p[1])), bottom = outline.filter(p => p[1] > low - .02), u = bottom.reduce((s, p) => s + p[0], 0) / bottom.length;
  let z = Number(raw.distance) > 0 ? -Number(raw.distance) : onGround(view, u, low, 0, 16)[2];
  if (!(Number(raw.distance) > 0) && (z < -34 || z > -4)) z = -18;
  // Une terrasse devant le volume donne la distance : le mur est à son bord arrière.
  const deck = !(Number(raw.distance) > 0) && decks.find(item => !item.balcony && u >= item.left && u <= item.right);
  if (deck) z = deck.z - deck.depth / 2 + .1;
  let front = outline.map(([x, y]) => onPlane(view, x, y, z));
  // La maison ne flotte pas : au plus 3 m au-dessus du sol (le socle comble), jamais sous terre.
  const bottomY = Math.min(...front.map(p => p[1])), lift = clamp(bottomY, 0, 3) - bottomY;
  if (lift) front = front.map(p => [p[0], p[1] + (bottomY > 3 || bottomY < 0 ? lift : 0), p[2]]);
  return { name, z, front, outline, depth: clamp(Number(raw.depth) || 6, 1, 18), material: skin(raw.material, raw.color), roof: raw.roof !== 'none', roofColor: raw.roof_color, overhang: clamp(Number(raw.overhang) || .4, 0, 2) };
}

const span = volume => [Math.min(...volume.front.map(p => p[0])), Math.max(...volume.front.map(p => p[0]))];

// Arêtes hautes du contour : ni au sol, ni verticales. Ce sont les pans du toit.
function roofEdges(volume) {
  const front = volume.front, floor = Math.min(...front.map(p => p[1])), height = Math.max(...front.map(p => p[1])) - floor;
  return front.map((a, i) => [a, front[(i + 1) % front.length]])
    .filter(([a, b]) => Math.abs(b[1] - a[1]) < Math.abs(b[0] - a[0]) * 2.7 && (a[1] + b[1]) / 2 > floor + height * .45)
    .map(([a, b]) => a[0] <= b[0] ? [a, b] : [b, a]);
}

// Contour rentré de 15 cm (approché par mise à l'échelle), reculé derrière la façade.
function inner(front) {
  const xs = front.map(p => p[0]), ys = front.map(p => p[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const kx = 1 - .3 / Math.max(.6, Math.max(...xs) - Math.min(...xs)), ky = 1 - .3 / Math.max(.6, Math.max(...ys) - Math.min(...ys));
  return front.map(p => [cx + (p[0] - cx) * kx, cy + (p[1] - cy) * ky, p[2] - .15]);
}
const cavity = verts => { const n = verts.length / 2; return { verts, faces: [Array.from({ length: n }, (_, i) => i), Array.from({ length: n }, (_, i) => n + i).reverse(), ...Array.from({ length: n }, (_, i) => [(i + 1) % n, i, n + i, n + (i + 1) % n])] }; };

// Une pente : dalle extrudée vers l'arrière, débords, neige dessus, joints debout.
function roofSlab(add, a, b, depth, overhang, material, label) {
  const way = [b[0] - a[0], b[1] - a[1]], length = Math.hypot(...way) || 1, along = [way[0] / length, way[1] / length], up = [-along[1], along[0]];
  const at = (p, s, h, z) => [p[0] + along[0] * s + up[0] * h, p[1] + along[1] * s + up[1] * h, z];
  const z = a[2] + overhang, long = depth + overhang * 2, extra = overhang * .5;
  const slab = (h0, h1, extraS = 0) => [at(a, -extra + extraS, h0, z), at(b, extra - extraS, h0, z), at(b, extra - extraS, h1, z), at(a, -extra + extraS, h1, z)];
  add(`${label}`, 'roof', prism(slab(0, .16), long), material);
  add(`${label} neige`, 'snow', prism(slab(.16, .25, .12), long * .96), SNOW);
  const seams = Math.min(18, Math.floor(long / .5));
  for (let i = 0; i <= seams; i++) add(`${label} joint`, 'trim', beam(at(a, -extra, .26, z - i * long / Math.max(1, seams)), at(b, extra, .26, z - i * long / Math.max(1, seams)), .035), material);
}

// Lames verticales sur la face avant, interrompues par les ouvertures.
function boards(add, volume, holes) {
  const flat = volume.front.map(p => [p[0], p[1]]), [x0, x1] = span(volume);
  for (let x = x0 + .18; x < x1 - .05; x += .18) {
    for (let [low, high] of verticalSpans(flat, x)) {
      const gaps = holes.flatMap(hole => verticalSpans(hole, x)).sort((a, b) => a[0] - b[0]);
      for (const [g0, g1] of [...gaps, [high, high]]) {
        const top = Math.min(high, g0);
        if (top - low > .12) add(`${volume.name} lame`, 'trim', beam([x, low + .02, volume.z + .012], [x, top - .02, volume.z + .012], .022), { ...volume.material, color: volume.material.color });
        low = Math.max(low, g1);
      }
    }
  }
}

// Une baie : trou dans le mur, cadre, meneaux et vitre.
function openingOf(add, view, raw, index, volumes, lost) {
  const box = list(raw?.box).map(Number);
  const corners = raw?.points?.length >= 3 ? points(raw.points, 3, `Fenêtre ${index + 1}`)
    : box.length === 4 && box.every(Number.isFinite) ? [[box[0], box[3]], [box[0], box[1]], [box[2], box[1]], [box[2], box[3]]].map(p => p.map(v => v / 1000)) : null;
  if (!corners) { lost.push(`fenêtre ${index + 1} (box ou points)`); return null; }
  const u = corners.reduce((s, p) => s + p[0], 0) / corners.length, v = corners.reduce((s, p) => s + p[1], 0) / corners.length;
  const owner = volumes.find(item => item.name.toLowerCase() === String(raw.on ?? '').toLowerCase())
    ?? volumes.filter(item => { const x = onPlane(view, u, v, item.z)[0], [x0, x1] = span(item); return x >= x0 - .2 && x <= x1 + .2; }).sort((a, b) => b.z - a.z)[0];
  if (!owner) { lost.push(`fenêtre ${index + 1} (hors de tout volume)`); return null; }
  const face = corners.map(([x, y]) => onPlane(view, x, y, owner.z));
  const label = `${raw.type === 'door' ? 'Porte' : 'Vitre'} ${index + 1}`, z = owner.z + .03;
  const frame = { color: HEX.test(raw.color) ? raw.color : '#1d1f24', finish: 'metal', metalness: .5, roughness: .45 };
  face.forEach((p, i) => add(`${label} cadre`, 'frame', beam([p[0], p[1], z], [face[(i + 1) % face.length][0], face[(i + 1) % face.length][1], z], .09), frame));
  if (raw.type === 'door') add(label, 'door', prism(face.map(p => [p[0], p[1], owner.z + .02]), .08), skin('darkwood', raw.door_color));
  else {
    add(`${label} verre`, 'glass', prism(face.map(p => [p[0], p[1], owner.z - .04]), .02), GLASS);
    // Carreaux : meneaux et traverses tirés entre les bords opposés du quadrilatère.
    if (face.length === 4) {
      const [bl, tl, tr, br] = face, [cols, rows] = [list(raw.panes)[0] ?? raw.panes ?? 1, list(raw.panes)[1] ?? 1].map(n => clamp(Math.round(Number(n) || 1), 1, 12));
      for (let i = 1; i < cols; i++) add(`${label} meneau`, 'frame', beam([...lerp(bl, br, i / cols).slice(0, 2), z], [...lerp(tl, tr, i / cols).slice(0, 2), z], .055), frame);
      for (let i = 1; i < rows; i++) add(`${label} traverse`, 'frame', beam([...lerp(bl, tl, i / rows).slice(0, 2), z], [...lerp(br, tr, i / rows).slice(0, 2), z], .055), frame);
    }
  }
  return { owner, face, door: raw.type === 'door' };
}

// Les baies relevées deviennent des éléments « Baie vitrée » de l'éditeur, posés devant leur façade.
export function glazingFrom(view, plan, volumes) {
  return list(plan.windows).map((raw, i) => {
    const box = list(raw?.box).map(Number);
    const corners = raw?.points?.length === 4 ? raw.points.map(p => [p[0] / 1000, p[1] / 1000])
      : box.length === 4 && box.every(Number.isFinite) ? [[box[0], box[3]], [box[0], box[1]], [box[2], box[1]], [box[2], box[3]]].map(p => p.map(v => v / 1000)) : null;
    const owner = volumes.find(item => item.name.toLowerCase() === String(raw?.on ?? '').toLowerCase()) ?? volumes[0];
    if (!corners || !owner) return null;
    const face = corners.map(([x, y]) => onPlane(view, x, y, owner.z)), origin = [face[0][0], face[0][1], owner.z + .07];
    const [cols, rows] = [list(raw.panes)[0] ?? 1, list(raw.panes)[1] ?? 1].map(n => clamp(Math.round(Number(n) || 1), 1, 8));
    return { type: 'glazing', name: `${raw.type === 'door' ? 'Porte' : 'Baie'} ${i + 1}`, position: origin.map(round),
      params: { points: face.map(p => [round(p[0] - origin[0]), round(p[1] - origin[1]), 0]), cols, rows, door: raw.type === 'door', variant: i % 5, ...(HEX.test(raw.color) ? { frameColor: raw.color } : {}) } };
  }).filter(Boolean);
}

// Terrasse : plancher à lames, poteaux, garde-corps, escalier, toit de véranda.
function deckOf(add, deck) {
  const { x, z, width, depth, height, name } = deck, x0 = x - width / 2, x1 = x + width / 2, z0 = z - depth / 2, z1 = z + depth / 2;
  const wood = skin('wood', deck.color), rail = deck.railing === 'metal' ? skin('metal') : skin('wood', deck.color);
  const slab = (a, b, low, high, far, near) => prism([[a, low, near], [b, low, near], [b, high, near], [a, high, near]], near - far);
  add(name, 'deck', slab(x0, x1, height - .14, height, z0, z1), wood);
  add(`${name} neige`, 'snow', slab(x0 + .05, x1 - .05, height, height + .03, z0, z1 - .25), SNOW);
  for (let v = z0 + .16; v < z1; v += .16) add(`${name} lame`, 'trim', beam([x0, height + .001, v], [x1, height + .001, v], .012), skin('darkwood'));
  const count = Math.max(1, Math.round(width / 2));
  for (let i = 0; i <= count; i++) for (const v of deck.balcony ? [] : [z0 + .1, z1 - .1]) add(`${name} poteau`, 'beam', beam([x0 + .08 + i * (width - .16) / count, 0, v], [x0 + .08 + i * (width - .16) / count, height - .12, v], .14), wood);
  const stairs = deck.stairs ? { a: x + deck.stairs.x - deck.stairs.width / 2, b: x + deck.stairs.x + deck.stairs.width / 2 } : null;
  if (deck.railing !== 'none') {
    const runs = [[[x0, z0], [x0, z1]], [[x1, z0], [x1, z1]], ...(stairs ? [[[x0, z1], [stairs.a, z1]], [[stairs.b, z1], [x1, z1]]] : [[[x0, z1], [x1, z1]]])];
    for (const [a, b] of runs) {
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < .3) continue;
      add(`${name} main courante`, 'beam', beam([a[0], height + 1, a[1]], [b[0], height + 1, b[1]], .08), rail);
      const bars = Math.max(1, Math.round(length / (deck.railing === 'metal' ? 1.1 : .24)));
      for (let i = 0; i <= bars; i++) add(`${name} barreau`, 'trim', beam([a[0] + (b[0] - a[0]) * i / bars, height, a[1] + (b[1] - a[1]) * i / bars], [a[0] + (b[0] - a[0]) * i / bars, height + 1, a[1] + (b[1] - a[1]) * i / bars], .03), rail);
    }
  }
  if (stairs && height > .15) {
    const steps = Math.max(1, Math.round(height / .18));
    for (let i = 0; i < steps; i++) add(`${name} marche`, 'deck', slab(stairs.a, stairs.b, height * (steps - i - 1) / steps, height * (steps - i) / steps - .02, z1 + i * .3, z1 + (i + 1) * .3), wood);
  }
  if (deck.canopy) {
    add(`${name} toit`, 'roof', slab(x0 - .15, x1 + .15, height + deck.canopy, height + deck.canopy + .16, z0, z1 + .15), skin('metal'));
    add(`${name} toit neige`, 'snow', slab(x0 - .1, x1 + .1, height + deck.canopy + .16, height + deck.canopy + .26, z0, z1 + .1), SNOW);
    for (let i = 0; i <= count; i++) add(`${name} poteau du toit`, 'beam', beam([x0 + .08 + i * (width - .16) / count, height, z1 - .08], [x0 + .08 + i * (width - .16) / count, height + deck.canopy, z1 - .08], .13), wood);
  }
}

// Repères des volumes pour le décor (intérieur, guirlandes, objets) et le bord du lac.
export const facadesOf = volumes => volumes.map(volume => {
  const [x0, x1] = span(volume), ys = volume.front.map(p => p[1]), floor = Math.max(0, Math.min(...ys)), height = Math.max(...ys) - floor;
  return { name: volume.name, z: volume.z, floor, x0, x1, block: { name: volume.name, x: round((x0 + x1) / 2), width: round(x1 - x0), depth: volume.depth, height: round(height), floor: round(floor), z: round(volume.z - volume.depth / 2) } };
});

// Les mètres déduits du dessin : le modèle vérifie tailles et pentes avant de construire.
export const describeVolumes = volumes => volumes.map(volume => {
  const { block } = facadesOf([volume])[0];
  const slopes = roofEdges(volume).map(([a, b]) => `${Math.round(Math.atan2(Math.abs(b[1] - a[1]), Math.abs(b[0] - a[0])) * 180 / Math.PI)}°`);
  return `${volume.name} : ${block.width} m de large, ${block.height} m de haut, ${volume.depth} m de profondeur, façade à ${round(Math.abs(volume.z))} m, toit ${slopes.join(' / ') || 'aucun'}`;
}).join(' ; ');

// steps : volumes, roofs, openings, details, decks — ce qui est déjà validé, cumulé dans un seul bloc.
export function houseModel(view, plan, steps = ['volumes', 'roofs', 'openings', 'details', 'decks']) {
  const decks = decksFrom(view, plan);
  const volumes = list(plan.volumes).map((raw, i) => volumeOf(view, raw, i, decks));
  if (!volumes.length) fail('Aucun volume dessiné : draw volumes:[{name, outline:[[x,y],…], depth, material}].');
  const meshes = [], lost = [], holes = [];
  const add = (name, kind, geometry, material) => meshes.push({ name, kind, material, ...geometry });
  const hostOf = raw => volumes.find(item => item.name.toLowerCase() === String(raw.on ?? '').toLowerCase()) ?? volumes[0];
  // Un volume dont les pans sont dessinés n'a pas de toit automatique.
  // Des pans détourés sur la photo remplacent tous les toits automatiques.
  const traced = list(plan.roofs).some(raw => raw?.polygon);
  const drawn = new Set(traced ? volumes : list(plan.roofs).filter(raw => raw?.surface).map(hostOf));
  if (steps.includes('openings')) list(plan.windows).forEach((raw, i) => { const made = openingOf(add, view, raw, i, volumes, lost); if (made) holes.push(made); });
  for (const volume of volumes) {
    const mine = holes.filter(hole => hole.owner === volume);
    const glazed = mine.filter(hole => !hole.door);
    // Derrière une vitre : un vide intérieur, pour voir la pièce au travers.
    const cuts = glazed.length ? [prism(inner(volume.front), volume.depth - .3).verts, ...glazed.map(hole => hole.face.map(p => [p[0], p[1], volume.z + .5]))] : [];
    add(volume.name, 'volume', { ...prism(volume.front, volume.depth), cuts: cuts.map((item, i) => i ? prism(item, 1.1) : cavity(item)) }, volume.material);
    const base = Math.min(...volume.front.map(p => p[1])), [left, right] = span(volume);
    if (base > .25) add(`Socle ${volume.name}`, 'base', prism([[left + .1, 0, volume.z - .1], [right - .1, 0, volume.z - .1], [right - .1, base, volume.z - .1], [left + .1, base, volume.z - .1]], volume.depth - .2), MATERIALS.darkwood);
    if (volume.material.boards) boards(add, volume, mine.map(hole => hole.face.map(p => [p[0], p[1]])));
    if (steps.includes('roofs') && volume.roof && !drawn.has(volume)) roofEdges(volume).forEach(([a, b], i) => roofSlab(add, a, b, volume.depth, volume.overhang, skin('metal', volume.roofColor, 'metal'), `Toit ${volume.name} ${i + 1}`));
  }
  if (steps.includes('roofs')) for (const [i, raw] of list(plan.roofs).entries()) {
    if (raw?.polygon) {
      // Le pan garde exactement la silhouette vue sur la photo, extrudé sur la profondeur de la maison.
      const corners = points(raw.polygon, 3, `Toit ${i + 1}, polygon`);
      const u = corners.reduce((s, p) => s + p[0], 0) / corners.length;
      const host = volumes.find(item => { const x = onPlane(view, u, .4, item.z)[0], [x0, x1] = span(item); return x >= x0 && x <= x1; }) ?? volumes[0];
      const z = host.z + .45 + i * .006, face = corners.map(([x, y]) => onPlane(view, x, y, z));
      add(`Pan ${i + 1}`, 'roof', prism(face, host.depth * .9), skin('metal', raw.color, 'metal'));
      // Neige : un bourrelet sur les arêtes du dessus, et une rive sombre dessous.
      const mid = face.reduce((s, p) => s + p[1], 0) / face.length;
      face.forEach((a, k) => {
        const b = face[(k + 1) % face.length], flat = Math.abs(b[1] - a[1]) < Math.abs(b[0] - a[0]) * 1.8;
        if (!flat) return;
        if ((a[1] + b[1]) / 2 >= mid) add(`Pan ${i + 1} neige`, 'snow', beam([a[0], a[1] + .03, z - .05], [b[0], b[1] + .03, z - .05], .08), SNOW);
        else add(`Pan ${i + 1} rive`, 'beam', beam([a[0], a[1], z + .02], [b[0], b[1], z + .02], .09), MATERIALS.metal);
      });
      continue;
    }
    if (raw?.surface) {
      // Pan de toit vu sur la photo : deux points du bord avant, puis deux du bord arrière.
      const [host, corners] = [hostOf(raw), points(raw.surface, 4, `Toit ${i + 1}, surface`)];
      const front = host.z + clamp(Number(raw.forward) || 0, -6, 6) + .2, back = front - clamp(Number(raw.depth) || host.depth, .5, 18);
      const under = corners.slice(0, 4).map(([x, y], k) => onPlane(view, x, y, k < 2 ? front : back)), over = under.map(p => [p[0], p[1] + .15, p[2]]);
      const metal = skin('metal', raw.color ?? host.roofColor, 'metal');
      const slab = (low, high) => ({ verts: [...low, ...high], faces: [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]] });
      add(`Pan ${i + 1}`, 'roof', slab(under, over), metal);
      add(`Pan ${i + 1} neige`, 'snow', slab(over, over.map(p => [p[0], p[1] + .07, p[2]])), SNOW);
      for (let k = 1; k < 14; k++) add(`Pan ${i + 1} joint`, 'trim', beam(lerp(over[0], over[1], k / 14).map((v, n) => v + (n === 1 ? .09 : 0)), lerp(over[3], over[2], k / 14).map((v, n) => v + (n === 1 ? .09 : 0)), .035), metal);
      continue;
    }
    const line = points(raw?.line, 2, `Toit ${i + 1}, line`), host = hostOf(raw);
    const z = host.z + clamp(Number(raw.forward) || 0, -6, 6);
    for (let k = 0; k + 1 < line.length; k++) roofSlab(add, onPlane(view, ...line[k], z), onPlane(view, ...line[k + 1], z), clamp(Number(raw.depth) || 2, .3, 18), clamp(Number(raw.overhang) || .15, 0, 2), skin('metal', raw.color, 'metal'), `Auvent ${i + 1}`);
  }
  if (steps.includes('details')) {
    const front = Math.max(...volumes.map(v => v.z));
    const planeFor = raw => (volumes.find(item => item.name.toLowerCase() === String(raw.on ?? '').toLowerCase())?.z ?? front) + clamp(Number(raw.forward) || 0, -8, 8);
    for (const [i, raw] of list(plan.beams).entries()) {
      const line = points(raw?.line, 2, `Poutre ${i + 1}, line`), z = planeFor(raw);
      for (let k = 0; k + 1 < line.length; k++) add(raw.name ?? `Poutre ${i + 1}`, 'beam', beam(onPlane(view, ...line[k], z), onPlane(view, ...line[k + 1], z), clamp(Number(raw.size) || .14, .03, .6)), skin(raw.material, raw.color, 'metal'));
    }
    for (const [i, raw] of list(plan.panels).entries()) {
      const z = planeFor(raw) + .04;
      add(raw.name ?? `Panneau ${i + 1}`, 'panel', prism(points(raw?.points, 3, `Panneau ${i + 1}, points`).map(([x, y]) => onPlane(view, x, y, z)), clamp(Number(raw.depth) || .12, .03, 8)), skin(raw.material, raw.color));
    }
  }
  if (steps.includes('decks')) decks.forEach(deck => {
    // Un balcon s'accroche à la façade qui est derrière lui.
    const host = deck.balcony && !(Number(list(plan.decks)[decks.indexOf(deck)]?.distance) > 0) && volumes.find(item => { const x = (span(item)[0] + span(item)[1]) / 2; return Math.abs(x - deck.x) < (span(item)[1] - span(item)[0]) / 2 + deck.width / 2; });
    deckOf(add, host ? { ...deck, z: host.z + deck.depth / 2, depth: Math.min(deck.depth, 1.6) } : deck);
  });
  return { meshes, volumes, holes: holes.length, lost };
}

// Coque « fidélité photo » : le contour du bâtiment et ses faces, extrudés chacun à sa profondeur. La photo
// est ensuite projetée dessus depuis la caméra, quelle que soit la forme (tours, murs courbes, biais).
export function shellModel(view, plan) {
  const { outline = [], faces = [] } = plan.shell ?? {};
  const all = [outline, ...faces.map(face => face.polygon)].flat().map(p => [p[0] / 1000, p[1] / 1000]);
  if (all.length < 4) fail('Aucun contour à monter.');
  // La distance vient du point bâti le plus bas.
  const low = all.reduce((a, b) => b[1] > a[1] ? b : a);
  const found = onGround(view, low[0], low[1], 0, 14)[2], near = found < -30 || found > -5 ? -12 : found;
  const meshes = [];
  const slab = (name, polygon, z, depth) => {
    const front = polygon.map(p => onPlane(view, p[0] / 1000, p[1] / 1000, z));
    meshes.push({ name, kind: 'shell', material: MATERIALS.wood, ...prism(front, depth) });
  };
  if (outline.length >= 4) slab('Silhouette', outline, near - 4, 3);
  faces.forEach((face, i) => slab(`${face.label} ${i + 1}`, face.polygon, near - 3 + face.layer * .75 + i * .004, face.layer >= 4 ? .4 : .7));
  return { meshes, distance: -near };
}

// Cadres sur la photo des pièces d'une étape : la comparaison zone par zone.
export function zonesOf(plan, step) {
  const frame = list => { const xs = list.map(p => p[0] / 1000), ys = list.map(p => p[1] / 1000); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
  const rows = {
    volumes: list(plan.volumes).map(v => ({ label: v.name ?? 'volume', box: frame(list(v.outline)) })),
    roofs: [...list(plan.volumes).map(v => { const b = frame(list(v.outline)); return { label: `toit ${v.name ?? ''}`, box: [b[0], b[1], b[2], b[1] + (b[3] - b[1]) * .5] }; }), ...list(plan.roofs).map((r, i) => ({ label: `auvent ${i + 1}`, box: frame(list(r.surface ?? r.line)) }))],
    openings: list(plan.windows).map((w, i) => ({ label: `${w.type === 'door' ? 'porte' : 'vitre'} ${i + 1}`, box: w.box?.length === 4 ? w.box.map(v => v / 1000) : frame(list(w.points)) })),
    decks: list(plan.decks).map((d, i) => ({ label: d.name ?? `terrasse ${i + 1}`, box: [d.left / 1000, (d.canopy_line ?? d.floor_line - 80) / 1000, d.right / 1000, d.base / 1000] })),
    details: [...list(plan.beams).map((b, i) => ({ label: b.name ?? `poutre ${i + 1}`, box: frame(list(b.line)) })), ...list(plan.panels).map((p, i) => ({ label: p.name ?? `panneau ${i + 1}`, box: frame(list(p.points)) }))]
  }[step] ?? [];
  return rows.filter(row => row.box.every(Number.isFinite)).slice(0, 8).map(({ label, box }) => ({ label, box: [box[0] - .01, box[1] - .01, box[2] + .01, box[3] + .01].map(v => round(clamp(v, 0, 1))) }));
}
