// Outils communs des décors d'extérieur : neige fraîche, rameaux de pin, bois dans le fil, nœuds de
// satin, lettrage peint et flammes. Sans DOM, comme props-kit.js.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { bump, instances, mesh, paintTexture, srgb, whiteSprig } from './props-kit.js';
import { PBR, photoMaterial, snowSlab } from './pbr-assets.js';

const UP = new THREE.Vector3(0, 1, 0);
export const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);

// Neige fraîche : photo claire et paillettes qui s'allument selon l'angle de vue.
export const freshSnow = (context, options = {}) =>
  photoMaterial(context, 'snow', { normal: .8, tint: '#dde5f0', ...options });

export const snowCap = (parent, mat, w, d, h, x, y, z = 0, seed = 1) => mesh(parent, snowSlab(w, d, h, seed), mat, x, y + h / 2, z);

// Congère au pied d'un objet : dôme aplati aux bords irréguliers, posé au sol (y = 0).
export function drift(parent, mat, rx, rz, h, x = 0, z = 0, seed = 1) {
  const rings = 14, turns = 48, position = [0, h, 0], index = [];
  for (let r = 1; r <= rings; r++) for (let k = 0; k < turns; k++) {
    const t = r / rings, a = k / turns * Math.PI * 2, wave = 1 + .1 * Math.sin(a * 3 + seed) + .06 * Math.sin(a * 5 + seed * 2.3);
    const y = h * (1 - t ** 2.4) ** 2 * (1 + .16 * t * Math.sin(a * 3 + t * 4 + seed) + .07 * t * Math.sin(a * 7 - t * 6 + seed * 2)) - .012 * t;
    position.push(Math.cos(a) * rx * t * wave, y, Math.sin(a) * rz * t * wave);
  }
  const at = (r, k) => r === 0 ? 0 : 1 + (r - 1) * turns + k % turns;
  for (let r = 0; r < rings; r++) for (let k = 0; k < turns; k++) {
    if (r) index.push(at(r, k), at(r, k + 1), at(r + 1, k));
    index.push(at(r, k + 1), at(r + 1, k + 1), at(r + 1, k));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: position.length / 3 }, (_, i) =>
    [position[i * 3] / PBR.snow.size + seed, position[i * 3 + 2] / PBR.snow.size]).flat(), 2));
  geometry.setIndex(index); geometry.computeVertexNormals();
  return mesh(parent, geometry, mat, x, 0, z);
}

