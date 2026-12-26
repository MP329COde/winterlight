// Traces dans la neige (élément « tracks » des scènes décrites en données) : empreintes de
// pas, de chevreuil, de renard, de lièvre, traces de luge ou de ski. Rendu par décalques posés
// sur le relief (instances de quadrilatères pour les empreintes, rubans pour les sillons),
// avec carte de normales et teinte bleutée au fond, comme les empreintes de renard du sol de
// la forêt (snow-ground.js). Textures calculées en JS (DataTexture) : aucun DOM requis.
import * as THREE from 'three';

const TAU = Math.PI * 2;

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

// Allure de chaque type de traces : pas (m), écart latéral, forme et taille des empreintes
// (largeur, longueur), écart entre passages ; sillons continus pour la luge et le ski.
export const TRACK_KINDS = {
  boots: { step: .72, side: .11, shape: 'boot', size: [.13, .31], toeOut: .09, spacing: .6 },
  deer: { step: .5, side: .07, shape: 'hoof', size: [.07, .09], toeOut: .05, spacing: .45 },
  fox: { step: .33, side: .014, shape: 'paw', size: [.055, .065], toeOut: .03, spacing: .35 },
  hare: { step: 1.3, shape: 'hare', size: [.05, .13], spacing: .8, bound: true },
  sled: { grooves: [-.2, .2], grooveWidth: .06, spacing: .75 },
  ski: { grooves: [-.09, .09], grooveWidth: .075, spacing: .6, poles: 1.35 }
};

// Ligne de la piste : départ au repère, vers −Z, virage constant (curve en degrés au total).
export function trackFrame(s, length, curve) {
  const k = THREE.MathUtils.degToRad(curve) / Math.max(length, 1e-3);
  const heading = k * s;
  const x = Math.abs(k) < 1e-6 ? 0 : (1 - Math.cos(heading)) / k;
  const z = Math.abs(k) < 1e-6 ? -s : -Math.sin(heading) / k;
  // Direction d'avance et normale vers la droite.
  return { x, z, heading, dir: [Math.sin(heading), -Math.cos(heading)], right: [Math.cos(heading), Math.sin(heading)] };
}

// Disposition pure (testable) : empreintes { shape, s, lateral, x, z, angle, w, l } et sillons
// { width, points: [{ s, lateral, x, z }] }, en mètres dans le repère de l'élément.
export function layoutTracks({ kind = 'boots', length = 6, curve = 0, density = 1, seed = 1 } = {}) {
  const spec = TRACK_KINDS[kind] ?? TRACK_KINDS.boots;
  const rand = random(seed + 1);
  const prints = [], grooves = [];
  const passes = Math.max(1, Math.min(6, Math.round(density)));
  const at = (s, lateral) => {
    const f = trackFrame(s, length, curve);
    return { s, lateral, x: f.x + f.right[0] * lateral, z: f.z + f.right[1] * lateral, heading: f.heading };
  };
  for (let p = 0; p < passes; p++) {
    const offset = (p - (passes - 1) / 2) * spec.spacing + (passes > 1 ? (rand() - .5) * spec.spacing * .5 : 0);
    // Chaque passage serpente un peu (deux sinusoïdes de phases propres).
    const phase = rand() * TAU, phase2 = rand() * TAU, amp = (spec.grooves ? .06 : .1) * (.5 + rand());
    const wander = s => offset + amp * Math.sin(s * .9 + phase) + amp * .4 * Math.sin(s * 2.3 + phase2);
    if (spec.grooves) {
      const count = Math.max(2, Math.ceil(length / .25) + 1);
      for (const g of spec.grooves) {
        const points = [];
        for (let i = 0; i < count; i++) { const s = length * i / (count - 1); points.push(at(s, wander(s) + g)); }
        grooves.push({ width: spec.grooveWidth, points });
      }
      if (spec.poles) {
        for (let s = spec.poles * (.3 + rand() * .4), i = 0; s < length; s += spec.poles * (.9 + rand() * .2), i++) {
          const point = at(s, wander(s) + (i % 2 ? .42 : -.42) + (rand() - .5) * .06);
          prints.push({ shape: 'pole', ...point, angle: point.heading, w: .07, l: .07 });
        }
      }
      continue;
    }
    const start = rand() * spec.step;
    for (let s = start, i = 0; s < length; i++) {
      if (spec.bound) {
        // Lièvre : postérieurs côte à côte devant, antérieurs l'un derrière l'autre.
        const lat = wander(s);
        for (const [ds, dl, scale] of [[0, -.07, 1], [0, .07, 1], [-.2, .015, .6], [-.34, -.01, .6]]) {
          if (s + ds < 0) continue;
          const point = at(s + ds, lat + dl);
          prints.push({ shape: spec.shape, ...point, angle: point.heading + (rand() - .5) * .15, w: spec.size[0] * scale, l: spec.size[1] * scale });
        }
        s += spec.step * (.85 + rand() * .3);
        continue;
      }
      const sign = i % 2 ? 1 : -1;
      const point = at(s + (rand() - .5) * .04, wander(s) + sign * spec.side + (rand() - .5) * .02);
      const scale = .94 + rand() * .12;
      prints.push({ shape: spec.shape, ...point, angle: point.heading + sign * spec.toeOut + (rand() - .5) * .08,
        w: spec.size[0] * scale, l: spec.size[1] * scale });
      s += spec.step * (.92 + rand() * .16);
    }
  }
  return { prints, grooves };
}

