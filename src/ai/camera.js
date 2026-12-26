// L'angle de vue est calculé, pas deviné. Deux outils : retrouver la caméra d'une photo à partir des coins
// du mur du fond et du point de fuite, et cadrer des sujets pour qu'ils remplissent l'image. Module pur.
import { makeView, project } from './photo-layout.js';

const round = value => Math.round(value * 1000) / 1000 || 0;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const radians = degrees => degrees * Math.PI / 180;

// Recherche du minimum sans dérivées (Nelder-Mead).
function minimize(cost, start, step, rounds = 1400) {
  let simplex = [start, ...start.map((_, i) => start.map((v, k) => k === i ? v + step[i] : v))].map(point => ({ point, value: cost(point) }));
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  for (let n = 0; n < rounds; n++) {
    simplex.sort((a, b) => a.value - b.value);
    const worst = simplex.at(-1), centre = start.map((_, i) => simplex.slice(0, -1).reduce((sum, item) => sum + item.point[i], 0) / (simplex.length - 1));
    const attempt = t => { const point = mix(centre, worst.point, t); return { point, value: cost(point) }; };
    let next = attempt(-1);
    if (next.value < simplex[0].value) { const further = attempt(-2); if (further.value < next.value) next = further; }
    else if (next.value >= simplex.at(-2).value) next = attempt(.5);
    if (next.value < worst.value) simplex[simplex.length - 1] = next;
    else simplex = simplex.map((item, i) => i ? (point => ({ point, value: cost(point) }))(mix(simplex[0].point, item.point, .5)) : item);
  }
  return simplex.sort((a, b) => a.value - b.value)[0];
}

const view = (p, aspect) => {
  const [x, y, z, yaw, pitch, fov] = p;
  const forward = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
  return makeView({ position: [x, y, z], target: [x + forward[0], y + forward[1], z + forward[2]], fov }, aspect);
};

export const CORNERS = ['floor_left', 'floor_right', 'ceiling_left', 'ceiling_right'];

// corners : points [u, v] (0..1) des quatre coins du mur du fond (ceux visibles suffisent, deux au moins) ;
// vanishing : point [u, v] vers lequel convergent les lignes qui s'éloignent (parquet, poutres, murs de côté).
export function solveCamera({ corners = {}, vanishing = null, cameraHeight = null, fov = null, aspect = 16 / 9 }) {
  const seen = CORNERS.filter(name => Array.isArray(corners[name]));
  if (seen.length < 2) throw Object.assign(new Error('corners : au moins deux coins du mur du fond (floor_left, floor_right, ceiling_left, ceiling_right) en [x, y] de 0 à 1000.'), { status: 400 });
  const corner = (name, width, height, back) => [name.endsWith('left') ? -width / 2 : width / 2, name.startsWith('floor') ? 0 : height, back];
  // Inconnues : position, lacet, tangage, focale, largeur, hauteur, profondeur.
  const cost = p => {
    const [x, y, , yaw, pitch, f, width, height, depth] = p;
    const eye = view(p, aspect);
    let total = 0;
    for (const name of seen) {
      const at = project(eye, corner(name, width, height, -depth / 2));
      total += at ? ((at[0] - corners[name][0]) ** 2 + (at[1] - corners[name][1]) ** 2) * 100 : 100;
    }
    if (vanishing) {
      const far = project(eye, [eye.eye[0], eye.eye[1], -1000]);
      total += far ? ((far[0] - vanishing[0]) ** 2 + (far[1] - vanishing[1]) ** 2) * 100 : 100;
    } else total += yaw ** 2 * .3 + pitch ** 2 * 1.5;
    // Ce qui est vraisemblable départage les solutions équivalentes à l'image.
    total += ((y - (cameraHeight ?? 1.6)) / (cameraHeight ? .15 : .8)) ** 2 * .04 + ((f - (fov ?? 55)) / (fov ? 4 : 14)) ** 2 * .04
      + ((p[2] - depth / 2 - 1) / 1.2) ** 2 * .02 + (x / 4) ** 2 * .02 + ((height - 3.2) / 4) ** 2 * .02 + ((width - 9) / 9) ** 2 * .02;
    // Bornes : pièce et focale plausibles.
    for (const [value, low, high] of [[y, .6, 5], [f, 28, 85], [width, 3, 24], [height, 2.3, 10], [depth, 3, 18], [yaw, -.8, .8], [pitch, -.7, .5]]) total += (Math.max(0, low - value) + Math.max(0, value - high)) ** 2 * 10;
    return total;
  };
  const start = [0, cameraHeight ?? 1.6, 6, 0, 0, fov ?? 55, 9, 3.4, 8], step = [1.5, .5, 2, .2, .12, 8, 3, 1, 2];
  let best = minimize(cost, start, step);
  // Relances : la première descente peut s'arrêter dans un creux.
  for (const k of [-.6, .6]) {
    const other = minimize(cost, best.point.map((v, i) => v + step[i] * k), step);
    if (other.value < best.value) best = other;
  }
  best = minimize(cost, best.point, step.map(v => v / 4));
  const [x, y, z, yaw, pitch, f, width, height, depth] = best.point;
  const eye = view(best.point, aspect);
  const reach = Math.max(2, z + depth * .15);
  const error = Math.sqrt(seen.reduce((sum, name) => {
    const at = project(eye, corner(name, width, height, -depth / 2)) ?? [9, 9];
    return sum + (at[0] - corners[name][0]) ** 2 + (at[1] - corners[name][1]) ** 2;
  }, 0) / seen.length);
  return {
    width: round(width), height: round(height), depth: round(depth), error: round(error),
    angle: round(yaw * 180 / Math.PI),
    camera: { position: [round(x), round(y), round(z)], target: eye.forward.map((v, i) => round([x, y, z][i] + v * reach)), fov: round(f) }
  };
}

