import * as THREE from 'three';
import { subsurface } from './subsurface.js';
import { snowCoverUniforms, snowWetUniforms } from './snow-accumulation.js';
import { createChimneySmoke } from './life-common.js';
import { propBuilders, endGrain } from './props.js';
import { buildSnowTracks } from './snow-tracks.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { addSnowCover, enhanceMaterial } from './materials.js';
import { snowDepthUniforms, snowRise } from './snow-accumulation.js';

// ── Cabane lointaine : maison de rondins habitée ─────────────────────────────────────────
// Quelqu'un habite la forêt : petite maison de rondins empilés (bouts ronds croisés aux angles,
// joints de calfeutrage clairs), toit à débord coiffé d'une neige épaisse qui déborde en
// corniche, glaçons sous les avant-toits, cheminée de pierre fumante, porte sous un auvent où
// brille une lanterne, fenêtres à croisillons et rideaux éclairées de l'intérieur, bûcher contre
// le mur, congères au pied des murs et traces de pas qui partent de la porte.
// Objet de fond : rondins, pierres et glaçons sont instanciés ; la lumière vient d'émissions HDR
// (halo par le bloom) et de décalques additifs sur la neige. Une PointLight faible, sans ombre,
// n'est ajoutée qu'en qualité haute (quality: 'high' | 'ultra').
// Repère : pied de la façade en y = 0, façade (porte) vers +z, faîtage selon z.

// Générateur déterministe (mulberry32).
function random(seed) {
  let a = (seed * 2654435761 + 1013904223) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function dataTexture(size, height, pixel, { srgb = true, repeat = false } = {}) {
  const data = new Uint8Array(size * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < size; x++) {
    const c = pixel((x + .5) / size, (y + .5) / height);
    data.set([c[0], c[1], c[2], c[3] ?? 1].map(v => Math.max(0, Math.min(255, v * 255))), (y * size + x) * 4);
  }
  const texture = new THREE.DataTexture(data, size, height, THREE.RGBAFormat);
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true; texture.minFilter = THREE.LinearMipmapLinearFilter; texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

// Textures partagées entre toutes les cabanes (calculées une fois).
let cabinTextures = null;
function textures() {
  if (cabinTextures) return cabinTextures;
  const n = (x, k) => Math.sin(x * k) * .5 + .5;
  cabinTextures = {
    // Écorce écorcée et grisée : fibres longitudinales (u : tour du rondin, v : longueur), nœuds.
    bark: dataTexture(64, 128, (u, v) => {
      const fiber = .55 * n(u, 91) * n(u + v * .05, 37) + .45 * n(u * 3 + Math.sin(v * 21) * .02, 173);
      const knot = Math.max(0, 1 - Math.hypot((u - .3) * 6, (v - .62) * 14)) + Math.max(0, 1 - Math.hypot((u - .78) * 6, (v - .2) * 12));
      const g = (.72 + .28 * fiber) * (1 - .45 * Math.min(1, knot * 1.6));
      return [g, g * .93, g * .86];
    }, { repeat: true }),
    // Intérieur entrevu : lumière chaude plus vive en bas au centre (lampe, feu), coins sombres.
    room: dataTexture(32, 32, (u, v) => {
      const glow = Math.exp(-((u - .5) ** 2 * 5 + (v - .35) ** 2 * 4));
      const k = .35 + .75 * glow;
      return [k, k * .62, k * .3];
    }),
    // Rideau rétroéclairé : plis verticaux.
    curtain: dataTexture(32, 4, u => { const f = .7 + .3 * Math.cos(u * Math.PI * 2 * 5); return [f, f, f]; }),
    // Flaque de lumière sur la neige : décroissance douce en carré inverse.
    pool: dataTexture(64, 64, (u, v) => {
      const r = Math.hypot(u - .5, v - .5) * 2, k = r >= 1 ? 0 : (1 - r * r) ** 2.2;
      return [k, k, k, 1];
    }, { srgb: false }),
    // Halo de la lanterne (sprite additif).
    halo: dataTexture(64, 64, (u, v) => {
      const r = Math.hypot(u - .5, v - .5) * 2, k = r >= 1 ? 0 : Math.exp(-r * 5) * (1 - r);
      return [k, k, k, 1];
    }, { srgb: false })
  };
  return cabinTextures;
}

// Vitre vue de l'extérieur : aucune couleur propre, seulement la réflexion de l'environnement
// (ciel, lune) par un vernis lisse, dont la part croît en angle rasant (Fresnel). Mélange additif :
// la lueur de la pièce reste visible derrière. Partagée par la cabane et les chalets des décors.
export function windowGlass() {
  return new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: .1, metalness: 0, clearcoat: 1, clearcoatRoughness: .03,
    specularIntensity: 1, envMapIntensity: 1.6, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
}

function cabinMaterials() {
  const t = textures();
  const warm = (k = 1) => new THREE.Color(1, .5, .2).multiplyScalar(k);
  return {
    log: new THREE.MeshStandardMaterial({ map: t.bark, bumpMap: t.bark, bumpScale: 1.2, color: 0xb39a82, roughness: .9 }),
    logEnd: new THREE.MeshStandardMaterial({ map: endGrain(), color: 0xc9b39a, roughness: .9 }),
    chinking: new THREE.MeshStandardMaterial({ color: 0x9c907e, roughness: 1 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: .85 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x6b5641, roughness: .8 }),
    shutter: new THREE.MeshStandardMaterial({ color: 0x2f3d33, roughness: .8 }),
    roof: new THREE.MeshStandardMaterial({ color: 0x2c2420, roughness: .92 }),
    snow: addSnowCover(enhanceMaterial(new THREE.MeshStandardMaterial({ color: 0xe6edf5, roughness: .86 }), { glints: .8, grain: true }), { thickness: .3 }),
    stone: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .95 }),
    mortar: new THREE.MeshStandardMaterial({ color: 0x3e3c3a, roughness: 1 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x1e1e20, roughness: .5, metalness: .8 }),
    ice: subsurface(new THREE.MeshStandardMaterial({ color: 0xd8ecfa, roughness: .12, transparent: true, opacity: .78,
      emissive: 0x141c26 }), 'ice'),
    room: new THREE.MeshBasicMaterial({ map: t.room, color: warm(2.4) }),
    curtain: new THREE.MeshBasicMaterial({ map: t.curtain, color: new THREE.Color(.62, .17, .07).multiplyScalar(1.6) }),
    // Vitre : réflexion seule (diffus noir, vernis à Fresnel physique) ajoutée par-dessus la lueur
    // intérieure : le ciel et la lune s'y reflètent, surtout de biais.
    glass: windowGlass(),
    pool: new THREE.MeshBasicMaterial({ map: t.pool, color: new THREE.Color(1, .55, .22), transparent: true, opacity: .55,
      depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })
  };
}

