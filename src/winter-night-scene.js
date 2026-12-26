import * as THREE from 'three';
import { createCloudLayer } from './clouds.js';
import { createForestScene, mountainGeometry } from './forest-scene.js';
import { createAlpineMaterial } from './alpine.js';
import { fbm } from './textures.js';
import { decorParams, resolveDecorSettings } from './decor-models.js';

export function createWinterNightScene(scene, options = {}) {
  const landscape = createForestScene(scene, { ...options, night: true });
  const { textures } = options;
  // Matériau alpin partagé par les trois chaînes ; limite des neiges réglée par le modèle de montagnes.
  const rock = createAlpineMaterial();
  const { snowLine } = rock.userData;
  const rockSnowColor = rock.userData.enhanced.snowColor.value.clone();
  const ranges = new THREE.Group(); ranges.name = 'mountain-ranges';
  const ridgeDetail = options.quality === 'low' ? .55 : 1;
  const rangeSpecs = [
    [0, -62, 150, 34, 18, 3, [[.34, .06, .6], [.62, .09, .35]]],
    [-20, -48, 90, 22, 10, 11, [[.45, .1, .3]]],
    [28, -50, 80, 20, 9, 19, [[.55, .1, .35]]]
  ];
  rangeSpecs.forEach(([x, z, w, d, h, seed, summits]) => {
    const mesh = new THREE.Mesh(mountainGeometry(w, d, h, seed, 1, ridgeDetail, summits), rock);
    mesh.position.set(x, -.3, z);
    mesh.name = `mountain-range-${ranges.children.length + 1}`;
    ranges.add(mesh);
  });
  scene.add(ranges);

  const cloudLayer = createCloudLayer();
  const { mesh: clouds, material: cloudMaterial } = cloudLayer;
  scene.add(clouds);
  const baseApply = landscape.applySettings;
  // Ne reconstruit les géométries de montagne que si le relief change.
  let ridgeRoughness = 1, ridgeLook = '#ffffff|1';
  function applyRidge(params) {
    for (const range of ranges.children) range.scale.y = params.height;
    if (params.roughness !== ridgeRoughness) {
      ranges.children.forEach((range, i) => {
        const [, , w, d, h, seed, summits] = rangeSpecs[i];
        const previous = range.geometry;
        range.geometry = mountainGeometry(w, d, h, seed, params.roughness, ridgeDetail, summits);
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
    ...landscape, clouds, cloudMaterial, cloudLayer, ranges,
    applySettings(rawSettings) {
      const settings = resolveDecorSettings(rawSettings);
      baseApply(settings);
      cloudLayer.apply(settings);
      applyRidge(decorParams(settings, 'ridgeModel'));
      ranges.visible = settings.ridgeModel !== 'none';
      for (const range of ranges.children) {
        range.morphTargetInfluences[0] = Number(settings.ridgeModel === 'foothills');
        range.morphTargetInfluences[1] = Number(settings.ridgeModel === 'needles');
      }
      const mood = settings.skyMood;
      rock.userData.setMood(mood, settings.moonLight);
    }
  };
}
