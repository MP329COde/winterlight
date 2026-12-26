// Intérieur reconstruit d'une photo : ce qui touche le plancher donne sa distance, les baies donnent le
// plan de leur mur, et la pièce (plancher, plafond, murs) se referme autour. Module pur.
import { makeDrawingView, cameraFrom, onGround, onPlane } from './drawing.js';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const round = value => Math.round(value * 1000) / 1000 || 0;
// La teinte relevée est déjà éclairée par la photo : éclaircie, pour que le moteur l'éclaire à son tour.
// Les assises claires d'un salon paraissent grises à l'ombre : ramenées vers un crème.
const cream = color => { const base = color ?? '#d8c6a6', rgb = [1, 3, 5].map(i => parseInt(base.slice(i, i + 2), 16)); return rgb.reduce((s, v) => s + v, 0) < 150 ? base : `#${rgb.map((v, i) => Math.round(v * .35 + [232, 209, 170][i] * .65).toString(16).padStart(2, '0')).join('')}`; };
const lighten = color => `#${[1, 3, 5].map(i => Math.round(parseInt(color.slice(i, i + 2), 16) * .62 + [255, 222, 170][(i - 1) / 2] * .38).toString(16).padStart(2, '0')).join('')}`;
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

export const ROOM_ITEMS = { sofa: 'sofa3', armchair: 'armchair', coffeetable: 'coffeetable', diningtable: 'diningset', chair: 'chair', stove: 'stove',
  cabinet: 'dresser', floorlamp: 'floorlamp', chandelier: 'chandelier', bookshelf: 'bookshelf', sidetable: 'sidetable' };
// Largeur réelle du meuble à la taille 1, pour le mettre à l'échelle vue sur la photo.
const WIDTHS = { sofa3: 2.1, armchair: .9, coffeetable: 1.1, diningset: 1.8, chair: .5, stove: .7, dresser: 1.3, floorlamp: .5, chandelier: 1, bookshelf: 1.2, sidetable: .5 };

// Baies à droite : la pièce est bâtie à l'envers (mur vitré à gauche), puis retournée autour de l'axe
// de la caméra. `camera.yaw` reste l'angle de la version retournée.
export function buildRoom(plan, camera, aspect) {
  if (!camera.mirror) return buildSide(plan, camera, aspect);
  const flip = ([u, v]) => [1000 - u, v], span = box => box && [1000 - box[2], box[1], 1000 - box[0], box[3]];
  const made = buildSide({ ...plan,
    room: { ...plan.room, items: (plan.room?.items ?? []).map(item => ({ ...item, box: span(item.box) })), mezzanine: span(plan.room?.mezzanine), stairs: span(plan.room?.stairs) },
    // Une baie retournée garde son ordre : bas gauche, haut gauche, haut droit, bas droit.
    windows: (plan.windows ?? []).map(w => ({ ...w, points: [w.points[3], w.points[2], w.points[1], w.points[0]].map(flip) })),
    beams: (plan.beams ?? []).map(b => ({ ...b, line: b.line.map(flip) })),
    garlands: (plan.garlands ?? []).map(g => ({ ...g, points: g.points.map(flip) }))
  }, camera, aspect);
  const across = ([x, y, z]) => [-x || 0, y, z];
  for (const mesh of made.meshes) mesh.verts = mesh.verts.map(across);
  for (const garland of made.garlands) garland.points = garland.points.map(across);
  for (const element of made.elements) {
    element.position = across(element.position);
    if (element.rotation) element.rotation = [element.rotation[0], -element.rotation[1] || 0, element.rotation[2]];
    if (element.type === 'glazing') element.params.points = element.params.points.map(across).reverse();
  }
  return { ...made, wallAngle: -made.wallAngle };
}

