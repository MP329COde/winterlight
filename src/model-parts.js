// Objets 3D décrits en données (content/recipes/<id>.json) : une « recette » est une liste de
// pièces. Le même format sert à l'atelier 3D, aux IA (build_model), à Blender
// (tools/blender/winterlight_bridge.py) et à l'export .glb (model-glb.js).
// Module sans DOM ni WebGL. Mètres, y vers le haut, angles en degrés (ordre XYZ de three.js).
import { BufferAttribute, BufferGeometry, ConeGeometry, BoxGeometry, CylinderGeometry, Euler, LatheGeometry, Matrix4,
  ShapeUtils, SphereGeometry, Vector2, Vector3 } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ID_PATTERN } from './scene-data.js';
import { FINISHES } from './finishes.js';

export const SHAPES = {
  box: 'Boîte', sphere: 'Sphère', cylinder: 'Cylindre', cone: 'Cône', torus: 'Anneau', plane: 'Plan',
  lathe: 'Profil tourné', tube: 'Tube', star: 'Étoile', extrude: 'Contour extrudé'
};
export const MAX_PARTS = 200;
export const MAX_REPEAT = 64;
const MAX_POINTS = 200;
const COLOR = /^#[0-9a-f]{6}$/i;

const SMOOTH_SHAPES = new Set(['sphere', 'torus', 'lathe', 'tube']);
const DOUBLE_SIDED = new Set(['plane', 'lathe', 'tube']);

export const PART_DEFAULTS = {
  size: [1, 1, 1], position: [0, 0, 0], rotation: [0, 0, 0], color: '#cccccc', roughness: .6, metalness: 0,
  emissive: '#000000', emissiveIntensity: 1, bevel: 0, segments: 32, opacity: 1
};
const RANGES = {
  roughness: [0, 1], metalness: [0, 1], emissiveIntensity: [0, 20], bevel: [0, 2], segments: [3, 128], radius: [.001, 5], sides: [3, 32], inner: [.05, .95], opacity: [.05, 1]
};
export const SHAPE_DEFAULTS = {
  lathe: { profile: [[0, 0], [.12, 0], [.05, .1], [.04, .3], [.1, .42]] },
  tube: { points: [[0, 0, 0], [0, .3, 0], [.1, .4, 0]], radius: .02 },
  star: { sides: 5, inner: .45 },
  extrude: { outline: [[-.2, -.2], [.2, -.2], [0, .2]] }
};

export class RecipeError extends Error {
  constructor(errors) {
    super(`Objet 3D invalide :\n- ${errors.join('\n- ')}`);
    this.name = 'RecipeError';
    this.status = 400;
    this.errors = errors;
  }
}

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const round = value => Math.round(value * 10000) / 10000 || 0;
export const defaultSmooth = shape => SMOOTH_SHAPES.has(shape);

// Les IA envoient souvent des nombres en texte : ils sont acceptés.
function number(value) {
  const result = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof result === 'number' && Number.isFinite(result) ? round(result) : null;
}

function tuple(value, length, label, errors, { min = -100, max = 100 } = {}) {
  const list = Array.isArray(value) && value.length === length ? value.map(number) : null;
  if (!list || list.some(v => v === null || v < min || v > max)) {
    errors.push(`${label} : ${length} nombres entre ${min} et ${max} attendus.`);
    return null;
  }
  return list;
}

function pointList(value, length, minimum, label, errors) {
  if (!Array.isArray(value) || value.length < minimum || value.length > MAX_POINTS) {
    errors.push(`${label} : de ${minimum} à ${MAX_POINTS} points attendus.`);
    return null;
  }
  const list = value.map((point, i) => tuple(point, length, `${label}[${i}]`, errors));
  return list.every(Boolean) ? list : null;
}

