import test from 'node:test'; import assert from 'node:assert/strict';
import { voletsDe } from '../modele/exterieur.mjs'; import { cloture, lissesDeCloture } from '../sortie/scene.mjs'; import { compresser } from '../inventaire/masques.mjs';
test('la vitre entre deux volets est reconnue, pas une vitre collée à un bord ni une baie à plusieurs vitres', () => {
  const f = (id, ...boite) => ({ id, type: 'fenêtre', boite }), g = f('g', 100, 100, 200, 200), v = f('v', 125, 105, 172, 195);
  assert.equal(voletsDe([g, v]).get('v'), g); assert.equal(voletsDe([g, f('v', 101, 105, 150, 195)]).size, 0); assert.equal(voletsDe([g, v, f('w', 150, 105, 180, 195)]).size, 0); assert.equal(voletsDe([g]).size, 0);
});
test('une clôture de champ garde ses lisses, un garde-corps de terrasse reste ce qu’il est', () => {
  const w = 200, h = 100, bits = new Uint8Array(w * h); for (let x = 20; x < 180; x++) for (const y of [30, 60]) for (let k = 0; k < 6; k++) bits[(y + k) * w + x] = 1;
  const m = compresser(bits, w, h), boite = [100, 300, 900, 660], e = { id: 'garde-corps-1', type: 'garde-corps', boite }, c = { id: 'cloture-1', type: 'clôture', boite };
  assert.equal(lissesDeCloture(e, [e, c], m), 2); assert.equal(lissesDeCloture(e, [e], m), 0); assert.equal(lissesDeCloture({ ...e, pose_sur: 't' }, [e, c, { id: 't', type: 'terrasse', boite }], m), 0);
  const p = cloture([[0, 0, 0], [2, 0, 0], [4, 0, 0]], 1, 2, { lisse: [90, 90, 90], montant: [60, 60, 60], neige: true }); assert.equal(p.length, 3); assert.ok(p.every(q => q.triangles.length && q.triangles.flat(2).every(Number.isFinite) && !q.opacite));
});
test('un bas de mur en pierre finit à sa hauteur vue ; un éclat étroit ou un mur entier n’en est pas un', async () => {
  const { hautDuBas } = await import('../modele/exterieur.mjs'), mur = [[0, 0], [6, 0], [6, 5], [0, 5]], P = (l, h) => { const r = []; for (let u = .05; u < l; u += .08) for (let y = 0; y < h; y += .1) r.push([u, y]); return r; };
  assert.ok(Math.abs(hautDuBas(mur, P(6, 2)) - 1.9) < .15); assert.equal(hautDuBas(mur, P(1.5, 2)), null); assert.equal(hautDuBas(mur, P(6, 5)), null);
});
test('un montant de la balustrade d’un balcon n’est pas un poteau jusqu’au sol', async () => {
  const { montantDeBalcon } = await import('../modele/lineaires.mjs'), b = [{ type: 'balcon', boite: [355, 507, 481, 564] }, { type: 'garde-corps', boite: [355, 506, 481, 563] }];
  assert.equal(montantDeBalcon({ type: 'poteau', boite: [371, 464, 381, 563] }, b), true); assert.equal(montantDeBalcon({ type: 'poteau', boite: [371, 464, 381, 700] }, b), false); assert.equal(montantDeBalcon({ type: 'poteau', boite: [371, 464, 381, 563] }, [b[1]]), false);
});
test('une petite lampe haut sur un mur est une applique, un vrai lampadaire reste au sol', async () => {
  const { auMur } = await import('../inventaire/fusion.mjs'), mur = { type: 'mur', cadre: [496, 635, 998, 824] }, l = (...cadre) => ({ type: 'lampadaire extérieur', cadre });
  assert.equal(auMur(l(870, 677, 884, 700), [mur], 1126), true); assert.equal(auMur(l(618, 856, 666, 977), [mur], 1126), false); assert.equal(auMur(l(870, 777, 884, 820), [mur], 1126), false); assert.equal(auMur({ type: 'lampadaire' }, [mur], 1126), false);
});
