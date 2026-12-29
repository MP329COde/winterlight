// Effets visuels et mouvements partagés par les éléments des scènes : scintillements, halos,
// étincelles, gouttes, neige soufflée et ampoules qui clignotent. Les particules sont calculées
// entièrement sur le GPU (graines fixes, seul le temps change) ; rien n'est réécrit par image.
// Sans DOM : utilisable en test comme au précalcul.
import * as THREE from 'three';
import { lightLevel } from './lighting.js';

const KINDS = { glint: 0, halo: 1, spark: 2, drip: 3, spindrift: 4, flake: 5, mote: 6 };

const vertex = `
  uniform float time, size, life, travel, viewportHeight;
  uniform vec3 drift;
  attribute float seed;
  varying float vAlpha;
  float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  void main() {
    vec3 p = position;
    float s = size * (.6 + .8 * h1(seed * 3.7)), alpha = 1.;
  #if KIND == 0
    // Éclat bref, à un instant propre à chaque point.
    float phase = time * (.45 + .5 * h1(seed * 5.1)) + seed * 6.2832;
    alpha = pow(max(0., sin(phase)), 24.);
    s *= .4 + .6 * alpha;
  #elif KIND == 1
    alpha = .86 + .09 * sin(time * 7.3 + seed * 40.) + .05 * sin(time * 17.1 + seed * 71.);
    s = size * (.95 + .05 * alpha);
  #elif KIND == 2
    float age = fract(time / (life * (.7 + .6 * h1(seed))) + seed);
    float a = h1(seed * 31.7) * 6.2832;
    p.y += travel * age;
    p.x += cos(a) * travel * .18 * age + sin(time * 2.3 + seed * 50. + age * 11.) * travel * .06 * age;
    p.z += sin(a) * travel * .14 * age;
    p += drift * age * age;
    alpha = smoothstep(0., .08, age) * (1. - smoothstep(.35, 1., age)) * (.6 + .4 * sin(time * 23. + seed * 90.));
    s *= 1. - .6 * age;
  #elif KIND == 3
    // La goutte gonfle au bout de la pointe, puis tombe en accélérant.
    float cycle = fract(time / (life * (.8 + .9 * h1(seed * 9.))) + seed);
    float fall = clamp((cycle - .72) / .28, 0., 1.);
    p.y -= travel * fall * fall;
    alpha = smoothstep(.2, .7, cycle) * (1. - smoothstep(.92, 1., fall));
    s *= .35 + .65 * smoothstep(.2, .72, cycle);
  #elif KIND == 5
    // Flocon qui descend de la hauteur voulue en zigzaguant, puis reprend d'en haut.
    float age = fract(time / (life * (.7 + .6 * h1(seed * 4.))) + seed);
    p.y -= travel * age;
    p.x += sin(time * .9 + seed * 70. + age * 5.) * travel * .035;
    p += drift * age;
    alpha = smoothstep(0., .1, age) * (1. - smoothstep(.85, 1., age));
  #elif KIND == 6
    // Poussière en suspension : dérive lente, visible par instants quand elle prend la lumière.
    p.x += sin(time * (.11 + .09 * h1(seed)) + seed * 40.) * travel;
    p.y += sin(time * (.07 + .06 * h1(seed * 2.)) + seed * 17.) * travel * .7;
    p.z += cos(time * (.09 + .05 * h1(seed * 3.)) + seed * 23.) * travel * .6;
    alpha = .25 + .75 * pow(.5 + .5 * sin(time * (.5 + h1(seed * 6.)) + seed * 90.), 3.);
  #else
    float age = fract(time / (life * (.7 + .6 * h1(seed * 2.))) + seed);
    float gust = .55 + .45 * sin(time * .43 + position.x * 1.7);
    p += drift * age * gust;
    p.y += travel * sin(age * 3.1416) * (.4 + h1(seed * 13.)) + .02 * sin(time * 3. + seed * 60.);
    p.z += sin(seed * 80. + age * 6.) * travel * .5 * age;
    alpha = smoothstep(0., .15, age) * (1. - smoothstep(.5, 1., age)) * gust;
  #endif
    vec4 mv = modelViewMatrix * vec4(p, 1.);
    gl_Position = projectionMatrix * mv;
    // Taille en mètres, suivant l'échelle du groupe porteur.
    gl_PointSize = s * length(modelMatrix[1].xyz) * projectionMatrix[1][1] * viewportHeight * .5 / -mv.z;
    vAlpha = alpha;
  }`;

