import test from 'node:test'; import assert from 'node:assert/strict';
import { glacePoudree } from '../sortie/scene.mjs';

test('une glace nette garde son reflet, une glace poudrée le perd', () => {
  assert.deepEqual(glacePoudree(0, .7), { dust: 0, reflection: .85 });
  const demi = glacePoudree(.5, .7); assert.ok(demi.dust > .5 && demi.reflection < .35);
  assert.deepEqual(glacePoudree(1, .7), { dust: 1, reflection: .15 });
});
