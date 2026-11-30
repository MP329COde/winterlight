import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { buildPbr, wrapPbr, tileNoise, fbm } from './textures.js';
import { surfaceDetail, surfaceProfiles } from './surface-detail.js';

// Moellons de granit assisés (une tuile = 0,9 m) : assises de hauteurs inégales (12 à 26 cm),
// pierres de longueurs variées aux contours irréguliers et coins arrondis, teintes propres à chaque
// pierre (gris, beige, rouille), grain de granit (mica sombre, feldspath clair), arêtes usées et
// écornées ; joints de mortier de chaux clair, sableux, en retrait. Pixels mis en cache par taille.
const masonryCache = new Map();
function masonryPixels(size, seed = 91) {
  if (masonryCache.has(size)) return masonryCache.get(size);
  const tile = .9, hash = (a, b, c = 0) => {
    let h = Math.imul(a + 1, 374761393) ^ Math.imul(b + 7, 668265263) ^ Math.imul(seed + c, 2147483647);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  // Assises : hauteurs aléatoires renormalisées pour fermer la tuile.
  const heights = [];
  let total = 0;
  while (total < tile - .14) { const h = .16 + .2 * hash(heights.length, 3); heights.push(h); total += h; }
  const rows = heights.map(h => h / total), starts = [];
  rows.reduce((acc, h) => (starts.push(acc), acc + h), 0);
  // Pierres de chaque assise : longueurs 18 à 50 cm, décalage propre à l'assise.
  const courses = rows.map((h, r) => {
    const cuts = []; let x = 0;
    while (x < tile - .2) { const w = .24 + .4 * hash(r, cuts.length, 5); cuts.push(w); x += w; }
    const widths = cuts.map(w => w / x), begins = [];
    widths.reduce((acc, w) => (begins.push(acc), acc + w), 0);
    return { widths, begins, offset: hash(r, 99, 7) };
  });
  const data = buildPbr(size, (u, v) => {
    // Contours irréguliers : léger gauchissement du repère.
    const wu = (fbm(u * 7, v * 7, [7, 7], 3, seed + 1) - .5) * .035, wv = (fbm(u * 7 + 4, v * 7, [7, 7], 3, seed + 2) - .5) * .03;
    const uu = u + wu, vv = ((v + wv) % 1 + 1) % 1;
    let r = rows.length - 1;
    for (let i = 0; i < rows.length; i++) if (vv < starts[i] + rows[i]) { r = i; break; }
    const course = courses[r], x = ((uu + course.offset) % 1 + 1) % 1;
    let c = course.widths.length - 1;
    for (let i = 0; i < course.widths.length; i++) if (x < course.begins[i] + course.widths[i]) { c = i; break; }
    // Position dans la pierre (mètres, depuis son centre) et demi-dimensions.
    const hw = course.widths[c] * tile / 2, hh = rows[r] * tile / 2;
    const lx = (x - course.begins[c]) * tile - hw, ly = (vv - starts[r]) * tile - hh;
    const id = hash(r * 31 + c, 11, 13), id2 = hash(r * 31 + c, 17, 19);
    // Joint d'épaisseur variable (6 à 14 mm), coins arrondis (2 à 6 cm) : distance signée au bord.
    const gap = .006 + .006 * id2 + .003 * tileNoise(u * 60, v * 60, [60, 60], seed + 3);
    const radius = .025 + .06 * id;
    const qx = Math.abs(lx) - (hw - gap - radius), qy = Math.abs(ly) - (hh - gap - radius);
    const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
    const inside = -outside;
    const stone = Math.min(1, Math.max(0, inside / .003 + .5));
    const n = fbm(u * 7, v * 7, [7, 7], 4, seed + 4);
    const detail = fbm(u * 40, v * 40, [40, 40], 4, seed + 5);
    const grain = tileNoise(u * 420, v * 420, [420, 420], seed + 6);
    const sand = tileNoise(u * 260, v * 260, [260, 260], seed + 8);
    // Arêtes usées : bord arrondi sur 2–4 cm, éclats là où le bruit le veut.
    const wear = Math.min(1, Math.max(0, inside / (.02 + .02 * id2)));
    const chipNoise = tileNoise(u * 34, v * 34, [34, 34], seed + 9);
    const chip = (chipNoise > .62 ? 1 : 0) * (1 - Math.min(1, inside / .025));
    // Face de la pierre légèrement inclinée et bosselée (taille au têtu).
    const tilt = (lx * (id - .5) + ly * (id2 - .5)) * 1.2;
    const height = stone * (Math.pow(wear, .6) * .45 + tilt + detail * .2 - chip * .25) + (1 - stone) * (-.1 + sand * .05);
    // Teintes : gris froid, beige, brun rouille ; valeur propre à chaque pierre.
    const hue = id2 < .4 ? [.55, .55, .55] : id2 < .65 ? [.58, .55, .5] : id2 < .88 ? [.47, .46, .46] : [.56, .47, .39];
    const value = .62 + .6 * id + .18 * (n - .5);
    const flecks = grain < .22 ? .55 : grain > .82 ? 1.22 : 1;
    const worn = 1 + .12 * (1 - wear) + .1 * chip;
    const stoneColor = hue.map(k => k * value * (.88 + .18 * detail) * flecks * worn);
    const mortarColor = [.74, .7, .62].map(k => k * (.8 + .3 * sand) * (.82 + .25 * n));
    const color = stoneColor.map((k, i) => mortarColor[i] + (k - mortarColor[i]) * stone);
    const rough = stone ? .62 + .2 * detail + .1 * (1 - wear) : .95;
    return [...color, height, stone * rough + (1 - stone) * .95];
  }, { normalStrength: 2.2 });
  masonryCache.set(size, data);
  return data;
}
const masonrySets = new WeakMap();
function masonry(textures) {
  if (!masonrySets.has(textures)) {
    const set = wrapPbr(masonryPixels(Math.min(1024, Math.max(256, textures.size || 512))));
    Object.values(set).forEach(texture => textures.track?.(texture));
    if (textures.quality !== 'low') Object.assign(set, surfaceDetail(surfaceProfiles.stone));
    masonrySets.set(textures, set);
  }
  return masonrySets.get(textures);
}

// Ordre des vignettes dans tools/extract_hearths.py.
const finishes = [
  ['granite', 0x82766a, .86], ['brick', 0x996953, .92],
  ['limestone', 0xd5c4a4, .64], ['carved', 0xc3bfb3, .64],
  ['oak', 0xf4e4cc, .62], ['iron', 0xc9c6bc, .36],
  ['walnut', 0xd9a688, .38], ['marble', 0xdcd6c7, .32]
];

export function createHearthFacing(parent, textures) {
  const finish = new THREE.MeshStandardMaterial();
  const hoodMaterial = new THREE.MeshStandardMaterial({ ...textures.pbr('plaster'), roughness: 1 });
  const pieces = [];
  function part(geometry, x, y, z, region) {
    const mesh = new THREE.Mesh(geometry, finish);
    mesh.name = 'hearth-facing';
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    // Dimensions réelles de chaque face (selon sa normale) : la maçonnerie garde la même échelle partout.
    geometry.computeBoundingBox();
    const size = geometry.boundingBox.getSize(new THREE.Vector3());
    const normals = geometry.attributes.normal, extents = new Float32Array(normals.count * 2), flat = new Uint8Array(normals.count);
    for (let i = 0; i < normals.count; i++) {
      const nx = Math.abs(normals.getX(i)), ny = Math.abs(normals.getY(i)), nz = Math.abs(normals.getZ(i));
      const [w, h] = geometry.userData.planar ? [size.x, size.y] : nx >= ny && nx >= nz ? [size.z, size.y] : ny >= nz ? [size.x, size.z] : [size.x, size.y];
      extents[i * 2] = w; extents[i * 2 + 1] = h;
      flat[i] = !geometry.userData.planar && ny > nx && ny > nz ? 1 : 0;
    }
    pieces.push({ uv: geometry.attributes.uv, local: geometry.attributes.uv.array.slice(), extents, flat, region });
    return mesh;
  }
  const box = (w,h,d,x,y,z,region) => part(new RoundedBoxGeometry(w,h,d,3,Math.min(.025,h/5)), x,y,z,region);
  const jamb = [2, 2, 60, 252], lintel = [67, 3, 186, 186], shelf = [67, 195, 186, 58];
  for (const x of [-1.515, 1.515]) box(.93, 3.4, 1.15, x, 1.7, -3.1, jamb);
  const flat = box(2.1, 1, 1.15, 0, 2.9, -3.1, lintel);
  const opening = new THREE.Shape();
  opening.moveTo(-1.05, 0); opening.quadraticCurveTo(0, .8, 1.05, 0);
  opening.lineTo(1.05, 1.2); opening.lineTo(-1.05, 1.2); opening.closePath();
  const archGeometry = new THREE.ExtrudeGeometry(opening, { depth: 1.15, bevelEnabled: false, curveSegments: 22 });
  const archUv = archGeometry.attributes.uv, pos = archGeometry.attributes.position;
  const archNormal = archGeometry.attributes.normal;
  // Intrados (faces latérales de l'extrusion) : projeté sur x et la profondeur, sinon la texture s'y étire en stries.
  for (let i=0; i<archUv.count; i++) archUv.setXY(i, (pos.getX(i)+1.05)/2.1, Math.abs(archNormal.getZ(i)) < .5 ? pos.getZ(i)/1.2 : pos.getY(i)/1.2);
  archGeometry.userData.planar = true;
  const arch = part(archGeometry, 0, 2.2, -3.675, lintel);
  box(4.4, .3, .68, 0, 3.55, -2.52, shelf);
  const trim = [];
  for (const x of [-1.515, 1.515]) {
    trim.push(box(1.02, .13, 1.22, x, .2, -3.1, shelf));
    trim.push(box(1.02, .12, 1.22, x, 2.33, -3.1, shelf));
  }
  const cornice = box(4.16,.09,.78,0,3.37,-2.61,shelf);
  const hood = new THREE.Mesh(new THREE.CylinderGeometry(1.48, 2.06, 3.7, 4), hoodMaterial);
  hood.geometry.rotateY(Math.PI / 4);
  hood.scale.z = .33;
  hood.position.set(0, 5.55, -3.44);
  hood.castShadow = hood.receiveShadow = true;
  parent.add(hood);
  const surfaces = new Map();
  let current;
  return id => {
    if (id === current || id === 'none') return;
    const index = finishes.findIndex(([key]) => key === id);
    const [, color, roughness] = finishes[index];
    const wooden = ['oak', 'walnut'].includes(id);
    // Un motif couvre 0,9 m : moellons de granite ≈ 30 × 18 cm, briques ≈ 22 × 6,5 cm, pierre de taille ≈ 45 × 30 cm.
    if (!surfaces.has(id)) surfaces.set(id, id === 'granite' ? masonry(textures) : textures.pbr(wooden ? 'panel' : 'stone',
      // Chêne blond : grands caissons (≈ 1,15 m) à cadres moulurés. Noyer brun chaud et sombre, plus ouvragé :
      // petits caissons serrés (≈ 0,6 m), cadres larges, sous un arc chantourné.
      id === 'oak' ? { seed: index + 70, tone: [.74, .56, .36] }
        : id === 'walnut' ? { seed: index + 70, stile: .17, rail: .17, tone: [.46, .3, .19] } : index === 1 ? { cells: 4, rows: 14, bond: true, seed: index + 70 }
        : { cells: index === 0 ? 3 : 2, rows: index === 0 ? 5 : 3, seed: index + 70 }));
    const surface = surfaces.get(id);
    finish.map = surface.map;
    finish.normalMap = surface.normalMap;
    finish.roughnessMap = surface.roughnessMap;
    // Même détail de surface que les autres maçonneries : programme partagé, pas de compilation en plus.
    if (surface.onBeforeCompile) { finish.onBeforeCompile = surface.onBeforeCompile; finish.customProgramCacheKey = surface.customProgramCacheKey; }
    else { delete finish.onBeforeCompile; delete finish.customProgramCacheKey; }
    // Moellons : la texture porte déjà les teintes (pierres et mortier clair) ; la finition ne fait
    // que les assombrir légèrement.
    finish.color.setHex(id === 'granite' ? 0xa6a29d : color);
    // Teinte du bois portée par `tone` (texture neutre partagée) : multipliée à la finition.
    if (surface.color) finish.color.multiply(surface.color);
    finish.metalness = id === 'iron' ? .75 : 0;
    finish.normalScale.setScalar(id === 'granite' ? .85 : index < 2 ? .6 : id === 'oak' ? .7 : id === 'walnut' ? .75 : .22);
    finish.needsUpdate = true;
    for (const { uv, local, extents, flat } of pieces) {
      for (let i = 0; i < uv.count; i++) {
        if (wooden) {
          // Un caisson ≈ 1,15 m (chêne) ou 0,6 m (noyer) dans le sens long de chaque face, fil des montants dans ce sens ;
          // dessus, dessous et faces étroites (socles, corniche, tablette) : une lame continue.
          const w = extents[i*2], h = extents[i*2+1], wide = w > h, long = Math.max(w, h), short = Math.min(w, h);
          const across = wide ? local[i*2+1] : local[i*2], along = wide ? local[i*2] : local[i*2+1];
          if (flat[i] || short < .4) uv.setXY(i, .012 + across * Math.min(.1, short * .3), along * long);
          else uv.setXY(i, across, along * Math.max(1, Math.round(long / (id === 'oak' ? 1.15 : .6))));
        } else uv.setXY(i, local[i*2] * extents[i*2] / .9, local[i*2+1] * extents[i*2+1] / .9);
      }
      uv.needsUpdate = true;
    }
    hood.visible = index < 2;
    // Le noyer ouvragé reçoit l'arc chantourné ; le chêne garde le linteau droit des caissons.
    arch.visible = ['granite', 'brick', 'limestone', 'iron', 'walnut'].includes(id);
    flat.visible = !arch.visible;
    cornice.visible = index >= 2;
    hoodMaterial.color.setHex(color);
    finish.roughness = roughness;
    trim.forEach(piece => { piece.visible = index >= 2; });
    current = id;
  };
}
