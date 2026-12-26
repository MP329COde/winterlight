import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { tautPoints, BLINKS, BULB_SHAPES, SEGMENT_SHAPES, blinkLevel, cleanSegments, insertSegment, removeSegment, segmentWire } from '../src/garland-wire.js';
import { buildStringLights } from '../src/props-festive.js';
import { ELEMENT_TYPES, validateSceneData } from '../src/scene-data.js';

const finite = points => points.flat(2).every(Number.isFinite);
const base = () => ({ ...ELEMENT_TYPES.stringlights.defaults, points: [[0, 0, 0], [0, 2, 0], [2, 2, 0], [2, 0, 1]] });

test('chaque forme relie exactement ses deux points, dans toutes les directions', () => {
  for (const shape of SEGMENT_SHAPES) for (const to of [[2, 0, 0], [0, 2, 0], [0, -2, 0], [0, 0, 3], [1, 1, 1], [0, 0, 0]]) for (const size of [0, .3, 1.5]) {
    const { main, strands } = segmentWire([0, 0, 0], to, { shape, size });
    assert.ok(finite(main) && finite(strands), shape);
    assert.deepEqual(main[0], [0, 0, 0]); main.at(-1).forEach((v, k) => assert.ok(Math.abs(v - to[k]) < 1e-9, shape));
  }
});

test('les rythmes restent bornés et l’animation « jump » éteint le reste', () => {
  for (const mode of BLINKS) for (let i = 0; i < 60; i++) for (const t of [0, .7, 33.3]) { const v = blinkLevel(mode, t, i, 2); assert.ok(v >= 0 && v <= 1.41, `${mode} ${v}`); }
  const lit = Array.from({ length: 60 }, (_, i) => blinkLevel('jump', 1, i) > 1).filter(Boolean).length;
  assert.equal(lit, 10);
});

test('les réglages de segment sont bornés, et un réglage inconnu est refusé', () => {
  assert.deepEqual(cleanSegments([{ shape: 'arc', size: 9 }, null, { colors: 'custom', bulbColor: '#FF00AA', blink: 'jump' }]), [{ shape: 'arc', size: 1.5 }, {}, { colors: 'custom', bulbColor: '#ff00aa', blink: 'jump' }]);
  for (const bad of [[{ shape: 'cube' }], [{ evil: 1 }], ['x'], 'x', [{ bulbColor: 'red' }]]) assert.equal(cleanSegments(bad), undefined);
  const scene = segments => ({ format: 1, id: 'essai', base: 'empty', label: { fr: 'Essai' }, elements: [{ id: 'g', type: 'stringlights', params: { points: base().points, segments } }] });
  assert.equal(validateSceneData(scene([{ shape: 'spiral' }])).elements[0].params.segments[0].shape, 'spiral');
  assert.throws(() => validateSceneData(scene([{ shape: 'cube' }])));
});

test('ajouter ou retirer un point garde les réglages sur leur segment', () => {
  const a = { shape: 'arc' }, b = { shape: 'wave' };
  assert.deepEqual(insertSegment([a, b], 1), [a, a, b]); assert.deepEqual(insertSegment([], 2), [{}, {}, {}]);
  assert.deepEqual(removeSegment([a, b], 0), [b]); assert.deepEqual(removeSegment([a, b], 2), [a]);
});

test('la guirlande à segments se construit, clignote et reste légère', () => {
  for (const bulb of BULB_SHAPES) {
    const item = buildStringLights({ params: { ...base(), bulb, segments: [{ shape: 'spiral', colors: 'cold', blink: 'jump' }, { shape: 'curtain', colors: 'custom', bulbColor: '#ff0088', blink: 'sparkle' }, { shape: 'icicles', greenery: true }] } });
    let calls = 0, moved = false; item.animate(0, {}); const sets = [];
    item.object.traverse(child => { if (child.isMesh) { calls++; assert.ok(child.geometry.attributes.position.array.every(Number.isFinite)); } const glow = child.isInstancedMesh && child.geometry.getAttribute('glow'); if (glow) sets.push([glow, [...glow.array]]); });
    item.animate(1.7, {}); for (const [glow, before] of sets) moved ||= glow.array.some((v, i) => Math.abs(v - before[i]) > .2);
    assert.ok(moved, bulb); assert.ok(calls < 90, `${calls} appels`); item.dispose();
  }
  assert.ok(new THREE.Box3().setFromObject(buildStringLights({ params: base() }).object).max.y > 1.9);
});

test('le fil tendu contourne un relief par ses arêtes seulement', () => {
  assert.deepEqual(tautPoints([0, 0, 0, 0, 0]), []);
  assert.deepEqual(tautPoints([0, 0, .5, .5, .5, 0, 0]), [[2, .5], [4, .5]]);
  // Un creux entre deux bosses n'est pas suivi ; le fil reste au-dessus de tout le relief.
  const bumps = [0, .3, 0, 0, .8, .1, 0, .4, 0], hull = [[0, 0], ...tautPoints(bumps), [8, 0]];
  for (let k = 1; k < hull.length; k++) for (let i = hull[k - 1][0]; i <= hull[k][0]; i++) {
    const [a, b] = [hull[k - 1], hull[k]]; assert.ok(a[1] + (b[1] - a[1]) * (i - a[0]) / (b[0] - a[0]) >= bumps[i] - .02, `pas ${i}`);
  }
  assert.ok(tautPoints(Array.from({ length: 49 }, (_, i) => Math.sin(i / 48 * Math.PI)), 6).length <= 6);
});
