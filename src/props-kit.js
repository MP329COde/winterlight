// Outils communs des accessoires de fête (fenêtres, couronnes, personnages…). Sans DOM : les
// textures sont calculées pixel par pixel, les mêmes en test, dans l'application et au précalcul.
import * as THREE from 'three';
import { createNeedleShootGeometry } from './conifer.js';

export const srgb = hex => new THREE.Color().setStyle(hex, THREE.SRGBColorSpace);
export const bump = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

export const material = (hex, options = {}) => new THREE.MeshStandardMaterial({ color: srgb(hex), roughness: .7, ...options });
export const glowMaterial = (hex, intensity = 2.5) => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: srgb(hex), emissiveIntensity: intensity,
  userData: { bulb: true } });

export function mesh(parent, geometry, mat, x = 0, y = 0, z = 0) {
  const object = new THREE.Mesh(geometry, mat);
  object.position.set(x, y, z); object.castShadow = object.receiveShadow = true;
  parent.add(object);
  return object;
}

export function disposeTree(group) {
  const items = new Set();
  group.traverse(child => {
    if (child.geometry) items.add(child.geometry);
    for (const mat of [child.material].flat()) if (mat) { items.add(mat); for (const map of [mat.map, mat.normalMap, mat.roughnessMap, mat.emissiveMap]) if (map) items.add(map); }
    if (child.isInstancedMesh) child.dispose();
  });
  items.forEach(item => item.dispose());
}

// Flamme en goutte : ventre rond au-dessus de la mèche, pointe effilée (base en y = 0).
export const flameGeometry = (radius, height) => new THREE.LatheGeometry(
  [[0, 0], [.62, .06], [.95, .18], [1, .3], [.82, .48], [.5, .68], [.22, .84], [0, 1]].map(([r, y]) => new THREE.Vector2(r * radius, y * height)), 20);

// Chapelet d'instances le long d'une courbe ; each règle position et orientation de l'instance.
export function instances(parent, geometry, mat, count, each, colors) {
  const out = new THREE.InstancedMesh(geometry, mat, count), o = new THREE.Object3D(), color = new THREE.Color();
  for (let i = 0; i < count; i++) {
    o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.setScalar(1);
    each(i, o); o.updateMatrix(); out.setMatrixAt(i, o.matrix);
    if (colors) out.setColorAt(i, color.copy(srgb(colors[i % colors.length])));
  }
  out.castShadow = out.receiveShadow = true; out.computeBoundingSphere(); parent.add(out);
  return out;
}

// Rameau à vraies aiguilles (conifer.js), ses couleurs ramenées à des nuances claires : la teinte vient alors
// de la couleur d'instance (verts, or, givre).
export function whiteSprig(species = 'fir', detail = 'low') {
  const geometry = createNeedleShootGeometry(species, detail), color = geometry.attributes.color;
  let top = 0;
  for (let i = 0; i < color.count; i++) top = Math.max(top, color.getY(i));
  for (let i = 0; i < color.count; i++) { const shade = .45 + .75 * color.getY(i) / top; color.setXYZ(i, shade, shade, shade); }
  return geometry;
}

// Feuillage d'aiguilles autour d'une courbe (couronnes, objets de fête). count : densité voulue, en aiguilles.
export function foliage(parent, curve, radius, count, greens = ['#1f4a2c', '#2d6038', '#3c7044', '#19402a']) {
  const up = new THREE.Vector3(0, 1, 0), tangent = new THREE.Vector3(), direction = new THREE.Vector3();
  const sprigs = Math.min(260, Math.max(10, Math.round(count / 7)));
  return instances(parent, whiteSprig(), new THREE.MeshStandardMaterial({ roughness: .75, vertexColors: true, side: THREE.DoubleSide }), sprigs, (i, o) => {
    const u = (i + bump(i, 1)) / sprigs;
    curve.getPointAt(Math.min(1, u), o.position); curve.getTangentAt(Math.min(1, u), tangent);
    direction.set(bump(i, 2) - .5, bump(i, 3) - .5, bump(i, 4) - .5).normalize().addScaledVector(tangent, i % 2 ? .9 : -.4).normalize();
    o.quaternion.setFromUnitVectors(up, direction); o.rotateY(bump(i, 6) * 6.28);
    o.scale.setScalar(radius * (1.15 + .7 * bump(i, 5)));
  }, greens);
}

