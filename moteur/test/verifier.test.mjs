import test from 'node:test';
import assert from 'node:assert/strict';
import { aVerifier, juger, relire, planches, verdicts, preuve, RAISONS } from '../ia/verifier.mjs';
import { compresser } from '../inventaire/masques.mjs';

const e = (id, type, confiance, famille = 'objet') => ({ id, type, confiance, famille, aire: 1 });
const scene = [{ id: 'lanterne-1', name: 'Lanterne 1' }, { id: 'lanterne-2', name: 'Lanterne 2' }, { id: 'luge-1', name: 'Luge 1' }, { id: 'luge-1-v2' }];

test('seuls les objets construits et douteux sont proposés, avec tous leurs éléments', () => {
  const l = aVerifier({ elements: [e('lanterne-1', 'lanterne', .95), e('lanterne-2', 'lanterne', .6), e('luge-1', 'luge', .9), e('luge-9', 'luge', .2), e('mur-1', 'mur', .2, 'structure')], scene, mesure: { elements: { 'luge-1': { iou: .1 } }, absents: [] } });
  assert.deepEqual(l.map(c => c.id), ['lanterne-2', 'luge-1']);
  assert.deepEqual(l[1].ids, ['luge-1', 'luge-1-v2']); assert.deepEqual(l[1].raisons, [RAISONS.forme]); assert.equal(l[1].nom, 'Luge 1');
});

test('une erreur demande que l’assistant et le détecteur nient ; s’ils se contredisent, c’est un doute', () => {
  const sur = [RAISONS.sur], forme = [RAISONS.forme];
  assert.equal(juger({ raisons: sur, avis: 'non', relu: 'rien' }), 'erreur');
  assert.equal(juger({ raisons: sur, avis: 'non', relu: 'autre' }), 'erreur');
  assert.equal(juger({ raisons: sur, avis: 'non', relu: 'confirme' }), 'doute');
  assert.equal(juger({ raisons: sur, avis: 'oui', relu: 'rien' }), 'doute');
  assert.equal(juger({ raisons: sur, avis: 'oui', relu: 'confirme' }), 'juste');
  assert.equal(juger({ raisons: forme, avis: 'oui', relu: 'confirme' }), 'forme');
  assert.equal(juger({ raisons: sur, avis: 'non' }), 'doute');
  assert.equal(juger({ raisons: sur }), 'juste');
});

test('les erreurs passent devant, les objets justes disparaissent de la liste', () => {
  const c = id => ({ id, type: 'luge', nom: id, ids: [id], raisons: [RAISONS.sur] });
  const l = verdicts({ candidats: [c('a'), c('b'), c('c')], avis: new Map([['a', 'oui'], ['c', 'non']]), relectures: [{ id: 'a', relu: 'confirme' }, { id: 'b', relu: 'rien' }, { id: 'c', relu: 'rien' }] });
  assert.deepEqual(l.map(v => [v.id, v.verdict]), [['c', 'erreur'], ['b', 'doute']]);
});

test('les zones tiennent en planches et la relecture reconnaît l’objet à sa case', () => {
  const photo = { width: 100, height: 100, data: new Uint8Array(30000) }, bits = new Uint8Array(10000); for (let y = 40; y < 60; y++) bits.fill(1, y * 100 + 40, y * 100 + 60);
  const masques = { a: compresser(bits, 100, 100), b: compresser(bits, 100, 100) }, [p] = planches(photo, [{ id: 'a', type: 'luge' }, { id: 'b', type: 'luge' }], masques, { cote: 100 });
  assert.equal(p.image.width, 300); assert.equal(p.image.height, 100);
  assert.deepEqual(relire(p.cases, [{ type: 'luge', boite: p.cases[0].attendu }, { type: 'banc', boite: p.cases[1].attendu }]), [{ id: 'a', relu: 'confirme' }, { id: 'b', relu: 'autre', autre: 'banc' }]);
  assert.deepEqual(relire(p.cases, []).map(r => r.relu), ['rien', 'rien']);
  const image = preuve(photo, masques.a, photo); assert.ok(image.width > image.height);
});