export function validatePart(raw, label = 'pièce', errors = []) {
  if (!isObject(raw)) { errors.push(`${label} : un objet est attendu.`); return null; }
  const shape = raw.shape ?? 'box';
  if (!Object.hasOwn(SHAPES, shape)) { errors.push(`${label} : forme « ${shape} » inconnue (${Object.keys(SHAPES).join(', ')}).`); return null; }
  const part = { shape };
  if (typeof raw.name === 'string' && raw.name.trim()) part.name = raw.name.trim().slice(0, 40);
  for (const key of ['size', 'position', 'rotation']) {
    if (raw[key] === undefined) continue;
    const range = key === 'size' ? { min: .001, max: 50 } : key === 'rotation' ? { min: -3600, max: 3600 } : undefined;
    const value = tuple(raw[key], 3, `${label}.${key}`, errors, range);
    if (value) part[key] = value;
  }
  for (const key of ['color', 'emissive']) {
    if (raw[key] === undefined || raw[key] === null || raw[key] === '') continue;
    if (COLOR.test(raw[key])) part[key] = raw[key].toLowerCase();
    else errors.push(`${label}.${key} : couleur #rrggbb attendue.`);
  }
  for (const [key, [min, max]] of Object.entries(RANGES)) {
    if (raw[key] === undefined) continue;
    const value = number(raw[key]);
    if (value === null || value < min || value > max) errors.push(`${label}.${key} : nombre entre ${min} et ${max} attendu.`);
    else part[key] = key === 'segments' || key === 'sides' ? Math.round(value) : value;
  }
  if (typeof raw.smooth === 'boolean') part.smooth = raw.smooth;
  if (Object.hasOwn(FINISHES, raw.finish)) part.finish = raw.finish;
  // Texture photo ou fabriquée (tools/textures.mjs) : elle remplace la matière procédurale.
  if (/^[a-z0-9_-]{2,60}$/i.test(raw.texture ?? '') && raw.texture !== 'none') part.texture = raw.texture;
  if (shape === 'lathe') {
    const profile = pointList(raw.profile, 2, 2, `${label}.profile`, errors);
    if (profile) part.profile = profile.map(([r, y]) => [Math.max(0, r), y]);
  }
  if (shape === 'tube') {
    const points = pointList(raw.points, 3, 2, `${label}.points`, errors);
    if (points) {
      if (points.some((p, i) => i && p.every((v, k) => v === points[i - 1][k]))) errors.push(`${label}.points : deux points consécutifs identiques.`);
      else part.points = points;
    }
  }
  if (shape === 'extrude') {
    const outline = pointList(raw.outline, 2, 3, `${label}.outline`, errors);
    if (outline) part.outline = outline;
  }
  if (raw.repeat !== undefined && raw.repeat !== null) {
    const repeat = isObject(raw.repeat) ? raw.repeat : {};
    const count = number(repeat.count);
    if (count === null || count < 1 || count > MAX_REPEAT) errors.push(`${label}.repeat.count : de 1 à ${MAX_REPEAT} copies.`);
    else if (count > 1) {
      part.repeat = { count: Math.round(count) };
      if (repeat.around) part.repeat.around = true;
      else {
        const offset = tuple(repeat.offset ?? [0, 0, 0], 3, `${label}.repeat.offset`, errors);
        if (offset) part.repeat.offset = offset;
      }
    }
  }
  return part;
}

// Recette complète ; les clés inconnues sont ignorées (réponses d'IA), les valeurs fausses refusées.
export function validateRecipe(raw, { expectedId } = {}) {
  if (!isObject(raw)) throw new RecipeError(['un objet JSON est attendu.']);
  const errors = [], data = {};
  if (typeof raw.id !== 'string' || !ID_PATTERN.test(raw.id) || raw.id.length > 60) errors.push(`id « ${raw.id} » invalide (minuscules, chiffres et tirets, 60 caractères au plus).`);
  else if (expectedId !== undefined && raw.id !== expectedId) errors.push(`l’id « ${raw.id} » ne correspond pas au fichier « ${expectedId} ».`);
  else data.id = raw.id;
  const name = typeof raw.name === 'string' ? { fr: raw.name } : raw.name;
  if (!isObject(name) || typeof name.fr !== 'string' || !name.fr.trim() || name.fr.length > 80 || /[<>]/.test(name.fr)) {
    errors.push('name.fr est obligatoire (80 caractères au plus, sans < ni >).');
  } else {
    data.name = { fr: name.fr.trim() };
    if (typeof name.en === 'string' && name.en.trim() && !/[<>]/.test(name.en)) data.name.en = name.en.trim().slice(0, 80);
  }
  if (!Array.isArray(raw.parts) || !raw.parts.length || raw.parts.length > MAX_PARTS) errors.push(`parts : de 1 à ${MAX_PARTS} pièces.`);
  else data.parts = raw.parts.map((part, i) => validatePart(part, `parts[${i}]`, errors));
  if (errors.length) throw new RecipeError(errors);
  return data;
}

export const serializeRecipe = (raw, options) => `${JSON.stringify(validateRecipe(raw, options), null, 2)}\n`;

// --- Géométrie ---------------------------------------------------------------------------

