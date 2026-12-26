// Des plans DESSINÉS sur la photo vers la 3D. Le modèle pointe (0 à 1000) : horizon, façades, faîtes,
// vitres, rambardes, arbres, rive, guirlandes. Le code en déduit la caméra, les mètres et les places ;
// ce qui est construit se superpose donc au dessin, sans calcul laissé au modèle. Module pur.
import { makeView } from './photo-layout.js';
import { segmentScore, edgeThreshold, snapPath } from './snap.js';

const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };
const round = value => Math.round(value * 100) / 100 || 0;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const unit = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) / 1000 : fallback;
const list = value => Array.isArray(value) ? value : [];
const box4 = value => Array.isArray(value) && value.length === 4 && value.every(v => Number.isFinite(Number(v))) ? value.map(v => Number(v) / 1000) : null;

export function cameraFrom({ horizon = 550, camera_height: height = 2, fov = 48 } = {}) {
  const eye = clamp(Number(height) || 2, .8, 8), angle = clamp(Number(fov) || 48, 30, 75);
  const pitch = Math.atan((unit(horizon, .55) - .5) * 2 * Math.tan(angle * Math.PI / 360));
  return { position: [0, round(eye), 0], target: [0, round(eye + Math.tan(pitch) * 10), -10], fov: angle };
}

function ray(view, u, v) {
  const { forward, right, up, eye, tan, aspect } = view;
  const x = (u - .5) * 2 * tan * aspect, y = (.5 - v) * 2 * tan;
  return { eye, way: forward.map((f, i) => f + right[i] * x + up[i] * y) };
}
export function onPlane(view, u, v, z) {
  const { eye, way } = ray(view, u, v), t = (z - eye[2]) / way[2];
  return eye.map((e, i) => e + way[i] * t);
}
// Point du sol (hauteur y) vu en (u, v) ; au-dessus de l'horizon, on retient la distance donnée.
export function onGround(view, u, v, y = 0, fallback = 30) {
  const { eye, way } = ray(view, u, v), t = way[1] < -1e-4 ? (y - eye[1]) / way[1] : -1;
  if (t <= 0 || Math.abs(way[2] * t) > 90) return onPlane(view, u, v, -fallback);
  return eye.map((e, i) => e + way[i] * t);
}

export function makeDrawingView(plan, aspect) { return makeView(cameraFrom(plan), aspect); }

export function decksFrom(view, plan) {
  return list(plan.decks).map((raw, i) => {
    const left = unit(raw?.left), right = unit(raw?.right), front = unit(raw?.base);
    if (![left, right, front].every(Number.isFinite)) fail(`Terrasse ${i + 1} : left, right et base (y du pied du bord avant), de 0 à 1000.`);
    const middle = (left + right) / 2, given = Number(raw.distance) > 0, airborne = !given && onGround(view, middle, front, 0, 99)[2] === -99;
    const edge = given ? -Number(raw.distance) : airborne ? -15 : clamp(onGround(view, middle, front, 0, 14)[2], -34, -4);
    const floor = unit(raw.floor_line) === undefined ? .6 : clamp(onPlane(view, middle, unit(raw.floor_line), edge)[1], .1, 7);
    const balcony = raw.balcony ?? (airborne || floor > 2.4);
    const depth = clamp(Number(raw.depth) || 2.5, .6, 12), x0 = onPlane(view, left, front, edge)[0], x1 = onPlane(view, right, front, edge)[0];
    const stairs = !balcony && Array.isArray(raw.stairs) && raw.stairs.length >= 2 ? (() => {
      const a = onPlane(view, raw.stairs[0] / 1000, front, edge)[0], b = onPlane(view, raw.stairs[1] / 1000, front, edge)[0];
      return { x: round((a + b) / 2 - (x0 + x1) / 2), width: round(Math.max(.6, b - a)) };
    })() : undefined;
    const canopy = unit(raw.canopy_line) === undefined ? undefined : round(clamp(onPlane(view, (left + right) / 2, unit(raw.canopy_line), edge)[1] - floor, 1.6, 4.5));
    return { color: raw.color, canopy, balcony, left, right, name: raw.name ?? `Terrasse ${i + 1}`, x: round((x0 + x1) / 2), z: round(edge - depth / 2), width: round(x1 - x0), depth, height: round(floor), railing: raw.railing ?? 'wood', stairs };
  });
}