// Segments d'un rondin [-length/2, length/2] interrompu par des ouvertures [a, b].
function segments(length, holes) {
  let parts = [[-length / 2, length / 2]];
  for (const [a, b] of holes) {
    parts = parts.flatMap(([s, e]) => b <= s || a >= e ? [[s, e]] : [[s, a], [b, e]]);
  }
  return parts.filter(([s, e]) => e - s > .06);
}

// Couche de neige d'un pan de toit : épaisse, bombée, arrondie sur les rives et qui déborde
// l'égout en corniche légèrement affaissée. Repère : dessous en y = 0, faîtage en x = -side·run/2.
function roofSnowGeometry(run, depth, thick, side, seed) {
  const over = .14, geometry = new THREE.BoxGeometry(1, 1, 1, 28, 2, 28);
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = (p.getX(i) + .5) * (run + over), y01 = p.getY(i) + .5, zz = p.getZ(i) * (depth + .12);
    const de = run + over - a, dz = (depth + .12) / 2 - Math.abs(zz);
    const edge = Math.min(1, Math.min(de, dz) / .4);
    const wave = 1 + .1 * Math.sin(a * 5.3 + seed) * Math.sin(zz * 3.7 + seed * 2) + .06 * Math.sin(zz * 11 + a * 2);
    let y = y01 * thick * (.3 + .7 * Math.sqrt(edge)) * wave;
    if (a > run) y -= (a - run) * .9 + (y01 < .5 ? (a - run) * .4 : 0);
    p.setXYZ(i, side * (a - run / 2), y, zz);
  }
  if (side < 0) geometry.index.array.reverse();
  geometry.computeVertexNormals();
  return geometry;
}

// Congère au pied d'un mur : bourrelet plus haut contre le mur (v = 0), effilé aux extrémités.
// Repère : mur le long de x en z = 0, la neige s'étend vers +z.
function wallDriftGeometry(length, depth, height, seed) {
  const geometry = new THREE.PlaneGeometry(1, 1, 40, 10).rotateX(-Math.PI / 2);
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + .5, v = p.getZ(i) + .5;
    const ends = Math.min(1, Math.min(u, 1 - u) * length / .5);
    const bump = 1 + .25 * Math.sin(u * length * 2.7 + seed) + .12 * Math.sin(u * length * 7.1 + seed * 3);
    const h = height * (1 - v) ** 1.6 * Math.sqrt(ends) * bump;
    p.setXYZ(i, (u - .5) * length, h - .04, v * depth * (.8 + .2 * bump) - .05);
  }
  geometry.computeVertexNormals();
  return geometry;
}

// Hauteur du sol enneigé sous un point du monde : maillage nommé « snow-ground » (plan déformé,
// lu directement dans la grille, sans lancer de rayon). null si la scène n'en a pas.
function groundSampler(root) {
  const ground = root.getObjectByName('snow-ground');
  const params = ground?.geometry?.parameters;
  if (!ground || !params?.widthSegments) return null;
  ground.updateWorldMatrix(true, false);
  const inverse = ground.matrixWorld.clone().invert(), p = ground.geometry.attributes.position;
  const { width, height, widthSegments: ws, heightSegments: hs } = params, local = new THREE.Vector3();
  return (x, z) => {
    local.set(x, 0, z).applyMatrix4(inverse);
    const fx = THREE.MathUtils.clamp((local.x + width / 2) / width * ws, 0, ws - 1e-4);
    const fy = THREE.MathUtils.clamp((height / 2 - local.y) / height * hs, 0, hs - 1e-4);
    const i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j, at = (a, b) => p.getZ(b * (ws + 1) + a);
    local.z = (at(i, j) * (1 - tx) + at(i + 1, j) * tx) * (1 - ty) + (at(i, j + 1) * (1 - tx) + at(i + 1, j + 1) * tx) * ty;
    return local.applyMatrix4(ground.matrixWorld).y;
  };
}

