import test from 'node:test';
import assert from 'node:assert/strict';
import { avisDe, dominante, etoffer, matieresObjets, planDe, uvBoite, uvPlan } from '../sortie/matieres.mjs';
import { compresser } from '../inventaire/masques.mjs';
import { teinter } from '../io/textures.mjs';
import { versGlb } from '../io/glb.mjs';
import { repere } from '../modele/lames.mjs';

const r = (id, sujet, valeur, voix, essais) => ({ id, sujet, valeur, voix, essais });
test('seule une réponse unanime est crue ; un sens incertain suit la surface voisine de même matière', () => {
  const o = ['a', 'b', 'c'].map(id => ({ id, type: 'mur' })), m = avisDe(o, [r('a', 'matière', 'bois', 2, 2), r('a', 'sens', 'horizontal', 2, 2), r('b', 'matière', 'bois', 2, 2), r('b', 'sens', 'vertical', 2, 3), r('c', 'matière', 'pierre', 2, 3)]);
  assert.equal(m.get('b').sens, 'horizontal'); assert.equal(m.has('c'), false);
});
test('le plan d’un mur, d’un sol et d’un toit contient bien leur surface', () => {
  const mur = planDe({ panneau: { axe: 2, valeur: -5, contour: [[-1, 0], [1, 0], [1, 2], [-1, 2]] } }); assert.ok(mur.dedans([0, 0, -5])); assert.ok(!mur.dedans([2, 0, -5]));
  const sol = planDe({ dalle: { y: 0, contour: [[-1, 2], [1, 2], [1, 4], [-1, 4]] } }); assert.ok(sol.dedans([0, -1, -3])); assert.ok(!sol.dedans([0, -1, 3]));
  const toit = planDe({ pan: { points: [[-1, 2, -3], [1, 2, -3], [1, 3, -5], [-1, 3, -5]] } }); assert.ok(toit.v[1] > 0); assert.ok(toit.dedans([0, 1.5, -4]));
});
test('la teinte moyenne de la matière devient celle de l’objet, sans perdre son dessin', () => { const d = Uint8Array.from({ length: 300 }, (_, i) => i % 6 < 3 ? 60 : 120), t = teinter({ data: d, w: 10, h: 10 }, [90, 60, 30]); assert.ok(t[0] < 90 && t[3] > 90); assert.ok(t[2] < t[1] && t[1] < t[0]); });
test('une pièce habillée porte ses images et ses coordonnées dans le GLB', () => {
  const triangles = [[[0, 0, 0], [1, 0, 0], [0, 1, 0]]], images = { couleur: Buffer.from('abc'), normale: Buffer.from('defg'), orm: Buffer.from('h'), velours: .8 }, g = versGlb([{ id: 'x', type: 'tapis', pieces: [{ couleur: [200, 180, 160], triangles, images, uv: uvPlan(triangles, { u: [1, 0, 0], v: [0, 1, 0] }, [2, 2]) }] }]), j = JSON.parse(g.toString('utf8', 20, 20 + g.readUInt32LE(12)));
  assert.equal(j.images.length, 3); assert.equal(j.accessors[j.meshes[0].primitives[0].attributes.TEXCOORD_0].type, 'VEC2'); assert.equal(j.materials[0].normalTexture.index, 2); assert.deepEqual(j.extensionsUsed, ['KHR_materials_sheen']); for (const v of j.bufferViews) assert.equal(v.byteOffset % 4, 0);
});
test('des lames couchées sur un mur vont de gauche à droite', () => { const q = repere([[0, 0, 0], [3, 0, 0], [3, 2, 0], [0, 2, 0]], { vers: [1, 1, 5], sens: 'niveau' }); assert.ok(Math.abs(q.s[0]) > .99 && Math.abs(q.h[1]) > .99); });
test('un meuble reçoit sa matière sur ses grandes pièces, ni sur les pieds sombres ni sur les lampes', () => {
  const carre = (s, y = 0) => [[[0, y, 0], [s, y, 0], [0, y, s]], [[s, y, 0], [s, y, s], [0, y, s]]], carte = { taille_m: [1, 1] }, r = etoffer([{ couleur: [200, 180, 160], triangles: carre(2) }, { couleur: [30, 20, 10], triangles: carre(1) }, { couleur: [200, 180, 160], emission: 1, triangles: carre(1) }], carte);
  assert.equal(r[0].carte, carte); assert.equal(r[0].uv.length, 2); assert.ok(!r[1].carte && !r[2].carte);
});
test('le grain garde sa taille sur les trois faces d’un cube', () => { for (const t of [[[0, 0, 0], [1, 0, 0], [0, 1, 0]], [[0, 0, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 0], [0, 1, 0], [0, 0, 1]]]) { const [[a, b, c]] = uvBoite([t], [2, 2]); assert.ok(Math.abs(Math.hypot(b[0] - a[0], b[1] - a[1]) - .5) < 1e-9 && Math.abs(Math.hypot(c[0] - a[0], c[1] - a[1]) - .5) < 1e-9); } });
test('un mur noir et un mur clair réunis ne se mélangent pas ; un mur éclairé d’un côté reste entier', () => {
  const w = 160, h = 80, ph = f => { const data = new Uint8Array(w * h * 3); for (let i = 0; i < w * h; i++) data.fill(f(i % w), 3 * i, 3 * i + 3); return { data, width: w, height: h }; }, masque = { w, h, plages: [0, w * h] };
  const deux = dominante(masque, ph(x => x < 104 ? 140 : 28)), un = dominante(masque, ph(x => 110 + x / 4)); assert.ok(Math.abs(deux.part - .65) < .03); assert.equal(deux.masque.plages.reduce((s, v, i) => s + (i % 2 ? v : 0), 0), 104 * h); assert.equal(un.masque, masque);
});
test('un canapé et un fauteuil ont des arêtes rondes, dans la même boîte que leurs cotes', async () => {
  const { SIEGES } = await import('../modele/fabriques/sieges.mjs');
  for (const type of ['canapé', 'fauteuil']) {
    const t = SIEGES[type]({ l: 1, h: .9, p: .8, couleur: [120, 80, 40] }).flatMap(x => x.triangles), xs = t.flat().map(p => p[0]), ys = t.flat().map(p => p[1]), zs = t.flat().map(p => p[2]);
    assert.ok(Math.max(...xs) - Math.min(...xs) < 1.03 && Math.max(...zs) - Math.min(...zs) < .83 && Math.min(...ys) > -1e-9 && Math.max(...ys) < .93, type);
    assert.ok(!t.flat().some(p => Math.abs(p[0]) > .49 && Math.abs(p[2]) > .39 && p[1] < .01), `${type} : un coin vif à la base`);
  }
});
test('un siège de cuir brun uni reste uni : pas de carreau sur une housse que la photo ne répète pas', () => {
  const W = 120, H = 120, data = new Uint8Array(W * H * 3); for (let i = 0; i < W * H; i++) { data[3 * i] = 120; data[3 * i + 1] = 72; data[3 * i + 2] = 44; }
  const bits = new Uint8Array(W * H); for (let y = 30; y < 90; y++) for (let x = 20; x < 100; x++) bits[y * W + x] = 1;
  const masque = compresser(bits, W, H), vue = { pixel: p => [(p[0] + p[2]) * 100 + 60, p[1] * 100 + 60] }, vus = [{ o: { id: 'canape-1', type: 'canapé', volume: { x: 1, y: 0, z: 0, l: 1, h: .4, p: .4 } }, masque }];
  const avis = new Map([['canape-1', { matiere: 'tissu', source: 'habitude' }]]); const objets = vus.map(v => v.o);
  const bilan = matieresObjets(vus, { photo: { data, width: W, height: H }, vue, metre: 1, avis });
  assert.equal(bilan[0].matiere, 'cuir'); assert.ok(!/carreau/.test(bilan[0].invente?.motif ?? ''));
  assert.equal(objets[0].etoffee?.matiere, 'cuir');
});
test('des coussins de tissu à plusieurs teintes mais sans motif restent unis, chacun de sa couleur ; un vrai carreau est gardé', () => {
  const W = 240, H = 120, data = new Uint8Array(W * H * 3), bits = new Uint8Array(W * H), peindre = (x0, f) => { for (let y = 30; y < 90; y++) for (let x = x0; x < x0 + 60; x++) { bits[y * W + x] = 1; data.set(f(x - x0, y), 3 * (y * W + x)); } };
  // À gauche : un coussin clair dont une moitié est dans l'ombre. À droite : des bandes qui se répètent tous les douze pixels.
  peindre(10, x => x < 30 ? [200, 185, 160] : [120, 108, 92]); peindre(150, (x, y) => (x % 12 < 6) !== (y % 12 < 6) ? [150, 40, 40] : [225, 215, 190]);
  const masque = x0 => { const q = new Uint8Array(W * H); for (let y = 30; y < 90; y++) q.fill(1, y * W + x0, y * W + x0 + 60); return compresser(q, W, H); };
  const coussin = (id, x, couleur) => ({ id, type: 'coussin', volume: { x, y: 0, z: 0, l: .6, h: .6, p: .2 }, pieces: [{ couleur, triangles: [] }] });
  const vus = [{ o: coussin('coussin-1', 1, [170, 150, 130]), masque: masque(10) }, { o: coussin('coussin-2', 1, [150, 40, 40]), masque: masque(150) }];
  const vue = { pixel: p => [(p[0] + p[2]) * 100 + 60, p[1] * 100 + 60] }, avis = new Map(vus.map(v => [v.o.id, { matiere: 'tissu', source: 'habitude' }]));
  matieresObjets(vus, { photo: { data, width: W, height: H }, vue, metre: 1, avis });
  assert.ok(!/carreau/.test(vus[0].o.etoffee?.invente?.motif ?? ''), 'une ombre ne fait pas un tartan');
  assert.ok(/carreau/.test(vus[1].o.etoffee?.invente?.motif ?? ''), 'un carreau répété est gardé');
});
