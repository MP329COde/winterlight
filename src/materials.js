import * as THREE from 'three';
import { snowCoverUniforms } from './snow-accumulation.js';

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
    Object.assign(shader.uniforms, uniforms, snowCoverUniforms);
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
        uniform float snowCover, glintAmount, glintScale, glintStrength, snowCoverage;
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
          // Couverture partagée (snowCoverage, 1 hors accumulation) : la neige gagne d'abord les dessus
          // plats, puis les pentes à mesure qu'elle s'accumule ; à 1, le seuil est celui d'origine.
          float cov = snowCoverage;
          return snowCover * mix(.2, 1., cov) * smoothstep(mix(.9, .3, cov), mix(1.05, .72, cov), normalize(vWorldNormal).y + n);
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

// Surfaces horizontales d'une couche de neige posée (toits, rebords, tablettes) : la couche
// s'enfonce et pâlit à mesure que la couverture (snowCoverage) baisse, sans changer à la pleine couverture.
// thickness : épaisseur (m) de la couche à pleine couverture.
export function addSnowCover(material, { thickness = .3 } = {}) {
  const previous = Object.hasOwn(material, 'onBeforeCompile') ? material.onBeforeCompile : null;
  const previousKey = Object.hasOwn(material, 'customProgramCacheKey') ? material.customProgramCacheKey.call(material) : '';
  material.onBeforeCompile = (shader, renderer) => {
    previous?.call(material, shader, renderer);
    Object.assign(shader.uniforms, snowCoverUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float snowCoverage;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec3 scN = normalize(mat3(modelMatrix) * objectNormal);
          transformed += objectNormal * (snowCoverage - 1.) * ${thickness.toFixed(3)} * smoothstep(.55, .9, scN.y);
        }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float snowCoverage;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        diffuseColor.rgb *= mix(.72, 1., snowCoverage);`);
  };
  material.customProgramCacheKey = () => `${previousKey}|snow-cover`;
  return material;
}
