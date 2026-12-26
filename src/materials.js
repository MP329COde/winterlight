import * as THREE from 'three';
import { snowCoverUniforms } from './snow-accumulation.js';

// Modificateurs de MeshStandardMaterial injectés dans les shaders de three.js.
// - snowCover : dépôt de neige sur les faces orientées vers le haut (selon la normale monde).
// - glints : optique de la neige (voir SNOW_LIGHT) — paillettes, voile rasant et lumière diffusée sous la
//   surface. Évaluée lumière par lumière, ombres comprises : la neige scintille aussi autour d'une
//   lanterne ou d'un feu, jamais dans l'ombre d'un sapin. Une neige déposée (snowCover) en profite aussi.

// Horloge des paillettes (s), avancée par le moteur : les facettes balancent à peine, chaque éclat
// s'allume et s'éteint en quelques secondes au lieu de rester peint sur le sol.
export const snowSparkleUniforms = { snowTime: { value: 0 } };

// Préparation (une fois par fragment) : deux grilles de grains dont la maille suit la taille du pixel
// (puissances de deux, fondues l'une dans l'autre) : à toute distance, un éclat reste un point rond
// d'environ un pixel, sans crénelage ni plaque anguleuse. Plan de la face dominante : marche aussi sur
// une boule de neige ou un toit.
const SNOW_PREPARE = /* glsl */`
  uniform float snowTime;
  float soWeight = 0.;
  vec3 soFacetA = vec3(0., 1., 0.), soFacetB = vec3(0., 1., 0.), soTintA = vec3(0.), soTintB = vec3(0.);
  vec4 soHash(vec3 p) {
    vec4 q = fract(vec4(p.xyzx) * vec4(.1031, .1030, .0973, .1099));
    q += dot(q, q.wzxy + 33.33);
    return fract((q.xxyz + q.yzzw) * q.zywx);
  }
  void soGrain(vec2 uv, mat2 toPixel, float level, float pixelsPerMeter, vec3 n, float weight, out vec3 facet, out vec3 tint) {
    float scale = exp2(level);
    vec2 cell = floor(uv * scale);
    vec4 h = soHash(vec3(cell, level + 11.)), k = soHash(vec3(cell + 37.7, level + 5.));
    vec2 center = (cell + .28 + .44 * h.xy) / scale;
    float d = length(toPixel * (center - uv));
    // Point d'un pixel ; de très près, le grain (un dixième de maille) prend sa vraie taille.
    float radius = max(1.25, .1 * pixelsPerMeter / scale);
    float shape = 1. - smoothstep(radius * .35, radius, d);
    float sway = .05 * sin(snowTime * (.35 + .5 * k.w) + 6.2831 * k.z);
    vec2 tilt = (vec2(h.z, h.w) - .5) * 1.7 + vec2(sway, -sway);
    facet = normalize(n + (viewMatrix * vec4(tilt.x, (k.y - .5) * 1.2, tilt.y, 0.)).xyz);
    // Peu de grains très brillants, beaucoup de ténus ; la glace disperse légèrement les couleurs.
    vec3 prism = 1. + .32 * cos(6.2831 * (k.x + vec3(0., .33, .67)));
    tint = prism * shape * weight * (.15 + 2.6 * k.y * k.y * k.y);
  }
  void soPrepare(vec3 n, float weight) {
    soWeight = weight;
    if (weight <= .01) return;
    vec3 w = abs(vWorldNormal);
    vec2 uv = w.y >= max(w.x, w.z) * .8 ? vWorldPos.xz : w.x > w.z ? vWorldPos.zy : vWorldPos.xy;
    vec2 dx = dFdx(uv), dy = dFdy(uv);
    float footprint = max(length(dx), length(dy)), det = dx.x * dy.y - dx.y * dy.x;
    if (abs(det) < 1e-12) return;
    mat2 toPixel = mat2(dy.y, -dx.y, -dy.x, dx.x) / det;
    float level = min(log2(1. / (4.5 * max(footprint, 1e-6))), 8.6), base = floor(level), f = level - base;
    // Au loin, les grains se fondent dans le voile : l'éclat s'efface avec l'air traversé.
    float fade = weight * (1. - smoothstep(14., 45., length(vViewPosition)));
    if (fade <= 0.) return;
    soGrain(uv, toPixel, base, 1. / footprint, n, fade * (1. - f), soFacetA, soTintA);
    soGrain(uv, toPixel, base + 1., 1. / footprint, n, fade * f, soFacetB, soTintB);
  }`;

