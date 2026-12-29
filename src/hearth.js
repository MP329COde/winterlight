import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { surfaceDetail, surfaceProfiles } from './surface-detail.js';
import { photoMaterial, PBR } from './pbr-assets.js';
import { buildHearthStones } from './hearth-stones.js';
import { createHearthHood } from './hearth-hood.js';

const masonrySets = new WeakMap();
function masonry(textures) {
  if (!masonrySets.has(textures)) {
    // Face de pierre sans joint : les joints sont de vrais creux entre les moellons (hearth-stones.js).
    const set = textures.pbr('masonry', { block: true });
    if (textures.quality !== 'low') Object.assign(set, surfaceDetail(surfaceProfiles.stone));
    masonrySets.set(textures, set);
  }
  return masonrySets.get(textures);
}

// Ordre des vignettes dans tools/extract_hearths.py.
const finishes = [
  ['granite', 0x82766a, .86], ['brick', 0x996953, .92],
  ['limestone', 0xd5c4a4, .64], ['carved', 0xc3bfb3, .64],
  ['oak', 0xf4e4cc, .62], ['iron', 0x3a3836, .3],
  ['walnut', 0xd9a688, .38], ['marble', 0xdcd6c7, .32],
  // Nouveaux modèles (en fin de tableau : les index existants restent inchangés).
  ['chalet', 0x7d7163, .92], ['georgian', 0xf1eee6, .4],
  ['stove', 0x2a2a2a, .55], ['bakeoven', 0x9a5a3e, .9], ['concrete', 0x6e6b67, .7]
];

export const hearthFinishIds = finishes.map(([id]) => id);

// Maçonneries tirées des photos PBR (src/assets/pbr) : [photo, teinte linéaire multipliée, échelle du motif].
const photoFinishes = {
  brick: ['brick', [1, .93, .88], 1], bakeoven: ['brick', [1.1, .9, .76], 1],
  limestone: ['ashlar', [1.7, 1.45, 1.08], 1], carved: ['ashlar', [1.8, 1.75, 1.62], 1.35],
  chalet: ['drystone', [1, .9, .78], .8]
};

