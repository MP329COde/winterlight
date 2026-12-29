// Modelage organique : des volumes (cônes arrondis, ellipsoïdes) fondus en une peau continue,
// colorée par sommet, puis habillée de poils ou de plumes. Sans DOM ni hasard : même résultat
// en test, dans l'application et au précalcul.
import * as THREE from 'three';
import { bump, instances, mesh, srgb } from './props-kit.js';

// Cône arrondi de a (rayon r1) vers b (rayon r2).
export const limb = (a, b, r1, r2, color) => ({ a, b, r1, r2, color });
// Ellipsoïde de centre c et de rayons r.
export const blob = (c, r, color) => ({ c, r: Array.isArray(r) ? r : [r, r, r], color });
// Tache de couleur (ventre, museau…) : ne change pas la forme.
export const patch = (c, r, color, soft = .35) => ({ ...blob(c, r, color), soft });

// Creux retiré de la peau (pli, cavité), bord adouci sur `soft`.
export const carve = (part, soft = .003) => ({ ...part, soft });

// Norme rapide (`fast`) : Math.hypot coûte plusieurs fois plus cher ; il reste la mesure par défaut, au bit près.
const quick = (a, b, c) => Math.sqrt(a * a + b * b + c * c);

function distance(part, x, y, z, norm = Math.hypot) {
  if (part.a) {
    const [ax, ay, az] = part.a, dx = part.b[0] - ax, dy = part.b[1] - ay, dz = part.b[2] - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / (dx * dx + dy * dy + dz * dz)));
    return norm(x - ax - dx * t, y - ay - dy * t, z - az - dz * t) - (part.r1 + (part.r2 - part.r1) * t);
  }
  const u = (x - part.c[0]) / part.r[0], v = (y - part.c[1]) / part.r[1], w = (z - part.c[2]) / part.r[2];
  const k0 = norm(u, v, w), k1 = norm(u / part.r[0], v / part.r[1], w / part.r[2]);
  return k1 ? k0 * (k0 - 1) / k1 : -Math.min(...part.r);
}

// Distance signée à l'ensemble des volumes fondus (négative dedans).
export function field(parts, blend, cuts = [], fast = false) {
  const norm = fast ? quick : Math.hypot;
  // Un creux n'agit que près de la peau : inutile de le mesurer ailleurs.
  const band = 2 * Math.max(0, ...cuts.map(cut => cut.soft + Math.max(...(cut.a ? [cut.r1, cut.r2] : cut.r))));
  return (x, y, z) => {
    let d = distance(parts[0], x, y, z, norm);
    for (let i = 1; i < parts.length; i++) {
      const e = distance(parts[i], x, y, z, norm), h = Math.max(0, blend - Math.abs(d - e)) / blend;
      d = Math.min(d, e) - h * h * blend * .25;
    }
    if (Math.abs(d) < band) for (const cut of cuts) {
      const e = -distance(cut, x, y, z, norm), h = Math.max(0, cut.soft - Math.abs(d - e)) / cut.soft;
      d = Math.max(d, e) + h * h * cut.soft * .25;
    }
    return d;
  };
}

function bounds(parts, margin) {
  const box = new THREE.Box3();
  for (const p of parts) {
    const ends = p.a ? [[p.a, [p.r1, p.r1, p.r1]], [p.b, [p.r2, p.r2, p.r2]]] : [[p.c, p.r]];
    for (const [c, r] of ends) for (const s of [-1, 1]) box.expandByPoint(new THREE.Vector3(c[0] + s * r[0], c[1] + s * r[1], c[2] + s * r[2]));
  }
  return box.expandByScalar(margin);
}

