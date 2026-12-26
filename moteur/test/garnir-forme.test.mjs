import test from 'node:test';
import assert from 'node:assert/strict';
import { epouser, relever } from '../modele/garnir.mjs';
import { poser } from '../modele/formes.mjs';
import { SIEGES } from '../modele/fabriques/sieges.mjs';

const couleur = [120, 90, 70], faces = pieces => pieces.flatMap(p => p.triangles);

test('l’assise et le dossier sont lus sur la forme du siège, quel qu’il soit', () => {
  for (const nom of ['canapé', 'canapé à dossiers']) {
    const d = { l: 2, h: 1, p: 1 }, lu = relever({ ...d, x: 3, y: 0, z: -4, lacet: 90 }, poser(faces(SIEGES[nom]({ ...d, couleur })), { position: [3, 0, -4], lacet: 90 }));
    assert.ok(lu.assise > .4 && lu.assise < .68, `${nom} assise ${lu.assise}`);
    assert.ok(lu.avant > -.45 && lu.avant < .1, `${nom} dossier ${lu.avant}`);
  }
  assert.deepEqual(relever({ l: 2, h: 1, p: 1, x: 0, y: 0, z: 0 }, []), { assise: null, avant: null });
});

test('un plaid épouse le meuble là où la photo le montre', () => {
  // Caméra en (0, 1, 0) qui regarde vers -z ; image de 100 × 100 ; un panneau à 3 de profondeur.
  const vue = { rayon: (px, py) => [(px - 50) / 100, (50 - py) / 100, -1] }, mur = [[[-3, -1, -3], [3, -1, -3], [3, 3, -3]], [[-3, -1, -3], [3, 3, -3], [-3, 3, -3]]];
  const plages = []; for (let y = 40; y < 70; y++) plages.push(y * 100 + 30, 30);
  const P = epouser(mur, { w: 100, h: 100, plages }, vue, 100, 100, .625).flat(), image = P.map(([x, y, z]) => [50 + 100 * x / -z, 50 - 100 * (y - 1) / -z]);
  const bout = k => [Math.min(...image.map(q => q[k])), Math.max(...image.map(q => q[k]))];
  assert.ok(bout(0)[0] >= 29 && bout(0)[0] < 33 && bout(0)[1] > 57 && bout(0)[1] <= 61, `largeur ${bout(0)}`);
  assert.ok(bout(1)[0] >= 39 && bout(1)[0] < 43 && bout(1)[1] > 67 && bout(1)[1] <= 71, `hauteur ${bout(1)}`);
  assert.ok(P.every(([, , z]) => z > -3 && z < -2.9), 'à peine devant le meuble');
  assert.equal(epouser([], { w: 100, h: 100, plages }, vue, 100, 100, .625), null);
});
