// Matières et brins du père Noël : poils posés sur une surface (barbe, fourrure) et étoffes drapées.
import * as THREE from 'three';
import { bump, fabric, mesh, srgb } from './props-kit.js';

const Y = new THREE.Vector3(0, 1, 0);

// Brin effilé à trois pans, ondulé : base en 0, pointe en y = 1. `curl` : amplitude de la boucle.
function strandGeometry(curl, rings = 6) {
  const position = [], color = [], index = [];
  for (let r = 0; r < rings; r++) {
    const t = r / (rings - 1), radius = 1 - .8 * t, tone = .78 + .3 * t;
    const cx = Math.sin(t * Math.PI * 2.1) * curl * t, cz = (1 - Math.cos(t * Math.PI * 2.1)) * curl * .6;
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * Math.PI * 2;
      position.push(cx + radius * Math.sin(a) * .012, t, cz + radius * Math.cos(a) * .012); color.push(tone, tone, tone);
    }
  }
  for (let r = 0; r < rings - 1; r++) for (let i = 0; i < 3; i++) {
    const a = r * 3 + i, b = r * 3 + (i + 1) % 3;
    index.push(a, b, a + 3, b, b + 3, a + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(index);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geometry.computeVertexNormals();
  return geometry;
}

// Sème `count` brins sur `geometry` (dans le repère de `parent`). flow(p, n, out) : sens du brin ;
// long(p) : longueur ; width : demi-largeur à la racine, en mètres. Chaque brin est éclairé comme la peau.
export function strands(parent, geometry, { count, long, width, flow, color, curl = .09, seed = 0, keep = null, jitter = .35 }) {
  const position = geometry.attributes.position, normal = geometry.attributes.normal, index = geometry.index;
  const total = index ? index.count : position.count, id = i => index ? index.getX(i) : i;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), areas = new Float32Array(total / 3);
  let sum = 0;
  for (let t = 0; t < areas.length; t++) {
    a.fromBufferAttribute(position, id(t * 3)); b.fromBufferAttribute(position, id(t * 3 + 1)); c.fromBufferAttribute(position, id(t * 3 + 2));
    sum += b.sub(a).cross(c.sub(a)).length(); areas[t] = sum;
  }
  const p = new THREE.Vector3(), n = new THREE.Vector3(), way = new THREE.Vector3(), noise = new THREE.Vector3();
  const o = new THREE.Object3D(), tint = new THREE.Color(), base = srgb(color), made = [];
  for (let i = 0; i < count; i++) {
    const r = k => bump(i + seed * 7919, k), goal = (i + r(0)) / count * sum;
    let low = 0, high = areas.length - 1;
    while (low < high) { const mid = low + high >> 1; if (areas[mid] < goal) low = mid + 1; else high = mid; }
    let u = r(1), v = r(2);
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    p.set(0, 0, 0); n.set(0, 0, 0);
    for (const [k, w] of [[0, 1 - u - v], [1, u], [2, v]]) {
      p.addScaledVector(a.fromBufferAttribute(position, id(low * 3 + k)), w); n.addScaledVector(b.fromBufferAttribute(normal, id(low * 3 + k)), w);
    }
    n.normalize();
    if (keep && !keep(p, n)) continue;
    way.set(0, 0, 0); flow(p, n, way);
    way.normalize().add(noise.set(r(3) - .5, r(4) - .5, r(5) - .5).multiplyScalar(jitter * 2)).normalize();
    o.position.copy(p);
    o.quaternion.setFromUnitVectors(Y, way); o.rotateY(r(6) * 6.283);
    const length = long(p) * (.7 + .6 * r(7));
    o.scale.set(width / .012, length, width / .012);
    // La boucle suit la longueur, pas l'épaisseur.
    o.updateMatrix();
    made.push({ matrix: o.matrix.clone(), tint: tint.copy(base).multiplyScalar(.86 + .22 * r(8)).clone(), normal: n.clone() });
  }
  const strand = strandGeometry(curl);
  const skin = new THREE.InstancedBufferAttribute(new Float32Array(made.length * 3), 3);
  strand.setAttribute('skinNormal', skin);
  const mat = new THREE.MeshStandardMaterial({ roughness: .72, vertexColors: true });
  mat.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec3 skinNormal;\n' + shader.vertexShader.replace('#include <defaultnormal_vertex>',
      '#include <defaultnormal_vertex>\ntransformedNormal = normalize(mix(transformedNormal, normalize(normalMatrix * skinNormal), .75));');
  };
  mat.customProgramCacheKey = () => 'santa-strand';
  const hairs = new THREE.InstancedMesh(strand, mat, made.length);
  made.forEach((item, i) => { hairs.setMatrixAt(i, item.matrix); hairs.setColorAt(i, item.tint); item.normal.toArray(skin.array, i * 3); });
  hairs.castShadow = false; hairs.receiveShadow = true;
  hairs.userData.noAO = true;
  hairs.computeBoundingSphere(); parent.add(hairs);
  return hairs;
}

// Fourrure blanche autour d'une courbe : âme crème et poil court en tous sens.
export function fur(parent, curve, radius, { count, long = .022, closed = false, seed = 1, flatten = 1 }) {
  const core = new THREE.TubeGeometry(curve, 48, radius, 12, closed);
  if (flatten !== 1) {
    // Aplatit la bande vers son axe (revers de manteau).
    const at = core.attributes.position, centre = new THREE.Vector3(), q = new THREE.Vector3();
    for (let i = 0; i < at.count; i++) {
      curve.getPointAt(Math.floor(i / 13) / 48, centre);
      q.fromBufferAttribute(at, i).sub(centre); q.z *= flatten; q.add(centre); at.setXYZ(i, q.x, q.y, q.z);
    }
    core.computeVertexNormals();
  }
  const skin = mesh(parent, core, new THREE.MeshStandardMaterial({ color: srgb('#e6e0d3'), roughness: 1 }));
  strands(parent, core, { count: Math.round(count * 1.6), color: '#f1ede4', long: () => long * .72, width: .00115, curl: .16, seed, jitter: .45, flow: (p, n, out) => out.copy(n).setY(n.y - .35) });
  return skin;
}

// Coordonnées d'image d'une peau modelée (qui n'en a pas), pour le grain de l'étoffe.
export function wrapUv(geometry, scale = 1) {
  const at = geometry.attributes.position, uv = new Float32Array(at.count * 2);
  for (let i = 0; i < at.count; i++) {
    uv[i * 2] = (at.getX(i) + at.getZ(i)) * scale; uv[i * 2 + 1] = at.getY(i) * scale;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

export const velvet = (hex, repeat = [9, 9], options = {}) => fabric(hex, 'weave', repeat, {
  roughness: .86, sheen: .6, sheenRoughness: .45, sheenColor: srgb(hex).lerp(new THREE.Color(1, .75, .7), .25), ...options
});
