// Accessoires de vie procéduraux des scènes décrites en données : congère, bonhomme de
// neige, lanterne, tas de bûches et luge. Chaque fabrique reçoit (spec, { textures }) et
// renvoie { object, animate?, place?, dispose } comme les autres éléments (scene-overlay.js).
import * as THREE from 'three';
import { fabric, flameGeometry } from './props-kit.js';
import { reliefSampler } from './snow-tracks.js';
import { addSnowSurfaceDetail } from './snow-ground.js';
import { enhanceMaterial } from './materials.js';
import { beat, createParticles, flickerLevel, fxUpdater, scatterPoints } from './motion-fx.js';

const srgb = hex => new THREE.Color().setStyle(hex, THREE.SRGBColorSpace);

function random(seed) {
  let a = (seed * 2654435761 + 374761393) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Bruit de valeur 3D lisse (déformation douce des volumes de neige).
function noise3(seed) {
  const hash = (x, y, z) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 19.3) * 43758.5453; return v - Math.floor(v); };
  return (x, y, z) => {
    const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    const fx = x - ix, fy = y - iy, fz = z - iz;
    const s = t => t * t * (3 - 2 * t), ux = s(fx), uy = s(fy), uz = s(fz);
    const lerp = (a, b, t) => a + (b - a) * t;
    const c = (dx, dy, dz) => hash(ix + dx, iy + dy, iz + dz);
    return lerp(lerp(lerp(c(0, 0, 0), c(1, 0, 0), ux), lerp(c(0, 1, 0), c(1, 1, 0), ux), uy),
      lerp(lerp(c(0, 0, 1), c(1, 0, 1), ux), lerp(c(0, 1, 1), c(1, 1, 1), ux), uy), uz);
  };
}

// Neige façonnée (boules, congères) : grain calculé en volume, la texture à plat striait les sphères.
function snowMaterial() {
  return enhanceMaterial(new THREE.MeshStandardMaterial({ color: 0xe6edf6, roughness: .88 }), { glints: .8, grain: true });
}

// Collecte des ressources à libérer.
function tracker() {
  const items = new Set();
  return {
    add(thing) { items.add(thing); return thing; },
    dispose(group) {
      group?.traverse(child => { if (child.geometry) items.add(child.geometry); if (child.material) items.add(child.material); if (child.isLight) child.shadow?.dispose(); });
      items.forEach(item => item.dispose?.());
      items.clear();
    }
  };
}

function shadowed(object, cast = true) {
  object.traverse(child => { if (child.isMesh) { child.castShadow = cast; child.receiveShadow = true; } });
  return object;
}

export const propBuilders = {};

