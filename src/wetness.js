// Surfaces mouillées par la pluie (extérieurs). Chaque matière réagit à sa façon : le tissu boit et garde des
// auréoles, le cuir et le métal retiennent des gouttes, le bois et la pierre foncent par plaques.
// darken : assombrissement ; smooth : part de rugosité perdue ; patches : auréoles ; drops : gouttes.
export const WET_PROFILES = {
  default: { darken: .22, smooth: .6, patches: .3, drops: 0 },
  absorbent: { darken: .34, smooth: .18, patches: 1, drops: 0 },
  leather: { darken: .1, smooth: .35, patches: .25, drops: 1 },
  wood: { darken: .24, smooth: .55, patches: .7, drops: .5 },
  stone: { darken: .28, smooth: .55, patches: .85, drops: 0 },
  metal: { darken: .06, smooth: .4, patches: 0, drops: 1 }
};

const DRY = new WeakMap();
const profileOf = material => WET_PROFILES[material.userData.wet ?? material.map?.userData.wet ?? (material.metalness > .6 ? 'metal' : 'default')] ?? WET_PROFILES.default;

const COMMON = /* glsl */`
uniform vec3 wlWet; // niveau, auréoles, gouttes
varying vec3 wlWetPos;
varying vec3 wlWetNormal;
float wlWetHash(vec3 p) { p = fract(p * .1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float wlWetNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
  return mix(mix(mix(wlWetHash(i), wlWetHash(i + vec3(1, 0, 0)), u.x), mix(wlWetHash(i + vec3(0, 1, 0)), wlWetHash(i + vec3(1, 1, 0)), u.x), u.y),
    mix(mix(wlWetHash(i + vec3(0, 0, 1)), wlWetHash(i + vec3(1, 0, 1)), u.x), mix(wlWetHash(i + vec3(0, 1, 1)), wlWetHash(i + vec3(1, 1, 1)), u.x), u.y), u.z);
}
`;
// Auréoles et gouttes, calculées dans l'espace du monde : elles ne dépendent pas des coordonnées de texture.
const SPOTS = /* glsl */`
float wlDrop = 0.; vec3 wlDropOffset = vec3(0.);
if (wlWet.x > 0.) {
  float wlUp = smoothstep(-.3, .9, wlWetNormal.y);
  if (wlWet.y > 0.) {
    float n = wlWetNoise(wlWetPos * 7.) * .65 + wlWetNoise(wlWetPos * 19.) * .35;
    float edge = 1. - wlWet.x * (.3 + .4 * wlUp);
    float soaked = smoothstep(edge - .04, edge + .04, n);
    float ring = soaked * (1. - smoothstep(edge + .04, edge + .11, n));
    diffuseColor.rgb *= 1. - wlWet.y * (.3 * soaked + .28 * ring);
    roughnessFactor *= 1. - wlWet.y * .2 * soaked;
  }
  if (wlWet.z > 0.) {
    vec3 p = wlWetPos * 48., cell = floor(p);
    vec3 centre = .3 + .4 * vec3(wlWetHash(cell), wlWetHash(cell + 17.), wlWetHash(cell + 41.));
    vec3 offset = fract(p) - centre;
    float radius = .16 + .2 * wlWetHash(cell + 7.);
    float present = step(wlWetHash(cell + 3.), wlWet.x * (.12 + .5 * wlUp));
    float far = smoothstep(.35, .9, length(fwidth(p)));
    wlDrop = present * (1. - smoothstep(radius * .75, radius, length(offset))) * wlWet.z * (1. - far);
    wlDropOffset = offset / radius;
    diffuseColor.rgb *= 1. - .18 * wlDrop;
    roughnessFactor = mix(roughnessFactor, .04, wlDrop);
  }
}
`;

function inject(material, uniform) {
  const previous = Object.hasOwn(material, 'onBeforeCompile') ? material.onBeforeCompile : null;
  const key = Object.hasOwn(material, 'customProgramCacheKey') ? material.customProgramCacheKey.call(material) : previous?.toString() ?? '';
  material.onBeforeCompile = (shader, renderer) => {
    previous?.call(material, shader, renderer);
    shader.uniforms.wlWet = uniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 wlWetPos;\nvarying vec3 wlWetNormal;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wlWetP = vec4(transformed, 1.); vec3 wlWetN = objectNormal;
        #ifdef USE_INSTANCING
          wlWetP = instanceMatrix * wlWetP; wlWetN = mat3(instanceMatrix) * wlWetN;
        #endif
        wlWetPos = (modelMatrix * wlWetP).xyz;
        wlWetNormal = normalize(mat3(modelMatrix) * wlWetN);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}`)
      .replace('#include <lights_physical_fragment>', `${SPOTS}
        normal = normalize(normal + mat3(viewMatrix) * wlDropOffset * wlDrop * 1.6);
        #include <lights_physical_fragment>`);
  };
  material.customProgramCacheKey = () => `${key}|wl-wet`;
  material.needsUpdate = true;
}

/**
 * level : 0 (sec) à 1 (détrempé) ; spots : netteté des auréoles et des gouttes, 0 = sans.
 * Ne touche que les matériaux PBR opaques ; le verre reste tel quel. L'état sec est restauré au niveau 0.
 */
export function setWetness(scene, level, spots = 1) {
  const wet = Math.max(0, Math.min(1, level || 0)), marks = Math.max(0, Math.min(1, spots));
  scene.traverse(object => {
    for (const material of [object.material].flat()) {
      if (!material?.isMeshStandardMaterial || material.transparent) continue;
      let state = DRY.get(material);
      if (!state) {
        if (!wet) continue;
        state = { roughness: material.roughness, color: material.color.clone(), uniform: null };
        DRY.set(material, state);
      }
      const profile = profileOf(material);
      material.roughness = state.roughness * (1 - profile.smooth * wet);
      material.color.copy(state.color).multiplyScalar(1 - profile.darken * wet);
      const patches = profile.patches * marks, drops = profile.drops * marks;
      if (wet && (patches || drops) && !state.uniform) { state.uniform = { value: { x: 0, y: 0, z: 0 } }; inject(material, state.uniform); }
      if (state.uniform) Object.assign(state.uniform.value, { x: wet, y: patches, z: drops });
      if (!wet) { material.roughness = state.roughness; material.color.copy(state.color); }
    }
  });
}
