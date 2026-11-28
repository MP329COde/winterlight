import * as THREE from 'three';
import { createForestScene } from './forest-scene.js';

const cloudVertex = `
  varying vec2 uv0;
  void main() {
    uv0 = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const cloudFragment = `
  varying vec2 uv0;
  uniform float time;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.0-2.0*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
               mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);
  }
  void main() {
    vec2 p = uv0 * vec2(8., 3.) + vec2(time*.012, 0.);
    float n = noise(p)*.6 + noise(p*2.1)*.3 + noise(p*4.3)*.1;
    float fade = smoothstep(0., .18, uv0.y) * (1.-smoothstep(.75, 1., uv0.y)) *
      smoothstep(0., .12, uv0.x) * (1.-smoothstep(.88, 1., uv0.x));
    float alpha = smoothstep(.47, .76, n) * fade * .32;
    gl_FragColor = vec4(vec3(.48, .57, .68), alpha);
  }
`;

export function createWinterNightScene(scene) {
  const landscape = createForestScene(scene, { night: true });
  const rock = new THREE.MeshStandardMaterial({ color: 0x344c5c, roughness: 1 });
  const snow = new THREE.MeshStandardMaterial({ color: 0xa7bdc8, roughness: 1 });
  for (const [x, height, radius, depth] of [
    [-12, 8, 7, -21], [-5, 6, 6, -23], [3, 9, 7, -23], [11, 6.5, 6, -21]
  ]) {
    const mountain = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 5), rock);
    mountain.scale.set(radius, height, radius*.45);
    mountain.position.set(x, height/2-.2, depth);
    mountain.rotation.y = .3;
    scene.add(mountain);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 5), snow);
    cap.scale.set(radius*.36, height*.34, radius*.45*.36);
    cap.position.set(x, height*.83-.18, depth);
    cap.rotation.y = .3;
    scene.add(cap);
  }
  const cloudMaterial = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 } }, vertexShader: cloudVertex, fragmentShader: cloudFragment,
    transparent: true, depthWrite: false, side: THREE.DoubleSide
  });
  const clouds = new THREE.Mesh(new THREE.PlaneGeometry(34, 8), cloudMaterial);
  clouds.position.set(0, 9, -18.5);
  scene.add(clouds);
  return { ...landscape, clouds, cloudMaterial };
}
