// Incandescence du lit de braises (morceaux de charbon et lit de cendres) : croûte mate noire ou
// gris anthracite, fissurée en cellules (Voronoï 3D, distance au bord = fissure) dont le fond
// luit rouge-orange. La chaleur se concentre sous les morceaux et dans les interstices (faces
// tournées vers le bas), et au centre du foyer ; elle respire lentement, fissure par fissure.
// Le dessus des morceaux se poudre de cendre gris clair. Le matériau (Lambert : pas de
// spéculaire) garde son éclairage et ses ombres ; l'albédo et l'émission sont remplacés.
//
// Options :
//  - scale, crackWidth : taille des cellules et largeur des fissures ;
//  - gain : niveau d'émission (sous l'exposition du feu : trop fort, l'orange sature en blanc
//    après le tone mapping et le bloom) ;
//  - heatAttribute : attribut de sommet « emberHeat » (0–1) qui module la chaleur ;
//  - ash : morceaux de charbon (couleur d'instance : sombre = charbon, gris = cendre éteinte) ;
//    sinon, surface plane de cendre (lit sous les morceaux).
// Le centre et l'étendue du foyer se déduisent de la boîte englobante de l'objet rendu.

const noiseChunk = `
  float emberHash(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  vec3 emberHash3(vec3 p) { return vec3(emberHash(p), emberHash(p + 17.3), emberHash(p + 41.9)); }
  float emberNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(emberHash(i), emberHash(i + vec3(1,0,0)), f.x), mix(emberHash(i + vec3(0,1,0)), emberHash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(emberHash(i + vec3(0,0,1)), emberHash(i + vec3(1,0,1)), f.x), mix(emberHash(i + vec3(0,1,1)), emberHash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  // Voronoï 3D en une passe (3×3×3) : x = F2 − F1 (≈ 2 × distance au bord), y = id de cellule,
  // z = id de la fissure (paire des deux cellules les plus proches).
  vec3 emberCells(vec3 p) {
    vec3 n = floor(p), f = fract(p);
    float d1 = 8.0, d2 = 8.0, id1 = 0.0, id2 = 0.0;
    for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec3 c = n + vec3(i, j, k), r = vec3(i, j, k) + emberHash3(c) - f;
      float d = dot(r, r), id = emberHash(c + 7.7);
      if (d < d1) { d2 = d1; id2 = id1; d1 = d; id1 = id; }
      else if (d < d2) { d2 = d; id2 = id; }
    }
    return vec3(sqrt(d2) - sqrt(d1), id1, fract((id1 + id2) * 7.31 + id1 * id2 * 3.7));
  }
`;

