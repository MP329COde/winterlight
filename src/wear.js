// Usure d'un revêtement (sol, mur) : salissures, zones ternies et éraflures calculées dans la pièce,
// sans motif répété. Se cumule avec la pluie (wetness.js). Niveau 0 : matériau intact.
const COMMON = /* glsl */`
uniform float wlWear;
varying vec3 wlWearPos;
float wlWearHash(vec3 p) { p = fract(p * .1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float wlWearNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
  return mix(mix(mix(wlWearHash(i), wlWearHash(i + vec3(1, 0, 0)), u.x), mix(wlWearHash(i + vec3(0, 1, 0)), wlWearHash(i + vec3(1, 1, 0)), u.x), u.y),
    mix(mix(wlWearHash(i + vec3(0, 0, 1)), wlWearHash(i + vec3(1, 0, 1)), u.x), mix(wlWearHash(i + vec3(0, 1, 1)), wlWearHash(i + vec3(1, 1, 1)), u.x), u.y), u.z);
}
`;
const MARKS = /* glsl */`
if (wlWear > 0.) {
  float broad = wlWearNoise(wlWearPos * 1.3) * .6 + wlWearNoise(wlWearPos * 3.7) * .4;
  float grime = smoothstep(.45, .75, broad);
  float scuff = smoothstep(.72, .86, wlWearNoise(wlWearPos * vec3(22., 5., 5.) + 7.)) * smoothstep(.4, .7, broad);
  float speck = smoothstep(.78, .9, wlWearNoise(wlWearPos * 34.));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.33))), wlWear * .35 * grime);
  diffuseColor.rgb *= 1. - wlWear * (.34 * grime + .18 * speck);
  diffuseColor.rgb *= 1. + wlWear * .45 * scuff;
  roughnessFactor = min(1., roughnessFactor + wlWear * (.35 * grime + .25 * scuff));
}
`;
const WORN = new WeakMap();

export function setWear(material, level = 0) {
  const wear = Math.max(0, Math.min(1, level || 0));
  let uniform = WORN.get(material);
  if (!uniform) {
    if (!wear) return;
    uniform = { value: 0 }; WORN.set(material, uniform);
    const previous = Object.hasOwn(material, 'onBeforeCompile') ? material.onBeforeCompile : null;
    const key = Object.hasOwn(material, 'customProgramCacheKey') ? material.customProgramCacheKey.call(material) : previous?.toString() ?? '';
    material.onBeforeCompile = (shader, renderer) => {
      previous?.call(material, shader, renderer);
      shader.uniforms.wlWear = uniform;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wlWearPos;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nwlWearPos = (modelMatrix * vec4(transformed, 1.)).xyz;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${COMMON}`)
        .replace('#include <lights_physical_fragment>', `${MARKS}\n#include <lights_physical_fragment>`);
    };
    material.customProgramCacheKey = () => `${key}|wl-wear`;
    material.needsUpdate = true;
  }
  uniform.value = wear;
}

// Grain de matière pour les aplats (pierre, terre cuite, osier) : marbrures, piqûres et relief fin,
// calculés dans l'espace du monde. tone : contraste ; bloom : voile clair (salpêtre, lichen) ; bump : relief.
export const GRAINS = {
  stone: { scale: 38, tone: .42, bloom: .22, bump: .0045, tint: [.82, .86, .74] },
  terracotta: { scale: 46, tone: .3, bloom: .3, bump: .002, tint: [1.25, 1.2, 1.15] },
  weave: { scale: 70, tone: .5, bloom: 0, bump: .004, tint: [1, 1, 1] }
};
export function surfaceGrain(material, kind) {
  const g = GRAINS[kind];
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, { wlGrain: { value: new Float32Array([g.scale, g.tone, g.bloom, g.bump]) }, wlGrainTint: { value: g.tint } });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wlGrainPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nwlGrainPos = (modelMatrix * vec4(transformed, 1.)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON.replaceAll('wlWear', 'wlGrain').replace('uniform float wlGrain;', 'uniform float wlGrain[4];\nuniform vec3 wlGrainTint;')}`)
      .replace('#include <lights_physical_fragment>', `
        vec3 wlP = wlGrainPos * wlGrain[0];
        float wlFine = wlGrainNoise(wlP), wlBroad = wlGrainNoise(wlP * .17) * .65 + wlGrainNoise(wlP * .41) * .35;
        float wlPit = smoothstep(.74, .88, wlGrainNoise(wlP * 2.3 + 5.));
        float wlFar = smoothstep(.4, 1.1, length(fwidth(wlP)));
        diffuseColor.rgb *= 1. + wlGrain[1] * ((wlBroad - .5) + (wlFine - .5) * .5 * (1. - wlFar) - .45 * wlPit * (1. - wlFar));
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * wlGrainTint, wlGrain[2] * smoothstep(.52, .72, wlGrainNoise(wlP * .09 + 11.)));
        float wlH = (wlFine * .6 + wlBroad - wlPit * .8) * wlGrain[3] * (1. - wlFar);
        vec3 wlDx = dFdx(-vViewPosition), wlDy = dFdy(-vViewPosition), wlR1 = cross(wlDy, normal), wlR2 = cross(normal, wlDx);
        float wlDet = dot(wlDx, wlR1);
        normal = normalize(abs(wlDet) * normal - sign(wlDet) * (dFdx(wlH) * wlR1 + dFdy(wlH) * wlR2));
        #include <lights_physical_fragment>`);
  };
  material.customProgramCacheKey = () => 'wl-grain';
  return material;
}
