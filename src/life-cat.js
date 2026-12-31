import * as THREE from 'three';
import { contactShadow } from './textile-decor.js';
import { beat } from './motion-fx.js';
import { mesh, smooth, srgb } from './props-kit.js';
import { blob, carve, field, limb, sculpt } from './sculpt.js';

// ── Chat roux tigré endormi en boule ─────────────────────────────────────────────────────
// Corps en croissant (hanche et épaule lisibles), tête tournée vers la pièce et posée sur les pattes,
// paupières closes modelées, oreilles en pavillon, queue annelée ramenée devant jusqu'au museau.
// Peau modelée (sculpt.js), puis pelage semé brin à brin : longueur, sens, mèche et teinte par zone.
// La respiration (≈ 3,5 s), une oreille qui frémit et le bout de la queue suivent le temps de vie.
// Repère : posé au sol en y = 0, tête vers +x (vers l'âtre), face vers +z (vers la pièce).

const SIDES = [-1, 1];
// Roux volontairement peu saturés : la lueur du feu ajoute sa propre couleur.
const [ROUX, FAUVE, BRUN, CREME, ROSE] = ['#6f4c30', '#8f7252', '#2e190e', '#a89a84', '#7c5549'].map(hex => srgb(hex));
const COAT = '#6f4c30';

// Partie articulée : pivot en `at` ; ses volumes restent décrits dans le repère du corps.
function joint(parent, at) {
  const pivot = new THREE.Group(), local = new THREE.Group();
  pivot.position.set(...at); local.position.set(...at).negate();
  pivot.add(local); parent.add(pivot);
  return { pivot, local };
}

// ── Aléa fixe ──
const hash = (x, y, z) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647);
  h = Math.imul(h ^ h >>> 13, 1274126177);
  return ((h ^ h >>> 16) >>> 0) / 4294967296;
};
// Bruit continu (0…1) dans l'espace.
function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const f = t => t * t * (3 - 2 * t), u = f(x - i), v = f(y - j), w = f(z - k), mix1 = (a, b, t) => a + (b - a) * t;
  const plane = n => mix1(mix1(hash(i, j, n), hash(i + 1, j, n), u), mix1(hash(i, j + 1, n), hash(i + 1, j + 1, n), u), v);
  return mix1(plane(k), plane(k + 1), w);
}

