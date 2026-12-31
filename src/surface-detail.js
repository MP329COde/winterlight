import * as THREE from 'three';
import { snowCoverUniforms } from './snow-accumulation.js';
import { NOISE_GLSL } from './shader-noise.js';
import { effectUniforms } from './render-effects.js';

// Détail de surface injecté dans les shaders PBR de three.js : les textures procédurales
// (1024 px au plus) restent nettes de près et ne se répètent plus visiblement de loin.
//  - variation macro : teinte modulée par un bruit de gradient en volume (espace monde), sans étirement sur les
//    parois verticales ni motif de grille ;
//  - rugosité : son propre bruit, indépendant de la teinte. Zones polies par l'usage, zones ternies, et un grain
//    fin de près : un reflet n'est jamais uniforme sur une vraie matière ;
//  - micro-relief : bruit haute fréquence en espace UV, atténué selon la taille du pixel
//    (fwidth) pour ne jamais scintiller ni crénelé à distance ;
//  - anti-répétition : deux lectures décalées mélangées selon un bruit (matières organiques).
// Les paramètres passent par des uniformes : un seul programme pour toutes les matières.

const COMMON = /* glsl */`
uniform vec4 wlDetail; // x: macro, y: micro-relief, z: fréquence du micro-relief, w: anti-répétition
uniform float wlSurface; // réglage « Relief des matières » (render-effects.js)
varying vec3 wlWorldPos;
${NOISE_GLSL}
float wlHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float wlNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
  return mix(mix(wlHash(i), wlHash(i + vec2(1, 0)), u.x), mix(wlHash(i + vec2(0, 1)), wlHash(i + vec2(1, 1)), u.x), u.y);
}
float wlFbm(vec2 p) { return .5 * wlNoise(p) + .3 * wlNoise(p * 2.03 + 17.1) + .2 * wlNoise(p * 4.01 + 5.7); }
vec4 wlSample(sampler2D tex, vec2 uv) {
  if (wlDetail.w <= 0.) return texture2D(tex, uv);
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  float k = wlNoise(uv * .37) * 6.;
  float i = floor(k), f = fract(k);
  vec4 a = textureGrad(tex, uv + sin(vec2(3., 7.) * i), dx, dy);
  vec4 b = textureGrad(tex, uv + sin(vec2(3., 7.) * (i + 1.)), dx, dy);
  return mix(a, b, smoothstep(.25, .75, f));
}
`;

