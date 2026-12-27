import test from 'node:test'; import assert from 'node:assert/strict'; import { mesurerAssises } from '../sortie/assises.mjs';
// Une surface de 200 × 400 pixels à 100 px/m : un joint sombre de `joint` pixels tous les `pas` pixels.
const mur = (pas, joint, clarte = y => y % pas < joint ? 30 : 110) => { const w = 200, h = 400, data = new Uint8Array(w * h * 3); for (let y = 0; y < h; y++) data.fill(clarte(y), y * w * 3, (y + 1) * w * 3); return { image: { data, w, h }, valide: new Uint8Array(w * h).fill(1), px_par_m: 100 }; };
test('des madriers à face plate, espacés de 32 cm, sont des assises', () => assert.ok(Math.abs(mesurerAssises(mur(32, 4)) - .32) < .011));
test('des planches de 14 cm ne sont pas des assises, même par leur double', () => assert.equal(mesurerAssises(mur(14, 2)), 0));
test('une ombre portée seule ne se répète pas', () => assert.equal(mesurerAssises(mur(0, 0, y => y > 150 && y < 182 ? 30 : 110)), 0));
