import test from 'node:test'; import assert from 'node:assert/strict';
import { conduitVu, couvrir } from '../modele/toiture.mjs'; import { viseur } from '../modele/nuage.mjs';
const toit = [[-3, 3, -10], [3, 3, -10], [3, 3, -4], [-3, 3, -4]], mur = (a, b, haut = 2.8) => ({ axe: 2, valeur: -5, contour: [[a, 0], [b, 0], [b, haut], [a, haut]] });
test('un toit plat couvre le mur que rien ne couvrait', () => {
  const r = couvrir(toit, [mur(-5, -2)], 1); assert.ok(r); assert.ok(Math.min(...r.map(p => p[0])) < -5.3); assert.ok(r.every(p => Math.abs(p[1] - 3) < 1e-6));
  assert.equal(couvrir(toit, [mur(-2, 2)], 1), null, 'déjà couvert'); assert.equal(couvrir(toit, [mur(-5, -2, 1.5)], 1), null, 'trop bas'); assert.equal(couvrir(toit, [mur(-12, -9)], 1), null, 'une autre maison'); assert.equal(couvrir(toit, [mur(-5, -2)], 1, { autres: [toit] }), null, 'plusieurs toits');
  assert.equal(couvrir([[-3, 3, -10], [3, 8, -10], [3, 8, -4], [-3, 3, -4]], [mur(-5, -2)], 1, {}), null, 'pan en pente');
});
test('le conduit d’un foyer se lit au-dessus de lui', () => {
  const W = 400, H = 300, vue = viseur({ champ: 60, inclinaison: 0, roulis: 0, cap: 0 }, W, H), v = { x: 0, y: 0, z: -4.5, l: 1, h: 1, p: .5 }, pans = [{ points: toit, epaisseur: .07 }], ph = noir => { const data = new Uint8Array(W * H * 3).fill(90); if (noir) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (Math.abs(x - W / 2) < 10) data.fill(20, 3 * (y * W + x), 3 * (y * W + x) + 3); return { width: W, height: H, data }; };
  const c = conduitVu(v, pans, { vue, photo: ph(true), metre: 1 }); assert.ok(c); assert.ok(Math.abs(c.x) < .06 && c.l > .2 && c.l < .5, JSON.stringify(c)); assert.ok(Math.abs(c.y + c.h - 2.93) < .02); assert.equal(conduitVu(v, pans, { vue, photo: ph(false), metre: 1 }), null);
});

test('un toit plat rogné par les arbres retrouve ses angles, pas là où l’on voit le ciel', async () => {
  const { equarrir } = await import('../modele/toiture.mjs'), t = [[-5, 3, -2], [-5, 3, 4], [5, 3, 4], [5, 3, -4], [-2, 3, -4]]; assert.deepEqual(equarrir(t, () => false), [[-5, 3, -4], [5, 3, -4], [5, 3, 4], [-5, 3, 4]]);
  const r = equarrir(t, ([x, , z]) => x < -2 && z < -2); assert.equal(r.length, 5); assert.ok(!r.some(p => p[0] === -5 && p[2] === -4));
});

test('les pointes d’un toit s’arrêtent où la photo les montre', async () => {
  const { borner } = await import('../modele/toiture.mjs'), r = [[-5, 3, -14], [5, 3, -14], [5, 3, -6], [-5, 3, -6]], u = p => p[0] / -p[2] * 100, b = borner(r, u, [-60, 90]); assert.ok(b.every(p => u(p) >= -60.01 && u(p) <= 90.01)); assert.equal(b.length, 4); assert.deepEqual(borner(r, u, [-1e3, 1e3]), r);
});

test('un bout de toit caché par un arbre suit la maison, l’autre reste où on le voit', async () => {
  const { boutsVus } = await import('../modele/toiture.mjs'), toit = { type: 'toit', boite: [200, 100, 500, 200] }, maison = { type: 'maison', aire: 9, boite: [150, 100, 480, 400] }, arbre = { type: 'conifère', boite: [100, 50, 210, 500] }, r = boutsVus(toit, [toit, maison, arbre]); assert.ok(Math.abs(r[0] - 133.5) < 1e-9); assert.equal(r[1], 500); assert.deepEqual(boutsVus(toit, [toit, maison]), [200, 500]); assert.deepEqual(boutsVus(toit, [toit, maison, { ...arbre, boite: [100, 50, 210, 390] }]), [200, 500], 'derrière la maison');
});

