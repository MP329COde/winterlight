// Pluie et orage. Les gouttes et leurs éclaboussures sont calculées sur le GPU à partir de graines fixes :
// aucun tampon n'est réécrit d'une image à l'autre. Le sol, les toits et la pièce abritée viennent des
// uniforms de la neige (snow-material.js), partagés tels quels : ce qui arrête un flocon arrête une goutte.
import * as THREE from 'three';
import { SHELTER_OFFSET } from './snow-shelter.js';

export const DROPS_PER_PARTICLE = 14;
const FALL_SPEED = 9; // m/s, vitesse limite d'une goutte moyenne
const SPLASH_RATE = 2.4; // éclaboussures par seconde et par emplacement
const SHARED = ['domain', 'heights', 'field', 'useField', 'roofs', 'useRoofs', 'shelterMin', 'shelterMax', 'fieldRise', 'snowLight', 'fogColor', 'fogDensity'];

const hash = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

/**
 * Éclat d'un éclair (0..1) à l'instant donné : le temps est découpé en créneaux de 7 s, chacun portant
 * ou non un éclair (probabilité = frequency), fait d'un premier trait et d'un rappel plus faible.
 * Déterministe : le même instant donne toujours la même image.
 */
export function lightningLevel(time, frequency) {
  if (!(frequency > 0) || !(time >= 0)) return 0;
  const slot = Math.floor(time / 7);
  if (hash(slot + .5) >= frequency) return 0;
  const t = time - slot * 7 - (.5 + 5.5 * hash(slot + 17.3));
  if (t < 0) return 0;
  const strike = Math.exp(-t * 18), again = t > .16 ? .6 * Math.exp(-(t - .16) * 9) : 0;
  return Math.min(1, strike + again) * (.6 + .4 * hash(slot + 41.9));
}

const common = `
  uniform vec4 domain; uniform vec2 heights; uniform sampler2D field, roofs; uniform float useField, useRoofs, fieldRise;
  uniform vec3 shelterMin, shelterMax;
  float floorAt(float x, float z) {
    float floorY = heights.y;
    vec2 cell = vec2((x - domain.x) / max(domain.y, 1e-4), (z - domain.z) / max(domain.w, 1e-4));
    if (useField > .5) floorY = texture2D(field, cell).r + fieldRise;
    if (useRoofs > .5) floorY = max(floorY, texture2D(roofs, vec2(cell.x, 1.0 - cell.y)).r - ${SHELTER_OFFSET.toFixed(1)});
    return floorY;
  }
  bool sheltered(vec3 p) { return all(greaterThan(p, shelterMin)) && all(lessThan(p, shelterMax)); }
`;

