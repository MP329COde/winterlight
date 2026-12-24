import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ELEMENT_TYPES } from '../src/scene-data.js';
import { buildFence, buildStreetlamp } from '../src/props-village.js';
import { buildBench, buildBrazier, buildCandyCane, buildLightStar, buildMailbox } from '../src/props-outdoor.js';

const BUILD = { streetlamp: buildStreetlamp, fence: buildFence, bench: buildBench, mailbox: buildMailbox, brazier: buildBrazier };
const make = (type, params = {}) => (BUILD[type] ?? { candycane: buildCandyCane, lightstar: buildLightStar }[type])({ params: { ...ELEMENT_TYPES[type].defaults, ...params } });
const solid = object => { // Boîte des surfaces pleines, sans halos ni particules.
  const box = new THREE.Box3(); object.updateMatrixWorld(true);
  object.traverse(o => { if (o.isMesh && !o.userData.fx && !o.material.isShaderMaterial) box.union(new THREE.Box3().setFromObject(o)); });
  return box;
};

for (const type of Object.keys(BUILD)) test(`${type} : chaque style se construit, posé au sol, à la bonne taille`, () => {
  const { params, defaults, valueLabels } = ELEMENT_TYPES[type];
  assert.ok(params.style.values.length >= 3);
  const reference = solid(make(type).object).getSize(new THREE.Vector3());
  for (const style of params.style.values) {
    assert.ok(valueLabels[style], style);
    const built = make(type, { style }), box = solid(built.object), size = box.getSize(new THREE.Vector3());
    assert.ok(Math.abs(box.min.y) < .05, `${style} : bas à ${box.min.y.toFixed(3)} m`);
    assert.ok(size.y > reference.y * .45 && size.y < reference.y * 1.4, `${style} : ${size.y.toFixed(2)} m contre ${reference.y.toFixed(2)}`);
    built.object.traverse(o => { if (o.geometry?.attributes.position) assert.ok(o.geometry.attributes.position.array.every(Number.isFinite), `${style} : sommet invalide`); });
    built.animate(1, defaults); built.dispose();
  }
});

test('réverbère : la couleur choisie teinte la lumière portée', () => {
  for (const style of ELEMENT_TYPES.streetlamp.params.style.values) {
    let light; make('streetlamp', { style, lightColor: '#3060ff' }).object.traverse(o => { if (o.isPointLight) light = o; });
    assert.ok(light.color.b > light.color.r, style);
  }
});

test('neige : la case ajoute ou retire des pièces', () => {
  const count = object => { let n = 0; object.traverse(o => { if (o.isMesh) n++; }); return n; };
  for (const type of [...Object.keys(BUILD).filter(t => t !== 'brazier'), 'candycane', 'lightstar']) assert.ok(count(make(type, { snow: true }).object) > count(make(type, { snow: false }).object), type);
});

test('réverbère : la tête repose sur le fût, sans vide', () => {
  for (const style of ELEMENT_TYPES.streetlamp.params.style.values) {
    const { object } = make('streetlamp', { style, snow: false, lit: false }), spans = [];
    object.updateMatrixWorld(true);
    object.traverse(o => { if (o.isMesh && !o.isInstancedMesh) { const b = new THREE.Box3().setFromObject(o); spans.push([b.min.y, b.max.y]); } });
    let top = 0; for (const [low, high] of spans.sort((a, b) => a[0] - b[0])) { assert.ok(low <= top + .005, `${style} : vide de ${(low - top).toFixed(3)} m`); top = Math.max(top, high); }
  }
});