// ── Pelage ──
// Un poil : lame à trois pans, courbée vers la peau, sombre au pied et claire au bout.
function strandGeometry() {
  const rings = [[0, 1, .45], [.38, .9, .82], [.74, .62, 1.02]], position = [], color = [], index = [];
  for (const [y, r, tone] of rings) for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2;
    position.push(r * Math.sin(a), y, r * Math.cos(a) - 2.2 * y * y); color.push(tone, tone, tone);
  }
  position.push(0, 1, -2.2); color.push(1.08, 1.08, 1.08);
  for (let r = 0; r < 3; r++) for (let i = 0; i < 3; i++) {
    const a = r * 3 + i, b = r * 3 + (i + 1) % 3;
    if (r === 2) index.push(a, b, 9); else index.push(a, b, a + 3, b, b + 3, a + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(index);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((v, i) => i % 3 === 1 ? 0 : v), 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  return geometry;
}

// Chaque poil prend la lumière de la peau d'où il sort ; en silhouette, la lumière traverse le pelage
// et l'éclaircit un peu (contre-jour).
function coatMaterial(rim) {
  const coat = new THREE.MeshStandardMaterial({ roughness: .82, vertexColors: true, envMapIntensity: .6 });
  coat.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec3 skinNormal;\n' + shader.vertexShader
      .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\ntransformedNormal = normalize(normalMatrix * skinNormal);')
      // Ombres lues un peu au-dessus de la peau : au ras de celle-ci, les pieds des poils se piquaient de noir.
      .replace('#include <shadowmap_vertex>', `#if defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS + NUM_DIR_LIGHT_SHADOWS + NUM_POINT_LIGHT_SHADOWS > 0
        worldPosition.xyz += normalize(mat3(modelMatrix) * skinNormal) * .014;
        #endif
        #include <shadowmap_vertex>`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vColor.rgb *= 1.0 + ${rim.toFixed(2)} * color.r * pow(1.0 - abs(dot(normalize(-mvPosition.xyz), transformedNormal)), 3.0);`);
    // Le reflet d'une surface lisse délavait les rayures sombres : celui d'un pelage est bien plus faible.
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= .3;');
  };
  coat.customProgramCacheKey = () => `cat-fur-${rim}`;
  return coat;
}

// Sème `count` poils sur une peau, au prorata des surfaces. zone(p, n, out) règle chaque poil :
// out.flow (sens), long, wide, lift (0 couché … 1 dressé) et tone (teinte, ombre comprise). keep(p, n) : densité locale.
// Les poils voisins convergent vers la pointe d'une même mèche (`clump`, taille en mètres).
function groom(parent, skin, { count, zone, paint, keep = null, clump = .011, gather = .34, blur = .5, seed = 0, rim = .7, bold = 1 }) {
  const { position, normal } = skin.geometry.attributes, index = skin.geometry.index;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), areas = new Float32Array(index.count / 3);
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  const style = { flow: new THREE.Vector3(), long: .015, wide: .0005, lift: .3, tone: 1 };
  let total = 0;
  for (let t = 0; t < areas.length; t++) {
    a.fromBufferAttribute(position, index.getX(t * 3)); b.fromBufferAttribute(position, index.getX(t * 3 + 1)); c.fromBufferAttribute(position, index.getX(t * 3 + 2));
    p.copy(a).add(b).add(c).multiplyScalar(1 / 3);
    const area = n.copy(b.sub(a).cross(c.sub(a))).length();
    total += keep ? area * keep(p, n.normalize()) : area; areas[t] = total;
  }
  const way = new THREE.Vector3(), side = new THREE.Vector3(), out = new THREE.Vector3(), tuft = new THREE.Vector3(), spot = new THREE.Vector3();
  const matrix = new THREE.Matrix4(), color = new THREE.Color(), matrices = new Float32Array(count * 16), colors = new Float32Array(count * 3), normals = new Float32Array(count * 3);
  let made = 0;
  for (let i = 0; i < count; i++) {
    const r = k => hash(i, k, 91 + seed), goal = (i + r(0)) / count * total;
    let low = 0, high = areas.length - 1;
    while (low < high) { const mid = low + high >> 1; if (areas[mid] < goal) low = mid + 1; else high = mid; }
    let u = r(1), v = r(2);
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    p.set(0, 0, 0); n.set(0, 0, 0);
    for (const [k, w] of [[0, 1 - u - v], [1, u], [2, v]]) {
      const id = index.getX(low * 3 + k);
      p.addScaledVector(a.fromBufferAttribute(position, id), w); n.addScaledVector(b.fromBufferAttribute(normal, id), w);
    }
    n.normalize();
    Object.assign(style, { long: .015, wide: .0005, lift: .3, tone: 1 });
    zone(p, n, style);
    // Mèche la plus proche parmi les cases voisines : son centre, sa longueur et sa teinte.
    const gx = p.x / clump, gy = p.y / clump, gz = p.z / clump, ix = Math.floor(gx), iy = Math.floor(gy), iz = Math.floor(gz);
    let near = 9, id = 0;
    for (let q = 0; q < 8; q++) {
      const x = ix + (q & 1 ? (gx - ix < .5 ? -1 : 1) : 0), y = iy + (q & 2 ? (gy - iy < .5 ? -1 : 1) : 0), z = iz + (q & 4 ? (gz - iz < .5 ? -1 : 1) : 0);
      const tx = x + hash(x, y, z), ty = y + hash(y, z, x + 7), tz = z + hash(z, x, y + 13), d = (tx - gx) ** 2 + (ty - gy) ** 2 + (tz - gz) ** 2;
      if (d < near) { near = d; tuft.set(tx, ty, tz).multiplyScalar(clump); id = hash(x + 31, y, z); }
    }
    const long = style.long * (.62 + .38 * r(4) + .45 * (id - .4) + (r(5) > .94 ? .45 : 0));
    // Sens du poil : écoulement de la zone projeté sur la peau, dévié par mèche et par poil.
    way.copy(style.flow).addScaledVector(n, -style.flow.dot(n)).normalize();
    side.crossVectors(n, way);
    way.addScaledVector(side, (id - .5) * .5 + (r(6) - .5) * .42);
    spot.copy(p).lerp(tuft, blur);
    tuft.sub(p); tuft.addScaledVector(n, -tuft.dot(n));
    way.addScaledVector(tuft, gather / long).normalize();
    const lift = style.lift * (.7 + .8 * r(7) + .3 * id);
    way.addScaledVector(n, lift).normalize();
    side.crossVectors(way, n).normalize(); out.crossVectors(side, way).normalize();
    const wide = bold * style.wide * (.75 + .6 * r(8));
    matrix.makeBasis(side.multiplyScalar(wide), way.multiplyScalar(long), out.multiplyScalar(wide)).setPosition(p);
    matrix.toArray(matrices, made * 16);
    paint(spot.x, spot.y, spot.z, color, n);
    const tone = style.tone * (.84 + .2 * r(9) + .2 * id);
    color.multiplyScalar(tone).toArray(colors, made * 3);
    // Un léger désordre des normales : chaque poil accroche la lumière à sa façon.
    n.x += (r(10) - .5) * .5; n.y += (r(11) - .5) * .5; n.z += (r(12) - .5) * .5;
    n.normalize().toArray(normals, made * 3);
    made++;
  }
  const geometry = strandGeometry();
  geometry.setAttribute('skinNormal', new THREE.InstancedBufferAttribute(normals, 3));
  const hairs = new THREE.InstancedMesh(geometry, coatMaterial(rim), made);
  hairs.instanceMatrix = new THREE.InstancedBufferAttribute(matrices.subarray(0, made * 16), 16);
  hairs.instanceColor = new THREE.InstancedBufferAttribute(colors.subarray(0, made * 3), 3);
  // Trop fins pour projeter une ombre propre ; ils reçoivent en revanche celles de la peau et du décor.
  hairs.castShadow = false; hairs.receiveShadow = true;
  // L'occlusion d'écran, à mi-définition, mouchetait le pelage de noir : elle se calcule sur la peau seule.
  hairs.userData.noAO = true;
  hairs.computeBoundingSphere(); parent.add(hairs);
  return hairs;
}

// ── Volumes ──
// Croupe, dos, épaules et cou ; cuisse, genou et pied arrière ; épaule et coude.
const BODY = [blob([-.1, .1, -.03], [.125, .1, .1], COAT), blob([0, .1, -.065], [.14, .094, .095], COAT), blob([.095, .094, -.03], [.095, .088, .09], COAT),
  limb([.1, .098, -.01], [.16, .092, .03], .07, .052, COAT), blob([-.115, .084, .06], [.09, .08, .062], COAT),
  limb([-.1, .068, .085], [-.015, .044, .1], .05, .034, COAT), limb([.085, .075, .03], [.075, .042, .075], .05, .034, COAT)];
// Doigts : quatre bourrelets au bout de la patte, tournée de `turn` radians vers la pièce.
const toes = ([x, y, z], turn, size) => [-1.5, -.5, .5, 1.5].map(i => { const f = size * (1.05 - .13 * i * i), l = i * size * .52;
  return blob([x + f * Math.cos(turn) - l * Math.sin(turn), y, z + f * Math.sin(turn) + l * Math.cos(turn)], [size * .42, size * .52, size * .36], COAT); });
const LEGS = [limb([-.09, .024, .11], [.0, .02, .124], .025, .017, COAT), blob([.012, .019, .126], [.024, .018, .019], COAT),
  limb([.09, .042, .04], [.205, .026, .1], .031, .021, COAT), blob([.222, .02, .108], [.028, .019, .022], COAT),
  limb([.08, .034, .08], [.168, .022, .128], .026, .018, COAT), blob([.184, .018, .136], [.024, .0175, .02], COAT),
  ...toes([.222, .016, .108], .45, .022), ...toes([.184, .015, .136], .4, .02), ...toes([.012, .016, .126], .1, .018)];
// Queue : de la hanche, elle longe le devant et revient sous le museau.
const TAIL = [[-.21, .055, 0], [-.205, .038, .1], [-.11, .032, .158], [.02, .029, .176], [.13, .027, .18], [.215, .026, .162]];
const TAIL_RADIUS = [.036, .034, .031, .028, .024, .017];
const TAIL_PARTS = TAIL.slice(1).map((end, i) => limb(TAIL[i], end, TAIL_RADIUS[i], TAIL_RADIUS[i + 1], COAT));

// Pénombre des creux : distance libre au-dessus de la peau (autres parties du corps et sol compris).
// Cumulée à deux portées : le contact puis les grands replis (menton, ventre, long de la queue).
const near = field([...BODY, ...LEGS.slice(0, 6), ...TAIL_PARTS, blob([.185, .095, .06], [.06, .05, .06], COAT)], .012, [], true);
const free = (x, y, z, n, reach) => {
  const px = x + n.x * reach, py = y + n.y * reach, pz = z + n.z * reach;
  return Math.min(1, Math.max(0, Math.min(near(px, py, pz), py) / reach));
};
const shelter = (x, y, z, n) => (.25 + .75 * free(x, y, z, n, .02)) * (.32 + .68 * free(x, y, z, n, .07));

// ── Robe ──
// Fond nuancé : fauve sur les flancs, roux sur le dos, crème dessous ; `pale` et `dark` de 0 à 1.
function coat(color, x, y, z, pale, dark) {
  const cloud = noise(x * 34 + 5, y * 34, z * 34), fleck = noise(x * 170, y * 170, z * 170);
  color.copy(ROUX).lerp(FAUVE, Math.min(1, .2 + .55 * cloud));
  color.lerp(CREME, Math.min(.92, Math.max(0, pale)));
  color.lerp(BRUN, Math.min(.86, Math.max(0, dark * (.72 + .4 * fleck))));
  return color;
}

// Rayure irrégulière le long de `s` (période en mètres) : largeur variable, interrompue par endroits.
function stripe(s, period, x, y, z, warp = 1) {
  const bend = (noise(x * 26, y * 26 + 9, z * 26) - .5) * 2.6 * warp + (noise(x * 70, y * 70, z * 70 + 4) - .5) * .8 * warp;
  const wave = .5 + .5 * Math.cos(s / period * Math.PI * 2 + bend), wide = .4 + .22 * noise(x * 15 + 40, y * 15, z * 15);
  return smooth(wide, wide + .3, wave) * smooth(.14, .38, noise(x * 30 + 70, y * 22, z * 30));
}

function bodyPaint(x, y, z, color, n) {
  // Sur la cuisse les rayures tournent autour de la hanche ; ailleurs elles descendent de l'échine.
  const hip = Math.hypot(x + .15, (y - .03) * .9), thigh = smooth(.02, .07, z) * smooth(-.0, -.05, x);
  const flank = stripe(x + .22 * z + .1 * y, .043, x, y, z), leg = stripe(hip, .04, x, y, z);
  const spine = smooth(.045, .0, Math.abs(z + .055 + .5 * x * x)) * smooth(.4, .8, n.y) * .75;
  const fade = smooth(.03, .085, y);
  const pale = smooth(.075, .02, y) * .75 + smooth(.06, .12, x) * smooth(.1, .05, y) * .5;
  return coat(color, x, y, z, pale, Math.max(spine, (flank * (1 - thigh) + leg * thigh) * fade * .95));
}
bodyPaint.key = 'corps';
function legPaint(x, y, z, color) {
  const paw = Math.max(smooth(.17, .215, x), smooth(.155, .18, x) * smooth(.11, .125, z), smooth(-.02, .01, x) * smooth(.05, .02, x));
  return coat(color, x, y, z, .2 + paw * .8, stripe(x, .034, x, y, z) * .7 * (1 - paw));
}
legPaint.key = 'pattes';
function tailPaint(x, y, z, color) {
  const along = x < -.17 ? z - .2 : x + .05 - Math.max(0, .15 - z) * .6, tip = smooth(.15, .2, x);
  return coat(color, x, y, z, .15 + smooth(.035, .01, y) * .4, Math.max(stripe(along, .047, x, y, z, .95) * .95, tip * .9));
}
tailPaint.key = 'queue';
// La peau sous les poils : même robe, assombrie, car la lumière n'y descend guère.
const under = (paint, shade = .4) => Object.assign((x, y, z, color, n) => paint(x, y, z, color, n).multiplyScalar(shade * shelter(x, y, z, n)), { key: paint.key + shade });

// ── Tête ── décrite autour du centre du crâne H : x vers le museau, y vers le haut, z de côté.
const H = [.183, .101, .046];
const at = (x, y, z) => [H[0] + x, H[1] + y, H[2] + z];
const HEAD = [blob(at(-.004, .004, 0), [.055, .045, .051], COAT), blob(at(.02, .017, 0), [.034, .026, .032], COAT),
  limb(at(.03, .013, 0), at(.066, -.0045, 0), .0175, .0095, COAT), blob(at(.056, -.031, 0), [.017, .0095, .0125], CREME.getStyle()),
  ...SIDES.flatMap(s => [blob(at(.014, -.013, s * .035), [.035, .03, .026], COAT), blob(at(.042, -.0165, s * .019), [.024, .0185, .0185], COAT), blob(at(.06, -.0175, s * .0115), [.017, .013, .015], COAT),
    limb(at(.04, .0145, s * .013), at(.024, .019, s * .038), .0095, .009, COAT), blob(at(.0355, .003, s * .029), [.0145, .0105, .014], COAT)])];
// Fente de l'œil clos : du coin interne, bas, au coin externe, relevé ; bombée vers le bas.
const lidLine = side => Array.from({ length: 9 }, (_, i) => {
  const t = i / 4 - 1;
  return [side * (.0305 + .0106 * t), .003 + .0042 * t - .003 * (1 - t * t)];
});
const NOSE = [.0775, -.0065];
const headField = field(HEAD, .011, [], true);
// Point de la peau vu de face en (y, z) : la surface est cherchée depuis l'avant.
function facePoint(y, z, lift = 0) {
  let x = .1;
  for (let i = 0; i < 40; i++) x -= headField(...at(x, y, z)) * .8;
  return new THREE.Vector3(...at(x + lift, y, z));
}
const HEAD_CUTS = [...SIDES.flatMap(s => { const line = lidLine(s).map(([z, y]) => facePoint(y, z).toArray());
  return line.slice(1).map((end, i) => carve(limb(line[i], end, .0013, .0013), .0035)); }),
// Sillon sous la truffe, puis commissures.
carve(limb(at(.0795, -.012, 0), at(.0765, -.021, 0), .0012, .0014), .003),
...SIDES.map(s => carve(limb(at(.0765, -.0225, s * .001), at(.064, -.0275, s * .018), .0014, .001), .004))];

const LID = lidLine(1);
function lidGap(x, y, w) {
  let gap = 1;
  if (x > .015) for (const [lz, ly] of LID) gap = Math.min(gap, Math.hypot(w - lz, y - ly));
  return gap;
}
const line = (d, width) => smooth(width, width * .35, Math.abs(d));
function headPaint(px, py, pz, color, n) {
  const x = px - H[0], y = py - H[1], z = pz - H[2], w = Math.abs(z), wob = (noise(px * 60, py * 60, pz * 60) - .5) * .008;
  // Museau, menton, tour des yeux et joues basses crème.
  const muzzle = smooth(.042, .068, x + wob) * smooth(.004, -.012, y) * .9, chin = smooth(-.012, -.03, y) * smooth(-.02, .03, x);
  const eye = smooth(.021, .012, Math.hypot(w - .0285, (y - .002) * 1.25)) * smooth(.015, .03, x);
  // M du front : deux branches internes, deux externes, prolongées vers la nuque.
  const front = smooth(.019, .028, y) * (.6 + .4 * smooth(-.04, .02, x));
  const m = Math.max(line(w - .0055 - wob, .0052), line(w - .0195 - .25 * (y - .02) - wob, .006), line(w - .034 - wob, .005) * .7);
  // Traits des joues : du coin de l'œil vers l'arrière, et un second plus bas.
  const cheek = smooth(.036, .046, w) * smooth(.045, .02, x);
  const lines = Math.max(line(y - .004 + .22 * (x - .02) - wob, .0052), line(y + .013 + .35 * (x - .01) - wob, .005) * .8);
  coat(color, px, py, pz, Math.max(muzzle, chin * .85, eye * .4), Math.max(front * m, cheek * lines));
  // Fin liseré sombre au bord de la truffe et des paupières.
  const mouth = Math.max(line(w, .0022) * smooth(-.0235, -.02, y) * smooth(-.01, -.013, y), line(y + .0232 + .26 * w, .0032) * smooth(.024, .016, w));
  color.lerp(BRUN, mouth * smooth(.048, .058, x) * .95);
  // Coussinets : trois rangs de points sombres au pied des moustaches, et un duvet inégal.
  const pad = smooth(.045, .056, x) * smooth(.008, .011, w) * smooth(.028, .024, w) * smooth(-.0255, -.0235, y) * smooth(-.008, -.01, y);
  const spot = Math.hypot(((w - .0135) / .0036 - Math.round((w - .0135) / .0036)) * .0036, ((y + .0115) / .0045 - Math.round((y + .0115) / .0045)) * .0045);
  color.lerp(BRUN, pad * smooth(.0016, .0006, spot) * .7);
  color.multiplyScalar(1 - .3 * smooth(.04, .06, x) * noise(px * 260, py * 260, pz * 260));
  return color.lerp(BRUN, smooth(.0038, .001, lidGap(x, y, w)) * .75);
}
headPaint.key = 'tete';

function headKeep(p) {
  const x = p.x - H[0], y = p.y - H[1], z = p.z - H[2], w = Math.abs(z), nose = Math.hypot(y - NOSE[1] + .001, z * .8);
  // Poil plus serré sur le museau, absent de la truffe et de la fente des paupières ; rien au creux du cou.
  return smooth(.0009, .0026, lidGap(x, y, w)) * (x > .07 ? smooth(.0045, .0075, nose) : 1) * (1.6 - .8 * smooth(.055, -.015, x)) * (x < -.035 ? .35 : 1);
}
function headZone(p, n, out) {
  const x = p.x - H[0], y = p.y - H[1], z = p.z - H[2], w = Math.abs(z);
  // Le poil part de la truffe : il remonte le nez et le front, puis file vers l'arrière des joues.
  out.flow.set(x - NOSE[0] - .012, (y - NOSE[1]) * 1.1 - .004, z * 1.25);
  const back = smooth(.055, -.015, x), ruff = smooth(-.0, -.03, y) * smooth(.03, -.01, x);
  out.long = .006 + .008 * back + .009 * ruff; out.wide = .00018 + .00018 * back; out.lift = .2 + .15 * ruff;
  const lid = lidGap(x, y, w);
  out.long *= .45 + .55 * smooth(.002, .012, lid);
  // Museau : poils courts mais plus drus et moins couchés, qui se détachent un à un.
  const snout = smooth(.045, .062, x);
  out.wide += .00006 * snout; out.lift += .14 * snout;
  // Ombre douce sous le menton, dans l'orbite et derrière la joue.
  out.tone = (.2 + .8 * smooth(-.044, .002, y)) * (.78 + .22 * smooth(.001, .009, lid));
}

// Pavillon d'oreille : feuille mince enroulée en cornet, ouverte vers l'avant et l'extérieur.
// Deux faces : dos couvert de poils ras, creux rosé d'où sortent de longs poils clairs.
const EAR = { base: at(-.012, .026, 0), height: .058, half: .0275 };
function earSheet(side, inner, cols = 14, rows = 12) {
  const up = new THREE.Vector3(-.12, 1, side * .42).normalize(), open = new THREE.Vector3(1, 0, side * .55).normalize();
  open.addScaledVector(up, -open.dot(up)).normalize();
  const across = new THREE.Vector3().crossVectors(up, open), points = [], uv = [], index = [], p = new THREE.Vector3();
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const u = i / cols * 2 - 1, v = j / rows, turn = 1.5 - .75 * v, w = EAR.half * (Math.pow(1 - v, .78) * (1 + .3 * v) + .035);
    const edge = 1 - u * u, back = (Math.cos(u * turn) - Math.cos(turn)) * w * .95 - (inner ? .0014 * edge : 0);
    p.set(EAR.base[0], EAR.base[1], EAR.base[2] + side * .029).addScaledVector(up, EAR.height * v * (1 - .1 * u * u * (1 - v)))
      .addScaledVector(across, Math.sin(u * turn) * w).addScaledVector(open, -back + .006 * v * v);
    points.push(p.x, p.y, p.z); uv.push(u, v);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1;
    if (inner) index.push(a, b, c, b, d, c); else index.push(a, c, b, b, c, d);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3)); geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index); geometry.computeVertexNormals();
  const colors = [], color = new THREE.Color();
  for (let i = 0; i < uv.length; i += 2) {
    const [u, v] = [uv[i], uv[i + 1]];
    // Le fond du cornet est sombre : la lumière n'y entre pas.
    color.copy(inner ? ROSE : ROUX).multiplyScalar(inner ? .22 + .7 * smooth(.05, .8, v) * (.5 + .5 * u * u) : .5);
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return { geometry, up, open, across };
}

function createEar(parent, side, fur) {
  const skin = inner => {
    const sheet = earSheet(side, inner);
    return Object.assign(sheet, { skin: mesh(parent, sheet.geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7 })) });
  };
  const outer = skin(false), inner = skin(true), base = EAR.base[1];
  const v = p => Math.min(1, Math.max(0, (p.y - base) / (EAR.height * .92)));
  groom(parent, outer.skin, { ...fur(1500), seed: 40 + side, clump: .006, paint: (x, y, z, color) => coat(color, x, y, z, .05, .25 + .45 * smooth(.6, 1, (y - base) / EAR.height)),
    zone: (p, n, out) => { out.flow.copy(outer.up); out.long = .0075 - .0045 * v(p); out.wide = .00032; out.lift = .22; out.tone = .75 + .25 * v(p); } });
  // Poils intérieurs : nés au bord avant et à la base, ils traversent l'ouverture.
  const from = new THREE.Vector3(EAR.base[0], EAR.base[1], EAR.base[2] + side * .029);
  const lateral = p => (p.x - from.x) * inner.across.x + (p.y - from.y) * inner.across.y + (p.z - from.z) * inner.across.z;
  const acrossEar = p => Math.abs(lateral(p)) / (EAR.half * (1.05 - v(p)));
  groom(parent, inner.skin, { ...fur(500), seed: 60 + side, keep: p => smooth(.55, .95, acrossEar(p)) * smooth(1, .7, v(p)) + .5 * smooth(.22, .05, v(p)), clump: .007, rim: .3, paint: (x, y, z, color) => coat(color, x, y, z, .95, 0),
    zone: (p, n, out) => {
      const u = lateral(p);
      out.flow.copy(inner.up).addScaledVector(inner.across, -Math.sign(u) * .8).addScaledVector(inner.open, .5);
      out.long = .017 - .01 * v(p); out.wide = .00024; out.lift = .5; out.tone = .8;
    } });
}

// Truffe en triangle, narines, trait des paupières et moustaches.
function createFace(parent) {
  const nose = '#553530', nostril = '#2a1512';
  sculpt(parent, { parts: [...SIDES.map(s => blob(at(NOSE[0] - .0005, NOSE[1] + .0015, s * .0034), [.0034, .0027, .0036], nose)), blob(at(NOSE[0] + .0005, NOSE[1] - .0025, 0), [.0032, .0032, .0026], nose),
    ...SIDES.map(s => blob(at(NOSE[0] - .001, NOSE[1] - .0012, s * .0058), [.0032, .0016, .0018], nostril))],
  cuts: SIDES.map(s => carve(limb(at(NOSE[0] + .003, NOSE[1] - .0008, s * .0035), at(NOSE[0] + .001, NOSE[1] - .0018, s * .0062), .0009, .0006), .001)),
  cell: .0009, blend: .0025, mottle: .1, surface: { roughness: .62 } });
  const dark = new THREE.MeshStandardMaterial({ color: srgb('#1c0f0a'), roughness: .55 });
  for (const side of SIDES) {
    const curve = new THREE.CatmullRomCurve3(lidLine(side).map(([z, y]) => facePoint(y, z, -.0004))), tube = new THREE.TubeGeometry(curve, 20, .0008, 5), position = tube.attributes.position;
    // Le trait s'effile vers les deux coins.
    const c = new THREE.Vector3(), q = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      const t = Math.floor(i / 6) / 20; curve.getPointAt(t, c);
      q.fromBufferAttribute(position, i).sub(c).multiplyScalar(.25 + .75 * Math.sin(Math.PI * Math.min(1, t * .8 + .12))).add(c);
      position.setXYZ(i, q.x, q.y, q.z);
    }
    parent.add(new THREE.Mesh(tube, dark));
  }
  // Moustaches : fines, effilées, arquées, plantées en rangs dans les coussinets.
  const whisker = new THREE.MeshStandardMaterial({ color: srgb('#d9cfbf'), roughness: .5 });
  for (const side of SIDES) for (let i = 0; i < 10; i++) {
    const r = k => hash(i, k, 300 + side), row = i % 3, long = i > 8 ? .03 + .012 * r(1) : .042 + .032 * r(1);
    const root = i > 8 ? facePoint(.017 + .003 * r(2), side * (.022 + .008 * r(3)), -.001) : facePoint(-.0115 - row * .0045 - .001 * r(2), side * (.0135 + .0032 * Math.floor(i / 3) + .001 * r(3)), -.001);
    const way = i > 8 ? new THREE.Vector3(.35, 1, side * (.4 + .5 * r(4))) : new THREE.Vector3(.38 - .22 * r(4), .16 - .2 * row + .2 * (r(5) - .5), side);
    way.normalize();
    const curve = new THREE.QuadraticBezierCurve3(root, root.clone().addScaledVector(way, long * .55), root.clone().addScaledVector(way, long * .95).add(new THREE.Vector3(-.12 * long, -long * (.16 + .2 * r(6)), 0)));
    const hair = new THREE.TubeGeometry(curve, 10, .00022, 3), position = hair.attributes.position, c = new THREE.Vector3(), q = new THREE.Vector3();
    for (let k = 0; k < position.count; k++) {
      const t = Math.floor(k / 4) / 10; curve.getPointAt(t, c);
      q.fromBufferAttribute(position, k).sub(c).multiplyScalar(1 - .85 * t).add(c); position.setXYZ(k, q.x, q.y, q.z);
    }
    parent.add(new THREE.Mesh(hair, whisker));
  }
}

// Dessous invisible (posé au sol) : presque pas de poils, ils servent mieux ailleurs.
// Aucun non plus là où deux parties se touchent : ils ressortiraient de l'autre côté.
const hidden = (p, n) => (near(p.x + n.x * .006, p.y + n.y * .006, p.z + n.z * .006) < .001 ? .02 : 1) * (p.y < .014 && n.y < -.6 ? .1 : 1) * (p.z < -.08 && n.z < -.4 ? .6 : 1);

// shells : finesse demandée par la qualité graphique (3 à 9) ; règle ici la densité du pelage.
export function createSleepingCat(time, { scale = 1, shells = 9 } = {}) {
  const group = new THREE.Group(); group.name = 'sleeping-cat';
  const model = new THREE.Group(); group.add(model);
  // Au plus 55 % des brins d'origine : au-delà, 900 000 triangles pour un chat qui tient dans la main à l'écran.
  const density = .2 + .35 * Math.min(1, Math.max(0, (shells - 3) / 6)), fine = shells >= 6 ? 1 : 1.4;
  // Moins de brins : chacun s'épaissit pour couvrir encore la peau.
  const bold = Math.pow(density, -.45), fur = count => ({ count: Math.round(count * density), bold });
  const add = (parent, spec, coatOf, options) => {
    const skin = sculpt(parent, { mottle: .04, fast: true, ...spec, cell: spec.cell * fine, paint: under(coatOf), surface: { roughness: .95 } });
    groom(parent, skin, { paint: coatOf, ...options, keep: options.keep ?? hidden });
    return skin;
  };

  const body = joint(model, [0, 0, 0]);
  const torso = add(body.local, { parts: BODY, cell: .0075, blend: .034 }, bodyPaint, { ...fur(22500), clump: .013, zone: (p, n, out) => {
    // Du cou vers la croupe, en descendant sur les flancs ; plus long au ventre et au collier.
    const thigh = smooth(.02, .06, p.z) * smooth(.02, -.04, p.x);
    const knee = smooth(.05, .085, p.z) * smooth(-.09, -.03, p.x);
    out.flow.set(-1 + 1.3 * knee, -.35 - .5 * thigh - .5 * smooth(.6, 0, n.y) - knee, .15 + .25 * thigh);
    out.long = .02 + .007 * smooth(.08, .03, p.y) + .006 * smooth(.08, .13, p.x) - .003 * thigh; out.wide = .0004; out.lift = .2;
    out.tone = shelter(p.x, p.y, p.z, n);
  } });
  add(model, { parts: LEGS, cell: .0034, blend: .005 }, legPaint, { ...fur(6000), seed: 10, clump: .007, zone: (p, n, out) => {
    out.flow.set(1, -.1, .4); out.long = .0075; out.wide = .00026; out.lift = .2; out.tone = shelter(p.x, p.y, p.z, n);
  } });

  const head = joint(model, [.17, .09, .04]);
  head.pivot.rotation.set(0, -.75, -.16); head.pivot.scale.setScalar(1.1);
  add(head.local, { parts: HEAD, cuts: HEAD_CUTS, cell: .0021, blend: .011 }, headPaint, { ...fur(16500), seed: 20, clump: .0065, gather: .25, blur: .15, zone: headZone, keep: headKeep });
  const ears = SIDES.map(side => {
    const ear = joint(head.local, at(-.014, .03, side * .029));
    createEar(ear.local, side, fur);
    return ear.pivot;
  });
  createFace(head.local);

  // Queue annelée, en deux tronçons : seul le bout remue.
  const tail = joint(model, TAIL[0]), tip = joint(tail.local, TAIL[3]);
  const tailZone = (p, n, out) => {
    const turn = smooth(-.1, -.2, p.x) * smooth(.15, .1, p.z);
    out.flow.set(1 - turn, 0, turn - .15 * smooth(.1, .2, p.x)); out.long = .022; out.wide = .00039; out.lift = .22; out.tone = shelter(p.x, p.y, p.z, n);
  };
  add(tail.local, { parts: TAIL_PARTS.slice(0, 3), cell: .0055, blend: .02 }, tailPaint, { ...fur(6500), seed: 30, clump: .012, zone: tailZone });
  add(tip.local, { parts: TAIL_PARTS.slice(3), cell: .005, blend: .02 }, tailPaint, { ...fur(4500), seed: 31, clump: .012, zone: tailZone });

  const shade = contactShadow(.62, .5, { kind: 'round', opacity: .55 });
  shade.position.set(0, .003, .03); group.add(shade);

  const pose = t => {
    // Inspiration un peu plus courte que l'expiration, pause en fin de souffle.
    const phase = (t / 3.5) % 1, step = (a, b) => { const k = Math.min(1, Math.max(0, (phase - a) / (b - a))); return k * k * (3 - 2 * k); };
    const breath = step(0, .38) * (1 - step(.42, .95));
    body.pivot.scale.set(1, 1 + .035 * breath, 1 + .012 * breath);
    head.pivot.position.y = .09 + .0025 * breath;
    ears[1].rotation.x = .28 * beat(t, 13.7, .5) * Math.sin(t * 40);
    tip.pivot.rotation.y = .14 * beat(t, 11, 2.4, 3) * Math.sin(t * 3);
  };
  torso.onBeforeRender = () => pose(time?.value ?? 0);
  group.userData.pose = pose;
  group.scale.setScalar(scale);
  return group;
}
