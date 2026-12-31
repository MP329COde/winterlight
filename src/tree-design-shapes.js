// Formes des suspensions d'une décoration libre, en unités d'ornement : rayon ≈ 1, attache en y = +1.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as painted from './tree-ornament-shapes.js';
import { PAINTED_SHAPES } from './tree-design.js';

const lathe = (profile, segments = 32) => new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), segments);
const sphere = () => new THREE.SphereGeometry(1, 32, 22);

function ribbed() {
  const geometry = new THREE.SphereGeometry(1, 64, 22), p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 1 + .06 * Math.abs(Math.cos(Math.atan2(p.getX(i), p.getZ(i)) * 8)) - .03;
    p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
  }
  geometry.computeVertexNormals();
  return geometry;
}
function extrude(shape, depth) {
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: .2, bevelSize: .14, bevelSegments: 4, curveSegments: 24 })
    .translate(0, 0, -depth / 2);
}
function heart() {
  const s = new THREE.Shape();
  s.moveTo(0, -.95);
  s.bezierCurveTo(-1.35, -.1, -1.1, .98, -.48, .94);
  s.bezierCurveTo(-.14, .94, 0, .66, 0, .46);
  s.bezierCurveTo(0, .66, .14, .94, .48, .94);
  s.bezierCurveTo(1.1, .98, 1.35, -.1, 0, -.95);
  return extrude(s, .28);
}
function star() {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? .48 : 1.12, a = Math.PI / 2 + i * Math.PI / 5;
    s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  return extrude(s, .22);
}
export function pinecone() {
  const scale = new THREE.SphereGeometry(1, 7, 5), parts = [];
  for (let row = 0; row < 8; row++) for (let j = 0; j < 7; j++) {
    const angle = j * Math.PI * 2 / 7 + row * 2.4, t = row / 8;
    const radius = .5 * Math.sin((t * .82 + .12) * Math.PI);
    parts.push(scale.clone().scale(.26, .13, .36).rotateX(-.4).rotateY(angle)
      .translate(Math.sin(angle) * radius, t * 1.8 - .95, Math.cos(angle) * radius));
  }
  const geometry = mergeGeometries(parts);
  parts.forEach(part => part.dispose()); scale.dispose();
  return geometry;
}

const PLAIN = {
  ball: sphere, band: sphere, dots: sphere, swirl: sphere, ribbed,
  drop: () => lathe([[.001, -1.45], [.3, -1.05], [.66, -.45], [.72, .1], [.5, .65], [.17, .95], [.001, 1]]),
  onion: () => lathe([[.001, -1.25], [.14, -1.0], [.62, -.72], [.98, -.18], [.9, .34], [.52, .7], [.22, .86], [.001, 1]]),
  olive: () => sphere().scale(.68, 1.28, .68).translate(0, -.26, 0),
  heart, star, pinecone
};

// Géométrie principale d'une forme (nouvelle à chaque appel, à libérer par l'appelant).
export const ornamentGeometry = shape => PAINTED_SHAPES.has(shape) ? painted[shape]() : (PLAIN[shape] ?? sphere)();

// Décor rapporté d'une boule : sa géométrie (autour de la boule unité) et sa matière.
export function accentGeometry(shape) {
  if (shape === 'band') {
    return { matter: 'gold', geometry: mergeGeometries([
      new THREE.TorusGeometry(1.005, .045, 8, 48).rotateX(Math.PI / 2).translate(0, .06, 0),
      new THREE.TorusGeometry(.955, .022, 6, 48).rotateX(Math.PI / 2).translate(0, .32, 0),
      new THREE.TorusGeometry(.955, .022, 6, 48).rotateX(Math.PI / 2).translate(0, -.22, 0)]) };
  }
  if (shape === 'dots') {
    const parts = [];
    for (let i = 0; i < 26; i++) {
      const y = 1 - 2 * (i + .5) / 26, r = Math.sqrt(1 - y * y), a = i * 2.39996;
      parts.push(new THREE.SphereGeometry(.13, 10, 6).scale(1, 1, .35)
        .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)))
        .translate(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    return { matter: 'white', geometry: mergeGeometries(parts) };
  }
  if (shape === 'swirl') {
    const curve = new THREE.CatmullRomCurve3(Array.from({ length: 80 }, (_, i) => {
      const u = i / 79, y = -.9 + 1.8 * u, r = Math.sqrt(1 - y * y) * 1.01, a = u * Math.PI * 7;
      return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    }));
    return { matter: 'white', geometry: new THREE.TubeGeometry(curve, 240, .055, 8) };
  }
  return null;
}
