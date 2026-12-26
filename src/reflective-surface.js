// Glace vive et eau calme : un matériau PBR (il reçoit les ombres, les lumières et le brouillard de
// la scène) sur lequel s'ajoute un reflet plan. Le reflet est lu dans les niveaux de détail de son
// image : net sur la glace polie, étiré et flou là où elle est givrée ou ridée.
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { windUniforms } from './wind.js';

const noise = `
  float wlHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec2 wlHash2(vec2 p) { return vec2(wlHash(p), wlHash(p + 41.7)); }
  float wlNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(wlHash(i), wlHash(i + vec2(1, 0)), f.x), mix(wlHash(i + vec2(0, 1)), wlHash(i + vec2(1, 1)), f.x), f.y);
  }
  float wlFbm(vec2 p) { return .5 * wlNoise(p) + .27 * wlNoise(p * 2.1 + 7.) + .15 * wlNoise(p * 4.3 + 3.) + .08 * wlNoise(p * 8.9); }
`;

const ice = `
  // Fissures : frontières de cellules, au tracé légèrement brisé.
  float wlCrack(vec2 p, float width) {
    p += (vec2(wlNoise(p * 2.3), wlNoise(p * 2.3 + 19.)) - .5) * .35;
    vec2 i = floor(p), f = fract(p); float a = 9., b = 9.;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(x, y); float d = length(g + wlHash2(i + g) - f);
      if (d < a) { b = a; a = d; } else b = min(b, d);
    }
    return 1. - smoothstep(0., width + fwidth(p.x) * .8, b - a);
  }
  // Bulles de gaz prises dans la glace, en colonies.
  float wlBubbles(vec2 p) {
    vec2 i = floor(p), f = fract(p) - .5, o = (wlHash2(i + 5.) - .5) * .5;
    float r = .06 + .24 * wlHash(i + 11.), d = length(f - o);
    return step(.45, wlHash(i + 3.)) * smoothstep(r, r * .7, d) * (.35 + .65 * smoothstep(r * .4, r, d));
  }
`;

const water = `
  // Pente de la surface : trois trains de rides, plus vifs avec le vent.
  vec2 wlWaves(vec2 p, float t) {
    vec2 slope = vec2(0.); float amp = 1., scale = .9; vec2 dir = vec2(.8, .6);
    for (int i = 0; i < 4; i++) {
      vec2 q = p * scale + dir * t * (.35 + .12 * float(i));
      float e = .08, h = wlNoise(q);
      slope += amp * vec2(wlNoise(q + vec2(e, 0.)) - h, wlNoise(q + vec2(0., e)) - h) / e;
      dir = vec2(-dir.y, dir.x) * .9 + dir * .3; scale *= 2.1; amp *= .55;
    }
    return slope;
  }
  // Ronds qui s'ouvrent là où tombe un flocon ou une goutte.
  vec2 wlRings(vec2 p, float t) {
    vec2 i = floor(p), f = fract(p), slope = vec2(0.);
    float cycle = t * .22 + wlHash(i) * 9., age = fract(cycle);
    vec2 d = f - (.3 + .4 * wlHash2(i + floor(cycle) * 7.)); float r = length(d);
    float front = r - age * .3;
    return d / max(r, .01) * sin(front * 130.) * exp(-front * front * 900.) * (1. - age) * step(r, .3);
  }
`;