export const ANGLES = ['front', 'three_quarter_left', 'three_quarter_right', 'low', 'high', 'wide', 'close'];
// [lacet (°, positif : la caméra passe à droite), élévation (°), focale, marge]
const SHOTS = { front: [0, 8, 45, 1.12], three_quarter_left: [-32, 14, 45, 1.12], three_quarter_right: [32, 14, 45, 1.12], low: [0, 1.5, 50, 1.1], high: [0, 30, 46, 1.15], wide: [0, 12, 58, 1.3], close: [0, 6, 36, 1.02] };

// Place la caméra pour que les boîtes visées remplissent l'image sans en sortir.
export function frameCamera(boxes, { angle = 'front', aspect = 16 / 9, inside = null } = {}) {
  if (!boxes.length) throw Object.assign(new Error('Rien à cadrer.'), { status: 400 });
  const min = [0, 1, 2].map(k => Math.min(...boxes.map(box => box.min[k]))), max = [0, 1, 2].map(k => Math.max(...boxes.map(box => box.max[k])));
  const [turn, lift, fov, margin] = SHOTS[angle] ?? SHOTS.front;
  const centre = [0, 1, 2].map(k => (min[k] + max[k]) / 2);
  // Le regard vise un peu sous le milieu : le sol occupe le bas de l'image sans manger le sujet.
  const target = [centre[0], min[1] + (max[1] - min[1]) * .45, centre[2]];
  const direction = [Math.sin(radians(turn)) * Math.cos(radians(lift)), Math.sin(radians(lift)), Math.cos(radians(turn)) * Math.cos(radians(lift))];
  const at = distance => target.map((v, i) => v + direction[i] * distance);
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(i => [0, 1, 2].map(k => (i >> k & 1 ? max : min)[k]));
  const fits = distance => {
    const eye = makeView({ position: at(distance), target, fov }, aspect);
    const edge = .5 / margin;
    return corners.every(point => { const p = project(eye, point); return p && Math.abs(p[0] - .5) <= edge && Math.abs(p[1] - .5) <= edge; });
  };
  let low = .5, high = 60;
  for (let i = 0; i < 40; i++) { const mid = (low + high) / 2; if (fits(mid)) high = mid; else low = mid; }
  let position = at(high);
  position[1] = Math.max(.4, position[1]);
  // Dans une pièce, on reste entre les murs (le côté caméra est ouvert).
  if (inside) position = [clamp(position[0], -inside.width / 2 + .3, inside.width / 2 - .3), clamp(position[1], .8, inside.height - .2), Math.min(position[2], inside.depth / 2 + 2)];
  return { position: position.map(round), target: target.map(round), fov };
}

