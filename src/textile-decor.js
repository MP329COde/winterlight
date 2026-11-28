import * as THREE from 'three';

export function createRug(textures, width, depth) {
  const root = new THREE.Group();
  const wool = new THREE.MeshStandardMaterial({ ...textures.pbr('wool'), roughness: 1 });
  const linen = new THREE.MeshStandardMaterial({ ...textures.pbr('wool', {
    colors: [[.54, .44, .31], [.74, .66, .53], [.22, .28, .23]], seed: 39
  }), roughness: 1 });
  const woven = new THREE.Mesh(new THREE.BoxGeometry(width, .02, depth), wool);
  woven.name = 'woven';
  const oval = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, .02, 72), linen);
  oval.scale.set(width / 2, 1, depth / 2); oval.name = 'oval';
  const runner = new THREE.Group();
  runner.name = 'runner';
  const strip = new THREE.Mesh(new THREE.BoxGeometry(width, .02, depth * .52), linen);
  runner.add(strip);
  const strands = new THREE.InstancedMesh(new THREE.CylinderGeometry(.006, .004, .13, 5), linen, 96);
  const t = new THREE.Object3D();
  for (let i = 0; i < 96; i++) {
    const side = i % 2 ? 1 : -1;
    t.position.set(side * (width / 2 + .055), 0, (Math.floor(i / 2) / 47 - .5) * depth * .5);
    t.rotation.z = Math.PI/2; t.rotation.y = Math.sin(i*21)*.14; t.updateMatrix();
    strands.setMatrixAt(i, t.matrix);
  }
  runner.add(strands);
  root.add(woven, oval, runner);
  root.traverse(m => { if (m.isMesh) m.receiveShadow = true; });
  root.position.y = .012;
  return root;
}

// Profil de tissu plissé et resserré sous le lien d'un sachet.
export function pouchGeometry() {
  const outline = [[.02,0],[.8,.04],[1,.25],[.94,.56],[.74,.72],[.36,.83],[.58,.99]];
  const geo = new THREE.LatheGeometry(outline.map(([x,y]) => new THREE.Vector2(x,y)), 48);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const angle = Math.atan2(p.getX(i), p.getZ(i)), y = p.getY(i);
    const pleat = 1 + .085 * Math.cos(angle * 10 + y) * (.2 + y);
    p.setXYZ(i, p.getX(i)*pleat, y, p.getZ(i)*pleat);
  }
  geo.computeVertexNormals();
  return geo;
}