const dropVertex = `${common}
  attribute vec3 seed;
  uniform float fall, drift, slant, viewportHeight;
  varying vec2 vUv; varying float vAlpha, vDepth;
  void main() {
    vUv = uv;
    float height = heights.x - heights.y;
    float x = domain.x + fract(seed.x + drift) * domain.y;
    float y = heights.x - fract(seed.y + fall) * height;
    float z = domain.z + seed.z * domain.w;
    vec3 head = vec3(x, y, z);
    // Traînée d'obturateur : la goutte s'étire le long de sa vitesse (≈ 1/40 s).
    vec3 along = normalize(vec3(slant, -1.0, 0.0));
    float length_ = .16 + .1 * fract(seed.x * 7.3 + seed.z);
    vec4 viewHead = modelViewMatrix * vec4(head, 1.0);
    vec4 viewTail = modelViewMatrix * vec4(head - along * length_, 1.0);
    vec3 side = normalize(cross(viewHead.xyz - viewTail.xyz, viewHead.xyz));
    float depth = max(.05, -viewHead.z);
    // Jamais moins d'un pixel de large, avec atténuation : pas de pointillé scintillant au loin.
    float pixel = 2.0 * depth / (projectionMatrix[1][1] * max(viewportHeight, 1.0));
    float width = max(.0035, pixel);
    vec4 view = mix(viewTail, viewHead, uv.y) + vec4(side * (uv.x - .5) * width * 2.0, 0.0);
    gl_Position = projectionMatrix * view;
    vDepth = depth;
    vAlpha = (.0035 / width * .5 + .5) * smoothstep(.3, 1.2, depth) * (1.0 - smoothstep(18.0, 40.0, depth));
    if (y < floorAt(x, z) || sheltered(head)) vAlpha = 0.0;
  }
`;
const dropFragment = `
  uniform vec3 snowLight, fogColor; uniform float fogDensity, flash;
  varying vec2 vUv; varying float vAlpha, vDepth;
  void main() {
    float alpha = vAlpha * (1.0 - smoothstep(.2, 1.0, abs(vUv.x - .5) * 2.0)) * smoothstep(0.0, .65, vUv.y) * .42;
    if (alpha < .003) discard;
    float transmission = exp(-fogDensity * fogDensity * vDepth * vDepth);
    vec3 color = mix(fogColor, snowLight * vec3(.75, .85, 1.0) * 1.2 + flash * vec3(.8, .85, 1.0), transmission);
    gl_FragColor = vec4(color, alpha * transmission);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const splashVertex = `${common}
  attribute vec3 seed;
  uniform float time;
  varying vec2 vUv; varying float vAlpha, vLife, vDepth;
  float h(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  void main() {
    vUv = uv;
    float cycle = time * ${SPLASH_RATE.toFixed(1)} + seed.y;
    float life = fract(cycle), k = mod(floor(cycle), 997.0);
    float x = domain.x + h(seed.x * 91.0 + k) * domain.y;
    float z = domain.z + h(seed.z * 57.0 + k * 1.7) * domain.w;
    float y = floorAt(x, z) + .012;
    float radius = .012 + .06 * life;
    vec4 view = modelViewMatrix * vec4(x + (uv.x - .5) * radius * 2.0, y, z + (uv.y - .5) * radius * 2.0, 1.0);
    gl_Position = projectionMatrix * view;
    vLife = life; vDepth = max(.05, -view.z);
    vAlpha = useField > .5 && !sheltered(vec3(x, y, z)) ? 1.0 - smoothstep(12.0, 26.0, vDepth) : 0.0;
  }
`;
const splashFragment = `
  uniform vec3 snowLight; uniform float fogDensity, flash;
  varying vec2 vUv; varying float vAlpha, vLife, vDepth;
  void main() {
    float r = length(vUv - .5) * 2.0;
    float ring = smoothstep(.55, .8, r) * (1.0 - smoothstep(.8, 1.0, r));
    float alpha = ring * vAlpha * (1.0 - vLife) * .5 * exp(-fogDensity * fogDensity * vDepth * vDepth);
    if (alpha < .004) discard;
    gl_FragColor = vec4(snowLight * vec3(.8, .9, 1.0) * 1.3 + flash * .7, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function layer(count, vertexShader, fragmentShader, uniforms, name) {
  const plane = new THREE.PlaneGeometry(1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = plane.index;
  geometry.setAttribute('position', plane.attributes.position);
  geometry.setAttribute('uv', plane.attributes.uv);
  const seeds = new Float32Array(count * 3);
  for (let i = 0; i < seeds.length; i++) seeds[i] = hash(i * 1.618 + name.length);
  geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 3));
  geometry.instanceCount = count;
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  mesh.name = name; mesh.frustumCulled = false; mesh.userData.noAO = true;
  return mesh;
}

// capacity : nombre de gouttes au maximum ; snowUniforms : ceux du matériau des flocons.
export function createRain(capacity, snowUniforms) {
  const uniforms = Object.fromEntries(SHARED.map(key => [key, snowUniforms[key]]));
  Object.assign(uniforms, { viewportHeight: snowUniforms.viewportHeight, fall: { value: 0 }, drift: { value: 0 }, slant: { value: 0 }, time: { value: 0 }, flash: { value: 0 } });
  const splashes = Math.max(1, Math.round(capacity / 8));
  const drops = layer(capacity, dropVertex, dropFragment, uniforms, 'rain');
  const rings = layer(splashes, splashVertex, splashFragment, uniforms, 'rain-splashes');
  const group = new THREE.Group(); group.name = 'rain-layer'; group.add(drops, rings);
  return {
    object: group, uniforms, capacity,
    setDensity(count) {
      const wanted = Math.max(0, Math.min(capacity, Math.round(count)));
      drops.geometry.instanceCount = wanted;
      rings.geometry.instanceCount = Math.round(wanted / 8);
      group.visible = wanted > 0;
    },
    update(time, dt, wind) {
      // Les phases restent dans [0, 1[ : aucune perte de précision, même après des jours.
      const height = Math.max(.1, uniforms.heights.value.x - uniforms.heights.value.y), width = Math.max(.1, uniforms.domain.value.y);
      const slant = wind * .5;
      uniforms.slant.value = slant;
      uniforms.fall.value = (uniforms.fall.value + dt * FALL_SPEED / height) % 1;
      uniforms.drift.value = (((uniforms.drift.value + dt * FALL_SPEED * slant / width) % 1) + 1) % 1;
      uniforms.time.value = time % 3600;
    },
    dispose() { for (const mesh of [drops, rings]) { mesh.geometry.dispose(); mesh.material.dispose(); } }
  };
}
