import test from 'node:test'; import assert from 'node:assert/strict';
import { neigeSurGlace } from '../modele/banquise.mjs'; import { compresser } from '../inventaire/masques.mjs';
import { ponton } from '../modele/fabriques/ponton.mjs'; import { OBJETS } from '../modele/fabriques/objets.mjs';

// Un ponton : des planches en bois, des longerons, des pieux qui descendent sous l'eau, et une couche de neige fine dessus.
const contour = [[0, 0], [3, 0], [3, 1], [0, 1]];
const hauts = triangles => triangles.flatMap(t => t.map(p => p[1]));
test('le ponton a des planches au ras du plancher, des pieux jusque sous l’eau et une neige de quelques centimètres', () => {
  const [planches, bois, neige] = ponton({ contour, y: 0, eau: -.8, metre: 1 });
  assert.ok(planches.triangles.length > 20, 'des planches');
  assert.ok(Math.max(...hauts(planches.triangles)) <= 1e-9, 'les planches ne dépassent pas le plancher');
  assert.ok(Math.min(...hauts(bois.triangles)) < -.8, 'les pieux descendent sous le niveau de l’eau');
  assert.ok(Math.max(...hauts(bois.triangles)) > .3, 'les pieux dépassent du plancher');
  assert.ok(Math.max(...hauts(neige.triangles)) <= .03 && Math.min(...hauts(neige.triangles)) >= -1e-9, 'la neige reste une couche fine sur le plancher');
  assert.notEqual(planches.couleur.join(), neige.couleur.join(), 'le bois n’est pas blanc comme la neige');
});

// La neige sur la glace : son bord s'amincit et se fond dans la glace.
const W = 200, H = 200, vue = { rayon: (x, y) => [0, (80 - y) / 1000, -1], pixel: ([x, y, z]) => Math.abs(z) > 1e4 ? [100, 80] : [x, z] };
const masque = compresser(new Uint8Array(W * H).fill(1, 81 * W), W, H);
const photo = dessin => { const data = new Uint8Array(W * H * 3); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.set(dessin(x, y), 3 * (y * W + x)); return { data, width: W, height: H }; };
const ciel = [120, 135, 170];
const scene = photo((x, y) => y <= 80 ? ciel : x < 70 ? [170, 180, 200] : x < 140 ? [110, 125, 160] : [240, 190, 110]);
test('le bord de la neige sur la glace s’amincit et se teinte comme la glace, sans marche', () => {
  const h = neigeSurGlace({ photo: scene, masque, neige: [120, 130, 160], vue, eau: 0, metre: 1 });
  assert.ok(h.ton, 'une teinte de bord est fournie');
  const moyenne = (f, a, b) => { let s = 0; for (let x = a; x < b; x++) s += f(x); return s / (b - a); };
  const coeur = moyenne(x => h(x, -150), 20, 50), bord = moyenne(x => h(x, -150), 62, 72);
  assert.ok(coeur > bord + .005, `coeur ${coeur}, bord ${bord}`);
  assert.ok(h.ton(30, -150)[3] === 1 && h.ton(71, -150)[3] < 1, `opacité du bord ${h.ton(71, -150)[3]}`);
  assert.ok(h.ton(71, -150).slice(0, 3).every(v => v < h.ton(30, -150)[0] + .01), 'le bord prend la teinte plus sombre de la glace');
});

// Le canoë : coque creuse, bouts relevés, bordage clair.
test('le canoë a des bouts relevés au-dessus de son milieu, une coque creuse et un bordage plus clair', () => {
  const [ext, int, bord] = OBJETS.bateau({ l: 3, h: .5, p: .8, couleur: [150, 100, 60] });
  const haut = t => Math.max(...t.flatMap(tr => tr.map(p => p[1]))), x = t => t.flatMap(tr => tr.map(p => p[0]));
  const bouts = ext.triangles.filter(tr => tr.every(p => Math.abs(p[0]) > 1.2)), milieu = ext.triangles.filter(tr => tr.every(p => Math.abs(p[0]) < .3));
  assert.ok(Math.max(...bouts.flatMap(tr => tr.map(p => p[1]))) > Math.max(...milieu.flatMap(tr => tr.map(p => p[1]))) + .1, 'les bouts sont plus hauts que le milieu');
  assert.ok(int.triangles.length > 0 && haut(int.triangles) <= haut(ext.triangles) + 1e-9, 'l’intérieur est creux, sous le plat-bord');
  assert.ok(bord.couleur.every((v, k) => v >= ext.couleur[k]), 'le bordage est plus clair que la coque');
  assert.ok(x(ext.triangles).length > 0);
});