// Congère : dôme de neige soufflée, pente douce au vent (−Z), corniche plus raide sous le vent,
// bords légèrement enfouis sous le sol pour s'y fondre.
propBuilders.snowdrift = (spec, { textures }) => {
  const p = spec.params, n = noise3(p.seed);
  const geometry = new THREE.PlaneGeometry(1, 1, 64, 48).rotateX(-Math.PI / 2);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const u = position.getX(i) * 2, v = position.getZ(i) * 2;  // [-1, 1]
    // Le vent souffle vers +X : nez court et ramassé, longue traîne qui s'amincit, contour déchiqueté.
    const wobble = .34 * (n(u * 1.7 + 3, v * 1.7, 0) - .5) + .16 * (n(u * 4.1, v * 4.1 + 7, 3) - .5);
    const across = (v - .18 * u * u) * (v > 0 ? 1.3 : .95) * (1 + .55 * Math.max(0, u));
    const r = Math.hypot(u * (u < 0 ? 1.22 : .9), across) + wobble * Math.min(1, Math.hypot(u, v) * 1.6);
    const tail = 1 - .55 * THREE.MathUtils.smoothstep(u, -.25, .9);
    const dome = r >= 1 ? 0 : (1 - r * r) ** 2 * tail;
    const ripples = .06 * Math.sin(u * 7 + v * 2 + n(u, v, 1) * 3) * dome;
    const crest = .12 * Math.exp(-(((v - .25) / .25) ** 2)) * dome;
    const h = dome * (.85 + .3 * n(u * 2.3, v * 2.3, 2)) + ripples + crest;
    position.setXYZ(i, u / 2 * p.width * (1 + .6 * Math.max(0, u)), h * p.height * .82 - (r >= 1 ? .03 : 0) - .02, v / 2 * p.depth);
  }
  geometry.computeVertexNormals();
  // Hauteurs de repos (relatives au pied) : place() les recale sur le relief sous chaque sommet.
  const rest = Float32Array.from({ length: position.count }, (_, i) => position.getY(i));
  // Même neige que le sol (matière, grain à la même échelle, poudrerie), et un bord qui s'y fond :
  // une autre teinte et un contour net la détachaient comme une soucoupe posée.
  const colors = new Float32Array(position.count * 4).fill(1), uv = geometry.attributes.uv;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i);
    colors[i * 4 + 3] = THREE.MathUtils.smoothstep(rest[i], -.015, Math.min(.16, p.height * .42));
    uv.setXY(i, x * .5, -z * .5);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4));
  const snow = textures?.pbr ? textures.pbr('snow', {}, [1, 1]) : {};
  const mesh = new THREE.Mesh(geometry, addSnowSurfaceDetail(enhanceMaterial(new THREE.MeshStandardMaterial({
    ...snow, color: 0xdfe8f2, roughness: .9, normalScale: new THREE.Vector2(1.2, 1.2), vertexColors: true, transparent: true
  }), { glints: 1 }), { rise: false }));
  mesh.receiveShadow = true; mesh.castShadow = true;
  // Dessinée avant les autres transparences : les flocons passent devant.
  mesh.renderOrder = -1;
  const t = tracker();
  const top = (u, v) => Math.max(0, 1 - u * u - v * v) ** 2 * p.height;
  const glints = createParticles('glint', scatterPoints(Math.round(14 * p.width), rand => {
    const u = (rand(1) - .5) * 1.5, v = (rand(2) - .5) * 1.3;
    return [u / 2 * p.width, top(u, v) + .01, v / 2 * p.depth];
  }, p.seed), { color: 0xdfeaff, boost: 1.8, size: .045 });
  const spindrift = createParticles('spindrift', scatterPoints(Math.round(40 * p.width), rand => {
    const u = (rand(1) - .5) * 1.2;
    return [u / 2 * p.width, top(u, .25) + .02, .12 * p.depth];
  }, p.seed + 3), { color: 0xeef4ff, size: .03, life: 2.6, travel: .12, drift: [.9, 0, .15], opacity: .55, additive: false });
  mesh.add(glints, spindrift);
  const update = fxUpdater(mesh);
  return {
    object: mesh,
    animate(time, s) {
      const wind = s?.wind ?? .3;
      spindrift.material.uniforms.drift.value.x = .2 + wind * 1.4;
      spindrift.material.uniforms.opacity.value = Math.min(.7, .15 + Math.abs(wind));
      update(time);
    },
    // Épouse le relief : le pied de la congère suit le sol sous elle (grille de rayons, interpolée).
    place(holder, surfaceAt) {
      const box = new THREE.Box3().setFromBufferAttribute(position);
      const heightAt = reliefSampler(holder, box, surfaceAt);
      for (let i = 0; i < position.count; i++) position.setY(i, heightAt(position.getX(i), position.getZ(i)) + rest[i]);
      position.needsUpdate = true;
      geometry.computeVertexNormals(); geometry.computeBoundingSphere(); geometry.computeBoundingBox();
      // Givre et neige soufflée suivent le relief sous la congère.
      for (const points of [glints, spindrift]) {
        const at = points.geometry.attributes.position;
        points.userData.rest ??= Float32Array.from({ length: at.count }, (_, i) => at.getY(i));
        for (let i = 0; i < at.count; i++) at.setY(i, heightAt(at.getX(i), at.getZ(i)) + points.userData.rest[i]);
        at.needsUpdate = true;
      }
    },
    dispose: () => t.dispose(mesh)
  };
};

