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
  return solid(mesh);
}
// Tube effilé de A vers B (rayons ra → rb) : pattes, queue, cou.
function limb(a, b, ra, rb, material, segments = 10) {
  const dir = new THREE.Vector3().subVectors(b, a), len = dir.length();
  const geometry = new THREE.CylinderGeometry(rb, ra, len, segments, 1, false);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(a).addScaledVector(dir, .5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = mesh.receiveShadow = true;
  return solid(mesh);
}

// Pièces sans couleurs de sommets : teinte blanche, pour que le pelage ne soit pas noir.
function solid(mesh) { if (!mesh.geometry.attributes.color) paintVertices(mesh.geometry, 0xffffff, null, 1); return mesh; }
const pblob = (...a) => solid(blob(...a));
const plimb = (...a) => solid(limb(...a));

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

// ── Chien couché sur le flanc : fauve doré, selle sombre, museau long et clair, oreilles pendantes ─
// Repère : tête vers −x, patte avant tendue devant la poitrine, queue enroulée au sol.
// Longueur ≈ 0,9 m (le chat de la cheminée fait ≈ 0,5 m), hauteur ≈ 0,3 m.
export function createDog() {
  const group = new THREE.Group(); group.name = 'pet-dog';
  const fawn = furMaterial(0xc08a50, { repeat: [4, 4] });
  const cream = furMaterial(0xfdf8ec);
  const earMat = furMaterial(0x3b2716, { repeat: [3, 3] });
  const nose = skinMaterial(0x141010);
  const eye = new THREE.MeshStandardMaterial({ color: 0x0a0604, roughness: .3 });
  // Corps allongé : selle plus sombre sur le dos, croupe à droite, poitrail à gauche.
  const body = pblob(.3, .1, .13, [.04, .12, 0], fawn, [40, 24]);
  body.geometry = paintVertices(body.geometry, 0xc08a50, (x, y) => (y > .165 && x > -.14 && x < .28 ? [0x6b4a2b, .85] : null), 2);
  group.add(body);
  // Poitrail clair, devant les pattes.
  group.add(pblob(.07, .09, .1, [-.12, .1, 0], cream, [24, 16]));
  // Cuisse arrière et patte arrière blanche au contact.
  group.add(pblob(.12, .11, .1, [.19, .11, .05], furMaterial(0xd49a5c, { repeat: [4, 4] })));
  group.add(pblob(.05, .024, .036, [.22, .02, .12], cream));
  // Queue enroulée le long du flanc, pointe claire.
  // Arc serré le long du flanc (plus de boucle détachée du corps) : rayon 0,04.
  const tailCurve = new THREE.CatmullRomCurve3([[.3, .06, .12], [.36, .035, .16], [.25, .028, .19], [.08, .03, .18], [-.1, .04, .15]].map(v => new THREE.Vector3(...v)));
  const tailGeo = new THREE.TubeGeometry(tailCurve, 30, .04, 10, false);
  paintVertices(tailGeo, 0xc08a50, (x, y, z) => (x < -.02 ? [0xf1e3c6, 1] : null), 8);
  const tail = new THREE.Mesh(tailGeo, fawn); tail.castShadow = true; group.add(tail);
  // Tête relevée, légèrement penchée : crâne fauve, long museau crème, truffe noire.
  const head = new THREE.Group(); head.position.set(-.26, .14, 0); head.rotation.z = .18; group.add(head);
  head.add(pblob(.085, .08, .08, [0, 0, 0], fawn));
  head.add(pblob(.13, .042, .048, [-.11, -.035, 0], cream));
  head.add(pblob(.024, .021, .028, [-.245, -.03, 0], nose));
  head.add(pblob(.012, .012, .012, [-.05, .03, .06], eye), pblob(.012, .012, .012, [-.05, .03, -.06], eye));
  // Oreilles tombantes et sombres, pendant le long des joues.
  const ears = [];
  for (const side of [1, -1]) {
    const ear = pblob(.03, .075, .024, [.01, -.07, side * .08], earMat, [18, 14]);
    ear.rotation.x = side * .22; head.add(ear); ears.push(ear);
  }
  // Pattes avant : une tendue vers l’avant, devant la poitrine (visible), l’autre à peine décalée.
  for (const [z, mat] of [[.075, fawn], [-.06, earMat]]) {
    group.add(plimb(new THREE.Vector3(-.14, .1, z), new THREE.Vector3(-.3, .022, z), .034, .026, mat));
    group.add(pblob(.042, .02, .036, [-.32, .02, z], cream));
  }
  addShadow(group, 1.0, .42, .5);
  grounded(group);
  return {
    group,
    update(t) {
      const b = Math.sin(t * 2 * Math.PI / 3.2);
      body.scale.y = 1 + .025 * (b * .5 + .5);
      head.position.y = .14 + .002 * b;
      // Oreille : un battement rare, pendant une demi-seconde.
      const tw = (t / 17) % 1; const flick = tw < .03 ? Math.sin(tw / .03 * Math.PI) * .2 : 0;
      ears[0].rotation.x = .22 + flick;
    }
  };
}

// ── Lapin assis : fourrure gris-brun, ventre clair, oreilles longues, nez qui frémit ─────────
// Repère : face vers −x, pattes arrière sous le corps. Hauteur ≈ 0,28 m.
export function createRabbit() {
  const group = new THREE.Group(); group.name = 'pet-rabbit';
  const fur = furMaterial(0xaa957f, { repeat: [3, 3] });
  const belly = furMaterial(0xe2d6c4);
  const pink = skinMaterial(0xd9928c);
  const dark = furMaterial(0x4a3d33);
  // Corps en poire, plus haut que long, assis sur les pattes arrière.
  const body = pblob(.1, .14, .11, [0, .13, 0], fur);
  body.geometry = paintVertices(body.geometry, 0xffffff, (x, y) => (y < .06 && x < .02 ? [0xf2ece0, .6] : null), 3);
  group.add(body);
  group.add(pblob(.068, .088, .08, [-.05, .1, 0], belly));
  // Pattes arrière : grosses cuisses repliées, pied allongé vers l'avant.
  for (const z of [.065, -.065]) {
    group.add(pblob(.07, .055, .05, [.02, .045, z], fur));
    group.add(pblob(.065, .02, .03, [-.05, .018, z], fur));
  }
  // Pattes avant droites, appuyées au sol.
  for (const z of [.035, -.035]) group.add(plimb(new THREE.Vector3(-.07, .085, z), new THREE.Vector3(-.09, .01, z), .014, .011, fur));
  // Tête arrondie, joues et museau ; yeux noirs, nez rose.
  const head = new THREE.Group(); head.position.set(-.03, .26, 0); group.add(head);
  head.add(pblob(.07, .065, .065, [0, 0, 0], fur));
  head.add(pblob(.035, .03, .03, [-.058, -.025, 0], belly));
  const nose = pblob(.011, .009, .011, [-.07, -.01, 0], pink);
  head.add(nose);
  for (const z of [.035, -.035]) head.add(pblob(.009, .009, .009, [-.04, .015, z], dark));
  // Oreilles longues, droites, à l'intérieur rose. Chaque oreille pivote à sa base.
  const ears = [];
  for (const side of [1, -1]) {
    const pivot = new THREE.Group(); pivot.position.set(.0, .05, side * .03); head.add(pivot);
    const ear = pblob(.022, .09, .012, [0, .09, 0], fur);
    const inner = pblob(.0095, .075, .006, [-.002, .09, 0], pink);
    pivot.add(ear, inner); pivot.rotation.z = -.08 * side; ears.push(pivot);
    if (side > 0) pivot.rotation.x = .1; else pivot.rotation.x = -.1;
  }
  // Queue : petit pompon blanc à l'arrière.
  group.add(pblob(.04, .04, .04, [.11, .05, 0], furMaterial(0xf4f1ea)));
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
  // Brun plus clair que la première version : sur le rebord sombre, la silhouette se perdait.
  const brown = furMaterial(0x8a6d46, { repeat: [3, 3] });
  const pale = furMaterial(0xd8c8a6);
  const beak = skinMaterial(0x4a4032);
  const amber = new THREE.MeshStandardMaterial({ color: 0xf0a020, emissive: 0x402000, roughness: .3 });
  const black = new THREE.MeshStandardMaterial({ color: 0x0c0a08, roughness: .5 });
  const bodyGeo = paintVertices(new THREE.SphereGeometry(1, 28, 18).scale(.085, .11, .08).translate(0, .12, 0), 0x6b5438,
    (x, y) => (y < .05 ? [0xd8c8a6, .6] : null), 4);
  group.add(new THREE.Mesh(bodyGeo, brown));
  // Ailes repliées le long des flancs.
  for (const side of [1, -1]) group.add(pblob(.03, .08, .02, [.005, .12, side * .075], brown));
  const rim = furMaterial(0x5a4630); // brun foncé : moucheture du poitrail
  // Tête : grosse, le disque facial est un ellipsoïde clair à l'avant.
  const head = new THREE.Group(); head.position.set(0, .25, 0); group.add(head);
  head.add(pblob(.085, .075, .08, [0, 0, 0], brown));
  // Disque facial en cœur : deux lobes clairs qui se rejoignent au-dessus du bec, bien enfoncés dans la
  // tête (aucune arête en « rayures ») ; les yeux sont logés dans le disque, à peine saillants.
  for (const side of [1, -1]) {
    const lobe = pblob(.036, .056, .046, [-.05, .006, side * .029], pale); lobe.rotation.x = side * .3; head.add(lobe);
  }
  head.add(pblob(.032, .036, .036, [-.052, -.03, 0], pale));
  for (const side of [1, -1]) {
    head.add(pblob(.024, .024, .012, [-.07, .015, side * .031], amber));
    head.add(pblob(.011, .011, .008, [-.077, .015, side * .031], black));
    // Aigrettes : petites plumes pointues au sommet.
    const tuft = solid(new THREE.Mesh(new THREE.ConeGeometry(.018, .05, 8).translate(0, .025, 0), brown));
    tuft.position.set(.0, .07, side * .04); tuft.rotation.z = side * .15; tuft.castShadow = true; head.add(tuft);
  }
  const beakMesh = new THREE.Mesh(new THREE.ConeGeometry(.011, .026, 8).rotateZ(Math.PI / 2).translate(-.094, -.016, 0), beak);
  head.add(beakMesh);
  // Poitrail clair moucheté de brun.
  group.add(pblob(.05, .075, .05, [-.03, .1, 0], pale));
  for (let i = 0; i < 7; i++) {
    const y = .06 + (i % 4) * .03, z = ((i * 37) % 9 - 4) * .008;
    group.add(pblob(.007, .012, .006, [-.078 + Math.abs(z) * .4, y, z], rim));
  }
  // Pattes emplumées et serres sur le rebord.
  for (const z of [.03, -.03]) {
    group.add(pblob(.02, .022, .02, [0, .02, z], brown));
    group.add(pblob(.018, .008, .012, [-.012, .006, z], beak));
  }
  // Queue courte, dirigée vers l'arrière-bas.
  group.add(plimb(new THREE.Vector3(.0, .05, 0), new THREE.Vector3(.04, -.02, 0), .03, .028, brown));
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

// ── Rouge-gorge posé sur le rebord : silhouette ronde, poitrail orange vif, bec court ────────
// Repère : face vers −x, pattes sur le rebord. Hauteur ≈ 0,2 m (plus grand que l’ancien modèle).
export function createRobin() {
  const group = new THREE.Group(); group.name = 'pet-robin';
  const olive = furMaterial(0x8c7a4e, { repeat: [2, 2] });
  const darkOlive = furMaterial(0x6e5e3a, { repeat: [2, 2] });
  const orange = furMaterial(0xff5a12, { repeat: [2, 2] });
  const belly = furMaterial(0xe9dcc4);
  const grey = furMaterial(0xa9a393);
  const leg = skinMaterial(0x6a5648);
  const beak = skinMaterial(0x2e2622);
  const eye = new THREE.MeshStandardMaterial({ color: 0x050303, roughness: .2 });
  const glint = new THREE.MeshBasicMaterial({ color: 0xffffff });
  // Corps en poire redressée (dos olive, ventre clair) ; le poitrail orange déborde vers l'avant.
  const body = pblob(.044, .046, .04, [.016, .05, 0], olive); body.rotation.z = -.35; group.add(body);
  group.add(pblob(.032, .03, .036, [.02, .03, 0], belly));
  const breast = pblob(.036, .04, .037, [-.022, .056, 0], orange); breast.rotation.z = .3; group.add(breast);
  // Flancs gris-brun entre le poitrail et les ailes.
  for (const side of [1, -1]) group.add(pblob(.014, .018, .008, [-.004, .056, side * .033], grey));
  // Ailes repliées, plumes primaires plus sombres vers l'arrière.
  for (const side of [1, -1]) {
    const wing = pblob(.026, .016, .007, [.03, .054, side * .036], darkOlive); wing.rotation.z = -.5; wing.rotation.y = side * -.08; group.add(wing);
  }
  // Tête ronde, front et gorge orange, mince cerne gris autour du masque.
  const head = new THREE.Group(); head.position.set(-.04, .1, 0); group.add(head);
  head.add(pblob(.03, .029, .029, [.004, 0, 0], olive));
  head.add(pblob(.022, .02, .026, [-.012, -.008, 0], orange));
  head.add(pblob(.018, .006, .026, [-.006, .012, 0], grey));
  for (const side of [1, -1]) {
    head.add(pblob(.0058, .0058, .005, [-.021, .007, side * .021], eye));
    head.add(pblob(.0015, .0015, .0015, [-.0262, .0092, side * .0222], glint));
  }
  const bill = new THREE.Mesh(new THREE.ConeGeometry(.0062, .022, 8).rotateZ(Math.PI / 2).translate(-.041, -.004, 0), beak);
  bill.castShadow = true; head.add(bill);
  // Pattes fines : tarse et trois doigts vers l'avant.
  for (const z of [.012, -.012]) {
    group.add(plimb(new THREE.Vector3(.012, .032, z), new THREE.Vector3(.012, .002, z), .0042, .0034, leg, 6));
    group.add(plimb(new THREE.Vector3(.012, .002, z), new THREE.Vector3(-.006, .001, z), .0028, .002, leg, 5));
  }
  // Queue étroite et longue, relevée.
  const tail = pblob(.04, .005, .013, [.088, .052, 0], darkOlive); tail.rotation.z = .42; group.add(tail);
  group.scale.setScalar(4.6);
  grounded(group);
  return {
    group,
    update(t) {
      const b = Math.sin(t * 2 * Math.PI / 2.6);
      body.scale.y = 1 + .04 * (b * .5 + .5);
      // Petit coup de tête, rare, et léger hochement de queue.
      const tw = (t / 11) % 1; head.rotation.z = tw < .04 ? .25 * Math.sin(tw / .04 * Math.PI) : 0;
      tail.rotation.z = .42 + (tw > .5 && tw < .56 ? .12 * Math.sin((tw - .5) / .06 * Math.PI) : 0);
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
    ear.position.set(.03, .05, side * .04); ear.rotation.z = -.1; ear.rotation.x = side * .12; ear.castShadow = true; solid(ear);
    const inner = new THREE.Mesh(new THREE.ConeGeometry(.02, .05, 8, 1).translate(0, .027, 0), black);
    inner.position.set(.03, .048, side * .04); solid(inner); inner.rotation.copy(ear.rotation); head.add(inner);
    head.add(ear); ears.push(ear);
  }
  // Queue touffue, longue, pointe blanche.
  // Queue plus fine et qui retombe vers la neige (un tube épais y faisait une bûche rouge).
  const tailCurve = new THREE.CatmullRomCurve3([[.18, .27, 0], [.3, .25, .02], [.42, .2, .03], [.52, .14, .02]].map(v => new THREE.Vector3(...v)));
  const tailGeo = new THREE.TubeGeometry(tailCurve, 24, .062, 12, false);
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