function fromArrays(positions, indices) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  if (indices) geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// Prisme droit d'un contour [x, z], centré sur y = 0 (faces séparées : arêtes nettes).
function prism(outline, height) {
  let points = outline.map(([x, z]) => new Vector2(x, z));
  if (ShapeUtils.area(points) > 0) points = points.reverse(); // sens qui oriente les côtés vers l'extérieur
  const faces = ShapeUtils.triangulateShape(points, []);
  const positions = [], top = height / 2, bottom = -height / 2;
  const push = (p, y) => positions.push(p.x, y, p.y);
  for (const [a, b, c] of faces) {
    const [pa, pb, pc] = [points[a], points[b], points[c]];
    // Normale vers +y si (pb-pa)×(pc-pa) est négatif dans le plan (x, z).
    const up = (pb.x - pa.x) * (pc.y - pa.y) - (pb.y - pa.y) * (pc.x - pa.x) < 0;
    for (const p of up ? [pa, pb, pc] : [pa, pc, pb]) push(p, top);
    for (const p of up ? [pa, pc, pb] : [pa, pb, pc]) push(p, bottom);
  }
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    push(a, bottom); push(b, bottom); push(b, top);
    push(a, bottom); push(b, top); push(a, top);
  }
  return fromArrays(positions);
}

export function starOutline(sides, inner, width, depth) {
  return Array.from({ length: sides * 2 }, (_, i) => {
    const angle = Math.PI * i / sides, radius = i % 2 ? inner : 1;
    return [Math.sin(angle) * radius * width / 2, -Math.cos(angle) * radius * depth / 2];
  });
}

// Tube le long d'une ligne brisée, 12 côtés, extrémités fermées (mêmes anneaux que dans Blender).
function tube(points, radius) {
  const list = points.map(p => new Vector3(...p)), sides = 12, positions = [], indices = [];
  let side = null;
  list.forEach((point, i) => {
    const direction = list[Math.min(i + 1, list.length - 1)].clone().sub(list[Math.max(i - 1, 0)]);
    if (direction.lengthSq() < 1e-12) direction.set(0, 1, 0);
    direction.normalize();
    const reference = side ?? (Math.abs(direction.y) < .9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0));
    side = reference.clone().addScaledVector(direction, -reference.dot(direction)).normalize();
    const other = direction.clone().cross(side);
    for (let k = 0; k < sides; k++) {
      const a = 2 * Math.PI * k / sides;
      const p = point.clone().addScaledVector(side, Math.cos(a) * radius).addScaledVector(other, Math.sin(a) * radius);
      positions.push(p.x, p.y, p.z);
    }
  });
  for (let i = 0; i < list.length - 1; i++) {
    for (let k = 0; k < sides; k++) {
      const a = i * sides + k, b = i * sides + (k + 1) % sides;
      indices.push(a, b, b + sides, a, b + sides, a + sides);
    }
  }
  const last = (list.length - 1) * sides;
  for (let k = 1; k < sides - 1; k++) indices.push(0, k + 1, k, last, last + k, last + k + 1);
  return fromArrays(positions, indices);
}

