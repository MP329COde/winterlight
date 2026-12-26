import test from 'node:test'; import assert from 'node:assert/strict'; import { dresser } from '../modele/dresser.mjs';
const obj = (type, x, y, z, l = .06, h = .02, p = .06) => ({ type, volume: { x, y, z, l, h, p, lacet: 0 }, pieces: [{ triangles: [[[x - l / 2, y, z - p / 2], [x + l / 2, y, z - p / 2], [x, y + h, z + p / 2]]] }] });
const image = ([x, y, z]) => [x / -z, (y - 1) / -z], meme = (a, b) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-9, `${a} / ${b}`);
const TABLE = () => obj('table à manger', 0, 0, -1.5, .7, .44, .5);

test('le couvert glisse sur le plateau sans bouger sur la photo, et la table s’allonge sous lui', () => {
  // Trois assiettes vues sur la table, mais placées à une mauvaise hauteur : trop haut, trop bas, par terre.
  const table = TABLE(), a = [obj('assiette', .1, .5, -1.9), obj('assiette', -.1, .38, -2.4), obj('assiette', .1, 0, -5)], avant = a.map(o => image(o.pieces[0].triangles[0][0])), loin = obj('assiette', 3, .44, -2);
  dresser([table, ...a, loin], { metre: .58 });
  for (const [i, o] of a.entries()) { assert.equal(o.volume.y, .44); meme(image(o.pieces[0].triangles[0][0]), avant[i]); }
  assert.equal(loin.volume.x, 3); assert.ok(table.volume.p > 1 && table.volume.l === .7); assert.ok(table.volume.z - table.volume.p / 2 < a[1].volume.z);
  assert.ok(Math.abs(Math.min(...table.pieces[0].triangles[0].map(q => q[2])) - (table.volume.z - table.volume.p / 2)) < 1e-9);
});
test('une table sans couvert au-delà d’elle ne change pas', () => {
  const table = TABLE(), a = obj('assiette', .1, .44, -1.6); dresser([table, a], { metre: .58 }); assert.equal(table.volume.p, .5); assert.equal(a.volume.z, -1.6);
});
test('la bougie et la couronne sont posées, la couronne couchée, la guirlande de table aussi', async () => {
  const { versScene } = await import('../sortie/scene.mjs'), table = TABLE(), bougie = obj('bougie', 0, .55, -1.3, .04, .15, .04), couronne = obj('couronne', 0, .5, -1.6, .3, .1, .3), g = { type: 'guirlande', ligne: { points: [[-.1, .55, -1.3], [0, .54, -1.3], [.1, .56, -1.3]] } };
  const cime = image([0, .7, -1.3]); dresser([table, bougie, couronne, g, ...[-.1, 0, .1].map(x => obj('assiette', x, .44, -1.45))], { metre: .58 });
  assert.equal(bougie.volume.y, .44); meme(image([bougie.volume.x, bougie.volume.y + bougie.volume.h, bougie.volume.z]), cime); assert.equal(couronne.volume.y, .44); assert.ok(couronne.posee);
  for (const p of g.ligne.points) { assert.ok(Math.abs(p[1] - (.44 + .03 * .58)) < 1e-9); assert.ok(p[2] < -1.3); } assert.equal(g.ligne.sag, 0);
  couronne.id = 'couronne-1'; const e = versScene({ objets: [couronne], metre: 1 }, { id: 'x', titre: 'x', camera: {}, lieu: 'dedans' }).scene.elements.find(q => q.type === 'wreath'); assert.deepEqual(e.rotation, [-90, 0, 0]);
});
test('une table non dressée n’attire pas les bougies voisines', () => {
  const table = TABLE(), bougie = obj('bougie', .1, .55, -2.6, .04, .15, .04); dresser([table, bougie], { metre: .58 }); assert.equal(bougie.volume.y, .55); assert.equal(table.volume.p, .5);
});
