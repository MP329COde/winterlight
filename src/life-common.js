import * as THREE from 'three';
import { WIND_LIMIT, windUniforms } from './wind.js';

// ── Horloge de la vie des scènes ─────────────────────────────────────────────────────────
// Un uniforme partagé par tous les éléments animés d'une scène. Le moteur le synchronise sur son
// temps de simulation (sync) quand la scène en reçoit un à chaque image ; à défaut (sapin aux
// lumières éteintes…), tick() le fait avancer au temps réel, borné, avant chaque rendu.
export function createLifeClock(source = null) {
  const time = source ?? { value: 0 };
  let synced = -1, last = -1;
  const now = () => (globalThis.performance?.now?.() ?? Date.now()) / 1000;
  return {
    time,
    sync(value) { time.value = value; synced = now(); },
    tick() {
      const t = now();
      if (last >= 0 && t - synced > .25) time.value += Math.min(.1, Math.max(0, t - last));
      last = t;
    }
  };
}

// Greffe un rappel sur scene.onBeforeRender (appelé une fois par rendu de la scène, avant la
// collecte des objets). Le rappel cesse dès que `anchor` quitte la scène (reconstruction).
export function onSceneRender(scene, anchor, callback) {
  const previous = scene.onBeforeRender;
  scene.onBeforeRender = function (...args) {
    previous?.apply(this, args);
    if (anchor.parent) callback(...args);
  };
}

// ── Panaches : fumée de cheminée, vapeur d'une tasse ─────────────────────────────────────
// Particules recyclées entièrement sur le GPU : chaque grain a une graine fixe, son âge est
// fract(temps / durée + graine). Il monte en ralentissant, s'élargit, dérive avec le vent et
// s'enroule (tourbillons), puis s'efface. Aucun tampon n'est réécrit après la construction.
const plumeVertex = `
  uniform float time, life, rise, spread, sizeStart, sizeEnd, curl, viewportHeight, windGust, windResponse;
  uniform vec3 drift;
  attribute float seed;
  varying float vAlpha, vSeed;
  #include <fog_pars_vertex>
  float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  void main() {
    float age = fract(time / life + seed);
    vSeed = seed;
    float a = h1(seed * 31.7) * 6.2832, r = h1(seed * 7.3);
    // Montée amortie (la flottabilité diminue en se refroidissant), élargissement en racine.
    float up = rise * (1. - exp(-2.2 * age)) / (1. - exp(-2.2));
    float wide = spread * sqrt(age) * (.35 + .65 * r);
    float swirl = curl * age * sin(time * .7 + seed * 40. + age * 9.);
    vec3 p = position + vec3(cos(a) * wide + swirl, up, sin(a) * wide * .6 + .5 * swirl)
      + (drift + vec3(windGust * windResponse, 0., 0.)) * age * age;
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.);
    gl_Position = projectionMatrix * mvPosition;
    float size = mix(sizeStart, sizeEnd, sqrt(age)) * (.7 + .6 * h1(seed * 3.1));
    gl_PointSize = size * projectionMatrix[1][1] * viewportHeight * .5 / -mvPosition.z;
    vAlpha = smoothstep(0., .12, age) * (1. - smoothstep(.45, 1., age));
    #include <fog_vertex>
  }`;
const plumeFragment = `
  uniform vec3 color;
  uniform float opacity;
  varying float vAlpha, vSeed;
  #include <fog_pars_fragment>
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  void main() {
    vec2 q = gl_PointCoord - .5;
    float r = length(q) * 2.;
    // Bouffée vaporeuse : disque très doux, rongé par un bruit propre à chaque grain.
    float n = noise(q * 4. + vSeed * 37.) * .6 + noise(q * 9. - vSeed * 11.) * .4;
    float a = smoothstep(1., .1, r) * smoothstep(.15, .75, n + .35 * (1. - r));
    gl_FragColor = vec4(color, a * vAlpha * opacity);
    #include <fog_fragment>
  }`;

