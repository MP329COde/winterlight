import test from 'node:test';
import assert from 'node:assert/strict';
import { doubtful } from '../src/editor/photo-import.js';

test('import photo : seuls les objets douteux encore présents dans la scène sont proposés', () => {
  const list = [{ id: 'a', nom: 'A', ids: ['a', 'a-v2', 'absent'] }, { id: 'b', nom: 'B', ids: ['parti'] }];
  assert.deepEqual(doubtful(list, [{ id: 'a' }, { id: 'a-v2' }]), [{ id: 'a', nom: 'A', ids: ['a', 'a-v2'] }]);
  assert.deepEqual(doubtful(undefined, []), []);
});

test('import photo : un objet déjà retiré d’office n’est plus demandé', () => {
  assert.deepEqual(doubtful([{ id: 'a', ids: ['a'], retire: true }], [{ id: 'a' }]), []);
});
