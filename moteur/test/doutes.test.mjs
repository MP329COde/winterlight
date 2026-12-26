import test from 'node:test'; import assert from 'node:assert/strict'; import { appliquer } from '../ia/assister.mjs';
const inv = () => ({ elements: [{ id: 'buisson-1', type: 'buisson', famille: 'nature', variante: 'x' }, { id: 'mur-1', type: 'mur', famille: 'structure' }] }), r = (id, valeur, voix = 2) => ({ id, sujet: 'identité', valeur, voix, essais: 2 });
test('seule une réponse unanime et précise renomme un objet ; la pièce ne change jamais', () => {
  const a = appliquer(inv(), [r('buisson-1', 'sapin décoré'), r('mur-1', 'rideau')]).elements; assert.equal(a[0].type, 'sapin décoré'); assert.equal(a[0].corrige, 'buisson'); assert.equal(a[0].variante, undefined); assert.equal(a[1].type, 'mur');
  for (const q of [r('buisson-1', 'autre'), r('buisson-1', 'sapin décoré', 1), r('buisson-1', 'porte')]) assert.equal(appliquer(inv(), [q]).elements[0].type, 'buisson');
  assert.equal(appliquer(inv(), [r('buisson-1', 'buisson')]).elements[0].verifie, true);
});

test('sûr de lui mais partagé entre deux familles, un élément est aussi demandé', async () => {
  const { aDemander, hesite } = await import('../ia/assister.mjs'), e = { id: 'f', type: 'fauteuil de jardin', confiance: .95, aire: .7, autres: [{ type: 'banc', confiance: .68 }, { type: 'luge', confiance: .58 }] };
  assert.ok(hesite(e)); assert.ok(!hesite({ ...e, autres: [{ type: 'banc', confiance: .68 }] })); assert.ok(aDemander({ elements: [e] }).doutes.includes(e));
});
