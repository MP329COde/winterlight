// Outils de la maison sur mesure : matières, parois percées, toits.
import * as THREE from 'three';
import { PBR, dyedMaterial, photoMaterial } from '../pbr-assets.js';
import { prismGeometry } from '../props-building.js';
import { mesh } from '../props-kit.js';
import { ROOF_FINISHES, WALL_FINISHES, round } from './plan.js';
import { CURVED_ROOFS, curveHeight } from './roofs.js';

export function finishMaterial(context, table, key, hex) {
  const finish = table[key];
  return finish.dyed ? dyedMaterial(context, finish.pbr, hex) : photoMaterial(context, finish.pbr, { tint: hex });
}
export const wallMaterial = (context, finish, hex) => finishMaterial(context, WALL_FINISHES, finish, hex);
export const roofMaterial = (context, finish, hex) => finishMaterial(context, ROOF_FINISHES, finish, hex);

// Prisme dont les uv (en mètres) sont ramenées à la taille réelle de la photo.
export function slab(parent, points, thickness, mat, pbr, options = {}) {
  const geometry = prismGeometry(points, thickness, options);
  if (!geometry) return null;
  const size = PBR[pbr].size, uv = geometry.attributes.uv;
  const scale = options.uvScale ?? 1;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / size * scale, uv.getY(i) / size * scale);
  return mesh(parent, geometry, mat);
}

// Parties libres de [from, to] une fois retirés les intervalles occupés.
export function gaps(from, to, taken) {
  const out = [];
  let at = from;
  for (const [a, b] of [...taken].sort((m, n) => m[0] - n[0])) {
    if (b <= at) continue;
    if (a >= to) break;
    if (a > at + .02) out.push([round(at), round(Math.min(a, to))]);
    at = Math.max(at, b);
  }
  if (to > at + .02) out.push([round(at), round(to)]);
  return out;
}

