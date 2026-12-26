import test from 'node:test'; import assert from 'node:assert/strict'; import { suivre } from '../sortie/lumiere.mjs';
const photo = v => ({ data: new Uint8Array(3 * 1000).fill(v) });
test('une photo sombre baisse l\'exposition, sans passer sous 80 %', () => { assert.equal(suivre(photo(20)), .8); assert.ok(Math.abs(suivre(photo(94)) - 94 / 105) < .01); });
test('une photo claire, ou pas de photo, laisse l\'exposition telle quelle', () => { assert.equal(suivre(photo(200)), 1); assert.equal(suivre(null), 1); });