// --- Textures ---------------------------------------------------------------------------
// Profondeur (0 : surface, 1 : fond) d'une forme, en coordonnées u (largeur), v (avant) ∈ [-1, 1].
const ellipse = (u, v, cu, cv, ru, rv) => Math.hypot((u - cu) / ru, (v - cv) / rv);
const soft = r => r >= 1 ? 0 : r <= .55 ? 1 : 1 - ((r - .55) / .45) ** 2 * (3 - 2 * (r - .55) / .45);
const SHAPES = {
  boot(u, v) {
    // Semelle d'un seul tenant : avant large, cambrure plus étroite, talon ; crampons en relief.
    const sole = soft(ellipse(u, v, .04, .32, .92, .66)), arch = soft(ellipse(u, v, -.04, -.22, .62, .5)), heel = soft(ellipse(u, v, 0, -.66, .74, .32));
    // Crampons en chevrons, émoussés par la neige qui retombe : devinés, jamais des rayures nettes.
    const lugs = .93 + .07 * Math.sin(v * 20 + Math.abs(u) * 5) * (.5 + .5 * Math.sin(u * 7 + v * 5));
    return Math.max(sole, arch, heel) * lugs;
  },
  hoof(u, v) {
    const taper = 1 - Math.max(0, v) * .45;
    return Math.max(soft(ellipse(u, v, -.36, 0, .3 * taper, .85)), soft(ellipse(u, v, .36, 0, .3 * taper, .85)));
  },
  paw(u, v) {
    let d = soft(ellipse(u, v, 0, -.35, .5, .42));
    for (const [cu, cv] of [[-.55, .3], [.55, .3], [-.2, .68], [.2, .68]]) d = Math.max(d, soft(ellipse(u, v, cu, cv, .22, .26)) * .9);
    return d;
  },
  hare: (u, v) => soft(ellipse(u, v, 0, 0, .7, .92)),
  pole: (u, v) => { const r = Math.hypot(u, v); return Math.max(soft(r / .55), .5 * soft(Math.abs(r - .75) / .2)); },
  groove: (u, v) => soft(Math.abs(u) / .78) * (.8 + .04 * Math.sin(v * 9.4))
};

