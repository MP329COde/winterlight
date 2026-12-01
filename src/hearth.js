import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { surfaceDetail, surfaceProfiles } from './surface-detail.js';

const masonrySets = new WeakMap();
function masonry(textures) {
  if (!masonrySets.has(textures)) {
    // Moellons de granit : générateur « masonry » de textures.js (cache commun, worker possible).
    const set = textures.pbr('masonry');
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
  // Enduit à la chaux répété à l'échelle réelle (environ 0,8 m par motif). Pas de couleurs de sommets :
  // elles noircissaient le jardin d'hiver (photo-2).
  const hoodMaterial = new THREE.MeshStandardMaterial({ ...textures.pbr('plaster', {}, [5, 4]), roughness: 1 });
  hoodMaterial.normalScale?.set(2.4, 2.4); // traces de taloche lisibles à la lumière rasante des bougies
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
    const soot = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
      vertexColors: true, transparent: true, roughness: 1, side: THREE.DoubleSide, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
    }));
    soot.name = 'hearth-arch-soot';
    soot.receiveShadow = true; soot.castShadow = false;
    arch.add(soot);
  }
  box(4.4, .3, .68, 0, 3.55, -2.52, shelf);
  const trim = [];
  for (const x of [-1.515, 1.515]) {
    trim.push(box(1.02, .13, 1.22, x, .2, -3.1, shelf));
    trim.push(box(1.02, .12, 1.22, x, 2.33, -3.1, shelf));
  }
  const cornice = box(4.16,.09,.78,0,3.37,-2.61,shelf);
  const hoodGeometry = new THREE.CylinderGeometry(1.48, 2.06, 3.7, 4, 12);
  hoodGeometry.rotateY(Math.PI / 4);
  const hood = new THREE.Mesh(hoodGeometry, hoodMaterial);
  hood.scale.z = .33;
  hood.position.set(0, 5.55, -3.44);
  hood.name = 'hearth-hood';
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
