// Décorations à accrocher une à une, relief du terrain et petits objets d'hiver.
import * as THREE from 'three';
import { bump, material, mesh } from './props-kit.js';
import { buildIceLake } from './props-lake.js';

const dispose = group => () => group.traverse(node => { node.geometry?.dispose(); [node.material].flat().forEach(item => item?.dispose()); });
const V2 = (x, y) => new THREE.Vector2(x, y);

function outline(points) {
  const shape = new THREE.Shape(points.map(([x, y]) => V2(x, y)));
  return new THREE.ExtrudeGeometry(shape, { depth: .14, bevelEnabled: true, bevelSize: .05, bevelThickness: .05, bevelSegments: 2 }).translate(0, 0, -.07);
}
const STAR = Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? .22 : .5, a = i / 10 * Math.PI * 2 + Math.PI / 2; return [Math.cos(a) * r, Math.sin(a) * r]; });

// L'origine est le point d'accroche : la décoration pend juste dessous.
export function buildOrnament(spec) {
  const p = spec.params, group = new THREE.Group(), body = new THREE.Group();
  const finish = { glossy: { roughness: .12, metalness: .75 }, matte: { roughness: .65, metalness: .1 }, glitter: { roughness: .38, metalness: .9, flatShading: true } }[p.finish];
  const skin = material(p.color, finish), gold = material('#c9a45c', { roughness: .3, metalness: .85 }), dark = material('#5a3a22', { roughness: .9 });
  if (p.item === 'bauble') mesh(body, new THREE.SphereGeometry(.5, p.finish === 'glitter' ? 14 : 28, p.finish === 'glitter' ? 10 : 20), skin);
  else if (p.item === 'star') mesh(body, outline(STAR), skin);
  else if (p.item === 'bell') {
    mesh(body, new THREE.LatheGeometry([V2(.001, .45), V2(.2, .4), V2(.27, .15), V2(.3, -.18), V2(.46, -.38), V2(.42, -.4)], 24), skin);
    mesh(body, new THREE.SphereGeometry(.11, 12, 8), gold, 0, -.4, 0);
  } else if (p.item === 'bow') {
    for (const side of [-1, 1]) {
      const loop = mesh(body, new THREE.TorusGeometry(.22, .075, 8, 20), skin, side * .24, .05, 0);
      loop.scale.set(1.15, .75, 1);
      const tail = mesh(body, new THREE.BoxGeometry(.13, .55, .05), skin, side * .13, -.27, 0);
      tail.rotation.z = side * .35;
    }
    mesh(body, new THREE.SphereGeometry(.12, 14, 10), skin, 0, .05, .02);
  } else if (p.item === 'pinecone') {
    for (let row = 0; row < 7; row++) {
      const t = row / 6, r = .26 * Math.sin(Math.PI * (t * .8 + .12)), count = 7;
      for (let i = 0; i < count; i++) {
        const a = (i + row * .5) / count * Math.PI * 2;
        const scale = mesh(body, new THREE.ConeGeometry(.11, .22, 6), dark, Math.cos(a) * r, .36 - t * .72, Math.sin(a) * r);
        scale.rotation.set(Math.sin(a) * 1.9, 0, -Math.cos(a) * 1.9);
      }
    }
  } else {
    const glass = material(p.color, { roughness: .08, metalness: .2, transparent: true, opacity: .75 });
    mesh(body, new THREE.ConeGeometry(.14, 1, 10).rotateX(Math.PI), glass);
    skin.dispose();
  }
  body.position.y = -.66; group.add(body);
  mesh(group, new THREE.CylinderGeometry(.13, .13, .12, 14), gold, 0, -.14, 0);
  mesh(group, new THREE.TorusGeometry(.07, .014, 6, 16), gold, 0, -.02, 0);
  group.scale.setScalar(p.size);
  const holder = new THREE.Group(); holder.add(group);
  return { object: holder, dispose: dispose(holder) };
}

