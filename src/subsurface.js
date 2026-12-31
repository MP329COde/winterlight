import * as THREE from 'three';
import { effectUniforms } from './render-effects.js';

// Diffusion sous la surface, évaluée lumière par lumière (ombres comprises) :
//  - la lumière entre dans la matière et ressort plus loin : la limite entre jour et ombre s'adoucit, et se teinte
//    de la couleur que la matière laisse le mieux passer (rouge orangé pour la cire, bleu pour la glace) ;
//  - à contre-jour, une matière mince ou translucide s'allume de l'intérieur (Barré-Brisebois et Bouchard, 2011).
// Aucune passe de plus : quelques opérations par lumière. L'intensité générale suit le réglage « Matières translucides ».
//  color : teinte de la lumière qui a traversé ; wrap : étendue du halo (0 à 1) ; through : part transmise ;
//  tight : concentration de la lueur à contre-jour.
const DIRECT = /* glsl */`#include <lights_physical_pars_fragment>
  uniform vec3 ssColor; uniform vec3 ssShape; uniform float wlSubsurface;
  void RE_Direct_Subsurface(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
    RE_Direct_Physical(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
    if (wlSubsurface <= 0.) return;
    float nl = dot(geometryNormal, directLight.direction);
    // Chaque couleur diffuse sur sa propre distance : ce qui passe le mieux va le plus loin.
    vec3 wrap = ssShape.x * ssColor;
    vec3 spread = max(vec3(0.), (nl + wrap) / ((1. + wrap) * (1. + wrap)) - saturate(nl));
    vec3 bent = normalize(directLight.direction + geometryNormal * .35);
    float behind = pow(saturate(dot(geometryViewDir, -bent)), ssShape.z) * ssShape.y;
    vec3 enter = directLight.color * BRDF_Lambert(material.diffuseColor) * wlSubsurface;
    reflectedLight.directDiffuse += enter * (spread + behind * ssColor);
  }
  #undef RE_Direct
  #define RE_Direct RE_Direct_Subsurface`;

export const SUBSURFACE = {
  wax: { color: 0xffb070, wrap: .55, through: .9, tight: 2.5 },
  ice: { color: 0x9fd4ff, wrap: .5, through: 1.4, tight: 4 },
  sugar: { color: 0xffe2c4, wrap: .45, through: .5, tight: 2.5 },
  paper: { color: 0xffcf96, wrap: .35, through: 1, tight: 2 },
  cloth: { color: 0xff8a70, wrap: .25, through: .45, tight: 2 }
};

export function subsurface(material, kind) {
  const { color, wrap, through, tight } = typeof kind === 'string' ? SUBSURFACE[kind] : kind;
  const uniforms = { ssColor: { value: new THREE.Color(color) }, ssShape: { value: new THREE.Vector3(wrap, through, tight) }, wlSubsurface: effectUniforms.wlSubsurface };
  const previous = material.onBeforeCompile, previousKey = material.customProgramCacheKey;
  // Un crochet déjà posé entre dans la clé, même si son auteur n'en a pas donné une.
  const own = Object.hasOwn(material, 'customProgramCacheKey') ? () => previousKey.call(material) : () => previous.toString();
  material.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_pars_fragment>', DIRECT);
  };
  material.customProgramCacheKey = () => `${own()}|wl-subsurface`;
  material.userData.subsurface = uniforms;
  return material;
}
