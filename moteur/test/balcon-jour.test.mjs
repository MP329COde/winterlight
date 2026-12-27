import test from 'node:test';
import assert from 'node:assert/strict';
import { blancs } from '../sortie/lumiere.mjs';
import { sommetCache } from '../modele/lineaires.mjs';
import { charpenteDessous, rehausser } from '../sortie/charpente-dessous.mjs';
import { coussinNeige, neigeSurLisse } from '../sortie/coussin-neige.mjs';

const scene = (neige, ciel) => ({ elements: [{ type: 'neige au sol', aire: 5, couleur: neige }, ...(ciel ? [{ type: 'ciel', aire: 9, couleur: ciel }] : [])] });

test('en plein jour, les teintes ne sont pas éclaircies par la neige ; à l’heure bleue, si', () => {
  const brun = [101, 85, 73], sans = blancs(scene('#acb0b7'), 'dedans');
  const jour = blancs(scene('#acb0b7', '#e0e9f2'), 'dehors')(brun), soir = blancs(scene('#7c8baa', '#586790'), 'dehors')(brun);
  assert.ok(sans && jour[0] < 135, `jour ${jour}`);
  assert.ok(soir[0] > jour[0] + 10, `soir ${soir} jour ${jour}`);
});

test('une lisse sous l’œil, cachée par une guirlande, prend la hauteur de son bout lointain', () => {
  // Plan x = -1 fuyant devant la caméra : la lisse est à 0,7 (l'œil à 1).
  const vue = { rayon: (u, v) => [(u - 500) / 500, (500 - v) / 500, -1] }, plan = { axe: 0, valeur: -1 };
  const e = { type: 'garde-corps', boite: [100, 575, 400, 1000], contour: [[100, 750], [400, 620], [400, 800], [100, 1000]] };
  const g = { type: 'guirlande', boite: [100, 575, 400, 900] };
  // bout lointain u = 400 : distance 5, y = 1 - 5 × 0,15 = 0,25 ; bout proche u = 100 : 0,81.
  assert.ok(Math.abs(sommetCache(e, [g], vue, plan, 1000, 1000) - .25) < 1e-9);
});

test('un auvent de bois reçoit des chevrons sous le pan, pas un petit pan', () => {
  const pan = [[0, 2.8, 0], [4, 2.8, 0], [4, 3.2, -2], [0, 3.2, -2]], c = charpenteDessous(pan);
  assert.ok(c.chevrons >= 5);
  for (const p of c.triangles.flat()) assert.ok(p[1] <= 3.21 && p[1] > 2.3, `${p}`);
  assert.equal(charpenteDessous([[0, 3, 0], [1, 3, 0], [1, 3, -1]]), null);
  assert.ok(rehausser([75, 54, 40], 4)[0] > 130);
});

test('la neige de la lisse : vue sur la photo, posée au-dessus', () => {
  const w = 100, h = 100, data = new Uint8Array(w * h * 3).fill(60);
  for (let y = 36; y < 40; y++) for (let x = 0; x < w; x++) data.set([220, 228, 240], 3 * (y * w + x));
  const masque = { w, h, plages: Array.from({ length: 20 }, (_, i) => [(40 + i) * w, w]).flat() }, photo = { width: w, height: h, data };
  assert.ok(neigeSurLisse(photo, masque, [180, 190, 205]) > .9);
  assert.equal(neigeSurLisse({ width: w, height: h, data: new Uint8Array(w * h * 3).fill(60) }, masque, [180, 190, 205]), 0);
  const t = coussinNeige([[0, 0, 0], [0, 0, -2]], 1);
  assert.ok(t.length && t.flat().every(p => p[1] > 1 && p[1] < 1.15 && Math.abs(p[0]) < .11));
});