const fragment = `
  uniform vec3 color;
  uniform float opacity;
  varying float vAlpha;
  void main() {
    vec2 q = gl_PointCoord - .5;
    float r = length(q) * 2.;
  #if KIND == 0
    // Étoile à quatre branches.
    float ray = max(0., 1. - abs(q.x * q.y) * 90.) * max(0., 1. - r);
    float a = ray + smoothstep(.35, 0., r);
  #elif KIND == 1
    float a = pow(max(0., 1. - r), 2.2);
  #else
    float a = smoothstep(1., .15, r);
  #endif
    gl_FragColor = vec4(color, a * vAlpha * opacity);
  }`;

const viewport = new THREE.Vector4();

// points : positions (Vector3 ou [x, y, z]) dans le repère du parent ; uniforms.time à avancer.
export function createParticles(kind, points, { color = 0xffffff, boost = 1, size = .05, life = 3, travel = .5,
  drift = [0, 0, 0], opacity = 1, additive = true, name = `fx-${kind}` } = {}) {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(points.length * 3), seeds = new Float32Array(points.length);
  points.forEach((point, i) => {
    (point.isVector3 ? point : new THREE.Vector3(...point)).toArray(positions, i * 3);
    const v = Math.sin((i + 1) * 12.9898) * 43758.5453; seeds[i] = v - Math.floor(v);
  });
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 1));
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += Math.abs(travel) + Math.hypot(...drift) + size;
  const tint = new THREE.Color(color).multiplyScalar(boost);
  const material = new THREE.ShaderMaterial({
    defines: { KIND: KINDS[kind] },
    uniforms: { time: { value: 0 }, size: { value: size }, life: { value: life }, travel: { value: travel },
      drift: { value: new THREE.Vector3(...drift) }, color: { value: tint }, opacity: { value: opacity },
      viewportHeight: { value: 720 } },
    vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending
  });
  const object = new THREE.Points(geometry, material);
  object.name = name;
  object.userData.noAO = true;
  object.userData.fx = true;
  object.raycast = () => {};
  object.onBeforeRender = renderer => {
    renderer.getCurrentViewport(viewport);
    material.uniforms.viewportHeight.value = viewport.w || 720;
  };
  return object;
}

// Rendu allégé (télé, téléphone) : ce qui tombe ou jaillit reste, à demi-densité ; les halos,
// reflets, poussières et fumées (surfaces transparentes coûteuses) sont masqués.
const LITE_KINDS = new Set([KINDS.spark, KINDS.drip, KINDS.spindrift, KINDS.flake]);
export function setEffectsDetail(group, lite) {
  group.traverse(child => {
    if (!child.userData.fx) return;
    const kept = LITE_KINDS.has(child.material.defines?.KIND);
    child.visible = !lite || kept;
    if (kept) child.geometry.setDrawRange(0, lite ? Math.ceil(child.geometry.attributes.position.count / 2) : Infinity);
  });
}

// Poussière dorée d'une pièce, dans la boîte [min, max] ; `time` : uniforme partagé par la scène.
export function createDustMotes(time, min, max, count = 130) {
  const points = scatterPoints(count, rand => [0, 1, 2].map(k => min[k] + rand(k + 1) * (max[k] - min[k])), 21);
  const motes = createParticles('mote', points, { color: 0xffb765, size: .007, travel: .35, opacity: .22, name: 'dust-motes' });
  motes.material.uniforms.time = time;
  return motes;
}