// Image RGBA calculée : sample(u, v) → [r, g, b, a] dans 0…255, v = 0 en bas.
export function paintTexture(width, height, sample) {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    data.set(sample((x + .5) / width, (y + .5) / height), (y * width + x) * 4);
  }
  const texture = new THREE.DataTexture(data, width, height);
  texture.colorSpace = THREE.SRGBColorSpace; texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true; texture.needsUpdate = true;
  return texture;
}

// Même image demandée par plusieurs objets (fenêtres d'un village) : peinte une seule fois, et une seule
// fois sur la carte graphique (Source commune). make() → sample(u, v). Mémoire bornée, plus anciennes d'abord.
const painted = new Map(), PAINTED_LIMIT = 24 * 1024 * 1024;
let paintedBytes = 0;
export function paintShared(key, width, height, make) {
  key = `${key}:${width}x${height}`;
  const known = painted.get(key);
  if (known) {
    painted.delete(key); painted.set(key, known);
    const texture = paintTexture(0, 0);
    // version seule : needsUpdate renverrait l'image déjà présente sur la carte graphique.
    texture.source = known; texture.version++;
    return texture;
  }
  const texture = paintTexture(width, height, make());
  painted.set(key, texture.source); paintedBytes += width * height * 4;
  for (const [old, { data }] of painted) {
    if (paintedBytes <= PAINTED_LIMIT || old === key) break;
    painted.delete(old); paintedBytes -= data.width * data.height * 4;
  }
  return texture;
}

export const mix = (a, b, t) => a.map((value, i) => value + (b[i] - value) * Math.min(1, Math.max(0, t)));
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Relief d'étoffe calculé (carte de normales répétable) : mailles de tricot ou toile tissée.
const reliefs = {};
function reliefData(kind, size = 128) {
  const tau = Math.PI * 2, height = (x, y) => {
    const u = (x % size) / size, v = (y % size) / size;
    if (kind === 'knit') {
      const column = u * 8 % 1, side = Math.abs(column - .5);
      return Math.pow(Math.abs(Math.sin((v * 10 + side * 1.1) * Math.PI)), .6) * Math.sin(Math.min(1, side * 2.1) * Math.PI) * 2.6;
    }
    const warp = Math.sin(u * 24 * tau / 2), weft = Math.sin(v * 24 * tau / 2);
    return (Math.abs(warp) * (warp * weft > 0 ? 1 : .35) + Math.abs(weft) * (warp * weft > 0 ? .35 : 1)) * 1.1 + bump(x, y) * .5;
  };
  const data = new Uint8Array(size * size * 4), n = new THREE.Vector3();
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    n.set(height(x + size - 1, y) - height(x + 1, y), height(x, y + size - 1) - height(x, y + 1), 1).normalize();
    data.set([(n.x + 1) * 127.5, (n.y + 1) * 127.5, (n.z + 1) * 127.5, 255], (y * size + x) * 4);
  }
  return data;
}

export function fabric(hex, kind = 'knit', repeat = [8, 8], options = {}) {
  const normalMap = new THREE.DataTexture(reliefs[kind] ??= reliefData(kind), 128, 128);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping; normalMap.repeat.set(...repeat);
  normalMap.magFilter = THREE.LinearFilter; normalMap.minFilter = THREE.LinearMipmapLinearFilter; normalMap.generateMipmaps = true; normalMap.needsUpdate = true;
  return new THREE.MeshPhysicalMaterial({ color: srgb(hex), normalMap, roughness: .95, sheen: .5, sheenRoughness: .6, sheenColor: srgb(hex), ...options });
}