export function surfaceDetail({ macro = .1, micro = .3, frequency = 24, antiTile = false } = {}) {
  const detail = { value: new THREE.Vector4(macro, micro, frequency, antiTile ? 1 : 0) };
  return {
    onBeforeCompile(shader) {
      shader.uniforms.wlDetail = detail;
      shader.uniforms.wlSurface = effectUniforms.wlSurface;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 wlWorldPos;')
        .replace('#include <project_vertex>', `#include <project_vertex>
          vec4 wlP = vec4(transformed, 1.);
          #ifdef USE_INSTANCING
            wlP = instanceMatrix * wlP;
          #endif
          wlWorldPos = (modelMatrix * wlP).xyz;`);
      const chunk = name => THREE.ShaderChunk[name].replaceAll('texture2D( map,', 'wlSample( map,')
        .replaceAll('texture2D( normalMap,', 'wlSample( normalMap,').replaceAll('texture2D( roughnessMap,', 'wlSample( roughnessMap,');
      let fragment = shader.fragmentShader.replace('#include <common>', `#include <common>\n${COMMON}`);
      fragment = fragment
        .replace('#include <map_fragment>', `${chunk('map_fragment')}
          vec2 wlPatinaAt = wlPatina(wlWorldPos * .8);
          float wlMacro = .4 * wlPatinaAt.x + .22 * wlPatinaAt.y;
          diffuseColor.rgb *= 1. + wlDetail.x * wlSurface * wlMacro * vec3(1.05, 1., .92);`)
        .replace('#include <roughnessmap_fragment>', `${chunk('roughnessmap_fragment')}
          #if defined( WL_STONE_ROUGHNESS ) && defined( USE_COLOR_ALPHA )
            roughnessFactor *= vColor.a; // moellons : une rugosité par pierre
          #endif
          {
            float wlWorn = smoothstep(-.3, .45, wlPatinaAt.y * .8 - wlPatinaAt.x * .35) - .5;
            float wlGrain = 0.;
            #ifdef USE_MAP
              vec2 wlGrainUv = vMapUv * wlDetail.z * 3.;
              float wlGrainFade = 1. - smoothstep(.25, .9, length(fwidth(wlGrainUv)));
              if (wlGrainFade > 0.) wlGrain = (wlNoise(wlGrainUv) - .5) * wlGrainFade;
            #endif
            roughnessFactor = clamp(roughnessFactor * (1. + wlDetail.x * wlSurface * (1.1 * wlWorn + .9 * wlGrain)), .04, 1.);
          }`)
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
          #if defined( WL_STONE_ROUGHNESS ) && defined( USE_COLOR_ALPHA )
            // Joints profonds et suie : presque aucun reflet, même tout près des flammes.
            float wlOpen = smoothstep(.02, .3, vColor.g);
            material.specularColor *= wlOpen; material.specularF90 *= wlOpen;
          #endif`)
        .replace('#include <normal_fragment_maps>', `${chunk('normal_fragment_maps')}
          #ifdef USE_MAP
          if (wlDetail.y > 0.) {
            vec2 wlUv = vMapUv * wlDetail.z;
            // Atténuation par la taille du pixel : pas de relief plus fin que l'écran.
            float wlFade = 1. - smoothstep(.25, .9, length(fwidth(wlUv)));
            if (wlFade > 0.) {
              float h = wlFbm(wlUv);
              vec2 dh = vec2(dFdx(h), dFdy(h)) * wlDetail.y * wlSurface * wlFade * .004; // relief de quelques millimètres
              vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
              vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
              float det = dot(sx, r1);
              if (abs(det) > 1e-8) normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2));
            }
          }
          #endif`);
      shader.fragmentShader = fragment;
    },
    customProgramCacheKey() { return 'wl-surface-detail'; }
  };
}

// Paramètres par matière : les motifs structurés (planches, tissages, maçonnerie) ne
// reçoivent pas d'anti-répétition, qui dédoublerait leurs joints.
export const surfaceProfiles = {
  planks: { macro: .14, micro: .18, frequency: 18 },
  stone: { macro: .2, micro: .35, frequency: 10 },
  plaster: { macro: .12, micro: .3, frequency: 14, antiTile: true },
  bark: { macro: .16, micro: .35, frequency: 9, antiTile: true },
  snow: { macro: .08, micro: .25, frequency: 22, antiTile: true },
  fabric: { macro: .05, micro: .06, frequency: 40 },
  wool: { macro: .07, micro: .08, frequency: 30 },
  knit: { macro: .05, micro: .06, frequency: 34 }, curlywool: { macro: .08, micro: .1, frequency: 30 },
  felt: { macro: .06, micro: .08, frequency: 36 }, velour: { macro: .08, micro: .04, frequency: 40 },
  leather: { macro: .1, micro: .08, frequency: 24 }, veinedstone: { macro: .08, micro: .03, frequency: 16 },
  wicker: { macro: .08, micro: .08, frequency: 20 },
  paper: { macro: .03, micro: .04, frequency: 30 },
  wallpaper: { macro: .06, micro: .05, frequency: 26 }
};