// Boule de neige tassée : sphère légèrement aplatie, à peine irrégulière (bruit déterministe
// selon la graine, amplitude de ±1,5 % du rayon) pour ne pas paraître parfaitement lisse.
function snowBall(radius, seed, material) {
  const n = noise3(seed), geometry = new THREE.SphereGeometry(radius, 48, 32), position = geometry.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    const k = 1 + .03 * (n(v.x / radius * 2.2, v.y / radius * 2.2, v.z / radius * 2.2) - .5);
    v.multiplyScalar(k); v.y *= .92;
    position.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, material);
}

// Bras en branche : deux segments coudés et une ou deux ramilles. Les angles (`a`) sont tirés
// une fois pour les deux bras, miroir en X, donc symétriques en hauteur.
function bentArm(length, material, a) {
  const arm = new THREE.Group();
  const lower = length * .55, upper = length * .45;
  const seg1 = new THREE.Mesh(new THREE.CylinderGeometry(.005, .011, lower, 6).translate(0, lower / 2, 0), material);
  const joint = new THREE.Group(); joint.position.y = lower; joint.rotation.z = a.bend;
  const seg2 = new THREE.Mesh(new THREE.CylinderGeometry(.003, .007, upper, 6).translate(0, upper / 2, 0), material);
  joint.add(seg2);
  a.twigs.forEach(([at, len, tilt], i) => {
    const parent = at < .5 ? arm : joint, along = at < .5 ? lower * (at * 2) : upper * ((at - .5) * 2);
    const twig = new THREE.Mesh(new THREE.CylinderGeometry(.002, .004, len, 5).translate(0, len / 2, 0), material);
    twig.position.y = along; twig.rotation.z = (i ? -1 : 1) * tilt;
    parent.add(twig);
  });
  arm.add(seg1, joint);
  return arm;
}

// Couleurs de laine des écharpes (le tartan reprend le rouge, rayé de vert).
const SCARF_COLORS = { red: '#a8242c', green: '#2e6b3a', blue: '#2b4f8c', plaid: '#8c2f2f' };