const textureCache = new Map();
// Couleur (teinte bleutée au fond, alpha de fondu) et normales d'une forme.
export function trackTextures(shape, size = shape === 'boot' ? 96 : 64) {
  if (textureCache.has(shape)) return textureCache.get(shape);
  const fn = SHAPES[shape];
  const height = new Float32Array(size * size), alpha = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + .5) / size * 2 - 1, v = (y + .5) / size * 2 - 1;
    // Bord cassé : la neige s'effrite, le contour n'est jamais une découpe nette (sauf les sillons lissés).
    const chip = shape === 'groove' ? 0 : .035;
    const cu = u + chip * (Math.sin(v * 17 + u * 6) + .6 * Math.sin(v * 41 + 2)), cv = v + chip * .6 * (Math.sin(u * 19 + v * 5) + .6 * Math.sin(u * 37 + 1));
    const depth = fn(cu, cv);
    // Bourrelet de neige repoussée autour de l'empreinte : bien marqué (il accroche la lumière
    // rasante et dessine le contour à distance), plus large que le creux.
    const outer = shape === 'groove' ? soft(Math.abs(u) / .99) : fn(u / 1.36, v / 1.26);
    const rim = Math.max(0, outer - depth) * .5;
    height[y * size + x] = rim - depth;
    alpha[y * size + x] = Math.min(1, Math.max(depth * 1.7, rim * 1.1));
  }
  const color = new Uint8Array(size * size * 4), normal = new Uint8Array(size * size * 4);
  const h = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  const rim = i => Math.max(0, height[i]);
  const wrapY = shape === 'groove';
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, depth = Math.max(0, -height[i]);
    const yy = n => wrapY ? n : Math.max(0, Math.min(size - 1, n));
    const dx = (h(Math.min(size - 1, x + 1), y) - h(Math.max(0, x - 1), y)) * size / 8;
    const dy = (h(x, yy(y + 1)) - h(x, yy(y - 1))) * size / 8;
    const n = new THREE.Vector3(-dx, -dy, 1).normalize();
    normal.set([(n.x * .5 + .5) * 255, (n.y * .5 + .5) * 255, (n.z * .5 + .5) * 255, 255], i * 4);
    // Fond bleuté et assombri : la lumière diffuse dans la neige avant de ressortir (le bleu
    // domine dans le creux, d'autant plus qu'il est profond) ; le bourrelet reste blanc, à peine
    // plus clair. C'est ce contraste qui fait lire la piste de loin, quand le relief se moyenne.
    const d = depth ** .8, lift = Math.min(1, rim(i) * 3) * .03;
    color.set([255 * Math.min(1, 1 - .46 * d + lift), 255 * Math.min(1, 1 - .32 * d + lift), 255 * Math.min(1, 1 - .1 * d + lift), 255 * alpha[i]], i * 4);
  }
  const make = (data, srgb) => {
    const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = wrapY ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  };
  const set = { map: make(color, true), normalMap: make(normal, false) };
  textureCache.set(shape, set);
  return set;
}

function trackMaterial(shape, depth) {
  const { map, normalMap } = trackTextures(shape);
  const strength = Math.min(3, Math.max(.25, depth / .04)) * 1.7;
  return new THREE.MeshStandardMaterial({
    color: 0xdfe8f2, map, normalMap, normalScale: new THREE.Vector2(strength, strength), roughness: .92, metalness: 0,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
  });
}

// Relief sous une emprise locale (box, repère de l'élément) : hauteurs de surfaceAt(x, z, fromY)
// (monde, ou null) échantillonnées sur une grille (≤ 30 × 30 rayons) puis interpolées. Renvoie
// heightAt(x, z) en hauteurs locales à l'élément. Partagé par les traces et les congères.
export function reliefSampler(holder, box, surfaceAt) {
  const nx = Math.min(30, Math.max(2, Math.ceil((box.max.x - box.min.x) / .4) + 1));
  const nz = Math.min(30, Math.max(2, Math.ceil((box.max.z - box.min.z) / .4) + 1));
  const grid = new Float32Array(nx * nz), world = new THREE.Vector3(), origin = holder.getWorldPosition(new THREE.Vector3());
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const lx = box.min.x + (box.max.x - box.min.x) * i / (nx - 1), lz = box.min.z + (box.max.z - box.min.z) * j / (nz - 1);
    holder.localToWorld(world.set(lx, 0, lz));
    const y = surfaceAt(world.x, world.z, origin.y + 1.5);
    world.y = y ?? origin.y;
    grid[j * nx + i] = holder.worldToLocal(world).y;
  }
  return (x, z) => {
    const fx = Math.min(nx - 1, Math.max(0, (x - box.min.x) / (box.max.x - box.min.x) * (nx - 1)));
    const fz = Math.min(nz - 1, Math.max(0, (z - box.min.z) / (box.max.z - box.min.z) * (nz - 1)));
    const i = Math.min(nx - 2, Math.floor(fx)), j = Math.min(nz - 2, Math.floor(fz)), tx = fx - i, tz = fz - j;
    const a = grid[j * nx + i], b = grid[j * nx + i + 1], c = grid[(j + 1) * nx + i], d = grid[(j + 1) * nx + i + 1];
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
  };
}

