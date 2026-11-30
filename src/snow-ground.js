import * as THREE from 'three';

// Neige de plein air : ce qui manquait à un manteau photographié de nuit.
//  - micro-relief en espace monde : rides de vent (sastrugi) orientées, congères douces
//    de quelques mètres et grain fin, atténués selon la taille du pixel (pas de scintillement) ;
//  - variation de surface : croûte de vent un peu plus lisse et plus claire, poudreuse
//    plus mate, creux légèrement bleutés (diffusion sous la surface) ;
//  - traces (sol uniquement) : piste d'un renard qui traverse la clairière, empreintes
//    en creux, ombrées et bleutées au fond.
// Injecté après enhanceMaterial (dont il réutilise vWorldPos) : un seul programme de plus,
// aucun échantillonnage de texture, trois évaluations du relief par fragment.

const COMMON = /* glsl */`
  uniform float sgTracks;
  float sgHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float sgNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
    return mix(mix(sgHash(i), sgHash(i + vec2(1, 0)), u.x), mix(sgHash(i + vec2(0, 1)), sgHash(i + vec2(1, 1)), u.x), u.y);
  }
  // Piste : abscisse du sentier selon la profondeur (sinueuse, traverse la clairière).
  float sgTrail(float z) { return .9 * sin(z * .21 + .6) + .45 * sin(z * .67 + 2.1) - .3; }
  // Empreintes : une par pas (.34 m), alternées à gauche et à droite du sentier.
  float sgPrints(vec2 p) {
    if (sgTracks <= 0. || p.y > -.5 || p.y < -22.) return 0.;
    float stride = .34, k = floor(p.y / stride);
    float depth = 0.;
    for (int j = 0; j < 2; j++) {
      float kk = k + float(j);
      float z = (kk + .5) * stride + (sgHash(vec2(kk, 3.1)) - .5) * .05;
      float side = mod(kk, 2.) < 1. ? -1. : 1.;
      vec2 c = vec2(sgTrail(z) + side * .065 + (sgHash(vec2(kk, 7.7)) - .5) * .03, z);
      vec2 d = (p - c) * vec2(1.25, .95);
      float r = length(d);
      depth = max(depth, 1. - smoothstep(.028, .052, r));
    }
    return depth;
  }
  // Hauteur du micro-relief (mètres) ; detail : 0 au loin, 1 de près.
  float sgHeight(vec2 p, float detail, out float prints) {
    vec2 wind = vec2(.86, .51);
    float along = dot(p, wind), across = dot(p, vec2(-wind.y, wind.x));
    float warp = sgNoise(p * .35) * 2.4 + sgNoise(p * 1.3) * .5;
    // Rides : crêtes asymétriques (pente douce au vent, abrupte sous le vent), amplitude irrégulière.
    float phase = fract(along * 1.3 + warp + across * .05 + sgNoise(p * 2.7) * .35);
    float ridge = smoothstep(0., .7, phase) * (1. - smoothstep(.7, 1., phase));
    // Plaques de rides discontinues : le vent ne sculpte pas toute la clairière.
    float strength = smoothstep(.45, .85, sgNoise(p * .3 + 4.)) * (.5 + .5 * sgNoise(p * 1.1 + 2.));
    float h = ridge * strength * .02;
    h += (sgNoise(p * .55 + 9.) - .5) * .09;              // congères douces
    h += (sgNoise(p * 9.0) - .5) * .006 * detail;           // grain de la croûte
    prints = sgPrints(p);
    h -= prints * .035;
    return h;
  }
`;

