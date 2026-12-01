import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3 } from 'three';

import { createDog, createRabbit, createOwl, createRobin, createFox } from '../src/life-pets.js';
import { defaults, validateSettings } from '../src/settings.js';

// Boîte des parties vivantes (l'ombre de contact, plan au sol, est exclue).
function bodyBox(group) {
  const box = new Box3();
  group.traverse(child => { if (child.isMesh && child.name !== 'pet-shadow') box.expandByObject(child); });
  return box;
}

test('réglages des animaux : valeurs validées, repli sur les défauts', () => {
  assert.equal(defaults.pet, 'cat');
  assert.equal(defaults.windowBird, 'none');
  assert.equal(defaults.wildlife, false);
  for (const pet of ['cat', 'dog', 'rabbit', 'none']) assert.equal(validateSettings({ pet }).pet, pet);
  for (const windowBird of ['none', 'owl', 'robin']) assert.equal(validateSettings({ windowBird }).windowBird, windowBird);
  assert.equal(validateSettings({ pet: 'dragon' }).pet, 'cat');
  assert.equal(validateSettings({ windowBird: 'eagle' }).windowBird, 'none');
  assert.equal(validateSettings({ wildlife: 'yes' }).wildlife, false);
  assert.equal(validateSettings({ wildlife: true }).wildlife, true);
});

const builders = { createDog, createRabbit, createOwl, createRobin, createFox };
for (const [name, build] of Object.entries(builders)) {
  test(`${name} : groupe nommé, posé au sol, dimensions crédibles`, () => {
    const animal = build();
    assert.match(animal.group.name, /^pet-/);
    assert.equal(typeof animal.update, 'function');
    // Les rappels d'animation ne doivent pas lever d'exception, à plusieurs instants.
    for (const t of [0, 1.7, 13.2, 250.5]) animal.update(t);
    animal.group.updateMatrixWorld(true);
    const box = bodyBox(animal.group);
    const size = box.getSize(box.min.clone());
    // Contact : le point le plus bas est au sol (tolérance de quelques dixièmes de millimètre).
    assert.ok(box.min.y > -1e-3 && box.min.y < .01, `contact au sol : ${box.min.y}`);
    const longest = Math.max(size.x, size.y, size.z);
    assert.ok(longest > .08 && longest < 1.2, `dimension : ${longest.toFixed(3)} m`);
    // Hauteur : tous les animaux restent sous 0,8 m (le hibou est agrandi de 1,6 pour être lisible).
    assert.ok(size.y > .05 && size.y < .8, `hauteur : ${size.y.toFixed(3)} m`);
  });
}

test('le chien et le renard sont plus longs que hauts (posés, pas debout)', () => {
  for (const build of [createDog, createFox]) {
    const box = bodyBox(build().group);
    const size = box.getSize(box.min.clone());
    assert.ok(size.x > size.y * 1.5, `${build.name} : ${size.x.toFixed(2)} × ${size.y.toFixed(2)}`);
  }
});