// Maillage de la surface d = 0 (« surface nets » : un sommet par case traversée).
function polygonize(sdf, box, cell) {
  const size = box.getSize(new THREE.Vector3()), nx = Math.ceil(size.x / cell) + 1, ny = Math.ceil(size.y / cell) + 1, nz = Math.ceil(size.z / cell) + 1;
  const at = (i, j, k) => i + nx * (j + ny * k), values = new Float32Array(nx * ny * nz), { x: ox, y: oy, z: oz } = box.min;
  // Les blocs loin de la surface sont remplis d'un coup : seul leur signe compte.
  const B = 4, reach = cell * B * 1.4;
  for (let bk = 0; bk < nz; bk += B) for (let bj = 0; bj < ny; bj += B) for (let bi = 0; bi < nx; bi += B) {
    const far = sdf(ox + (bi + 1.5) * cell, oy + (bj + 1.5) * cell, oz + (bk + 1.5) * cell), skip = Math.abs(far) > reach;
    for (let k = bk; k < Math.min(nz, bk + B); k++) for (let j = bj; j < Math.min(ny, bj + B); j++) for (let i = bi; i < Math.min(nx, bi + B); i++) {
      values[at(i, j, k)] = skip ? far : sdf(ox + i * cell, oy + j * cell, oz + k * cell);
    }
  }
  const points = [], index = [], vertex = new Int32Array(nx * ny * nz).fill(-1);
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const corner = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let inside = 0;
    for (let n = 0; n < 8; n++) { corner[n] = values[at(i + (n & 1), j + (n >> 1 & 1), k + (n >> 2))]; if (corner[n] < 0) inside++; }
    if (inside === 0 || inside === 8) continue;
    let sx = 0, sy = 0, sz = 0, count = 0;
    for (const [a, b] of edges) {
      if ((corner[a] < 0) === (corner[b] < 0)) continue;
      const t = corner[a] / (corner[a] - corner[b]);
      sx += (a & 1) + ((b & 1) - (a & 1)) * t; sy += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; sz += (a >> 2) + ((b >> 2) - (a >> 2)) * t;
      count++;
    }
    vertex[at(i, j, k)] = points.length / 3;
    points.push(ox + (i + sx / count) * cell, oy + (j + sy / count) * cell, oz + (k + sz / count) * cell);
  }
  const step = [1, nx, nx * ny];
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const here = at(i, j, k);
    for (let axis = 0; axis < 3; axis++) {
      const a = values[here] < 0, b = values[here + step[axis]] < 0;
      if (a === b) continue;
      const u = step[(axis + 1) % 3], v = step[(axis + 2) % 3];
      const q = [vertex[here - u - v], vertex[here - v], vertex[here], vertex[here - u]];
      if (q.some(n => n < 0)) continue;
      if (!a) q.reverse();
      index.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    }
  }
  return { points, index };
}

const cache = new Map();

