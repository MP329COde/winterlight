import * as THREE from 'three';
import { snowGroundHeight } from './snow.js';

const auroraVertex = `
  varying vec2 uv0;
  void main() {
    uv0 = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
  }
`;
const auroraFragment = `
  varying vec2 uv0;
  uniform float time;
  void main() {
    float wave = .48 + .11*sin(uv0.x*6.0+time*.10) + .05*sin(uv0.x*13.0-time*.07);
    float band = exp(-abs(uv0.y-wave)*10.0);
    float curtains = .7+.3*sin(uv0.x*52.0+sin(uv0.x*8.0+time*.13)*4.0);
    float fade = smoothstep(0.0,.12,uv0.x)*(1.0-smoothstep(.88,1.0,uv0.x));
    vec3 color = mix(vec3(.16,.68,.48),vec3(.23,.48,.68),uv0.y);
    gl_FragColor = vec4(color,band*curtains*fade*.32);
  }
`;

const starVertex = `
  attribute float phase;
  varying float brightness;
  uniform float time;
  void main() {
    brightness = .72 + .28*sin(time*.45+phase);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
    gl_PointSize = 2.0;
  }
`;
const starFragment = `
  varying float brightness;
  void main() {
    float shape = 1.0-smoothstep(.1,.5,length(gl_PointCoord-.5));
    gl_FragColor = vec4(vec3(.82,.92,1.0),shape*brightness);
  }
`;