propBuilders.snowman = (spec, { textures }) => {
  const p = spec.params, rand = random(p.seed), group = new THREE.Group();
  // Neige mate et légèrement bleutée (rugosité ≥ 0,9) pour les trois boules.
  const snow = snowMaterial();
  snow.color.copy(srgb('#eef3f8')); snow.roughness = .92;
  const coal = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: .7 });
  const carrot = new THREE.MeshStandardMaterial({ color: srgb('#e0701e'), roughness: .65 });
  const wood = new THREE.MeshStandardMaterial({ color: srgb('#4a3626'), roughness: .95 });
  const wool = fabric(SCARF_COLORS[p.scarf] ?? SCARF_COLORS.red, 'knit', [14, 3]);
  const felt = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: .85 });
  const galvanized = new THREE.MeshStandardMaterial({ color: srgb('#b4bec6'), roughness: .4, metalness: .8 });
  const pebble = new THREE.MeshStandardMaterial({ color: srgb('#7d7f80'), roughness: .9 });
  // Proportions pour une hauteur de 1 (coiffe comprise), mises à l'échelle à la fin.
  const radii = [.24, .18, .13].slice(0, p.balls ?? 3), top = radii.length - 1, torso = top - 1;
  let y = 0;
  const centers = radii.map((r, i) => {
    const center = y + r * .92 - (i ? r * .18 : r * .2);
    const ball = snowBall(r, p.seed * 3 + i, snow);
    ball.position.set((rand() - .5) * .015, center, (rand() - .5) * .015);
    group.add(ball);
    y = center + r * .85;
    return center;
  });
  const head = centers[top], headR = radii[top];
  const arms = []; let scarfTail = null, pompomBall = null;
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.014, 12, 8), coal);
    eye.position.set(side * .045, head + .035, headR * .9);
    group.add(eye);
  }
  // Nez : carotte (défaut), pomme de pin en bois foncé, ou galet gris.
  const nose = p.nose === 'pinecone'
    ? new THREE.Mesh(new THREE.SphereGeometry(.022, 12, 8).scale(.85, 1.25, .85), wood)
    : p.nose === 'pebble'
      ? new THREE.Mesh(new THREE.SphereGeometry(.02, 12, 8).scale(1.1, .8, .9), pebble)
      : new THREE.Mesh(new THREE.ConeGeometry(.018, .11, 14).rotateX(Math.PI / 2).translate(0, 0, .055), carrot);
  nose.position.set(0, head, headR * .93); nose.rotation.x = p.nose === 'carrot' ? -.08 : 0;
  group.add(nose);
  for (let i = 0; i < 5; i++) {
    const a = -.55 + i * .275, mouth = new THREE.Mesh(new THREE.SphereGeometry(.009, 10, 6), coal);
    mouth.position.set(Math.sin(a) * .06, head - .045 - Math.cos(a) * .012, headR * .93);
    group.add(mouth);
  }
  // Boutons de charbon répartis en arc sur le tronc (0 à 5).
  for (let i = 0; i < p.buttons; i++) {
    const button = new THREE.Mesh(new THREE.SphereGeometry(.016, 12, 8), coal);
    const angle = .35 - i * (p.buttons > 1 ? .7 / (p.buttons - 1) : 0);
    button.position.set(0, centers[torso] + Math.sin(angle) * radii[torso], Math.cos(angle) * radii[torso] * .95);
    group.add(button);
  }
  // Écharpe : anneau de laine au cou et un pan qui pend ; « plaid » ajoute des rayures vertes.
  if (p.scarf !== 'none') {
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(headR * .88, .03, 12, 32).rotateX(Math.PI / 2), wool);
    scarf.position.y = centers[torso] + radii[torso] * .78;
    const tail = new THREE.Mesh(new THREE.BoxGeometry(.07, .2, .025), wool);
    tail.position.set(.07, scarf.position.y - .1, headR * .82); tail.rotation.z = .12;
    group.add(scarf, tail);
    // Le pan pend depuis son attache : il pivote autour du cou.
    scarfTail = tail; tail.geometry.translate(0, -.1, 0); tail.position.y += .1;
    if (p.scarf === 'plaid') {
      const stripe = new THREE.MeshStandardMaterial({ color: srgb('#2e6b3a'), roughness: 1 });
      for (const dy of [-.012, .012]) {
        const band = new THREE.Mesh(new THREE.TorusGeometry(headR * .885, .012, 8, 32).rotateX(Math.PI / 2), stripe);
        band.position.y = scarf.position.y + dy;
        group.add(band);
      }
    }
  }
  if (p.arms) {
    // Angles tirés une fois pour les deux bras, qui sont des miroirs exacts (symétrie en hauteur).
    const a = {
      lean: 1.05 + rand() * .25, bend: (rand() - .5) * .5,
      twigs: Array.from({ length: 1 + Math.round(rand()) }, () => [.3 + rand() * .6, .08 + rand() * .05, .5 + rand() * .3])
    };
    for (const side of [-1, 1]) {
      const arm = bentArm(.32, wood, a);
      arm.scale.x = side;  // miroir géométrique, puis inclinaison vers l'extérieur
      arm.position.set(side * radii[torso] * .85, centers[torso] + .03, 0);
      arm.rotation.z = -side * a.lean;
      group.add(arm); arms.push({ arm, rest: arm.rotation.z, side });
    }
  }
  // Hauteur du corps (trois boules) : seule base de l'échelle, le chapeau ne la modifie pas.
  const bodyTop = head + headR * .92, bodyBottom = centers[0] - radii[0] * .92;
  // Coiffe : l'ancien réglage « hat: false » équivaut à « none ».
  const headwear = p.hat === false ? 'none' : p.headwear;
  if (headwear === 'tophat') {
    // Le chapeau repose à plat sur le sommet de la tête (base à bodyTop), centré, presque droit.
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(.13, .13, .012, 32), felt);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(.085, .09, .14, 32), felt);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(.091, .091, .025, 32), wool);
    brim.position.y = .006; crown.position.y = .075; band.position.y = .02;
    const hat = new THREE.Group(); hat.add(brim, crown, band);
    hat.position.set(0, bodyTop, 0);
    hat.rotation.z = (rand() - .5) * .06;  // au plus ±0,03 rad
    group.add(hat);
  } else if (headwear === 'beanie') {
    // Bonnet : demi-sphère de laine sur la tête, revers torique à la base, pompon au sommet.
    const dome = new THREE.Mesh(new THREE.SphereGeometry(headR * 1.04, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), wool);
    dome.position.y = head + headR * .02;
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(headR * 1.0, headR * .12, 12, 32).rotateX(Math.PI / 2), wool);
    cuff.position.y = head + headR * .42;
    const pompom = new THREE.Mesh(new THREE.SphereGeometry(headR * .26, 16, 12), wool);
    pompom.position.y = head + headR * 1.08;
    group.add(dome, cuff, pompom); pompomBall = pompom;
  } else if (headwear === 'bucket') {
    // Seau renversé en métal galvanisé : cylindre tronqué ouvert, bord large posé sur la tête.
    const bucket = new THREE.Mesh(new THREE.CylinderGeometry(.09, .11, .13, 32, 1, true), galvanized);
    bucket.position.set(0, head + headR * .92 + .065, 0);
    bucket.rotation.z = (rand() - .5) * .04;
    group.add(bucket);
  }
  shadowed(group);
  const root = new THREE.Group(); root.add(group);
  // Inclinaison (fonte) autour de la base, puis remontée pour que le point le plus bas touche le sol.
  group.rotation.z = THREE.MathUtils.degToRad(p.lean);
  group.scale.setScalar(p.height / (bodyTop - bodyBottom));
  root.updateMatrixWorld(true);
  group.position.y = -new THREE.Box3().setFromObject(group).min.y;
  const glints = createParticles('glint', scatterPoints(36, rand => {
    const ball = Math.floor(rand(1) * centers.length), a = rand(2) * 6.2832, up = rand(3) * 1.6 - .6, r = radii[ball] * Math.sqrt(1 - Math.min(.95, up * up)) * 1.02;
    return [Math.cos(a) * r, centers[ball] + radii[ball] * up * .9, Math.sin(a) * r];
  }, p.seed), { color: 0xe6f0ff, boost: 1.8, size: .025 });
  group.add(glints);
  const update = fxUpdater(glints), phase = p.seed * .7;
  const t = tracker();
  return {
    object: root,
    animate(time, s) {
      const wind = s?.wind ?? .3;
      update(time);
      // Le bras gauche salue de temps en temps ; l'autre tremble à peine dans le vent.
      for (const { arm, rest, side } of arms) {
        const hello = side < 0 ? beat(time, 14, 3, phase) : 0;
        arm.rotation.z = rest - side * (hello * (.75 + .22 * Math.sin(time * 9)) + .03 * wind * Math.sin(time * 2.6 + side));
      }
      if (scarfTail) {
        scarfTail.rotation.z = .12 - wind * .45 + .09 * wind * Math.sin(time * 5.1);
        scarfTail.rotation.x = -.12 * Math.abs(wind) * (1 + Math.sin(time * 3.7));
      }
      if (pompomBall) pompomBall.position.x = .012 * (wind + .2) * Math.sin(time * 3.3);
    },
    dispose: () => t.dispose(root)
  };
};

