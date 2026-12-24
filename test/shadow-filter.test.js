import test from 'node:test';
import assert from 'node:assert/strict';
import { ShaderChunk } from 'three';
import '../src/shadow-filter.js';

test('le filtrage interpolé des ombres ponctuelles s’applique au shader de three', () => {
  const source = ShaderChunk.shadowmap_pars_fragment;
  assert.ok(source.includes('float wlPointCompare('));
  assert.ok(source.includes('wlPointCompare( shadowMap, cubeToUV( bd3D, texelSize.y )'));
  assert.ok(source.includes('#elif defined( SHADOWMAP_TYPE_PCF ) || defined( SHADOWMAP_TYPE_VSM )'));
});
