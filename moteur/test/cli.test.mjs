// La commande refuse clairement ce qu'elle ne peut pas lire, et l'écrit dans etat.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { creerImage } from '../io/dessin.mjs';
import { ecrireJpeg } from '../io/image.mjs';

const CLI = fileURLToPath(new URL('../cli.mjs', import.meta.url));
const lancer = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });

test('photos inexploitables : message clair, jamais de scène inventée', async () => {
  const d = await mkdtemp(join(tmpdir(), 'moteur-cli-'));
  try {
    await writeFile(join(d, 'cassee.jpg'), 'pas une image');
    await ecrireJpeg(join(d, 'unie.jpg'), creerImage(320, 240, [120, 120, 120]));
    await ecrireJpeg(join(d, 'petite.jpg'), creerImage(90, 60, [0, 0, 0], [255, 255, 255]));
    for (const [nom, attendu] of [['cassee', /abîmé/], ['unie', /presque unie/], ['petite', /trop petite/], ['absente', /introuvable/]]) {
      const r = lancer(join(d, `${nom}.jpg`), '--sortie', join(d, nom));
      assert.equal(r.status, 1, nom);
      const etat = JSON.parse(await readFile(join(d, nom, 'etat.json'), 'utf8'));
      assert.match(etat.erreur, attendu); assert.equal(etat.fini, true);
      assert.doesNotMatch(etat.erreur, /\n/);
    }
  } finally { await rm(d, { recursive: true, force: true }); }
});

test('options fausses : aide et code 2', () => {
  assert.equal(lancer().status, 2);
  assert.equal(lancer('x.jpg', '--sortie', 'y', '--mode', 'turbo').status, 2);
});