export function applyEmberGlow(material, { scale = 9, crackWidth = .5, gain = 1, heatAttribute = false, ash = false } = {}) {
  const uniforms = {
    emberTime: { value: 0 }, emberScale: { value: scale }, emberCrack: { value: crackWidth }, emberGain: { value: gain },
    emberCenter: { value: [0, 0, 0] }, emberHalf: { value: [1, 1, 1] },
  };
  material.userData.ember = uniforms;
  // Centre et demi-étendue du foyer (repère de l'objet), mesurés au premier rendu.
  const previousRender = material.onBeforeRender;
  material.onBeforeRender = function (renderer, scene, camera, geometry, object, group) {
    previousRender?.call(this, renderer, scene, camera, geometry, object, group);
    if (object.userData.emberBox) return;
    let box = null;
    if (object.isInstancedMesh) { object.computeBoundingBox(); box = object.boundingBox; }
    else { geometry.boundingBox ?? geometry.computeBoundingBox(); box = geometry.boundingBox; }
    if (!box) return;
    const c = uniforms.emberCenter.value, h = uniforms.emberHalf.value;
    c[0] = (box.min.x + box.max.x) / 2; c[1] = (box.min.y + box.max.y) / 2; c[2] = (box.min.z + box.max.z) / 2;
    h[0] = (box.max.x - box.min.x) / 2; h[1] = (box.max.y - box.min.y) / 2; h[2] = (box.max.z - box.min.z) / 2;
    object.userData.emberBox = true;
  };
  // Conserve un crochet déjà posé (détail de surface des textures procédurales).
  const previous = Object.hasOwn(material, 'onBeforeCompile') ? material.onBeforeCompile : null;
  const previousKey = Object.hasOwn(material, 'customProgramCacheKey') ? material.customProgramCacheKey.call(material) : '';
  material.onBeforeCompile = (shader, renderer) => {
    previous?.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vEmberPosition;
        varying vec3 vEmberPlace;
        varying float vEmberUp;
        varying float vEmberHeat;
        ${heatAttribute ? 'attribute float emberHeat;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        // Motif attaché au morceau (repère local), position dans le foyer (repère de l'objet).
        vEmberPosition = transformed;
        vEmberPlace = transformed;
        vec4 emberNormal = vec4(objectNormal, 0.0);
        #ifdef USE_INSTANCING
          vEmberPlace = (instanceMatrix * vec4(transformed, 1.0)).xyz;
          emberNormal = instanceMatrix * emberNormal;
        #endif
        vEmberUp = normalize((modelMatrix * emberNormal).xyz).y;
        vEmberHeat = ${heatAttribute ? 'emberHeat' : '1.0'};`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vEmberPosition;
        varying vec3 vEmberPlace;
        varying float vEmberUp;
        varying float vEmberHeat;
        uniform float emberTime, emberScale, emberCrack, emberGain;
        uniform vec3 emberCenter, emberHalf;
        ${noiseChunk}
        float emberHeatLevel;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 p = vEmberPosition;
          // Centralité dans le foyer : 1 au cœur, 0 au bord (axes plats ignorés).
          float big = max(emberHalf.x, max(emberHalf.y, emberHalf.z));
          vec3 axes = step(big * .25, emberHalf);
          vec3 q = (vEmberPlace - emberCenter) / max(emberHalf, vec3(1e-4)) * axes;
          float center = 1.0 - smoothstep(.15, 1.0, length(q));
          vec3 cells = emberCells(p * emberScale * ${ash ? '2.5' : '.6'} + (vec3(emberNoise(p * emberScale), emberNoise(p * emberScale + 9.1), emberNoise(p * emberScale + 23.4)) - .5) * .7);
          float edge = cells.x * .5;
          float open = .35 + 1.0 * emberNoise(p * emberScale * 1.7 + 3.0);
          float crack = 1.0 - smoothstep(.0, emberCrack * .12 * open, edge);
          float core = 1.0 - smoothstep(.0, emberCrack * .04 * open, edge);
          // Intensité propre à chaque fissure ; certaines sont refermées.
          float lit = smoothstep(.15, .5, cells.z) * smoothstep(.2, .45, emberNoise(p * emberScale * .8 + 21.0));
          // Respiration lente : vague advectée + déphasage par cellule.
          float wave = emberNoise(vEmberPlace * 4.0 + vec3(emberTime * .08, -emberTime * .05, emberTime * .1));
          float breath = .55 + .45 * sin(emberTime * (.3 + .35 * cells.y) + cells.y * 6.2831853);
          float pulse = mix(wave, breath, .4);
          float up = vEmberUp;
          float heat;
          ${ash ? `
          // Charbon (couleur d'instance sombre) ou morceau de cendre éteint (gris).
          float lum = 0.0;
          #ifdef USE_COLOR
            lum = vColor.g;
          #endif
          float ashy = smoothstep(.06, .14, lum);
          // Dessous des morceaux et faces latérales tournées vers les interstices : plus chauds.
          // Bas des morceaux (près de la sole) : hauteur relative dans le lit de braises.
          float low = 1.0 - smoothstep(-.6, .5, (vEmberPlace.y - emberCenter.y) / max(emberHalf.y, 1e-3));
          float under = max(smoothstep(.45, -.5, up), low * smoothstep(.6, .0, up) * .8);
          // Cendre poudreuse sur le dessus, par plaques.
          float dust = smoothstep(.4, .9, up) * smoothstep(.5, .78, emberNoise(p * emberScale * 3.0 + 5.0)) * (1.0 - crack * .8);
          dust = max(dust, ashy);
          // Albédo : charbon noir mat légèrement bleuté (compense l'orange du feu), cendre gris clair.
          vec3 coal = vec3(.0065, .0068, .0075) * (.75 + .5 * cells.y);
          vec3 ashColor = vec3(.045, .047, .052) * (.85 + .3 * emberNoise(p * emberScale * 6.0));
          diffuseColor.rgb = mix(coal, ashColor, dust) * (1.0 - .7 * crack * (1.0 - dust));
          float base = (1.0 - .9 * ashy) * vEmberHeat * (.03 + .97 * under) * (.2 + .8 * center);
          // Taches informes et grenues : les fentes ne luisent que là où la braise est vive, sans
          // jamais dessiner un réseau continu.
          float blot = smoothstep(.45, .72, emberNoise(p * emberScale * 1.9 + 61.0) * .7 + emberNoise(p * emberScale * 6.0) * .3);
          float speck = .4 + .6 * emberNoise(p * emberScale * 11.0 + wave * 2.0);
          heat = ((crack * .16 + core * .18) * lit * blot * (.55 + .8 * pulse)) * base * (1.0 - .85 * dust)
            // Cœur du lit : des faces entières rougeoient, même vues de côté.
            + blot * speck * (.5 + .7 * under) * (.3 + .7 * center) * (.6 + .8 * pulse) * vEmberHeat * (1.0 - ashy) * (1.0 - .7 * dust) * 1.1;
          ` : `
          // Lit de cendres vu dans les interstices : plaques incandescentes au centre, fissures autour.
          float hotPatch = smoothstep(.35, .75, emberNoise(p * emberScale * .25 + vec3(0.0, emberTime * .03, 0.0)));
          // Cendre poudreuse : grain et mottes, sans craquelures dessinées.
          float grain = emberNoise(p * emberScale * 1.6) * .6 + emberNoise(p * emberScale * 6.0) * .4;
          diffuseColor.rgb *= .35 + 1.25 * grain;
          float blot = smoothstep(.55, .8, emberNoise(p * emberScale * .7 + 13.0) * .65 + emberNoise(p * emberScale * 3.0) * .35);
          heat = (blot * hotPatch * 2.0 * (.5 + .8 * pulse) + hotPatch * .12)
            * vEmberHeat * (.08 + .92 * center * center);
          `}
          emberHeatLevel = clamp(heat, 0.0, 1.1);
        }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        {
          // Occlusion du lit de braises : la flamme toute proche inonderait les morceaux (chute en
          // 1/d²) et les blanchirait ; l'éclairement reçu est comprimé, l'albédo garde le contraste
          // charbon / cendre.
          vec3 irradiance = reflectedLight.directDiffuse / max(diffuseColor.rgb, vec3(1e-4));
          float e = dot(irradiance, vec3(.2126, .7152, .0722));
          reflectedLight.directDiffuse *= 1.0 / (1.0 + e);
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          float heat = emberHeatLevel;
          // Rampe du corps noir : rouge sombre (≈ 900 K) → orange (≈ 1 200 K) → jaune (≈ 1 400 K).
          vec3 color = mix(vec3(.3, .018, .002), vec3(1.0, .26, .03), smoothstep(.05, .55, heat));
          color = mix(color, vec3(1.0, .52, .12), smoothstep(.65, 1.1, heat));
          float level = max(max(emissive.r, emissive.g), emissive.b) * emberGain;
          totalEmissiveRadiance = color * level * (.5 * heat + 1.4 * heat * heat);
        }`);
  };
  material.customProgramCacheKey = () => `${previousKey}|ember-glow2:${heatAttribute ? 1 : 0}${ash ? 1 : 0}`;
  material.needsUpdate = true;
  return material;
}

export function updateEmberGlow(material, time) {
  const uniforms = material?.userData.ember;
  if (uniforms) uniforms.emberTime.value = time % 3600;
}