export function createDistantCabin(time, { width = 4.2, depth = 3.6, height = 2.6, smoke = true, quality = 'medium',
  tracks = true, seed = 3 } = {}) {
  const m = cabinMaterials(), rand = random(seed);
  const group = new THREE.Group();
  group.name = 'life-distant-cabin';
  const W = width, D = depth, r = .12, dy = 2 * r, y0 = -.12;
  const courses = Math.round(height / dy), yTop = y0 + courses * dy;
  const slope = .62, tan = Math.tan(slope), rise = (W / 2 + r) * tan, ridgeY = yTop + rise;
  const front = D / 2 + r * .2;
  const add = (object, x = 0, y = 0, z = 0, ry = 0) => {
    object.position.set(x, y, z); object.rotation.y = ry; group.add(object); return object;
  };
  const box = (w, h, d, material, x, y, z, { ry = 0, rz = 0, cast = true, parent = group } = {}) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z); mesh.rotation.set(0, ry, rz);
    mesh.castShadow = cast; mesh.receiveShadow = true;
    parent.add(mesh); return mesh;
  };

  // Ouvertures : [axe, centre, demi-largeur, bas, haut] ; axe 'x' façade (+z), 'z' pignon latéral (−x).
  const door = { x: .45, w: .9, h: 1.95 };
  const windows = [
    { wall: 'front', c: -1.22, w: .78, y: .82, h: .86, shutters: true },
    { wall: 'front', c: 1.6, w: .5, y: .95, h: .7 },
    { wall: 'front', c: 0, w: .44, y: yTop + .42, h: .44, gable: true },
    { wall: 'side', c: -.45, w: .72, y: .85, h: .8, shutters: true }
  ];
  const frontHoles = [{ a: door.x - door.w / 2, b: door.x + door.w / 2, lo: -1, hi: door.h },
    ...windows.filter(w => w.wall === 'front').map(w => ({ a: w.c - w.w / 2, b: w.c + w.w / 2, lo: w.y, hi: w.y + w.h }))];
  const sideHoles = windows.filter(w => w.wall === 'side').map(w => ({ a: w.c - w.w / 2, b: w.c + w.w / 2, lo: w.y, hi: w.y + w.h }));
  const cut = (holes, y) => holes.filter(h => y + r * .6 > h.lo && y - r * .6 < h.hi).map(h => [h.a, h.b]);

  // ── Rondins (instanciés) : façades selon x, murs latéraux selon z décalés d'un demi-rondin
  // (assemblage à mi-bois), bouts dépassant de 28 cm aux angles ; pignons en rondins raccourcis.
  const logs = [];
  const ext = .28;
  for (let i = 0; i < courses; i++) {
    const yx = y0 + r + i * dy, yz = yx + r;
    for (const sz of [-1, 1]) {
      const holes = sz > 0 ? cut(frontHoles, yx) : [];
      for (const [s, e] of segments(W + 2 * ext, holes)) logs.push({ axis: 'x', x: (s + e) / 2, y: yx, z: sz * D / 2, length: e - s });
    }
    if (yz + r > yTop + r * .5) continue;
    for (const sx of [-1, 1]) {
      // Mur latéral −x : x local du rondin = −z (ouvertures exprimées en z).
      const holes = sx < 0 ? cut(sideHoles, yz).map(([a, b]) => [a, b]) : [];
      for (const [s, e] of segments(D + 2 * ext, holes)) logs.push({ axis: 'z', x: sx * W / 2, y: yz, z: (s + e) / 2, length: e - s });
    }
  }
  const gableHoles = windows.filter(w => w.gable).map(w => ({ a: w.c - w.w / 2, b: w.c + w.w / 2, lo: w.y, hi: w.y + w.h }));
  for (let yc = yTop + r; yc < ridgeY - r * 1.5; yc += dy) {
    const half = (ridgeY - yc - r * .4) / tan;
    for (const sz of [-1, 1]) {
      const holes = sz > 0 ? cut(gableHoles, yc) : [];
      for (const [s, e] of segments(half * 2, holes)) logs.push({ axis: 'x', x: (s + e) / 2, y: yc, z: sz * D / 2, length: e - s });
    }
  }
  const logGeometry = new THREE.CylinderGeometry(1, 1, 1, 14, 1).rotateZ(Math.PI / 2);
  const logMesh = new THREE.InstancedMesh(logGeometry, [m.log, m.logEnd, m.logEnd], logs.length);
  logMesh.name = 'cabin-logs';
  const matrix = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), color = new THREE.Color();
  const v = new THREE.Vector3(), s = new THREE.Vector3();
  logs.forEach((log, i) => {
    const radius = r * (.92 + rand() * .14);
    e.set(rand() * Math.PI * 2, log.axis === 'z' ? Math.PI / 2 : 0, 0, 'YXZ');
    matrix.compose(v.set(log.x, log.y, log.z), q.setFromEuler(e), s.set(log.length, radius, radius));
    logMesh.setMatrixAt(i, matrix);
    const k = .82 + rand() * .3;
    logMesh.setColorAt(i, color.setRGB(k, k * (.96 + rand() * .06), k * (.92 + rand() * .08)));
  });
  logMesh.castShadow = logMesh.receiveShadow = true;
  group.add(logMesh);
  // Calfeutrage clair entre les rondins (noyau des murs et des pignons).
  box(W - .02, yTop - y0, D - .02, m.chinking, 0, (yTop + y0) / 2, 0);
  const gable = new THREE.Shape();
  gable.moveTo(-W / 2, 0); gable.lineTo(W / 2, 0); gable.lineTo(0, rise); gable.closePath();
  for (const sz of [-1, 1]) {
    const g = new THREE.Mesh(new THREE.ExtrudeGeometry(gable, { depth: .04, bevelEnabled: false }), m.chinking);
    g.position.set(0, yTop, sz * (D / 2 - .03) - .02); g.receiveShadow = true;
    group.add(g);
  }

  // ── Toit : deux pans épais à large débord, neige bombée en corniche, faîtage arrondi, glaçons.
  const eave = .55, gableOver = .5, t = .14, half = W / 2 + eave, run = half / Math.cos(slope) + .06, Dr = D + 2 * gableOver;
  const icicles = [];
  for (const sx of [-1, 1]) {
    const cy = ridgeY - half / 2 * tan + (t / 2) / Math.cos(slope);
    box(run, t, Dr, m.roof, sx * half / 2, cy, 0, { rz: -sx * slope });
    // Planche de rive sous le débord (épaisseur visible).
    box(.05, .2, Dr, m.wood, sx * (half - .02), ridgeY - half * tan - .02, 0, { rz: -sx * slope });
    const snow = new THREE.Mesh(roofSnowGeometry(run, Dr, .3, sx, seed + sx), m.snow);
    snow.position.set(sx * half / 2 + sx * Math.sin(slope) * t / 2, cy + Math.cos(slope) * t / 2, 0);
    snow.rotation.z = -sx * slope; snow.castShadow = snow.receiveShadow = true;
    group.add(snow);
    const eaveY = ridgeY - half * tan - .05;
    for (let z = -Dr / 2 + .08; z < Dr / 2 - .05; z += .07 + rand() * .12) {
      const length = (.08 + rand() ** 2 * .55) * (Math.abs(z) < D / 2 ? 1 : .5);
      icicles.push({ x: sx * (half + .03), y: eaveY, z, length, radius: .012 + rand() * .018 });
    }
  }
  const ridge = new THREE.Mesh(new THREE.CapsuleGeometry(.2, Dr - .1, 6, 14).rotateX(Math.PI / 2), m.snow);
  ridge.scale.set(1, .7, 1); ridge.position.y = ridgeY + t / Math.cos(slope) + .12;
  ridge.castShadow = ridge.receiveShadow = true; group.add(ridge);

  // ── Cheminée de pierre : moellons instanciés autour d'un noyau, chapeau de pierre enneigé.
  const cx = W * .24, cz = -.55, size = .56, base = ridgeY - cx * tan - .1, top = ridgeY + .85;
  box(size - .06, top - base, size - .06, m.mortar, cx, (top + base) / 2, cz);
  const stones = [];
  for (let y = base, row = 0; y < top - .05; row++) {
    const h = .11 + rand() * .07;
    for (let side = 0; side < 4; side++) {
      for (let k = 0, along = -size / 2 + (row % 2 ? .1 : 0); along < size / 2 - .03; k++) {
        const w = Math.min(size / 2 - along, .16 + rand() * .14);
        stones.push({ side, along: along + w / 2, y: y + h / 2, w: w - .015, h: h - .015, d: .07 + rand() * .04, tone: .55 + rand() * .45 });
        along += w;
      }
    }
    y += h;
  }
  const stoneMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), m.stone, stones.length);
  stones.forEach((stone, i) => {
    const a = stone.side * Math.PI / 2, out = size / 2 - stone.d / 2 + .02;
    const px = cx + Math.sin(a) * out + Math.cos(a) * stone.along, pz = cz + Math.cos(a) * out - Math.sin(a) * stone.along;
    e.set((rand() - .5) * .08, a + (rand() - .5) * .06, (rand() - .5) * .08);
    matrix.compose(v.set(px, stone.y, pz), q.setFromEuler(e), s.set(stone.w, stone.h, stone.d));
    stoneMesh.setMatrixAt(i, matrix);
    const g = stone.tone * .42;
    stoneMesh.setColorAt(i, color.setRGB(g * (1 + (rand() - .5) * .1), g, g * (.95 + rand() * .1)));
  });
  stoneMesh.castShadow = stoneMesh.receiveShadow = true; stoneMesh.name = 'cabin-chimney';
  group.add(stoneMesh);
  box(size + .1, .08, size + .1, m.mortar, cx, top + .02, cz);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), m.snow);
  cap.scale.set(size / 2 + .06, .09, size / 2 + .06); cap.position.set(cx, top + .05, cz); group.add(cap);
  // Neige amassée côté amont de la cheminée.
  const heap = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), m.snow);
  heap.scale.set(size * .7, .22, size * .45); heap.position.set(cx - .2, base + .32, cz); heap.rotation.z = -slope;
  group.add(heap);
  if (smoke) {
    const plume = createChimneySmoke(time, { scale: .9 });
    plume.position.set(cx, top + .12, cz);
    group.add(plume);
  }

  // ── Fenêtres : intérieur chaud en retrait, rideaux rétroéclairés, croisillons, cadre, appui
  // enneigé, volets ; flaque de lumière sur la neige devant.
  const pools = [];
  const pool = (parent, w, d, x, y, z, opacity = .55, tint = null) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), tint ? m.pool.clone() : m.pool);
    if (tint) { mesh.material.color.set(tint); mesh.material.opacity = opacity; }
    mesh.position.set(x, y, z); mesh.renderOrder = 3; mesh.userData.noAO = true;
    parent.add(mesh); return mesh;
  };
  for (const win of windows) {
    const g = new THREE.Group(), { w, h } = win, inset = -.012;
    if (win.wall === 'front') add(g, win.c, win.y, front); else add(g, -W / 2 - r * .2, win.y, win.c, -Math.PI / 2);
    const room = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m.room);
    room.position.set(0, h / 2, inset); g.add(room);
    if (!win.gable) for (const side of [-1, 1]) {
      const curtain = new THREE.Mesh(new THREE.PlaneGeometry(w * .3, h * .96), m.curtain);
      curtain.position.set(side * w * .35, h * .5, inset + .01); g.add(curtain);
    }
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m.glass);
    pane.position.set(0, h / 2, inset + .018); pane.renderOrder = 2; pane.userData.noAO = true; g.add(pane);
    const bar = .035;
    box(bar, h, .02, m.trim, 0, h / 2, inset + .025, { parent: g, cast: false });
    for (const k of win.gable ? [.5] : [.38, .7]) box(w, bar, .02, m.trim, 0, h * k, inset + .025, { parent: g, cast: false });
    const f = .08;
    box(f, h + f * 2, .16, m.trim, -w / 2 - f / 2, h / 2, inset + .02, { parent: g });
    box(f, h + f * 2, .16, m.trim, w / 2 + f / 2, h / 2, inset + .02, { parent: g });
    box(w + f * 2, f, .18, m.trim, 0, h + f / 2, inset + .03, { parent: g });
    box(w + f * 2.6, .06, .24, m.trim, 0, -.03, .02, { parent: g });
    const sill = createSillSnow(w + f * 2.2, .2, .08, seed + win.c * 7);
    sill.position.set(0, 0, .04); g.add(sill);
    const lintel = createSillSnow(w + f * 2, .14, .05, seed + win.c * 3);
    lintel.position.set(0, h + f, .02); g.add(lintel);
    if (win.shutters) for (const side of [-1, 1]) {
      const shutter = box(w * .5, h + .06, .04, m.shutter, side * (w * .75 + f + .04), h / 2, .14, { parent: g });
      for (const k of [.22, .78]) box(w * .5 - .02, .05, .02, m.wood, 0, (k - .5) * h, .03, { parent: shutter, cast: false });
    }
    if (!win.gable) pools.push(pool(g, w * 2.4, 2.2, 0, -win.y + .02, 1.25, .22, new THREE.Color(1, .55, .25)));
  }

  // ── Porte en planches à barres et écharpe, chambranle, seuil ; auvent sur deux poteaux.
  const doorGroup = add(new THREE.Group(), door.x, 0, front);
  const planks = 5;
  for (let i = 0; i < planks; i++) {
    const p = box(door.w / planks - .008, door.h, .05, m.wood, -door.w / 2 + (i + .5) * door.w / planks, door.h / 2, -.06, { parent: doorGroup });
    if (rand() < .5) p.material = m.wood.clone(), p.material.color.offsetHSL(0, 0, (rand() - .5) * .04);
  }
  for (const yy of [.35, door.h - .35]) box(door.w - .1, .1, .03, m.wood, 0, yy, -.02, { parent: doorGroup });
  box(.08, Math.hypot(door.w - .2, door.h - .8), .03, m.wood, 0, door.h / 2, -.02, { parent: doorGroup, rz: Math.atan2(door.w - .2, door.h - .8) });
  box(.03, .12, .04, m.metal, door.w * .36, door.h * .5, .01, { parent: doorGroup, cast: false });
  for (const sx of [-1, 1]) box(.1, door.h + .1, .18, m.trim, sx * (door.w / 2 + .05), door.h / 2, 0, { parent: doorGroup });
  box(door.w + .3, .12, .2, m.trim, 0, door.h + .06, 0, { parent: doorGroup });
  box(door.w + .4, .1, .5, m.trim, 0, .02, .22, { parent: doorGroup });
  // Auvent : faîtage perpendiculaire au mur, porté par deux poteaux et une poutre.
  const porchW = 1.8, porchD = 1.25, porchY = door.h + .32, porchSlope = .5, porchHalf = porchW / 2 + .12;
  const porchRise = porchHalf * Math.tan(porchSlope);
  for (const sx of [-1, 1]) box(.12, porchY, .12, m.trim, door.x + sx * (porchW / 2 - .08), porchY / 2 - .05, front + porchD - .1);
  box(porchW + .1, .14, .14, m.wood, door.x, porchY, front + porchD - .1);
  for (const sx of [-1, 1]) {
    const run2 = porchHalf / Math.cos(porchSlope) + .04, cy = porchY + .07 + porchRise / 2;
    box(run2, .07, porchD + .2, m.roof, door.x + sx * porchHalf / 2, cy, front + porchD / 2, { rz: -sx * porchSlope });
    const snow = new THREE.Mesh(roofSnowGeometry(run2, porchD + .2, .18, sx, seed + 5 + sx), m.snow);
    snow.position.set(door.x + sx * porchHalf / 2 + sx * Math.sin(porchSlope) * .035, cy + Math.cos(porchSlope) * .035, front + porchD / 2);
    snow.rotation.z = -sx * porchSlope; snow.castShadow = snow.receiveShadow = true; group.add(snow);
    for (let z = front + .1; z < front + porchD + .05; z += .06 + rand() * .1)
      icicles.push({ x: door.x + sx * (porchHalf + .02), y: porchY + .05, z, length: .05 + rand() ** 2 * .3, radius: .01 + rand() * .012 });
  }
  const gableBoard = new THREE.Shape();
  gableBoard.moveTo(-porchHalf, 0); gableBoard.lineTo(porchHalf, 0); gableBoard.lineTo(0, porchRise); gableBoard.closePath();
  const pediment = new THREE.Mesh(new THREE.ExtrudeGeometry(gableBoard, { depth: .05, bevelEnabled: false }), m.wood);
  pediment.position.set(door.x, porchY + .07, front + porchD - .12); pediment.castShadow = true; group.add(pediment);
  // Plancher du porche, à demi enneigé.
  box(porchW, .1, porchD, m.wood, door.x, .03, front + porchD / 2);

  // ── Lanterne allumée près de la porte (accessoire « lantern ») : flamme HDR, halo additif,
  // flaque ambrée sur la neige ; PointLight faible sans ombre seulement en qualité haute.
  const high = quality === 'high' || quality === 'ultra';
  const lantern = propBuilders.lantern({ id: 'cabin-lantern', params: { height: .3, metal: '#1d1e21', lit: true, glow: 1.5 } });
  const lanternX = door.x + door.w / 2 + .3, lanternY = 1.62, lanternZ = front + .2;
  lantern.object.position.set(lanternX, lanternY, lanternZ); group.add(lantern.object);
  box(.04, .04, .22, m.metal, lanternX, lanternY + .34, front + .1, { cast: false });
  // Lumières relevées avant d'être retirées : modifier les enfants pendant le parcours le casserait.
  const lamps = [];
  lantern.object.traverse(child => { if (child.isPointLight) lamps.push(child); });
  for (const lamp of lamps) { lamp.castShadow = false; if (!high) lamp.removeFromParent(); else lamp.distance = 6; }
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: textures().halo, color: new THREE.Color(1, .55, .2).multiplyScalar(3),
    blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  halo.scale.setScalar(1.8); halo.position.set(lanternX, lanternY + .13, lanternZ); halo.userData.noAO = true;
  group.add(halo);
  pools.push(pool(group, 3.4, 3, lanternX - .3, .03, front + 1.1, .6, new THREE.Color(1, .5, .16)));
  // Les flaques épousent le sol réel au premier rendu (le pied de la cabane n'est pas à plat).
  let poolsPlaced = false;
  halo.onBeforeRender = () => {
    lantern.animate?.(time.value);
    if (poolsPlaced) return;
    poolsPlaced = true;
    let root = group; while (root.parent) root = root.parent;
    const heightAt = groundSampler(root);
    if (!heightAt) return;
    const world = new THREE.Vector3();
    for (const mesh of pools) {
      mesh.getWorldPosition(world);
      world.y = heightAt(world.x, world.z) + .03;
      mesh.parent.worldToLocal(world);
      mesh.position.y = world.y;
    }
  };

  // ── Glaçons sous les avant-toits et l'auvent (instanciés).
  const icicleMesh = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 6, 1).rotateX(Math.PI).translate(0, -.5, 0), m.ice, icicles.length);
  icicles.forEach((ice, i) => {
    e.set((rand() - .5) * .1, rand() * 3, (rand() - .5) * .1);
    matrix.compose(v.set(ice.x, ice.y, ice.z), q.setFromEuler(e), s.set(ice.radius, ice.length, ice.radius));
    icicleMesh.setMatrixAt(i, matrix);
  });
  icicleMesh.name = 'cabin-icicles'; icicleMesh.castShadow = false; icicleMesh.receiveShadow = true;
  group.add(icicleMesh);

  // ── Bûcher contre le mur latéral (accessoire « logpile »), congères au pied des murs.
  const pile = propBuilders.logpile({ id: 'cabin-logpile', params: { length: .42, width: 1.4, rows: 5, snow: true, seed: seed + 11 } }, { textures: null });
  add(pile.object, -W / 2 - ext - .02, -.05, .95, Math.PI / 2);
  const drift = (length, d, h, x, z, ry) => {
    const mesh = new THREE.Mesh(wallDriftGeometry(length, d, h, rand() * 10), m.snow);
    mesh.receiveShadow = true; mesh.castShadow = true;
    return add(mesh, x, 0, z, ry);
  };
  const porchL = door.x - porchW / 2, porchR = door.x + porchW / 2, fw = W / 2 + ext;
  drift(porchL + fw, .9, .42, (porchL - fw) / 2, front + .05, 0);
  drift(fw - porchR, .8, .36, (porchR + fw) / 2, front + .05, 0);
  drift(W + ext * 2, 1.1, .55, 0, -D / 2 - r, Math.PI);
  drift(D + ext * 2, 1, .5, W / 2 + r, 0, Math.PI / 2);
  drift(D * .55, .7, .35, -W / 2 - r, -D * .2, -Math.PI / 2);

  // ── Traces de pas : de la porte vers la clairière, posées sur le relief au premier rendu.
  if (tracks) {
    const trail = buildSnowTracks({ params: { kind: 'boots', length: 11, curve: -28, density: 2, depth: .05, seed: seed + 2 } });
    add(trail.object, door.x, 0, front + porchD + .1, Math.PI);
    // Rien n'est dessiné tant que le relief n'est pas connu : au premier rendu, la piste lit la
    // hauteur du sol « snow-ground » de la scène ; sans ce sol (vue par la fenêtre), elle reste masquée.
    const batches = [];
    trail.object.traverse(child => { if (child.isInstancedMesh) { batches.push([child, child.count]); child.count = 0; child.frustumCulled = false; } });
    let placed = false, lifted = 0;
    const anchor = batches[0]?.[0];
    if (anchor) anchor.onBeforeRender = () => {
      // Suit l'accumulation de neige : le sol est relevé de snowRise(épaisseur), la piste aussi.
      // Recalé seulement quand la valeur change (une fois par seconde au plus).
      const rise = snowRise(snowDepthUniforms.snowThickness.value);
      if (placed && rise !== lifted) { lifted = rise; trail.object.position.y = rise; trail.object.updateMatrixWorld(true); }
      if (placed) return;
      placed = true;
      let root = group; while (root.parent) root = root.parent;
      const heightAt = groundSampler(root);
      if (!heightAt) { trail.object.visible = false; return; }
      batches.forEach(([mesh, count]) => { mesh.count = count; mesh.frustumCulled = true; });
      trail.place(trail.object, (x, z) => heightAt(x, z));
    };
  }

  mergeStatic(group);
  group.traverse(o => { o.raycast = () => {}; });
  return group;
}

