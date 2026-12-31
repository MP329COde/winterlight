import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { NOISE_GLSL } from './shader-noise.js';

// Lumière volumétrique : l'air (poussière d'une pièce, brume froide dehors) renvoie vers la caméra une part de
// la lumière qui le traverse.
//  - lune ou soleil : marche le long du rayon, à travers la carte d'ombre existante. Les faisceaux passent entre
//    les sapins et par la fenêtre, là où la lumière passe vraiment ;
//  - feu, lampes et lanternes : lueur calculée exactement (intégrale fermée), sans aucun pas ;
//  - cônes (abat-jour, projecteurs) : même marche que la lune.
// Calculée à mi-définition ; le départ de chaque rayon suit une trame fixe de 4 × 4 pixels, effacée ensuite par
// une moyenne de 4 × 4 : ni bandes, ni scintillement. Rien n'est ajouté devant un objet plus proche que l'air.
const POINTS = 6, SPOTS = 2, STEPS = 12;
const vertex = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

const march = /* glsl */`
  #include <common>
  #include <packing>
  ${NOISE_GLSL}
  varying vec2 vUv;
  uniform sampler2D tDepth, sunShadow;
  uniform mat4 toView, toWorld, sunMatrix;
  uniform vec3 eye, sunDirection, sunColor;
  uniform float density, glow, reach, ground, sunOutside, sunBias, time;
  uniform int points, spots;
  uniform vec4 pointAt[${POINTS}]; uniform vec3 pointColor[${POINTS}];
  uniform vec4 spotAt[${SPOTS}], spotAim[${SPOTS}]; uniform vec3 spotColor[${SPOTS}]; uniform float spotEdge[${SPOTS}];
  float phase(float g, float c) { return (1. - g * g) / (12.566 * pow(max(1. + g * g - 2. * g * c, 1e-3), 1.5)); }
  float sun(vec3 p) {
    vec4 s = sunMatrix * vec4(p, 1.);
    if (any(lessThan(s.xyz, vec3(0.))) || any(greaterThan(s.xyz, vec3(1.)))) return sunOutside;
    // Au bord de la carte d'ombre, le faisceau s'éteint en douceur au lieu de se couper net.
    vec2 edge = min(s.xy, 1. - s.xy);
    return mix(sunOutside, step(s.z + sunBias, unpackRGBAToDepth(texture2D(sunShadow, s.xy))), smoothstep(0., .12, min(edge.x, edge.y)));
  }
  void main() {
    float depth = texture2D(tDepth, vUv).r;
    vec4 v = toView * vec4(vec3(vUv, depth) * 2. - 1., 1.);
    vec3 ray = (toWorld * vec4(v.xyz / v.w, 0.)).xyz;
    float far = length(ray), end = min(far, reach);
    ray /= max(far, 1e-4);
    vec3 light = vec3(0.);
    // glow : une lampe d'intérieur éclaire l'air de tout près ; sans cette retenue, l'âtre deviendrait laiteux.
    // Sources ponctuelles : ∫ ds / (h² + s²), h étant la distance du rayon à la source.
    for (int i = 0; i < ${POINTS}; i++) {
      if (i >= points) break;
      vec3 to = pointAt[i].xyz - eye;
      float along = dot(to, ray), h2 = max(dot(to, to) - along * along, 0.), h = sqrt(h2 + .02);
      float window = clamp(1. - h2 / (pointAt[i].w * pointAt[i].w), 0., 1.);
      light += glow * pointColor[i] * window * window * .0796 * (atan((end - along) / h) + atan(along / h)) / h;
    }
    // Lune, soleil et cônes : marche tramée.
    ivec2 cell = ivec2(gl_FragCoord.xy) & 3;
    float dither = (float(((cell.x + 4 * cell.y) * 7) & 15) + .5) / 16.;
    float stride = end / ${STEPS}.;
    vec3 beam = vec3(0.);
    bool lit = dot(sunColor, vec3(1.)) > 0.;
    if (lit || spots > 0) for (int i = 0; i < ${STEPS}; i++) {
      vec3 p = eye + ray * (float(i) + dither) * stride;
      float air = 1.;
      if (ground > 0.) {
        air = exp(-max(p.y, 0.) * ground);
        air *= .55 + .9 * smoothstep(-.5, .6, wlNoise3(vec3(p.x * .22 - time * .06, p.y * .5, p.z * .22 + time * .02)));
      }
      if (lit) beam += sunColor * sun(p) * air * phase(.6, dot(ray, sunDirection));
      for (int k = 0; k < ${SPOTS}; k++) {
        if (k >= spots) break;
        vec3 to = p - spotAt[k].xyz; float d2 = max(dot(to, to), .03);
        float cone = smoothstep(spotEdge[k], spotAim[k].w, dot(to / sqrt(d2), spotAim[k].xyz));
        float window = clamp(1. - d2 / (spotAt[k].w * spotAt[k].w), 0., 1.);
        beam += spotColor[k] * cone * window * window * .0796 / d2;
      }
    }
    light += beam * stride;
    gl_FragColor = vec4(min(light * density, vec3(4.)), end);
  }`;
