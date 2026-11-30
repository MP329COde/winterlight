import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { decorBase, decorParams, selectVariant } from './decor-models.js';

// Teinte multiplicative d'un modèle de composant (#ffffff = couleur d'origine).
export function tintColor(base, tint) {
  return base.clone().multiply(new THREE.Color(tint ?? '#ffffff'));
}

// Mémorise la couleur d'origine d'un matériau puis lui applique une teinte multiplicative.
export function tintMaterial(material, tint, key = 'color') {
  material.userData.baseColors ??= {};
  const base = material.userData.baseColors[key] ??= material[key].clone();
  material[key].copy(tintColor(base, tint));
}

// Laine : le velours renvoie la lumière rasante (sheen) ; jamais de reflet spéculaire franc.
// Le reflet de velours reste discret (la laine teinte absorbe) : sinon le tapis paraît délavé.
function woolMaterial(set, sheenColor) {
  return new THREE.MeshPhysicalMaterial({ ...set, roughness: 1, sheen: .45, sheenRoughness: .8, sheenColor });
}

// Galette de textile : dessus plat, bord arrondi qui retombe jusqu'au sol (pas d'arête vive),
// UV planes du dessus pour que les motifs ne soient pas déformés sur le bord.
function textileSlab(shape, thickness, segments = 72) {
  // Du bord vers le centre : la normale du tour (LatheGeometry) est alors tournée vers l'extérieur.
  const profile = [[1, 0], [.998, thickness * .45], [.985, thickness * .82], [.96, thickness], [0, thickness]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const geometry = new THREE.LatheGeometry(profile, segments);
  const p = geometry.attributes.position, uv = geometry.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), z = p.getZ(i);
    if (shape === 'rect') {
      // Disque → rectangle aux coins à peine arrondis (superellipse).
      const a = Math.atan2(z, x), r = Math.hypot(x, z), c = Math.cos(a), s = Math.sin(a);
      const k = Math.pow(Math.pow(Math.abs(c), 12) + Math.pow(Math.abs(s), 12), -1 / 12);
      x = c * r * k; z = s * r * k;
      p.setXYZ(i, x, p.getY(i), z);
    }
    uv.setXY(i, x * .5 + .5, .5 - z * .5);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function createRug(textures, width, depth) {
  const root = new THREE.Group();
  const wool = woolMaterial(textures.pbr('wool'), 0x7a5a48);
  const braid = woolMaterial(textures.pbr('braid'), 0x8a7a66);
  const linen = woolMaterial(textures.pbr('wool', {
    colors: [[.54, .44, .31], [.74, .66, .53], [.22, .28, .23]], seed: 39
  }), 0x8a7a66);
  const woven = new THREE.Group(); woven.name = 'woven';
  const pile = new THREE.Mesh(textileSlab('rect', .018), wool);
  pile.scale.set(width / 2, 1, depth / 2);
  woven.add(pile);
  const oval = new THREE.Mesh(textileSlab('disc', .022, 96), braid);
  oval.scale.set(width / 2, 1, depth / 2); oval.name = 'oval';
  const runner = new THREE.Group();
  runner.name = 'runner';
  const strip = new THREE.Mesh(textileSlab('rect', .014), linen);
  strip.scale.set(width / 2, 1, depth * .26);
  runner.add(strip);
  // Franges : mèches de laine écrue nouées par paires, posées au sol avec une légère dispersion.
  const fringe = new THREE.MeshPhysicalMaterial({ color: 0xd9cdb6, roughness: 1, sheen: 1, sheenRoughness: .6, sheenColor: 0xfff4e0 });
  const strandGeometry = new THREE.CylinderGeometry(.0045, .0035, 1, 5, 1);
  strandGeometry.translate(0, .5, 0); strandGeometry.rotateZ(-Math.PI / 2);
  const fringes = (parent, halfLength, span, count) => {
    const strands = new THREE.InstancedMesh(strandGeometry, fringe, count * 2);
    const t = new THREE.Object3D();
    for (let i = 0; i < count * 2; i++) {
      const side = i % 2 ? 1 : -1, k = Math.floor(i / 2);
      const z = (k / (count - 1) - .5) * span + Math.sin(k * 7.3) * .004;
      t.position.set(side * (halfLength - .005), .004, z);
      t.rotation.set(0, (side > 0 ? 0 : Math.PI) + Math.sin(k * 21.7 + side) * .12, 0);
      t.scale.set(.09 + .035 * Math.abs(Math.sin(k * 3.1 + side * 2)), 1, 1);
      t.updateMatrix(); strands.setMatrixAt(i, t.matrix);
    }
    parent.add(strands);
  };
  fringes(woven, width / 2, depth * .94, 110);
  fringes(runner, width / 2, depth * .5, 64);
  root.add(woven, oval, runner);
  root.traverse(m => { if (m.isMesh) m.receiveShadow = true; });
  root.position.y = .002;
  // Paramètres du modèle de tapis (rugModel) : largeur, longueur, teinte, relief de la laine.
  // Valeurs neutres (1, 1, #ffffff, 1) : rendu identique à la base.
  const textiles = [wool, braid, linen];
  const normalScales = textiles.map(m => m.normalScale.clone());
  let applied = '';
  root.setParams = ({ width: w = 1, length = 1, tint = '#ffffff', pile: relief = 1 } = {}) => {
    const key = `${w}|${length}|${tint}|${relief}`;
    if (key === applied) return;
    applied = key;
    root.scale.set(w, Math.max(.05, relief), length);
    textiles.forEach((m, i) => {
      tintMaterial(m, tint);
      if (m.normalMap) m.normalScale.copy(normalScales[i]).multiplyScalar(relief);
    });
    tintMaterial(fringe, tint);
  };
  return root;
}

// Profil de tissu plissé et resserré sous le lien d'un sachet.
export function pouchGeometry() {
  const outline = [[.02,0],[.55,.005],[.8,.04],[.96,.14],[1,.25],[.98,.42],[.94,.56],[.84,.66],[.74,.72],[.5,.79],[.36,.83],[.42,.88],[.58,.96],[.62,.99]];
  const geo = new THREE.LatheGeometry(outline.map(([x,y]) => new THREE.Vector2(x,y)), 64);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const angle = Math.atan2(p.getX(i), p.getZ(i)), y = p.getY(i);
    // Plis rayonnants depuis le lien : plus marqués près du col, irréguliers.
    const gather = Math.max(0, y - .3) / .7;
    // Plis irréguliers : fréquence et profondeur varient autour du col (pas de cannelures régulières),
    // la collerette au-dessus du lien s'évase en volants.
    const warp = angle + .35 * Math.sin(angle * 3 + 1.1) + .2 * Math.sin(angle * 5 + y * 3);
    const depth = .6 + .4 * Math.sin(angle * 2 + 2.3);
    const folds = .08 * Math.cos(warp * 7 + y * 2.5) * depth + .04 * Math.cos(warp * 13 + 1.3) + .02 * Math.cos(warp * 23 + y * 9);
    const ruffle = y > .84 ? (y - .84) * 2.2 * Math.sin(angle * 9 + Math.sin(angle * 4) * 1.5) : 0;
    const pleat = 1 + folds * (.12 + gather) + ruffle;
    const sag = 1 + .05 * Math.sin(angle * 2 + .7) * (1 - gather) + .03 * Math.sin(angle * 3 + 2) * (1 - gather);
    p.setXYZ(i, p.getX(i) * pleat * sag, y + (y > .84 ? .03 * Math.sin(angle * 6 + 1) : 0), p.getZ(i) * pleat * sag);
  }
  geo.computeVertexNormals();
  return geo;
}