// Fusionne les maillages statiques opaques par matériau (planches, cadres, neige…) : quelques
// appels de dessin au lieu de plus d'une centaine pour un objet de fond.
function mergeStatic(group) {
  group.updateMatrixWorld(true);
  const inverse = group.matrixWorld.clone().invert(), buckets = new Map(), victims = [];
  group.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material) || o.material.transparent || o.renderOrder
      || o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) return;
    const key = `${o.material.uuid}|${o.castShadow}`;
    const geometry = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone());
    for (const name of Object.keys(geometry.attributes)) if (!['position', 'normal', 'uv'].includes(name)) geometry.deleteAttribute(name);
    geometry.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, o.matrixWorld));
    if (!buckets.has(key)) buckets.set(key, { material: o.material, cast: o.castShadow, geometries: [] });
    buckets.get(key).geometries.push(geometry);
    victims.push(o);
  });
  for (const o of victims) { o.parent.remove(o); o.geometry.dispose(); }
  for (const { material, cast, geometries } of buckets.values()) {
    const merged = mergeGeometries(geometries);
    geometries.forEach(g => g.dispose());
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = cast; mesh.receiveShadow = true; mesh.name = 'cabin-' + (material.name || 'part');
    group.add(mesh);
  }
}

// Descend sous le sol les sapins instanciés dont le pied tombe dans une emprise.
export function clearConifers(scene, { minX, maxX, minZ, maxZ }) {
  scene.traverse(object => {
    if (!object.isInstancedMesh || !object.name.startsWith('conifer:')) return;
    const a = object.instanceMatrix.array;
    let changed = false;
    for (let i = 0; i < object.count; i++) {
      const o = i * 16, x = a[o + 12], z = a[o + 14];
      if (x > minX && x < maxX && z > minZ && z < maxZ && a[o + 13] > -500) { a[o + 13] -= 1000; changed = true; }
    }
    if (changed) object.instanceMatrix.needsUpdate = true;
  });
}

