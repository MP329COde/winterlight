// Placement assisté : l'IA dit « sur la table », « à gauche du fauteuil » ou « 8 copies en ligne »,
// les coordonnées sont calculées à partir des boîtes réelles des objets. Module pur.
// Boîte : { min: [x,y,z], max: [x,y,z] } en mètres.

const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };
const round = value => Math.round(value * 1000) / 1000 || 0;
const center = box => box.min.map((v, i) => (v + box.max[i]) / 2);
const size = box => box.min.map((v, i) => box.max[i] - v);
const vector = (value, name) => {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length !== 3 || value.some(v => !Number.isFinite(Number(v)))) fail(`${name} : trois nombres attendus.`);
  return value.map(Number);
};

// « left/right » et « front/back » sont vus depuis la caméra, ramenés à l'axe du monde le plus proche.
export function sideAxis(side, camera) {
  const [x, , z] = camera?.position ?? [0, 0, 5], [tx, , tz] = camera?.target ?? [0, 0, 0];
  const dx = tx - x, dz = tz - z;
  const forward = Math.abs(dz) >= Math.abs(dx) ? [2, Math.sign(dz) || -1] : [0, Math.sign(dx)];
  const right = forward[0] === 2 ? [0, -forward[1]] : [2, forward[1]];
  const axes = { right, left: [right[0], -right[1]], back: forward, front: [forward[0], -forward[1]] };
  return axes[side] ?? fail(`side : left, right, front ou back (reçu « ${side} »).`);
}

const yawTowards = (from, to) => round(Math.atan2(to[0] - from[0], to[2] - from[2]) * 180 / Math.PI);

// element : élément à déplacer ; box : sa boîte actuelle ; boxes : Map id → boîte des autres.
// args : { on: id|'floor', beside: id, side, gap, center: id, face: id|'camera'|[x,y,z], x, z }
export function placeElement(element, box, args, boxes, camera) {
  if (!box) fail(`Dimensions de « ${element.id} » inconnues.`);
  const other = key => boxes.get(key) ?? fail(`Élément « ${key} » introuvable (ids : ${[...boxes.keys()].join(', ')}).`);
  const gap = Number(args.gap ?? 0), dims = size(box);
  const goal = center(box);
  let bottom = box.min[1];
  if (args.beside) {
    const target = other(args.beside), [axis, sign] = sideAxis(args.side ?? 'right', camera);
    const middle = center(target);
    goal[0] = middle[0]; goal[2] = middle[2]; bottom = target.min[1];
    goal[axis] = (sign > 0 ? target.max[axis] : target.min[axis]) + sign * (dims[axis] / 2 + gap);
  }
  if (args.center) { const middle = center(other(args.center)); goal[0] = middle[0]; goal[2] = middle[2]; }
  if (args.on) {
    if (args.on === 'floor') bottom = 0;
    else {
      const support = other(args.on);
      bottom = support.max[1];
      if (!args.beside) { const middle = center(support); goal[0] = middle[0]; goal[2] = middle[2]; }
    }
  }
  // Décalages demandés par rapport au point calculé.
  goal[0] += Number(args.x ?? 0); goal[2] += Number(args.z ?? 0);
  const current = center(box);
  const position = [element.position[0] + goal[0] - current[0], element.position[1] + bottom - box.min[1] + Number(args.y ?? 0),
    element.position[2] + goal[2] - current[2]].map(round);
  const patch = { id: element.id, position };
  if (args.face !== undefined) {
    const to = args.face === 'camera' ? camera?.position ?? [0, 0, 5] : Array.isArray(args.face) ? vector(args.face, 'face') : center(other(args.face));
    patch.rotation = [element.rotation[0], yawTowards(position, to), element.rotation[2]];
  }
  return patch;
}

export const MAX_COPIES = 120;

