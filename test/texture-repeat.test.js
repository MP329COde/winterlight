import test from 'node:test';
import assert from 'node:assert/strict';
import { MeshStandardMaterial, ShaderLib } from 'three';
import { breakRepeat, unrepeatShader } from '../src/texture-repeat.js';

test('les trois photos de la matière passent par la lecture sans répétition', () => {
  const shader = unrepeatShader(ShaderLib.standard.fragmentShader);
  for (const map of ['map, vMapUv', 'roughnessMap, vRoughnessMapUv', 'normalMap, vNormalMapUv'])
    assert.ok(shader.includes(`wlUnrepeat( ${map} )`), map);
});

test('la retouche s’ajoute à celles déjà posées sur la matière', () => {
  const material = new MeshStandardMaterial();
  let previous = false;
  material.onBeforeCompile = () => { previous = true; };
  breakRepeat(material);
  material.onBeforeCompile({ fragmentShader: 'void main() {}' });
  assert.ok(previous);
  assert.match(material.customProgramCacheKey(), /unrepeat$/);
});
