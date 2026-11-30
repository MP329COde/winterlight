import * as THREE from 'three';

// Modificateurs de MeshStandardMaterial injectés dans les shaders de three.js.
// - snowCover : dépôt de neige sur les faces orientées vers le haut (selon la normale monde).
// - glints : paillettes de la neige, modélisées comme des micro-facettes orientées
//   aléatoirement qui réfléchissent la lumière principale vers la caméra.

const shared = {
  glintDirection: { value: new THREE.Vector3(-.4, .6, -.7).normalize() },
  glintColor: { value: new THREE.Color(.8, .88, 1) },
  glintStrength: { value: 1 }
};
export const glintUniforms = shared;

export function enhanceMaterial(material, { snowCover = 0, snowColor = 0xe9f0f8, glints = 0, glintScale = 55 } = {}) {
  const uniforms = {
    snowCover: { value: snowCover }, snowColor: { value: new THREE.Color(snowColor) },
    glintAmount: { value: glints }, glintScale: { value: glintScale },
    glintDirection: shared.glintDirection, glintColor: shared.glintColor, glintStrength: shared.glintStrength
  };
  material.userData.enhanced = uniforms;
  // Conserve un crochet déjà posé (détail de surface des textures procédurales).
  const previous = Object.hasOwn(material, 'onBeforeCompile') ? material.onBeforeCompile : null;
  const previousKey = Object.hasOwn(material, 'customProgramCacheKey') ? material.customProgramCacheKey.call(material) : '';
  material.onBeforeCompile = (shader, renderer) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPos;\nvarying vec3 vWorldNormal;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vec4 wpos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wpos = instanceMatrix * wpos;
        #endif
        wpos = modelMatrix * wpos;
        vWorldPos = wpos.xyz;
        vec3 wn = objectNormal;
        #ifdef USE_INSTANCING
          wn = mat3(instanceMatrix) * wn;
        #endif
        vWorldNormal = normalize(mat3(modelMatrix) * wn);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        uniform float snowCover, glintAmount, glintScale, glintStrength;
        uniform vec3 snowColor, glintDirection, glintColor;
        float gHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        vec3 gHash3(vec3 p) { return vec3(gHash(p), gHash(p + 17.13), gHash(p + 31.71)); }
        // Bruit de valeur lissé : la limite de la neige ondule sans former de marches cubiques.
        float gNoise(vec3 p) {
          vec3 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(gHash(i), gHash(i + vec3(1, 0, 0)), f.x), mix(gHash(i + vec3(0, 1, 0)), gHash(i + vec3(1, 1, 0)), f.x), f.y),
            mix(mix(gHash(i + vec3(0, 0, 1)), gHash(i + vec3(1, 0, 1)), f.x), mix(gHash(i + vec3(0, 1, 1)), gHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
        }
        float snowMask() {
          float n = (gNoise(vWorldPos * 3.0) - .5) * .3 + (gNoise(vWorldPos * 11.0) - .5) * .12;
          return snowCover * smoothstep(.3, .72, normalize(vWorldNormal).y + n);
        }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float sMask = snowMask();
        diffuseColor.rgb = mix(diffuseColor.rgb, snowColor, sMask);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, .62, sMask);`)
      .replace('#include <opaque_fragment>', `
        if (glintAmount > 0.0 || sMask > .5) {
          vec3 cell = floor(vWorldPos * glintScale);
          vec3 jitter = (gHash3(cell) - .5) * 1.6;
          vec3 facet = normalize(normal + (viewMatrix * vec4(jitter, 0.0)).xyz);
          vec3 incident = -normalize(vViewPosition);
          vec3 lightView = normalize((viewMatrix * vec4(glintDirection, 0.0)).xyz);
          float spark = pow(max(0.0, dot(reflect(incident, facet), lightView)), 220.0);
          float density = step(.7, gHash(cell + 3.7));
          float fadeDistance = 1.0 - smoothstep(6.0, 28.0, length(vViewPosition));
          // Une facette plus petite qu'un pixel scintillerait : on l'éteint progressivement.
          fadeDistance *= 1.0 - smoothstep(.35, 1.0, length(fwidth(vWorldPos * glintScale)));
          outgoingLight += glintColor * spark * density * fadeDistance * glintStrength * max(glintAmount, sMask) * 9.0;
        }
        #include <opaque_fragment>`);
    // Après nos insertions : le crochet précédent remplace les chunks inclus en conservant le code ajouté.
    previous?.call(material, shader, renderer);
  };
  material.customProgramCacheKey = () => `${previousKey}|enhanced`;
  return material;
}
