import * as THREE from 'three';
import { boughAtlas } from './forest-tree-texture.js';
import { foliageShading } from './surface-detail.js';
import { snowCoverUniforms } from './snow-accumulation.js';

// La teinte propre à chaque arbre ne doit colorer ni l'écorce ni la neige : seule l'ombre du sommet reste.
const UNTINTED = `
  #if defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)
    vColor = vec3(1.);
  #endif
  #ifdef USE_COLOR
    vColor *= color;
  #endif`;

function chain(material, key, edit) {
  const previous = material.onBeforeCompile, previousKey = material.customProgramCacheKey.call(material);
  material.onBeforeCompile = (shader, renderer) => { previous.call(material, shader, renderer); edit(shader); };
  material.customProgramCacheKey = () => `${previousKey}|${key}`;
  return material;
}

export function createForestTreeMaterials(textures) {
  const needles = new THREE.MeshStandardMaterial({ map: boughAtlas(), vertexColors: true, alphaTest: .4, alphaToCoverage: true,
    side: THREE.DoubleSide, roughness: .85, envMapIntensity: .5 });
  // Lumière de la lune qui traverse les bouts de rameaux ; la poudre est posée ci-dessous, en mouchetures.
  foliageShading(needles, { snow: 0, translucency: .35, silver: .06, variation: .3 });
  chain(needles, 'forest-needles', shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', `
      {
        // Poudre : grains pris entre les aiguilles des faces tournées vers le ciel, par bouffées ; un voile
        // uniforme donnait des plaques grises. Au loin, seule la moyenne des grains subsiste.
        float up = (vec4(normal, 0.) * viewMatrix).y, wide = length(fwidth(wlFoliagePos));
        float powder = snowCoverage * smoothstep(.35, .9, up);
        if (powder > .01) {
          float speck = wide > .02 ? .24 : mix(smoothstep(.52, .72, wlFNoise(wlFoliagePos * 75.)), .24, smoothstep(.004, .02, wide));
          powder *= smoothstep(.35, .75, wlFNoise(wlFoliagePos * 6.)) * speck;
        }
        diffuseColor.rgb = mix(diffuseColor.rgb * (.75 + .5 * wlFNoise(wlFoliagePos * 14.)), vec3(.72, .8, .92), powder * .6);
      }
      #include <lights_physical_fragment>`);
  });
  const bark = chain(new THREE.MeshStandardMaterial({ ...textures.pbr('bark', {}, [1, 1]), vertexColors: true, roughness: 1, envMapIntensity: .4 }),
    'forest-bark-2', shader => { shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', UNTINTED); });
  return { needles, bark, snow: createForestSnowMaterial() };
}

// Neige en volume des rameaux : bord effrité, relief grumeleux, ombres bleutées.
export function createForestSnowMaterial() {
  const snow = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: .85, side: THREE.DoubleSide, envMapIntensity: .55 });
  return chain(snow, 'forest-snow', shader => {
    Object.assign(shader.uniforms, snowCoverUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 fsPos;\nvarying vec2 fsEdge;')
      .replace('#include <color_vertex>', UNTINTED)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 fsP = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          fsP = instanceMatrix * fsP;
        #endif
        fsPos = (modelMatrix * fsP).xyz; fsEdge = uv;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 fsPos; varying vec2 fsEdge; uniform float snowCoverage;
        float fsHash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float fsNoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
          return mix(mix(mix(fsHash(i), fsHash(i + vec3(1,0,0)), f.x), mix(fsHash(i + vec3(0,1,0)), fsHash(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(fsHash(i + vec3(0,0,1)), fsHash(i + vec3(1,0,1)), f.x), mix(fsHash(i + vec3(0,1,1)), fsHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
        float fsLump(vec3 p) { return fsNoise(p * 11.) * .6 + fsNoise(p * 33.) * .4; }`)
      .replace('#include <alphatest_fragment>', `
        // Bord déchiqueté : la neige s'effrite entre les aiguilles ; elle disparaît quand la couverture baisse.
        float fsL = fsLump(fsPos);
        // Au bord, les aiguilles percent le paquet : grain fin, éteint quand il devient plus petit que le pixel.
        float fsFray = (fsNoise(fsPos * 120.) - .5) * .55 * (1. - smoothstep(.004, .016, length(fwidth(fsPos))));
        if (fsEdge.x + fsFray * fsEdge.x > .42 + fsL * .95 - (1. - snowCoverage) * 1.1) discard;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          // Relief grumeleux : pente du bruit en espace monde, fondue quand elle devient plus fine que le pixel.
          float fade = 1. - smoothstep(.008, .045, length(fwidth(fsPos)));
          if (fade > .01) {
            vec3 g = vec3(fsNoise((fsPos + vec3(.012, 0., 0.)) * 19.), fsNoise((fsPos + vec3(0., .012, 0.)) * 19.), fsNoise((fsPos + vec3(0., 0., .012)) * 19.)) - fsNoise(fsPos * 19.);
            vec3 h = vec3(fsNoise((fsPos + vec3(.005, 0., 0.)) * 55.), fsNoise((fsPos + vec3(0., .005, 0.)) * 55.), fsNoise((fsPos + vec3(0., 0., .005)) * 55.)) - fsNoise(fsPos * 55.);
            normal = normalize(normal - (viewMatrix * vec4(g * 1.5 + h * .6, 0.)).xyz * fade);
          }
        }`)
      .replace('#include <opaque_fragment>', `
        // Lumière diffusée dans l'épaisseur : l'ombre d'un coussin de neige est bleue, jamais grise.
        outgoingLight = outgoingLight * vec3(.86, .92, 1.) + diffuseColor.rgb * vec3(.10, .16, .27) * (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse);
        #include <opaque_fragment>`);
  });
}
