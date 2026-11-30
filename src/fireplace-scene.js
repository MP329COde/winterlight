import * as THREE from 'three';
import { createFireMaterial } from './fire-shader.js';
import { applyEmberGlow } from './ember-glow.js';
import { createBurningLogs } from './burning-logs.js';
import { createDecoratedTree, lightPalettes, treeDetail } from './christmas-tree.js';
import { createGifts, buildRoom } from './christmas-tree-scene.js';
import { createCardGeometry, createConiferMaterials } from './conifer.js';
import { createCabinEnvironment } from './cabin-scene.js';
import { createHearthFacing } from './hearth.js';
import { selectVariant } from './decor-models.js';
import { lightLevel } from './lighting.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Flamme de bougie : goutte en révolution, base bleutée, cœur jaune-blanc, émission HDR.
const candleFlameVertex = `
  varying vec3 vPos;
  void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const candleFlameFragment = `
  varying vec3 vPos;
  void main() {
    float y = clamp(vPos.y / .11, 0.0, 1.0);
    vec3 base = vec3(.2, .35, 1.0) * .8;
    vec3 core = vec3(1.0, .82, .48) * 9.0;
    vec3 tip = vec3(1.0, .45, .12) * 5.0;
    vec3 c = mix(base, core, smoothstep(.0, .25, y));
    c = mix(c, tip, smoothstep(.55, 1.0, y));
    gl_FragColor = vec4(c, 1.0);
  }