// Relief : un dôme bosselé qui repose sur le sol ; les objets s'y posent comme sur le reste.
// Relief sculpté : une grille dont la hauteur est la somme des bosses posées au pinceau.
function buildSculpted(p) {
  const colors = [], r = p.radius, points = p.points ?? [];
  const xs = points.map(point => point[0]), zs = points.map(point => point[1]);
  const minX = Math.min(0, ...xs) - r * 1.6, maxX = Math.max(0, ...xs) + r * 1.6, minZ = Math.min(0, ...zs) - r * 1.6, maxZ = Math.max(0, ...zs) + r * 1.6;
  const geometry = new THREE.PlaneGeometry(maxX - minX, maxZ - minZ, 96, 96).rotateX(-Math.PI / 2).translate((minX + maxX) / 2, 0, (minZ + maxZ) / 2);
  const position = geometry.attributes.position, color = new THREE.Color();
  const low = new THREE.Color({ snow: '#dfe6f1', rock: '#5d5a58', grass: '#3f4d33' }[p.surface]);
  const high = new THREE.Color({ snow: '#f6f8fc', rock: '#a9a6a4', grass: '#69764a' }[p.surface]);
  const top = Math.max(.1, ...points.map(point => point[2]));
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i);
    let y = 0;
    for (const [px, pz, height] of points) y = Math.max(y, height * Math.exp(-(((x - px) ** 2 + (z - pz) ** 2) / (r * r * .45))));
    position.setY(i, y - .02);
    color.lerpColors(low, high, THREE.MathUtils.clamp(y / top, 0, 1));
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const object = new THREE.Group();
  mesh(object, geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92 })).receiveShadow = true;
  return { object, dispose: dispose(object) };
}