const viewport = new THREE.Vector4();
export function createPlume({ time, count = 32, life = 8, rise = 5, spread = 1.2, sizeStart = .3, sizeEnd = 2,
  curl = .3, drift = [1, 0, 0], color = 0x8090a8, opacity = .35, fog = true, name = 'plume', windResponse = 0 }) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) seeds[i] = (i + .5) / count + .37 * Math.sin(i * 12.9898) * .5 / count;
  geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, rise / 2, 0), rise + spread + Math.hypot(...drift) + windResponse * WIND_LIMIT + sizeEnd);
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    life: { value: life }, rise: { value: rise }, spread: { value: spread }, sizeStart: { value: sizeStart },
    sizeEnd: { value: sizeEnd }, curl: { value: curl }, drift: { value: new THREE.Vector3(...drift) },
    color: { value: new THREE.Color(color) }, opacity: { value: opacity }, viewportHeight: { value: 720 },
    windResponse: { value: windResponse }
  }]);
  uniforms.time = time; // partagé, jamais cloné
  uniforms.windGust = windUniforms.windGust;
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader: plumeVertex, fragmentShader: plumeFragment,
    transparent: true, depthWrite: false, fog
  });
  const points = new THREE.Points(geometry, material);
  points.name = name;
  points.userData.noAO = true;
  points.castShadow = points.receiveShadow = false;
  points.raycast = () => {};
  points.onBeforeRender = renderer => {
    renderer.getCurrentViewport(viewport);
    uniforms.viewportHeight.value = viewport.w || 720;
  };
  return points;
}

// Vapeur d'une boisson chaude : filets fins, presque transparents, qui se dissipent à 25 cm.
export function createSteam(time, { scale = 1, opacity = .08, color = 0xfff1e0 } = {}) {
  return createPlume({ time, count: 26, life: 3.2, rise: .3 * scale, spread: .05 * scale, sizeStart: .03 * scale,
    sizeEnd: .12 * scale, curl: .05 * scale, drift: [.015 * scale, 0, 0], color, opacity, fog: false, name: 'steam' });
}

// Fumée de cheminée vue de loin, éclairée par la lune.
export function createChimneySmoke(time, { scale = 1, opacity = .3, color = 0x76839a, drift = [1.6, .2, -.3] } = {}) {
  return createPlume({ time, count: 34, life: 11, rise: 4.5 * scale, spread: .7 * scale, sizeStart: .35 * scale,
    sizeEnd: 2.2 * scale, curl: .35 * scale, drift: drift.map(v => v * scale), color, opacity, name: 'chimney-smoke', windResponse: 2.6 * scale });
}

// Vapeur d'une tasse au fil du temps (réglage « cocoaSteam ») : « realistic », une tasse est
// resservie toutes les 45 minutes, fume franchement puis refroidit (la vapeur s'éteint en une
// vingtaine de minutes) ; « always » : fume sans fin ; « off » : jamais.
export const COCOA_CYCLE_MINUTES = 45;
export function cocoaSteamStrength(mode, now = Date.now()) {
  if (mode === 'off') return 0;
  if (mode === 'always') return 1;
  const minutes = (now / 60000) % COCOA_CYCLE_MINUTES;
  const strength = minutes < 1 ? minutes : Math.exp(-(minutes - 1) / 7);
  return strength < .05 ? 0 : strength;
}

// Tasse de chocolat chaud fumante : grès émaillé (lèvre, fond), anse, surface du chocolat
// satinée avec un soupçon de mousse, filets de vapeur. Repère : posée en y = 0.
export function createHotChocolate(time, { color = 0xe9dcc6 } = {}) {
  const group = new THREE.Group();
  group.name = 'hot-chocolate';
  const glaze = new THREE.MeshPhysicalMaterial({ color, roughness: .3, clearcoat: 1, clearcoatRoughness: .08 });
  const profile = [[0, 0], [.04, 0], [.046, .004], [.048, .02], [.05, .09], [.048, .096], [.044, .093], [.043, .02], [0, .016]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  const cup = new THREE.Mesh(new THREE.LatheGeometry(profile, 36), glaze);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(.024, .0065, 10, 20, Math.PI * 1.25), glaze);
  handle.rotation.z = -Math.PI * .62; handle.position.set(.056, .052, 0); handle.scale.set(1, 1.15, 1);
  const drink = new THREE.Mesh(new THREE.CircleGeometry(.0435, 32), new THREE.MeshPhysicalMaterial({
    color: 0x3b1d0f, roughness: .25, clearcoat: .6, clearcoatRoughness: .2 }));
  drink.rotation.x = -Math.PI / 2; drink.position.y = .08;
  for (const mesh of [cup, handle]) { mesh.castShadow = mesh.receiveShadow = true; }
  const steam = createSteam(time);
  steam.position.y = .085;
  // Intensité de la vapeur (0 : tasse froide, 1 : tout juste servie), réglée à chaque image.
  group.userData.setSteam = strength => {
    steam.visible = strength > .02;
    steam.material.uniforms.opacity.value = .08 * strength;
  };
  group.add(cup, handle, drink, steam);
  return group;
}
