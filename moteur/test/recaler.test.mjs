import test from 'node:test';
import assert from 'node:assert/strict';
import { recaler, transformer } from '../rendu/recaler.mjs';
import { boites } from '../rendu/positions.mjs';
import { rendre } from '../rendu/triangles.mjs';
import { viseur } from '../modele/nuage.mjs';
import { pave, poser } from '../modele/formes.mjs';
const W = 400, H = 300, camera = { champ: 50, inclinaison: 0, roulis: 0, cap: 0 }, bloc = v => [{ couleur: [9, 9, 9], triangles: poser(pave(v.l, v.h, v.p), { position: [v.x, v.y, v.z], lacet: v.lacet }) }];
const image = l => rendre(l.flatMap((v, id) => bloc(v)[0].triangles.map(q => ({ p: q.map(p => [p[0], p[1] - 1, p[2]]), couleur: [0, 0, 0], id }))), camera, W, H, {}).ids;
const masque = (ids, i) => { const plages = []; for (let k = 0; k < ids.length; k++) if (ids[k] === i) { const d = k; while (ids[k + 1] === i) k++; plages.push(d, k + 1 - d); } return { w: W, h: H, plages }; };
const monter = (vrais, poses) => { const ids = image(vrais), b = boites(ids, W, H), elements = vrais.map((v, i) => ({ id: `o${i}`, type: 'chaise', boite: b.get(i) })), masques = Object.fromEntries(vrais.map((v, i) => [`o${i}`, masque(ids, i)])); return { scene: { objets: poses.map((v, i) => ({ id: `o${i}`, type: 'chaise', volume: { ...v }, pieces: bloc(v) })) }, inventaire: { elements, masques } }; };
test('un objet mal placé et trop petit revient sur son image', () => {
  const vrai = { x: .4, y: 0, z: -4, l: .5, h: .6, p: .5, lacet: 0 }, { scene, inventaire } = monter([vrai], [{ ...vrai, x: .7, z: -4.6, h: .45 }]), r = recaler(scene, { inventaire, camera, largeur: W, hauteur: H, vue: viseur(camera, W, H) }), v = scene.objets[0].volume;
  assert.deepEqual(r.corriges, ['o0']); assert.ok(Math.abs(v.x - .4) < .06, `x ${v.x}`); assert.ok(Math.abs(v.z + 4) < .35, `z ${v.z}`); assert.equal(v.y, 0);
});
test('un objet déjà juste ne bouge pas', () => {
  const vrai = { x: -.3, y: 0, z: -4, l: .5, h: .6, p: .5, lacet: 20 }, { scene, inventaire } = monter([vrai], [vrai]); recaler(scene, { inventaire, camera, largeur: W, hauteur: H, vue: viseur(camera, W, H) }); const v = scene.objets[0].volume; assert.ok(Math.hypot(v.x - vrai.x, v.z - vrai.z) < .05);
});
test('étirer un volume tourné garde sa forme dans son propre repère', () => {
  const v = { x: 1, y: 0, z: -3, l: 1, h: 1, p: .5, lacet: 90 }, t = transformer(bloc(v)[0].triangles, v, { ...v, l: 2 }).flat(); assert.ok(Math.abs(Math.max(...t.map(p => p[2])) + 2) < 1e-6); assert.ok(Math.abs(Math.max(...t.map(p => p[0])) - 1.25) < 1e-6);
});

test('un coussin ne quitte jamais son canapé, même si l’image le demande', () => {
  const siege = { x: 0, y: 0, z: -4, l: 2, h: .8, p: .9, lacet: 0 }, vrai = { x: 1.6, y: .4, z: -4.1, l: .5, h: .4, p: .15, lacet: 0 }, { scene, inventaire } = monter([siege, vrai], [siege, { ...vrai, x: .1 }]); scene.objets[0].type = 'canapé'; scene.objets[1].type = 'coussin'; scene.objets[1].support = 'o0'; inventaire.elements[0].type = 'canapé'; inventaire.elements[1].type = 'coussin';
  recaler(scene, { inventaire, camera, largeur: W, hauteur: H, vue: viseur(camera, W, H), types: new Set(['coussin']) }); const v = scene.objets[1].volume; assert.ok(v.x <= .8 - v.l / 2 + 1e-6, `x ${v.x}`); assert.equal(v.z, -4.1); assert.equal(v.y, .4);
});

test('le recalage ne laisse jamais la scène plus loin de la photo qu’au départ', async () => {
  const { ecart } = await import('../rendu/recaler.mjs'); let g = 7; const h = () => (g = g * 16807 % 2147483647) / 2147483647;
  for (let n = 0; n < 6; n++) {
    const vrais = Array.from({ length: 5 }, (_, i) => ({ x: -1 + i * .45 + h() * .2, y: 0, z: -3.5 - h() * 2, l: .5, h: .5 + h() * .3, p: .5, lacet: 0 })), poses = vrais.map(v => ({ ...v, x: v.x + (h() - .5) * .5, z: v.z * (.85 + h() * .3), h: v.h * (.8 + h() * .4) })), { scene, inventaire } = monter(vrais, poses);
    const total = l => { const ids = image(l), b = boites(ids, W, H); return inventaire.elements.reduce((s, e, i) => { if (!e.boite) return s; const { plages } = inventaire.masques[e.id]; let c = 0, a = 0, m = 0; for (let k = 0; k < plages.length; k += 2) { a += plages[k + 1]; for (let j = plages[k]; j < plages[k] + plages[k + 1]; j++) if (ids[j] === i) c++; } for (const x of ids) if (x === i) m++; return s + ecart(e.boite, b.get(i), c / Math.max(1, a + m - c), { kl: 1, kh: 1, kd: 1 }); }, 0); };
    const avant = total(poses); recaler(scene, { inventaire, camera, largeur: W, hauteur: H, vue: viseur(camera, W, H) }); const apres = total(scene.objets.map(o => o.volume)); assert.ok(apres <= avant + 1e-6, `essai ${n} : ${avant} → ${apres}`);
  }
});

test('un rocher, bâti par le moteur, se recale en taille comme les autres objets', () => {
  const vrai = { x: .4, y: 0, z: -4, l: .5, h: .6, p: .5, lacet: 0 }, { scene, inventaire } = monter([vrai], [{ ...vrai, x: .4, z: -4, h: .3 }]); scene.objets[0].type = 'rocher'; inventaire.elements[0].type = 'rocher';
  const r = recaler(scene, { inventaire, camera, largeur: W, hauteur: H, vue: viseur(camera, W, H) }), v = scene.objets[0].volume;
  assert.deepEqual(r.corriges, ['o0']); assert.ok(v.h > .35, `h ${v.h}`);
});
