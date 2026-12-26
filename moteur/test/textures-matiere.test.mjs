import test from 'node:test';
import assert from 'node:assert/strict';
import { extraireMatiere } from '../textures/index.mjs';
import { retirerEclairage, versLineaire, versSrgb } from '../textures/eclairage.mjs';

const bruit = (x, y) => { const v = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return v - Math.floor(v); };
const fabriquer = (w, h, f) => { const data = new Uint8Array(w * h * 3); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(f(x, y), (y * w + x) * 3); return { data, w, h }; };
// Lames verticales de 16 px, joint sombre, sous un éclairage qui passe de 1 à 0,4 de haut en bas.
const lames = (lumiere = () => 1) => fabriquer(160, 120, (x, y) => [150, 100, 60].map(c => versSrgb(versLineaire(c) * (x % 16 === 0 ? .4 : .85 + .3 * bruit(x >> 1, y >> 3)) * lumiere(x, y))));
const redresse = (image, extra = {}) => ({ image, valide: new Uint8Array(image.w * image.h).fill(1), px_par_m: 200, pas_m: .08, sens: 'vertical', ...extra });
const moyenne = (data, garder) => { const s = [0, 0, 0]; let n = 0; for (let i = 0; i < data.length / 3; i++) if (garder(i)) { n++; for (let k = 0; k < 3; k++) s[k] += versLineaire(data[i * 3 + k]); } return s.map(v => v / n); };

test('un éclairage lent est retiré, la teinte de la matière reste', () => {
  const image = lames((x, y) => 1 - .6 * y / 120), net = retirerEclairage(image, new Uint8Array(160 * 120).fill(1), { rayon: 20 });
  const bande = y0 => { let s = 0; for (let y = y0; y < y0 + 20; y++) for (let x = 0; x < 160; x++) s += net.rvb[(y * 160 + x) * 3]; return s; };
  assert.ok(Math.abs(bande(90) / bande(10) - 1) < .2, `${bande(90) / bande(10)}`);
});

test('un objet devant la surface est écarté', () => {
  const image = lames(), sale = fabriquer(160, 120, (x, y) => x > 60 && x < 90 && y > 40 && y < 70 ? [20, 90, 200] : image.data.subarray((y * 160 + x) * 3, (y * 160 + x) * 3 + 3));
  const net = retirerEclairage(sale, new Uint8Array(160 * 120).fill(1));
  assert.equal(net.valide[55 * 160 + 75], 0);
  assert.equal(net.valide[10 * 160 + 10], 1);
});

test('des lames donnent une matière raccordable, au pas mesuré, à la bonne teinte', () => {
  const image = lames(), m = extraireMatiere({ redresse: redresse(image), indice: { matiere: 'bois' } });
  assert.equal(m.matiere, 'bois');
  const { data, w, h } = m.couleur, pas = Math.round(m.couleur.w * .08 / m.taille_m[0]);
  assert.ok(w <= 1024 && h <= 1024);
  for (const carte of [m.normale, m.rugosite, m.occlusion, m.hauteur]) assert.deepEqual([carte.w, carte.h], [w, h]);
  // La tuile contient un nombre entier de lames.
  assert.ok(Math.abs(m.taille_m[0] / .08 - Math.round(m.taille_m[0] / .08)) < 1e-6);
  // Raccord : le saut d'un bord à l'autre n'est pas plus fort qu'entre deux colonnes voisines.
  const saut = (a, b) => { let s = 0; for (let y = 0; y < h; y++) for (let k = 0; k < 3; k++) s += Math.abs(data[(y * w + a) * 3 + k] - data[(y * w + b) * 3 + k]); return s; };
  const voisins = Array.from({ length: w - 1 }, (_, x) => saut(x, x + 1)).sort((a, b) => a - b);
  assert.ok(saut(w - 1, 0) <= voisins[Math.floor(voisins.length * .98)], `${saut(w - 1, 0)} > ${voisins[Math.floor(voisins.length * .98)]}`);
  // Les joints restent espacés du pas.
  const profil = Array.from({ length: w }, (_, x) => { let s = 0; for (let y = 0; y < h; y++) s += data[(y * w + x) * 3]; return s; });
  const sombres = profil.map((v, x) => [v, x]).sort((a, b) => a[0] - b[0]).slice(0, Math.round(w / pas)).map(([, x]) => x % pas);
  assert.ok(sombres.every(x => Math.min(Math.abs(x - sombres[0]), pas - Math.abs(x - sombres[0])) <= 2), `pas ${pas}, phases ${sombres}`);
  const attendue = moyenne(image.data, () => true), rendue = moyenne(data, () => true);
  attendue.forEach((v, k) => assert.ok(Math.abs(rendue[k] / v - 1) < .12, `canal ${k} : ${rendue[k]} / ${v}`));
});

test('même entrée, même résultat ; une laine reçoit des mèches, annoncées comme inventées', () => {
  const image = fabriquer(64, 64, (x, y) => [200, 190, 175].map(c => c - 20 + 40 * bruit(x, y)));
  const a = extraireMatiere({ redresse: redresse(image, { pas_m: 0, sens: null, px_par_m: 120 }), indice: { matiere: 'laine' } });
  const b = extraireMatiere({ redresse: redresse(image, { pas_m: 0, sens: null, px_par_m: 120 }), indice: { matiere: 'laine' } });
  assert.deepEqual(a.couleur.data, b.couleur.data);
  assert.ok(a.amplitude_m >= .004);
  assert.match(a.invente.relief, /synthétisé/);
  const hauteurs = new Set(a.hauteur.data);
  assert.ok(hauteurs.size > 40);
});

