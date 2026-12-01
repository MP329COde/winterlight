import * as THREE from 'three';
import { contactShadow } from './textile-decor.js';

// ── Animaux procéduraux ──────────────────────────────────────────────────────────────────
// Chien couché, lapin assis (intérieur) ; hibou et rouge-gorge (rebord de fenêtre) ; renard dans
// la neige (extérieur). Géométries construites ici, sans fichier de modèle. Le pelage est une
// texture de mèches (DataTexture partagée) multipliée par des couleurs de sommets (marques,
// ventre, museau). Chaque constructeur renvoie { group, update(t) } : `update` ne touche qu'à
// quelques transformations (respiration, nez, oreille, tête) et reçoit le temps de vie de la scène.
// Tous les animaux sont posés au sol : le groupe est décalé pour que le point le plus bas soit en y = 0.

const furCache = new Map();
// Texture de pelage : mèches longitudinales (bruit de hachage étiré), luminance autour de 1.
function furTexture(size = 128) {
  if (furCache.has(size)) return furCache.get(size);
  const data = new Uint8Array(size * size * 4);
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    // Mèches étirées en diagonale, plus une pointe sombre aléatoire : aspect laineux, pas uniforme.
    const streak = hash(Math.floor(x / 2), Math.floor((y + x * .3) / 9));
    const fine = hash(x * 3.1, y * 2.7);
    const v = Math.round((.78 + .22 * streak - .1 * fine) * 255);
    const i = (y * size + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  furCache.set(size, texture);
  return texture;
}

// Couleur de sommets : base (teinte du pelage), marques par fonction de la position locale.
// `paint(x, y, z)` renvoie une couleur hex ou null ; un léger bruit varie chaque poil.
function paintVertices(geometry, base, paint = null, seed = 1) {
  const p = geometry.attributes.position, colors = new Float32Array(p.count * 3), c = new THREE.Color();
  const b = new THREE.Color(base);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = Math.sin((x + seed) * 91.7 + y * 53.1 + z * 17.3) * .5 + .5;
    c.copy(b).multiplyScalar(.9 + .18 * n);
    const mark = paint?.(x, y, z); // [couleur hex, mélange 0..1] ou null
    if (mark) c.lerp(new THREE.Color(mark[0]), mark[1]);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

// Matériau de pelage : texture de mèches × couleurs de sommets, rugosité de poil, légère teinte de sheen.
function furMaterial(color = 0xffffff, { roughness = .92, repeat = [3, 3] } = {}) {
  const map = furTexture().clone();
  map.needsUpdate = true; map.repeat.set(...repeat);
  return new THREE.MeshPhysicalMaterial({ color, map, vertexColors: true, roughness, sheen: .35, sheenRoughness: .7, sheenColor: 0xffffff });
}
function skinMaterial(color) { return new THREE.MeshStandardMaterial({ color, roughness: .7, vertexColors: false }); }

// Ellipsoïde (sphère étirée) placée à `at` : brique de base pour corps, têtes, museaux.
function blob(rx, ry, rz, at, material, segments = [28, 18]) {
  const geometry = new THREE.SphereGeometry(1, segments[0], segments[1]).scale(rx, ry, rz).translate(...at);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
// Tube effilé de A vers B (rayons ra → rb) : pattes, queue, cou.
function limb(a, b, ra, rb, material, segments = 10) {
  const dir = new THREE.Vector3().subVectors(b, a), len = dir.length();
  const geometry = new THREE.CylinderGeometry(rb, ra, len, segments, 1, false);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(a).addScaledVector(dir, .5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

// Pose le groupe au sol : le point le plus bas touche y = 0 (contact réel, pas de flottement).
function grounded(group) {
  group.updateMatrixWorld(true);
  const box = new THREE.Box3();
  group.traverse(child => { if (child.isMesh && child.name !== 'pet-shadow') box.expandByObject(child); });
  group.position.y -= box.min.y;
  group.updateMatrixWorld(true);
  return group;
}

// Ombre de contact sous l'animal (même technique que le chat), ajoutée au groupe.
function addShadow(group, width, depth, opacity = .5) {
  const shade = contactShadow(width, depth, { kind: 'round', opacity });
  shade.position.y = .002; shade.name = 'pet-shadow'; group.add(shade);
}

// ── Chien couché en boule sur le flanc : fauve, poitrail et museau blancs, oreilles pendantes ─
// Repère : tête vers −x, queue enroulée le long du flanc, pattes avant repliées sous le museau.
// Longueur ≈ 0,9 m (le chat de la cheminée fait ≈ 0,5 m), hauteur ≈ 0,3 m.
export function createDog() {
  const group = new THREE.Group(); group.name = 'pet-dog';
  const fawn = furMaterial(0x9c7a58, { repeat: [4, 4] });
  const head_ = furMaterial(0xc2a383, { repeat: [3, 3] });
  const white = furMaterial(0xe3d6bc);
  const dark = furMaterial(0x2a2118);
  const nose = skinMaterial(0x161210);
  // Corps ovoïde allongé, couché sur le flanc ; croupe arrondie à droite, poitrail à gauche.
  const body = blob(.33, .13, .15, [.02, .13, 0], fawn, [40, 24]);
  body.geometry = paintVertices(body.geometry, 0x9c7a58, (x, y, z) => (x < -.2 || (y < .05 && z < -.02) ? [0xe3d6bc, .6] : null), 2);
  group.add(body);
  // Cuisses arrière repliées : deux masses fauves sous la croupe, pieds blancs au contact.
  group.add(blob(.13, .1, .11, [.2, .1, .02], fawn));
  group.add(blob(.07, .04, .05, [.12, .03, .14], white));
  // Queue enroulée le long du flanc, pointe blanche, au sol.
  const tailCurve = new THREE.CatmullRomCurve3([[.3, .08, .12], [.36, .035, .17], [.22, .025, .21], [.02, .03, .2], [-.12, .04, .17]].map(v => new THREE.Vector3(...v)));
  const tailGeo = new THREE.TubeGeometry(tailCurve, 30, .048, 10, false);
  paintVertices(tailGeo, 0x9c7a58, (x, y, z) => (x < -.08 ? [0xe3d6bc, 1] : null), 8);
  const tail = new THREE.Mesh(tailGeo, fawn); tail.castShadow = true; group.add(tail);
  // Tête posée sur les pattes avant : crâne, museau long et fin, truffe noire.
  const head = new THREE.Group(); head.position.set(-.27, .13, 0); head.rotation.z = .12; head.scale.setScalar(1.3); group.add(head);
  head.add(blob(.1, .09, .09, [0, 0, 0], head_));
  head.add(blob(.12, .05, .05, [-.12, -.03, 0], white));
  head.add(blob(.022, .02, .026, [-.23, -.005, 0], nose));
  // Oreilles tombantes, collées au crâne, leurs pointes retombent vers le sol.
  const ears = [];
  for (const side of [1, -1]) {
    const ear = blob(.03, .07, .02, [.0, -.05, side * .085], fawn, [18, 14]);
    ear.rotation.x = side * .12; head.add(ear); ears.push(ear);
  }
  // Pattes avant serrées, étendues sous le museau : parallèles, sans écart.
  for (const z of [.035, -.035]) {
    group.add(limb(new THREE.Vector3(-.2, .08, z), new THREE.Vector3(-.3, .018, z), .03, .024, white));
    group.add(blob(.035, .018, .03, [-.31, .016, z], white));
  }
  addShadow(group, 1.0, .42, .5);
  grounded(group);
  return {
    group,
    update(t) {
      const b = Math.sin(t * 2 * Math.PI / 3.2);
      body.scale.y = 1 + .025 * (b * .5 + .5);
      head.position.y = .13 + .002 * b;
      // Oreille : un battement rare, pendant une demi-seconde.
      const tw = (t / 17) % 1; const flick = tw < .03 ? Math.sin(tw / .03 * Math.PI) * .2 : 0;
      ears[0].rotation.x = .12 + flick;
    }
  };
}

// ── Lapin assis : fourrure gris-brun, ventre clair, oreilles longues, nez qui frémit ─────────
// Repère : face vers −x, pattes arrière sous le corps. Hauteur ≈ 0,28 m.
export function createRabbit() {
  const group = new THREE.Group(); group.name = 'pet-rabbit';
  const fur = furMaterial(0xa68f7a, { repeat: [3, 3] });
  const belly = furMaterial(0xe2d6c4);
  const pink = skinMaterial(0xd9928c);
  const dark = furMaterial(0x4a3d33);
  // Corps en poire, plus haut que long, assis sur les pattes arrière.
  const body = blob(.1, .14, .11, [0, .13, 0], fur);
  body.geometry = paintVertices(body.geometry, 0xa68f7a, (x, y) => (y < .06 && x < .02 ? [0xe2d6c4, .6] : null), 3);
  group.add(body);
  group.add(blob(.07, .09, .075, [-.03, .1, 0], belly));
  // Pattes arrière : grosses cuisses repliées, pied allongé vers l'avant.
  for (const z of [.065, -.065]) {
    group.add(blob(.07, .055, .05, [.02, .045, z], fur));
    group.add(blob(.065, .02, .03, [-.05, .018, z], fur));
  }
  // Pattes avant droites, appuyées au sol.
  for (const z of [.035, -.035]) group.add(limb(new THREE.Vector3(-.07, .085, z), new THREE.Vector3(-.09, .01, z), .014, .011, fur));
  // Tête arrondie, joues et museau ; yeux noirs, nez rose.
  const head = new THREE.Group(); head.position.set(-.03, .26, 0); group.add(head);
  head.add(blob(.07, .065, .065, [0, 0, 0], fur));
  head.add(blob(.035, .03, .03, [-.058, -.025, 0], belly));
  const nose = blob(.011, .009, .011, [-.07, -.01, 0], pink);
  head.add(nose);
  for (const z of [.035, -.035]) head.add(blob(.009, .009, .009, [-.04, .015, z], dark));
  // Oreilles longues, droites, à l'intérieur rose. Chaque oreille pivote à sa base.
  const ears = [];
  for (const side of [1, -1]) {
    const pivot = new THREE.Group(); pivot.position.set(.0, .05, side * .03); head.add(pivot);
    const ear = blob(.022, .09, .012, [0, .09, 0], fur);
    const inner = blob(.0095, .075, .006, [-.002, .09, 0], pink);
    pivot.add(ear, inner); pivot.rotation.z = -.08 * side; ears.push(pivot);
    if (side > 0) pivot.rotation.x = .1; else pivot.rotation.x = -.1;
  }
  // Queue : petit pompon blanc à l'arrière.
  group.add(blob(.04, .04, .04, [.11, .05, 0], furMaterial(0xf4f1ea)));
  group.scale.setScalar(1.5);
  addShadow(group, .3, .22, .45);
  grounded(group);
  return {
    group,
    update(t) {
      const b = Math.sin(t * 2 * Math.PI / 3.0);
      body.scale.y = 1 + .018 * (b * .5 + .5);
      // Nez : frémissement rapide (≈ 3,5 Hz), faible amplitude, par à-coups.
      const twitch = Math.sin(t * 2 * Math.PI * 3.5) * Math.sin(t * .9) > .2 ? 1 : 0;
      nose.scale.setScalar(1 + .12 * twitch);
      head.rotation.y = .03 * Math.sin(t * .27);
    }
  };
}

// ── Hibou moyen-duc, perché sur le rebord : disque facial, aigrettes, yeux ambrés ───────────
// Repère : face vers −x, pieds au contact du rebord (y = 0). Hauteur ≈ 0,26 m.
export function createOwl() {
  const group = new THREE.Group(); group.name = 'pet-owl';
  const brown = furMaterial(0x6b5438, { repeat: [3, 3] });
  const pale = furMaterial(0xd8c8a6);
  const beak = skinMaterial(0x4a4032);
  const amber = new THREE.MeshStandardMaterial({ color: 0xf0a020, emissive: 0x402000, roughness: .3 });
  const black = new THREE.MeshStandardMaterial({ color: 0x0c0a08, roughness: .5 });
  const bodyGeo = paintVertices(new THREE.SphereGeometry(1, 28, 18).scale(.085, .11, .08).translate(0, .12, 0), 0x6b5438,
    (x, y) => (y < .05 ? [0xd8c8a6, .6] : null), 4);
  group.add(new THREE.Mesh(bodyGeo, brown));
  // Ailes repliées le long des flancs.
  for (const side of [1, -1]) group.add(blob(.03, .08, .02, [.005, .12, side * .075], brown));
  // Tête : grosse, le disque facial est un ellipsoïde clair à l'avant.
  const head = new THREE.Group(); head.position.set(0, .25, 0); group.add(head);
  head.add(blob(.085, .075, .08, [0, 0, 0], brown));
  head.add(blob(.066, .068, .02, [-.052, 0, 0], pale));
  for (const side of [1, -1]) {
    head.add(blob(.027, .027, .014, [-.083, .015, side * .032], amber));
    head.add(blob(.012, .012, .01, [-.093, .015, side * .032], black));
    // Aigrettes : petites plumes pointues au sommet.
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(.018, .05, 8).translate(0, .025, 0), brown);
    tuft.position.set(.0, .07, side * .04); tuft.rotation.z = side * .15; tuft.castShadow = true; head.add(tuft);
  }
  const beakMesh = new THREE.Mesh(new THREE.ConeGeometry(.012, .026, 8).rotateZ(Math.PI / 2).translate(-.092, -.012, 0), beak);
  head.add(beakMesh);
  // Pattes emplumées et serres sur le rebord.
  for (const z of [.03, -.03]) {
    group.add(blob(.02, .022, .02, [0, .02, z], brown));
    group.add(blob(.018, .008, .012, [-.012, .006, z], beak));
  }
  // Queue courte, dirigée vers l'arrière-bas.
  group.add(limb(new THREE.Vector3(.0, .05, 0), new THREE.Vector3(.04, -.02, 0), .03, .028, brown));
  group.scale.setScalar(1.6);
  grounded(group);
  return {
    group,
    update(t) {
      // Rotation lente de la tête, ±40°, un cycle d'environ 26 s, avec un temps d'arrêt aux extrémités.
      const s = Math.sin(t * 2 * Math.PI / 26);
      head.rotation.y = .7 * Math.sign(s) * Math.pow(Math.abs(s), .7);
      head.rotation.z = .03 * Math.sin(t * .4);
    }
  };
}

// ── Rouge-gorge posé sur le rebord : poitrine orangée, dos brun olive, œil noir ────────────
// Repère : face vers −x, pattes sur le rebord. Hauteur ≈ 0,15 m.
export function createRobin() {
  const group = new THREE.Group(); group.name = 'pet-robin';
  const olive = furMaterial(0x6a6040, { repeat: [2, 2] });
  const breast = furMaterial(0xe8701f, { repeat: [2, 2] });
  const belly = furMaterial(0xc9b9a0);
  const leg = skinMaterial(0x5a4a40);
  const beak = skinMaterial(0x3a302a);
  const eye = new THREE.MeshStandardMaterial({ color: 0x080606, roughness: .3 });
  const body = blob(.042, .03, .03, [0, .05, 0], olive);
  body.rotation.z = -.35; body.geometry = paintVertices(body.geometry, 0x6a6040, (x, y) => (x < -.01 && y > -.005 ? [0xd2612a, .95] : null), 5);
  group.add(body);
  group.add(blob(.037, .03, .03, [-.026, .04, 0], breast));
  group.add(blob(.02, .016, .018, [.02, .03, 0], belly));
  const head = new THREE.Group(); head.position.set(-.04, .085, 0); group.add(head);
  head.add(blob(.022, .022, .021, [0, 0, 0], breast));
  head.add(blob(.007, .007, .006, [-.017, .005, .011], eye), blob(.007, .007, .006, [-.017, .005, -.011], eye));
  head.add(new THREE.Mesh(new THREE.ConeGeometry(.006, .02, 6).rotateZ(Math.PI / 2).translate(-.03, -.003, 0), beak));
  // Pattes fines, tarses sur le rebord.
  for (const z of [.009, -.009]) group.add(limb(new THREE.Vector3(.0, .025, z), new THREE.Vector3(.0, 0, z), .0035, .003, leg, 6));
  // Queue relevée, brune.
  const tail = blob(.016, .005, .012, [.07, .06, 0], olive); tail.rotation.z = .5; group.add(tail);
  group.scale.setScalar(3.2);
  grounded(group);
  return {
    group,
    update(t) {
      const b = Math.sin(t * 2 * Math.PI / 2.6);
      body.scale.y = 1 + .04 * (b * .5 + .5);
      // Petit coup de tête, rare.
      const tw = (t / 11) % 1; head.rotation.z = tw < .04 ? .25 * Math.sin(tw / .04 * Math.PI) : 0;
    }
  };
}

// ── Renard roux dans la neige : pelage roux, poitrail et pointe de queue blancs, bas noirs ──
// Repère : tête vers −x, pattes au contact de la neige. Longueur ≈ 0,95 m, queue comprise.
export function createFox() {
  const group = new THREE.Group(); group.name = 'pet-fox';
  const red = furMaterial(0xc4602a, { repeat: [4, 4] });
  const white = furMaterial(0xf2ebdf);
  const black = furMaterial(0x1d1714);
  const nose = skinMaterial(0x0d0a09);
  const eye = new THREE.MeshStandardMaterial({ color: 0x0d0906, roughness: .25 });
  const body = blob(.2, .085, .09, [0, .24, 0], red, [36, 22]);
  body.geometry = paintVertices(body.geometry, 0xc4602a, (x, y, z) => (y < .17 && x < -.02 && Math.abs(z) < .06 ? [0xf2ebdf, .8] : (y < .12 ? [0x1d1714, .6] : null)), 6);
  group.add(body);
  // Poitrail blanc et gorge.
  group.add(blob(.075, .07, .07, [-.13, .19, 0], white));
  // Pattes : fines, bas noirs ; avant droites, arrière légèrement fléchies.
  for (const z of [.055, -.055]) {
    group.add(limb(new THREE.Vector3(-.13, .19, z), new THREE.Vector3(-.15, .02, z), .024, .014, red));
    group.add(limb(new THREE.Vector3(-.15, .07, z), new THREE.Vector3(-.15, .0, z), .016, .012, black));
    group.add(limb(new THREE.Vector3(.13, .19, z), new THREE.Vector3(.14, .03, z), .03, .016, red));
    group.add(limb(new THREE.Vector3(.14, .07, z), new THREE.Vector3(.14, .0, z), .02, .014, black));
  }
  // Tête en coin : crâne, museau pointu, truffe noire, oreilles triangulaires larges.
  const head = new THREE.Group(); head.position.set(-.22, .33, 0); head.rotation.z = .3; group.add(head);
  head.add(blob(.075, .06, .06, [0, 0, 0], red));
  head.add(blob(.07, .03, .035, [-.09, -.025, 0], white));
  head.add(blob(.035, .025, .028, [-.085, -.005, 0], red));
  head.add(blob(.012, .011, .011, [-.128, -.01, 0], nose));
  for (const side of [1, -1]) {
    head.add(blob(.012, .01, .01, [-.05, .025, side * .035], eye));
  }
  const ears = [];
  for (const side of [1, -1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(.038, .085, 10, 1).translate(0, .042, 0), red);
    ear.position.set(.03, .05, side * .04); ear.rotation.z = -.1; ear.rotation.x = side * .12; ear.castShadow = true;
    const inner = new THREE.Mesh(new THREE.ConeGeometry(.02, .05, 8, 1).translate(0, .027, 0), black);
    inner.position.set(.03, .048, side * .04); inner.rotation.copy(ear.rotation); head.add(inner);
    head.add(ear); ears.push(ear);
  }
  // Queue touffue, longue, pointe blanche.
  const tailCurve = new THREE.CatmullRomCurve3([[.18, .27, 0], [.3, .25, .02], [.42, .22, .03], [.5, .2, .02]].map(v => new THREE.Vector3(...v)));
  const tailGeo = new THREE.TubeGeometry(tailCurve, 24, .085, 12, false);
  paintVertices(tailGeo, 0xc4602a, (x, y, z) => (x > .44 ? [0xf2ebdf, 1] : null), 7);
  const tail = new THREE.Mesh(tailGeo, red); tail.castShadow = true; group.add(tail);
  addShadow(group, .6, .24, .4);
  grounded(group);
  return {
    group,
    update(t) {
      const b = Math.sin(t * 2 * Math.PI / 3.4);
      body.scale.y = 1 + .018 * (b * .5 + .5);
      head.rotation.y = .04 * Math.sin(t * .31);
      tail.rotation.y = .06 * Math.sin(t * .8);
      const tw = (t / 19) % 1; ears[0].rotation.z = -.1 + (tw < .03 ? .2 * Math.sin(tw / .03 * Math.PI) : 0);
    }
  };
}
