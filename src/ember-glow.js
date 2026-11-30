// Incandescence des braises et des bûches : une croûte charbonneuse sombre parcourue de
// craquelures qui luisent, avec des points chauds qui respirent lentement.
// Le matériau PBR standard est conservé (éclairage, ombres) ; seule l'émission est remplacée.
//
// Options :
//  - scale, crackWidth : taille des cellules de charbon et largeur des craquelures ;
//  - gain : niveau d'émission (le charbon incandescent reste sous l'exposition du feu :
//    trop fort, l'orange sature en rose pâle après le tone mapping) ;
//  - heatAttribute : attribut de sommet « emberHeat » (0–1) qui module la chaleur (bûches :
//    dessous et face tournée vers les flammes plus chauds que le dessus et les extrémités) ;
//  - ash : la couleur d'instance (gris clair) désigne la cendre, qui ne luit presque plus.

const noiseChunk = `
  float emberHash(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float emberNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(emberHash(i), emberHash(i + vec3(1,0,0)), f.x), mix(emberHash(i + vec3(0,1,0)), emberHash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(emberHash(i + vec3(0,0,1)), emberHash(i + vec3(1,0,1)), f.x), mix(emberHash(i + vec3(0,1,1)), emberHash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
`;

export function applyEmberGlow(material, { scale = 9, crackWidth = .5, gain = 1, heatAttribute = false, ash = false } = {}) {
  const uniforms = { emberTime: { value: 0 }, emberScale: { value: scale }, emberCrack: { value: crackWidth }, emberGain: { value: gain } };
  material.userData.ember = uniforms;
  // Conserve un crochet déjà posé (détail de surface des textures procédurales).
  const previous = Object.hasOwn(material, 'onBeforeCompile') ? material.onBeforeCompile : null;
  const previousKey = Object.hasOwn(material, 'customProgramCacheKey') ? material.customProgramCacheKey.call(material) : '';
  material.onBeforeCompile = (shader, renderer) => {
    previous?.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vEmberPosition;
        varying float vEmberHeat;
        ${heatAttribute ? 'attribute float emberHeat;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vEmberPosition = transformed;
        vEmberHeat = ${heatAttribute ? 'emberHeat' : '1.0'};
        #ifdef USE_INSTANCING
          vEmberPosition = (instanceMatrix * vec4(transformed, 1.0)).xyz;
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vEmberPosition;
        varying float vEmberHeat;
        uniform float emberTime, emberScale, emberCrack, emberGain;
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
          float flicker = emberNoise(vEmberPosition * 7.0 + vec3(emberTime * .9, 0.0, -emberTime * .6));
          float mask = vEmberHeat;
          ${ash ? `#if defined( USE_COLOR ) || defined( USE_INSTANCING_COLOR )
            // Cendre grise : elle ne luit plus qu'en quelques points.
            mask *= 1.0 - .85 * smoothstep(.08, .22, vColor.g);
          #endif` : ''}
          float heat = clamp((crack * (.5 + .75 * breath) + .25 * breath * breath) * mask * (.85 + .3 * flicker), 0.0, 1.0);
          // Rampe du corps noir : rouge sombre (≈ 900 K) → orange (≈ 1 200 K) → jaune (≈ 1 400 K).
          vec3 color = mix(vec3(.42, .03, .004), vec3(1.0, .36, .05), smoothstep(.0, .6, heat));
          color = mix(color, vec3(1.0, .62, .2), smoothstep(.6, 1.0, heat));
          float level = max(max(emissive.r, emissive.g), emissive.b) * emberGain;
          totalEmissiveRadiance = color * level * (.04 * mask + 2.6 * heat * heat);
        }`);
  };
  material.customProgramCacheKey = () => `${previousKey}|ember-glow:${heatAttribute ? 1 : 0}${ash ? 1 : 0}`;
  material.needsUpdate = true;
  return material;
}

export function updateEmberGlow(material, time) {
  const uniforms = material?.userData.ember;
  if (uniforms) uniforms.emberTime.value = time % 3600;
}