// Élément « tracks » : { object, place(holder, heightAt), dispose }.
export function buildSnowTracks(spec) {
  const p = spec.params;
  const { prints, grooves } = layoutTracks(p);
  const group = new THREE.Group();
  const materials = [], geometries = [];
  const byShape = new Map();
  for (const print of prints) {
    if (!byShape.has(print.shape)) byShape.set(print.shape, []);
    byShape.get(print.shape).push(print);
  }
  const quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  geometries.push(quad);
  const batches = [];
  for (const [shape, list] of byShape) {
    const material = trackMaterial(shape, p.depth);
    materials.push(material);
    const mesh = new THREE.InstancedMesh(quad, material, list.length);
    mesh.receiveShadow = true; mesh.castShadow = false; mesh.renderOrder = 2;
    mesh.userData.noAO = true;
    group.add(mesh);
    batches.push({ mesh, list });
  }
  const ribbons = grooves.map(groove => {
    const material = trackMaterial('groove', p.depth);
    materials.push(material);
    const count = groove.points.length;
    const positions = new Float32Array(count * 2 * 3), uvs = new Float32Array(count * 2 * 2), index = [];
    groove.points.forEach((point, i) => {
      const f = trackFrame(point.s, p.length, p.curve);
      for (let side = 0; side < 2; side++) {
        const off = (side ? .5 : -.5) * groove.width * 1.4;
        positions.set([point.x + f.right[0] * off, 0, point.z + f.right[1] * off], (i * 2 + side) * 3);
        uvs.set([side, point.s / (groove.width * 4)], (i * 2 + side) * 2);
      }
      if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);  // face vers le haut
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 2 * 3).fill(0).map((_, k) => k % 3 === 1 ? 1 : 0), 3));
    geometry.setIndex(index);
    geometries.push(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true; mesh.renderOrder = 2; mesh.userData.noAO = true;
    group.add(mesh);
    return { mesh, groove };
  });
  // Hauteurs locales posées à plat tant que le relief n'est pas connu.
  const matrix = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), scl = new THREE.Vector3();
  function layout(heightOf) {
    for (const { mesh, list } of batches) {
      list.forEach((print, i) => {
        q.setFromAxisAngle(up, -print.angle);
        matrix.compose(pos.set(print.x, heightOf(print.x, print.z) + .004, print.z), q, scl.set(print.w * 1.3, 1, print.l * 1.25));
        mesh.setMatrixAt(i, matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere(); mesh.computeBoundingBox?.();
    }
    for (const { mesh } of ribbons) {
      const attribute = mesh.geometry.attributes.position;
      for (let i = 0; i < attribute.count; i++) attribute.setY(i, heightOf(attribute.getX(i), attribute.getZ(i)) + .004);
      attribute.needsUpdate = true;
      mesh.geometry.computeBoundingSphere(); mesh.geometry.computeBoundingBox();
    }
  }
  layout(() => 0);
  return {
    object: group,
    // Épouse le relief : hauteurs échantillonnées sur une grille (≤ 30 × 30 rayons) puis interpolées.
    place(holder, surfaceAt) {
      const box = new THREE.Box3();
      for (const print of prints) box.expandByPoint(pos.set(print.x, 0, print.z));
      for (const { groove } of ribbons) for (const point of groove.points) box.expandByPoint(pos.set(point.x, 0, point.z));
      if (box.isEmpty()) return;
      box.expandByScalar(.3);
      layout(reliefSampler(holder, box, surfaceAt));
    },
    dispose() {
      group.traverse(child => { if (child.isInstancedMesh) child.dispose(); });
      geometries.forEach(geometry => geometry.dispose());
      materials.forEach(material => material.dispose());
    }
  };
}
