import test from 'node:test';
import assert from 'node:assert/strict';
import { createBoulderGeometry, createSnowCapGeometry } from '../src/boulders.js';

test('les blocs sont lisses (sommets partagés), assis à plat et coiffés d’une calotte de neige', () => {
  const boulder = createBoulderGeometry({ detail: 6 });
  assert.ok(boulder.index, 'géométrie indexée : normales lissées, sans facettes');
  const p = boulder.attributes.position;
  assert.ok(p.array.every(Number.isFinite));
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < p.count; i++) { minY = Math.min(minY, p.getY(i)); maxY = Math.max(maxY, p.getY(i)); }
  assert.ok(minY > -.5 && maxY < 1.2, `hauteur bornée (${minY.toFixed(2)} → ${maxY.toFixed(2)})`);

  const cap = createSnowCapGeometry(boulder, { thickness: .2 });
  assert.equal(cap.attributes.position.count, p.count);
  assert.ok(cap.attributes.position.array.every(Number.isFinite));
  // La calotte dépasse le bloc vers le haut et rentre dans la roche ailleurs.
  let capTop = -Infinity, raised = 0;
  for (let i = 0; i < p.count; i++) {
    capTop = Math.max(capTop, cap.attributes.position.getY(i));
    if (cap.attributes.position.getY(i) > p.getY(i) + .05) raised++;
  }
  assert.ok(capTop > maxY, 'la neige recouvre le sommet');
  assert.ok(raised > 0 && raised < p.count / 2, 'seul le dessus est enneigé');
  boulder.dispose(); cap.dispose();
});
