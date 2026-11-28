import * as THREE from 'three';
import { createForestScene } from './forest-scene.js';
import { enhanceMaterial } from './materials.js';
import { fbm } from './textures.js';

// Nuages : couche de bruit fractal à plusieurs octaves, densité épaisse au centre,
// bords éclairés par la lune (diffusion avant) et dérive lente.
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
  uniform vec3 moonUv;
  uniform vec3 litColor, shadeColor;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.0-2.0*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x), mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);
  }
  float fbm(vec2 p) { float s = 0.0, a = .5; for (int i = 0; i < 6; i++) { s += a*noise(p); p = p*2.03 + vec2(1.7, 9.2); a *= .5; } return s; }
  float density(vec2 uv) {
    vec2 p = uv * vec2(7.0, 2.6) + vec2(time*.010, 0.0);
    vec2 warp = vec2(fbm(p + time*.004), fbm(p + 5.2));
    return smoothstep(.42, .78, fbm(p + warp*.9));
  }
  void main() {
    float fade = smoothstep(0., .25, uv0.y) * (1.-smoothstep(.7, 1., uv0.y)) *
      smoothstep(0., .12, uv0.x) * (1.-smoothstep(.88, 1., uv0.x));
    float d = density(uv0);
    // Ombrage approximatif : échantillon décalé vers la lune.
    vec2 toMoon = normalize(moonUv.xy - uv0) * .025;
    float occlusion = density(uv0 + toMoon);
    float lit = clamp(1.0 - occlusion*.85, 0.0, 1.0);
    float silver = exp(-length((uv0 - moonUv.xy) * vec2(2.5, 1.2)) * 3.5) * (1.0 - d) * 2.5;
    vec3 color = mix(shadeColor, litColor, lit) + litColor * silver * d;
    gl_FragColor = vec4(color, d * fade * .92);
  }
`;

function mountainGeometry(width, depth, peak, seed) {
  const geometry = new THREE.PlaneGeometry(width, depth, 220, 90);
  geometry.rotateX(-Math.PI/2);
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const u = x / width + .5, v = z / depth + .5;
    // Bruit « ridged » : arêtes vives, vallées érodées.
    let h = 0, amp = 1, freq = 1, weight = 1;
    for (let o = 0; o < 6; o++) {
      const n = 1 - Math.abs(fbm(u * 4 * freq + seed, v * 2 * freq + seed, [400, 400], 2, seed + o) * 2 - 1);
      const r = n * n * weight;
      weight = Math.min(1, r * 2);
      h += r * amp; amp *= .5; freq *= 2.1;
    }
    const mask = Math.sin(Math.PI * Math.min(1, Math.max(0, v))) * (1 - Math.pow(Math.abs(u - .5) * 2, 4));
    p.setY(i, Math.max(0, h * peak * mask - 1));
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function createWinterNightScene(scene, options = {}) {
  const landscape = createForestScene(scene, { ...options, night: true });
  const { textures } = options;
  const rockSet = textures.pbr('stone', { tone: [.24, .25, .28], cells: 10, seed: 51 }, [18, 6]);
  const rock = enhanceMaterial(new THREE.MeshStandardMaterial({
    ...rockSet, roughness: .95, normalScale: new THREE.Vector2(1.5, 1.5), fog: false
  }), { snowCover: 1, snowColor: 0xb8c6da, glints: 0 });
  const ranges = new THREE.Group();
  [[0, -62, 150, 34, 15, 3], [-20, -48, 90, 22, 9, 11], [28, -50, 80, 20, 8, 19]].forEach(([x, z, w, d, h, seed]) => {
    const mesh = new THREE.Mesh(mountainGeometry(w, d, h, seed), rock);
    mesh.position.set(x, -.3, z);
    mesh.receiveShadow = true;
    ranges.add(mesh);
  });
  scene.add(ranges);

  const cloudMaterial = new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 }, moonUv: { value: new THREE.Vector3(.3, .6, 0) },
      litColor: { value: new THREE.Color(.34, .4, .52) }, shadeColor: { value: new THREE.Color(.035, .045, .07) }
    },
    vertexShader: cloudVertex, fragmentShader: cloudFragment,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false
  });
  const clouds = new THREE.Mesh(new THREE.PlaneGeometry(130, 34), cloudMaterial);
  clouds.position.set(0, 22, -58);
  clouds.rotation.x = .3;
  clouds.renderOrder = -7; clouds.userData.noAO = true;
  scene.add(clouds);
  const baseApply = landscape.applySettings;
  return {
    ...landscape, clouds, cloudMaterial, ranges,
    applySettings(settings) {
      baseApply(settings);
      const mood = settings.skyMood;
      const lit = mood === 'dusk' ? [.9, .5, .35] : mood === 'blueHour' ? [.45, .52, .7] : [.3, .36, .48];
      cloudMaterial.uniforms.litColor.value.setRGB(...lit).multiplyScalar(.6 + .4 * settings.moonLight);
      cloudMaterial.uniforms.shadeColor.value.setRGB(...(mood === 'night' ? [.03, .04, .065] : [.12, .12, .18]));
    }
  };
}
