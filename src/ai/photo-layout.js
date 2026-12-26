// De la photo à la scène : le modèle désigne chaque objet par un cadre sur l'image (ce qu'il sait bien
// faire), les places, les tailles et les dimensions de la pièce sont calculées ici par rétroprojection.
// Cadre : [gauche, haut, droite, bas], de 0 à 1000 (ou de 0 à 1, ou en pixels). Module pur.

const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };
const round = value => Math.round(value * 1000) / 1000 || 0;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const unit = a => { const n = Math.hypot(...a) || 1; return a.map(v => v / n); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function normalizeBox(box, size = null) {
  let list = typeof box === 'string' ? box.match(/-?\d+(\.\d+)?/g) : box;
  if (!Array.isArray(list) || list.length !== 4 || list.some(v => !Number.isFinite(Number(v)))) fail(`box : quatre nombres [gauche, haut, droite, bas] de 0 à 1000 attendus, reçu ${JSON.stringify(box)}.`);
  list = list.map(Number);
  const top = Math.max(...list);
  const scale = top <= 1 ? [1, 1] : top <= 1000 ? [1000, 1000] : size ?? fail('box : utilisez des valeurs de 0 à 1000.');
  const [a, b, c, d] = list.map((v, i) => clamp(v / scale[i % 2], 0, 1));
  const out = [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];
  if (out[2] - out[0] < .004 || out[3] - out[1] < .004) fail(`box trop petite : ${JSON.stringify(box)}.`);
  return out;
}

// Repère de la caméra ; aspect = largeur / hauteur de la photo.
export function makeView(camera, aspect = 16 / 9) {
  const forward = unit(sub(camera.target, camera.position)), right = unit(cross(forward, [0, 1, 0])), up = cross(right, forward);
  return { eye: camera.position, forward, right, up, tan: Math.tan((camera.fov ?? 50) * Math.PI / 360), aspect };
}
const ray = (view, u, v) => add(add(view.forward, view.right, (2 * u - 1) * view.tan * view.aspect), view.up, (1 - 2 * v) * view.tan);

export function project(view, point) {
  const offset = sub(point, view.eye), depth = dot(offset, view.forward);
  if (depth <= .05) return null;
  return [(dot(offset, view.right) / depth / view.tan / view.aspect + 1) / 2, (1 - dot(offset, view.up) / depth / view.tan) / 2];
}
// Cadre sur l'image d'une boîte 3D.
export function projectBox(view, box) {
  const points = [0, 1, 2, 3, 4, 5, 6, 7].map(i => project(view, [0, 1, 2].map(k => (i >> k & 1 ? box.max : box.min)[k]))).filter(Boolean);
  if (!points.length) return null;
  return [Math.min(...points.map(p => p[0])), Math.min(...points.map(p => p[1])), Math.max(...points.map(p => p[0])), Math.max(...points.map(p => p[1]))];
}

// Point d'un rayon sur un plan « axe = valeur » ; null s'il part à l'opposé.
function hit(view, u, v, axis, value) {
  const direction = ray(view, u, v);
  const t = Math.abs(direction[axis]) < 1e-6 ? -1 : (value - view.eye[axis]) / direction[axis];
  return t > .05 ? { point: add(view.eye, direction, t), t } : null;
}

// Où se tient l'objet cadré, et sa taille réelle. on : floor | wall | ceiling ; base : hauteur du support.
export function locate(view, box, { on = 'floor', base = 0, room = null } = {}) {
  const [left, top, right, bottom] = box, u = (left + right) / 2;
  const half = room ? [room.width / 2, room.depth / 2] : [8, 8];
  let spot = null, wall = null;
  if (on === 'floor') spot = hit(view, u, bottom, 1, base)?.point;
  if (on === 'ceiling') spot = hit(view, u, top, 1, room?.height ?? 4)?.point;
  if (on === 'wall' || !spot || spot[2] < -half[1] - .5 || Math.abs(spot[0]) > half[0] + .5) {
    // Premier mur rencontré : le fond, la gauche ou la droite.
    const walls = [['back', 2, -half[1] + .08], ['left', 0, -half[0] + .08], ['right', 0, half[0] - .08]]
      .map(([name, axis, value]) => ({ name, ...hit(view, u, (top + bottom) / 2, axis, value) }))
      .filter(item => item.point && item.point[2] >= -half[1] - .1 && Math.abs(item.point[0]) <= half[0] + .1)
      .sort((a, b) => a.t - b.t);
    if (walls.length) { spot = walls[0].point; wall = walls[0].name; }
  }
  if (!spot) spot = hit(view, u, (top + bottom) / 2, 2, -half[1] / 2)?.point ?? [0, base, -2];
  // Taille à cette profondeur.
  const depth = Math.max(.3, dot(sub(spot, view.eye), view.forward));
  const width = (right - left) * 2 * view.tan * view.aspect * depth, height = (bottom - top) * 2 * view.tan * depth;
  const y = on === 'floor' && !wall ? base : on === 'ceiling' ? (room?.height ?? 4) - height : Math.max(0, spot[1] - height / 2);
  return { position: [round(spot[0]), round(Math.max(0, y)), round(spot[2])], width: round(width), height: round(height), wall,
    // Contre un mur latéral, la face regarde vers le centre de la pièce.
    yaw: wall === 'left' ? 90 : wall === 'right' ? -90 : 0 };
}

// Dimensions de la pièce d'après le mur du fond tel qu'il apparaît (haut : plafond, bas : sol).
export function measureRoom({ backWall, cameraHeight = 1.6, fov = 55, horizon = .5, aspect = 16 / 9 }) {
  const [left, top, right, bottom] = backWall;
  if (bottom <= horizon + .02) fail('back_wall : le bas du mur du fond (ligne du sol) doit être sous l’horizon de la photo.');
  const tan = Math.tan(fov * Math.PI / 360);
  const distance = clamp(cameraHeight / ((bottom - horizon) * 2 * tan), 3, 24);
  const width = clamp((right - left) * 2 * tan * aspect * distance, 4, 24);
  const height = clamp(cameraHeight + (horizon - top) * 2 * tan * distance, 2.4, 10);
  const depth = clamp(distance - 1.6, 4, 18);
  const shift = ((left + right) / 2 - .5) * 2 * tan * aspect * distance;
  const z = round(depth / 2 + 1.6);
  return {
    width: round(width), depth: round(depth), height: round(height),
    camera: { position: [round(-shift), round(cameraHeight), z], target: [round(-shift), round(cameraHeight - Math.tan(Math.atan((.5 - horizon) * 2 * tan)) * distance), round(z - distance)], fov }
  };
}

// Écart entre le cadre voulu et l'objet rendu : déplacement et échelle qui le corrigent.
export function alignment(view, target, box, { on = 'floor', base = 0, room = null } = {}) {
  const want = locate(view, target, { on, base, room });
  const seen = projectBox(view, box);
  if (!seen) return null;
  const have = locate(view, seen.map(v => clamp(v, 0, 1)), { on, base, room });
  const ratio = clamp((want.height / Math.max(.05, have.height) + want.width / Math.max(.05, have.width)) / 2, .5, 2);
  const move = [want.position[0] - have.position[0], on === 'wall' ? want.position[1] - have.position[1] : 0, want.position[2] - have.position[2]];
  const error = Math.max(...seen.map((v, i) => Math.abs(v - target[i])));
  return { move: move.map(v => round(clamp(v, -4, 4))), ratio: round(ratio), error: round(error) };
}
