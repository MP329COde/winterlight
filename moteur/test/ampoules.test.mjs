import test from 'node:test';
import assert from 'node:assert/strict';
import { compter, reglerFil, semerSapin } from '../sortie/ampoules.mjs';

// Photo sombre avec des points chauds tous les `pas` pixels sur la ligne du milieu, et le masque de cette bande.
function photo(pas, { couleur = [255, 200, 120], w = 256, h = 64 } = {}) {
  const data = new Uint8Array(w * h * 3).fill(30); if (pas) for (let x = 8; x < w - 8; x += pas) for (const dx of [0, 1]) for (const dy of [0, 1]) data.set(couleur, 3 * ((32 + dy) * w + x + dx));
  return { image: { width: w, height: h, data }, masque: { w, h, plages: [28, 29, 30, 31, 32, 33, 34, 35, 36].flatMap(y => [y * w, w]) } };
}
const vus = pas => { const p = photo(pas); return compter(p.image, p.masque); };

test('compte les points chauds de la photo, pas un mur sombre ni un point froid', () => {
  assert.equal(vus(16).points, 15); assert.equal(vus(8).points, 30); assert.equal(vus(0).allumes, 0);
  const froid = photo(16, { couleur: [200, 210, 255] }); assert.equal(compter(froid.image, froid.masque).allumes, 0);
});

test('une guirlande plus allumée sur la photo reçoit plus d’ampoules et plus grosses', () => {
  const reglage = (allumes, rameaux) => reglerFil({ allumes, longueur: 4, parPixel: 60, rameaux });
  const peu = reglage(300), beaucoup = reglage(4000);
  assert.ok(beaucoup.density > peu.density && beaucoup.bulbSize > peu.bulbSize);
  assert.ok(peu.density >= 9 && peu.bulbSize >= 1, 'un fil nu ne descend pas sous les réglages de l’application');
  assert.ok(reglage(20, true).density < 9, 'des rameaux sans point allumé portent moins d’ampoules');
  assert.deepEqual(reglerFil({ allumes: 100, longueur: 0, parPixel: 60 }), {});
});

test('un sapin très allumé sur la photo reçoit un semis de points sur sa face vue', () => {
  const sapin = { hauteur: 2.5, largeur: 1.3, ampoules: 250, boules: false, parPixel: 140 };
  const sombre = semerSapin({ ...sapin, allumes: 500, points: 20 });
  assert.equal(sombre.traces.length, 0); assert.equal(sombre.ampoules, 250);
  const clair = semerSapin({ ...sapin, allumes: 5500, points: 230 });
  assert.equal(clair.ampoules, 368); assert.ok(clair.traces.length >= 1);
  assert.equal(clair.params.wire, 'none'); assert.ok(clair.params.density >= 2 && clair.params.density <= 20);
  for (const trace of clair.traces) { assert.ok(trace.length >= 2 && trace.length <= 64); for (const [x, y, z] of trace) assert.ok(y >= 0 && y <= 2.5 && Math.hypot(x, z) <= .75 && z > -.3); }
});
