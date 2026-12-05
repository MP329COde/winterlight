import * as THREE from 'three';
import { createForestScene, mountainGeometry } from './forest-scene.js';
import { enhanceMaterial } from './materials.js';
import { fbm } from './textures.js';
import { decorParams, resolveDecorSettings } from './decor-models.js';

// Nuages : couche de bruit fractal à plusieurs octaves, densité épaisse au centre,
// bords éclairés par la lune (diffusion avant) et dérive lente.
const cloudVertex = `
  varying vec2 uv0;
  void main() {
    uv0 = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const cloudFragment = `
  varying vec2 uv0;
  uniform float time;
  uniform vec3 moonUv;
  uniform vec3 litColor, shadeColor;
  uniform int cloudStyle;
  // Modèle de nuages : couverture (décale le seuil de densité), opacité et vitesse de dérive.
  uniform float coverage, cloudOpacity, cloudSpeed;
  #define T (time * cloudSpeed)
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.0-2.0*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x), mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);
  }
  float fbm(vec2 p) { float s = 0.0, a = .5; for (int i = 0; i < 6; i++) { s += a*noise(p); p = p*2.03 + vec2(1.7, 9.2); a *= .5; } return s; }
  float density(vec2 uv) {
    vec2 p = uv * vec2(7.0, 2.6) + vec2(T*.010, 0.0);
    if (cloudStyle == 1) p = vec2(p.x*.62 + p.y*.9, p.y*3.4);
    if (cloudStyle == 2) p = vec2(p.x*1.55, p.y*1.4 + .25*sin(p.x*3.0));
    vec2 warp = vec2(fbm(p + T*.004), fbm(p + 5.2));
    float shift = (coverage - 1.0) * .2;
    float d = smoothstep(.42 - shift, .78 - shift, fbm(p + warp*.9));
    return cloudStyle == 1 ? .57*d : d;
  }
  void main() {
    float fade = smoothstep(0., .25, uv0.y) * (1.-smoothstep(.7, 1., uv0.y)) *
      smoothstep(0., .12, uv0.x) * (1.-smoothstep(.88, 1., uv0.x));
    float d = density(uv0);
    // Ombrage approximatif : échantillon décalé vers la lune.
    vec2 toMoon = normalize(moonUv.xy - uv0) * .025;
    float occlusion = density(uv0 + toMoon);
    float lit = clamp(1.0 - occlusion*.85, 0.0, 1.0);
    float silver = exp(-length((uv0 - moonUv.xy) * vec2(2.5, 1.2)) * 3.5) * (1.0 - d) * 2.5;
    vec3 color = mix(shadeColor, litColor, lit) + litColor * silver * d;
    gl_FragColor = vec4(color, min(1.0, d * fade * .65 * cloudOpacity));
  }
