// Ce qui est posé sur le sol suit le terrain sculpté. Le souple et plat (tapis, ombres de contact) l'épouse
// point par point ; les meubles, arbres et objets montent d'un bloc ; l'architecture ne bouge pas.
import * as THREE from 'three';

const FIXED = /^(scene-overlay|hearth|chimney|wall|log-|window|sill|ceiling|door|stairs|baseboard|wainscot|chair-rail|reflection|glass|sky|haze|clouds|aurora|mountain|falling-snow|air-dust|fire-)/;
// Groupes qui rassemblent des objets indépendants : on regarde chacun d'eux.
const CONTAINERS = new Set(['', 'seating', 'gifts', 'rug']);
const FLAT = .12, EDGE = .25, MAX_TRIANGLES = 40000, UNIT = 8;

// Découpe les triangles jusqu'à des arêtes assez courtes pour plier la surface.
export function subdivide(source, scale, edge = EDGE, max = MAX_TRIANGLES) {
  const flat = source.index ? source.toNonIndexed() : source.clone();
  const names = Object.keys(flat.attributes), out = Object.fromEntries(names.map(name => [name, []]));
  const read = i => names.map(name => {
    const attribute = flat.attributes[name];
    return Array.from({ length: attribute.itemSize }, (_, k) => attribute.getComponent(i, k));
  });
  const at = names.indexOf('position');
  const length = (a, b) => Math.hypot((a[at][0] - b[at][0]) * scale.x, (a[at][1] - b[at][1]) * scale.y, (a[at][2] - b[at][2]) * scale.z);
  const middle = (a, b) => a.map((values, n) => values.map((v, k) => (v + b[n][k]) / 2));
  let triangles = flat.attributes.position.count / 3;
  const groups = flat.groups.length ? flat.groups : [{ start: 0, count: flat.attributes.position.count, materialIndex: 0 }];
  const ranges = [];
  for (const group of groups) {
    const start = out.position.length / flat.attributes.position.itemSize;
    const queue = [];
    for (let i = group.start; i + 2 < group.start + group.count; i += 3) queue.push([read(i), read(i + 1), read(i + 2)]);
    while (queue.length) {
      const [a, b, c] = queue.pop(), sides = [length(a, b), length(b, c), length(c, a)], longest = Math.max(...sides);
      if (longest > edge && triangles < max) {
        // Le plus long côté est coupé en deux : pas d'éclats effilés.
        const [p, q, r] = sides[0] === longest ? [a, b, c] : sides[1] === longest ? [b, c, a] : [c, a, b], m = middle(p, q);
        queue.push([p, m, r], [m, q, r]);
        triangles++;
      } else for (const vertex of [a, b, c]) names.forEach((name, n) => out[name].push(...vertex[n]));
    }
    ranges.push([start, out.position.length / 3 - start, group.materialIndex]);
  }
  const geometry = new THREE.BufferGeometry();
  for (const name of names) geometry.setAttribute(name, new THREE.Float32BufferAttribute(out[name], flat.attributes[name].itemSize));
  if (source.groups.length) for (const range of ranges) geometry.addGroup(...range);
  flat.dispose();
  return geometry;
}

