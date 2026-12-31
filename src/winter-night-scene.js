import { createCloudLayer } from './clouds.js';
import { createForestScene } from './forest-scene.js';
import { createAlpineMaterial } from './alpine.js';
import { createMountains, NIGHT_RANGES } from './mountains.js';
import { decorParams, resolveDecorSettings } from './decor-models.js';

export function createWinterNightScene(scene, options = {}) {
  const landscape = createForestScene(scene, { ...options, night: true });
  const { textures } = options;
  // Matériau alpin partagé par les trois chaînes ; neige, roche et brume réglées par le modèle de montagnes.
  const rock = createAlpineMaterial();
  const ridge = createMountains(NIGHT_RANGES, rock, options.quality === 'low' ? .55 : 1);
  const ranges = ridge.group; ranges.name = 'mountain-ranges';
  ranges.children.forEach((range, i) => { range.name = `mountain-range-${i + 1}`; });
  scene.add(ranges);

  const cloudLayer = createCloudLayer();
  const { mesh: clouds, material: cloudMaterial } = cloudLayer;
  scene.add(clouds);
  const baseApply = landscape.applySettings;
  return {
    ...landscape, clouds, cloudMaterial, cloudLayer, ranges,
    applySettings(rawSettings) {
      const settings = resolveDecorSettings(rawSettings);
      baseApply(settings);
      cloudLayer.apply(settings);
      ridge.apply(decorParams(settings, 'ridgeModel'), settings.ridgeModel);
      ranges.visible = settings.ridgeModel !== 'none';
      const mood = settings.skyMood;
      rock.userData.setMood(mood, settings.moonLight);
    }
  };
}
