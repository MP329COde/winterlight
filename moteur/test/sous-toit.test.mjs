import test from 'node:test';
import assert from 'node:assert/strict';
import { sousFace, vuDessous } from '../sortie/sous-toit.mjs';
import { viseur } from '../modele/nuage.mjs';
const W = 200, H = 150, vue = viseur({ champ: 50, inclinaison: 0, roulis: 0, cap: 0 }, W, H), points = [[-1, 2, -4], [1, 2, -4], [1, 2.2, -6], [-1, 2.2, -6]];
const plein = { w: W, h: H, plages: [0, W * H] }, photo = c => ({ width: W, height: H, data: Uint8Array.from({ length: W * H * 3 }, (_, i) => c[i % 3]) });
const inv = (...e) => ({ elements: [{ id: 'm', type: 'maison', famille: 'structure' }, ...e], masques: { m: plein, f: plein } });

test('un toit se voit par dessous quand il monte au-dessus de l’œil', () => { assert.equal(vuDessous(points), true); assert.equal(vuDessous(points.map(([x, y, z]) => [x, y - 2, z])), false); });
test('un lambris de bois sous un toit de tôle devient une sous-face', () => {
  const r = sousFace({ points, epaisseur: .07 }, [60, 80, 120], { vue, photo: photo([120, 80, 50]), inventaire: inv() });
  assert.deepEqual(r.couleur, [120, 80, 50]); assert.ok(r.points.every((p, i) => p[1] < points[i][1]));
});
test('même matière, ou dessous caché par une fenêtre : pas de sous-face', () => {
  assert.equal(sousFace({ points, epaisseur: .07 }, [60, 80, 120], { vue, photo: photo([40, 50, 80]), inventaire: inv() }), null);
  assert.equal(sousFace({ points, epaisseur: .07 }, [60, 80, 120], { vue, photo: photo([120, 80, 50]), inventaire: inv({ id: 'f', type: 'fenêtre', famille: 'ouverture' }) }), null);
});
