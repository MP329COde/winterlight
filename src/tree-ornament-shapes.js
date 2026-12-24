// Formes des décorations suspendues et des cimiers du sapin : géométries procédurales à couleurs
// par sommet, en unités d'ornement (≈ 1 = rayon d'une boule). Le haut (accroche) est en y = +1.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const color = new THREE.Color();

// Toutes les pièces sont désindexées et colorées avant fusion (attributs identiques).
export function paint(geometry, hex) {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  if (flat !== geometry) geometry.dispose();
  const count = flat.attributes.position.count, colors = new Float32Array(count * 3);
  color.set(hex);
  for (let i = 0; i < count; i++) color.toArray(colors, i * 3);
  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (!flat.attributes.uv) flat.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  return flat;
}

export function merge(parts) {
  const geometry = mergeGeometries(parts);
  parts.forEach(part => part.dispose());
  return geometry;
}

const ball = (r, x, y, z, hex, segments = 10) =>
  paint(new THREE.SphereGeometry(r, segments, Math.max(6, segments - 2)).translate(x, y, z), hex);
const tube = (points, radius, hex, segments = 32) =>
  paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p))), segments, radius, 8), hex);
const lathe = (profile, hex, segments = 24) =>
  paint(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), segments), hex);

// Silhouette plate découpée et biseautée (biscuits, bois, paille).
function slab(points, depth, hex) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  return paint(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: depth * .35,
    bevelSize: depth * .35, bevelSegments: 2, curveSegments: 16 }).translate(0, 0, -depth / 2), hex);
}
const starPoints = (branches, outer, inner) => Array.from({ length: branches * 2 }, (_, i) => {
  const r = i % 2 ? inner : outer, a = Math.PI / 2 + i * Math.PI / branches;
  return [Math.cos(a) * r, Math.sin(a) * r];
});

// Sucre d'orge : crosse rouge et blanche (rayures par alternance de tronçons).
export function candyCane() {
  const curve = new THREE.CatmullRomCurve3([[.25, -1.6, 0], [.25, -.3, 0], [.25, .45, 0], [0, .95, 0],
    [-.4, .85, 0], [-.5, .4, 0]].map(p => new THREE.Vector3(...p)));
  const geometry = new THREE.TubeGeometry(curve, 96, .17, 10);
  const position = geometry.attributes.position, colors = new Float32Array(position.count * 3);
  const uv = geometry.attributes.uv;
  for (let i = 0; i < position.count; i++) {
    // Rayures hélicoïdales : le long du tube (u) et autour (v).
    color.set(Math.floor(uv.getX(i) * 11 + uv.getY(i)) % 2 ? 0xfff6ee : 0xb81420).toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const body = geometry.toNonIndexed(); geometry.dispose();
  return merge([body, ball(.17, .25, -1.6, 0, 0xb81420), ball(.17, -.5, .4, 0, 0xfff6ee)]);
}

// Clochette : robe évasée à lèvre roulée, battant et ruban.
export function bell() {
  return merge([
    lathe([[.01, .95], [.28, .9], [.46, .65], [.5, .2], [.58, -.25], [.76, -.6], [.98, -.78], [1, -.9], [.88, -.94], [.8, -.84], [.55, -.55], [.01, -.5]], 0xd9a93c),
    paint(new THREE.TorusGeometry(.57, .045, 8, 32).rotateX(Math.PI / 2).translate(0, -.22, 0), 0xf6d77a),
    ball(.2, 0, -1, 0, 0xb8862c),
    paint(new THREE.TorusGeometry(.2, .07, 8, 16, Math.PI).rotateZ(.6).translate(-.18, .96, 0), 0xa3151f),
    paint(new THREE.TorusGeometry(.2, .07, 8, 16, Math.PI).rotateZ(-.6).translate(.18, .96, 0), 0xa3151f)
  ]);
}

// Flocon de cristal à six branches ramifiées.
export function snowflake() {
  const parts = [ball(.16, 0, 0, 0, 0xffffff)];
  for (let i = 0; i < 6; i++) {
    const arm = [paint(new THREE.CylinderGeometry(.045, .065, 1.05, 6).translate(0, .52, 0), 0xeaf4ff),
      ball(.085, 0, 1.06, 0, 0xffffff, 8)];
    for (const [at, length] of [[.42, .34], [.72, .24]]) for (const side of [-1, 1]) {
      arm.push(paint(new THREE.CylinderGeometry(.025, .038, length, 5).translate(0, length / 2, 0)
        .rotateZ(side * .9).translate(0, at, 0), 0xdcecff));
    }
    const geometry = merge(arm).rotateZ(i * Math.PI / 3);
    parts.push(geometry);
  }
  return merge(parts);
}

// Glaçon torsadé qui pend.
export function icicle() {
  const geometry = new THREE.LatheGeometry([[.01, -2.4], [.07, -1.9], [.11, -1.2], [.2, -.5], [.24, 0], [.19, .55], [.28, .75], [.16, .95], [.01, 1]]
    .map(([x, y]) => new THREE.Vector2(x, y)), 18);
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), k = 1 + .22 * Math.cos(Math.atan2(p.getZ(i), p.getX(i)) * 3 + y * 4);
    p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k);
  }
  geometry.computeVertexNormals();
  return paint(geometry, 0xe4f3ff);
}

