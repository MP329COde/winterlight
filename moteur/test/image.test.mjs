// Tests du module image : aller-retour JPEG, réduction, gris, fichier absent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lireImage, ecrireJpeg, ecrirePng, gris } from '../io/image.mjs';

const L = 64;
const H = 48;

// Trois aplats : rouge, vert, bleu (en bandes verticales).
function troisAplats() {
  const data = new Uint8Array(L * H * 3);
  const couleurs = [[220, 30, 30], [30, 200, 60], [40, 60, 220]];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < L; x++) {
      const c = couleurs[Math.min(2, Math.floor((x * 3) / L))];
      const k = (y * L + x) * 3;
      data[k] = c[0];
      data[k + 1] = c[1];
      data[k + 2] = c[2];
    }
  }
  return { data, width: L, height: H };
}

let dossier;

test.before(async () => {
  dossier = await mkdtemp(join(tmpdir(), 'moteur-image-'));
});

test.after(async () => {
  if (dossier) await rm(dossier, { recursive: true, force: true });
});

test('aller-retour JPEG 64x48 : écart moyen inférieur à 6 par canal', async () => {
  const source = troisAplats();
  const chemin = join(dossier, 'aplats.jpg');
  await ecrireJpeg(chemin, source, 95);
  const relu = await lireImage(chemin);
  assert.equal(relu.width, L);
  assert.equal(relu.height, H);
  assert.equal(relu.data.length, L * H * 3);
  const ecart = [0, 0, 0];
  for (let i = 0; i < source.data.length; i++) {
    ecart[i % 3] += Math.abs(source.data[i] - relu.data[i]);
  }
  const n = (L * H);
  for (const e of ecart) assert.ok(e / n < 6, `écart moyen trop grand : ${e / n}`);
});

test('largeurMax réduit proportionnellement', async () => {
  const chemin = join(dossier, 'grand.jpg');
  await ecrireJpeg(chemin, troisAplats(), 90);
  const reduit = await lireImage(chemin, { largeurMax: 32 });
  assert.equal(reduit.width, 32);
  assert.equal(reduit.height, 24);
  assert.equal(reduit.data.length, 32 * 24 * 3);
});

test('largeurMax ne agrandit jamais', async () => {
  const chemin = join(dossier, 'petit.jpg');
  await ecrireJpeg(chemin, troisAplats(), 90);
  const pareil = await lireImage(chemin, { largeurMax: 500 });
  assert.equal(pareil.width, L);
  assert.equal(pareil.height, H);
});

test('gris : luminance pondérée sur un pixel connu', () => {
  const image = {
    data: new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 100, 100, 100]),
    width: 4,
    height: 1,
  };
  const g = gris(image);
  assert.equal(g.width, 4);
  assert.equal(g.height, 1);
  assert.ok(g.data instanceof Float32Array);
  assert.ok(Math.abs(g.data[0] - 0.299 * 255) < 1e-3);
  assert.ok(Math.abs(g.data[1] - 0.587 * 255) < 1e-3);
  assert.ok(Math.abs(g.data[2] - 0.114 * 255) < 1e-3);
  assert.ok(Math.abs(g.data[3] - 100) < 1e-3);
});

test('fichier absent : erreur claire en français', async () => {
  await assert.rejects(
    lireImage(join(dossier, 'absent.jpg')),
    /introuvable/,
  );
});

test('la copie de travail d’une grande photo a exactement les pixels et la taille lus par le moteur', async () => {
  const d = await mkdtemp(join(tmpdir(), 'copie-'));
  try {
    const W = 2720, H = 1530, data = new Uint8Array(W * H * 3); for (let i = 0; i < data.length; i++) data[i] = (i * 7) % 251;
    await ecrireJpeg(join(d, 'grande.jpg'), { data, width: W, height: H }); const lue = await lireImage(join(d, 'grande.jpg'), { largeurMax: 2000 });
    await ecrirePng(join(d, 'photo.png'), lue); const copie = await lireImage(join(d, 'photo.png')); assert.equal(copie.width, lue.width); assert.equal(copie.height, lue.height); assert.ok(Buffer.compare(Buffer.from(copie.data), Buffer.from(lue.data)) === 0);
  } finally { await rm(d, { recursive: true, force: true }); }
});