`;

export function createWinterNightScene(scene, options = {}) {
  const landscape = createForestScene(scene, { ...options, night: true });
  const { textures } = options;
  const rockSet = textures.pbr('stone', { tone: [.24, .25, .28], cells: 10, seed: 51 }, [18, 6]);
  const rock = enhanceMaterial(new THREE.MeshStandardMaterial({
    ...rockSet, roughness: .95, normalScale: new THREE.Vector2(1.5, 1.5)
  }), { snowCover: 1, snowColor: 0xb8c6da, glints: 0 });
  // Limite des neiges (modèle de montagnes) : snowFloor = altitude monde sous laquelle la neige
  // disparaît, snowBoost = abaissement du seuil de pente (plus de neige). Neutres : -1e4 et 0.
  const snowLine = { snowFloor: { value: -1e4 }, snowBoost: { value: 0 } };
  const enhancedHook = rock.onBeforeCompile, enhancedKey = rock.customProgramCacheKey;
  rock.onBeforeCompile = (shader, renderer) => {
    enhancedHook.call(rock, shader, renderer);
    Object.assign(shader.uniforms, snowLine);
    shader.fragmentShader = shader.fragmentShader
      .replace('uniform float snowCover,', 'uniform float snowFloor, snowBoost;\n        uniform float snowCover,')
      .replace('return snowCover * smoothstep(.3, .72, normalize(vWorldNormal).y + n);',
        'return snowCover * smoothstep(.3 - snowBoost, .72 - snowBoost, normalize(vWorldNormal).y + n) * smoothstep(snowFloor - 1.5, snowFloor + 1.5, vWorldPos.y);')
      // Perspective aérienne étagée : le brouillard exponentiel noyait les chaînes à 90 % (silhouettes
      // plates). La brume reste dense au pied, plus claire que la nuit (lumière lunaire diffusée),
      // et s'amincit avec l'altitude : les sommets enneigés se détachent à nouveau.
      .replace('#include <fog_fragment>', `#ifdef USE_FOG
          #ifdef FOG_EXP2
            float fogFactor = 1.0 - exp(- fogDensity * fogDensity * vFogDepth * vFogDepth);
          #else
            float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
          #endif
          float hazeLift = smoothstep(1.0, 15.0, vWorldPos.y);
          fogFactor *= mix(1.0, .68, hazeLift);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * mix(1.25, 1.0, hazeLift), fogFactor);
        #endif`);
  };
  rock.customProgramCacheKey = () => `${enhancedKey.call(rock)}|snowline`;
  const rockSnowColor = rock.userData.enhanced.snowColor.value.clone();
  const ranges = new THREE.Group(); ranges.name = 'mountain-ranges';
  const ridgeDetail = options.quality === 'low' ? .55 : 1;
  const rangeSpecs = [[0, -62, 150, 34, 15, 3], [-20, -48, 90, 22, 9, 11], [28, -50, 80, 20, 8, 19]];
  rangeSpecs.forEach(([x, z, w, d, h, seed]) => {
    const mesh = new THREE.Mesh(mountainGeometry(w, d, h, seed, 1, ridgeDetail), rock);
    mesh.position.set(x, -.3, z);
    mesh.receiveShadow = true; mesh.name = `mountain-range-${ranges.children.length + 1}`;
    ranges.add(mesh);
  });
  scene.add(ranges);

  const cloudMaterial = new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 }, moonUv: { value: new THREE.Vector3(.3, .6, 0) }, cloudStyle: { value: 0 },
      coverage: { value: 1 }, cloudOpacity: { value: 1 }, cloudSpeed: { value: 1 },
      litColor: { value: new THREE.Color(.34, .4, .52) }, shadeColor: { value: new THREE.Color(.035, .045, .07) }
    },
    vertexShader: cloudVertex, fragmentShader: cloudFragment,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false
  });
  const clouds = new THREE.Mesh(new THREE.PlaneGeometry(130, 34), cloudMaterial);
  clouds.position.set(0, 22, -58);
  clouds.rotation.x = .3;
  clouds.renderOrder = -7; clouds.userData.noAO = true; clouds.name = 'clouds';
  scene.add(clouds);
  const baseApply = landscape.applySettings;
  const cloudBaseY = clouds.position.y;
  const cloudTint = new THREE.Color();
  // Ne reconstruit les géométries de montagne que si le relief change.
  let ridgeRoughness = 1, ridgeLook = '#ffffff|1';
  function applyRidge(params) {
    for (const range of ranges.children) range.scale.y = params.height;
    if (params.roughness !== ridgeRoughness) {
      ranges.children.forEach((range, i) => {
        const [, , w, d, h, seed] = rangeSpecs[i];
        const previous = range.geometry;
        range.geometry = mountainGeometry(w, d, h, seed, params.roughness, ridgeDetail);
        previous.dispose();
      });
      ridgeRoughness = params.roughness;
    }
    const lookKey = `${params.tint}|${params.snowLine}`;
    if (lookKey !== ridgeLook) {
      const tint = new THREE.Color(params.tint);
      rock.color.copy(tint);
      rock.userData.enhanced.snowColor.value.copy(rockSnowColor).multiply(tint);
      snowLine.snowFloor.value = params.snowLine > 1 ? (params.snowLine - 1) * 10 : -1e4;
      snowLine.snowBoost.value = params.snowLine < 1 ? (1 - params.snowLine) * .5 : 0;
      ridgeLook = lookKey;
    }
  }
  return {
    ...landscape, clouds, cloudMaterial, ranges,
    applySettings(rawSettings) {
      const settings = resolveDecorSettings(rawSettings);
      baseApply(settings);
      const cloudParams = decorParams(settings, 'cloudModel');
      cloudMaterial.uniforms.coverage.value = cloudParams.coverage;
      cloudMaterial.uniforms.cloudOpacity.value = cloudParams.opacity;
      cloudMaterial.uniforms.cloudSpeed.value = cloudParams.speed;
      clouds.position.y = cloudBaseY + (cloudParams.altitude - 1) * 16;
      cloudTint.set(cloudParams.tint);
      applyRidge(decorParams(settings, 'ridgeModel'));
      cloudMaterial.uniforms.cloudStyle.value = { bank: 0, cirrus: 1, billows: 2 }[settings.cloudModel];
      ranges.visible = settings.ridgeModel !== 'none';
      for (const range of ranges.children) {
        range.morphTargetInfluences[0] = Number(settings.ridgeModel === 'foothills');
        range.morphTargetInfluences[1] = Number(settings.ridgeModel === 'needles');
      }
      const mood = settings.skyMood;
      const lit = mood === 'dusk' ? [.9, .5, .35] : mood === 'blueHour' ? [.45, .52, .7] : [.3, .36, .48];
      cloudMaterial.uniforms.litColor.value.setRGB(...lit).multiplyScalar(.6 + .4 * settings.moonLight).multiply(cloudTint);
      cloudMaterial.uniforms.shadeColor.value.setRGB(...(mood === 'night' ? [.03, .04, .065] : [.12, .12, .18])).multiply(cloudTint);
    }
  };
}