`;

function flameGeometry() {
  const points = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    points.push(new THREE.Vector2(Math.sin(Math.PI * Math.pow(t, .7)) * .022 * (1 - t * .4), t * .11));
  }
  return new THREE.LatheGeometry(points, 16);
}

// Corps de bougie : profil tourné centré verticalement (le moteur et applyDecor le mettent à
// l'échelle), sommet creusé par la fonte avec un rebord irrégulier, quelques coulures figées
// sur le flanc. L'attribut `waxGlow` porte la lueur de la flamme à travers la cire : forte au
// sommet, éteinte à quelques centimètres en dessous (diffusion dans une cire translucide).
function candleBodyGeometry(height, seed) {
  const r = .06, points = [];
  const profile = [[0, 0], [r * 1.04, 0], [r * 1.05, .004], [r * 1.02, height * .5], [r, height - .006],
    [r * .985, height - .001], [r * .94, height], [r * .8, height - .007], [r * .45, height - .012], [0, height - .011]];
  for (const [x, y] of profile) points.push(new THREE.Vector2(x, y));
  const body = new THREE.LatheGeometry(points, 40);
  {
    // Rebord fondu : ondulation de la lèvre selon l'angle.
    const p = body.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y < height - .02) continue;
      const a = Math.atan2(p.getZ(i), p.getX(i));
      p.setY(i, y + .004 * Math.sin(a * 3 + seed) + .0025 * Math.sin(a * 7 + seed * 2.3));
    }
  }
  const parts = [body.toNonIndexed()];
  let state = seed * 9301 + 49297;
  const rand = () => ((state = (state * 9301 + 49297) % 233280) / 233280);
  const drips = 3 + Math.floor(rand() * 3);
  for (let k = 0; k < drips; k++) {
    // Coulure : capsule étirée collée au flanc, partant du rebord.
    const length = .025 + rand() * Math.min(.14, height * .45), width = .006 + rand() * .005;
    const drip = new THREE.CapsuleGeometry(width, length, 4, 8);
    drip.scale(.6, 1, 1);
    const a = rand() * Math.PI * 2;
    drip.rotateY(-a);
    drip.translate(Math.cos(a) * (r * 1.01), height - length / 2 - .004, Math.sin(a) * (r * 1.01));
    parts.push(drip.toNonIndexed());
  }
  for (const part of parts) {
    part.deleteAttribute('uv');
    part.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(part.attributes.position.count * 2), 2));
  }
  const geometry = mergeGeometries(parts);
  const p = geometry.attributes.position, glow = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) glow[i] = Math.exp(-Math.max(0, height - p.getY(i)) / .03);
  geometry.setAttribute('waxGlow', new THREE.BufferAttribute(glow, 1));
  geometry.translate(0, -height / 2, 0);
  geometry.computeVertexNormals();
  return geometry;
}

// Cire translucide : la flamme éclaire la cire de l'intérieur près du sommet (lueur orangée),
// sans transmission (coûteuse) : un seul programme partagé par toutes les bougies.
function createWaxMaterial() {
  const material = new THREE.MeshPhysicalMaterial({ color: 0xf3e9d4, roughness: .5, sheen: .7, sheenColor: 0xffe6c4, sheenRoughness: .45 });
  const glow = { value: 1 };
  material.userData.waxGlow = glow;
  material.onBeforeCompile = shader => {
    shader.uniforms.waxGlowLevel = glow;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float waxGlow;\nvarying float vWaxGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWaxGlow = waxGlow;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float waxGlowLevel;\nvarying float vWaxGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(1.0, .52, .18) * vWaxGlow * waxGlowLevel * 1.6;');
  };
  material.customProgramCacheKey = () => 'wl-wax-glow';
  return material;
}

// Halo de flamme : disque additif très doux (diffusion dans l'air et l'objectif).
function haloTexture() {
  // Profil calculé (pas de canevas : la scène se construit aussi hors navigateur, dans les tests).
  const size = 64, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const r = Math.min(1, Math.hypot(x + .5 - size / 2, y + .5 - size / 2) / (size / 2));
    const a = (.9 * Math.exp(-r * r * 30) + .3 * Math.exp(-r * r * 6)) * (1 - r * r);
    const i = (y * size + x) * 4;
    data[i] = 255; data[i + 1] = 180 + 40 * Math.exp(-r * r * 20); data[i + 2] = 110 + 50 * Math.exp(-r * r * 30);
    data[i + 3] = Math.round(255 * Math.min(1, a));
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true; texture.needsUpdate = true;
  return texture;
}

function addMesh(parent, geometry, material, x, y, z, { cast = true, receive = true } = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z); mesh.castShadow = cast; mesh.receiveShadow = receive;
  parent.add(mesh); return mesh;
}

// Boîte dont les UV sont proportionnelles aux dimensions réelles (texture à l'échelle).
function scaledBox(w, h, d, texel = 1, segments = [1, 1, 1]) {
  const geometry = new THREE.BoxGeometry(w, h, d, ...segments);
  const uv = geometry.attributes.uv, normal = geometry.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(normal.getX(i)), ny = Math.abs(normal.getY(i));
    const su = nx > .5 ? d : w, sv = ny > .5 ? d : h;
    uv.setXY(i, uv.getX(i) * su / texel, uv.getY(i) * sv / texel);
  }
  return geometry;
}

export function createFireplaceScene(scene, { textures, cabin = false, settings, quality = 'medium' }) {
  const root = new THREE.Group();
  scene.add(root);
  scene.background = new THREE.Color(0x07090c);
  const hemisphere = new THREE.HemisphereLight(0xa8b8d0, 0x2a1810, .12);
  scene.add(hemisphere);
  // Clair de lune froid entrant par la fenêtre.
  const moon = new THREE.DirectionalLight(0x9db4dc, .55);
  moon.position.set(-6, 8, -9);
  moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  moon.shadow.camera.left = -9; moon.shadow.camera.right = 9;
  moon.shadow.camera.top = 9; moon.shadow.camera.bottom = -9;
  moon.shadow.bias = -.0005; moon.shadow.normalBias = .03;
  scene.add(moon);

  let floor, room = null;
  if (cabin) {
    const floorSet = textures.pbr('planks', { tone: [.4, .26, .15], planks: 8, seed: 3 }, [15/2.4, 12/1.6]);
    // Parquet ciré : légèrement satiné (un vernis clearcoat coûterait un programme de shader de plus).
    floor = addMesh(root, new THREE.PlaneGeometry(15, 12),
      new THREE.MeshStandardMaterial({ ...floorSet, roughness: .82 }), 0, 0, 2, { cast: false });
    floor.rotation.x = -Math.PI/2;
  } else {
    room = buildRoom(root, textures, { width: 18, depth: 16, wallZ: -4, window: { x: -4.6, y: 3.4, w: 2.3, h: 2.6 }, quality });
    floor = room.floor;
  }

  // Cheminée en pierres maçonnées, foyer en briques réfractaires noircies, âtre en ardoise.
  const hearth = new THREE.Group();
  root.add(hearth);
  const setFacing = createHearthFacing(hearth, textures);
  // Briques réfractaires (23 × 7,6 cm) noircies par la suie : la texture porte l'appareil, les
  // taches et les fissures ; la densité de suie, elle, dépend de la place dans le foyer et passe par
  // les couleurs de sommets (parois subdivisées) : dense en haut et au-dessus des flammes, plus
  // légère dans les angles bas, où la brique chamois reste visible à la lueur du feu.
  const brickSize = textures.quality === 'low' ? 512 : 1024;
  const sootSet = textures.pbr('firebrick', { size: brickSize });
  // Suie : diffusion pure (Lambert), sans reflet. Même à rugosité maximale, le reflet de Fresnel
  // d'un matériau standard (≈ 4 %) éclaircissait le fond en beige si près de la lumière du feu ;
  // la suie absorbe presque tout.
  const soot = new THREE.MeshLambertMaterial({ map: sootSet.map, normalMap: sootSet.normalMap, vertexColors: true });
  soot.normalScale.set(1.2, 1.2);
  const sootWall = (w, h, d, x, y, z, segments) => {
    const geometry = scaledBox(w, h, d, 1.84, segments);
    const p = geometry.attributes.position, colors = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i) + x, py = p.getY(i) + y, pz = p.getZ(i) + z;
      // Panache de fumée : centré sur le feu, s'élargit en montant ; les angles du fond restent plus clairs.
      const height = Math.min(1, Math.max(0, (py - .25) / 2.2));
      const width = .45 + .5 * height;
      const plume = Math.exp(-(px * px) / (2 * width * width));
      const depth = Math.min(1, Math.max(0, (pz + 3.5) / 1));
      const wobble = .08 * Math.sin(px * 7.3 + py * 3.1) * Math.sin(py * 5.7 - px * 2.3);
      const density = Math.min(1, Math.max(0, .32 + .55 * height + .45 * plume * (.3 + height) - .3 * depth + wobble));
      const shade = .2 * Math.pow(1 - density, 1.8) + .018;
      colors[i * 3] = shade; colors[i * 3 + 1] = shade * .93; colors[i * 3 + 2] = shade * .88;
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return addMesh(hearth, geometry, soot, x, y, z);
  };
  const slateSet = textures.pbr('stone', { tone: [.17, .17, .18], cells: 2, seed: 23 });
  const slate = new THREE.MeshStandardMaterial({ ...slateSet, roughness: .55, metalness: .05 });
  sootWall(2.1, 2.7, .1, 0, 1.35, -3.55, [28, 36, 1]);
  sootWall(.08, 2.7, 1, -1.02, 1.35, -3.1, [1, 36, 14]);
  sootWall(.08, 2.7, 1, 1.02, 1.35, -3.1, [1, 36, 14]);
  addMesh(hearth, scaledBox(4.3, .14, 1.6, 1.2), slate, 0, .07, -2.55);
  // Chenets en fonte.
  const iron = new THREE.MeshStandardMaterial({ color: 0x141414, metalness: .9, roughness: .55 });
  for (const x of [-.55, .55]) {
    addMesh(hearth, new THREE.BoxGeometry(.05, .05, .7), iron, x, .3, -2.65);
    addMesh(hearth, new THREE.CylinderGeometry(.025, .025, .3, 8), iron, x, .3, -2.32);
  }

  // Lit de braises : morceaux de charbon dont la lueur suit l'intensité du feu.
  const coalSet = textures.pbr('stone', { tone: [1, .55, .25], cells: 12, seed: 33 });
  // Charbons : croûte noire, craquelures incandescentes orange-rouge (voir ember-glow.js) ;
  // la couleur d'instance distingue le charbon (presque noir) de la cendre grise, qui ne luit plus.
  const emberMaterial = applyEmberGlow(new THREE.MeshLambertMaterial({ color: 0xffffff, normalMap: coalSet.normalMap,
    emissive: 0xff4a0a, emissiveIntensity: .75 }), { scale: 15, crackWidth: .7, gain: .9, ash: true });
  // Morceau bosselé : icosaèdre subdivisé, déformé par un bruit déterministe puis aplati.
  const coalGeometry = new THREE.IcosahedronGeometry(.06, 1);
  {
    const p = coalGeometry.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const bump = .78 + .3 * (.5 + .5 * Math.sin(v.x * 71 + v.y * 37) * Math.sin(v.z * 53 - v.x * 29));
      v.multiplyScalar(bump); v.y *= .62;
      p.setXYZ(i, v.x, v.y, v.z);
    }
    coalGeometry.computeVertexNormals();
  }
  const coalCount = 120, rand = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const coals = new THREE.InstancedMesh(coalGeometry, emberMaterial, coalCount);
  const t = new THREE.Object3D(), coalColor = new THREE.Color();
  for (let i = 0; i < coalCount; i++) {
    const a = i * 2.4, r = Math.sqrt(i / coalCount) * .6;
    const edge = r / .6;
    t.position.set(Math.cos(a) * r * 1.2, .15 + rand() * .05 - edge * .02, -2.75 + Math.sin(a) * r * .45);
    t.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    t.scale.setScalar(.55 + rand() * .9); t.updateMatrix();
    coals.setMatrixAt(i, t.matrix);
    // Cendre surtout en bordure du lit, charbon au centre.
    const ash = rand() < .08 + .3 * edge * edge;
    coalColor.setRGB(...(ash ? [.16, .155, .15] : [.03, .026, .024])).multiplyScalar(.85 + rand() * .3);
    coals.setColorAt(i, coalColor);
  }
  hearth.add(coals);
  // Lit de cendres sous les charbons : poudre grise mate, quelques points encore rouges.
  const ashMaterial = applyEmberGlow(new THREE.MeshLambertMaterial({ color: 0x3a3634, emissive: 0xff4a0a, emissiveIntensity: .75 }),
    { scale: 34, crackWidth: .22, gain: .18 });
  const ashBed = new THREE.Mesh(new THREE.CircleGeometry(1, 40), ashMaterial);
  ashBed.rotation.x = -Math.PI / 2; ashBed.scale.set(.78, .34, 1); ashBed.position.set(0, .145, -2.75);
  ashBed.receiveShadow = true; ashBed.userData.noAO = true;
  // Même horloge et même intensité que les charbons (pilotés par le moteur) : feu éteint, cendre éteinte.
  ashMaterial.userData.ember.emberTime = emberMaterial.userData.ember.emberTime;
  ashBed.onBeforeRender = () => { ashMaterial.emissiveIntensity = emberMaterial.emissiveIntensity; };
  hearth.add(ashBed);

  const burningLogs = createBurningLogs(textures);
  burningLogs.root.position.set(0, -.08, -.55);
  hearth.add(burningLogs.root);

  const fireMaterial = createFireMaterial();
  const fire = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), fireMaterial);
  fire.scale.set(1.45, 1.8, .7);
  fire.position.set(0, 1.25, -2.85);
  fire.userData.noAO = true;
  hearth.add(fire);
  const fireLight = new THREE.PointLight(0xff7a2a, 15, 12, 2);
  // Au milieu des flammes, à l'aplomb de l'ouverture et assez haut : trop près des bûches,
  // l'atténuation en 1/d² surexposait l'écorce (gris clair) et le fond de suie.
  fireLight.position.set(0, 1.45, -2.42);
  fireLight.castShadow = true;
  fireLight.shadow.mapSize.set(512, 512);
  fireLight.shadow.bias = -.002; fireLight.shadow.radius = 6;
  fireLight.shadow.camera.near = .2;
  hearth.add(fireLight);

  // Panier de bûches à côté de l'âtre.
  const wicker = new THREE.MeshStandardMaterial({ ...textures.pbr('wicker', {}, [3,1]), roughness: .88 });
  const crateWood = new THREE.MeshStandardMaterial({ ...textures.pbr('planks', { tone: [.5,.32,.18], planks: 1 }), roughness: .86 });
  const baskets = new THREE.Group();
  baskets.position.set(-2.6, 0, -2.2); root.add(baskets);
  const basket = addMesh(baskets, new THREE.CylinderGeometry(.42, .36, .45, 28, 1, true), wicker, 0, .225, 0);
  basket.name = 'wicker'; wicker.side = THREE.DoubleSide;
  const rack = new THREE.Group(), basketCrate = new THREE.Group();
  rack.name = 'iron'; basketCrate.name = 'crate'; baskets.add(rack, basketCrate);
  const hoop = new THREE.TorusGeometry(.42, .024, 10, 48, Math.PI);
  const batten = new THREE.BoxGeometry(.94, .09, .04);
  for (const z of [-.24, .24]) {
    const m = addMesh(rack, hoop, iron, 0, .45, z);
    m.rotation.z = Math.PI;
    for (const y of [.05,.19,.33]) addMesh(basketCrate, batten, crateWood, 0, y, z);
  }
  for (const x of [-.44,.44]) {
    addMesh(rack, new THREE.BoxGeometry(.045,.045,.58), iron, x, .45, 0);
    addMesh(basketCrate, new THREE.BoxGeometry(.05,.4,.52), crateWood, x, .2, 0);
  }
  const spare = createBurningLogs(textures, { count: 3, burning: false });
  spare.root.scale.setScalar(.45);
  spare.root.position.set(-2.6, .12, -1.25);
  root.add(spare.root);

  // Bougies : cire translucide éclairée par la flamme, coulures, mèche noircie et halo.
  const candles = new THREE.Group();
  const wax = createWaxMaterial();
  const wick = new THREE.MeshStandardMaterial({ color: 0x0c0907, roughness: .9 });
  const flameMaterial = new THREE.ShaderMaterial({ vertexShader: candleFlameVertex, fragmentShader: candleFlameFragment, fog: false });
  const flameGeo = flameGeometry();
  const halo = new THREE.SpriteMaterial({ map: haloTexture(), color: 0xffffff, blending: THREE.AdditiveBlending,
    depthWrite: false, transparent: true, fog: false });
  // Mèche courbée par la chaleur.
  const wickCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, -.012, 0), new THREE.Vector3(0, .004, 0),
    new THREE.Vector3(.003, .016, 0), new THREE.Vector3(.008, .024, 0)]);
  const wickGeo = new THREE.TubeGeometry(wickCurve, 8, .0028, 6, false);
  const candleFlames = [], candleLights = [];
  const candleBodies = [];
  const brass = new THREE.MeshStandardMaterial({ color: 0xbb9657, roughness: .32, metalness: .78 });
  const amber = new THREE.MeshPhysicalMaterial({ color: 0xda9a59, transparent: true, opacity: .48, roughness: .13, side: THREE.DoubleSide, depthWrite: false });
  [[-1.55, .34], [-1.3, .46], [-1.06, .26], [1.4, .38]].forEach(([x, height], index) => {
    const candle = new THREE.Group();
    const body = new THREE.Mesh(candleBodyGeometry(height, index * 3 + 1), wax);
    body.position.y = height/2; body.castShadow = true; body.receiveShadow = true; candle.add(body);
    const thread = new THREE.Mesh(wickGeo, wick);
    thread.position.y = height - .008; candle.add(thread);
    const flame = new THREE.Mesh(flameGeo, flameMaterial);
    flame.position.y = height + .012; flame.userData.noAO = true;
    const glow = new THREE.Sprite(halo);
    glow.scale.setScalar(.32); glow.position.y = .05; glow.userData.noAO = true;
    flame.add(glow);
    candle.add(flame); candleFlames.push(flame);
    candle.position.set(x, 3.7, -2.5); candles.add(candle);
    const light = new THREE.PointLight(0xffa24a, .55, 3, 2);
    light.position.set(x, 3.7 + height + .1, -2.35);
    candleLights.push(light); candles.add(light);
    const foot = addMesh(candle, new THREE.CylinderGeometry(.052,.09,.08,24), brass, 0,.04,0);
    const cup = addMesh(candle, new THREE.CylinderGeometry(.11,.085,.19,32,1,true), amber, 0,.095,0);
    candleBodies.push({ body, thread, flame, foot, cup, light, height });
  });
  hearth.add(candles);

  // Guirlande de sapin sur le manteau : corde dense de rameaux (cartes d'aiguilles disposées en
  // couronne autour de la courbe, pointées vers l'extérieur et dans le sens de la pose), fil vert
  // sombre et ampoules miniatures en goutte avec douille. Une seule instance par élément : les
  // couleurs des ampoules passent par la couleur d'instance (un appel de dessin pour toutes).
  const garland = new THREE.Group();
  const curve = new THREE.CubicBezierCurve3(
    new THREE.Vector3(-2.15, 3.66, -2.2), new THREE.Vector3(-.8, 3.25, -2.1),
    new THREE.Vector3(.8, 3.25, -2.1), new THREE.Vector3(2.15, 3.66, -2.2));
  const garlandMaterials = createConiferMaterials(textures, 'fir');
  const sprigs = 640;
  const cards = new THREE.InstancedMesh(createCardGeometry(true), garlandMaterials.needles, sprigs);
  const dir = new THREE.Vector3(), side = new THREE.Vector3(), normal = new THREE.Vector3(), m = new THREE.Matrix4();
  const tangent = new THREE.Vector3(), radial = new THREE.Vector3(), up = new THREE.Vector3(), point = new THREE.Vector3();
  const scale = new THREE.Vector3(), needleTint = new THREE.Color();
  let seed = 11;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < sprigs; i++) {
    const u = Math.min(1, (i + random()) / sprigs);
    curve.getPoint(u, point); curve.getTangent(u, tangent);
    up.set(0, 1, 0); side.crossVectors(tangent, up).normalize(); up.crossVectors(side, tangent).normalize();
    // Angle autour de la corde, surtout vers le haut et l'avant (le dos touche le manteau).
    const a = -Math.PI * .15 + random() * Math.PI * 1.3;
    radial.copy(up).multiplyScalar(Math.sin(a)).addScaledVector(side, -Math.cos(a));
    const offset = .02 + random() * .05;
    point.addScaledVector(radial, offset);
    // Rameau : vers l'extérieur, incliné dans le sens de la pose (les rameaux se chevauchent).
    dir.copy(radial).multiplyScalar(.75).addScaledVector(tangent, (random() < .5 ? 1 : -1) * (.45 + random() * .35))
      .add(normal.set(random() - .5, random() - .5, random() - .5).multiplyScalar(.35)).normalize();
    normal.copy(radial).cross(dir).normalize();
    if (normal.lengthSq() < .01) normal.set(0, 0, 1);
    side.crossVectors(dir, normal).normalize();
    const s = .13 + random() * .09;
    m.makeBasis(side, dir, normal).scale(scale.set(s * .75, s, 1)).setPosition(point);
    cards.setMatrixAt(i, m);
    needleTint.setRGB(.78 + random() * .3, .85 + random() * .25, .75 + random() * .25);
    cards.setColorAt(i, needleTint);
  }
  cards.castShadow = true;
  garland.add(cards);
  // Ampoule miniature : verre en goutte orienté vers le bas, douille sombre.
  const bulbGeometry = new THREE.LatheGeometry([[0, -.034], [.006, -.032], [.012, -.025], [.015, -.015], [.014, -.004],
    [.009, .002], [.007, .004], [0, .004]].map(([r, y]) => new THREE.Vector2(r, y)), 12);
  const socketGeometry = new THREE.CylinderGeometry(.0075, .0085, .016, 10);
  socketGeometry.translate(0, .011, 0);
  const garlandMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const garlandBulbs = new THREE.InstancedMesh(bulbGeometry, garlandMaterial, 26);
  const wireMaterial = new THREE.MeshStandardMaterial({ color: 0x18261a, roughness: .5, metalness: .1 });
  const sockets = new THREE.InstancedMesh(socketGeometry, wireMaterial, 26);
  for (let i = 0; i < 26; i++) {
    const u = (i + .5) / 26;
    t.position.copy(curve.getPoint(u)); t.position.z += .09; t.position.y -= .045;
    t.rotation.set(.35 + Math.sin(i * 1.7) * .25, 0, Math.sin(i * 2.3) * .35); t.scale.setScalar(1); t.updateMatrix();
    garlandBulbs.setMatrixAt(i, t.matrix);
    sockets.setMatrixAt(i, t.matrix);
  }
  garlandBulbs.userData.noAO = true;
  garland.add(garlandBulbs, sockets);
  const berries = new THREE.InstancedMesh(new THREE.SphereGeometry(.032, 12, 8),
    new THREE.MeshPhysicalMaterial({ color: 0xa12725, clearcoat: .8, roughness: .38 }), 75);
  for (let i=0; i<berries.count; i++) {
    t.position.copy(curve.getPoint((Math.floor(i/3)+.5)/25));
    t.position.x += .048*Math.cos(i*2.1); t.position.y += .035*Math.sin(i*2.1); t.position.z += .11;
    t.rotation.set(0, 0, 0); t.updateMatrix(); berries.setMatrixAt(i, t.matrix);
  }
  // Fil de la guirlande lumineuse : festonné entre les ampoules, posé sur les rameaux.
  const wirePoints = [];
  for (let i = 0; i <= 52; i++) {
    const u = i / 52, p = curve.getPoint(u);
    p.z += .085; p.y -= .03 + .012 * Math.abs(Math.sin(u * 26 * Math.PI));
    wirePoints.push(p);
  }
  const wire = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wirePoints), 160, .0035, 5, false), wireMaterial);
  garland.add(berries, wire); hearth.add(garland);

  const tree = createDecoratedTree({
    textures, quality: treeDetail(settings, quality), height: 3.1, bulbs: 120, modelName: settings.treeModel,
    palette: settings.ornamentPalette, lightColor: settings.lightColor
  });
  tree.root.position.set(3.6, .02, -2.2);
  root.add(tree.root);
  const gifts = createGifts(textures, [[2.4, -1.4, .55, .42, .55, .3, 0], [4.4, -1.1, .42, .32, .42, -.4, 2], [3.3, -.9, .32, .24, .32, .8, 1]]);
  root.add(gifts);

  const cabinEnvironment = cabin ? createCabinEnvironment(scene, { floor, textures, quality }) : null;

  const garlandColor = new THREE.Color();
  return {
    hearth, fire, fireMaterial, fireLight, burningLogs, emberMaterial, moon, hemisphere, tree, gifts, cabin: cabinEnvironment, view: room?.view,
    roomDetails: { planks: floor, candles, candleFlames, candleLights, garland, garlandMaterial, garlandBulbs },
    applyDecor(s) {
      hearth.visible = s.hearthModel !== 'none';
      setFacing(s.hearthModel);
      burningLogs.setModel(s.logModel);
      selectVariant(baskets, s.basketModel); spare.root.visible = s.basketModel !== 'none';
      gifts.setModel(s.giftModel);
      candles.visible = s.candles;
      for (const { body, thread, flame, foot, cup, light, height } of candleBodies) {
        const taper = s.candleModel === 'tapers', votive = s.candleModel === 'votives';
        const sy = taper ? 1.45 : votive ? .32 : 1, radius = taper ? .55 : 1;
        foot.visible = taper; cup.visible = votive;
        body.scale.set(radius, sy, radius);
        body.position.y = height*sy/2 + (taper ? .06 : 0);
        const top = body.position.y + height*sy/2;
        thread.position.y = top-.008; flame.position.y = top+.012;
        light.position.y = 3.7+top+.1;
      }
      garland.visible = s.lights && s.garlandModel !== 'none';
      cards.visible = s.garlandModel !== 'wire'; berries.visible = s.garlandModel === 'berries';
      wire.visible = sockets.visible = s.garlandModel !== 'none';
    },
    animateDecorations(time, mode, strength) {
      tree.animate(time, mode, strength);
      if (!hearth.visible || !garland.visible) return;
      const colors = lightPalettes[settings.lightColor] || lightPalettes.warm;
      for (let i = 0; i < 26; i++) {
        const level = lightLevel(time, mode, i);
        garlandColor.setHex(colors[i % colors.length]).multiplyScalar(2.5 * level * strength);
        garlandBulbs.setColorAt(i, garlandColor);
      }
      garlandBulbs.instanceColor.needsUpdate = true;
    },
    set settings(value) { settings = value; },
    dispose() { room?.view?.dispose(); }
  };
}
