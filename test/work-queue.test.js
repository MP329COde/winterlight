import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorkQueue } from '../src/work-queue.js';

// Horloge simulée : chaque tâche coûte `cost` ms (avancée par la tâche elle-même).
function clockQueue(budget, costs) {
  let time = 0;
  const log = [];
  const queue = createWorkQueue({ budget, now: () => time });
  costs.forEach((cost, index) => queue.push(() => { log.push(index); time += cost; }));
  return { queue, log };
}

test('une passe exécute au moins une tâche, même si elle dépasse le budget', () => {
  const { queue, log } = clockQueue(4, [30, 30, 30]);
  const left = queue.run();
  assert.deepEqual(log, [0]);
  assert.equal(left, 2);
});

test('une passe continue tant que le budget n’est pas écoulé', () => {
  const { queue, log } = clockQueue(4, [1, 1, 1, 1, 1]);
  assert.equal(queue.run(), 1);
  assert.deepEqual(log, [0, 1, 2, 3]);
  assert.equal(queue.run(), 0);
  assert.deepEqual(log, [0, 1, 2, 3, 4]);
});

test('les tâches s’exécutent dans l’ordre d’arrivée, sans répétition', () => {
  const { queue, log } = clockQueue(1000, [1, 1, 1]);
  queue.run();
  queue.run();
  assert.deepEqual(log, [0, 1, 2]);
  assert.equal(queue.size, 0);
});

test('une file vide ne fait rien', () => {
  const queue = createWorkQueue({ now: () => 0 });
  assert.equal(queue.run(), 0);
  assert.equal(queue.size, 0);
});

test('clear retire les tâches en attente sans les exécuter', () => {
  const { queue, log } = clockQueue(1, [1, 1, 1]);
  queue.clear();
  assert.equal(queue.run(), 0);
  assert.deepEqual(log, []);
});

test('une tâche en erreur est signalée et n’arrête pas la file', () => {
  const errors = [];
  let time = 0;
  const queue = createWorkQueue({ budget: 1000, now: () => time, onError: error => errors.push(error.message) });
  const log = [];
  queue.push(() => { throw new Error('échec'); });
  queue.push(() => log.push('suivante'));
  assert.equal(queue.run(), 0);
  assert.deepEqual(errors, ['échec']);
  assert.deepEqual(log, ['suivante']);
});
