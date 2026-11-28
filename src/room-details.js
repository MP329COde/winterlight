import * as THREE from 'three';

export function createRoomDetails() {
  const root = new THREE.Group();
  const transform = new THREE.Object3D();
  const tint = new THREE.Color();
  const plankMaterial = new THREE.MeshStandardMaterial({ color: 0x684933, roughness: .88 });
  const planks = new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1), plankMaterial, 96);
  let count = 0;
  for (let row=0; row<16; row++) {
    for (let column=0; column<6; column++) {
      transform.position.set(-6.25+column*2.5, .012, -3.65+row*.6);
      transform.scale.set(2.48,.025,.58);
      transform.rotation.set(0,0,0); transform.updateMatrix();
      planks.setMatrixAt(count,transform.matrix);
      tint.setHSL(.075,.16,.68+((row*11+column*7)%7)*.035);
      planks.setColorAt(count,tint);
      count++;
    }
  }
  planks.receiveShadow = true;
  root.add(planks);

  const seams = new THREE.InstancedMesh(
    new THREE.BoxGeometry(14.9,.025,.018),
    new THREE.MeshStandardMaterial({ color:0x302119, roughness:1 }), 13
  );
  for (let i=0;i<13;i++) {
    transform.position.set(0,.52+i*.5,-3.84);
    transform.scale.set(1,1,1); transform.rotation.set(0,0,0); transform.updateMatrix();
    seams.setMatrixAt(i,transform.matrix);
  }
  root.add(seams);

  const garland = new THREE.Group();
  const curve = new THREE.CubicBezierCurve3(
    new THREE.Vector3(-1.95,3.54,-2.36),
    new THREE.Vector3(-.75,3.23,-2.33),
    new THREE.Vector3(.75,3.23,-2.33),
    new THREE.Vector3(1.95,3.54,-2.36)
  );
  const foliage = new THREE.Mesh(
    new THREE.TubeGeometry(curve,48,.065,7,false),
    new THREE.MeshStandardMaterial({color:0x254d32,roughness:.92})
  );
  garland.add(foliage);
  const garlandMaterial = new THREE.MeshStandardMaterial({color:0xffe6aa,emissive:0xffa73a,emissiveIntensity:1.6});
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(.035,6,5),garlandMaterial,24);
  for (let i=0;i<24;i++) {
    transform.position.copy(curve.getPoint(i/23));
    transform.position.z += .06; transform.scale.setScalar(1);
    transform.rotation.set(0,0,0); transform.updateMatrix(); bulbs.setMatrixAt(i,transform.matrix);
  }
  garland.add(bulbs);
  root.add(garland);

  const candles = new THREE.Group();
  const wax = new THREE.MeshStandardMaterial({color:0xe9dbbc,roughness:.8});
  const wick = new THREE.MeshStandardMaterial({color:0x2d221c,roughness:1});
  const flameMaterial = new THREE.MeshStandardMaterial({color:0xffd26d,emissive:0xff9a22,emissiveIntensity:2});
  const candleFlames = [];
  const candleLights = [];
  for (let i=0;i<3;i++) {
    const height = .30+(i%2)*.12, x = -1.32+i*.24;
    const candle = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(.065,.07,height,12),wax);
    body.position.y = height/2; candle.add(body);
    const thread = new THREE.Mesh(new THREE.CylinderGeometry(.008,.008,.055,5),wick);
    thread.position.y = height+.02; candle.add(thread);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(.035,.13,8),flameMaterial);
    flame.position.y = height+.1; candle.add(flame); candleFlames.push(flame);
    candle.position.set(x,3.48,-2.83); candles.add(candle);
    const light = new THREE.PointLight(0xffad48,.55,2.1,2);
    light.position.set(x,3.48+height+.1,-2.7);
    candleLights.push(light); candles.add(light);
  }
  root.add(candles);
  return { root, planks, seams, garland, garlandMaterial, candles, candleFlames, candleLights };
}