// Étoile de bois ajourée : deux étoiles décalées et un bouton.
export function woodStar() {
  return merge([slab(starPoints(5, 1.05, .46), .16, 0xc59a64),
    slab(starPoints(5, .66, .3), .26, 0xe3c391), ball(.14, 0, 0, .2, 0xa3151f)]);
}

// Étoile de paille : brins croisés liés d'un fil rouge.
export function strawStar() {
  const parts = [];
  for (let i = 0; i < 8; i++) {
    parts.push(paint(new THREE.CylinderGeometry(.045, .045, i % 2 ? 1.7 : 2.3, 6)
      .rotateZ(i * Math.PI / 8).translate(0, 0, i * .006), i % 2 ? 0xd9b45c : 0xe9cc7d));
  }
  parts.push(paint(new THREE.TorusGeometry(.2, .05, 8, 20), 0xa3151f));
  return merge(parts);
}

// Bonhomme en pain d'épices : silhouette, glaçage blanc, boutons.
export function gingerbread() {
  const outline = [[-.22, .38], [-.82, .3], [-.86, .02], [-.3, -.04], [-.34, -.34], [-.66, -.92], [-.38, -1.08], [0, -.58],
    [.38, -1.08], [.66, -.92], [.34, -.34], [.3, -.04], [.86, .02], [.82, .3], [.22, .38]];
  const parts = [slab(outline, .18, 0x9a5a2b), paint(new THREE.CylinderGeometry(.42, .42, .26, 28).rotateX(Math.PI / 2).translate(0, .66, 0), 0x9a5a2b)];
  for (const x of [-.15, .15]) parts.push(ball(.055, x, .74, .15, 0x2a1408, 8));
  parts.push(tube([[-.2, .58, .15], [0, .48, .16], [.2, .58, .15]], .032, 0xfff6ee, 16));
  for (const y of [.18, -.05, -.28]) parts.push(ball(.075, 0, y, .14, y === -.05 ? 0xfff6ee : 0xb81420, 8));
  for (const [x, y] of [[-.68, .17], [.68, .17], [-.46, -.86], [.46, -.86]]) {
    parts.push(tube([[x - .1, y - .08, .13], [x - .03, y + .05, .14], [x + .04, y - .05, .14], [x + .11, y + .08, .13]], .028, 0xfff6ee, 16));
  }
  return merge(parts);
}

// Tranche d'orange séchée et bâtons de cannelle liés.
export function orangeSlice() {
  const parts = [paint(new THREE.TorusGeometry(.86, .12, 10, 36), 0xc9621a),
    paint(new THREE.CylinderGeometry(.84, .84, .07, 36).rotateX(Math.PI / 2), 0xe8922e)];
  for (let i = 0; i < 9; i++) {
    const wedge = new THREE.CircleGeometry(.68, 6, i * Math.PI * 2 / 9 + .07, Math.PI * 2 / 9 - .14);
    parts.push(paint(wedge.translate(0, 0, .05), 0xf6b04a));
    parts.push(paint(wedge.clone().rotateY(Math.PI), 0xf6b04a));
  }
  parts.push(ball(.11, 0, 0, .04, 0xfbe0ae, 8));
  return merge(parts);
}