// --- Bois : le fil suit toujours la longueur ------------------------------------------------------
// grain : axe du fil dans la photo (« v » vertical, « u » horizontal).
const GRAIN = { timber: 'v', varnish: 'v', pine: 'u', planks: 'u', bark: 'v', thatch: 'v' };
function grainUv(geometry, name, axis, shift = 0) {
  const size = PBR[name].size, p = geometry.attributes.position, n = geometry.attributes.normal, uv = new Float32Array(p.count * 2);
  const get = [i => p.getX(i), i => p.getY(i), i => p.getZ(i)], norm = [i => n.getX(i), i => n.getY(i), i => n.getZ(i)];
  const [a, b] = [0, 1, 2].filter(k => k !== axis);
  for (let i = 0; i < p.count; i++) {
    const along = get[axis](i) / size + shift * .73;
    const across = (Math.abs(norm[a](i)) > Math.abs(norm[b](i)) ? get[b](i) : get[a](i)) / size + shift;
    uv.set(GRAIN[name] === 'u' ? [along, across] : [across, along], i * 2);
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geometry;
}

// Pièce de bois équarrie aux arêtes adoucies ; le fil suit la plus grande dimension.
export function beam(parent, mat, w, h, d, x, y, z = 0, { name = 'timber', bevel = Math.min(w, h, d) * .14 } = {}) {
  const size = [w, h, d], axis = size.indexOf(Math.max(...size));
  return mesh(parent, grainUv(new RoundedBoxGeometry(w, h, d, 2, bevel), name, axis, bump(x * 7 + y, z * 5 + w)), mat, x, y, z);
}

// Poteau ou rondin entre deux points [x, y, z] ; r2 : rayon au départ (conicité).
export function pole(parent, mat, from, to, r = .03, { name = 'timber', r2 = r, sides = 16 } = {}) {
  const a = V(...from), b = V(...to), axis = b.clone().sub(a), length = axis.length();
  const geometry = new THREE.CylinderGeometry(r, r2, length, sides, 1), uv = geometry.attributes.uv, size = PBR[name]?.size ?? 1;
  const turns = Math.max(1, Math.round(Math.PI * 2 * r / size)), shift = bump(a.x + b.y, a.z + r), side = (sides + 1) * 2;
  for (let i = 0; i < uv.count; i++) {
    const u = i < side ? uv.getX(i) * turns + shift : uv.getX(i) * r * 2 / size, v = i < side ? uv.getY(i) * length / size + shift : uv.getY(i) * r * 2 / size;
    if (GRAIN[name] === 'u') uv.setXY(i, v, u); else uv.setXY(i, u, v);
  }
  const part = mesh(parent, geometry, mat);
  part.position.copy(a).addScaledVector(axis, .5); part.quaternion.setFromUnitVectors(UP, axis.normalize());
  return part;
}

// --- Branchages --------------------------------------------------------------------------------

// Branchage de pin le long d'une courbe. density : rameaux par rayon parcouru ; snow : 0 à 1, part de
// rameaux givrés (ceux du dessus) ; hang : inclinaison vers le bas (guirlandes tombantes).
export function pine(parent, curve, radius, { density = 9, snow = 0, hang = 0, seed = 1, tint = ['#2c5a35', '#38693c', '#24502f', '#447447', '#2f5f40'] } = {}) {
  const count = Math.min(720, Math.max(10, Math.round(curve.getLength() / radius * density * .48)));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .62, side: THREE.DoubleSide });
  const tangent = V(0, 0), out = V(0, 0), green = new THREE.Color(), white = srgb('#eaf1f8'), ups = [];
  const set = instances(parent, whiteSprig('fir'), mat, count, (i, o) => {
    curve.getPointAt((i + bump(i, seed)) / count, o.position); curve.getTangentAt((i + .5) / count, tangent);
    out.set(bump(i, seed + 2) - .5, bump(i, seed + 3) - .5 - hang * .5, bump(i, seed + 4) - .5).normalize();
    out.addScaledVector(tangent, (i % 2 ? .9 : -.25)).normalize();
    o.quaternion.setFromUnitVectors(UP, out); o.rotateY(bump(i, 6) * 6.28); ups.push(out.y);
    o.scale.setScalar(radius * (1.15 + .55 * bump(i, seed + 5)));
  });
  for (let i = 0; i < count; i++) {
    green.copy(srgb(tint[i % tint.length])).multiplyScalar(.8 + .5 * bump(i, 9));
    if (snow) green.lerp(white, Math.min(.92, Math.max(0, ups[i] + .25) * snow * 1.4 * (.5 + bump(i, 11))));
    set.setColorAt(i, green);
  }
  set.instanceColor.needsUpdate = true;
  return set;
}
export const wreathCurve = (r, x = 0, y = 0, z = 0) => new THREE.CatmullRomCurve3(Array.from({ length: 24 }, (_, i) =>
  V(x + Math.cos(i / 12 * Math.PI) * r, y + Math.sin(i / 12 * Math.PI) * r, z)), true);
export const sagCurve = (from, to, sag = .2, points = 12) => new THREE.CatmullRomCurve3(Array.from({ length: points + 1 }, (_, i) => {
  const t = i / points; return V(...from).lerp(V(...to), t).add(V(0, -4 * sag * t * (1 - t)));
}));

// --- Rubans ---------------------------------------------------------------------------------------
export const satin = (hex, options = {}) => new THREE.MeshPhysicalMaterial({ color: srgb(hex), roughness: .38, sheen: .8, sheenRoughness: .3,
  sheenColor: srgb(hex).lerp(new THREE.Color(1, 1, 1), .35), side: THREE.DoubleSide, ...options });