// ── Neige accumulée sur un rebord de fenêtre (côté extérieur) ───────────────────────────
// Bourrelet arrondi, plus épais contre les montants (la neige s'y accumule), bords irréguliers.
// Repère : centré, posé en y = 0, le long de x, profondeur selon z.
export function createSillSnow(width, depth = .16, height = .07, seed = 1) {
  const geometry = new THREE.BoxGeometry(width, height, depth, 48, 4, 6);
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / width + .5, y = p.getY(i) / height + .5, z = p.getZ(i) / depth + .5;
    const ends = Math.pow(Math.abs(x - .5) * 2, 6) * .9;
    const wave = .18 * Math.sin(x * 23 + seed) + .1 * Math.sin(x * 57 + seed * 3);
    const crown = 4 * z * (1 - z); // profil bombé, mince sur les arêtes
    const top = Math.max(.15, (.55 + ends + wave) * (.35 + .65 * crown));
    p.setY(i, (y * top) * height);
    p.setZ(i, (z - .5) * depth * (1 + .15 * y * Math.sin(x * 17 + seed)));
  }
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, enhanceMaterial(new THREE.MeshStandardMaterial({ color: 0xdde6f0, roughness: .85 }), { glints: .6, grain: true }));
  mesh.name = 'sill-snow'; mesh.receiveShadow = true;
  return mesh;
}