// lift(x, z) : dénivelé ajouté au sol ; base(x, z, dehors) : hauteur d'origine du sol, null hors du sol.
// Renvoie la fonction qui remet tout à sa place.
export function followGround(scene, { lift, base, isGround }) {
  const undo = [], soft = [], units = [], herds = [];
  const box = new THREE.Box3(), solid = new THREE.Box3(), size = new THREE.Vector3(), point = new THREE.Vector3(), matrix = new THREE.Matrix4();

  const isFlat = mesh => {
    if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh) return false;
    box.setFromObject(mesh);
    if (box.isEmpty()) return false;
    box.getSize(size); box.getCenter(point);
    const floor = base(point.x, point.z);
    return floor !== null && size.y <= FLAT && Math.max(size.x, size.z) >= .2 && box.min.y - floor > -.15 && box.min.y - floor < .15;
  };
  // Emprise sans les surfaces plates : une ombre sous un canapé ne l'agrandit pas.
  const solidBox = object => {
    solid.makeEmpty();
    object.traverse(node => { if (node.isMesh && !isFlat(node)) solid.expandByObject(node); });
    return solid;
  };

  function visit(object, parentName, carried) {
    if (FIXED.test(object.name) || isGround(object) || object.isLight || object.isPoints || object.isSprite || object.isCamera) return;
    if (isFlat(object)) { soft.push(object); return; }
    if (object.isInstancedMesh) { if (!carried) herds.push([object, parentName === 'gifts' || parentName === 'rug']); return; }
    let moves = carried;
    if (!moves) {
      const bounds = solidBox(object);
      // Un petit groupe sans nom est un objet composé ; un grand rassemble des objets.
      const whole = object.isMesh || !CONTAINERS.has(object.name) || (!object.name && !bounds.isEmpty() && Math.max(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z) <= 3.5);
      if (whole && !bounds.isEmpty()) {
        bounds.getSize(size); bounds.getCenter(point);
        const floor = base(point.x, point.z), bottom = bounds.min.y - (floor ?? 0);
        if (floor !== null && Math.max(size.x, size.z) <= UNIT && bottom > -.45 && bottom < .4) { units.push([object, point.x, point.z]); moves = true; }
        // Trop haut ou suspendu : ses parties basses ne se détachent pas de lui.
        else if (!object.isMesh && Math.max(size.x, size.z) <= 3.5) return;
      }
    }
    for (const child of object.children) visit(child, object.name || parentName, moves);
  }
  scene.updateMatrixWorld(true);
  for (const child of scene.children) visit(child, '', false);
  // Positions d'avant tout déplacement : le souple se calcule à partir d'elles.
  const origins = soft.map(mesh => mesh.matrixWorld.clone()), shifts = soft.map(() => 0);
  // Objets ajoutés : déjà montés ou descendus avec leur centre, leur partie souple s'épouse en plus.
  for (const holder of scene.getObjectByName('scene-overlay')?.children ?? []) {
    if (holder.userData.elementType === 'ground' || holder.userData.ownRelief) continue;
    const shift = lift(holder.position.x, holder.position.z);
    holder.traverse(node => {
      if (!node.isMesh || node.isInstancedMesh || node.isSkinnedMesh) return;
      box.setFromObject(node);
      if (box.isEmpty()) return;
      box.getSize(size); box.getCenter(point);
      const floor = base(point.x, point.z), height = box.min.y - shift - (floor ?? 0);
      if (floor === null || size.y > FLAT || Math.max(size.x, size.z) < .2 || height < -.15 || height > .15) return;
      soft.push(node); origins.push(node.matrixWorld.clone()); shifts.push(shift);
    });
  }

  for (const [object, x, z] of units) {
    const dy = lift(x, z);
    if (Math.abs(dy) < .005) continue;
    const saved = object.position.clone();
    const parent = object.parent.getWorldScale(size).y || 1;
    object.position.y += dy / parent;
    undo.push(() => object.position.copy(saved));
  }

  for (const [mesh, indoor] of herds) {
    const saved = mesh.instanceMatrix.array.slice();
    let changed = false;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      point.setFromMatrixPosition(matrix).applyMatrix4(mesh.matrixWorld);
      const floor = base(point.x, point.z, !indoor);
      if (floor === null || point.y - floor > (indoor ? 1.5 : 6)) continue;
      const dy = lift(point.x, point.z);
      if (Math.abs(dy) < .005) continue;
      matrix.elements[13] += dy / (mesh.getWorldScale(size).y || 1);
      mesh.setMatrixAt(i, matrix); changed = true;
    }
    if (!changed) continue;
    mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere();
    undo.push(() => { mesh.instanceMatrix.array.set(saved); mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); });
  }

  scene.updateMatrixWorld(true);
  soft.forEach((mesh, i) => {
    box.setFromObject(mesh);
    let touched = false;
    for (let x = box.min.x; x <= box.max.x + .25 && !touched; x += .25) for (let z = box.min.z; z <= box.max.z + .25 && !touched; z += .25) touched = Math.abs(lift(x, z)) >= .005;
    if (!touched) return;
    const original = mesh.geometry, geometry = subdivide(original, mesh.getWorldScale(size));
    const position = geometry.attributes.position, inverse = matrix.copy(mesh.matrixWorld).invert();
    for (let n = 0; n < position.count; n++) {
      point.fromBufferAttribute(position, n).applyMatrix4(origins[i]);
      point.y += lift(point.x, point.z) - shifts[i];
      point.applyMatrix4(inverse);
      position.setXYZ(n, point.x, point.y, point.z);
    }
    geometry.computeVertexNormals();
    geometry.computeBoundingBox(); geometry.computeBoundingSphere();
    mesh.geometry = geometry;
    undo.push(() => { mesh.geometry = original; geometry.dispose(); });
  });

  return () => { for (const run of undo.reverse()) run(); };
}
