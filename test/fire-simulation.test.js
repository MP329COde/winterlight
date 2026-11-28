import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FireSimulation } from '../src/fire-simulation.js';

test('un échec GPU restaure la cible et libère les ressources créées', () => {
  const original = {};
  let current = original, disposed = false;
  const renderer = {
    getRenderTarget: () => current,
    setRenderTarget(target) {
      current = target;
      if (target?.isWebGLRenderTarget) target.addEventListener('dispose', () => { disposed = true; });
    },
    render() { throw new Error('GPU unavailable'); }
  };
  assert.throws(() => new FireSimulation(renderer, 'low'), /GPU unavailable/);
  assert.equal(current, original);
  assert.equal(disposed, true);
});