export const CAMERA_STEPS = { turn_left: { orbit: -20 }, turn_right: { orbit: 20 }, higher: { rise: 12 }, lower: { rise: -12 }, closer: { dolly: .75 }, farther: { dolly: 1.35 }, zoom_in: { fov: -10 }, zoom_out: { fov: 10 }, front: { front: true } };

// Mouvement net autour du point regardé : orbit et rise en degrés, dolly en facteur de distance, fov en degrés.
export function moveCamera(camera, { orbit = 0, rise = 0, dolly = 1, fov = 0, front = false } = {}) {
  const target = camera.target ?? [0, 1.5, 0];
  const offset = camera.position.map((v, i) => v - target[i]);
  const distance = Math.hypot(...offset) || 6;
  let yaw = front ? 0 : Math.atan2(offset[0], offset[2]) + radians(orbit);
  const pitch = clamp((front ? radians(5) : Math.asin(clamp(offset[1] / distance, -1, 1))) + radians(rise), radians(-10), radians(70));
  const reach = clamp(distance * dolly, 1, 60);
  const position = [target[0] + Math.sin(yaw) * Math.cos(pitch) * reach, target[1] + Math.sin(pitch) * reach, target[2] + Math.cos(yaw) * Math.cos(pitch) * reach];
  position[1] = Math.max(.3, position[1]);
  return { position: position.map(round), target: target.map(round), fov: clamp((camera.fov ?? 55) + fov, 25, 90) };
}

// Un changement assez grand pour se voir : angle de visée, déplacement ou focale.
export function cameraChanged(before, after) {
  const aim = camera => { const d = camera.target.map((v, i) => v - camera.position[i]), n = Math.hypot(...d) || 1; return d.map(v => v / n); };
  const a = aim(before), b = aim(after);
  const angle = Math.acos(clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1)) * 180 / Math.PI;
  const moved = Math.hypot(...after.position.map((v, i) => v - before.position[i]));
  return angle > 2 || moved > .35 || Math.abs((after.fov ?? 55) - (before.fov ?? 55)) > 2.5;
}

// Place la caméra pour qu'un volume 3D occupe sur l'image le même cadre que sur la photo.
// angle : positif si la caméra est à droite du sujet ; cameraHeight et horizon (0..1) viennent de la photo.
export function fitCamera(bounds, frame, { angle = 0, cameraHeight = 2, horizon = .55, fov = 45, aspect = 16 / 9 } = {}) {
  const centre = bounds.min.map((v, i) => (v + bounds.max[i]) / 2);
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(i => [0, 1, 2].map(k => (i >> k & 1 ? bounds.max : bounds.min)[k]));
  const yaw = radians(angle);
  // Inconnues : distance, glissement latéral, tangage, focale.
  const build = ([distance, slide, pitch, f]) => {
    const forward = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
    const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const position = [centre[0] + Math.sin(yaw) * distance + right[0] * slide, cameraHeight, centre[2] + Math.cos(yaw) * distance + right[2] * slide];
    return { position, target: position.map((v, i) => v + forward[i] * Math.max(3, distance)), fov: f };
  };
  const cost = p => {
    const view = makeView(build(p), aspect), seen = corners.map(point => project(view, point));
    if (seen.some(point => !point)) return 1e3;
    const got = [Math.min(...seen.map(s => s[0])), Math.min(...seen.map(s => s[1])), Math.max(...seen.map(s => s[0])), Math.max(...seen.map(s => s[1]))];
    // La ligne d'horizon fixe le tangage.
    const level = .5 + Math.tan(p[2]) / (2 * Math.tan(radians(p[3]) / 2));
    return got.reduce((sum, v, i) => sum + (v - frame[i]) ** 2, 0) * 100 + (level - horizon) ** 2 * 60 + ((p[3] - fov) / 25) ** 2 * .05
      + (Math.max(0, 3 - p[0]) + Math.max(0, 25 - p[3]) + Math.max(0, p[3] - 80)) ** 2;
  };
  const best = minimize(cost, [14, 0, 0, fov], [5, 3, .1, 8], 1800);
  const camera = build(best.point);
  return { position: camera.position.map(round), target: camera.target.map(round), fov: round(camera.fov), error: round(Math.sqrt(best.value / 400)) };
}
