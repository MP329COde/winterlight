// Formes rembourrées : boîtes molles (arrondies, avec des points sur toutes les faces, donc déformables),
// passepoils et capitons. RoundedBoxGeometry ne met des points que dans les angles : rien n'y bombe.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mesh } from './props-kit.js';
import { fbm } from './texture-noise.js';

const STEP = .022; // finesse du maillage (m)
const count = size => Math.max(8, Math.min(40, Math.round(size / STEP)));

// Boîte w × h × d arrondie au rayon r. shape(point, u, v, w) la déforme : u, v, w valent -1…1 sur la largeur,
// la hauteur et la profondeur. point.shade (< 1) assombrit un creux, > 1 éclaircit une crête.
export function softBox(w, h, d, r, shape) {
  r = Math.min(r, w / 2, h / 2, d / 2) * .999;
  let g = new THREE.BoxGeometry(w, h, d, count(w), count(h), count(d));
  g.deleteAttribute('uv'); g.deleteAttribute('normal'); g.clearGroups();
  g = mergeVertices(g);
  const p = g.attributes.position, v = new THREE.Vector3(), core = new THREE.Vector3();
  const half = [w / 2, h / 2, d / 2];
  const shade = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    v.shade = 1;
    v.fromBufferAttribute(p, i);
    const n = [v.x / half[0], v.y / half[1], v.z / half[2]];
    core.set(...[v.x, v.y, v.z].map((c, k) => Math.max(r - half[k], Math.min(half[k] - r, c))));
    v.sub(core).setLength(r).add(core);
    shape?.(v, ...n);
    p.setXYZ(i, v.x, v.y, v.z);
    shade.fill(v.shade, i * 3, i * 3 + 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(shade, 3));
  g.computeVertexNormals();
  const out = g.toNonIndexed();
  out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(out.attributes.position.count * 2), 2));
  return out;
}

// Gonflement d'un coussin selon son axe mince (0, 1 ou 2), nul sur les bords.
export const puffed = (size, axis, puff) => (v, ...n) => {
  const [a, b] = [0, 1, 2].filter(k => k !== axis);
  const k = 1 + puff * (1 - n[a] ** 2) * (1 - n[b] ** 2);
  v.setComponent(axis, v.getComponent(axis) * k);
};

// Passepoil : cordon qui suit une suite de points.
export function piping(parent, mat, points, radius = .008, closed = true) {
  const curve = new THREE.CatmullRomCurve3(points.map(q => new THREE.Vector3(...q)), closed, 'catmullrom', .15);
  const g = new THREE.TubeGeometry(curve, Math.max(48, points.length * 4), radius, 6, closed).toNonIndexed();
  return mesh(parent, g, mat);
}

// Contour d'un rectangle aux angles arrondis, dans le plan de deux axes ; at(a, b) rend le point 3D.
export function roundedLoop(width, height, corner, at, arch = 0) {
  const points = [], hw = width / 2, hh = height / 2;
  const put = (a, b) => points.push(at(a, b > 0 ? b + arch * (1 - (a / hw) ** 2) : b));
  const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  corners.forEach(([cx, cy], side) => {
    for (let i = 0; i <= 4; i++) { const angle = (side + i / 4) * Math.PI / 2; put(cx * (hw - corner) + Math.cos(angle) * corner, cy * (hh - corner) + Math.sin(angle) * corner); }
    // Points le long du côté jusqu'au coin suivant : le cordon suit la cambrure et les formes creusées.
    const [nx, ny] = corners[(side + 1) % 4];
    for (let i = 1; i < 8; i++) {
      const t = i / 8, a = cx + (nx - cx) * t, b = cy + (ny - cy) * t;
      put(cx === nx ? cx * hw : a * (hw - corner), cy === ny ? cy * hh : b * (hh - corner));
    }
  });
  return points;
}

// Points du capitonnage en losanges, en coordonnées du panneau (m), centré.
export function tuftPoints(width, height, columns, rows) {
  const points = [];
  for (let r = 0; r < rows; r++) {
    const n = columns - (r % 2);
    for (let i = 0; i < n; i++) points.push([(i - (n - 1) / 2) * width / columns, (r - (rows - 1) / 2) * height / rows]);
  }
  return points;
}

// Enfoncement du cuir autour des boutons, avec les plis en diagonale qui les relient.
export function tuftDepth(x, y, points, width, height, columns, rows) {
  let dimple = 0;
  for (const [px, py] of points) dimple = Math.max(dimple, Math.exp(-((x - px) ** 2 + (y - py) ** 2) / .0011));
  // Réseau des plis : les deux diagonales qui passent par les boutons.
  const a = x / (width / columns) + y / (2 * height / rows), b = x / (width / columns) - y / (2 * height / rows);
  const [ox, oy] = points[0], a0 = ox / (width / columns) + oy / (2 * height / rows), b0 = ox / (width / columns) - oy / (2 * height / rows);
  const near = t => Math.abs(t - Math.round(t));
  const crease = Math.max(Math.exp(-(near(a - a0) ** 2) / .006), Math.exp(-(near(b - b0) ** 2) / .006));
  const inside = Math.max(0, 1 - (2 * x / width) ** 6) * Math.max(0, 1 - (2 * y / height) ** 6);
  return inside * (.034 * dimple + .012 * crease);
}