// count : nombre total d'objets voulus, le modèle compris. Renvoie { updates, adds }.
// layout : line (step), grid (columns, step), circle (radius, center, faceCenter), stack (sur lui-même).
export function arrangeCopies(element, args, box) {
  const count = Math.round(Number(args.count));
  if (!(count >= 2 && count <= MAX_COPIES)) fail(`count : de 2 à ${MAX_COPIES}.`);
  const layout = args.layout ?? 'line';
  const dims = box ? size(box) : [.5, .5, .5];
  const gap = Number(args.gap ?? .1);
  const start = vector(args.start, 'start') ?? element.position;
  const step = vector(args.step, 'step') ?? [dims[0] + gap, 0, 0];
  let spots;
  if (layout === 'line') spots = Array.from({ length: count }, (_, i) => ({ position: start.map((v, k) => v + step[k] * i) }));
  else if (layout === 'stack') spots = Array.from({ length: count }, (_, i) => ({ position: [start[0], start[1] + (dims[1] + Number(args.gap ?? 0)) * i, start[2]] }));
  else if (layout === 'grid') {
    const columns = Math.max(1, Math.round(Number(args.columns ?? Math.ceil(Math.sqrt(count)))));
    const [sx, sz] = vector(args.step, 'step') ? [step[0], step[2]] : [dims[0] + gap, dims[2] + gap];
    spots = Array.from({ length: count }, (_, i) => ({ position: [start[0] + sx * (i % columns), start[1], start[2] + sz * Math.floor(i / columns)] }));
  } else if (layout === 'circle') {
    const middle = vector(args.center, 'center') ?? [0, start[1], 0];
    const radius = Number(args.radius ?? Math.max(1, (dims[0] + gap) * count / (2 * Math.PI)));
    spots = Array.from({ length: count }, (_, i) => {
      const angle = 2 * Math.PI * i / count;
      const position = [middle[0] + Math.sin(angle) * radius, start[1], middle[2] + Math.cos(angle) * radius];
      return { position, ...(args.faceCenter === false ? {} : { rotation: [element.rotation[0], yawTowards(position, middle), element.rotation[2]] }) };
    });
  } else fail('layout : line, grid, circle ou stack.');
  // Variations naturelles, reproductibles.
  const jitter = Math.max(0, Math.min(1, Number(args.jitter ?? 0)));
  const noise = (i, k) => { const v = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; };
  const items = spots.map((spot, i) => {
    const position = spot.position.map((v, k) => round(v + (jitter && k !== 1 ? noise(i, k) * jitter * .15 : 0)));
    const rotation = spot.rotation ?? element.rotation;
    return { position, rotation: jitter ? [rotation[0], round(rotation[1] + noise(i, 3) * jitter * 20), rotation[2]] : rotation };
  });
  const { id, name, ...copy } = element;
  return { updates: [{ id, ...items[0] }],
    adds: items.slice(1).map((spot, i) => ({ ...copy, ...spot, name: `${name || id} ${i + 2}`, params: { ...element.params } })) };
}

// Problèmes visibles d'une composition. items : [{ id, box, visible?, floating? }].
export function checkLayout(items) {
  const issues = [];
  const volume = box => size(box).reduce((a, v) => a * Math.max(v, .001), 1);
  const overlap = (a, b) => [0, 1, 2].reduce((total, k) => total * Math.max(0, Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k])), 1);
  const under = (a, b) => Math.min(a.max[0], b.max[0]) > Math.max(a.min[0], b.min[0]) && Math.min(a.max[2], b.max[2]) > Math.max(a.min[2], b.min[2])
    && Math.abs(a.min[1] - b.max[1]) < .05;
  const solid = items.filter(item => item.box && !item.flat);
  for (const item of solid) {
    const { box, id } = item;
    if (item.visible === false) issues.push(`${id} : hors du champ de la caméra.`);
    if (box.min[1] < -.08) issues.push(`${id} : enfoncé de ${round(-box.min[1])} m sous le sol.`);
    if (box.min[1] > .08 && !item.hanging && !solid.some(other => other !== item && under(box, other.box))) {
      issues.push(`${id} : à ${round(box.min[1])} m du sol sans appui sur un autre élément (normal seulement s’il repose sur le décor de base ou est suspendu).`);
    }
  }
  for (const [i, a] of solid.entries()) {
    for (const b of solid.slice(i + 1)) {
      const shared = overlap(a.box, b.box) / Math.min(volume(a.box), volume(b.box));
      if (shared > .35) issues.push(`${a.id} et ${b.id} se chevauchent (${Math.round(shared * 100)} %).`);
    }
  }
  return issues.slice(0, 20);
}