// Bande souple : points [x, y, z] du milieu, largeur portée par l'axe Z (ou « across »).
export function ribbon(parent, mat, points, width, across = V(0, 0, 1), taper = null) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => V(...p))), steps = points.length * 7, position = [], index = [], uv = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, p = curve.getPointAt(t), w = width / 2 * (taper ? taper(t) : 1);
    for (let k = 0; k <= 4; k++) {
      const s = k / 2 - 1; position.push(p.x + across.x * w * s, p.y + across.y * w * s + (1 - s * s) * width * .04, p.z + across.z * w * s); uv.push(k / 4, t);
      if (i < steps && k < 4) { const a = i * 5 + k; index.push(a, a + 1, a + 5, a + 1, a + 6, a + 5); }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index); geometry.computeVertexNormals();
  // Épaisseur : deux faces écartées le long de la normale et leurs lisières ; un ruban n'est pas une feuille de calcul.
  const normal = geometry.attributes.normal, n = position.length / 3, half = Math.min(.0022, width * .045);
  const both = [], uvs = uv.concat(uv), faces = [];
  for (const side of [1, -1]) for (let i = 0; i < n; i++) both.push(position[i * 3] + normal.getX(i) * half * side,
    position[i * 3 + 1] + normal.getY(i) * half * side, position[i * 3 + 2] + normal.getZ(i) * half * side);
  for (let t = 0; t < index.length; t += 3) faces.push(index[t], index[t + 1], index[t + 2], index[t] + n, index[t + 2] + n, index[t + 1] + n);
  for (const k of [0, 4]) for (let i = 0; i < steps; i++) {
    const a = i * 5 + k, b = a + 5;
    if (k) faces.push(a, a + n, b, b, a + n, b + n); else faces.push(a, b, a + n, b, b + n, a + n);
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(both, 3)); geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  // Deux fois plus de sommets : les anciennes normales, trop courtes, seraient reprises telles quelles.
  geometry.deleteAttribute('normal'); geometry.setIndex(faces); geometry.computeVertexNormals();
  return mesh(parent, geometry, mat);
}
// Nœud bouffant face à +Z ; size : demi-envergure des boucles. Renvoie un groupe à placer.
export function bow(parent, mat, size, x = 0, y = 0, z = 0, { tails = 1 } = {}) {
  const set = new THREE.Group(); set.position.set(x, y, z); parent.add(set);
  const s = size, pinch = t => .4 + .6 * Math.sin(Math.PI * t);
  for (const side of [-1, 1]) {
    ribbon(set, mat, [[0, 0, .06 * s], [side * .42 * s, .1 * s, .36 * s], [side * .86 * s, .2 * s, .32 * s], [side * 1.04 * s, .22 * s, .1 * s],
      [side * .8 * s, .14 * s, -.06 * s], [side * .35 * s, .04 * s, 0], [0, 0, .02 * s]], s * .62, V(-.22 * side, .97, .1), pinch);
    if (tails) ribbon(set, mat, [[0, 0, .05 * s], [side * .22 * s, -.4 * s * tails, .12 * s], [side * .34 * s, -.8 * s * tails, .05 * s], [side * .55 * s, -1.25 * s * tails, .1 * s]], s * .32, V(.94, .3 * side, 0));
  }
  mesh(set, new THREE.SphereGeometry(s * .17, 20, 14), mat, 0, 0, .1 * s).scale.set(1, 1.15, .8);
  return set;
}