export function buildTerrain(spec, context = {}) {
  const p = spec.params;
  const peaked = p.item === 'mountain' || p.item === 'ridge';
  const rings = peaked ? 96 : 40, around = peaked ? 220 : 96;
  if (p.item === 'sculpt') return buildSculpted(p);
  const stretch = p.item === 'ridge' ? 2.2 : 1;
  const width = p.width ?? 1, depth = p.depth ?? 1, peakHeight = p.peakHeight ?? 1, peakWidth = p.peakWidth ?? 1;
  const noise = (x, z) => {
    const cell = (ix, iz) => bump(ix + p.seed * 17, iz);
    let sum = 0, amp = .5, freq = 1;
    for (let o = 0; o < 4; o++, amp *= .5, freq *= 2.1) {
      const fx = x * freq, fz = z * freq, ix = Math.floor(fx), iz = Math.floor(fz);
      const u = (fx - ix) ** 2 * (3 - 2 * (fx - ix)), w = (fz - iz) ** 2 * (3 - 2 * (fz - iz));
      sum += amp * THREE.MathUtils.lerp(THREE.MathUtils.lerp(cell(ix, iz), cell(ix + 1, iz), u), THREE.MathUtils.lerp(cell(ix, iz + 1), cell(ix + 1, iz + 1), u), w);
    }
    return sum;
  };
  const sharp = { mound: 1.6, hill: 1.3, mountain: 1.05, ridge: 1.1 }[p.item];
  // Pics secondaires autour de la cime, répartis en couronne.
  const peaks = peaked ? Array.from({ length: p.peaks - 1 }, (_, i) => {
    const angle = (i + bump(i + p.seed * 5, 2) * .6) / Math.max(1, p.peaks - 1) * Math.PI * 2, far = .3 + .28 * bump(i + p.seed, 4);
    return { x: Math.cos(angle) * far * p.radius * stretch * width, z: Math.sin(angle) * far * p.radius * depth, height: (.3 + .28 * bump(i + p.seed * 3, 6)) * peakHeight, radius: (.22 + .16 * bump(i, p.seed)) * p.radius * peakWidth };
  }) : [];
  const positions = [], colors = [], index = [];
  const low = new THREE.Color({ snow: '#dfe6f1', rock: '#5d5a58', grass: '#3f4d33', soil: '#59402e' }[p.surface]);
  const high = new THREE.Color({ snow: '#f6f8fc', rock: '#a9a6a4', grass: '#69764a', soil: '#9a7652' }[p.surface]);
  const cap = new THREE.Color('#eef2f8').multiply(new THREE.Color(p.snowColor)), color = new THREE.Color();
  if (p.surface === 'snow') { low.multiply(new THREE.Color(p.snowColor)); high.multiply(new THREE.Color(p.snowColor)); }
  else if (p.surface === 'soil') { low.multiply(new THREE.Color(p.soilColor ?? '#806044')); high.multiply(new THREE.Color(p.soilColor ?? '#806044')); }
  else { low.multiply(new THREE.Color(p.rockColor)); high.multiply(new THREE.Color(p.rockColor)); }
  const rock = new THREE.Color('#57555a').multiply(new THREE.Color(p.rockColor)), heights = [];
  const hasLake = !!p.lake && peaked, lakeCenterZ = p.radius * depth * .72;
  for (let r = 0; r <= rings; r++) for (let a = 0; a <= around; a++) {
    const t = r / rings, angle = a / around * Math.PI * 2, x = Math.cos(angle) * t * p.radius * stretch * width, z = Math.sin(angle) * t * p.radius * depth;
    const n = noise(x / p.radius * 2.4 + 5, z / p.radius * 2.4 + 5) - .47;
    const fall = Math.cos(Math.min(1, t) * Math.PI / 2) ** (sharp * 2);
    // Pointe : au-delà de 1, le dôme cède la place à un cône à cime vive ; en deçà, il s'arrondit.
    let shape = !peaked || p.sharpness === 1 ? fall : p.sharpness < 1 ? fall ** p.sharpness
      : THREE.MathUtils.lerp(fall, Math.max(0, 1 - t) ** 1.8, Math.min(1, (p.sharpness - 1) * 2.5));
    for (const peak of peaks) {
      const near = Math.max(0, 1 - Math.hypot((x - peak.x) / width, (z - peak.z) / depth) / peak.radius);
      shape = Math.max(shape, near ** (1.3 * p.sharpness) * peak.height + shape * .45);
    }
    // Arêtes et couloirs : plis rayonnant depuis la cime, tordus par le bruit.
    if (peaked && p.gullies) {
      // Crêtes de bruit, tordues : ramifiées comme une vraie érosion, sans motif en étoile.
      const wx = x / p.radius, wz = z / p.radius, bend = noise(wx * 3 + 31, wz * 3 + 17) * 1.6;
      const ridged = (freq, shift) => Math.max(0, 1 - Math.abs(noise(wx * freq + bend + shift, wz * freq - bend + shift) - .47) * 4.5);
      const fold = ridged(4.5, 11), fine = ridged(11, 43);
      shape *= 1 + p.gullies * (fold * fold * .3 + fine * .08 - .13) * Math.min(1, t * 3) * (1 - t * .4);
    }
    let y = Math.max(0, shape * p.height * (1 + n * p.roughness * 1.8));
    // Cuve intégrée au relief : le fond descend sous le niveau d’eau et la berge
    // revient progressivement à la forme de la montagne.
    if (hasLake) {
      const d = Math.hypot(x / (p.lakeWidth * .5), (z - lakeCenterZ) / (p.lakeDepth * .5));
      const bowl = 1 - THREE.MathUtils.smoothstep(d, .72, 1.28);
      y = THREE.MathUtils.lerp(y, Math.min(y, p.lakeLevel - .22), bowl);
    }
    heights.push(y);
    positions.push(x, y - (r === rings ? .02 : 0), z);
    color.lerpColors(low, high, THREE.MathUtils.clamp(y / p.height + n * .6, 0, 1));
    if (p.surface !== 'snow' && p.snowLine < 1 && y / p.height > p.snowLine + n * .3) color.copy(cap);
    colors.push(color.r, color.g, color.b);
    if (r < rings && a < around) { const i = r * (around + 1) + a, j = i + around + 1; index.push(i, i + 1, j, i + 1, j + 1, j); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(index); geometry.computeVertexNormals();
  // Faces raides à nu et neige au-dessus de la limite, d'après la pente réelle.
  if (p.rockFaces > 0) {
    const normal = geometry.attributes.normal, shade = geometry.attributes.color;
    for (let i = 0; i < heights.length; i++) {
      const jitter = bump(i + p.seed, 8) * .08, level = heights[i] / p.height;
      const steep = THREE.MathUtils.smoothstep(1 - Math.abs(normal.getY(i)) + jitter, .42 - p.rockFaces * .3, .58 - p.rockFaces * .3);
      if (steep <= 0 || level < .02) continue;
      color.fromBufferAttribute(shade, i).lerp(rock, steep * (level > p.snowLine ? .65 : .95));
      shade.setXYZ(i, color.r, color.g, color.b);
    }
  }
  const object = new THREE.Group();
  const surface = mesh(object, geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92, side: THREE.DoubleSide }));
  surface.receiveShadow = true;
  let lake = null;
  if (hasLake) {
    lake = buildIceLake({ type: 'icelake', params: {
      ...p,
      surface: p.lakeSurface, shape: 'oval', width: p.lakeWidth, depth: p.lakeDepth,
      color: p.waterColor, reflection: p.waterReflection, dust: p.waterDust, frost: p.waterFrost, scratches: p.waterScratches,
      shoreIce: p.waterShoreIce, floats: p.waterFloats, rocks: 0
    } }, context);
    lake.object.position.set(0, p.lakeLevel, lakeCenterZ);
    object.add(lake.object);
  }
  const disposeTerrain = dispose(object);
  return {
    object,
    ...(lake?.animate ? { animate: time => lake.animate(time) } : {}),
    dispose() { lake?.dispose(); disposeTerrain(); }
  };
}

