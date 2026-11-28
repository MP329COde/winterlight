import * as THREE from 'three';

function woodTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#b28a66';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 95; i++) {
    const y = (i * 73) % 256;
    ctx.strokeStyle = i % 4 ? 'rgba(58,31,16,.12)' : 'rgba(236,199,151,.15)';
    ctx.lineWidth = i % 5 === 0 ? 2 : .6;
    ctx.beginPath();
    for (let x = 0; x <= 256; x += 8) {
      const offset = Math.sin(x*.025+i*1.7)*1.6 + Math.sin(x*.071+i)*.5;
      if (x === 0) ctx.moveTo(x, y+offset);
      else ctx.lineTo(x, y+offset);
    }
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

export function createCabinEnvironment(scene, floorPlanks) {
  const texture = woodTexture();
  const wallWood = new THREE.MeshStandardMaterial({ color: 0x785439, map: texture, roughness: .88 });
  const trimWood = new THREE.MeshStandardMaterial({ color: 0x4a2d1f, map: texture, roughness: .84 });
  const snow = new THREE.MeshStandardMaterial({ color: 0xa8becd, roughness: .95 });
  const pine = new THREE.MeshStandardMaterial({ color: 0x263e39, roughness: .96 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x302a27, roughness: .95 });
  floorPlanks.material.map = texture;
  floorPlanks.material.needsUpdate = true;
  const box = (w, h, d, x, y, z, material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh); return mesh;
  };
  // Openings are built from wall sections so the falling snow remains outside.
  box(15, 1.65, .3, 0, .825, -4, wallWood);
  box(15, 1.3, .3, 0, 6.35, -4, wallWood);
  box(2.8, 4.05, .3, 0, 3.675, -4, wallWood);
  box(.55, 4.05, .3, -7.225, 3.675, -4, wallWood);
  box(.55, 4.05, .3, 7.225, 3.675, -4, wallWood);
  box(.3, 7, 12, -7.5, 3.5, 2, wallWood);
  box(.3, 7, 12, 7.5, 3.5, 2, wallWood);
  const interiorLight = new THREE.PointLight(0xffc28c, 7, 14, 2);
  interiorLight.position.set(-1, 5.2, 1); scene.add(interiorLight);
  for (const x of [-7, -4.2, -1.55, 1.55, 4.2, 7]) box(.16, 4.25, .24, x, 3.7, -3.8, trimWood);
  for (const x of [-4.25, 4.25]) {
    box(5.65, .18, .24, x, 1.7, -3.8, trimWood);
    box(5.65, .18, .24, x, 5.7, -3.8, trimWood);
    box(5.65, .12, .18, x, 3.8, -3.75, trimWood);
  }
  for (let x=-6; x<=6; x+=3) box(.22, .28, 8, x, 6.75, .1, trimWood);
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(45, 18), new THREE.MeshBasicMaterial({ color: 0x263b51 }));
  sky.position.set(0, 6, -20); scene.add(sky);
  const moon = new THREE.Mesh(new THREE.CircleGeometry(.7, 32), new THREE.MeshBasicMaterial({ color: 0xc3d5d9 }));
  moon.position.set(-5.3, 6.5, -19.9); scene.add(moon);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 15.8, 1, 1), snow);
  ground.rotation.x = -Math.PI/2; ground.position.set(0, .02, -12); ground.receiveShadow = true; scene.add(ground);
  const transform = new THREE.Object3D();
  const forest = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 9), pine, 72);
  const caps = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 9), snow, 72);
  for (let i=0; i<24; i++) {
    const x = -11 + (i*37%239)/10;
    const z = -7 - (i*13%95)/10;
    const scale = .8 + (i%5)*.12;
    for (let layer=0; layer<3; layer++) {
      const radius = (1.1-layer*.2)*scale;
      transform.position.set(x, (1+layer*.6)*scale, z);
      transform.scale.set(radius, 1.5*scale, radius); transform.rotation.set(0, i*.7, 0);
      transform.updateMatrix(); forest.setMatrixAt(i*3+layer, transform.matrix);
      transform.position.y += .5*scale;
      transform.scale.set(radius*.36, .51*scale, radius*.36);
      transform.updateMatrix(); caps.setMatrixAt(i*3+layer, transform.matrix);
    }
  }
  scene.add(forest, caps);
  const rug = new THREE.Mesh(new THREE.CircleGeometry(2.25, 48), new THREE.MeshStandardMaterial({ color: 0x674137, roughness: 1 }));
  rug.rotation.x = -Math.PI/2; rug.position.set(-.6, .035, .9); rug.receiveShadow = true; scene.add(rug);
  box(1.7, .45, .85, -3.8, .45, .5, dark);
  box(1.7, .85, .3, -3.8, .95, .15, dark);
  box(.3, .5, .85, -4.55, .8, .5, dark);
  box(.3, .5, .85, -3.05, .8, .5, dark);
  return { interiorLight, dispose() { texture.dispose(); } };
}
