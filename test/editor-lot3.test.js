import test from 'node:test';
import assert from 'node:assert/strict';
import { groupShapes, swatchOf, createMarks } from '../src/editor/shapes.js';
import { translated } from '../src/editor/translate.js';

const memory = () => { const map = new Map(); return { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) }; };

test('les variantes d’une même forme ne font qu’une carte', () => {
  const shapes = groupShapes([{ id: 'a', type: 'gift', label: 'Boîte', category: 'gifts' }, { id: 'b', type: 'gift', label: 'Boîte', category: 'gifts' }, { id: 'c', type: 'candle', label: 'Boîte', category: 'x' }]);
  assert.deepEqual(shapes.map(shape => shape.variants.map(item => item.id)), [['a', 'b'], ['c']]);
});

test('la pastille vient de la couleur de la variante, sinon de sa palette', () => {
  assert.equal(swatchOf({ params: { color: '#123456' } }), '#123456');
  assert.ok(swatchOf({ params: { palette: 'royal' } }));
  assert.equal(swatchOf({ params: {} }), null);
});

test('favoris et récents : bascule, ordre et limite', () => {
  const marks = createMarks(memory(), 'essai', 2);
  marks.toggle('a'); marks.toggle('a');
  assert.deepEqual(marks.list(), []);
  marks.push('a'); marks.push('b'); marks.push('c'); marks.push('b');
  assert.deepEqual(marks.list(), ['b', 'c']);
});

test('la traduction garde les blancs et laisse ce qui n’est pas au dictionnaire', () => {
  const translate = text => ({ 'Fermer': 'Close' })[text] ?? text;
  assert.equal(translated('  Fermer ', translate), '  Close ');
  assert.equal(translated('Sapin 3', translate), 'Sapin 3');
});
