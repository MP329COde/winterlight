// Incandescence des braises et des fissures des bûches : une croûte charbonneuse sombre
// parcourue de craquelures qui luisent, avec des points chauds qui respirent lentement.
// Le matériau PBR standard est conservé (éclairage, ombres) ; seule l'émission est remplacée.

const noiseChunk = `
  float emberHash(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float emberNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(emberHash(i), emberHash(i + vec3(1,0,0)), f.x), mix(emberHash(i + vec3(0,1,0)), emberHash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(emberHash(i + vec3(0,0,1)), emberHash(i + vec3(1,0,1)), f.x), mix(emberHash(i + vec3(0,1,1)), emberHash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
`;

export function applyEmberGlow(material, { scale = 9, crackWidth = .5 } = {}) {
  const uniforms = { emberTime: { value: 0 }, emberScale: { value: scale }, emberCrack: { value: crackWidth } };
  material.userData.ember = uniforms;
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vEmberPosition;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vEmberPosition = transformed;
        #ifdef USE_INSTANCING
          vEmberPosition = (instanceMatrix * vec4(transformed, 1.0)).xyz;
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vEmberPosition;
        uniform float emberTime, emberScale, emberCrack;
        ${noiseChunk}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec3 p = vEmberPosition * emberScale;
          // Réseau de craquelures : creux d'un bruit (|n - 0,5|), affiné par une seconde octave.
          float cells = abs(emberNoise(p) - .5) * 2.0;
          float fine = abs(emberNoise(p * 2.7 + 4.1) - .5) * 2.0;
          float crack = 1.0 - smoothstep(.0, emberCrack * .5, cells * .7 + fine * .3);
          // Points chauds qui respirent : bruit lent advecté, jamais synchrone d'un point à l'autre.
          float breath = emberNoise(vEmberPosition * 3.0 + vec3(0.0, emberTime * .35, emberTime * .21));
          float heat = clamp(crack * (.55 + .8 * breath) + .3 * breath * breath, 0.0, 1.0);
          vec3 color = mix(vec3(.55, .045, .006), vec3(1.0, .52, .14), heat);
          float level = max(max(emissive.r, emissive.g), emissive.b);
          totalEmissiveRadiance = color * level * (.15 + 5.0 * heat * sqrt(heat));
        }`);
  };
  material.customProgramCacheKey = () => 'ember-glow';
  material.needsUpdate = true;
  return material;
}

export function updateEmberGlow(material, time) {
  const uniforms = material?.userData.ember;
  if (uniforms) uniforms.emberTime.value = time % 3600;
}