// cuts : creux (carve) ; paint(x, y, z, couleur, normale) : robe calculée, après les taches (nommée par
// `paint.key`, qui distingue les géométries gardées en mémoire).
function sculptGeometry({ parts, patches = [], cell, blend, mottle, cuts = [], paint, fast = false }) {
  const key = JSON.stringify([parts, patches, cell, blend, mottle, cuts, paint?.key, fast]);
  if (cache.has(key)) return cache.get(key).clone();
  const sdf = field(parts, blend, cuts, fast), { points, index } = polygonize(sdf, bounds(parts, blend + cell * 2), cell);
  const normals = new Float32Array(points.length), colors = new Float32Array(points.length);
  const linear = parts.map(p => srgb(p.color)), painted = patches.map(p => srgb(p.color)), color = new THREE.Color(), n = new THREE.Vector3();
  const e = cell * .5, weights = new Float32Array(parts.length);
  for (let i = 0; i < points.length; i += 3) {
    let x = points[i], y = points[i + 1], z = points[i + 2];
    n.set(sdf(x + e, y, z) - sdf(x - e, y, z), sdf(x, y + e, z) - sdf(x, y - e, z), sdf(x, y, z + e) - sdf(x, y, z - e)).normalize();
    const d = sdf(x, y, z);
    x -= n.x * d; y -= n.y * d; z -= n.z * d;
    points[i] = x; points[i + 1] = y; points[i + 2] = z;
    n.toArray(normals, i);
    let nearest = Infinity, total = 0;
    parts.forEach((p, k) => { weights[k] = distance(p, x, y, z, fast ? quick : Math.hypot); nearest = Math.min(nearest, weights[k]); });
    color.setRGB(0, 0, 0);
    linear.forEach((c, k) => {
      const w = Math.exp(-(weights[k] - nearest) / (blend * .22));
      color.r += c.r * w; color.g += c.g * w; color.b += c.b * w; total += w;
    });
    color.multiplyScalar(1 / total);
    patches.forEach((p, k) => {
      const u = Math.hypot((x - p.c[0]) / p.r[0], (y - p.c[1]) / p.r[1], (z - p.c[2]) / p.r[2]);
      const t = Math.min(1, Math.max(0, (1 + p.soft - u) / (p.soft * 2)));
      if (t) color.lerp(painted[k], t * t * (3 - 2 * t));
    });
    paint?.(x, y, z, color, n);
    // Marbrure à deux échelles : aucune surface naturelle n'est unie.
    const grain = Math.sin(x * 61 + Math.sin(y * 47) * 2) * Math.sin(z * 53 + Math.sin(x * 39) * 2);
    color.multiplyScalar(1 + mottle * (.6 * grain + .4 * (bump(x * 91 + z * 17, y * 83) * 2 - 1)));
    color.toArray(colors, i);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(index);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  cache.set(key, geometry);
  return geometry.clone();
}

// Poils : brins effilés semés sur la peau (au prorata des surfaces), couchés vers `flow`.
function groom(parent, geometry, { count, length, width = length * .1, flow = [-1, -.6, 0], lie = 1.4, gloss = 1 }) {
  const position = geometry.attributes.position, normal = geometry.attributes.normal, color = geometry.attributes.color, index = geometry.index;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), areas = new Float32Array(index.count / 3);
  let total = 0;
  for (let t = 0; t < areas.length; t++) {
    a.fromBufferAttribute(position, index.getX(t * 3)); b.fromBufferAttribute(position, index.getX(t * 3 + 1)); c.fromBufferAttribute(position, index.getX(t * 3 + 2));
    total += b.sub(a).cross(c.sub(a)).length(); areas[t] = total;
  }
  const strand = new THREE.ConeGeometry(1, 1, 3, 1, true).translate(0, .5, 0);
  const up = new THREE.Vector3(0, 1, 0), way = new THREE.Vector3(...flow).normalize(), direction = new THREE.Vector3(), tint = new THREE.Color(), tints = [];
  // Chaque brin est éclairé comme la peau d'où il sort : avec la normale de son petit cône, les brins
  // à contre-jour viraient au noir et mouchetaient le pelage.
  const skinNormals = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
  strand.setAttribute('skinNormal', skinNormals);
  const coat = new THREE.MeshStandardMaterial({ roughness: gloss });
  coat.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec3 skinNormal;\n' + shader.vertexShader.replace('#include <defaultnormal_vertex>',
      '#include <defaultnormal_vertex>\ntransformedNormal = normalize(normalMatrix * skinNormal);');
  };
  coat.customProgramCacheKey = () => 'fur';
  const hairs = instances(parent, strand, coat, count, (i, o) => {
    const goal = bump(i, 1) * total;
    let low = 0, high = areas.length - 1;
    while (low < high) { const mid = low + high >> 1; if (areas[mid] < goal) low = mid + 1; else high = mid; }
    let u = bump(i, 2), v = bump(i, 3);
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const corners = [index.getX(low * 3), index.getX(low * 3 + 1), index.getX(low * 3 + 2)], w = [1 - u - v, u, v];
    o.position.set(0, 0, 0); direction.set(0, 0, 0); tint.setRGB(0, 0, 0);
    corners.forEach((n, k) => {
      o.position.addScaledVector(a.fromBufferAttribute(position, n), w[k]);
      direction.addScaledVector(b.fromBufferAttribute(normal, n), w[k]);
      tint.r += color.getX(n) * w[k]; tint.g += color.getY(n) * w[k]; tint.b += color.getZ(n) * w[k];
    });
    direction.normalize();
    skinNormals.setXYZ(i, direction.x, direction.y, direction.z);
    // La direction d'écoulement est projetée sur la peau, puis le brin se relève un peu.
    c.copy(way).addScaledVector(direction, -way.dot(direction));
    direction.addScaledVector(c, lie).add(a.set(bump(i, 4) - .5, bump(i, 5) - .5, bump(i, 6) - .5).multiplyScalar(.6)).normalize();
    o.quaternion.setFromUnitVectors(up, direction);
    const long = length * (.65 + .7 * bump(i, 7));
    o.scale.set(width, long, width);
    tints[i] = tint.multiplyScalar(.82 + .4 * bump(i, 8)).clone();
  });
  tints.forEach((value, i) => hairs.setColorAt(i, value));
  // Un brin plus fin qu'un texel d'ombre se couvre de points noirs : il n'en reçoit pas.
  hairs.castShadow = hairs.receiveShadow = false;
  return hairs;
}

// Peau modelée, ajoutée à `parent` ; `fur` la couvre de brins, `surface` règle sa matière.
export function sculpt(parent, { parts, patches, cell = .012, blend = .05, mottle = .07, fur = null, surface = {}, cuts, paint, fast }) {
  const geometry = sculptGeometry({ parts, patches, cell, blend, mottle, cuts, paint, fast });
  const Material = surface.clearcoat || surface.sheen ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const skin = mesh(parent, geometry, new Material({ vertexColors: true, roughness: .85, ...surface }));
  if (fur) groom(parent, geometry, fur);
  return skin;
}

// Œil brillant avec son éclat.
export function eye(parent, x, y, z, radius, iris = '#1a0f08') {
  const ball = mesh(parent, new THREE.SphereGeometry(radius, 20, 16), new THREE.MeshPhysicalMaterial({ color: srgb(iris), roughness: .06, clearcoat: 1, clearcoatRoughness: .03 }), x, y, z);
  const out = Math.sign(z) || 1;
  mesh(parent, new THREE.SphereGeometry(radius * .2, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), x + radius * .45, y + radius * .45, z + out * radius * .72);
  return ball;
}