// Toit d'un volume dans son repère (faîte selon z) : pans (contours 3D) et arêtes.
export function roofShape(block, thickness = .1) {
  const { type, axis, pitch, overhang: o } = block.roof;
  const W = axis === 'x' ? block.depth : block.width, D = axis === 'x' ? block.width : block.depth, h = block.height;
  const slope = Math.tan(pitch * Math.PI / 180), top = h + thickness, X = W / 2 + o;
  let Z = D / 2 + o * .8;
  const panels = [], eaves = [], rakes = [], ridges = [];
  const sides = (x, y, z) => eaves.push([[-x, y, z], [x, y, z]], [[x, y, z], [x, y, -z]], [[x, y, -z], [-x, y, -z]], [[-x, y, -z], [-x, y, z]]);
  if (type === 'mansard' || type === 'pagoda') {
    // Anneaux empilés du bas vers le faîte : brisis puis terrasson (mansarde), courbe relevée (pagode).
    const rise = W / 2 * slope * (type === 'mansard' ? 1.25 : 1.2), ridge = Math.max(0, (D - W) / 2);
    const ring = (x, z, y) => ({ x, z: Math.max(ridge, z), y });
    const rings = type === 'mansard'
      ? [ring(W / 2 + o * .6, D / 2 + o * .6, top - o * .3), ring(W / 2 * .74, D / 2 - W * .13, top + rise * .74), ring(0, ridge, top + rise)]
      : [ring(X + .25, D / 2 + o + .25, top + .1), ring(W / 2 * .86, D / 2 - W * .07, top - .04), ring(W * .24, D / 2 - W * .26, top + rise * .42), ring(0, ridge, top + rise)];
    const corners = ({ x, z, y }) => [[-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]];
    for (let i = 1; i < rings.length; i++) {
      const low = corners(rings[i - 1]), high = corners(rings[i]);
      for (let k = 0; k < 4; k++) {
        const face = [low[k], low[(k + 1) % 4], high[(k + 1) % 4], high[k]].filter((p, n, all) => p.some((v, j) => Math.abs(v - all[(n + 1) % all.length][j]) > 1e-4));
        if (face.length > 2) panels.push(face);
        ridges.push([low[k], high[k]]);
      }
    }
    if (ridge > .05) ridges.push([[0, top + rise, -ridge], [0, top + rise, ridge]]);
    sides(rings[0].x, rings[0].y, rings[0].z);
  } else if (type === 'flat' || type === 'crenel' || CURVED_ROOFS.includes(type)) {
    panels.push([[-W / 2 - .06, top, -D / 2 - .06], [-W / 2 - .06, top, D / 2 + .06], [W / 2 + .06, top, D / 2 + .06], [W / 2 + .06, top, -D / 2 - .06]]);
    eaves.push([[-W / 2, top, D / 2 + .08], [W / 2, top, D / 2 + .08]], [[W / 2 + .08, top, D / 2], [W / 2 + .08, top, -D / 2]],
      [[W / 2, top, -D / 2 - .08], [-W / 2, top, -D / 2 - .08]], [[-W / 2 - .08, top, -D / 2], [-W / 2 - .08, top, D / 2]]);
  } else if (type === 'hip') {
    const rise = W / 2 * slope, ye = top - o * slope, apex = top + rise, ridge = Math.max(0, (D - W) / 2);
    const a = [-X, ye, D / 2 + o], b = [X, ye, D / 2 + o], c = [X, ye, -D / 2 - o], d = [-X, ye, -D / 2 - o], f = [0, apex, ridge], g = [0, apex, -ridge];
    panels.push([b, c, g, f], [d, a, f, g], [a, b, f], [c, d, g]);
    eaves.push([a, b], [b, c], [c, d], [d, a]);
    ridges.push([g, f], [a, f], [b, f], [c, g], [d, g]);
  } else {
    let profile;
    if (type === 'shed') {
      const rise = W * slope * .5, k = rise / W, up = axis === 'x' ? 1 : -1;
      const low = [-up * X, top - o * k], high = [up * X, top + rise + o * k];
      profile = up > 0 ? [low, high] : [high, low];
    } else if (type === 'butterfly') {
      const rise = W * slope * .3, k = rise / (W / 2);
      profile = [[-X, top + rise + o * k], [0, top], [X, top + rise + o * k]];
    } else {
      const rise = W / 2 * slope;
      if (type === 'gambrel') {
        const break1 = [W * .31, top + rise * .68], drop = Math.min(o * .9, o * rise * .68 / (W * .19 || 1));
        profile = [[-X, top - drop], [-break1[0], break1[1]], [0, top + rise], [break1[0], break1[1]], [X, top - drop]];
      } else profile = [[-X, top - o * slope], [0, top + rise], [X, top - o * slope]];
      if (type === 'stepped') Z = D / 2 - .16;
      ridges.push(...profile.slice(1, -1).map(([x, y]) => [[x, y, -Z], [x, y, Z]]));
    }
    for (let i = 1; i < profile.length; i++) {
      const [x0, y0] = profile[i - 1], [x1, y1] = profile[i];
      panels.push([[x0, y0, Z], [x1, y1, Z], [x1, y1, -Z], [x0, y0, -Z]]);
      rakes.push([[x0, y0, Z], [x1, y1, Z]], [[x0, y0, -Z], [x1, y1, -Z]]);
    }
    for (const [x, y] of [profile[0], profile.at(-1)]) eaves.push([[x, y, -Z], [x, y, Z]]);
  }
  return { panels, eaves, rakes, ridges, turn: axis === 'x' ? Math.PI / 2 : 0 };
}

// Hauteur du dessus du toit à la verticale d'un point (x, z) du volume.
export function roofHeightAt(block, x, z) {
  const { axis, type } = block.roof;
  if (CURVED_ROOFS.includes(type)) return block.height + .1 + curveHeight(block, Math.hypot(x, z));
  const [rx, rz] = axis === 'x' ? [-z, x] : [x, z];
  let height = block.height + .1;
  for (const panel of roofShape(block).panels) {
    for (let i = 1; i < panel.length - 1; i++) {
      const [a, b, c] = [panel[0], panel[i], panel[i + 1]];
      const det = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
      if (Math.abs(det) < 1e-6) continue;
      const u = ((b[2] - c[2]) * (rx - c[0]) + (c[0] - b[0]) * (rz - c[2])) / det, v = ((c[2] - a[2]) * (rx - c[0]) + (a[0] - c[0]) * (rz - c[2])) / det;
      if (u >= -1e-3 && v >= -1e-3 && u + v <= 1.001) height = Math.max(height, u * a[1] + v * b[1] + (1 - u - v) * c[1]);
    }
  }
  return height;
}

// Baguette d'un point à un autre (rives, colombages).
export function rod(parent, from, to, width, height, mat) {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), length = a.distanceTo(b);
  if (length < .02) return null;
  const item = mesh(parent, new THREE.BoxGeometry(width, height, length), mat);
  item.position.lerpVectors(a, b, .5);
  item.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), b.sub(a).normalize());
  return item;
}
