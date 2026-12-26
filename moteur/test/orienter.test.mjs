import assert from 'node:assert/strict';
import test from 'node:test';
import { centre, regarde } from '../modele/orienter.mjs';

test('un siège regarde la table la plus proche, une chaise choisit la table à manger', () => {
  const lieux = { b: [0, -4], m: [4, -4], f: [30, -4] }, elements = [{ id: 'b', type: 'table basse' }, { id: 'm', type: 'table à manger' }, { id: 'f', type: 'brasero' }], position = id => lieux[id];
  assert.deepEqual(centre({ type: 'canapé', v: { x: 0, z: -2 }, elements, position, portee: 4 }), [0, -4]);
  assert.deepEqual(centre({ type: 'chaise', v: { x: 3, z: -4 }, elements, position, portee: 4 }), [4, -4]);
  assert.equal(centre({ type: 'canapé', v: { x: 15, z: -4 }, elements, position, portee: 4 }), null);
  assert.ok(regarde(180, { x: 0, z: -2 }, [0, -4]) > .99); assert.ok(regarde(0, { x: 0, z: -2 }, [0, -4]) < -.99); assert.ok(regarde(90, { x: 0, z: 0 }, [3, 0]) > .99);
});

test('un canapé tourné se retrouve avec sa vraie forme, pas avec une boîte', async () => {
  const { affiner } = await import('../modele/orienter.mjs'), { rendre } = await import('../rendu/triangles.mjs'), { compresser } = await import('../inventaire/masques.mjs'), { pave, poser } = await import('../modele/formes.mjs');
  const W = 320, H = 180, camera = { champ: 50, inclinaison: -12, roulis: 0, cap: 0 }, fabrique = d => [{ triangles: [...pave(d.l, d.h * .5, d.p), ...poser(pave(d.l, d.h, d.p * .25), { position: [0, 0, -d.p * .375] })] }], vrai = { x: .5, y: 0, z: -5, l: 2.2, h: .85, p: .95, lacet: -60 };
  const { ids } = rendre(fabrique(vrai).flatMap(q => poser(q.triangles, { position: [vrai.x, -1.6, vrai.z], lacet: vrai.lacet })).map(p => ({ p, couleur: [0, 0, 0], id: 0 })), camera, W, H), b = new Uint8Array(W * H); ids.forEach((x, i) => { if (x >= 0) b[i] = 1; }); assert.ok(b.some(Boolean));
  const v = { ...vrai, x: .8, z: -5.3, l: 2, lacet: -85 }, r = affiner({ fabrique, dims: v, v, camera, W, H, masque: compresser(b, W, H), attendu: { l: 2.1, h: .85, p: .95 }, oeil: 1.6 }); assert.ok(r.gain > .1, `gain ${r.gain}`); assert.ok(Math.abs(r.lacet + 60) < 12, `lacet ${r.lacet}`); assert.ok(Math.hypot(r.x - .5, r.z + 5) < .35, `place ${r.x} ${r.z}`);
});