// Lanterne : socle, quatre montants, vitres, toit pyramidal, anse ; bougie et lumière chaude.
propBuilders.lantern = (spec) => {
  const p = spec.params, group = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: srgb(p.metal), roughness: .45, metalness: .85 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .08, metalness: 0, transmission: .0,
    transparent: true, opacity: .18, side: THREE.DoubleSide, depthWrite: false });
  const wax = new THREE.MeshStandardMaterial({ color: 0xf1e7d2, roughness: .55, emissive: 0xffb060, emissiveIntensity: p.lit ? .25 : 0 });
  // Proportions pour une hauteur de 1, mises à l'échelle à la fin.
  const w = .42, body = .62, base = .06;
  const add = (geometry, material, x, y, z) => { const mesh = new THREE.Mesh(geometry, material); mesh.position.set(x, y, z); group.add(mesh); return mesh; };
  add(new THREE.BoxGeometry(w + .04, base, w + .04), metal, 0, base / 2, 0);
  add(new THREE.BoxGeometry(w + .02, .03, w + .02), metal, 0, base + body, 0);
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) add(new THREE.BoxGeometry(.03, body, .03), metal, x * w / 2, base + body / 2, z * w / 2);
  for (const [x, z, ry] of [[0, w / 2, 0], [0, -w / 2, 0], [w / 2, 0, Math.PI / 2], [-w / 2, 0, Math.PI / 2]]) {
    const pane = add(new THREE.PlaneGeometry(w - .02, body - .02), glass, x, base + body / 2, z);
    pane.rotation.y = ry; pane.castShadow = false;
    // Croisillon horizontal.
    const bar = add(new THREE.BoxGeometry(w, .012, .012), metal, x, base + body * .55, z); bar.rotation.y = ry;
  }
  const roof = add(new THREE.ConeGeometry(w * .78, .2, 4, 1).rotateY(Math.PI / 4), metal, 0, base + body + .11, 0);
  roof.scale.set(1, 1, 1);
  add(new THREE.CylinderGeometry(.03, .04, .05, 16), metal, 0, base + body + .23, 0);
  const handle = add(new THREE.TorusGeometry(.12, .012, 8, 32, Math.PI), metal, 0, base + body + .25, 0);
  handle.rotation.y = Math.PI / 2;
  // Bougie et flamme.
  const candleH = .26;
  add(new THREE.CylinderGeometry(.07, .072, candleH, 24), wax, 0, base + candleH / 2, 0);
  const flameMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, .6, .25).multiplyScalar(6), transparent: true, opacity: .9,
    blending: THREE.AdditiveBlending, depthWrite: false });
  const flame = add(flameGeometry(.022, .115).translate(0, -.008, 0), flameMaterial, 0, base + candleH, 0);
  flame.castShadow = false;
  const light = new THREE.PointLight(0xffa04a, 0, 5, 2);
  light.position.y = base + candleH + .1; group.add(light);
  group.traverse(child => { if (child.isMesh && child !== flame && child.material !== glass) { child.castShadow = true; child.receiveShadow = true; } });
  group.scale.setScalar(p.height / (base + body + .37));
  flame.visible = p.lit;
  const intensity = () => .9 * p.glow * (p.height / .38);
  light.intensity = p.lit ? intensity() : 0;
  const halo = createParticles('halo', [[0, base + candleH + .06, 0]], { color: 0xff9a40, boost: 1.2, size: 1.15, opacity: .35 * Math.min(1.5, p.glow) });
  if (p.lit) group.add(halo);
  const root = new THREE.Group(); root.add(group);
  const update = fxUpdater(group);
  const t = tracker(), seed = spec.id.length * 2.3;
  return {
    object: root,
    animate(time) {
      if (!p.lit) return;
      update(time);
      const flicker = flickerLevel(time * 1.05, seed);
      flame.rotation.z = .06 * Math.sin(time * 2.3 + seed);
      wax.emissiveIntensity = .25 * flicker * flicker;
      flame.scale.set(.92 + .08 * flicker, flicker, .92 + .08 * flicker);
      light.intensity = intensity() * flicker;
    },
    dispose: () => t.dispose(root)
  };
};