test('un toit unique couvre tous ses murs et reste un rectangle', async () => {
  const { abriter } = await import('../modele/toiture.mjs'), t = [[-5, 3, -14], [5, 3, -14], [5, 3, -6], [-5, 3, -6]], mur = (axe, valeur, a, b) => ({ axe, valeur, contour: [[a, 0], [b, 0], [b, 3], [a, 3]] });
  assert.deepEqual(abriter(t, [mur(2, -10, -7, 2)], .5), [[-7.5, 3, -14], [5, 3, -14], [5, 3, -6], [-7.5, 3, -6]]); assert.equal(abriter(t, [mur(2, -10, -4, 2), mur(0, 4, -12, -8)], .5), null);
});

test('un soubassement ferme le vide sous une façade surélevée, pas sous un mur au sol ni à l’étage', async () => {
  const { soubassements } = await import('../modele/toiture.mjs'), mur = (a, b, y) => ({ axe: 2, valeur: -9, epaisseur: .06, contour: [[a, y], [b, y], [b, y + 3], [a, y + 3]] });
  const r = soubassements([mur(0, 4, 1), mur(5, 8, 0), mur(0, 4, 3.5)], [1], .1, 1); assert.equal(r.length, 1); assert.ok(r[0].valeur < -9); assert.deepEqual([Math.min(...r[0].contour.map(p => p[0])), Math.max(...r[0].contour.map(p => p[0])), Math.max(...r[0].contour.map(p => p[1]))], [0, 4, 1]); assert.ok(Math.min(...r[0].contour.map(p => p[1])) < .1);
});
test('un versant prolongé par la planche de rive de l’autre côté est coupé, un versant caché en biais ne l’est pas', async () => {
  const { longueurVraie } = await import('../modele/toiture.mjs'), plein = [], biais = []; for (let u = 0; u < 5; u += .05) for (let v = 0; v < 2; v += .05) { plein.push([v, u]); if (u < 3 || v < 2 - (u - 3) * .7) biais.push([v, u]); }
  assert.equal(longueurVraie(plein), null); assert.equal(longueurVraie(biais), null);
  const rive = []; for (let u = 5; u < 9; u += .02) rive.push([.1 + (u - 5) * .3, u], [.2 + (u - 5) * .3, u]); const tout = [...plein, ...rive], loin = d => tout.map(([v, u]) => [v, u - d]), r = longueurVraie(loin(12)); assert.ok(r && Math.abs(r[1] + 7) < .35 && r[0] < -11.9, JSON.stringify(r)); assert.equal(longueurVraie(loin(-3)), null, 'bout qui tourne le dos à l’œil');
});
test('un toit dont la rive déduite passe devant des murs est adossé ; sous le ciel, il a bien deux versants', async () => {
  const { adosse } = await import('../modele/toiture.mjs'), W = 200, H = 100, vide = new Uint8Array(W * H), plein = vide.map((_, i) => i % W < 150 && Math.floor(i / W) < 70 ? 1 : 0);
  assert.equal(adosse([[40, 30], [120, 60]], vide, W, H), false); assert.equal(adosse([[40, 30], [120, 60]], plein, W, H), true); assert.equal(adosse([null, [120, 60]], plein, W, H), false);
});
test('un mur s’arrête sous le toit incliné qui le couvre, sauf s’il est vraiment vu au-dessus', async () => {
  const { sousToit } = await import('../modele/toiture.mjs'), L = Math.hypot(1, .5), toit = { n: [.5 / L, 1 / L, 0], points: [[0, 4, -9], [4, 2, -9], [4, 2, -5], [0, 4, -5]] }, mur = [[0, 0], [4, 0], [4, 4], [0, 4]], p = { axe: 2, valeur: -6 };
  const c = sousToit(mur, p, [toit]); assert.ok(c.every(([u, y]) => y <= 4 - u * .5 + 1e-9)); assert.ok(c.some(([u, y]) => u === 4 && y > 1.9));
  assert.equal(sousToit(mur, { axe: 2, valeur: -12 }, [toit]), mur, 'le toit est ailleurs'); assert.equal(sousToit(mur, p, [toit], { vues: [[3.5, 3.5], [3.6, 3.6], [1, 1]] }), mur, 'le mur monte plus haut');
});
test('un toit plat ne s’étend pas vers un mur lointain qui ne le touche pas', async () => {
  const { abriter } = await import('../modele/toiture.mjs'), t = [[-5, 3, -14], [5, 3, -14], [5, 3, -6], [-5, 3, -6]], mur = (axe, valeur, a, b) => ({ axe, valeur, contour: [[a, 0], [b, 0], [b, 3], [a, 3]] });
  assert.equal(abriter(t, [mur(2, -13, -25.5, -24)], .5, .6), null, 'un mur à 20 m ne fait pas déborder le toit');
  assert.deepEqual(abriter(t, [mur(2, -10, -7, 2), mur(2, -13, -25.5, -24)], .5, .6), [[-7.5, 3, -14], [5, 3, -14], [5, 3, -6], [-7.5, 3, -6]], 'le mur voisin couvre, le lointain est ignoré');
});