const smoothing = /* glsl */`
  varying vec2 vUv; uniform sampler2D tLight; uniform vec2 texel;
  void main() {
    float home = texture2D(tLight, vUv).a, total = 0.; vec3 sum = vec3(0.);
    for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
      vec4 tap = texture2D(tLight, vUv + (vec2(x, y) - 1.5 + .5) * texel);
      float weight = exp(-abs(tap.a - home) * 4. / (1. + .15 * home)) + 1e-3;
      sum += tap.rgb * weight; total += weight;
    }
    gl_FragColor = vec4(sum / total, 1.);
  }`;
const add = 'varying vec2 vUv; uniform sampler2D tLight; void main() { gl_FragColor = vec4(texture2D(tLight, vUv).rgb, 0.); }';

const vectors = (n, make) => Array.from({ length: n }, make);
const IGNORED = /photo-bounce|cabin-bounce|photo-fill|lightning/;
const at = new THREE.Vector3(), aim = new THREE.Vector3();
const strength = light => light.visible ? light.intensity * Math.max(light.color.r, light.color.g, light.color.b) : 0;

/** Lumières qui éclairent l'air : la plus forte lumière dirigée, les ponctuelles et les cônes les plus forts. */
export function airLights(scene) {
  const suns = [], points = [], spots = [];
  scene.traverseVisible(light => {
    if (!light.isLight || IGNORED.test(light.name) || IGNORED.test(light.parent?.name ?? '')) return;
    if (light.isDirectionalLight) { if (light.castShadow) suns.push(light); }
    else if (light.isSpotLight) spots.push(light);
    else if (light.isPointLight) points.push(light);
  });
  const strongest = list => list.sort((a, b) => strength(b) - strength(a));
  return { sun: strongest(suns)[0] ?? null, points: strongest(points).slice(0, POINTS), spots: strongest(spots).slice(0, SPOTS) };
}

