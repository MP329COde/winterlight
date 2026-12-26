import test from 'node:test'; import assert from 'node:assert/strict'; import { ARBRES } from '../modele/fabriques/arbres.mjs';
const o = couleur => ({ l: 3, h: 5, couleur, graine: 1 });
test('une couronne pâle et froide devient un sapin enneigé', () => assert.ok(ARBRES.feuillu(o([141, 161, 182])).length > 2));
test('un feuillu vert ou roux reste un feuillu', () => { assert.equal(ARBRES.feuillu(o([70, 110, 50])).length, 2); assert.equal(ARBRES.feuillu(o([190, 110, 40])).length, 2); });