export function treesFrom(view, plan) {
  return list(plan.trees).map(raw => {
    const box = box4(raw?.box);
    if (!box) return null;
    const u = (box[0] + box[2]) / 2;
    // Pied caché ou au loin : la distance estimée fait foi.
    const distance = Number(raw.distance);
    const base = distance > 0 ? onPlane(view, u, box[3], -distance) : onGround(view, u, box[3], 0, 35);
    const top = onPlane(view, u, box[1], base[2]);
    return { kind: ['fir', 'pine', 'birch', 'baretree'].includes(raw.kind) ? raw.kind : 'fir', x: round(base[0]), z: round(base[2]), height: round(clamp(top[1], 1, 16)) };
  }).filter(Boolean);
}

// Guirlandes dessinées point par point, posées devant la façade ou la terrasse nommée.
export function garlandsFrom(view, plan, facades, decks) {
  return list(plan.garlands).map((raw, i) => {
    const points = list(raw?.points).filter(p => Array.isArray(p) && p.length === 2);
    if (points.length < 2) return null;
    const host = String(raw.on ?? '').toLowerCase();
    // Sans nom, la guirlande s'accroche à la terrasse dont elle suit le garde-corps.
    const u = points.reduce((s, p) => s + p[0], 0) / points.length, v = points.reduce((s, p) => s + p[1], 0) / points.length;
    const along = list(plan.decks).findIndex(d => u >= d.left && u <= d.right && v <= d.floor_line + 30 && v >= d.floor_line - 110);
    const deck = decks.find(d => String(d.name).toLowerCase() === host) ?? (host ? undefined : decks[along]), facade = facades.find(f => f.name.toLowerCase() === host);
    const z = deck ? deck.z + deck.depth / 2 + .08 : (facade ?? facades.slice().sort((a, b) => b.z - a.z)[0])?.z + .5;
    return { name: `Guirlande ${raw.name ?? i + 1}`.slice(0, 40), points: points.map(([u, v]) => { const spot = onPlane(view, u / 1000, v / 1000, z).map(round); spot[1] = Math.max(.35, spot[1]); return spot; }), colors: /green|vert/i.test(raw.color ?? '') ? 'warm' : raw.color, blink: raw.blink, greenery: raw.greenery !== false, sag: raw.sag ?? .12 };
  }).filter(Boolean);
}

const LARGEST = { wreath: .9, lantern: .7, adirondack: 1.3, chair: 1.1, stool: .8, firepit: 1.6 };
export function thingsFrom(view, plan, facades = [], decks = []) {
  const front = facades.slice().sort((a, b) => b.z - a.z)[0];
  return list(plan.objects).map(raw => {
    const box = box4(raw?.box);
    if (!box || !raw.kind) return null;
    const u = (box[0] + box[2]) / 2, kind = String(raw.kind), wall = /wreath|couronne/i.test(kind) && front;
    // Au-dessus du pied d'une terrasse et dans sa largeur : l'objet est posé sur son plancher.
    const deck = !wall && list(plan.decks).findIndex(d => d.floor_line && u * 1000 >= d.left && u * 1000 <= d.right && box[3] * 1000 <= d.floor_line + 8 && box[3] * 1000 >= d.floor_line - 120);
    const host = deck === false || deck < 0 ? null : decks[deck];
    const base = wall ? onPlane(view, u, box[3], front.z + .08) : host ? onPlane(view, u, box[3], host.z + host.depth / 2 - .4) : onGround(view, u, box[3], Number(raw.on_height) || 0, 14);
    if (host) base[1] = host.height;
    let width = Math.max(.1, onPlane(view, box[2], box[3], base[2])[0] - onPlane(view, box[0], box[3], base[2])[0]);
    let height = Math.max(.1, onPlane(view, u, box[1], base[2])[1] - onPlane(view, u, box[3], base[2])[1]);
    const limit = LARGEST[kind], shrink = limit ? Math.min(1, limit / Math.max(width, wall ? height : 0)) : 1;
    return { kind, name: String(raw.name ?? kind), position: base.map(round), width: round(width * shrink), height: round(height * shrink), color: raw.color };
  }).filter(Boolean);
}