export function createForestScene(scene, { night = false } = {}) {
  scene.background = new THREE.Color(night ? 0x091627 : 0x0b1c29);
  const fog = new THREE.FogExp2(night ? 0x1d3043 : 0x263e48,.025);
  scene.fog = fog;
  scene.add(new THREE.HemisphereLight(0x9ebdd0,0x26353c,1.1));
  const moonlight = new THREE.DirectionalLight(0xc0d9ef,1.7);
  moonlight.position.set(-7,12,4); moonlight.castShadow = true;
  moonlight.shadow.mapSize.set(512,512);
  moonlight.shadow.camera.left=-15; moonlight.shadow.camera.right=15;
  moonlight.shadow.camera.top=15; moonlight.shadow.camera.bottom=-15;
  scene.add(moonlight);

  const snowMaterial = new THREE.MeshStandardMaterial({color:0xbacdd7,roughness:.9});
  const groundGeometry = new THREE.PlaneGeometry(60,60,36,36);
  const vertices = groundGeometry.attributes.position;
  for (let i=0;i<vertices.count;i++) {
    const x=vertices.getX(i), y=vertices.getY(i);
    vertices.setZ(i,snowGroundHeight(x,y));
  }
  groundGeometry.computeVertexNormals();
  const ground = new THREE.Mesh(groundGeometry,snowMaterial);
  ground.rotation.x=-Math.PI/2; ground.receiveShadow=true; scene.add(ground);

  const pineMaterial = new THREE.MeshStandardMaterial({color:0x23473d,roughness:.95});
  const barkMaterial = new THREE.MeshStandardMaterial({color:0x483a32,roughness:1});
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(.13,.2,1.3,7),barkMaterial,32);
  const trees = new THREE.InstancedMesh(new THREE.ConeGeometry(1,1,10),pineMaterial,128);
  const caps = new THREE.InstancedMesh(new THREE.ConeGeometry(1,1,10),snowMaterial,128);
  const branches = new THREE.InstancedMesh(new THREE.ConeGeometry(.22,.6,6),pineMaterial,768);
  const branchSnow = new THREE.InstancedMesh(new THREE.ConeGeometry(.14,.22,6),snowMaterial,384);
  const transform = new THREE.Object3D();
  const snowObstacles = [];
  for (let i=0;i<32;i++) {
    const side = i%2 ? 1 : -1;
    const x = side*((night ? 5 : 2.5)+(i%8)*.72+.35*Math.sin(i*3.1));
    const z = (night ? -6 : -2.5)-Math.floor(i/8)*4.2-(i%3)*.65;
    const scale = .8+(i%5)*.11;
    snowObstacles.push({ x, z, scale });
    transform.position.set(x,.65,z); transform.rotation.set(0,i*.7,0);
    transform.scale.set(scale,scale,scale); transform.updateMatrix(); trunks.setMatrixAt(i,transform.matrix);
    for (let layer=0;layer<4;layer++) {
      const radius = (1.05-layer*.17)*scale;
      transform.position.set(x,(1.05+layer*.61)*scale,z);
      transform.scale.set(radius,1.35*scale,radius); transform.updateMatrix();
      trees.setMatrixAt(i*4+layer,transform.matrix);
      transform.position.y += .44*scale;
      transform.scale.set(radius*.55,.47*scale,radius*.55); transform.updateMatrix();
      caps.setMatrixAt(i*4+layer,transform.matrix);
    }
    for (let branch=0;branch<24;branch++) {
      const layer = Math.floor(branch/8);
      const angle = branch*2.399+i*.7;
      const radius = (.82-layer*.15)*scale;
      const y = (.82+layer*.55)*scale;
      transform.position.set(x+Math.cos(angle)*radius,y,z+Math.sin(angle)*radius);
      transform.rotation.set(Math.sin(angle)*.3,0,-Math.cos(angle)*.3);
      transform.scale.setScalar(scale*(1-layer*.12)); transform.updateMatrix();
      branches.setMatrixAt(i*24+branch,transform.matrix);
      if (branch%2 === 0) {
        transform.position.y += .22*scale;
        transform.updateMatrix(); branchSnow.setMatrixAt(i*12+branch/2,transform.matrix);
      }
    }
  }
  trunks.castShadow=true; trees.castShadow=true; caps.castShadow=true; branches.castShadow=true;
  scene.add(trunks,trees,caps,branches,branchSnow);
  const treeMeshes = [trunks, trees, caps, branches, branchSnow];
  let restingMatrices = null;
  let treesMoving = false;
  function animateTrees(time, wind) {
    if (!wind && !treesMoving) return;
    if (!restingMatrices) restingMatrices = treeMeshes.map(mesh => mesh.instanceMatrix.array.slice());
    treeMeshes.forEach((mesh, meshIndex) => {
      const base = restingMatrices[meshIndex], matrices = mesh.instanceMatrix.array;
      if (!wind) matrices.set(base);
      else {
        for (let i=0; i<base.length; i+=16) {
          const x = base[i+12], y = base[i+13], z = base[i+14];
          const phase = x*.3+z*.18;
          const gust = Math.sin(time*.7+phase) + .25*Math.sin(time*1.13+phase*1.7);
          matrices[i+12] = x + wind*.09*Math.min(1, Math.max(0, y/3.2))*gust;
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
    });
    treesMoving = !!wind;
    if (!treesMoving) restingMatrices = null;
  }

  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(.8,20,16),
    new THREE.MeshStandardMaterial({color:0xd9e8ea,emissive:0x8caeb7,emissiveIntensity:.65,roughness:1})
  );
  moon.position.set(-5.4,8,-18); scene.add(moon);
  const positions = new Float32Array(150*3), phases = new Float32Array(150);
  for (let i=0;i<150;i++) {
    positions[i*3] = -15+30*((i*73%151)/150);
    positions[i*3+1] = 4+9*((i*47%149)/149);
    positions[i*3+2] = -22;
    phases[i] = i*1.73;
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
  starGeometry.setAttribute('phase',new THREE.BufferAttribute(phases,1));
  const starMaterial = new THREE.ShaderMaterial({
    uniforms:{time:{value:0}},vertexShader:starVertex,fragmentShader:starFragment,
    transparent:true,depthWrite:false
  });
  const stars = new THREE.Points(starGeometry,starMaterial); scene.add(stars);
  const auroraMaterial = new THREE.ShaderMaterial({
    uniforms:{time:{value:0}},vertexShader:auroraVertex,fragmentShader:auroraFragment,
    transparent:true,depthWrite:false,side:THREE.DoubleSide
  });
  const aurora = new THREE.Mesh(new THREE.PlaneGeometry(30,8),auroraMaterial);
  aurora.position.set(0,8,-19); scene.add(aurora);
  return { moonlight, aurora, auroraMaterial, stars, starMaterial, snowObstacles, fog, animateTrees };
}