// Bois de bout : cernes concentriques, cœur plus sombre, fentes radiales (texture partagée).
let endGrainTexture = null;
export function endGrain() {
  if (endGrainTexture) return endGrainTexture;
  const size = 128, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + .5) / size * 2 - 1, v = (y + .5) / size * 2 - 1, r = Math.hypot(u, v), a = Math.atan2(v, u);
    const rings = .5 + .5 * Math.sin(r * 46 + Math.sin(a * 3) * .6);
    const crack = Math.max(0, 1 - Math.abs(Math.sin(a * 2.5 + 1.3)) * 30) * (r > .15 ? 1 : 0);
    const bark = r > .9 ? 1 : 0;
    let c = [.78 - .12 * rings - .1 * (1 - r), .6 - .1 * rings - .08 * (1 - r), .4 - .08 * rings];
    if (bark) c = [.25, .18, .13];
    c = c.map(value => value * (1 - .6 * crack));
    data.set([...c.map(value => Math.max(0, Math.min(255, value * 255))), 255], (y * size + x) * 4);
  }
  endGrainTexture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  endGrainTexture.colorSpace = THREE.SRGBColorSpace;
  endGrainTexture.generateMipmaps = true; endGrainTexture.minFilter = THREE.LinearMipmapLinearFilter; endGrainTexture.magFilter = THREE.LinearFilter;
  endGrainTexture.needsUpdate = true;
  return endGrainTexture;
}