export class VolumetricPass extends Pass {
  constructor(scene, camera) {
    super();
    this.needsSwap = false;
    this.scene = scene; this.camera = camera; this.lights = null; this.strength = 1; this.interior = false; this.time = 0;
    this.live = false; this.age = 0; // live : éditeur, où des lampes vont et viennent sans prévenir
    this.half = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.soft = this.half.clone();
    const quad = (fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending, ...extra });
    this.march = quad(march, {
      tDepth: { value: null }, sunShadow: { value: null }, toView: { value: new THREE.Matrix4() }, toWorld: { value: new THREE.Matrix4() },
      sunMatrix: { value: new THREE.Matrix4() }, eye: { value: new THREE.Vector3() }, sunDirection: { value: new THREE.Vector3(0, 1, 0) }, sunColor: { value: new THREE.Color(0) },
      density: { value: 0 }, glow: { value: 1 }, reach: { value: 40 }, ground: { value: 0 }, sunOutside: { value: 0 }, sunBias: { value: 0 }, time: { value: 0 },
      points: { value: 0 }, spots: { value: 0 },
      pointAt: { value: vectors(POINTS, () => new THREE.Vector4()) }, pointColor: { value: vectors(POINTS, () => new THREE.Color()) },
      spotAt: { value: vectors(SPOTS, () => new THREE.Vector4()) }, spotAim: { value: vectors(SPOTS, () => new THREE.Vector4()) },
      spotColor: { value: vectors(SPOTS, () => new THREE.Color()) }, spotEdge: { value: new Array(SPOTS).fill(0) }
    });
    this.smooth = quad(smoothing, { tLight: { value: this.half.texture }, texel: { value: new THREE.Vector2(1, 1) } });
    this.add = quad(add, { tLight: { value: this.soft.texture } }, { transparent: true, blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
    this.quad = new FullScreenQuad(this.march);
  }

  setScene(scene, camera) { this.scene = scene; this.camera = camera; this.lights = null; }
  /** Lumières ajoutées, retirées ou remplacées : le relevé est refait à la prochaine image. */
  invalidate() { this.lights = null; }

  setSize(width, height) {
    const w = Math.max(1, Math.round(width / 2)), h = Math.max(1, Math.round(height / 2));
    this.half.setSize(w, h); this.soft.setSize(w, h);
    this.smooth.uniforms.texel.value.set(1 / w, 1 / h);
  }

  update() {
    if (this.live && ++this.age % 30 === 0) this.lights = null;
    const u = this.march.uniforms, { sun, points, spots } = this.lights ??= airLights(this.scene), camera = this.camera;
    const fog = this.scene.fog?.isFogExp2 ? this.scene.fog.density : .02;
    // Une pièce contient peu de poussière ; dehors, l'air suit le brouillard réglé dans la scène.
    u.density.value = this.strength * (this.interior ? .003 : Math.min(.014, .0025 + fog * .08));
    u.glow.value = this.interior ? .4 : 1;
    u.reach.value = this.interior ? 16 : 34; u.ground.value = this.interior ? 0 : .3; u.time.value = this.time % 3600;
    u.toView.value.copy(camera.projectionMatrixInverse); u.toWorld.value.copy(camera.matrixWorld);
    u.eye.value.setFromMatrixPosition(camera.matrixWorld);
    const map = sun?.shadow.map?.texture ?? null;
    if (map && strength(sun) > 0) {
      u.sunShadow.value = map; u.sunMatrix.value.copy(sun.shadow.matrix);
      sun.target.getWorldPosition(aim);
      u.sunDirection.value.copy(sun.getWorldPosition(at)).sub(aim).normalize();
      u.sunColor.value.copy(sun.color).multiplyScalar(sun.intensity);
      u.sunBias.value = -.002; u.sunOutside.value = this.interior ? 0 : .35;
    } else u.sunColor.value.setRGB(0, 0, 0);
    let n = 0;
    for (const light of points) {
      if (strength(light) <= 0) continue;
      light.getWorldPosition(at);
      u.pointAt.value[n].set(at.x, at.y, at.z, light.distance || 30);
      u.pointColor.value[n++].copy(light.color).multiplyScalar(light.intensity);
    }
    u.points.value = n; n = 0;
    for (const light of spots) {
      if (strength(light) <= 0) continue;
      light.getWorldPosition(at); light.target.getWorldPosition(aim).sub(at).normalize();
      u.spotAt.value[n].set(at.x, at.y, at.z, light.distance || 30);
      u.spotAim.value[n].set(aim.x, aim.y, aim.z, Math.cos(light.angle * (1 - light.penumbra)));
      u.spotEdge.value[n] = Math.cos(light.angle);
      u.spotColor.value[n++].copy(light.color).multiplyScalar(light.intensity);
    }
    u.spots.value = n;
  }

  render(renderer, writeBuffer, readBuffer) {
    const depth = readBuffer.depthTexture;
    if (!depth || this.strength <= 0) return;
    this.update();
    const autoClear = renderer.autoClear, target = renderer.getRenderTarget();
    renderer.autoClear = false;
    try {
      this.march.uniforms.tDepth.value = depth;
      for (const [material, to] of [[this.march, this.half], [this.smooth, this.soft], [this.add, this.renderToScreen ? null : readBuffer]]) {
        this.quad.material = material; renderer.setRenderTarget(to); this.quad.render(renderer);
      }
    } finally {
      // Une texture de profondeur ne doit pas rester liée pendant qu'on y dessine à nouveau.
      this.march.uniforms.tDepth.value = null;
      renderer.autoClear = autoClear; renderer.setRenderTarget(target);
    }
  }

  dispose() { this.half.dispose(); this.soft.dispose(); this.march.dispose(); this.smooth.dispose(); this.add.dispose(); this.quad.dispose(); }
}