// Coordonnées de texture en mètres, face par face : le grain garde sa taille sur toutes les pièces.
export function faceUv(geometry, size) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry, p = g.attributes.position;
  const uv = new Float32Array(p.count * 2), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    n.subVectors(c, b).cross(b.clone().sub(a).negate());
    const nx = Math.abs(n.x), ny = Math.abs(n.y), nz = Math.abs(n.z);
    const axes = ny >= nx && ny >= nz ? ['x', 'z'] : nx >= nz ? ['z', 'y'] : ['x', 'y'];
    [a, b, c].forEach((q, k) => { uv[(i + k) * 2] = q[axes[0]] / size; uv[(i + k) * 2 + 1] = q[axes[1]] / size; });
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

// Froissement doux de l'étoffe (mètres), à ajouter à une coordonnée.
export const wrinkle = (a, b, seed, amount) => (fbm(a * 14 + 20, b * 14 + 20, [64, 64], 3, seed) - .5) * amount;

// Patine du cuir, en couleurs de sommets : éclairci et marbré sur les dessus usés, plus sombre près du sol.
export function patina(geometry) {
  const p = geometry.attributes.position, n = geometry.attributes.normal;
  const color = geometry.attributes.color ?? new THREE.BufferAttribute(new Float32Array(p.count * 3).fill(1), 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const cloud = fbm((x + z * .7) * 7 + 30, (y + z * .7) * 7 + 30, [64, 64], 4, 91) - .5;
    const worn = Math.max(0, n.getY(i)) * .16 + Math.max(0, n.getZ(i)) * .05;
    const k = color.getX(i) * (.93 + cloud * .5 + worn * (.6 + cloud * 1.6));
    color.setXYZ(i, k, k * (1 + worn * .12), k * (1 + worn * .16));
  }
  geometry.setAttribute('color', color);
}

// Surpiqûres : points de fil réguliers le long d'une suite de points.
export function stitches(parent, mat, points, closed = true) {
  const curve = new THREE.CatmullRomCurve3(points.map(q => new THREE.Vector3(...q)), closed, 'catmullrom', .15);
  const n = Math.max(2, Math.floor(curve.getLength() / .015)), out = new THREE.InstancedMesh(new THREE.CapsuleGeometry(.0016, .006, 2, 5), mat, n);
  const o = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < n; i++) {
    const t = (i + .5) / n;
    o.position.copy(curve.getPointAt(t)); o.quaternion.setFromUnitVectors(up, curve.getTangentAt(t)); o.updateMatrix(); out.setMatrixAt(i, o.matrix);
  }
  parent.add(out);
  return out;
}

// Galbe tourné le long d'une courbe, de rayon variable (pied cambré).
export function sweep(parent, mat, points, radius, sides = 14) {
  const curve = new THREE.CatmullRomCurve3(points.map(q => new THREE.Vector3(...q))), rings = 32;
  const g = new THREE.TubeGeometry(curve, rings, 1, sides, false), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i <= rings; i++) {
    const t = i / rings, centre = curve.getPointAt(t), r = radius(t);
    for (let j = 0; j <= sides; j++) {
      const k = i * (sides + 1) + j;
      v.fromBufferAttribute(p, k).sub(centre).multiplyScalar(r).add(centre);
      p.setXYZ(k, v.x, v.y, v.z);
    }
  }
  g.computeVertexNormals();
  return mesh(parent, g, mat);
}

// Couette : nappe qui couvre un matelas de largeur w et retombe sur les côtés, avec bourrelets et plis.
export function duvet(w, length, top, drop, seed = 5) {
  const span = w + drop * 2, g = new THREE.PlaneGeometry(span, length, 90, 80).rotateX(-Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i); const z = p.getZ(i), over = Math.max(0, Math.abs(x) - w / 2), side = Math.sign(x);
    const loft = .055 * Math.sin(Math.min(1, (w / 2 - Math.min(Math.abs(x), w / 2)) / .16) * Math.PI / 2);
    const quilt = .012 * Math.abs(Math.sin(x * 9) * Math.sin(z * 8)) + wrinkle(x, z, seed, .042);
    let y = top + loft + quilt * (over ? .5 : 1);
    if (over) {
      // Le bord retombe : quart de rond puis pan vertical, ondulé comme un drapé.
      const turn = .05, a = Math.min(over / turn, Math.PI / 2);
      x = side * (w / 2 + Math.sin(a) * turn + Math.sin(z * 17 + side) * .018 * Math.min(1, over / drop));
      y = top + quilt * .5 - (1 - Math.cos(a)) * turn - Math.max(0, over - turn * Math.PI / 2);
    }
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}
