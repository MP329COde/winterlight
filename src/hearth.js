import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// Ordre des vignettes dans tools/extract_hearths.py.
const finishes = [
  ['granite', 0x82766a, .86], ['brick', 0x996953, .92],
  ['limestone', 0xd5c4a4, .64], ['carved', 0xc3bfb3, .64],
  ['oak', 0x785034, .48], ['iron', 0xc9c6bc, .36],
  ['walnut', 0x664630, .44], ['marble', 0xdcd6c7, .32]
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
    pieces.push({ uv: geometry.attributes.uv, local: geometry.attributes.uv.array.slice(), region });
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
  for (let i=0; i<archUv.count; i++) archUv.setXY(i, (pos.getX(i)+1.05)/2.1, pos.getY(i)/1.2);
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
  const joints = new THREE.Group();
  joints.name = 'masonry-joints';
  parent.add(joints);
  const mortar = new THREE.MeshStandardMaterial({ color: 0x36302a, roughness: 1 });
  const seam = new THREE.BoxGeometry(.93, .018, .009);
  for (const x of [-1.515, 1.515]) {
    for (let row = 1; row < 13; row++) {
      const y = row * 3.4 / 13;
      const horizontal = new THREE.Mesh(seam, mortar);
      horizontal.position.set(x, y, -2.52); joints.add(horizontal);
      const vertical = new THREE.Mesh(new THREE.BoxGeometry(.015, 3.4 / 13, .011), mortar);
      vertical.position.set(x + (row % 2 ? .18 : -.19), y - 3.4 / 26, -2.518); joints.add(vertical);
    }
  }
  const surfaces = new Map();
  let current;
  return id => {
    if (id === current || id === 'none') return;
    const index = finishes.findIndex(([key]) => key === id);
    const [, color, roughness] = finishes[index];
    const wooden = ['oak', 'walnut'].includes(id);
    if (!surfaces.has(id)) surfaces.set(id, textures.pbr(wooden ? 'planks' : 'stone',
      wooden ? { planks: 3, seed: index + 70 } : { cells: index < 2 ? 7 : 3, seed: index + 70 }));
    const surface = surfaces.get(id);
    finish.map = surface.map;
    finish.normalMap = surface.normalMap;
    finish.roughnessMap = surface.roughnessMap;
    finish.color.setHex(color);
    finish.metalness = id === 'iron' ? .75 : 0;
    finish.normalScale.setScalar(index < 2 ? .7 : .22);
    finish.needsUpdate = true;
    for (const { uv, local } of pieces) {
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, local[i*2] * (wooden ? .7 : 2), local[i*2+1] * 3);
      }
      uv.needsUpdate = true;
    }
    hood.visible = index < 2;
    arch.visible = ['granite', 'brick', 'limestone', 'iron'].includes(id);
    flat.visible = !arch.visible;
    cornice.visible = index >= 2;
    hoodMaterial.color.setHex(color);
    finish.roughness = roughness;
    joints.visible = index < 2;
    trim.forEach(piece => { piece.visible = index >= 2; });
    current = id;
  };
}