export function createHearthFacing(parent, textures) {
  const finish = new THREE.MeshStandardMaterial();
  // Hotte enduite (hearth-hood.js) : sa teinte suit la finition.
  const hood = createHearthHood(textures), hoodMaterial = hood.material;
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
  // Jambages et tablette : masqués pour le poêle (liste `plain`, voir le setter).
  const plain = [];
  for (const x of [-1.515, 1.515]) plain.push(box(.93, 3.4, 1.15, x, 1.7, -3.1, jamb));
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
  // Suie sous l'arc : l'intrados regarde le feu ; nu, il prenait toute la lueur et la teinte claire
  // du linteau (une « languette » pâle en haut à gauche de l'ouverture). Noir de fumée opaque au fond,
  // qui s'éclaircit vers le bord avant où la pierre reparaît.
  {
    const steps = 24, rows = 4, depth = 1.15, position = [], normal = [], color = [], index = [];
    for (let j = 0; j <= rows; j++) {
      const z = depth * j / rows - .002, front = j / rows;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps, dx = 2.1, dy = 1.6 * (1 - 2 * t), n = Math.hypot(dx, dy);
        position.push(-1.05 + 2.1 * t + dy / n * .004, 1.6 * t * (1 - t) - dx / n * .004, z);
        normal.push(dy / n, -dx / n, 0);
        color.push(.05, .045, .04, Math.min(1, 1.2 - .32 * front * front));
      }
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < steps; i++) {
      const a = j * (steps + 1) + i, b = a + steps + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
    geometry.setIndex(index);
    // Diffusion pure : un matériau standard gardait un reflet pâle au ras du bord de l'arc.
    const soot = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({
      vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    }));
    soot.name = 'hearth-arch-soot';
    soot.receiveShadow = true; soot.castShadow = false;
    arch.add(soot);
  }
  plain.push(box(4.4, .3, .68, 0, 3.55, -2.52, shelf));
  const trim = [];
  for (const x of [-1.515, 1.515]) {
    trim.push(box(1.02, .13, 1.22, x, .2, -3.1, shelf));
    trim.push(box(1.02, .12, 1.22, x, 2.33, -3.1, shelf));
  }
  const cornice = box(4.16,.09,.78,0,3.37,-2.61,shelf);
  // Pièces propres à une silhouette : chaque groupe n'est visible que pour son modèle (voir le setter).
  const styles = { chalet: 'chalet', georgian: 'georgian', stove: 'stove', bakeoven: 'bakeoven', concrete: 'concrete' };
  const styled = { chalet: [], georgian: [], stove: [], bakeoven: [], concrete: [] };
  // Chalet : gros linteau de bois brut sur la pierre (remplace le linteau de pierre, caché pour ce modèle).
  const rawWood = new THREE.MeshStandardMaterial({ ...textures.pbr('planks', { tone: [.46, .3, .18], planks: 3, seed: 9 }, [1.5, 1]), roughness: .85 });
  rawWood.normalScale?.set(1.4, 1.4);
  const beam = new THREE.Mesh(new RoundedBoxGeometry(2.7, .46, 1.32, 2, .07), rawWood);
  beam.position.set(0, 2.78, -3.1); beam.name = 'hearth-beam';
  beam.castShadow = beam.receiveShadow = true;
  parent.add(beam);
  styled.chalet.push(beam);
  // Georgien : entablement mouluré en marbre blanc au-dessus de l'ouverture (trois ressauts).
  styled.georgian.push(box(2.9, .22, 1.3, 0, 3.12, -3.1, shelf), box(3.04, .1, 1.36, 0, 3.27, -3.12, shelf), box(2.6, .08, 1.28, 0, 2.97, -3.08, shelf));
  // Blocs massifs percés d'une ouverture basse (four à pain, foyer béton) : une seule pièce de façade,
  // extrudée sur 0,7 m, dont le trou laisse voir le fond du foyer et la flamme (le feu reste dans le trou).
  const massif = (width, height, hole, style) => {
    const shape = new THREE.Shape();
    shape.moveTo(-width / 2, 0); shape.lineTo(width / 2, 0); shape.lineTo(width / 2, height); shape.lineTo(-width / 2, height); shape.closePath();
    shape.holes.push(hole);
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: .7, bevelEnabled: false, curveSegments: 24 });
    // UV normalisées (0 à 1 dans le sens de chaque face) : part() les remet à l'échelle réelle (0,9 m par motif).
    const uv = geometry.attributes.uv, pos = geometry.attributes.position, nor = geometry.attributes.normal;
    for (let i = 0; i < uv.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (Math.abs(nor.getZ(i)) > .5) uv.setXY(i, (x + width / 2) / width, y / height);
      else if (Math.abs(nor.getX(i)) > .5) uv.setXY(i, z / .7, y / height);
      else uv.setXY(i, (x + width / 2) / width, z / .7);
    }
    // Façade à z = -2,52, comme les autres modèles : la lumière du foyer (z = -2,56) reste derrière elle,
    // sinon elle éclaire la façade de près et fait une tache claire au-dessus de l'ouverture.
    const mesh = part(geometry, 0, 0, -3.22, shelf);
    mesh.name = `hearth-${style}`;
    styled[style].push(mesh);
    return mesh;
  };
  // Four à pain : voûte en plein cintre, bas (le haut du trou est à 1,5 m).
  const ovenHole = new THREE.Path();
  ovenHole.moveTo(-1, .12); ovenHole.lineTo(1, .12); ovenHole.lineTo(1, .9);
  ovenHole.absellipse(0, .9, 1, .6, 0, Math.PI, false); ovenHole.lineTo(-1, .12);
  massif(4.4, 3.4, ovenHole, 'bakeoven');
  // Foyer béton : large (3,4 m) et bas (1,35 m).
  const wideHole = new THREE.Path();
  wideHole.moveTo(-1.7, .12); wideHole.lineTo(1.7, .12); wideHole.lineTo(1.7, 1.35); wideHole.lineTo(-1.7, 1.35); wideHole.lineTo(-1.7, .12);
  massif(4.6, 3.4, wideHole, 'concrete');
  // Suie au-dessus de l'ouverture : voile sombre qui s'estompe vers le haut, sous la tache de lumière du feu.
  const sootData = new Uint8Array(32 * 16 * 4);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 32; x++) {
    const u = (x + .5) / 32 * 2 - 1, v = (y + .5) / 16;
    const k = (y * 32 + x) * 4;
    sootData.set([10, 8, 7, Math.round(255 * Math.exp(-2 * u * u) * Math.pow(1 - v, 1.5) * .9)], k);
  }
  const sootTexture = new THREE.DataTexture(sootData, 32, 16, THREE.RGBAFormat);
  sootTexture.needsUpdate = true;
  const sootVeil = new THREE.Mesh(new THREE.PlaneGeometry(3.6, .9), new THREE.MeshBasicMaterial({
    map: sootTexture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
  }));
  sootVeil.position.set(0, 1.8, -2.5); sootVeil.name = 'hearth-concrete-soot';
  parent.add(sootVeil); styled.concrete.push(sootVeil);
  // Poêle en fonte noire : caisse à fenêtre centrale (x ±0,6 m, y 0,6 à 1,75 m) où la flamme reste visible,
  // pieds et tuyau jusqu'au plafond. La fenêtre est dégagée : la zone de feu n'est pas touchée.
  const castIron = new THREE.MeshStandardMaterial({ color: 0x1e1e1e, roughness: .5, metalness: .35 });
  const stovePart = (geometry, x, y, z) => {
    const mesh = new THREE.Mesh(geometry, castIron);
    mesh.name = 'stove-part'; mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh); styled.stove.push(mesh);
    return mesh;
  };
  stovePart(new RoundedBoxGeometry(1.6, .4, .9, 2, .05), 0, 1.95, -3.0);      // dessus
  stovePart(new RoundedBoxGeometry(1.6, .35, .9, 2, .05), 0, .425, -3.0);    // soubassement
  stovePart(new RoundedBoxGeometry(.2, 1.15, .9, 2, .04), -.7, 1.175, -3.0); // montant gauche
  stovePart(new RoundedBoxGeometry(.2, 1.15, .9, 2, .04), .7, 1.175, -3.0);  // montant droit
  for (const [x, z] of [[-.7, -2.7], [.7, -2.7], [-.7, -3.3], [.7, -3.3]]) stovePart(new THREE.CylinderGeometry(.05, .05, .25, 8), x, .2, z);
  // Porte vitrée : cadre en fonte autour de la fenêtre et poignée en laiton.
  for (const y of [.66, 1.69]) stovePart(new RoundedBoxGeometry(1.2, .09, .05, 2, .02), 0, y, -2.54);
  for (const x of [-.56, .56]) stovePart(new RoundedBoxGeometry(.09, 1.06, .05, 2, .02), x, 1.175, -2.54);
  const brass = new THREE.MeshStandardMaterial({ color: 0xb08d4a, roughness: .32, metalness: .85 });
  const handle = new THREE.Mesh(new THREE.CapsuleGeometry(.024, .22, 4, 10), brass);
  handle.name = 'stove-handle'; handle.position.set(.56, 1.18, -2.47); handle.castShadow = true;
  parent.add(handle); styled.stove.push(handle);
  stovePart(new THREE.CylinderGeometry(.1, .1, 3.25, 12), 0, 3.775, -3.0);   // tuyau jusqu'au plafond
  stovePart(new THREE.CylinderGeometry(.14, .14, .12, 12), 0, 2.21, -3.0);   // collet
  // Étagère-manteau en bois brut derrière le tuyau, à la hauteur du manteau (les bougies et la guirlande la portent),
  // sur deux consoles ; plaque pare-feu en tôle sombre sur le mur, derrière la caisse.
  const mantel = new THREE.Mesh(new RoundedBoxGeometry(3, .3, .45, 2, .03), rawWood);
  mantel.name = 'stove-mantel'; mantel.position.set(0, 3.55, -3.4);
  mantel.castShadow = mantel.receiveShadow = true;
  parent.add(mantel); styled.stove.push(mantel);
  for (const x of [-1.2, 1.2]) stovePart(new RoundedBoxGeometry(.1, .3, .35, 1, .02), x, 3.25, -3.3);
  stovePart(new THREE.BoxGeometry(2.6, 2.7, .04), 0, 1.5, -3.5);
  parent.add(hood);
  // Moellons en relief : une seule pièce par appareil, construite au premier affichage. Elle remplace les
  // jambages et le linteau plats ; sa matière suit la teinte et la rugosité de la finition.
  const reliefs = { granite: { palette: 'granite', lintel: 'arch' }, chalet: { palette: 'chalet', lintel: 'beam' } };
  const stones = Object.fromEntries(Object.keys(reliefs).map(id => {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true }));
    mesh.geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3));
    mesh.name = 'hearth-facing'; mesh.visible = false;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.onBeforeRender = () => follow(mesh);
    parent.add(mesh);
    return [id, mesh];
  }));
  // Certaines passes (occlusion, masques) appellent ce crochet sans matière ordinaire.
  const follow = ({ material }) => {
    if (!material?.isMeshStandardMaterial) return;
    material.color.copy(finish.color); material.roughness = finish.roughness;
  };
  const raise = id => {
    const mesh = stones[id];
    if (!mesh || mesh.userData.built) return;
    mesh.userData.built = true;
    mesh.geometry.dispose();
    mesh.geometry = buildHearthStones({ ...reliefs[id], quality: textures.quality });
    const { map, normalMap, roughnessMap, onBeforeCompile, customProgramCacheKey } = masonry(textures);
    Object.assign(mesh.material, { map, normalMap, roughnessMap });
    // Rugosité propre à chaque pierre : alpha des couleurs de sommets (voir surface-detail.js).
    if (onBeforeCompile) Object.assign(mesh.material, { onBeforeCompile, customProgramCacheKey, defines: { ...mesh.material.defines, WL_STONE_ROUGHNESS: 1 } });
    mesh.material.normalScale.setScalar(.55);
    mesh.material.needsUpdate = true;
  };
  const surfaces = new Map();
  let current;
  // Textures d'une finition : générées une fois, puis gardées (`surfaces`).
  const surfaceFor = id => {
    if (!surfaces.has(id)) surfaces.set(id, buildSurface(id));
    return surfaces.get(id);
  };
  const buildSurface = id => {
    const index = finishes.findIndex(([key]) => key === id);
    // uv des façades : un motif pour 0,9 m (voir setFinish) ; les photos gardent leur taille réelle par `repeat`.
    if (photoFinishes[id]) {
      const [name, tint, zoom] = photoFinishes[id];
      const { map, normalMap, roughnessMap } = photoMaterial({ textures }, name);
      for (const texture of [map, normalMap, roughnessMap]) texture?.repeat.setScalar(.9 / (PBR[name].size * zoom));
      return { map, normalMap, roughnessMap, tint, relief: 1 };
    }
    // Fonte du poêle : métal sombre uni, seul le grain de coulée accroche la lumière.
    if (id === 'stove') return { map: null, normalMap: textures.pbr('plaster').normalMap, roughnessMap: null, tint: [.045, .042, .04], relief: .25 };
    // « Marbre et fonte » : marbre noir à veines claires autour du foyer.
    if (id === 'iron') return { ...textures.pbr('marble', { ground: [.11, .105, .105], vein: [.62, .58, .52], seed: 75, joints: false }), tint: [1, 1, 1], relief: .2 };
    // Béton ciré : nuages de ton et grain fin au lieu d'un aplat.
    if (id === 'concrete') return { ...textures.pbr('concrete'), tint: [.42, .41, .39], relief: .3 };
    // Marbre veiné : dalles de 45 cm.
    if (id === 'marble') return { ...textures.pbr('marble', { joints: false }), tint: [.86, .83, .76], relief: .2 };
    if (id === 'granite') return masonry(textures);
    const wooden = ['oak', 'walnut'].includes(id);
    return textures.pbr(wooden ? 'panel' : 'plaster',
      // Chêne blond : grands caissons (≈ 1,15 m) à cadres moulurés. Noyer brun chaud et sombre, plus ouvragé :
      // petits caissons serrés (≈ 0,6 m), cadres larges, sous un arc chantourné.
      id === 'oak' ? { seed: index + 70, tone: [.74, .56, .36] }
        : id === 'walnut' ? { seed: index + 70, stile: .17, rail: .17, tone: [.46, .3, .19] } : { seed: index + 70 });
  };
  const setFinish = id => {
    if (id === current || id === 'none') return;
    const index = finishes.findIndex(([key]) => key === id);
    const [, color, roughness] = finishes[index];
    const wooden = ['oak', 'walnut'].includes(id);
    const surface = surfaceFor(id);
    finish.map = surface.map;
    finish.normalMap = surface.normalMap;
    finish.roughnessMap = surface.roughnessMap;
    // Même détail de surface que les autres maçonneries : programme partagé, pas de compilation en plus.
    if (surface.onBeforeCompile) { finish.onBeforeCompile = surface.onBeforeCompile; finish.customProgramCacheKey = surface.customProgramCacheKey; }
    else { delete finish.onBeforeCompile; delete finish.customProgramCacheKey; }
    // Granit : la texture et les moellons portent déjà les teintes ; la finition reste presque neutre.
    finish.color.setHex(id === 'granite' ? 0xe6e2dc : color);
    // Teinte du bois portée par `tone` (texture neutre partagée) : multipliée à la finition.
    if (surface.color) finish.color.multiply(surface.color);
    if (surface.tint) finish.color.setRGB(...surface.tint);
    finish.metalness = 0;
    finish.normalScale.setScalar(surface.relief ?? (id === 'granite' ? .85 : id === 'oak' ? .7 : id === 'walnut' ? .75 : .22));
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
    // Silhouettes propres aux nouveaux modèles : `style` décide quelles pièces de façade apparaissent.
    const style = styles[id] ?? 'classic';
    hood.visible = index < 2 && style !== 'stove';
    // plain = [jambage gauche, jambage droit, tablette] : le poêle cache les jambages ; la tablette reste
    // (la guirlande et les bougies la portent, le tuyau passe derrière elle).
    plain.forEach((mesh, i) => { mesh.visible = i === 2 || !['stove', 'bakeoven', 'concrete'].includes(style); });
    // Fond et retours du foyer maçonné (fireplace-scene) : cachés pour le poêle, qui a sa propre caisse.
    // Les parois latérales affleurent la façade des blocs percés (fentes sombres) : cachées aussi.
    for (const child of parent.children) if (child.name.startsWith('firebox-')) child.visible = style !== 'stove' && !(child.name.startsWith('firebox-side') && ['bakeoven', 'concrete'].includes(style));
    // Le noyer ouvragé reçoit l'arc chantourné ; le chêne garde le linteau droit des caissons.
    arch.visible = ['granite', 'brick', 'limestone', 'iron', 'walnut'].includes(id);
    flat.visible = !arch.visible && !['chalet', 'stove', 'bakeoven', 'concrete'].includes(style);
    cornice.visible = index >= 2 && !['stove', 'bakeoven', 'concrete'].includes(style);
    hoodMaterial.color.setHex(color);
    finish.roughness = roughness;
    raise(id);
    for (const [key, mesh] of Object.entries(stones)) mesh.visible = key === id;
    if (stones[id]) { arch.visible = arch.visible && id === 'granite'; flat.visible = false; }
    trim.forEach(piece => { piece.visible = index >= 2 && !stones[id] && !['stove', 'bakeoven', 'concrete'].includes(style); });
    for (const [name, group] of Object.entries(styled)) group.forEach(mesh => { mesh.visible = name === style; });
    current = id;
  };
  // Préparation sans effet visuel : les textures d'une finition sont générées avant son choix.
  setFinish.prepare = id => { if (finishes.some(([key]) => key === id)) { surfaceFor(id); raise(id); } };
  return setFinish;
}
