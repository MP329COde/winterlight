// Teintes des matières réglées sur la photo : chaque surface reconstruite est retrouvée dans l'image
// (identifiants calculés sur les maillages), puis sa couleur unie corrigée. Aucune texture de la photo.
// Module pur.
import { ShapeUtils, Vector2 } from 'three';

// Pour chaque pixel, la matière de la surface la plus proche (0 : aucune).
export function rasterIds(meshes, order, camera, width, height) {
  const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const unit = a => a.map(v => v / (Math.hypot(...a) || 1)), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const forward = unit(sub(camera.target, camera.position)), right = unit(cross(forward, [0, 1, 0])), up = cross(right, forward);
  const scale = height / 2 / Math.tan(camera.fov * Math.PI / 360), near = .1;
  const ids = new Uint32Array(width * height), depth = new Float32Array(width * height);
  for (const mesh of meshes) {
    const id = order.indexOf(mesh.material) + 1, count = mesh.front.length;
    const seen = mesh.verts.map(v => { const d = sub(v, camera.position); return [dot(d, right), dot(d, up), dot(d, forward)]; });
    const triangles = ShapeUtils.triangulateShape(mesh.front.map(p => new Vector2(p[0], p[1])), []);
    const faces = [...triangles, ...triangles.map(([a, b, c]) => [a + count, c + count, b + count]),
      ...mesh.front.flatMap((p, i) => { const j = (i + 1) % count; return [[i, j, j + count], [i, j + count, i + count]]; })];
    for (const face of faces) {
      // Découpe au plan proche : le sol d'une pièce passe derrière la caméra.
      const poly = [];
      for (let i = 0; i < 3; i++) {
        const a = seen[face[i]], b = seen[face[(i + 1) % 3]];
        if (a[2] >= near) poly.push(a);
        if ((a[2] >= near) !== (b[2] >= near)) { const t = (near - a[2]) / (b[2] - a[2]); poly.push(a.map((v, k) => v + (b[k] - v) * t)); }
      }
      const screen = poly.map(([x, y, z]) => [width / 2 + x / z * scale, height / 2 - y / z * scale, 1 / z]);
      for (let k = 2; k < screen.length; k++) {
        const [a, b, c] = [screen[0], screen[k - 1], screen[k]];
        const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
        if (Math.abs(area) < 1e-6) continue;
        const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(width - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
        const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(height - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const u = ((b[0] - x - .5) * (c[1] - y - .5) - (b[1] - y - .5) * (c[0] - x - .5)) / area;
          const v = ((c[0] - x - .5) * (a[1] - y - .5) - (c[1] - y - .5) * (a[0] - x - .5)) / area, w = 1 - u - v;
          if (u < 0 || v < 0 || w < 0) continue;
          const near_ = u * a[2] + v * b[2] + w * c[2], i = y * width + x;
          if (near_ > depth[i]) { depth[i] = near_; ids[i] = id; }
        }
      }
    }
  }
  return ids;
}

// Une passe : renvoie les textures aux couleurs corrigées. photo et rendu en RVB, mêmes dimensions.
export function calibrate({ meshes, textures, camera }, photo, rendu) {
  const order = Object.keys(textures), ids = rasterIds(meshes, order, camera, photo.width, photo.height);
  const fixed = calibrateColors({ photo, rendu, ids, elements: order.map((key, i) => ({ id: i + 1, couleur: textures[key].color })) }, { force: .5, minPixels: 150 });
  // Les noirs (menuiseries, toits en métal) et la neige restent : la moyenne de la photo y mêle reflets et ciel.
  const keep = ({ kind, color }) => kind === 'metal' || kind === 'snow' || [1, 3, 5].reduce((s, i) => s + parseInt(color.slice(i, i + 2), 16), 0) < 150;
  return Object.fromEntries(order.map((key, i) => [key, keep(textures[key]) ? textures[key] : { ...textures[key], color: fixed[i].couleur }]));
}

const toLinear = v => { const c = v / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };
const toSrgb = c => Math.round(255 * Math.min(1, Math.max(0, c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055)));
const LINEAR = Array.from({ length: 256 }, (_, v) => toLinear(v));
const parse = hex => [1, 3, 5].map(i => toLinear(parseInt(hex.slice(i, i + 2), 16)));
const format = rgb => '#' + rgb.map(c => toSrgb(c).toString(16).padStart(2, '0')).join('');
const luma = ([r, g, b]) => .2126 * r + .7152 * g + .0722 * b;

// photo, rendu : { data (RGB ou RGBA), width, height } ; ids : Uint32Array (0 = fond)
// elements : [{ id, couleur: '#rrggbb', emissif: bool }] → [{ id, couleur, intensite? }]
export function calibrateColors({ photo, rendu, ids, elements }, { force = .7, minPixels = 30 } = {}) {
  const { width, height } = photo;
  if (rendu.width !== width || rendu.height !== height || ids.length !== width * height) throw new Error('Photo, rendu et identifiants doivent avoir la même taille.');
  const cp = photo.data.length / (width * height), cr = rendu.data.length / (width * height);
  const sums = new Map(elements.map(e => [e.id, { n: 0, p: [0, 0, 0], r: [0, 0, 0] }]));
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const i = y * width + x, id = ids[i], s = id && sums.get(id);
    // le pourtour d'un élément mélange deux couleurs : ignoré
    if (!s || ids[i - 1] !== id || ids[i + 1] !== id || ids[i - width] !== id || ids[i + width] !== id) continue;
    s.n++;
    for (let k = 0; k < 3; k++) { s.p[k] += LINEAR[photo.data[i * cp + k]]; s.r[k] += LINEAR[rendu.data[i * cr + k]]; }
  }
  return elements.map(e => {
    const s = sums.get(e.id);
    if (s.n < minPixels) return { id: e.id, couleur: e.couleur };
    const photoMean = s.p.map(v => v / s.n), renderMean = s.r.map(v => v / s.n);
    const ratio = k => Math.min(4, Math.max(.25, (photoMean[k] + .002) / (renderMean[k] + .002))) ** force;
    if (e.emissif) {
      // une source de lumière : sa teinte vient de la photo, sa force de l'écart de clarté
      const top = Math.max(...photoMean, 1e-4);
      return { id: e.id, couleur: format(photoMean.map(v => v / top)), intensite: Math.round(Math.min(4, Math.max(.25, (luma(photoMean) + .002) / (luma(renderMean) + .002))) ** force * 100) / 100 };
    }
    return { id: e.id, couleur: format(parse(e.couleur).map((c, k) => Math.max(c, .002) * ratio(k))) };
  });
}