// Lac : la rive dessinée donne le côté et le bord de l'eau.
export function lakeFrom(view, plan) {
  const traced = list(plan.water?.shore).filter(p => Array.isArray(p) && p.length === 2);
  // Contour complet : chaque point posé au sol ; ceux qui touchent le bord de l'image ne sont pas une berge.
  if (plan.water?.outline && traced.length > 2) return { side: 'outline', edge: 8, surface: plan.water.surface, reflection: plan.water.reflection, color: plan.water.color,
    shore: traced.map(([u, v]) => { const p = onGround(view, u / 1000, v / 1000, 0, 75); return [round(p[0]), round(p[2]), u <= 8 || u >= 992 || v >= 992 ? 1 : 0]; }) };
  const shore = traced.map(([u, v]) => onGround(view, u / 1000, v / 1000, 0, 30));
  if (!plan.water) return null;
  const side = ['front', 'left', 'right'].includes(plan.water.side) ? plan.water.side : 'right';
  const mean = axis => shore.reduce((sum, p) => sum + p[axis], 0) / shore.length;
  // Berge détaillée gardée telle quelle (les points derrière l'horizon sont ramenés à 30 m).
  return { side, shore: shore.length > 2 ? shore.map(p => [round(p[0]), round(p[2])]) : undefined, edge: shore.length ? round(side === 'front' ? mean(2) : Math.min(...shore.map(p => Math.abs(p[0])))) : side === 'front' ? 3 : 8, surface: plan.water.surface, reflection: plan.water.reflection, color: plan.water.color };
}

// Plan superposable à la photo : le modèle relit son propre dessin avant de construire.
export function sketch(plan) {
  const lines = [], add = (label, color, points) => lines.push({ label, color, points: points.map(p => p.map(v => Number(v) / 1000)) });
  const rect = (label, color, [a, b, c, d]) => add(label, color, [[a, b], [c, b], [c, d], [a, d], [a, b]]);
  if (plan.horizon !== undefined) add('horizon', '#ffffff', [[0, plan.horizon], [1000, plan.horizon]]);
  const shape = (label, color, points, close = true) => { if (list(points).length > 1) add(label, color, close ? [...points, points[0]] : points); };
  for (const v of list(plan.volumes)) shape(v.name ?? 'volume', '#ffd400', v.outline);
  for (const r of list(plan.roofs)) shape('auvent', '#b388ff', r?.line, false);
  for (const b of list(plan.beams)) shape('', '#ffffff', b?.line, false);
  for (const p of list(plan.panels)) shape(p?.name ?? '', '#c6a15b', p?.points);
  for (const w of list(plan.windows)) if (w?.box?.length === 4) rect('', '#00e5ff', w.box); else shape('', '#00e5ff', w?.points);
  for (const r of list(plan.roofs)) shape('toit', '#b388ff', r?.surface);
  for (const d of list(plan.decks)) add(d.name ?? 'terrasse', '#ff7a00', [[d.left, d.base], [d.right, d.base], ...(d.floor_line ? [[d.right, d.floor_line], [d.left, d.floor_line], [d.left, d.base]] : [])]);
  for (const t of list(plan.trees)) if (t?.box?.length === 4) rect(t.kind ?? 'arbre', '#35ff6a', t.box);
  for (const o of list(plan.objects)) if (o?.box?.length === 4) rect(o.kind ?? '', '#ff4fd8', o.box);
  for (const g of list(plan.garlands)) if (list(g.points).length > 1) add('', '#ff2d2d', g.points);
  if (list(plan.water?.shore).length > 1) add('rive', '#3a8cff', plan.water.shore);
  return lines;
}

// Ce qu'on voit à travers les vitres : chaque objet encadré est posé derrière la façade qui le couvre.
export function interiorFrom(view, plan, facades) {
  const rooms = new Map();
  for (const raw of list(plan.interior)) {
    const box = box4(raw?.box);
    if (!box || !raw.kind) continue;
    const u = (box[0] + box[2]) / 2, v = (box[1] + box[3]) / 2;
    const owner = facades.filter(f => { const x = onPlane(view, u, v, f.z)[0]; return x >= f.x0 && x <= f.x1; }).sort((a, b) => b.z - a.z)[0];
    if (!owner) continue;
    const inset = Math.min(owner.block.depth * .5, 1.6), z = owner.z - inset;
    const foot = onPlane(view, u, box[3], z), head = onPlane(view, u, box[1], z);
    const width = Math.max(.2, onPlane(view, box[2], v, z)[0] - onPlane(view, box[0], v, z)[0]);
    const item = { kind: String(raw.kind), x: round(foot[0] - owner.block.x), z: round(owner.block.depth / 2 - inset), y: round(Math.max(0, foot[1] - owner.floor)), width: round(width), height: round(Math.max(.15, head[1] - foot[1])), depth: round(Math.min(width, 1.2)), color: raw.color };
    if (!rooms.has(owner.name)) rooms.set(owner.name, { volume: owner.name, items: [] });
    rooms.get(owner.name).items.push(item);
  }
  return [...rooms.values()];
}

// Les sections données remplacent les anciennes ; le reste du plan est gardé.
export const SECTIONS = ['horizon', 'camera_height', 'fov', 'sky', 'mountains', 'volumes', 'roofs', 'beams', 'panels', 'windows', 'decks', 'chimneys', 'trees', 'forest', 'snow', 'water', 'interior', 'garlands', 'objects'];
export const mergePlan = (old, changes) => ({ ...old, ...Object.fromEntries(SECTIONS.filter(key => changes?.[key] !== undefined).map(key => [key, changes[key]])) });