// Nœud de velours à deux boucles et deux pans.
export function velvetBow(hex = 0x9a1016) {
  const parts = [ball(.19, 0, 0, .06, hex)];
  for (const side of [-1, 1]) {
    parts.push(tube([[0, 0, 0], [side * .5, .42, .1], [side * .95, .28, .06], [side * .86, -.16, .08], [0, 0, .02]], .13, hex));
    parts.push(tube([[0, -.05, .05], [side * .3, -.55, .12], [side * .24, -1.05, .02], [side * .52, -1.45, .06]], .11, hex));
  }
  return merge(parts);
}

// ——— Cimiers (sommet du sapin) : base en y = 0, hauteur ≈ 2 à 3 unités ———
export function starburstTopper() {
  const parts = [ball(.3, 0, 1.2, 0, 0xfff0bd, 16), paint(new THREE.TorusGeometry(.46, .045, 8, 40).translate(0, 1.2, 0), 0xf2c14e)];
  for (let i = 0; i < 16; i++) {
    const length = i % 4 === 0 ? 1.35 : i % 2 ? .62 : .95;
    parts.push(paint(new THREE.ConeGeometry(.085, length, 4).translate(0, length / 2 + .28, 0)
      .rotateZ(i * Math.PI / 8).translate(0, 1.2, 0), i % 2 ? 0xfff0bd : 0xf2c14e));
  }
  return merge(parts);
}

export const snowflakeTopper = () => snowflake().translate(0, 1.15, 0);

export function spireTopper() {
  return merge([
    lathe([[.01, 0], [.2, .06], [.13, .3], [.4, .55], [.54, .84], [.42, 1.12], [.14, 1.32], [.1, 1.5], [.27, 1.72], [.2, 1.95], [.08, 2.1], [.05, 2.6], [.005, 3]], 0xe9d9ac, 40),
    paint(new THREE.TorusGeometry(.54, .035, 8, 40).rotateX(Math.PI / 2).translate(0, .84, 0), 0xfff6ee),
    paint(new THREE.TorusGeometry(.27, .028, 8, 32).rotateX(Math.PI / 2).translate(0, 1.72, 0), 0xa3151f)
  ]);
}

// Ange : robe plissée, ailes à plumes, tête, chevelure et auréole.
export function angelTopper() {
  const robe = new THREE.LatheGeometry([[.78, 0], [.66, .2], [.42, .7], [.26, 1.1], [.3, 1.35], [.12, 1.5]].map(([x, y]) => new THREE.Vector2(x, y)), 48);
  const p = robe.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = 1 + .09 * Math.cos(Math.atan2(p.getZ(i), p.getX(i)) * 12) * Math.max(0, 1 - p.getY(i));
    p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k);
  }
  robe.computeVertexNormals();
  const parts = [paint(robe, 0xf7efdc),
    paint(new THREE.TorusGeometry(.76, .045, 8, 48).rotateX(Math.PI / 2).translate(0, .03, 0), 0xd9a93c),
    ball(.27, 0, 1.72, 0, 0xf0c9a4, 20),
    paint(new THREE.SphereGeometry(.3, 20, 12, 0, Math.PI * 2, 0, Math.PI * .55).rotateX(-.45).translate(0, 1.75, -.03), 0xb9873a),
    paint(new THREE.TorusGeometry(.22, .032, 8, 32).rotateX(Math.PI / 2 - .25).translate(0, 2.14, -.05), 0xffd86b)];
  for (const side of [-1, 1]) {
    parts.push(tube([[side * .24, 1.3, 0], [side * .42, 1.02, .22], [side * .1, .98, .4]], .09, 0xf7efdc));
    parts.push(ball(.085, side * .06, .98, .41, 0xf0c9a4, 8));
    for (let i = 0; i < 6; i++) {
      parts.push(paint(new THREE.SphereGeometry(1, 10, 8).scale(.11, .5 - i * .045, .04).translate(0, .42 - i * .035, 0)
        .rotateZ(-side * (.35 + i * .27)).translate(side * .16, 1.22, -.24 - i * .012), i % 2 ? 0xfffaf0 : 0xf1e3bd));
    }
  }
  return merge(parts);
}

export function bowTopper() {
  return merge([velvetBow(0xa3151f).translate(0, 1.2, .1), velvetBow(0xc9932e).scale(.62, .62, .62).translate(0, 1.24, .28),
    ball(.2, 0, 1.22, .45, 0xf2c14e, 16)]);
}