export function addSnowSurfaceDetail(material, { tracks = false } = {}) {
  const sgTracks = { value: tracks ? 1 : 0 };
  material.userData.snowSurface = { tracks: sgTracks };
  const previous = Object.hasOwn(material, 'onBeforeCompile') ? material.onBeforeCompile : null;
  const previousKey = Object.hasOwn(material, 'customProgramCacheKey') ? material.customProgramCacheKey.call(material) : '';
  material.onBeforeCompile = (shader, renderer) => {
    previous?.call(material, shader, renderer);
    shader.uniforms.sgTracks = sgTracks;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}`)
      .replace('#include <emissivemap_fragment>', `{
        vec2 sgP = vWorldPos.xz;
        // Taille du pixel au sol : le relief plus fin que l'écran s'éteint au lieu de crénelé.
        float sgPix = length(fwidth(sgP));
        float sgDetail = 1. - smoothstep(.015, .06, sgPix);
        float sgRelief = 1. - smoothstep(.06, .35, sgPix);
        float sgUp = smoothstep(.55, .9, normalize(vWorldNormal).y);
        float e = .02, pr, pr1, pr2;
        float h0 = sgHeight(sgP, sgDetail, pr);
        float hx = sgHeight(sgP + vec2(e, 0.), sgDetail, pr1);
        float hz = sgHeight(sgP + vec2(0., e), sgDetail, pr2);
        vec2 grad = vec2(hx - h0, hz - h0) / e * sgRelief * sgUp;
        normal = normalize(normal - (viewMatrix * vec4(grad.x, 0., grad.y, 0.)).xyz);
        // Croûte (sommets des rides, plaques au vent) un peu plus lisse et claire ;
        // creux et empreintes bleutés : la lumière y diffuse dans la neige avant de ressortir.
        float crust = smoothstep(.45, .75, sgNoise(sgP * .23 + 2.)) * sgUp;
        float hollow = clamp(-h0 * 9., 0., 1.) * sgUp;
        diffuseColor.rgb *= mix(vec3(1.), vec3(.8, .89, 1.04), hollow * .55 + pr * .35);
        diffuseColor.rgb *= 1. + (crust - .5) * .07 + (sgNoise(sgP * 2.1) - .5) * .05 * sgDetail;
        roughnessFactor = clamp(roughnessFactor - crust * .18 + pr * .08, .3, 1.);
      }
      #include <emissivemap_fragment>`);
  };
  material.customProgramCacheKey = () => `${previousKey}|snow-surface`;
  return material;
}

// Brume de vallée : voile bas entre la lisière et l'horizon (un seul quadrilatère).
// Plus dense au ras du sol, effilochée par un bruit lent, éclaircie du côté de la lune
// (diffusion vers l'avant). Elle suit la couleur et la densité du brouillard de la scène
// et disparaît quand le brouillard est coupé.
const mistVertex = /* glsl */`
  varying vec2 vUv;
  varying vec3 vWorld;
  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
const mistFragment = /* glsl */`
  varying vec2 vUv;
  varying vec3 vWorld;
  uniform vec3 mistColor, moonDirection;
  uniform float time, amount;
  float mHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float mNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
    return mix(mix(mHash(i), mHash(i + vec2(1, 0)), u.x), mix(mHash(i + vec2(0, 1)), mHash(i + vec2(1, 1)), u.x), u.y);
  }
  void main() {
    vec2 p = vec2(vUv.x * 14. + time * .012, vUv.y * 2.2);
    float wisps = .55 * mNoise(p) + .3 * mNoise(p * 2.3 + 7.1 - time * .008) + .15 * mNoise(p * 5.1);
    float height = (1. - smoothstep(.05, .75, vUv.y)) * smoothstep(0., .06, vUv.y);
    float sides = smoothstep(0., .12, vUv.x) * (1. - smoothstep(.88, 1., vUv.x));
    float a = height * sides * mix(.55, 1.15, wisps) * amount;
    vec3 view = normalize(vWorld - cameraPosition);
    float glow = pow(max(0., dot(view, moonDirection)), 6.);
    vec3 color = mistColor * (1.18 + .9 * glow);
    gl_FragColor = vec4(color, clamp(a, 0., .75));
    #include <colorspace_fragment>
  }
`;

export function createValleyMist({ fog, time, moonDirection, width = 150, height = 16, z = -41 }) {
  const uniforms = {
    mistColor: { value: fog.color }, time, amount: { value: .65 },
    moonDirection: { value: moonDirection.clone().normalize() }
  };
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader: mistVertex, fragmentShader: mistFragment,
    transparent: true, depthWrite: false, fog: false
  });
  const mist = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  mist.name = 'valley-mist';
  mist.position.set(0, height / 2 - 1.2, z);
  mist.userData.noAO = true;
  // Suit le réglage du brouillard (présence et densité) sans dépendre du moteur.
  const strength = { base: .65 };
  mist.onBeforeRender = (renderer, scene) => {
    uniforms.amount.value = scene.fog?.density ? strength.base * Math.min(2, scene.fog.density / .025) : 0;
  };
  return { mist, material, strength };
}
