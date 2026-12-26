// Formes d'ampoules (accroche en haut, à l'origine) et douilles.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const lathe = (profile, sides = 16) => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-4), y)), sides);
const extrude = (shape, depth) => new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: .004, bevelThickness: .006, bevelSegments: 2 }).translate(0, 0, -depth / 2);

function star() {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const r = i % 2 ? .024 : .056, a = i / 5 * Math.PI + Math.PI / 2; shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
  shape.closePath();
  return extrude(shape, .014);
}
function heart() {
  const s = new THREE.Shape();
  s.moveTo(0, -.042);
  s.bezierCurveTo(-.062, -.002, -.05, .044, -.022, .042);
  s.bezierCurveTo(-.006, .042, 0, .028, 0, .02);
  s.bezierCurveTo(0, .028, .006, .042, .022, .042);
  s.bezierCurveTo(.05, .044, .062, -.002, 0, -.042);
  return extrude(s, .016);
}
function snowflake() {
  const arms = [];
  for (let i = 0; i < 6; i++) {
    const arm = [new THREE.BoxGeometry(.008, .062, .008).translate(0, .031, 0)];
    for (const side of [-1, 1]) arm.push(new THREE.BoxGeometry(.006, .022, .006).translate(0, .011, 0).rotateZ(side * -.9).translate(0, .034, 0));
    const merged = mergeGeometries(arm);
    arm.forEach(part => part.dispose());
    arms.push(merged.rotateZ(i * Math.PI / 3));
  }
  const geometry = mergeGeometries(arms);
  arms.forEach(arm => arm.dispose());
  return geometry;
}
function pinecone() {
  const points = Array.from({ length: 13 }, (_, i) => { const t = i / 12; return [Math.sin(Math.PI * t) * .03 * (i % 2 ? .75 : 1) * (.7 + .4 * t), t * .085 - .06]; });
  return lathe(points, 12);
}

const SHAPES = {
  mini: () => new THREE.SphereGeometry(.028, 14, 12).scale(1, 1.4, 1),
  globe: () => new THREE.SphereGeometry(.055, 24, 18),
  retro: () => lathe([[0, -.075], [.018, -.066], [.036, -.036], [.034, -.008], [.018, .022], [0, .026]]),
  icicle: () => new THREE.ConeGeometry(.02, .15, 10).rotateX(Math.PI).translate(0, -.05, 0),
  star,
  candle: () => lathe([[0, -.03], [.015, -.028], [.019, -.008], [.017, .016], [.009, .036], [.002, .052], [0, .054]]),
  pearl: () => new THREE.SphereGeometry(.014, 12, 10),
  snowflake, heart, pinecone,
  lantern: () => lathe([[0, -.058], [.022, -.056], [.048, -.028], [.05, .004], [.032, .032], [.014, .04], [0, .04]], 8),
  bell: () => lathe([[0, -.02], [.044, -.044], [.036, -.032], [.028, .004], [.016, .028], [0, .034]])
};
// Hauteur du sommet de chaque forme : la douille se pose là.
const TOPS = { mini: .038, globe: .054, retro: .026, icicle: .024, star: .052, candle: -.03, pearl: .013, snowflake: .06, heart: .045, lantern: .04, bell: .034, pinecone: .022 };

export const bulbGeometry = (shape, size = 1) => (SHAPES[shape] ?? SHAPES.mini)().scale(size, size, size);
export function socketGeometry(shape, size = 1) {
  // La flamme (bougie) se pose sur sa douille ; les autres ampoules pendent sous la leur.
  const top = TOPS[shape] ?? TOPS.mini, height = shape === 'candle' ? .04 : .018;
  return new THREE.CylinderGeometry(.009, .011, height, 10).translate(0, shape === 'candle' ? top - height / 2 : top + height / 2 - .002, 0).scale(size, size, size);
}