test('trop peu de surface, du verre ou un échec du redressement donnent une raison', () => {
  const image = lames();
  assert.match(extraireMatiere({ redresse: { matiere: null, raison: 'surface de biais' } }).raison, /biais/);
  assert.match(extraireMatiere({ redresse: redresse(image), indice: { matiere: 'verre' } }).raison, /verre/);
  const masquee = redresse(image); masquee.valide.fill(0);
  assert.match(extraireMatiere({ redresse: masquee }).raison, /visible/);
});

test('un bois éclairé par des lampes de couleurs garde une seule teinte', () => {
  const image = lames(), data = image.data.map((v, i) => { const x = (i / 3 | 0) % 160; return Math.min(255, v * (i % 3 === 2 ? (x < 80 ? 1.8 : .5) : 1)); });
  const m = extraireMatiere({ redresse: redresse({ data, w: 160, h: 120 }), indice: { matiere: 'bois' } });
  const rapports = [];
  for (let x = 0; x < m.couleur.w; x += 7) { let r = 0, b = 0; for (let y = 0; y < m.couleur.h; y += 5) { const i = (y * m.couleur.w + x) * 3; r += m.couleur.data[i]; b += m.couleur.data[i + 2]; } rapports.push(b / r); }
  rapports.sort((a, b) => a - b);
  assert.ok(rapports.at(-3) / rapports[2] < 1.6, `${rapports.at(-3) / rapports[2]}`);
});

test('un pas de lame invraisemblable est remplacé, et c’est dit', () => {
  const m = extraireMatiere({ redresse: redresse(lames(), { pas_m: .7 }), indice: { matiere: 'bois' } });
  assert.match(m.invente.pas, /12 cm/);
  assert.equal(m.mesure.pas, undefined);
});

test('un simple morceau de photo, sans pas ni sens, suffit (surface courbe)', () => {
  const image = fabriquer(48, 40, (x, y) => [180, 40, 40].map(c => c * (.8 + .4 * bruit(x, y))));
  const m = extraireMatiere({ redresse: { image, px_par_m: 90 }, indice: { matiere: 'tissu' } });
  assert.equal(m.matiere, 'tissu');
});

test('une laine unie aux plis marqués rend une couleur sans grandes taches ; un tissu à deux teintes pris sur un meuble devient un carreau', () => {
  const plis = fabriquer(96, 96, (x, y) => [190, 160, 130].map(c => c * (.6 + .4 * Math.abs(Math.sin((x + y) / 14)))));
  const contraste = m => { const { data, w, h } = m.couleur, blocs = []; for (let by = 0; by + 64 <= h; by += 64) for (let bx = 0; bx + 64 <= w; bx += 64) { let s = 0; for (let y = by; y < by + 64; y++) for (let x = bx; x < bx + 64; x++) s += data[(y * w + x) * 3]; blocs.push(s / 4096); } return Math.max(...blocs) - Math.min(...blocs); };
  const laine = extraireMatiere({ redresse: { image: plis, px_par_m: 100 }, indice: { matiere: 'laine' } });
  assert.match(laine.invente.motif, /une seule teinte/);
  assert.ok(contraste(laine) < 12, `${contraste(laine)}`);
  const rayures = fabriquer(96, 96, x => (x >> 3) % 2 ? [170, 30, 30] : [225, 220, 205]);
  const tissu = extraireMatiere({ redresse: { image: rayures, px_par_m: 100 }, indice: { matiere: 'tissu' } });
  assert.match(tissu.invente.motif, /carreau/);
});

test('un cuir uni rend sa couleur et un grain, sans recopier plis ni reflets', () => {
  const image = fabriquer(96, 96, (x, y) => [110, 62, 36].map(c => c * (.7 + .5 * Math.abs(Math.sin(x / 11)))));
  const m = extraireMatiere({ redresse: { image, px_par_m: 100 }, indice: { matiere: 'cuir' } });
  assert.equal(m.matiere, 'cuir');
  assert.match(m.invente.motif, /grain synthétisé/);
  assert.ok(m.couleur.data[0] > m.couleur.data[2], 'reste brun');
});

test('un tissu à carreaux pris sur un meuble devient un carreau régulier aux couleurs vues', () => {
  const rouge = [150, 40, 35], beige = [190, 165, 130];
  const image = fabriquer(96, 96, (x, y) => ((x % 24 < 8) || ((y + (x >> 3)) % 24 < 8) ? rouge : beige));
  const m = extraireMatiere({ redresse: { image, px_par_m: 160 }, indice: { matiere: 'tissu' } });
  assert.match(m.invente.motif, /carreau/);
  const { data, w, h } = m.couleur, rang = y => Array.from({ length: w }, (_, x) => data[(y * w + x) * 3 + 1]);
  assert.ok(Math.max(...rang(0)) - Math.min(...rang(0)) > 25, 'bandes visibles');
  assert.ok(Math.abs(data[0] - data[(w - 1) * 3]) < 40 && h > 0, 'raccord');
});

test('un rideau aux plis marqués reste uni, même à plusieurs teintes', () => {
  const image = fabriquer(96, 96, x => ((x >> 3) % 2 ? [150, 40, 35] : [190, 165, 130]));
  const m = extraireMatiere({ redresse: { image, px_par_m: 160 }, indice: { matiere: 'tissu', objet: 'rideau' } });
  assert.match(m.invente.motif, /une seule teinte/);
});