// Tracés point par point : chacun a un nom (V = volume, R = toit, F = fenêtre, B = poutre, P = panneau).
const PATHS = [['V', 'volumes', ['outline'], true], ['R', 'roofs', ['surface', 'line'], null], ['F', 'windows', ['points'], true], ['B', 'beams', ['line'], false], ['P', 'panels', ['points'], true]];
const pathsOf = plan => PATHS.flatMap(([letter, section, keys, closed]) => list(plan[section]).map((item, i) => {
  const key = keys.find(k => Array.isArray(item?.[k]));
  return key ? { id: `${letter}${i + 1}`, section, i, key, closed: closed ?? key === 'surface', points: item[key], name: item.name ?? `${letter}${i + 1}` } : null;
})).filter(Boolean);

// Une fenêtre donnée par son cadre devient quatre points, comme les autres.
export const asPoints = changes => Array.isArray(changes?.windows) ? { ...changes, windows: changes.windows.map(w => {
  const b = w?.box;
  return !w?.points && b?.length === 4 ? { ...w, box: undefined, points: [[b[0], b[3]], [b[0], b[1]], [b[2], b[1]], [b[2], b[3]]] } : w;
}) } : changes;

const withPoints = (plan, path, points) => ({ ...plan, [path.section]: plan[path.section].map((item, i) => i === path.i ? { ...item, [path.key]: points } : item) });

// moves : [{ id: 'V1.3', to: [x, y] }] — la correction d'un seul point.
export function movePoints(plan, moves) {
  let out = plan;
  const missed = [];
  for (const move of list(moves)) {
    const [name, number] = String(move?.id ?? '').split('.'), path = pathsOf(out).find(item => item.id === name.toUpperCase()), j = Number(number) - 1;
    if (!path || !path.points[j] || !(move.to?.length === 2)) { missed.push(String(move?.id)); continue; }
    out = withPoints(out, path, path.points.map((p, k) => k === j ? move.to.map(Number) : p));
  }
  return { plan: out, missed };
}

// Aimant : seules les sections qui viennent d'être dessinées sont calées.
export function snapDrawing(plan, image, sections) {
  const threshold = edgeThreshold(image);
  let out = plan, moved = 0;
  for (const path of pathsOf(plan).filter(item => sections.includes(item.section))) {
    const points = path.points.map(p => [Number(p[0]), Number(p[1])]);
    if (points.length < 2 || points.some(p => !p.every(Number.isFinite))) continue;
    const snapped = snapPath(image, points, { closed: path.closed, threshold });
    // Ce qui était dessiné droit reste droit : un mur vertical ne doit pas se mettre à pencher.
    points.forEach((p, i) => {
      const j = (i + 1) % points.length;
      if (j === 0 && !path.closed) return;
      for (const axis of [0, 1]) if (Math.abs(points[j][axis] - p[axis]) <= 6) snapped[i][axis] = snapped[j][axis] = Math.round((snapped[i][axis] + snapped[j][axis]) / 2);
    });
    moved += snapped.filter((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]) > 1).length;
    out = withPoints(out, path, snapped);
  }
  return { plan: out, moved };
}

// Segments qui ne suivent aucun bord de la photo : les premiers à vérifier (le sol est souvent caché).
export function weakSegments(plan, image) {
  const threshold = edgeThreshold(image);
  return pathsOf(plan).flatMap(path => path.points.slice(0, path.closed ? undefined : -1).map((a, i) => {
    const j = (i + 1) % path.points.length, b = path.points[j];
    return { a: `${path.id}.${i + 1}`, b: `${path.id}.${j + 1}`, on: segmentScore(image, a, b, threshold).on, name: path.name };
  })).filter(item => item.on < .35).sort((x, y) => x.on - y.on).slice(0, 12);
}

// Cases de la loupe : chaque sommet, avec la direction de ses voisins. Murs et toits d'abord.
export function loupeItems(plan, sections) {
  return pathsOf(plan).filter(item => !sections || sections.includes(item.section)).filter(item => item.section !== 'beams')
    .flatMap(path => path.points.map((at, i) => {
      const n = path.points.length, near = [path.closed || i > 0 ? path.points[(i - 1 + n) % n] : null, path.closed || i < n - 1 ? path.points[(i + 1) % n] : null].filter(Boolean);
      return { id: `${path.id}.${i + 1}`, name: path.name, at, near };
    })).slice(0, 48);
}