function buildSide(plan, camera, aspect) {
  const view = makeDrawingView(camera, aspect), seen = view.eye, room = plan.room;
  // La pièce est bâtie alignée sur ses murs ; `yaw` est l'angle dont la caméra est tournée par rapport à eux.
  const yaw = camera.yaw ?? 0, cos = Math.cos(yaw * Math.PI / 180), sin = Math.sin(yaw * Math.PI / 180);
  const toRoom = ([x, y, z]) => [x * cos + z * sin, y, -x * sin + z * cos];
  const toWorld = ([x, y, z]) => [x * cos - z * sin, y, x * sin + z * cos];
  const eye = toRoom(seen);
  const ray = ([u, v]) => toRoom(onPlane(view, u / 1000, v / 1000, -10).map((c, i) => c - seen[i]));
  const hit = (point, normal, at) => {
    const d = ray(point), dot = normal.reduce((s, n, i) => s + n * d[i], 0), t = dot ? normal.reduce((s, n, i) => s + n * (at[i] - eye[i]), 0) / dot : -1;
    return t > 0 ? eye.map((e, i) => e + d[i] * t) : null;
  };
  // Avec une distance mesurée (carte de profondeur), le point garde sa direction et prend cette distance.
  const floorAt = (u, v, distance) => {
    const p = onGround(view, u / 1000, Math.max(v, camera.horizon + 40) / 1000, 0, 16);
    if (!(distance > 1) || !(p[2] < 0)) return toRoom(p);
    // Mi-chemin entre les deux lectures : la carte se trompe sur les objets fins, le sol sur les pieds cachés.
    const k = (distance - p[2]) / 2 / -p[2];
    return toRoom([p[0] * k, p[1], p[2] * k]);
  };
  const items = (room.items ?? []).map(item => ({ ...item, place: floorAt((item.box[0] + item.box[2]) / 2, item.box[3], item.distance) }));
  // Suspensions et cuisine ne touchent pas le sol au premier plan : elles ne disent rien de la profondeur.
  const standing = items.filter(item => item.item !== 'pendant' && item.item !== 'kitchen');
  const depth = clamp(Math.max(5, ...standing.map(item => -item.place[2])) + (yaw ? 1.2 : 1.6), 6, 16);
  // `half` : mur droit. Vue en biais, la pièce déborde aussi derrière et à côté de la caméra.
  const half = yaw ? clamp(Math.max(4, ...standing.map(item => item.place[0])) + 2.5, 4, 16) : Math.abs(onPlane(view, .995, .5, -depth)[0]) + .3;
  const near_ = yaw ? clamp(Math.max(2, ...standing.map(item => item.place[2])) + 3, 4, 12) : 2;

  // Mur vitré : la droite au sol qui passe sous les baies posées bas, d'un côté de la pièce.
  const low = (plan.windows ?? []).filter(w => Math.max(...w.points.map(p => p[1])) > camera.horizon + 120);
  const feet = low.flatMap(w => [w.points[0], w.points[3]]).map(p => floorAt(...p)).filter(p => -p[2] < depth);
  let left = [[-half, 0, 2], [-half, 0, -depth]];
  if (yaw) {
    // Le mur vitré passe juste derrière le meuble le plus à gauche.
    const x = -clamp(1 - Math.min(-2, ...standing.map(item => item.place[0])), 3, 14);
    left = [[x, 0, near_], [x, 0, -depth]];
  } else if (feet.length > 1) {
    const sorted = [...feet].sort((a, b) => b[2] - a[2]), near = sorted[0], far = sorted.at(-1);
    const slope = (far[0] - near[0]) / ((far[2] - near[2]) || -1);
    if (near[0] < 0 && Math.abs(slope) < 1.5) left = [[near[0] + slope * (2 - near[2]), 0, 2], [near[0] + slope * (-depth - near[2]), 0, -depth]];
  }
  const [a, b] = left, length = Math.hypot(b[0] - a[0], b[2] - a[2]), along = [(b[0] - a[0]) / length, 0, (b[2] - a[2]) / length];
  const inward = [-along[2], 0, along[0]];
  const tops = (plan.windows ?? []).flatMap(w => [w.points[1], w.points[2]]).map(p => hit(p, inward, a)?.[1]).filter(y => y > 1);
  const height = clamp((tops.length ? Math.max(...tops) : 3.2) + .4, 2.8, 7.5);
  const planes = [
    { normal: inward, at: a },
    { normal: [0, 0, 1], at: [0, 0, -depth] },
    { normal: [-1, 0, 0], at: [half, 0, 0] },
    { normal: [0, -1, 0], at: [0, height, 0] }
  ];
  // Point de la photo posé sur la paroi la plus proche que son rayon rencontre.
  const surface = point => planes.map(plane => ({ plane, p: hit(point, plane.normal, plane.at) })).filter(item => item.p && item.p[1] >= -.2 && item.p[1] <= height + .2)
    .sort((x, y) => Math.hypot(...x.p.map((v, i) => v - eye[i])) - Math.hypot(...y.p.map((v, i) => v - eye[i])))[0];

  const meshes = [], textures = {};
  const texture = (kind, color, count) => { const key = `${kind}-${color.slice(1)}-${count}`; textures[key] ??= { kind, color, count }; return key; };
  const panel = (name, corners, material, tile) => {
    const [p, q, , s] = corners, u = q.map((v, i) => v - p[i]), v = s.map((c, i) => c - p[i]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], size = Math.hypot(...n) || 1;
    const back = corners.map(c => c.map((x, i) => x - n[i] / size * .08));
    const flat = Math.abs(n[1] / size) > .7, side = Math.abs(n[0]) > Math.abs(n[2]);
    const uvs = corners.map(c => flat ? [c[0] / tile, c[2] / tile] : [c[side ? 2 : 0] / tile, c[1] / tile]);
    meshes.push({ name, material, front: corners.map((_, i) => [i === 1 || i === 2 ? 1 : 0, i > 1 ? 1 : 0]), verts: [...corners, ...back], uvs: [...uvs, ...uvs] });
  };
  const wood = room.wood ?? '#a86a30', floorWood = room.floor ?? '#a06c3c';
  const corner = [a[0] + along[0] * length, 0, -depth];
  // Béton ciré côté baies, parquet côté droit.
  // La limite béton/parquet est lue là où le parquet commence sur la photo, en bas à droite.
  const seam = clamp(floorAt(870, 900)[0], -half * .2, half - 1);
  panel('Plancher', [[a[0], .04, near_], [seam, .04, near_], [seam, .04, -depth], [corner[0], .04, -depth]], texture('snow', room.concrete ?? '#8f8479', 3), 3);
  panel('Parquet', [[seam, .04, near_], [half, .04, near_], [half, .04, -depth], [seam, .04, -depth]], texture('floor', floorWood, 8), 2);
  panel('Plafond', [[a[0], height, near_], [corner[0], height, -depth], [half, height, -depth], [half, height, near_]], texture('planks', '#a86f3c', 10), 1.8);
  panel('Mur du fond', [[corner[0], 0, -depth], [half, 0, -depth], [half, height, -depth], [corner[0], height, -depth]], texture('boards', wood, 8), 1.4);
  panel('Mur droit', [[half, 0, -depth], [half, 0, near_], [half, height, near_], [half, height, -depth]], texture('plaster', '#d9cdb8', 6), 2);
  panel('Mur vitré', [[a[0], 0, near_], [corner[0], 0, -depth], [corner[0], height, -depth], [a[0], height, near_]], texture('boards', wood, 8), 1.4);

  const dark = texture('metal', '#26282d', 4);
  for (const [i, beam] of (plan.beams ?? []).entries()) {
    const from = surface(beam.line[0]), to = surface(beam.line[1]);
    if (!from || !to) continue;
    const ends = [from.p, to.p].map(p => p.map((c, k) => c + from.plane.normal[k] * .1));
    const d = ends[1].map((c, k) => c - ends[0][k]), n = from.plane.normal;
    const across = [d[1] * n[2] - d[2] * n[1], d[2] * n[0] - d[0] * n[2], d[0] * n[1] - d[1] * n[0]], size = Math.hypot(...across) || 1, half_ = across.map(c => c / size * .15);
    panel(`Poutre ${i + 1}`, [ends[0].map((c, k) => c + half_[k]), ends[1].map((c, k) => c + half_[k]), ends[1].map((c, k) => c - half_[k]), ends[0].map((c, k) => c - half_[k])], dark, 1);
  }

  // Charpente d'acier noir sous le plafond, et spots encastrés entre les poutres.
  const spot = texture('snow', '#fff3d6', 2);
  for (const t of [.3, .68]) {
    const z = -t * depth, x0 = a[0] + along[0] * length * (1 - t);
    panel('Traverse', [[x0, height - .24, z + .11], [half, height - .24, z + .11], [half, height - .02, z + .11], [x0, height - .02, z + .11]], dark, 1);
    panel('Traverse', [[x0, height - .24, z - .11], [half, height - .24, z - .11], [half, height - .24, z + .11], [x0, height - .24, z + .11]], dark, 1);
  }
  for (const t of [.16, .48, .84]) for (let x = -half * .45; x < half - .5; x += Math.max(1.8, half * .32)) {
    const z = -t * depth, y = height - .12;
    panel('Spot', [[x - .09, y, z - .09], [x + .09, y, z - .09], [x + .09, y, z + .09], [x - .09, y, z + .09]], spot, 1);
  }

  const elements = [];
  const glazing = (window, i, plane, dir) => {
    const face = window.points.map(p => hit(p, plane.normal, plane.at));
    if (face.some(p => !p)) return;
    const points = face.map(p => [p[0] + plane.normal[0] * .05, clamp(p[1], .02, height - .05), p[2] + plane.normal[2] * .05]);
    const origin = points[0];
    const local = points.map(p => [round((p[0] - origin[0]) * dir[0] + (p[2] - origin[2]) * dir[2]), round(p[1] - origin[1]), 0]);
    if (Math.abs(local[3][0]) < .25) return;
    elements.push({ type: 'glazing', name: `Baie ${i + 1}`, position: origin.map(round), rotation: [0, round(Math.atan2(-dir[2], dir[0]) * 180 / Math.PI), 0],
      params: { points: local, cols: window.cols ?? 2, rows: window.rows ?? 2, view: 'outdoor', glow: 1.4, variant: (i * 7) % 41, frameWidth: .07, frameColor: '#1b1c20' } });
  };
  for (const [i, window] of (plan.windows ?? []).entries()) {
    const centre = [0, 1].map(k => window.points.reduce((s, p) => s + p[k], 0) / window.points.length);
    if (surface(centre)?.plane === planes[0]) glazing(window, i, planes[0], along[2] > 0 ? along.map(c => -c) : along);
    else glazing(window, i, planes[1], [1, 0, 0]);
  }

  // Mezzanine au mur du fond : sa dalle, ses poteaux et son garde-corps, puis l'escalier qui y monte.
  const rails = [];
  if (room.mezzanine) {
    const [u0, v0, u1, v1] = room.mezzanine, front = -depth + 2.2;
    const at = (u, v) => hit([u, v], [0, 0, 1], [0, 0, front]);
    const low_ = at(u0, v1), high = at(u1, v0);
    if (low_ && high) {
      const x0 = low_[0], x1 = Math.min(half, high[0]), y = clamp(low_[1], 2, height - 1.4), oak = texture('boards', wood, 6);
      // L'étage : un mur clair derrière le garde-corps, comme un palier ouvert.
      panel('Mur de l’étage', [[x0 + .4, y, -depth + .06], [x1 - .4, y, -depth + .06], [x1 - .4, Math.min(height - .3, y + 2.3), -depth + .06], [x0 + .4, Math.min(height - .3, y + 2.3), -depth + .06]], texture('plaster', '#e6dccd', 3), 3);
      panel('Dalle de mezzanine', [[x0, y, front], [x1, y, front], [x1, y, -depth], [x0, y, -depth]], oak, 1.2);
      panel('Rive de mezzanine', [[x0, y - .28, front + .02], [x1, y - .28, front + .02], [x1, y, front + .02], [x0, y, front + .02]], dark, 1);
      panel('Main courante', [[x0, y + .98, front], [x1, y + .98, front], [x1, y + 1.05, front], [x0, y + 1.05, front]], dark, 1);
      if ((plan.garlands ?? []).length) {
        const swags = Math.max(1, Math.round((x1 - x0) / 1.4)), count = swags * 6;
        rails.push({ name: 'Guirlande de la mezzanine', greenery: true, colors: 'warm', points: Array.from({ length: count + 1 }, (_, n) => [round(x0 + (x1 - x0) * n / count), round(y + 1.02 - .24 * Math.abs(Math.sin(n / count * swags * Math.PI))), round(front + .08)]) });
      }
      for (let x = x0; x <= x1; x += .14) panel('Barreau', [[x, y, front], [x + .03, y, front], [x + .03, y + .98, front], [x, y + .98, front]], dark, 1);
      for (const x of [x0, x1 - .14]) panel('Poteau de mezzanine', [[x, 0, front + .03], [x + .14, 0, front + .03], [x + .14, y, front + .03], [x, y, front + .03]], dark, 1);
      if (room.stairs) {
        const [a0, , a1] = room.stairs, foot = at((a0 + a1) / 2, 700)?.[0] ?? x0, run = y * 1.25, steps = Math.round(y / .19);
        const start = clamp(foot - run / 2, -half + .5, half - run - .5);
        for (let k = 0; k < steps; k++) {
          const sx = start + run * k / steps, sy = y * (k + 1) / steps;
          panel('Marche', [[sx, sy, front + .1], [sx + run / steps + .04, sy, front + .1], [sx + run / steps + .04, sy, front - .9], [sx, sy, front - .9]], oak, 1);
          panel('Contremarche', [[sx, sy - .06, front + .1], [sx + run / steps + .04, sy - .06, front + .1], [sx + run / steps + .04, sy, front + .1], [sx, sy, front + .1]], dark, 1);
        }
      }
    }
  }

  const inside = p => {
    const wall = a[0] + (b[0] - a[0]) * ((p[2] - a[2]) / ((b[2] - a[2]) || 1));
    return [round(clamp(p[0], wall + .6, half - .6)), 0, round(clamp(p[2], -depth + .5, near_ - 1))];
  };
  const widthAt = (box, p) => { const z = toWorld(p)[2]; return Math.abs(onPlane(view, box[2] / 1000, .5, z)[0] - onPlane(view, box[0] / 1000, .5, z)[0]); };
  // Cuisine contre le mur du fond : meubles bas et plan de travail, meubles hauts, hotte et îlot.
  for (const item of items.filter(item => item.item === 'kitchen')) {
    const back = u => hit([u, camera.horizon], [0, 0, 1], [0, 0, -depth])?.[0] ?? 0;
    const x0 = clamp(back(item.box[0]), -half + .1, half - 2), x1 = clamp(back(item.box[2]), x0 + 1.8, half - .05);
    const oak = texture('boards', '#a9713d', 4), worktop = texture('stone', '#d8d4cc', 3), shade = texture('metal', '#26282d', 4);
    const box = (name, [ax, ay, az], [bx, by, bz], material) => {
      panel(name, [[ax, ay, bz], [bx, ay, bz], [bx, by, bz], [ax, by, bz]], material, 1);
      panel(name, [[ax, by, bz], [bx, by, bz], [bx, by, az], [ax, by, az]], material, 1);
      for (const x of [ax, bx]) panel(name, [[x, ay, az], [x, ay, bz], [x, by, bz], [x, by, az]], material, 1);
    };
    const z = -depth + .05;
    box('Meubles bas', [x0, 0, z], [x1, .86, z + .6], oak);
    box('Plan de travail', [x0, .86, z], [x1, .92, z + .64], worktop);
    box('Meubles hauts', [x0, 1.55, z], [x1, 2.25, z + .36], oak);
    for (let x = x0 + .6; x < x1 - .1; x += .6) {
      panel('Joint', [[x, .05, z + .61], [x + .015, .05, z + .61], [x + .015, .84, z + .61], [x, .84, z + .61]], shade, 1);
      panel('Joint', [[x, 1.57, z + .37], [x + .015, 1.57, z + .37], [x + .015, 2.23, z + .37], [x, 2.23, z + .37]], shade, 1);
    }
    const middle = (x0 + x1) / 2, width = Math.min(2.6, (x1 - x0) * .6);
    box('Hotte', [middle - .35, 1.5, z], [middle + .35, 1.75, z + .5], shade);
    box('Îlot', [middle - width / 2, 0, z + 1.5], [middle + width / 2, .9, z + 2.3], oak);
    box('Plateau de l’îlot', [middle - width / 2 - .08, .9, z + 1.45], [middle + width / 2 + .08, .96, z + 2.35], worktop);
    // Électroménager, crédence, poignées et tabourets : ce qui fait lire une cuisine de loin.
    const steel = texture('metal', '#aeb4bb', 3);
    panel('Crédence', [[x0, .92, z + .02], [x1, .92, z + .02], [x1, 1.55, z + .02], [x0, 1.55, z + .02]], texture('stone', '#5d5a56', 3), 1);
    if (x1 + 1.6 < half) {
      box('Réfrigérateur', [x1 + .04, 0, z], [x1 + .9, 2.05, z + .68], steel);
      box('Colonne four', [x1 + .94, 0, z], [x1 + 1.56, 2.25, z + .62], oak);
      box('Four', [x1 + .99, .95, z + .6], [x1 + 1.51, 1.45, z + .65], shade);
    }
    for (let x = x0 + .3; x < x1 - .1; x += .6) for (const y of [.72, 1.66]) box('Poignée', [x - .08, y, z + (y < 1 ? .6 : .36)], [x + .08, y + .025, z + (y < 1 ? .64 : .4)], steel);
    for (let k = 0; k < 3; k++) {
      const x = middle + (k - 1) * width * .3;
      box('Tabouret', [x - .19, .66, z + 2.5], [x + .19, .72, z + 2.86], shade);
      for (const dx of [-.15, .11]) box('Pied de tabouret', [x + dx, 0, z + 2.64], [x + dx + .04, .66, z + 2.68], shade);
    }
    elements.push({ type: 'light', name: 'Éclairage de cuisine', position: [round(middle), 1.45, round(z + .5)], params: { kind: 'point', color: '#ffd9a0', intensity: 5, distance: 3.5 } });
  }
  // Suspensions : fil, abat-jour et lumière chaude, à la hauteur et à la largeur lues sur la photo.
  items.filter(item => item.item === 'pendant').slice(0, 6).forEach((item, i) => {
    const z = -depth + 2.1, low_ = hit([(item.box[0] + item.box[2]) / 2, item.box[3]], [0, 0, 1], [0, 0, z]);
    if (!low_) return;
    const x = clamp(low_[0], -half + .3, half - .3), y = clamp(low_[1], 1.7, height - .4), black = texture('metal', '#26282d', 4);
    panel('Fil', [[x - .006, y + .22, z], [x + .006, y + .22, z], [x + .006, height, z], [x - .006, height, z]], black, 1);
    // Globe ambré de verre : deux calottes à huit pans.
    const amber = texture('plaster', '#ffb45a', 2), ring = (r, h) => Array.from({ length: 8 }, (_, k) => [x + Math.cos(k / 8 * Math.PI * 2) * r, y + h, z + Math.sin(k / 8 * Math.PI * 2) * r]);
    for (const [[r0, h0], [r1, h1]] of [[[.08, -.02], [.24, .1]], [[.24, .1], [.07, .24]]]) { const low2 = ring(r0, h0), high = ring(r1, h1); low2.forEach((p, k) => panel('Globe', [p, low2[(k + 1) % 8], high[(k + 1) % 8], high[k]], amber, 1)); }
    elements.push({ type: 'light', name: `Suspension ${i + 1}`, position: [round(x), round(y - .08), z + .05], params: { kind: 'point', color: '#ffc070', intensity: 6, distance: 4.5 } });
  });

  // Un salon se regarde : les assises se tournent vers la table basse (à défaut le milieu du groupe),
  // alignées sur les murs pour les canapés, au huitième de tour pour les fauteuils. Le reste suit les murs.
  const seats = items.filter(item => ['sofa', 'armchair', 'chair'].includes(item.item)).map(item => inside(item.place));
  const table = items.find(item => item.item === 'coffeetable');
  const gather = table ? inside(table.place) : seats.length > 1 ? [0, 2].reduce((c, k) => { c[k] = seats.reduce((s, p) => s + p[k], 0) / seats.length; return c; }, [0, 0, 0]) : [0, 0, -depth / 2];
  const facing = (kind, p) => {
    const step = kind === 'sofa3' ? 90 : kind === 'armchair' || kind === 'chair' ? 45 : 0;
    return step ? round(Math.round(Math.atan2(gather[0] - p[0], gather[2] - p[2]) * 180 / Math.PI / step) * step) : 0;
  };
  items.filter(item => item.item !== 'kitchen' && item.item !== 'pendant').forEach((item, i) => {
    const position = inside(item.place);
    if (item.item === 'tree') {
      const tall = Math.abs(onPlane(view, .5, item.box[1] / 1000, toWorld(position)[2])[1]);
      const grown = round(clamp(tall * 1.12, .8, Math.min(6, height - .3)));
      elements.push({ type: 'tree', name: `Sapin ${i + 1}`, position, params: { height: grown, lights: true, snow: false, palette: 'nordic', lightColor: 'warm', bulbs: grown > 2 ? 360 : 90 } });
      // Le grand sapin a ses paquets : des boîtes de papier autour du pied.
      if (grown > 2) for (let k = 0; k < 9; k++) {
        const angle = k / 9 * Math.PI * 2 + .4, r = grown * .2 + (k % 3) * .14, w = .16 + (k * 7 % 5) * .035, h = .14 + (k * 3 % 4) * .06;
        const cx = position[0] + Math.cos(angle) * r, cz = position[2] + Math.abs(Math.sin(angle)) * r, paper = texture('plaster', ['#9c1f22', '#d8c9a8', '#8d5a34', '#2f5d46'][k % 4], 2);
        panel('Cadeau', [[cx - w, .05, cz + w], [cx + w, .05, cz + w], [cx + w, .05 + h, cz + w], [cx - w, .05 + h, cz + w]], paper, 1);
        panel('Cadeau', [[cx - w, .05 + h, cz + w], [cx + w, .05 + h, cz + w], [cx + w, .05 + h, cz - w], [cx - w, .05 + h, cz - w]], paper, 1);
        for (const dx of [-w, w]) panel('Cadeau', [[cx + dx, .05, cz - w], [cx + dx, .05, cz + w], [cx + dx, .05 + h, cz + w], [cx + dx, .05 + h, cz - w]], paper, 1);
      }
      return;
    }
    // Un poêle dont la forme monte jusqu'au haut de la photo est suspendu : foyer en l'air et conduit au plafond.
    if (item.item === 'stove' && item.box[1] < 120) {
      const [x, , z] = position, black = texture('metal', '#1c1d20', 4), glow = texture('plaster', '#ff8a30', 2);
      const ring = (r, y, n) => Array.from({ length: n }, (_, k) => [x + Math.cos(k / n * Math.PI * 2) * r, y, z + Math.sin(k / n * Math.PI * 2) * r]);
      const drum = (name, r0, y0, r1, y1, material, n = 12) => { const low_ = ring(r0, y0, n), high = ring(r1, y1, n); low_.forEach((p, k) => panel(name, [p, low_[(k + 1) % n], high[(k + 1) % n], high[k]], material, 1)); };
      drum('Poêle suspendu', .3, .45, .55, .75, black);
      drum('Poêle suspendu', .55, .75, .55, 1.15, black);
      drum('Poêle suspendu', .55, 1.15, .14, 1.55, black);
      drum('Conduit', .11, 1.55, .11, height, black, 8);
      const front = z + .56;
      panel('Foyer', [[x - .28, .8, front], [x + .28, .8, front], [x + .28, 1.1, front], [x - .28, 1.1, front]], glow, 1);
      elements.push({ type: 'light', name: 'Feu du poêle', position: [round(x), 1, round(front + .2)], params: { kind: 'point', color: '#ff8a30', intensity: 9, distance: 5 } });
      return;
    }
    const kind = ROOM_ITEMS[item.item] ?? 'armchair';
    // Grande table : des chaises tout du long, des deux côtés ; table basse : ses bougies.
    if (item.item === 'diningtable') {
      const [x, , z] = position, count = Math.max(2, Math.min(4, Math.round(widthAt(item.box, position) / .75)));
      for (let k = 0; k < count; k++) for (const [dz, turn] of [[.75, 180], [-.75, 0]]) elements.push({ type: 'furniture', name: 'Chaise', position: [round(x + (k - (count - 1) / 2) * .62), 0, round(z + dz)], rotation: [0, turn, 0], params: { item: 'chair', size: 1, color: '#d9c6a5', wood: 'honey', festive: false } });
    }
    if (item.item === 'coffeetable') {
      const [x, , z] = position;
      for (const [dx, dz, h] of [[-.14, 0, .2], [0, .07, .14], [.13, -.05, .17]]) elements.push({ type: 'candle', name: 'Bougie', position: [round(x + dx), .46, round(z + dz)], params: { height: h } });
    }
    // Tapis sous la table basse : il rassemble le salon.
    if (item.item === 'coffeetable') {
      const [x, , z] = position, rug = texture('plaster', '#c9b698', 8);
      panel('Tapis', [[x - 2.2, .07, z + 1.5], [x + 2.2, .07, z + 1.5], [x + 2.2, .07, z - 1.5], [x - 2.2, .07, z - 1.5]], rug, 1.2);
    }
    elements.push({ type: 'furniture', name: `Meuble ${i + 1}`, position, rotation: [0, facing(kind, position), 0],
      params: { item: kind, size: round(clamp(widthAt(item.box, position) / WIDTHS[kind], .6, 2)), color: kind === 'sofa3' || kind === 'armchair' ? cream(item.color) : lighten(item.color ?? '#d8ccb4'), wood: 'honey', festive: false } });
  });
  const garlands = (plan.garlands ?? []).map((garland, i) => ({ name: `Guirlande ${i + 1}`, greenery: true, colors: garland.colors,
    points: garland.points.map(surface).filter(Boolean).map(({ p, plane }) => p.map((c, k) => round(c + plane.normal[k] * .18))) })).filter(g => g.points.length > 1);
  garlands.push(...rails);

  // Lumière de la pièce : plafonniers chauds, et le jour froid qui entre par les baies.
  for (const [x, z] of [[-.35, .3], [.45, .3], [-.3, .75], [.5, .75]]) elements.push({ type: 'light', name: 'Plafonnier', position: [round(x * half), round(height - .5), round(-z * depth)], params: { kind: 'point', color: '#ffbc72', intensity: 19, distance: round(depth) } });
  elements.push({ type: 'light', name: 'Jour des baies', position: [round(a[0] / 2 + corner[0] / 2 + 1), round(height * .6), round(-depth * .35)], params: { kind: 'point', color: '#ffdfb8', intensity: 9, distance: round(depth) } });
  // Retour au repère de la caméra : tout pivote ensemble autour d'elle.
  if (yaw) {
    for (const mesh of meshes) mesh.verts = mesh.verts.map(toWorld);
    for (const garland of garlands) garland.points = garland.points.map(p => toWorld(p).map(round));
    for (const element of elements) {
      element.position = toWorld(element.position).map(round);
      if (element.type === 'glazing') element.rotation = [0, round(element.rotation[1] - yaw), 0];
      if (element.type === 'furniture') element.rotation = [0, round(element.rotation[1] - yaw), 0];
    }
  }
  return { meshes, textures, elements, garlands, depth, height, camera: cameraFrom(camera), wallAngle: Math.atan2(along[0], -along[2]), median: items.length ? median(items.map(item => -item.place[2])) : 0 };
}
