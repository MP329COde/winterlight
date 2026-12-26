// De l'inventaire à la scène, en entier : construire() puis versScene() puis validateSceneData(), sur un inventaire synthétique.
// Aucune photo ni fichier externe. Deux cas : dedans et dehors. Sert à attraper les variables non définies que les tests unitaires ne touchent pas.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { construire } from '../modele/construire.mjs';
import { FABRIQUES } from '../modele/fabriques/index.mjs';
import { viseur } from '../modele/nuage.mjs';
import { compresser } from '../inventaire/masques.mjs';
import { versScene } from '../sortie/scene.mjs';
import { validateSceneData } from '../../src/scene-data.js';

const W = 240, H = 180, w = 60, h = 45, CAMERA = { champ: 60, inclinaison: 0, roulis: 0, cap: 0, confiance: 1 };

// Masque d'un rectangle en pixels de l'image.
const rect = ([x0, y0, x1, y1]) => { const bits = new Uint8Array(W * H); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) bits[y * W + x] = 1; return compresser(bits, W, H); };
const aireDe = ([x0, y0, x1, y1]) => (x1 - x0) * (y1 - y0) / (W * H) * 100;
const mille = ([x0, y0, x1, y1]) => [Math.round(x0 / W * 1000), Math.round(y0 / H * 1000), Math.round(x1 / W * 1000), Math.round(y1 / H * 1000)];
const el = (id, type, famille, rec, couleur, extra = {}) => { const [x0, y0, x1, y1] = mille(rec); return { id, type, famille, aire: aireDe(rec), boite: [x0, y0, x1, y1], contour: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], couleur, confiance: .9, ...extra }; };

// Profondeur : distance exacte du sol pour les pixels sous l'horizon, valeur fixe au-dessus.
function profondeur() {
  const v = viseur(CAMERA, W, H), depth = new Float64Array(w * h);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const r = v.rayon((x + .5) / w * W, (y + .5) / h * H); depth[i] = r[1] < -1e-3 ? -1 / r[1] : 8; }
  return { width: w, height: h, depth };
}

function inventaire(elements) {
  const masques = Object.fromEntries(elements.map(e => [e.id, rect(e._rec)]));
  return { elements: elements.map(({ _rec, ...e }) => e), masques, couverture: 1 };
}

const dedans = () => inventaire([
  el('sol-1', 'sol', 'structure', [0, 120, 240, 180], '#8a6a4a', { _rec: [0, 120, 240, 180] }),
  el('mur-1', 'mur', 'structure', [0, 20, 40, 120], '#e8dcc8', { _rec: [0, 20, 40, 120] }),
  el('mur-2', 'mur', 'structure', [200, 20, 240, 120], '#e8dcc8', { _rec: [200, 20, 240, 120] }),
  el('mur-3', 'mur', 'structure', [40, 40, 200, 120], '#e0d4bc', { _rec: [40, 40, 200, 120] }),
  el('plafond-1', 'plafond', 'structure', [0, 0, 240, 20], '#f4efe6', { _rec: [0, 0, 240, 20] }),
  el('table-1', 'table à manger', 'mobilier', [90, 95, 150, 118], '#6b4a2a', { _rec: [90, 95, 150, 118] }),
  el('poutre-1', 'poutre', 'structure', [40, 22, 200, 30], '#5a3c22', { _rec: [40, 22, 200, 30] }),
  el('fenetre-1', 'fenêtre', 'ouverture', [60, 50, 110, 95], '#9fc3e0', { _rec: [60, 50, 110, 95] }),
]);

const dehors = () => inventaire([
  el('ciel-1', 'ciel', 'zone', [0, 0, 240, 60], '#c9d8ea', { _rec: [0, 0, 240, 60] }),
  el('terrain-1', 'terrain', 'zone', [0, 110, 240, 180], '#7a9a5a', { _rec: [0, 110, 240, 180] }),
  el('maison-1', 'maison', 'structure', [60, 50, 170, 120], '#c8b090', { _rec: [60, 50, 170, 120] }),
  el('toit-1', 'toit', 'structure', [55, 30, 175, 60], '#4a3a30', { _rec: [55, 30, 175, 60] }),
  el('garde-1', 'garde-corps', 'structure', [40, 105, 200, 118], '#3a2a1a', { _rec: [40, 105, 200, 118] }),
  el('poteau-1', 'poteau', 'structure', [42, 90, 50, 120], '#3a2a1a', { _rec: [42, 90, 50, 120] }),
  el('cloture-1', 'clôture', 'structure', [200, 120, 240, 135], '#6a5a4a', { _rec: [200, 120, 240, 135] }),
  el('sapin-1', 'conifère', 'végétation', [10, 60, 40, 130], '#2a4a32', { _rec: [10, 60, 40, 130] }),
]);

const cas = [
  ['dedans', dedans, 'dedans'],
  ['dehors', dehors, 'dehors'],
];

for (const [nom, fabrique, lieu] of cas) {
  test(`construction complète, ${nom} : construire, versScene et validateSceneData sans erreur`, () => {
    const inv = fabrique(), camera = CAMERA;
    const s = construire({ camera, largeur: W, hauteur: H, inventaire: inv, profondeur: profondeur(), segments: [], lieu, photo: null, fabriques: FABRIQUES, rapide: true });
    assert.ok(Array.isArray(s.objets), 'construire() rend des objets');
    const sortie = versScene(s, { id: `bout-${nom}`, titre: `Bout en bout ${nom}`, camera, lieu, inventaire: inv, photo: null });
    assert.ok(sortie.scene.elements.length > 0, 'la scène a des éléments');
    const valide = validateSceneData(sortie.scene, { expectedId: `bout-${nom}` });
    assert.equal(valide.elements.length, sortie.scene.elements.length);
  });
}

test('une vitre dans une grande baie a son cadre juste devant celui de la baie : il reste visible', () => {
  const inv = dedans(), baie = inv.elements.find(e => e.id === 'fenetre-1');
  const vitre = el('fenetre-2', 'fenêtre', 'ouverture', [62, 52, 84, 93], '#9fc3e0', { _rec: [62, 52, 84, 93], parent: baie.id });
  inv.masques[vitre.id] = rect(vitre._rec); delete vitre._rec; inv.elements.push(vitre);
  const s = construire({ camera: CAMERA, largeur: W, hauteur: H, inventaire: inv, profondeur: profondeur(), segments: [], lieu: 'dedans', photo: null, fabriques: FABRIQUES, rapide: true });
  const proche = id => Math.max(...s.objets.find(o => o.id === id).pieces[0].triangles.flat().map(p => p[2]));
  assert.ok(proche(vitre.id) > proche(baie.id) + 1e-4, `vitre ${proche(vitre.id)}, baie ${proche(baie.id)}`);
});
