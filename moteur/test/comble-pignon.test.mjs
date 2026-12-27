import test from 'node:test';
import assert from 'node:assert/strict';
import { faiteVitre, largeurComble, lireComble, murSousToit, penteDeComble, sousComble, souslaPente } from '../modele/comble.mjs';
import { toucher } from '../modele/chevrons.mjs';
import { avisDe } from '../sortie/matieres.mjs';

const faite = 3.2, pan = s => { const P = []; for (let i = 0; i < 20; i++) for (let j = 0; j < 10; j++) { const x = s * (.6 + i * .07), z = -2 - j * .1; P.push([x, faite - Math.abs(x), z]); } return P; };
const nuage = l => ({ points: id => l[id] });
const c = { axe: 0, pente: 1, faite };

test('deux pans penchés qui se font face donnent le faîtage et la pente', () => {
  const r = lireComble({ plafonds: [{ id: 'g' }, { id: 'd' }], murs: [], nuage: nuage({ g: pan(-1), d: pan(1) }) });
  assert.ok(Math.abs(r.pente - 1) < .02 && Math.abs(r.faite - faite) < .02 && r.axe === 0);
});
test('un plafond plat, ou un seul pan penché, ne fait pas des combles', () => {
  const plat = pan(1).map(([x, , z]) => [x, 2.2, z]);
  assert.equal(lireComble({ plafonds: [{ id: 'g' }, { id: 'd' }], murs: [], nuage: nuage({ g: pan(-1), d: plat }) }), null);
  assert.equal(lireComble({ plafonds: [{ id: 'g' }], murs: [], nuage: nuage({ g: pan(-1) }) }), null);
});
test('le pan descend jusqu’au muret, la vitre du pignon suit le toit', () => {
  assert.deepEqual(largeurComble(c, [-9, 9]).map(v => +v.toFixed(2)), [-2.6, 2.6]);
  const p = penteDeComble(c, -1, -2, [-3, 0]);
  for (const q of p) assert.ok(Math.abs(q[1] - sousComble(c, q[0])) < 1e-9);
  const f = faiteVitre(c, [[-1.6, 1.1], [0, 2.7], [1.6, 1.1]]); assert.ok(f > 2.6 && f < 2.8);
  const v = souslaPente([[-1.6, .3], [1.6, .3], [1.6, 2.7], [-1.6, 2.7]], c, f);
  assert.equal(v.length, 5); assert.ok(v.every(([u, y]) => y <= f - Math.abs(u) + 1e-6));
});
test('un mur sous le toit ne dépasse pas les pans et garde son trou libre', () => {
  const trou = { a: -1, b: 1, bas: .5, haut: 2.2, contour: [[-1, .5], [1, .5], [1, 1.2], [0, 2.2], [-1, 1.2]] };
  const tris = murSousToit([-2, 2], [0, 3.2], [trou], .04, u => sousComble(c, u), 0);
  assert.ok(tris.flat().every(([u, y]) => y <= sousComble(c, u) + 1e-6));
  let aire = 0; for (const t of tris) if (t.every(p => p[2] > 0)) { const [a, b, d] = t; aire += Math.abs((b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1])) / 2; }
  assert.ok(Math.abs(aire - (4 * 1.2 + 4 - (1.4 + 1))) < .02, String(aire));
});
test('les chevrons se posent sur les pans, pas sur un plafond plat', () => {
  const t = toucher([.5, 1, -.5], { haut: 3.2, etendue: [[-9, 9], null, [-9, 0]], comble: c });
  assert.ok(Math.abs(1 + t - (faite - .5 * t)) < 1e-9);
});
test('sous du bois, un sol dit en laine reste un plancher', () => {
  const objets = [{ id: 's', type: 'sol' }, { id: 'a', type: 'plafond' }, { id: 'b', type: 'plafond' }, { id: 'm', type: 'mur' }];
  const calcul = new Map(['a', 'b', 'm'].map(id => [id, { matiere: 'bois', source: 'calcul' }]));
  assert.equal(avisDe(objets, [{ id: 's', sujet: 'matière', valeur: 'laine', voix: 2, essais: 2 }], calcul).get('s').matiere, 'bois');
});