export function buildKeepsake(spec) {
  const p = spec.params, g = new THREE.Group();
  const wood = material('#8a5a34', { roughness: .85 }), dark = material('#4a2f1c', { roughness: .9 });
  const paint = material(p.color, { roughness: .55 }), metal = material('#2c2f33', { roughness: .45, metalness: .7 });
  const box = (w, h, d, mat, x, y, z = 0) => mesh(g, new THREE.BoxGeometry(w, h, d), mat, x, y, z);
  if (p.item === 'snowballs') {
    const snow = material('#eef2f8', { roughness: .95 });
    const layers = [[[-.2, -.12], [0, -.12], [.2, -.12], [-.1, .06], [.1, .06], [0, .23]], [[-.1, -.06], [.1, -.06], [0, .11]], [[0, .02]]];
    layers.forEach((layer, row) => layer.forEach(([x, z]) => mesh(g, new THREE.SphereGeometry(.105, 16, 12), snow, x, .095 + row * .165, z)));
  } else if (p.item === 'crate') {
    box(.6, .5, .45, wood, 0, .25);
    for (const y of [.06, .44]) box(.63, .05, .48, dark, 0, y);
    for (let i = 0; i < 9; i++) mesh(g, new THREE.SphereGeometry(.075, 14, 10), paint, (i % 3 - 1) * .16 + bump(i, 1) * .03, .52 + bump(i, 2) * .03, (Math.floor(i / 3) - 1) * .13);
  } else {
    for (const side of [-1, 1]) {
      box(.09, 1.7, .025, paint, side * .1, .85).rotation.z = side * .06;
      box(.09, .16, .025, paint, side * .15, 1.74, .045).rotation.set(.6, 0, side * .06);
      box(.1, .14, .05, metal, side * .1, .8, .03);
      mesh(g, new THREE.CylinderGeometry(.013, .013, 1.25, 10), metal, side * .26, .63).rotation.z = side * .09;
      mesh(g, new THREE.TorusGeometry(.07, .012, 6, 18).rotateX(Math.PI / 2), metal, side * .31, .1, 0);
    }
  }
  g.traverse(node => { if (node.isMesh) { node.castShadow = true; node.receiveShadow = true; } });
  return { object: g, dispose: dispose(g) };
}