// --- Lettrage peint -------------------------------------------------------------------------------
// Capitales à traits sur une grille 4 × 6 (origine en bas à gauche) ; mots neutres d'une langue à l'autre.
const GLYPHS = {
  A: [[0, 0, 2, 6], [2, 6, 4, 0], [.8, 2.2, 3.2, 2.2]], B: [[0, 0, 0, 6], [0, 6, 3, 6], [3, 6, 3.6, 4.6], [3.6, 4.6, 3, 3.2], [3, 3.2, 0, 3.2], [3, 3.2, 4, 1.7], [4, 1.7, 3, 0], [3, 0, 0, 0]],
  C: [[4, 5, 2.6, 6], [2.6, 6, 1, 5.6], [1, 5.6, 0, 4], [0, 4, 0, 2], [0, 2, 1, .4], [1, .4, 2.6, 0], [2.6, 0, 4, 1]],
  D: [[0, 0, 0, 6], [0, 6, 2.4, 6], [2.4, 6, 4, 4], [4, 4, 4, 2], [4, 2, 2.4, 0], [2.4, 0, 0, 0]], E: [[0, 0, 0, 6], [0, 6, 3.6, 6], [0, 3.2, 3, 3.2], [0, 0, 3.6, 0]],
  F: [[0, 0, 0, 6], [0, 6, 3.6, 6], [0, 3.2, 3, 3.2]], G: [[4, 5, 2.6, 6], [2.6, 6, 1, 5.6], [1, 5.6, 0, 4], [0, 4, 0, 2], [0, 2, 1, .4], [1, .4, 2.6, 0], [2.6, 0, 4, 1], [4, 1, 4, 2.8], [4, 2.8, 2.4, 2.8]],
  H: [[0, 0, 0, 6], [4, 0, 4, 6], [0, 3.1, 4, 3.1]], I: [[2, 0, 2, 6]], J: [[3.4, 6, 3.4, 1.6], [3.4, 1.6, 2.2, 0], [2.2, 0, .4, .8]], K: [[0, 0, 0, 6], [4, 6, 0, 2.6], [1.4, 3.6, 4, 0]],
  L: [[0, 6, 0, 0], [0, 0, 3.6, 0]], M: [[0, 0, 0, 6], [0, 6, 2, 2.4], [2, 2.4, 4, 6], [4, 6, 4, 0]], N: [[0, 0, 0, 6], [0, 6, 4, 0], [4, 0, 4, 6]],
  O: [[1.2, 0, 0, 2], [0, 2, 0, 4], [0, 4, 1.2, 6], [1.2, 6, 2.8, 6], [2.8, 6, 4, 4], [4, 4, 4, 2], [4, 2, 2.8, 0], [2.8, 0, 1.2, 0]], P: [[0, 0, 0, 6], [0, 6, 3, 6], [3, 6, 4, 4.6], [4, 4.6, 3, 3], [3, 3, 0, 3]],
  R: [[0, 0, 0, 6], [0, 6, 3, 6], [3, 6, 4, 4.6], [4, 4.6, 3, 3.1], [3, 3.1, 0, 3.1], [2, 3.1, 4, 0]], S: [[4, 5.2, 2.6, 6], [2.6, 6, 1, 5.8], [1, 5.8, .1, 4.6], [.1, 4.6, 1, 3.4], [1, 3.4, 3, 2.7], [3, 2.7, 4, 1.5], [4, 1.5, 3, .2], [3, .2, 1.3, 0], [1.3, 0, 0, 1]],
  T: [[0, 6, 4, 6], [2, 6, 2, 0]], U: [[0, 6, 0, 1.8], [0, 1.8, 1.2, 0], [1.2, 0, 2.8, 0], [2.8, 0, 4, 1.8], [4, 1.8, 4, 6]], V: [[0, 6, 2, 0], [2, 0, 4, 6]], X: [[0, 0, 4, 6], [0, 6, 4, 0]], Y: [[0, 6, 2, 3], [4, 6, 2, 3], [2, 3, 2, 0]],
  2: [[0, 4.8, 1.2, 6], [1.2, 6, 3, 6], [3, 6, 4, 4.6], [4, 4.6, 0, 0], [0, 0, 4, 0]], 4: [[3, 0, 3, 6], [3, 6, 0, 2], [0, 2, 4, 2]], 5: [[3.8, 6, .4, 6], [.4, 6, .2, 3.4], [.2, 3.4, 2.6, 3.8], [2.6, 3.8, 4, 2.2], [4, 2.2, 2.8, 0], [2.8, 0, 0, .6]],
  Q: [[1.2, 0, 0, 2], [0, 2, 0, 4], [0, 4, 1.2, 6], [1.2, 6, 2.8, 6], [2.8, 6, 4, 4], [4, 4, 4, 2], [4, 2, 2.8, 0], [2.8, 0, 1.2, 0], [2.4, 1.8, 4, 0]],
  W: [[0, 6, 1, 0], [1, 0, 2, 3.6], [2, 3.6, 3, 0], [3, 0, 4, 6]], Z: [[0, 6, 4, 6], [4, 6, 0, 0], [0, 0, 4, 0]],
  '*': [[2, 1, 2, 5], [.3, 2, 3.7, 4], [.3, 4, 3.7, 2]], '-': [[.6, 3, 3.4, 3]], ' ': [], É: [[0, 0, 0, 6], [0, 6, 3.6, 6], [0, 3.2, 3, 3.2], [0, 0, 3.6, 0], [1.5, 7, 2.6, 7.9]], Ë: [[0, 0, 0, 6], [0, 6, 3.6, 6], [0, 3.2, 3, 3.2], [0, 0, 3.6, 0], [1, 7.4, 1.05, 7.4], [2.8, 7.4, 2.85, 7.4]]
};
const segment = (x, y, [ax, ay, bx, by]) => {
  const dx = bx - ax, dy = by - ay, t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - dx * t, y - ay - dy * t);
};
// Panneau peint à la main : fond usé, filet et texte. aspect = largeur / hauteur du panneau.
export function signTexture(text, { ink = '#f5ecd6', ground = '#8e1b22', aspect = 3.4, border = true, wear = .5 } = {}) {
  const height = 128, width = Math.round(height * aspect), rgb = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255]; };
  const a = rgb(ink), b = rgb(ground), chars = [...text.toUpperCase()], units = chars.length * 5.6 - 1.6, scale = Math.min(9.5 / 6, aspect * 14 / (units + 3));
  const map = paintTexture(width, height, (u, v) => {
    const x = ((u - .5) * aspect * 14) / scale + units / 2, y = ((v - .5) * 14) / scale + 3, at = Math.floor((x + .8) / 5.6);
    let d = 9;
    for (const s of GLYPHS[chars[at]] ?? []) d = Math.min(d, segment(x - at * 5.6, y, s));
    let k = Math.min(1, Math.max(0, (.62 - d) * 4));
    if (border) { const e = Math.min(u * aspect, (1 - u) * aspect, v, 1 - v); if (Math.abs(e - .085) < .014) k = 1; }
    const grain = bump(Math.floor(v * 90), 3) * .5 + bump(Math.floor(u * width / 9), Math.floor(v * 90)) * .5;
    if (grain > 1 - wear * .16) k *= .45;
    const shade = .86 + .16 * grain;
    return [...a.map((c, i) => Math.round(Math.min(255, (b[i] + (c - b[i]) * k) * shade))), 255];
  });
  map.anisotropy = 8;
  return map;
}