// Ombrage du feuillage des conifères :
//  - snow : neige posée sur les faces visibles orientées vers le haut (normale monde, irrégulière) ;
//  - translucency : lumière transmise à travers les aiguilles en contre-jour (lune, feu) ;
//  - silver : revers argenté des aiguilles (sapin de Nordmann), visible sur les faces tournées vers le bas ;
//  - variation : teinte propre à chaque instance (arbre ou pousse) pour casser l'uniformité.
export function foliageShading(material, { snow = 0, translucency = .3, silver = 0, variation = .1, windward = 0 } = {}) {
  const foliage = { value: new THREE.Vector4(snow, translucency, silver, variation) };
  const plastered = { value: windward };
  material.userData.foliage = foliage;
  const previous = Object.hasOwn(material, 'onBeforeCompile') ? material.onBeforeCompile : null;
  const previousKey = Object.hasOwn(material, 'customProgramCacheKey') ? material.customProgramCacheKey.call(material) : '';
  material.onBeforeCompile = (shader, renderer) => {
    shader.uniforms.wlFoliage = foliage;
    shader.uniforms.wlWindward = plastered;
    Object.assign(shader.uniforms, snowCoverUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float wlRand;\nvarying vec3 wlFoliagePos;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wlFp = vec4(transformed, 1.);
        wlRand = .5;
        #ifdef USE_INSTANCING
          wlFp = instanceMatrix * wlFp;
          wlRand = fract(sin(dot(instanceMatrix[3].xyz, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        #endif
        wlFoliagePos = (modelMatrix * wlFp).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec4 wlFoliage;
        uniform float wlWindward, snowCoverage;
        varying float wlRand;
        varying vec3 wlFoliagePos;
        float wlFHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        float wlFNoise(vec3 p) {
          vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
          return mix(mix(mix(wlFHash(i), wlFHash(i + vec3(1, 0, 0)), f.x), mix(wlFHash(i + vec3(0, 1, 0)), wlFHash(i + vec3(1, 1, 0)), f.x), f.y),
                     mix(mix(wlFHash(i + vec3(0, 0, 1)), wlFHash(i + vec3(1, 0, 1)), f.x), mix(wlFHash(i + vec3(0, 1, 1)), wlFHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
        }`)
      .replace('#include <lights_physical_fragment>', `
        {
          vec3 wlN = normalize((vec4(normal, 0.) * viewMatrix).xyz);
          float v = (wlRand - .5) * wlFoliage.w;
          diffuseColor.rgb *= 1. + v * vec3(1.25, 1., .7);
          float silverMask = wlFoliage.z * smoothstep(.05, -.65, wlN.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.3, 1.45, 1.5) + vec3(.025, .035, .045), silverMask);
          float wlPatch = wlFNoise(wlFoliagePos * 5.) * .6 + wlFNoise(wlFoliagePos * 17.) * .4;
          // Couverture (snowCoverage) : givre léger sur les rameaux quand la neige commence, branches chargées à pleine couverture.
          float snowMask = wlFoliage.x * mix(.25, 1., snowCoverage) * smoothstep(mix(.85, .25, snowCoverage), mix(1., .7, snowCoverage), wlN.y + (wlPatch - .5) * .6);
          // Neige plaquée par le vent sur la face exposée des troncs (vent d’ouest, face exposée vers la vue).
          snowMask = max(snowMask, wlWindward * smoothstep(.6, .95, dot(wlN, normalize(vec3(-.7, 0., .7))) + (wlPatch - .5) * .8));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .9, .96), snowMask);
          roughnessFactor = mix(roughnessFactor, .74, snowMask);
        }
        #include <lights_physical_fragment>`)
      .replace('#include <opaque_fragment>', `
        if (wlFoliage.y > 0.) {
          vec3 wlV = normalize(vViewPosition);
          vec3 wlT = vec3(0.);
          #if NUM_DIR_LIGHTS > 0
            vec3 wlL = directionalLights[0].direction;
            wlT += directionalLights[0].color * saturate(dot(-normal, wlL)) * (.35 + .65 * pow(saturate(dot(wlL, -wlV)), 4.));
          #endif
          #if NUM_POINT_LIGHTS > 0
            vec3 wlD = pointLights[0].position + vViewPosition;
            float wlDist = length(wlD);
            vec3 wlPL = wlD / max(wlDist, 1e-4);
            wlT += pointLights[0].color * getDistanceAttenuation(wlDist, pointLights[0].distance, pointLights[0].decay)
              * saturate(dot(-normal, wlPL)) * (.35 + .65 * pow(saturate(dot(wlPL, -wlV)), 4.));
          #endif
          outgoingLight += diffuseColor.rgb * wlT * wlFoliage.y;
        }
        #include <opaque_fragment>`);
    previous?.call(material, shader, renderer);
  };
  material.customProgramCacheKey = () => `${previousKey}|wl-foliage`;
  material.userData.windward = plastered;
  return material;
}