// ── Paquets de neige qui glissent des branches ───────────────────────────────────────────
// De loin en loin, une branche chargée se déleste : un paquet tombe en se délitant en poudre
// qui reste un instant en suspension. Quelques émetteurs, chacun avec sa période : la scène vit
// sans que le phénomène devienne répétitif. Tout est calculé sur le GPU.
const dumpVertex = `
  uniform float time, viewportHeight, snowCoverage, snowWet;
  attribute vec4 emitter; // x, y, z, période
  attribute vec4 grain;   // graines
  attribute float ground;
  varying float vAlpha;
  #include <fog_pars_vertex>
  void main() {
    // Redoux : les branches se délestent beaucoup plus souvent.
    float period = emitter.w * mix(1., .35, step(.001, snowWet));
    float tt = time + fract(emitter.x * 7.13 + emitter.z * 3.71) * period;
    float t = tt - floor(tt / period) * period - grain.x * .35;
    // Le paquet se détache à t = 0 : chute amortie (la poudre freine vite), étalement croissant.
    float powder = grain.y; // 0 : morceau compact, 1 : poudre fine
    float drag = mix(.6, 3.2, powder);
    float fall = 9.81 / drag * (t - (1. - exp(-drag * t)) / drag);
    float a = grain.z * 6.2832;
    float spread = (.15 + .9 * powder) * (1. - exp(-1.5 * t));
    vec3 p = emitter.xyz + vec3(cos(a) * spread + .25 * t * powder, -fall, sin(a) * spread * .7);
    p.y = max(p.y, ground);
    float visible = step(0., t) * step(t, 3.5) * step(ground + .02, p.y);
    vAlpha = visible * smoothstep(.02, .3, snowCoverage) * (1. - smoothstep(1.2, 3.5, t)) * mix(.9, .35, powder);
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.);
    gl_Position = projectionMatrix * mvPosition;
    float size = mix(.06, .16, powder) * (1. + powder * t * .6);
    gl_PointSize = visible * size * projectionMatrix[1][1] * viewportHeight * .5 / -mvPosition.z;
    #include <fog_vertex>
  }`;