// Bande de ruban plate le long d'une suite de points : chaque point donne sa position et la
// direction de la largeur. Les deux faces sont visibles (matériau double face).
function stripGeometry(samples, width) {
  const positions = [], uvs = [], indices = [];
  samples.forEach(({ p, w, scale = 1 }, i) => {
    for (const sign of [-1, 1]) {
      const half = width * scale * sign / 2;
      positions.push(p.x + w.x * half, p.y + w.y * half, p.z + w.z * half);
      uvs.push((sign + 1) / 2, i / (samples.length - 1));
    }
    if (i < samples.length - 1) { const a = i * 2; indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}

// Nœud de ruban : boucles gonflées pincées au centre, deux pans retombant à plat, nœud central.
// Coordonnées locales : centre du nœud à l'origine, dessus du paquet en y = 0.
export function bowGeometry(size, ribbonWidth, { loops = 4, seed = 0 } = {}) {
  const parts = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (let l = 0; l < loops; l++) {
    const big = l < 2, yaw = (l % 2 ? Math.PI : 0) + (big ? 0 : Math.PI / 2 + .35) + Math.sin(seed * 3.1 + l) * .12;
    const length = size * (big ? 1 : .72), height = size * (big ? .62 : .5);
    const dir = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const across = new THREE.Vector3().crossVectors(dir, up).normalize();
    const samples = [];
    for (let i = 0; i <= 40; i++) {
      const phi = i / 40 * Math.PI * 2;
      const out = length * (1 - Math.cos(phi)) / 2;
      const rise = height * (.5 * Math.sin(phi) + .55 * (1 - Math.cos(phi)) / 2) + ribbonWidth * .25;
      const p = dir.clone().multiplyScalar(out).addScaledVector(up, rise);
      // Pincé au nœud, déployé au bout de la boucle ; léger vrillage du ruban.
      const scale = .45 + .55 * Math.sin(phi / 2);
      const w = across.clone().applyAxisAngle(dir, .25 * Math.sin(phi) * (l % 2 ? -1 : 1));
      samples.push({ p, w, scale });
    }
    parts.push(stripGeometry(samples, ribbonWidth));
  }
  // Pans : couchés sur le dessus, extrémité coupée en biais (largeur qui s'amenuise).
  for (const side of [-1, 1]) {
    const yaw = .75 + (side > 0 ? 0 : Math.PI) + Math.sin(seed + side) * .2;
    const dir = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const across = new THREE.Vector3().crossVectors(dir, up).normalize();
    const samples = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const p = dir.clone().multiplyScalar(size * 1.15 * t).addScaledVector(up, ribbonWidth * .3 * (1 - t) + .002 + .006 * Math.sin(t * Math.PI));
      samples.push({ p, w: across.clone().applyAxisAngle(dir, .2 * Math.sin(t * 5 + side)), scale: t > .88 ? 1 - (t - .88) * 3 : 1 });
    }
    parts.push(stripGeometry(samples, ribbonWidth));
  }
  const knot = new RoundedBoxGeometry(ribbonWidth * 1.25, ribbonWidth * .8, ribbonWidth * 1.1, 2, ribbonWidth * .3);
  knot.translate(0, ribbonWidth * .4, 0);
  parts.push(knot);
  return parts;
}

function mergeParts(parts) {
  // Fusion simple de géométries indexées (positions, normales, UV).
  const positions = [], normals = [], uvs = [], indices = [];
  let offset = 0;
  for (const g of parts) {
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      positions.push(p.getX(i), p.getY(i), p.getZ(i));
      normals.push(n.getX(i), n.getY(i), n.getZ(i));
      uvs.push(uv.getX(i), uv.getY(i));
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) indices.push(g.index.getX(i) + offset);
    else for (let i = 0; i < p.count; i++) indices.push(i + offset);
    offset += p.count;
    g.dispose();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

// Papiers cadeaux et rubans assortis : papier légèrement glacé (vernis fin), dorures métalliques,
// rubans de satin à reflets anisotropes (le fil du satin étire le reflet le long du ruban).
const PAPERS = [
  { color: [.42, .035, .04], accent: [.86, .66, .32], pattern: 'stars', foil: true, seed: 41, ribbon: 'gold' },
  { color: [.045, .18, .11], accent: [.9, .86, .76], pattern: 'stripes', seed: 42, ribbon: 'red' },
  { color: [.6, .46, .3], accent: [.52, .07, .06], pattern: 'dots', seed: 43, ribbon: 'cream' },
  { color: [.06, .09, .22], accent: [.82, .84, .9], pattern: 'flakes', foil: true, seed: 44, ribbon: 'silver' }
];
const RIBBONS = {
  gold: { color: 0xc9994c, metalness: .65, roughness: .3, sheenColor: 0xffe2a8 },
  red: { color: 0x8e1418, metalness: 0, roughness: .36, sheenColor: 0xff9a8a },
  cream: { color: 0xe9dcc2, metalness: 0, roughness: .4, sheenColor: 0xfff6e6 },
  silver: { color: 0xc8ccd2, metalness: .7, roughness: .28, sheenColor: 0xffffff }
};

export function createGifts(textures, layout) {
  const gifts = new THREE.Group();
  const papers = PAPERS.map(({ ribbon, ...options }) => {
    // Un paquet mesure moins d'un mètre : 512 px donnent déjà un texel par millimètre.
    const set = textures.pbr('paper', { ...options, size: Math.min(512, textures.size || 512) });
    return new THREE.MeshPhysicalMaterial({ ...set, metalnessMap: set.roughnessMap, roughness: 1, metalness: 1,
      clearcoat: .18, clearcoatRoughness: .45 });
  });
  const ribbons = Object.fromEntries(Object.entries(RIBBONS).map(([id, r]) => [id, new THREE.MeshPhysicalMaterial({
    color: r.color, metalness: r.metalness, roughness: r.roughness, sheen: .7, sheenColor: r.sheenColor, sheenRoughness: .35,
    anisotropy: .6, side: THREE.DoubleSide
  })]));
  // Velours : reflet en bordure (sheen étroit) caractéristique du poil couché, cœur des plis plus sombre.
  const felt = new THREE.MeshPhysicalMaterial({ ...textures.pbr('fabric', { tone: [.42, .07, .08], seed: 47 }, [4, 4]),
    roughness: 1, sheen: 1, sheenRoughness: .32, sheenColor: 0xd87c78, side: THREE.DoubleSide });
  const cord = new THREE.MeshPhysicalMaterial({ color: 0xd8c39a, roughness: .8, sheen: .6, sheenColor: 0xfff0d0 });
  const pouch = pouchGeometry();
  const hat = new THREE.CylinderGeometry(1, 1, 1, 64, 1);
  const sleeve = new THREE.CylinderGeometry(1, 1, 1, 64, 1, true);
  const tieRing = new THREE.TorusGeometry(1, .06, 8, 48);
  const boxes = [];
  const addBox = ([x, z, w, h, d, rotation, paper], i) => {
    const style = PAPERS[paper % PAPERS.length], ribbon = ribbons[style.ribbon];
    const paperMaterial = papers[paper % papers.length];
    const box = new THREE.Group();
    const parcel = new THREE.Group(); parcel.name = 'parcel'; box.add(parcel);
    // Paquet : arêtes arrondies d'un papier plié (quelques millimètres), jamais vives.
    const body = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(.012, h * .05)), paperMaterial);
    body.position.y = h / 2;
    parcel.add(body);
    const rw = Math.min(.05, Math.min(w, d) * .11), thick = .0025;
    const band = (bw, bd) => {
      const m = new THREE.Mesh(new RoundedBoxGeometry(bw, h + thick * 2, bd, 2, Math.min(.01, h * .04)), ribbon);
      m.position.y = h / 2; parcel.add(m);
    };
    band(rw, d + thick * 2); band(w + thick * 2, rw);
    const bowSize = Math.min(w, d) * .36;
    const bow = new THREE.Mesh(mergeParts(bowGeometry(bowSize, rw, { seed: i })), ribbon);
    bow.position.y = h + thick; bow.rotation.y = .4 + i * .9;
    parcel.add(bow);
    // Boîte à chapeau : corps, couvercle débordant d'un autre papier, ruban et nœud.
    const hatbox = new THREE.Group(); hatbox.name = 'hatbox';
    const cylinder = new THREE.Mesh(hat, papers[(paper + 1) % papers.length]);
    cylinder.scale.set(w * .5, h * .9, d * .5); cylinder.position.y = h * .45; hatbox.add(cylinder);
    const lid = new THREE.Mesh(hat, paperMaterial);
    lid.scale.set(w * .52, h * .16, d * .52); lid.position.y = h * .9; hatbox.add(lid);
    const lidBand = new THREE.Mesh(sleeve, ribbon);
    lidBand.scale.set(w * .523, h * .1, d * .523); lidBand.position.y = h * .9; hatbox.add(lidBand);
    const hatBow = new THREE.Mesh(bow.geometry, ribbon);
    hatBow.position.y = h * .98 + thick; hatBow.rotation.y = 1.1 + i; hatBow.scale.setScalar(.8); hatbox.add(hatBow);
    // Sachet de feutre froncé, fermé par une cordelette nouée.
    const bag = new THREE.Group(); bag.name = 'pouch';
    const sack = new THREE.Mesh(pouch, felt); sack.scale.set(w * .46, h * 1.5, d * .46); bag.add(sack);
    const tie = new THREE.Mesh(tieRing, cord); tie.rotation.x = Math.PI / 2;
    tie.scale.set(w * .17, d * .17, w * .17); tie.position.y = h * 1.24; bag.add(tie);
    const tieBow = new THREE.Mesh(bow.geometry, cord);
    tieBow.position.set(0, h * 1.24, d * .17); tieBow.rotation.set(Math.PI / 2, 0, 0); tieBow.scale.setScalar(.35);
    bag.add(tieBow);
    box.add(hatbox, bag);
    box.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    // Variation discrète : aucun paquet n'est posé parfaitement d'équerre.
    box.position.set(x, 0, z); box.rotation.y = rotation + Math.sin(i * 12.7) * .04;
    box.userData.size = [w, h, d];
    gifts.add(box); boxes.push(box);
  };
  layout.forEach(addBox);

  // Paquets supplémentaires (giftModel.count au-delà de la disposition) : posés en éventail
  // vers l'extérieur de la pile, un peu plus petits ; construits à la demande.
  const centroid = layout.reduce(([cx, cz], [x, z]) => [cx + x / layout.length, cz + z / layout.length], [0, 0]);
  const extraEntry = j => {
    const [x, z, w, h, d, rotation, paper] = layout[j % layout.length], ring = Math.floor(j / layout.length);
    let dx = x - centroid[0], dz = z - centroid[1];
    const r = Math.hypot(dx, dz) || 1;
    const turn = (j % 2 ? .55 : -.55) * (1 + ring * .3), c = Math.cos(turn), s = Math.sin(turn);
    [dx, dz] = [(dx * c - dz * s) / r, (dx * s + dz * c) / r];
    const k = .72 - .08 * (j % 3), reach = .5 + .4 * ring + Math.max(w, d) * .5;
    return [x + dx * reach, z + dz * reach, w * k, h * (k + .08), d * k, rotation + 1.3 + j, paper + j + 1];
  };
  // Neige poudrée (giftModel.snowDusted) : fine couche posée sur le dessus de chaque variante.
  const snowMaterial = new THREE.MeshStandardMaterial({ color: 0xf2f6fb, roughness: .92 });
  const snowCap = new THREE.CylinderGeometry(1, 1, 1, 32, 1);
  const addSnow = box => {
    if (box.userData.snow) return;
    const [w, h, d] = box.userData.size;
    const caps = [];
    const cap = (variant, sx, sz, y, round) => {
      const m = round ? new THREE.Mesh(snowCap, snowMaterial) : new THREE.Mesh(new RoundedBoxGeometry(sx, .014, sz, 2, .006), snowMaterial);
      if (round) m.scale.set(sx / 2, .014, sz / 2);
      m.position.y = y + .007; m.castShadow = false; m.receiveShadow = true;
      box.children.find(child => child.name === variant).add(m); caps.push(m);
    };
    cap('parcel', w * .94, d * .94, h + .003, false);
    cap('hatbox', w * 1.0, d * 1.0, h * .98, true);
    cap('pouch', w * .5, d * .5, h * 1.3, true);
    box.userData.snow = caps;
  };
  let applied = '';
  // Modèle d'emballage : id (personnalisé ou intégré) et paramètres du modèle choisi
  // (decorParams ; neutres : compte 0 = disposition d'origine, taille 1, teintes blanches, sans neige).
  gifts.setModel = (id, params = decorParams({ giftModel: id }, 'giftModel')) => {
    const base = decorBase('giftModel', id);
    const { count = 0, scale = 1, paperTint = '#ffffff', ribbonTint = '#ffffff', snowDusted = false } = params ?? {};
    const total = count > 0 ? count : layout.length;
    const key = `${base}|${total}|${scale}|${paperTint}|${ribbonTint}|${snowDusted}`;
    if (key === applied) return;
    applied = key;
    while (boxes.length < total) addBox(extraEntry(boxes.length - layout.length), boxes.length);
    if (snowDusted) boxes.slice(0, total).forEach(addSnow);
    for (const m of [...papers, felt]) tintMaterial(m, paperTint);
    for (const m of [...Object.values(ribbons), cord]) tintMaterial(m, ribbonTint);
    boxes.forEach((box, i) => {
      selectVariant(box, base);
      box.visible = i < total;
      box.scale.setScalar(scale);
      for (const capMesh of box.userData.snow ?? []) capMesh.visible = snowDusted;
    });
  };
  gifts.setModel('parcel');
  return gifts;
}