// Par lumière (sa couleur porte déjà l'ombre reçue) :
//  - la lumière entre dans la neige et ressort au-delà du terminateur, bleuie (la glace absorbe le rouge) ;
//  - en incidence rasante, face à la source, la neige renvoie nettement plus de lumière (diffusion vers
//    l'avant) : c'est le voile clair sous la lune ;
//  - une facette de grain alignée sur le demi-vecteur renvoie un éclat bref et vif.
const SNOW_LIGHT = /* glsl */`#include <lights_physical_pars_fragment>
  void RE_Direct_Snow(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
    RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
    if (soWeight <= .01) return;
    vec3 L = directLight.direction;
    float nl = dot(geometryNormal, L), lit = saturate(nl);
    vec3 lambert = BRDF_Lambert(material.diffuseColor) * directLight.color * soWeight;
    float under = max(0., (nl + .28) / 1.28 - lit);
    reflectedLight.directDiffuse += lambert * under * vec3(.62, .8, 1.);
    float facing = saturate(dot(-L, geometryViewDir) * .5 + .5), graze = 1. - saturate(dot(geometryNormal, geometryViewDir));
    reflectedLight.directDiffuse += lambert * lit * facing * facing * graze * graze * graze * 1.1;
    vec3 H = normalize(L + geometryViewDir);
    vec3 spark = soTintA * smoothstep(.9955, .9995, dot(H, soFacetA)) + soTintB * smoothstep(.9955, .9995, dot(H, soFacetB));
    reflectedLight.directSpecular += directLight.color * spark * smoothstep(0., .25, nl) * 14.;
  }
  #undef RE_Direct
  #define RE_Direct RE_Direct_Snow`;

// Relief de neige tassée calculé en volume (grain: true) : bosses et grains sans coordonnées de texture,
// donc sans étirement ni couture sur une boule, un toit ou un rebord. Fondu avant la taille du pixel.
const SNOW_GRAIN = /* glsl */`{
        float pixel = length(fwidth(vWorldPos));
        vec3 bend = vec3(0.);
        float tone = 0.;
        for (int i = 0; i < 2; i++) {
          float k = i == 0 ? 9. : 70., fine = 1. - smoothstep(.15, .5, pixel * k);
          if (fine <= .01) continue;
          vec3 p = vWorldPos * k + gNoise(vWorldPos * 3.7) * 2.; // déformé : pas de bosses alignées sur la grille
          float h = gNoise(p);
          bend += (vec3(gNoise(p + vec3(.4, 0., 0.)), gNoise(p + vec3(0., .4, 0.)), gNoise(p + vec3(0., 0., .4))) - h) * fine * (i == 0 ? .3 : .45);
          tone += (h - .5) * fine * .06;
        }
        bend = (viewMatrix * vec4(bend, 0.)).xyz;
        normal = normalize(normal - (bend - normal * dot(bend, normal)));
        diffuseColor.rgb *= 1. + tone;
      }
      `;

export function enhanceMaterial(material, { snowCover = 0, snowColor = 0xe9f0f8, glints = 0, grain = false } = {}) {
  const uniforms = {
    snowCover: { value: snowCover }, snowColor: { value: new THREE.Color(snowColor) }, glintAmount: { value: glints }
  };
  material.userData.enhanced = uniforms;
  // Conserve un crochet déjà posé (détail de surface des textures procédurales).
  const previous = Object.hasOwn(material, 'onBeforeCompile') ? material.onBeforeCompile : null;
  const previousKey = Object.hasOwn(material, 'customProgramCacheKey') ? material.customProgramCacheKey.call(material) : '';
  material.onBeforeCompile = (shader, renderer) => {
    Object.assign(shader.uniforms, uniforms, snowCoverUniforms, snowSparkleUniforms);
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
        uniform float snowCover, glintAmount, snowCoverage;
        uniform vec3 snowColor;
        ${SNOW_PREPARE}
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
      .replace('#include <emissivemap_fragment>', `${grain ? SNOW_GRAIN : ''}#include <emissivemap_fragment>`)
      .replace('#include <lights_physical_pars_fragment>', SNOW_LIGHT)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        soPrepare(normal, max(min(glintAmount, 1.), sMask));`);
    // Après nos insertions : le crochet précédent remplace les chunks inclus en conservant le code ajouté.
    previous?.call(material, shader, renderer);
  };
  material.customProgramCacheKey = () => `${previousKey}|enhanced2${grain ? '-grain' : ''}`;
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
      .replace('#include <common>', `#include <common>${material.userData.enhanced ? '' : '\nuniform float snowCoverage;'}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        diffuseColor.rgb *= mix(.72, 1., snowCoverage);`);
  };
  material.customProgramCacheKey = () => `${previousKey}|snow-cover`;
  return material;
}
