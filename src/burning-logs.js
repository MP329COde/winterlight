import * as THREE from 'three';

function barkRadius(y, angle, seed) {
  const taper = .15 - y*.023;
  const ridges = 1 + .07*Math.sin(angle*7 + seed) + .035*Math.sin(angle*13 - y*6 + seed);
  return taper*ridges;
}

function logGeometry(seed) {
  const geometry = new THREE.CylinderGeometry(.13, .17, 1.7, 18, 12);
  const positions = geometry.attributes.position;
  const normals = geometry.attributes.normal;
  const colors = new Float32Array(positions.count*3);
  const color = new THREE.Color();
  for (let i=0; i<positions.count; i++) {
    const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
    const angle = Math.atan2(x, z), radius = Math.hypot(x, z);
    if (radius > 0) {
      const target = barkRadius(y, angle, seed);
      positions.setXYZ(i, x/radius*target, y, z/radius*target);
    }
    const end = Math.abs(normals.getY(i)) > .5;
    const variation = .5 + .5*Math.sin(angle*11 + y*9 + seed)*Math.sin(y*17 + seed);
    const char = Math.max(0, 1-Math.abs(y)*1.5) * (.35+.65*variation);
    if (end) color.setRGB(.16, .085, .035).multiplyScalar(.7+variation*.35);
    else color.setRGB(.15, .068, .025).multiplyScalar(1-char*.65+variation*.25);
    colors[i*3] = color.r; colors[i*3+1] = color.g; colors[i*3+2] = color.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function crackGeometry(seed) {
  const positions = [];
  for (let crack=0; crack<5; crack++) {
    const base = crack*Math.PI*2/5 + seed*.4;
    const point = (step, side) => {
      const y = -.62 + step*.155;
      const angle = base + .055*Math.sin(step*1.7 + seed + crack) + side*.015;
      const radius = barkRadius(y, angle, seed) + .004;
      return [Math.sin(angle)*radius, y, Math.cos(angle)*radius];
    };
    for (let step=0; step<8; step++) {
      const a = point(step, -1), b = point(step, 1);
      const c = point(step+1, -1), d = point(step+1, 1);
      positions.push(...a, ...b, ...c, ...b, ...d, ...c);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function createBurningLogs() {
  const root = new THREE.Group();
  const bark = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  const glow = new THREE.MeshStandardMaterial({
    color: 0x2d0b03, emissive: 0xff4306, emissiveIntensity: 0,
    roughness: 1, side: THREE.DoubleSide
  });
  for (let i=0; i<3; i++) {
    const log = new THREE.Group();
    const barkMesh = new THREE.Mesh(logGeometry(i*1.7), bark);
    barkMesh.castShadow = true; barkMesh.receiveShadow = true;
    log.add(barkMesh, new THREE.Mesh(crackGeometry(i*1.7), glow));
    log.rotation.z = Math.PI/2 + (i-1)*.13;
    log.position.set((i-1)*.17, .42+i*.12, -2.2+i*.13);
    root.add(log);
  }
  return { root, glow };
}