// Avance toutes les particules et panaches d'un groupe.
export function fxUpdater(group) {
  const uniforms = [];
  group.traverse(child => { if (child.material?.uniforms?.time) uniforms.push(child.material.uniforms.time); });
  return time => { for (const uniform of uniforms) uniform.value = time; };
}

// Ampoules instanciées (matériaux marqués userData.bulb) : chacune suit l'animation de
// guirlande choisie dans les réglages, comme celles du sapin.
export function twinkle(group, offset = 0) {
  const sets = [];
  group.traverse(child => {
    if (!child.isInstancedMesh || !child.material.userData.bulb) return;
    const glow = new THREE.InstancedBufferAttribute(new Float32Array(child.count).fill(1), 1);
    child.geometry.setAttribute('glow', glow);
    child.material.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vGlow;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vGlow;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vGlow;');
    };
    child.material.customProgramCacheKey = () => 'wl-twinkle';
    sets.push(glow);
  });
  return (time, settings) => {
    const mode = settings?.lightAnimation ?? 'twinkle';
    sets.forEach((glow, set) => {
      for (let i = 0; i < glow.count; i++) glow.array[i] = lightLevel(time, mode, offset + i * sets.length + set);
      glow.needsUpdate = true;
    });
  };
}

// Positions monde-local des instances d'un maillage (pour poser halos et éclats dessus).
export function instancePoints(mesh, every = 1, lift = [0, 0, 0]) {
  const matrix = new THREE.Matrix4(), out = [];
  for (let i = 0; i < mesh.count; i += every) {
    mesh.getMatrixAt(i, matrix);
    out.push(new THREE.Vector3().setFromMatrixPosition(matrix).add(new THREE.Vector3(...lift)));
  }
  return out;
}

export function scatterPoints(count, at, seed = 1) {
  const rand = (i, k) => { const v = Math.sin(i * 12.9898 + k * 78.233 + seed) * 43758.5453; return v - Math.floor(v); };
  return Array.from({ length: count }, (_, i) => at(k => rand(i, k)));
}

// Points pris sur les surfaces des maillages retenus (sommets tirés de façon déterministe) :
// pour semer des reflets sur un objet quelle que soit sa forme.
export function surfacePoints(group, count, accept = () => true) {
  group.updateMatrixWorld(true);
  const inverse = new THREE.Matrix4().copy(group.matrixWorld).invert(), matrix = new THREE.Matrix4(), meshes = [];
  group.traverse(child => { if (child.isMesh && !child.isInstancedMesh && !child.material.transparent && accept(child)) meshes.push(child); });
  if (!meshes.length) return [];
  return scatterPoints(count, rand => {
    const mesh = meshes[Math.floor(rand(1) * meshes.length)], position = mesh.geometry.attributes.position;
    const point = new THREE.Vector3().fromBufferAttribute(position, Math.floor(rand(2) * position.count));
    return point.applyMatrix4(matrix.multiplyMatrices(inverse, mesh.matrixWorld)).add(new THREE.Vector3(0, .008, .008));
  }, 31);
}

// Regroupe des pièces déjà posées sous un pivot, sans les déplacer à l'écran.
export function pivot(parent, at, parts) {
  const node = new THREE.Group();
  node.position.set(...at);
  for (const part of parts) { part.position.sub(node.position); node.add(part); }
  parent.add(node);
  return node;
}

// Geste rare : 0 la plupart du temps, une bosse sinusoïdale pendant `length` s toutes les `period` s.
export function beat(time, period, length, offset = 0) {
  const t = ((time + offset) % period + period) % period;
  return t < length ? Math.sin(t / length * Math.PI) : 0;
}

// Flamme de bougie : lueur irrégulière commune (~0,8 à 1).
export const flickerLevel = (time, seed = 0) => .9 + .06 * Math.sin(time * 7.3 + seed) + .04 * Math.sin(time * 17.1 + seed * 2);