// --- Flammes --------------------------------------------------------------------------------------
// Feu vivant : deux nappes tournées vers la caméra, bruit ascendant. animate(time) à appeler chaque image.
export function createFire(parent, { width = .5, height = .8, x = 0, y = 0, z = 0, seed = 0, strength = 1 } = {}) {
  const uniforms = { uTime: { value: 0 }, uSeed: { value: seed }, uSize: { value: new THREE.Vector2(width, height) }, uPower: { value: strength } };
  const mat = new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `uniform vec2 uSize; varying vec2 vUv;
      void main() { vUv = uv; vec4 c = modelViewMatrix * vec4(0., 0., 0., 1.); vec3 up = normalize((modelViewMatrix * vec4(0., 1., 0., 0.)).xyz);
        vec3 side = normalize(cross(up, normalize(-c.xyz))); c.xyz += side * position.x * uSize.x * 1.6 + up * (position.y + .5) * uSize.y * 1.25;
        gl_Position = projectionMatrix * c; }`,
    fragmentShader: `uniform float uTime, uSeed, uPower; varying vec2 vUv;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + 1.), f.x), f.y); }
      float fbm(vec2 p) { return .5 * n(p) + .28 * n(p * 2.1 + 3.) + .15 * n(p * 4.3 + 7.) + .07 * n(p * 8.7); }
      void main() { float t = uTime * 1.5 + uSeed * 7.; vec2 p = vec2(vUv.x * 2. - 1., vUv.y);
        p.x += (fbm(vec2(p.x * 1.6 + uSeed, p.y * 2.2 - t)) - .5) * 1.1 * p.y;
        float tongues = fbm(vec2(p.x * 3.4 + uSeed * 3., p.y * 2.1 - t * 1.35));
        float body = (1. - pow(abs(p.x) * 1.45, 1.7)) * (1. - p.y * 1.02) ;
        float f = smoothstep(.12, .62, body * (.45 + tongues * 1.25) - p.y * .16) * smoothstep(0., .07, vUv.y);
        vec3 c = mix(vec3(.75, .07, .005), vec3(1., .33, .03), smoothstep(.05, .5, f));
        c = mix(c, vec3(1., .74, .28), smoothstep(.5, 1., f * (1.15 - p.y * .5)));
        gl_FragColor = vec4(c * f * .85 * uPower, f);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const flame = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  flame.position.set(x, y, z); flame.frustumCulled = false; flame.userData.noAO = true; flame.raycast = () => {}; flame.renderOrder = 3; parent.add(flame);
  return { object: flame, animate: time => { uniforms.uTime.value = time; } };
}

// --- Pierre ---------------------------------------------------------------------------------------
// Moellon unité (1 × 1 × 1) : cube aux arêtes usées, faces bosselées ; le bruit suit la position, donc sans fente.
export function stoneGeometry(seed = 1, name = 'stone', round = .32) {
  const box = new THREE.BoxGeometry(1, 1, 1, 7, 7, 7); box.deleteAttribute('uv'); box.deleteAttribute('normal');
  const geometry = mergeVertices(box, 1e-4), p = geometry.attributes.position, v = new THREE.Vector3(), core = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); core.copy(v).clampScalar(-.5 + round / 2, .5 - round / 2);
    const away = v.clone().sub(core); if (away.lengthSq() > 0) v.copy(core).addScaledVector(away.normalize(), round / 2);
    const n = Math.sin(v.x * 5.1 + seed * 1.7) * Math.sin(v.y * 4.3 + seed * 2.9) * Math.sin(v.z * 4.7 + seed) + .5 * Math.sin(v.x * 11 + v.y * 9 + seed * 3) * Math.sin(v.z * 12 - v.y * 7 + seed);
    v.multiplyScalar(1 + .085 * n); p.setXYZ(i, v.x, v.y, v.z);
  }
  // uv par face dominante, sur une copie non indexée : la photo n'est pas étirée, l'ombrage reste lisse.
  geometry.computeVertexNormals();
  const flat = geometry.toNonIndexed(), at = flat.attributes.position, uv = new Float32Array(at.count * 2), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < at.count; i += 3) {
    a.fromBufferAttribute(at, i); b.fromBufferAttribute(at, i + 1); c.fromBufferAttribute(at, i + 2);
    const n = b.clone().sub(a).cross(c.clone().sub(a)), [x, y, z] = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
    [a, b, c].forEach((q, k) => { const [s, t] = y >= x && y >= z ? [q.x, q.z] : x >= z ? [q.z, q.y] : [q.x, q.y]; uv.set([s * .32 / PBR[name].size + seed * .37, t * .32 / PBR[name].size + seed * .61], (i + k) * 2); });
  }
  flat.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return flat;
}