const surface = {
  ice: `
    vec3 wlView = normalize(vWlWorld - cameraPosition);
    vec2 wlP = vWlWorld.xz + wlSeed;
    vec2 wlInto = wlView.xz / max(.25, -wlView.y) * .75; // rayon réfracté, par mètre de profondeur
    // Neige : saupoudrage par plaques étirées, bourrelet irrégulier le long de la rive.
    float wlPatch = wlFbm(wlP * vec2(.32, .55)), wlGrain = wlFbm(wlP * 3.1);
    float wlEdge = wlShore(vWlLocal);
    float wlSnow = smoothstep(.7 - .36 * wlDust, .88 - .36 * wlDust, wlPatch + (wlGrain - .5) * .3) * step(.001, wlDust) * .85;
    wlSnow = max(wlSnow, 1. - smoothstep(.35, 1.5, wlEdge + (wlPatch - .5) * 2. + (wlGrain - .5) * .5));
    wlSnow = max(wlSnow, 1. - smoothstep(.05, .6, wlEdge));
    // Poudrerie : filets de neige que le vent fait courir au ras de la glace.
    float wlDrift = 0.;
    if (abs(windGust) > .01) {
      wlDrift = wlFbm(vec2(wlP.x * .45 - windTravel * .8, wlP.y * 2.6 + .5 * sin(wlP.x * .7 + windTravel * .4)));
      wlDrift = smoothstep(.55, .8, wlDrift) * smoothstep(.35, .7, wlFbm(wlP * .22 - vec2(windTravel * .25, 0.))) * min(1., abs(windGust) * 1.6);
    }
    // Corps de la glace : fissures étagées en profondeur (feuillets), bulles, teinte absorbée.
    float wlLine = wlCrack(wlP * .42, .012), wlSheet = 0.;
    for (int i = 1; i <= 4; i++) wlSheet += wlCrack((wlP + wlInto * float(i) * .035) * .42, .02) * (1. - float(i) * .2);
    float wlHair = wlCrack(wlP * 1.7 + 3., .012) * smoothstep(.45, .65, wlNoise(wlP * .4 + 8.));
    float wlAir = wlBubbles((wlP + wlInto * .12) * 9.) * smoothstep(.58, .72, wlNoise(wlP * .7 + 21.))
      + .6 * wlBubbles((wlP + wlInto * .3) * 6. + 9.) * smoothstep(.6, .74, wlNoise(wlP * .55 + 4.));
    float wlSkate = 0.;
    if (wlScratch > 0.) for (int i = 0; i < 3; i++) {
      float a = float(i) * 1.1 + .4; vec2 q = mat2(cos(a), sin(a), -sin(a), cos(a)) * wlP;
      q.y += sin(q.x * .35 + float(i) * 2.) * .8;
      float cell = floor(q.y * 5.), y = fract(q.y * 5.) - .5;
      float on = step(1. - wlScratch * .7, wlHash(vec2(cell, float(i)))) * smoothstep(.35, .6, wlNoise(vec2(q.x * .3, cell * 3.)));
      wlSkate += on * (1. - smoothstep(.02, .05 + fwidth(q.y) * 4., abs(y)));
    }
    float wlMilk = clamp(wlLine * .55 + wlSheet * .16 + wlHair * .3 + wlAir * .5 + wlSkate * .28, 0., 1.);
    vec3 wlDeep = diffuse * mix(.55, 1.15, wlPatch);
    diffuseColor.rgb = mix(wlDeep, vec3(.62, .74, .82), wlMilk);
    float wlCover = clamp(max(wlSnow, wlDrift * .5), 0., 1.);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.76, .85, 1.), wlCover);
    float wlRough = clamp(.03 + .1 * smoothstep(.45, .75, wlGrain) * smoothstep(.3, .6, wlPatch) + .3 * (wlLine + wlHair * .6 + wlSkate * .6) + wlFrost, 0., 1.);
    // Ondulation lente de la nappe gelée et arêtes des fissures.
    vec2 wlSlope = (vec2(wlNoise(wlP * .9 + .5), wlNoise(wlP * .9 + 13.)) - .5) * .012
      + (vec2(wlNoise(wlP * 14.), wlNoise(wlP * 14. + 31.)) - .5) * (.006 / (1. + .1 * length(vWlWorld - cameraPosition)) + .05 * (wlLine + wlSkate) + .35 * wlCover);`,
  water: `
    vec3 wlView = normalize(vWlWorld - cameraPosition);
    vec2 wlP = vWlWorld.xz + wlSeed;
    float wlEdge = wlShore(vWlLocal), wlFar = length(vWlWorld - cameraPosition);
    float wlForce = wlRipple * (.35 + .65 * min(1., abs(windGust))) * (.35 + 1.3 * wlNoise(wlP * .16 + wlTime * .04));
    vec2 wlSlope = (wlWaves(wlP, wlTime) * .06 * wlForce + wlRings(wlP * 1.1, wlTime) * .1 * min(1., wlRipple * 2.)) / (1. + wlFar * .035);
    float wlCover = 1. - smoothstep(.0, .35, wlEdge + (wlFbm(wlP * 1.6) - .5) * .9);
    vec3 wlDeep = diffuse * mix(1.5, .6, smoothstep(.2, 2.5, wlEdge));
    diffuseColor.rgb = mix(wlDeep, vec3(.72, .8, .88), wlCover);
    float wlRough = clamp(.04 + .22 * wlForce + wlFrost, 0., 1.);`
};

const shores = {
  circle: 'float wlShore(vec2 p) { vec2 q = p / wlHalf; float r = length(q); return (1. - r) * min(wlHalf.x, wlHalf.y); }',
  box: 'float wlShore(vec2 p) { vec2 d = wlHalf - abs(p); return min(d.x, d.y); }',
  none: 'float wlShore(vec2 p) { return 99.; }'
};

// Un miroir vu dans un autre miroir garde sa dernière image : pas de rendus en cascade.
let reflecting = false;