function torus(size, segments) {
  const tubeRadius = Math.max(.002, size[1] / 2), major = Math.max(size[0] / 2 - tubeRadius, tubeRadius), sides = 16;
  const positions = [], normals = [], indices = [];
  for (let i = 0; i < segments; i++) {
    const a = 2 * Math.PI * i / segments;
    for (let k = 0; k < sides; k++) {
      const b = 2 * Math.PI * k / sides, r = major + tubeRadius * Math.cos(b);
      positions.push(r * Math.cos(a), tubeRadius * Math.sin(b), -r * Math.sin(a));
      normals.push(Math.cos(b) * Math.cos(a), Math.sin(b), -Math.cos(b) * Math.sin(a));
    }
  }
  for (let i = 0; i < segments; i++) {
    for (let k = 0; k < sides; k++) {
      const a = i * sides + k, b = ((i + 1) % segments) * sides + k;
      const c = ((i + 1) % segments) * sides + (k + 1) % sides, d = i * sides + (k + 1) % sides;
      indices.push(a, b, c, a, c, d);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setIndex(indices);
  return geometry;
}

// Géométrie d'une pièce, centrée sur son origine (comme dans Blender).
export function buildPartGeometry(part) {
  const [w, h, d] = part.size ?? PART_DEFAULTS.size;
  const segments = part.segments ?? PART_DEFAULTS.segments, bevel = Math.min(part.bevel ?? 0, Math.min(w, h, d) * .45);
  let geometry;
  switch (part.shape) {
    case 'sphere': geometry = new SphereGeometry(.5, segments, Math.max(3, segments >> 1)).scale(w, h, d); break;
    case 'cylinder':
      if (bevel > 0) {
        const profile = [new Vector2(0, -h / 2)];
        const rx = w / 2 - bevel, ry = h / 2 - bevel;
        for (let i = 0; i <= 3; i++) { const a = -Math.PI / 2 + i * Math.PI / 6; profile.push(new Vector2(rx + bevel * Math.cos(a), -ry + bevel * Math.sin(a))); }
        for (let i = 0; i <= 3; i++) { const a = i * Math.PI / 6; profile.push(new Vector2(rx + bevel * Math.cos(a), ry + bevel * Math.sin(a))); }
        profile.push(new Vector2(0, h / 2));
        geometry = new LatheGeometry(profile, segments).scale(1, 1, d / w);
      } else geometry = new CylinderGeometry(.5, .5, 1, segments).scale(w, h, d);
      break;
    case 'cone': geometry = new ConeGeometry(.5, 1, segments).scale(w, h, d); break;
    case 'torus': geometry = torus(part.size ?? PART_DEFAULTS.size, segments); break;
    case 'plane': geometry = fromArrays([-w / 2, 0, d / 2, w / 2, 0, d / 2, w / 2, 0, -d / 2, -w / 2, 0, -d / 2], [0, 1, 2, 0, 2, 3]); break;
    case 'lathe': geometry = new LatheGeometry((part.profile ?? SHAPE_DEFAULTS.lathe.profile).map(([r, y]) => new Vector2(r, y)), segments); break;
    case 'tube': geometry = tube(part.points ?? SHAPE_DEFAULTS.tube.points, part.radius ?? SHAPE_DEFAULTS.tube.radius); break;
    case 'star': geometry = prism(starOutline(part.sides ?? 5, part.inner ?? .45, w, d), h); break;
    case 'extrude': geometry = prism(part.outline ?? SHAPE_DEFAULTS.extrude.outline, h); break;
    default: geometry = bevel > 0 ? new RoundedBoxGeometry(w, h, d, 3, bevel) : new BoxGeometry(w, h, d);
  }
  // Facettes nettes demandées sur une forme courbe (ou par défaut sur cylindre et cône).
  const smooth = part.smooth ?? (defaultSmooth(part.shape) || bevel > 0);
  if (!smooth && ['sphere', 'cylinder', 'cone', 'torus', 'lathe', 'tube'].includes(part.shape)) {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    flat.computeVertexNormals();
    return flat;
  }
  return geometry;
}

export const isDoubleSided = part => DOUBLE_SIDED.has(part.shape);

// Matrice de chaque copie d'une pièce (répétition en ligne ou en cercle autour de l'axe vertical).
export function partMatrices(part) {
  const rotation = (part.rotation ?? PART_DEFAULTS.rotation).map(v => v * Math.PI / 180);
  const local = new Matrix4().makeRotationFromEuler(new Euler(...rotation, 'XYZ'));
  local.setPosition(...(part.position ?? PART_DEFAULTS.position));
  const count = part.repeat?.count ?? 1;
  return Array.from({ length: count }, (_, i) => {
    if (part.repeat?.around) return new Matrix4().makeRotationY(2 * Math.PI * i / count).multiply(local);
    const [x, y, z] = part.repeat?.offset ?? [0, 0, 0];
    return new Matrix4().makeTranslation(x * i, y * i, z * i).multiply(local);
  });
}

// Boîte englobante et nombre de triangles d'une recette (affichés par l'atelier et les IA).
export function recipeStats(recipe) {
  const min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity), point = new Vector3();
  let triangles = 0;
  for (const part of recipe.parts) {
    const geometry = buildPartGeometry(part), position = geometry.getAttribute('position');
    const matrices = partMatrices(part);
    triangles += (geometry.index ? geometry.index.count : position.count) / 3 * matrices.length;
    for (const matrix of matrices) {
      for (let i = 0; i < position.count; i++) { point.fromBufferAttribute(position, i).applyMatrix4(matrix); min.min(point); max.max(point); }
    }
    geometry.dispose();
  }
  return { triangles: Math.round(triangles), size: max.clone().sub(min).toArray().map(round), min: min.toArray().map(round) };
}