propBuilders.logpile = (spec, { textures }) => {
  const p = spec.params, rand = random(p.seed), group = new THREE.Group();
  const bark = new THREE.MeshStandardMaterial({ ...(textures?.pbr ? textures.pbr('bark', { tone: [.42, .34, .27], seed: 17 }, [1, 2]) : {}), roughness: .95 });
  const ends = new THREE.MeshStandardMaterial({ map: endGrain(), roughness: .9 });
  const snow = snowMaterial();
  const materials = [bark, ends, ends];
  const meanR = .065;
  let y = 0, topRow = [];
  for (let row = 0; row < p.rows; row++) {
    const count = Math.max(1, Math.floor((p.width - row * meanR) / (meanR * 2.1)));
    const span = count * meanR * 2.1, logs = [];
    let rowR = 0;
    for (let i = 0; i < count; i++) {
      const r = meanR * (.75 + rand() * .5), length = p.length * (.92 + rand() * .12);
      const geometry = new THREE.CylinderGeometry(r, r * (.96 + rand() * .06), length, 14, 1);
      const position = geometry.attributes.position;
      // Bûches fendues : section un peu irrégulière.
      for (let k = 0; k < position.count; k++) {
        const x = position.getX(k), z = position.getZ(k), a = Math.atan2(z, x), s = 1 + .08 * Math.sin(a * 3 + i + row);
        position.setX(k, x * s); position.setZ(k, z * s);
      }
      geometry.computeVertexNormals();
      geometry.rotateX(Math.PI / 2);
      const log = new THREE.Mesh(geometry, materials);
      log.position.set(-span / 2 + meanR * 1.05 + i * meanR * 2.1 + (row % 2 ? meanR : 0) * .5, y + r, (rand() - .5) * .05);
      log.rotation.z = rand() * Math.PI;
      group.add(log); logs.push(log);
      rowR = Math.max(rowR, r);
    }
    y += rowR * 1.75;
    topRow = logs;
  }
  if (p.snow) {
    // Couche de neige qui coiffe le dessus du tas et déborde un peu.
    const n = noise3(p.seed + 5), geometry = new THREE.SphereGeometry(1, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    const position = geometry.attributes.position;
    for (let k = 0; k < position.count; k++) {
      const x = position.getX(k), yy = position.getY(k), z = position.getZ(k);
      position.setY(k, yy * (.7 + .5 * n(x * 3, z * 3, 0)));
    }
    geometry.computeVertexNormals();
    const cap = new THREE.Mesh(geometry, snow);
    const width = topRow.length * meanR * 2.1;
    cap.scale.set(width / 2 + .03, .06, p.length / 2 + .02);
    cap.position.y = y - meanR * .35;
    group.add(cap);
    group.add(createParticles('glint', scatterPoints(18, rand => [(rand(1) - .5) * width, cap.position.y + .05, (rand(2) - .5) * p.length * .8], p.seed),
      { color: 0xdfeaff, boost: 1.8, size: .035 }));
  }
  shadowed(group);
  const t = tracker();
  return { object: group, animate: fxUpdater(group), dispose: () => t.dispose(group) };
};

// Luge : deux patins cintrés à l'avant (−Z), traverses, lattes, corde de traction.
propBuilders.sled = (spec, { textures }) => {
  const p = spec.params, group = new THREE.Group(), L = p.length;
  const planks = textures?.pbr ? textures.pbr('planks', { tone: [.5, .5, .5], planks: 1, seed: 7 }, [1, 1]) : {};
  const wood = new THREE.MeshStandardMaterial({ ...planks, color: srgb(p.wood), roughness: .7 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: .35, metalness: .9 });
  const runnerMaterial = p.runners === 'metal' ? steel : wood;
  const rope = new THREE.MeshStandardMaterial({ color: srgb('#b89a6a'), roughness: 1 });
  const half = .19, height = .2;
  for (const side of [-1, 1]) {
    // Patin : ligne au sol qui remonte en crosse à l'avant.
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, .012, L / 2), new THREE.Vector3(0, .012, -L * .25), new THREE.Vector3(0, .03, -L * .44),
      new THREE.Vector3(0, .12, -L * .53), new THREE.Vector3(0, .22, -L * .5), new THREE.Vector3(0, .2, -L * .42)
    ]);
    const runner = new THREE.Mesh(new THREE.TubeGeometry(curve, 48, .013, 8, false), runnerMaterial);
    runner.position.x = side * half;
    group.add(runner);
    // Montants entre patin et plateau.
    for (const z of [-L * .3, 0, L * .32]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(.025, height - .02, .04), wood);
      post.position.set(side * half, height / 2, z);
      group.add(post);
    }
    // Longeron sous les lattes.
    const rail = new THREE.Mesh(new THREE.BoxGeometry(.03, .03, L * .82), wood);
    rail.position.set(side * half, height, 0);
    group.add(rail);
  }
  const slats = Math.max(4, Math.round(L / .14));
  for (let i = 0; i < slats; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + .08, .018, L * .82 / slats * .72), wood);
    slat.position.set(0, height + .024, -L * .41 + (i + .5) * L * .82 / slats);
    group.add(slat);
  }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, half * 2 + .04, 10).rotateZ(Math.PI / 2), wood);
  bar.position.set(0, .2, -L * .42);
  group.add(bar);
  if (p.rope) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-half, .2, -L * .42), new THREE.Vector3(-.08, .1, -L * .6), new THREE.Vector3(.02, .01, -L * .75),
      new THREE.Vector3(.12, .008, -L * .9), new THREE.Vector3(.2, .008, -L * 1.05), new THREE.Vector3(half, .2, -L * .42 + .001)
    ]);
    const cord = new THREE.Mesh(new THREE.TubeGeometry(curve, 64, .006, 6, false), rope);
    group.add(cord);
  }
  if (p.snow) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), new THREE.MeshStandardMaterial({ color: 0xf2f5fa, roughness: .9 }));
    cap.scale.set(half * .75, .035, L * .22);
    cap.position.set(.02, height + .03, L * .05);
    group.add(cap);
    group.add(createParticles('glint', scatterPoints(10, rand => [(rand(1) - .5) * half, height + .07, L * (.05 + (rand(2) - .5) * .35)], 3),
      { color: 0xdfeaff, boost: 1.8, size: .03 }));
  }
  shadowed(group);
  const t = tracker();
  return { object: group, animate: fxUpdater(group), dispose: () => t.dispose(group) };
};
