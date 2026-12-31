import test from 'node:test';
import assert from 'node:assert/strict';
import { ShaderChunk } from 'three';
import '../src/shadow-filter.js';

test('le filtrage interpolé des ombres ponctuelles s’applique au shader de three', () => {
  const source = ShaderChunk.shadowmap_pars_fragment;
  assert.ok(source.includes('float wlPointCompare('));
  assert.ok(source.includes('wlPointCompare( shadowMap, cubeToUV( bd3D + side * tap.x + rise * tap.y, texelSize.y )'));
  // L'ancien filtre ne reste que dans la branche des autres types de carte, jamais compilée ici.
  const ours = source.indexOf('wlPointCompare( shadowMap, cubeToUV( bd3D + side'), old = source.indexOf('vec2 offset = vec2( - 1, 1 ) * shadowRadius');
  assert.ok(source.slice(ours, old).includes('#elif defined( SHADOWMAP_TYPE_PCF )'));
  assert.ok(source.includes('#elif defined( SHADOWMAP_TYPE_PCF ) || defined( SHADOWMAP_TYPE_VSM )'));
});