const dumpFragment = `
  uniform vec3 color;
  varying float vAlpha;
  #include <fog_pars_fragment>
  void main() {
    float r = length(gl_PointCoord - .5) * 2.;
    gl_FragColor = vec4(color, smoothstep(1., .2, r) * vAlpha);
    #include <fog_fragment>
  }`;

const viewport = new THREE.Vector4();
export function createBranchSnowfall(time, sources, { grains = 60 } = {}) {
  const count = sources.length * grains;
  const emitter = new Float32Array(count * 4), grain = new Float32Array(count * 4), ground = new Float32Array(count);
  let state = 4242;
  const rand = () => (state = (state * 16807) % 2147483647) / 2147483647;
  sources.forEach(({ x, y, z, period, groundY }, s) => {
    for (let k = 0; k < grains; k++) {
      const i = s * grains + k;
      emitter.set([x, y, z, period], i * 4);
      grain.set([rand(), k < grains * .25 ? rand() * .2 : .5 + rand() * .5, rand(), rand()], i * 4);
      ground[i] = groundY;
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute('emitter', new THREE.BufferAttribute(emitter, 4));
  geometry.setAttribute('grain', new THREE.BufferAttribute(grain, 4));
  geometry.setAttribute('ground', new THREE.BufferAttribute(ground, 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    color: { value: new THREE.Color(.62, .68, .8) }, viewportHeight: { value: 720 }
  }]);
  uniforms.time = time;
  Object.assign(uniforms, snowCoverUniforms, snowWetUniforms);
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
    uniforms, vertexShader: dumpVertex, fragmentShader: dumpFragment, transparent: true, depthWrite: false, fog: true
  }));
  points.name = 'branch-snowfall'; points.frustumCulled = false; points.userData.noAO = true;
  points.raycast = () => {};
  points.onBeforeRender = renderer => { renderer.getCurrentViewport(viewport); uniforms.viewportHeight.value = viewport.w || 720; };
  return points;
}
