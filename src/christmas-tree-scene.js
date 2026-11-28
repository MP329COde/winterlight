import * as THREE from 'three';

const budgets = { low: 160, medium: 320, high: 640 };

export function createChristmasTreeScene(scene, initialQuality) {
  scene.background = new THREE.Color(0x101c1b);
  scene.add(new THREE.HemisphereLight(0xc3d6d4, 0x33231b, 1));
  const keyLight = new THREE.DirectionalLight(0xdce9e4, 1.5);
  keyLight.position.set(-4, 8, 6);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(512, 512);
  keyLight.shadow.camera.left = -6; keyLight.shadow.camera.right = 6;
  keyLight.shadow.camera.top = 6; keyLight.shadow.camera.bottom = -6;
  scene.add(keyLight);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 24),
    new THREE.MeshStandardMaterial({ color: 0x45352b, roughness: .88 })
  );
  floor.rotation.x = -Math.PI/2; floor.receiveShadow = true; scene.add(floor);
  const wall = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 9),
    new THREE.MeshStandardMaterial({ color: 0x26332c, roughness: .95 })
  );
  wall.position.set(0, 4.5, -5); wall.receiveShadow = true; scene.add(wall);
  const panels = new THREE.InstancedMesh(
    new THREE.BoxGeometry(.035, 8.8, .035),
    new THREE.MeshStandardMaterial({ color: 0x1b2620, roughness: 1 }), 25
  );
  const panelTransform = new THREE.Object3D();
  for (let i=0; i<25; i++) {
    panelTransform.position.set(-12+i, 4.4, -4.97);
    panelTransform.updateMatrix(); panels.setMatrixAt(i, panelTransform.matrix);
  }
  scene.add(panels);
  const rug = new THREE.Mesh(
    new THREE.CircleGeometry(2.35, 48),
    new THREE.MeshStandardMaterial({ color: 0x662c2c, roughness: 1 })
  );
  rug.rotation.x = -Math.PI/2; rug.position.y = .012; rug.receiveShadow = true; scene.add(rug);
  const rugBorder = new THREE.Mesh(
    new THREE.RingGeometry(2.16, 2.19, 48),
    new THREE.MeshStandardMaterial({ color: 0xb69b61, roughness: .8 })
  );
  rugBorder.rotation.x = -Math.PI/2; rugBorder.position.y = .014; scene.add(rugBorder);
  const tree = new THREE.Group();
  scene.add(tree);
  const bark = new THREE.MeshStandardMaterial({ color: 0x453027, roughness: 1 });
  const foliage = new THREE.MeshStandardMaterial({ color: 0x21472f, roughness: .92 });
  const snowMaterial = new THREE.MeshStandardMaterial({ color: 0xd1e0e0, roughness: .9 });
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.13, .22, 3.5, 10), bark);
  trunk.position.y = 1.9; trunk.castShadow = true; tree.add(trunk);
  const body = new THREE.Mesh(new THREE.ConeGeometry(1.3, 3.35, 18), foliage);
  body.position.y = 2.12; body.castShadow = true; body.receiveShadow = true; tree.add(body);
  const stand = new THREE.Mesh(
    new THREE.CylinderGeometry(.38, .44, .35, 16),
    new THREE.MeshStandardMaterial({ color: 0x5b3325, roughness: .75 })
  );
  stand.position.y = .175; scene.add(stand);

  const branchGeometry = new THREE.ConeGeometry(.15, .55, 6);
  const snowGeometry = new THREE.ConeGeometry(.12, .17, 6);
  const snowBranches = new THREE.Group(); tree.add(snowBranches);
  const transform = new THREE.Object3D();
  let branches, snowCaps, quality;
  function setQuality(next) {
    if (quality === next) return;
    const count = budgets[next];
    const newBranches = new THREE.InstancedMesh(branchGeometry, foliage, count);
    const newSnow = new THREE.InstancedMesh(snowGeometry, snowMaterial, Math.floor(count/4));
    for (let i=0; i<count; i++) {
      const fraction = (i+.5)/count;
      const y = .53 + fraction*3.2;
      const radius = 1.12*(1-fraction);
      const angle = i*2.399963;
      transform.position.set(Math.cos(angle)*radius, y, Math.sin(angle)*radius);
      transform.rotation.set(.22*Math.sin(angle), 0, -.22*Math.cos(angle));
      transform.scale.setScalar(.6+.65*(1-fraction));
      transform.updateMatrix();
      newBranches.setMatrixAt(i, transform.matrix);
      if (i%4 === 0) {
        transform.position.y += .16*(.6+.65*(1-fraction));
        transform.updateMatrix();
        newSnow.setMatrixAt(i/4, transform.matrix);
      }
    }
    newBranches.castShadow = true; newBranches.receiveShadow = true;
    tree.add(newBranches); snowBranches.add(newSnow);
    if (branches) { branches.removeFromParent(); branches.dispose(); }
    if (snowCaps) { snowCaps.removeFromParent(); snowCaps.dispose(); }
    branches = newBranches; snowCaps = newSnow; quality = next;
  }

  const ornaments = new THREE.Group(); tree.add(ornaments);
  const colors = [0x9e2527, 0xcaa565, 0x83a7a4];
  for (let color=0; color<colors.length; color++) {
    const balls = new THREE.InstancedMesh(
      new THREE.SphereGeometry(.09, 12, 8),
      new THREE.MeshStandardMaterial({ color: colors[color], metalness: .55, roughness: .2 }),
      18
    );
    for (let i=0; i<18; i++) {
      const n = i*3+color, fraction = .1+(n%15)/18;
      const angle = n*2.399963, radius = 1.19*(1-fraction);
      transform.position.set(Math.cos(angle)*radius, .58+fraction*3.2, Math.sin(angle)*radius);
      transform.rotation.set(0,0,0); transform.scale.setScalar(.8+(n%3)*.14);
      transform.updateMatrix(); balls.setMatrixAt(i, transform.matrix);
    }
    ornaments.add(balls);
  }

  const lightMaterial = new THREE.MeshStandardMaterial({
    color: 0xffe6ad, emissive: 0xffaa44, emissiveIntensity: 2, roughness: .5
  });
  const lights = new THREE.Group(); tree.add(lights);
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(.035, 6, 5), lightMaterial, 120);
  const wirePoints = [];
  for (let i=0; i<120; i++) {
    const fraction = i/119, angle = i*.38, radius = 1.18*(1-fraction);
    const position = new THREE.Vector3(Math.cos(angle)*radius, .6+fraction*3.2, Math.sin(angle)*radius);
    wirePoints.push(position);
    transform.position.copy(position); transform.rotation.set(0,0,0);
    transform.scale.setScalar(1); transform.updateMatrix(); bulbs.setMatrixAt(i, transform.matrix);
  }
  lights.add(bulbs);
  lights.add(new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wirePoints), 150, .008, 4, false),
    new THREE.MeshStandardMaterial({ color: 0x6b5a32, roughness: .8 })
  ));
  const light = new THREE.PointLight(0xffbb6a, 1.8, 6, 2);
  light.position.set(0, 2, 1.3); lights.add(light);
  const star = new THREE.Mesh(
    new THREE.OctahedronGeometry(.2, 0),
    new THREE.MeshStandardMaterial({ color: 0xd5ad55, metalness: .6, roughness: .3, emissive: 0x92601a, emissiveIntensity: .6 })
  );
  star.position.y = 3.98; tree.add(star);

  const gifts = new THREE.Group(); scene.add(gifts);
  const giftMaterials = [0x8d3331, 0xc1a478, 0x46635c].map(color => new THREE.MeshStandardMaterial({ color, roughness: .7 }));
  const ribbon = new THREE.MeshStandardMaterial({ color: 0xd4b477, roughness: .45, metalness: .2 });
  for (let i=0; i<3; i++) {
    const box = new THREE.Group();
    const size = .42+i*.08;
    box.add(new THREE.Mesh(new THREE.BoxGeometry(size, size*.7, size), giftMaterials[i]));
    box.add(new THREE.Mesh(new THREE.BoxGeometry(.045, size*.72, size*1.01), ribbon));
    box.add(new THREE.Mesh(new THREE.BoxGeometry(size*1.01, size*.72, .045), ribbon));
    box.position.set(-1.1+i*.85, size*.35, 1.1+(i%2)*.25);
    box.rotation.y = (i-1)*.25; gifts.add(box);
  }

  setQuality(initialQuality);
  return {
    keyLight, lights, ornaments, snowBranches, gifts, setQuality,
    get branchCount() { return branches.count; },
    get branchMatrixBytes() { return branches.instanceMatrix.array.byteLength + snowCaps.instanceMatrix.array.byteLength; },
    animate(time) { lightMaterial.emissiveIntensity = 1.8+.2*Math.sin(time*.7); }
  };
}