// geometry : surface dans le plan XY (normale +Z), à coucher par l'appelant (rotation.x = −π/2).
// shore : 'circle' | 'box' | 'none', forme de la rive ; half : demi-dimensions dans ce plan.
// La distance à la rive et la neige sont en mètres : l'échelle du maillage est prise en compte.
export function createReflectiveSurface(geometry, { kind = 'ice', color = 0x16283a, reflection = .75, frost = 0, dust = .4,
  scratches = 0, ripple = .5, shore = 'none', half = [1, 1], seed = 0, resolution = 1024, sky = null } = {}) {
  const mirror = new Reflector(geometry, { textureWidth: resolution, textureHeight: resolution, clipBias: .003 });
  const target = mirror.getRenderTarget(), { tDiffuse, textureMatrix } = mirror.material.uniforms;
  mirror.material.dispose();
  target.texture.generateMipmaps = true; target.texture.minFilter = THREE.LinearMipmapLinearFilter;
  const uniforms = {
    tDiffuse, textureMatrix, ...windUniforms, wlTime: { value: 0 }, wlReflection: { value: reflection },
    wlFrost: { value: frost }, wlDust: { value: dust }, wlScratch: { value: scratches }, wlRipple: { value: ripple },
    wlHalf: { value: new THREE.Vector2(...half) }, wlSeed: { value: seed * 13.7 }, wlLevels: { value: Math.log2(resolution) }
  };
  const material = new THREE.MeshStandardMaterial({ color, roughness: .1, metalness: 0 });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 textureMatrix;\nvarying vec4 vWlMirror;\nvarying vec3 vWlWorld;\nvarying vec2 vWlLocal;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vWlMirror = textureMatrix * vec4(position, 1.);
        vWlWorld = (modelMatrix * vec4(position, 1.)).xyz;
        vWlLocal = position.xy * vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D tDiffuse;
        uniform float windGust, windTravel, wlTime, wlReflection, wlFrost, wlDust, wlScratch, wlRipple, wlSeed, wlLevels;
        uniform vec2 wlHalf;
        varying vec4 vWlMirror; varying vec3 vWlWorld; varying vec2 vWlLocal;
        ${noise}${kind === 'water' ? water : ice}${shores[shore]}
        vec3 wlMirrorAt(vec2 uv, float lod) { return textureLod(tDiffuse, clamp(uv, .002, .998), lod).rgb; }`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${surface[kind]}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(max(.09, wlRough), .92, wlCover);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(normal + (viewMatrix * vec4(-wlSlope.x, 0., -wlSlope.y, 0.)).xyz);`)
      // Le reflet plan remplace l'environnement générique, sauf sous la neige.
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nradiance *= wlCover;')
      .replace('#include <opaque_fragment>', `
        {
          float cosV = clamp(dot(-wlView, normalize(vec3(-wlSlope.x, 1., -wlSlope.y))), 0., 1.);
          float F = .02 + .98 * pow(1. - cosV, 5.);
          F = mix(F, 1., wlReflection * .62) * step(.001, wlReflection);
          // Décalage d'image : la pente dévie le rayon, moins au loin (perspective).
          vec2 uv = vWlMirror.xy / vWlMirror.w + wlSlope * vec2(1., 1.6) * (.35 + 2. / vWlMirror.w);
          float lod = wlRough * wlLevels * .62, spread = wlRough * .07;
          // Une surface rugueuse vue de biais étire ses reflets à la verticale.
          vec3 image = wlMirrorAt(uv, lod) * .3;
          image += (wlMirrorAt(uv + vec2(0., spread * .5), lod) + wlMirrorAt(uv - vec2(0., spread * .5), lod)) * .22;
          image += (wlMirrorAt(uv + vec2(0., spread), lod + .5) + wlMirrorAt(uv - vec2(0., spread), lod + .5)) * .13;
          outgoingLight = mix(outgoingLight, image * mix(vec3(1.), vec3(.86, .95, 1.), .7), F * (1. - wlCover));
        }
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => `wl-reflective|${kind}|${shore}`;
  mirror.material = material;
  const renderReflection = mirror.onBeforeRender;
  const seen = { camera: null, view: new THREE.Matrix4(), projection: new THREE.Matrix4(), skip: false };
  mirror.onBeforeRender = function (renderer, scene, camera, ...rest) {
    if (reflecting) return;
    // Vue immobile : une image sur deux suffit au reflet (il coûte un second rendu de la scène).
    // Toute différence de caméra, y compris le décalage de sous-image du précalcul, le recalcule.
    const still = seen.camera === camera && seen.view.equals(camera.matrixWorld) && seen.projection.equals(camera.projectionMatrix);
    if (still && (seen.skip = !seen.skip)) return;
    if (!still) { seen.camera = camera; seen.view.copy(camera.matrixWorld); seen.projection.copy(camera.projectionMatrix); seen.skip = false; }
    const background = scene.background, reveal = scene.userData.revealDeferred ?? (run => run());
    reflecting = true;
    try {
      if (sky) scene.background = sky(scene);
      // Halos, flammes et vitres : masqués pendant la passe opaque, ils doivent paraître dans le reflet.
      reveal(() => renderReflection.call(mirror, renderer, scene, camera, ...rest));
    } finally { scene.background = background; reflecting = false; }
  };
  mirror.userData.wlSurface = kind;
  return { mesh: mirror, uniforms, animate(time) { uniforms.wlTime.value = time % 3600; }, dispose() { mirror.dispose(); } };
}
