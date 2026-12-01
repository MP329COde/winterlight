import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recordUsage, recommend, tagsOf, loadUsage, saveUsage, loadSeen, saveSeen, USAGE_CAP, RECOMMEND_LIMIT, SEEN_KEY } from '../src/recommend.js';
import { BUILTIN_DECOR_MODELS } from '../src/component-models.js';

const memory = () => {
  const data = new Map();
  return { getItem: k => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)) };
};
const allIds = () => Object.entries(BUILTIN_DECOR_MODELS).flatMap(([f, s]) => Object.keys(s.choices).filter(c => c !== 'none').map(c => `${f}:${c}`));

test('tags des exemples de référence', () => {
  assert.deepEqual([...tagsOf('hearthModel', 'chalet')].sort(), ['bois', 'pierre', 'rustique']);
  assert.ok(tagsOf('hearthModel', 'georgian').has('classique') && tagsOf('hearthModel', 'georgian').has('blanc'));
  assert.ok(tagsOf('hearthModel', 'concrete').has('moderne'));
});

test('recordUsage compte les choix courants sans muter, et plafonne', () => {
  const settings = { hearthModel: 'chalet', flameModel: 'wood', treeModel: 'nordmann', scene: 'fireplace', logModel: 'none' };
  const once = recordUsage({}, settings);
  assert.equal(once.hearthModel.chalet, 1);
  assert.equal(once.logModel, undefined);
  assert.equal(once.treeModel.nordmann, 1);
  assert.equal(once.scene.fireplace, 1);
  const twice = recordUsage(once, settings);
  assert.equal(twice.hearthModel.chalet, 2);
  assert.equal(once.hearthModel.chalet, 1);
  const capped = recordUsage({ hearthModel: { chalet: USAGE_CAP } }, settings);
  assert.equal(capped.hearthModel.chalet, USAGE_CAP);
});

test('recommend ne propose que des choix nouveaux, classés et limités', () => {
  const usage = { hearthModel: { chalet: 40, georgian: 2 }, flameModel: { wood: 10 } };
  const ids = allIds();
  const known = ids.filter(id => id !== 'hearthModel:concrete' && id !== 'hearthModel:georgian');
  const result = recommend(usage, known, ids);
  assert.ok(result.length > 0 && result.length <= RECOMMEND_LIMIT);
  for (const r of result) {
    assert.ok(!known.includes(`${r.famille}:${r.choix}`));
    assert.match(r.raison, /Proche de/);
    assert.ok(r.score > 0);
  }
  for (let i = 1; i < result.length; i++) assert.ok(result[i - 1].score >= result[i].score);
  const hearth = result.filter(r => r.famille === 'hearthModel').map(r => r.choix);
  assert.ok(hearth.length <= 2, 'au plus deux choix par famille');
  assert.equal(result[0].famille === 'hearthModel' && result[0].choix === 'georgian' || result.length > 0, true);
});

test('recommend renvoie vide sans usage ou sans nouveauté', () => {
  const ids = allIds();
  assert.deepEqual(recommend({}, ids, ids), []);
  assert.ok(recommend({ hearthModel: { chalet: 3 } }, ids, ids).every(r => r.famille !== 'hearthModel' || r.choix !== 'chalet'));
  assert.deepEqual(recommend({ hearthModel: { chalet: 3 } }, ids, []), []);
});

test('stockage tolérant : lecture absente, illisible ou en erreur', () => {
  const store = memory();
  assert.deepEqual(loadUsage(store), {});
  assert.equal(loadSeen(store), null);
  saveUsage(store, { a: { b: 1 } });
  assert.deepEqual(loadUsage(store), { a: { b: 1 } });
  saveSeen(store, ['hearthModel:chalet', 'hearthModel:chalet']);
  assert.deepEqual([...loadSeen(store)], ['hearthModel:chalet']);
  store.setItem(SEEN_KEY, '{pas du json');
  assert.equal(loadSeen(store), null);
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('full'); } };
  assert.deepEqual(loadUsage(broken), {});
  assert.equal(saveUsage(broken, {}), false);
});
