import * as THREE from 'three';

// Poussière en suspension dans une pièce. Un grain n'a pas de couleur propre : il ne montre que la lumière qui le
// frappe là où il se trouve. Il s'allume donc près du feu, sous une lampe ou dans le cône d'un abat-jour, et
// disparaît dans l'ombre. Vu par un objectif : flou hors du plan de mise au point, énergie conservée.
// Tout est calculé sur la carte graphique à partir de graines fixes ; rien n'est réécrit par image.
export const DUST_COUNT = 420;
const vertex = /* glsl */`
  attribute vec4 seed;
  uniform float time, amount, viewportHeight, focusDistance;
  uniform vec3 low, high;
  varying vec3 vLight; varying float vSoft;
  #if NUM_POINT_LIGHTS > 0
    struct PointLight { vec3 position; vec3 color; float distance; float decay; };
    uniform PointLight pointLights[NUM_POINT_LIGHTS];
  #endif
  #if NUM_SPOT_LIGHTS > 0
    struct SpotLight { vec3 position; vec3 direction; vec3 color; float distance; float decay; float coneCos; float penumbraCos; };
    uniform SpotLight spotLights[NUM_SPOT_LIGHTS];
  #endif
  float reach(float d, float range) { float k = range > 0. ? clamp(1. - pow(d / range, 4.), 0., 1.) : 1.; return k * k / max(d * d, .04); }
  // La poussière diffuse surtout vers l'avant : à contre-jour, elle brille.
  float phase(float c) { return .55 + .75 / pow(1.36 - 1.2 * c, 1.5) * .64; }
  void main() {
    // Courants d'air lents : une dérive commune, puis des tourbillons propres à chaque grain.
    vec3 size = high - low, p = seed.xyz * size;
    p += vec3(.013, .006, -.009) * time * (.5 + seed.w);
    p += vec3(sin(time * .11 + seed.w * 40.) + .5 * sin(time * .23 + seed.y * 31.), .6 * sin(time * .09 + seed.x * 27.), cos(time * .1 + seed.z * 35.)) * .28;
    p = mod(p, size);
    // Fondu aux bords de la boîte : un grain qui la quitte réapparaît en face sans se voir.
    vec3 edge = smoothstep(vec3(0.), size * .12, p) * smoothstep(vec3(0.), size * .12, size - p);
    float alpha = edge.x * edge.y * edge.z * step(fract(seed.w * 7.13), amount * .5);
    vec4 view = viewMatrix * vec4(low + p, 1.);
    gl_Position = projectionMatrix * view;
    float depth = max(.1, -view.z); vec3 look = normalize(view.xyz), light = vec3(0.);
    #if NUM_POINT_LIGHTS > 0
      for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
        vec3 to = pointLights[i].position - view.xyz; float d = max(length(to), .05);
        light += pointLights[i].color * reach(d, pointLights[i].distance) * phase(dot(look, to / d));
      }
    #endif
    #if NUM_SPOT_LIGHTS > 0
      for (int i = 0; i < NUM_SPOT_LIGHTS; i++) {
        vec3 to = spotLights[i].position - view.xyz; float d = max(length(to), .05);
        light += spotLights[i].color * reach(d, spotLights[i].distance) * phase(dot(look, to / d))
          * smoothstep(spotLights[i].coneCos, spotLights[i].penumbraCos, dot(to / d, spotLights[i].direction));
      }
    #endif
    float scale = projectionMatrix[1][1] * viewportHeight * .5;
    float sharp = (.0022 + .0022 * seed.w) * scale / depth;
    float blur = min(.012 * abs(1. / depth - 1. / max(focusDistance, .5)) * scale, viewportHeight * .012);
    float diameter = max(sharp + blur, 1.5);
    // Un grain flou est plus grand mais plus ténu ; tout près de l'objectif, il s'efface.
    float energy = min(1., sharp / 1.5) * mix(1., sharp / diameter, .8) * smoothstep(.5, 1.6, depth);
    float glimmer = .35 + .65 * pow(.5 + .5 * sin(time * (.4 + seed.w) + seed.x * 90.), 2.);
    vLight = min(light * .16, vec3(1.6)) * alpha * energy * glimmer;
    vSoft = blur / diameter;
    gl_PointSize = dot(vLight, vec3(1.)) > .003 ? diameter + 1. : 0.;
  }`;
const fragment = /* glsl */`
  varying vec3 vLight; varying float vSoft;
  void main() {
    float r = length(gl_PointCoord - .5) * 2.;
    float disk = mix(smoothstep(1., .1, r), smoothstep(1., .7, r) * (.75 + .25 * r), vSoft);
    if (disk <= .003) discard;
    gl_FragColor = vec4(vLight * disk, 1.);
  }`;
const viewport = new THREE.Vector4();

/** min, max : boîte occupée (mètres) ; time : horloge partagée de la scène ({ value }). */
export function createAirDust(time, min, max, count = DUST_COUNT) {
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i++) { const v = Math.sin((i + 1) * 12.9898 + (i % 4) * 78.233) * 43758.5453; seeds[i] = v - Math.floor(v); }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 4));
  const material = new THREE.ShaderMaterial({
    lights: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: vertex, fragmentShader: fragment,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), time, amount: { value: 1 }, viewportHeight: { value: 720 }, focusDistance: { value: 8 },
      low: { value: new THREE.Vector3(...min) }, high: { value: new THREE.Vector3(...max) } }
  });
  const dust = new THREE.Points(geometry, material);
  dust.name = 'air-dust'; dust.frustumCulled = false; dust.raycast = () => {};
  dust.userData.noAO = true; dust.userData.fx = true;
  dust.onBeforeRender = renderer => { renderer.getCurrentViewport(viewport); material.uniforms.viewportHeight.value = viewport.w || 720; };
  return dust;
}

/** Quantité (réglage « Poussière dans la lumière ») et distance de mise au point. */
export function setAirDust(scene, amount, focus) {
  const dust = scene.getObjectByName('air-dust');
  if (!dust) return;
  dust.visible = amount > 0;
  dust.material.uniforms.amount.value = amount; dust.material.uniforms.focusDistance.value = focus;
}
