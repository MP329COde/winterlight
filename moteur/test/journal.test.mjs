// Tests du journal : format des lignes, images, ordre, bornes, remise à zéro, échecs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir, writeFile, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creerJournal, enMillieme } from '../io/journal.mjs';

const IMAGE = { data: new Uint8Array(4 * 4 * 3), width: 4, height: 4 };

// Horloge simulée : renvoie la valeur courante de `temps.now`.
function horlogeSimulee() {
  const temps = { now: 1000 };
  return { temps, horloge: () => temps.now };
}

// Fausse écriture JPEG : enregistre les appels sans rien écrire.
function ecritureSimulee() {
  const appels = [];
  const ecrire = async (chemin, image, qualite) => {
    appels.push({ chemin, image, qualite });
  };
  return { appels, ecrire };
}

// Lit actions.jsonl et renvoie les lignes décodées.
async function lignes(dossier) {
  const texte = await readFile(join(dossier, 'actions.jsonl'), 'utf8');
  return texte.split('\n').filter((l) => l.length > 0).map((l) => JSON.parse(l));
}

// Crée un dossier temporaire, l'utilise puis le supprime.
async function avecDossier(fn) {
  const dossier = await mkdtemp(join(tmpdir(), 'journal-'));
  try {
    await fn(dossier);
  } finally {
    await rm(dossier, { recursive: true, force: true });
  }
}

test('format : t, etape, action sans clés facultatives', async () => {
  await avecDossier(async (dossier) => {
    const { temps, horloge } = horlogeSimulee();
    const { ecrire } = ecritureSimulee();
    const j = await creerJournal({ dossier, horloge, ecrire });
    temps.now = 1500;
    await j.action('e1', 'Clic');
    await j.vider();
    const raw = await readFile(join(dossier, 'actions.jsonl'), 'utf8');
    assert.equal(raw, '{"t":0.5,"etape":"e1","action":"Clic"}\n');
  });
});

test('clés facultatives absentes non écrites, présentes écrites', async () => {
  await avecDossier(async (dossier) => {
    const { horloge } = horlogeSimulee();
    const { ecrire } = ecritureSimulee();
    const j = await creerJournal({ dossier, horloge, ecrire });
    await j.action('e1', 'A', { detail: 'bouton', element: 'btn-ok' });
    await j.action('e2', 'B', { note: undefined, traits: undefined });
    await j.vider();
    const [a, b] = await lignes(dossier);
    assert.deepEqual(Object.keys(a), ['t', 'etape', 'action', 'detail', 'element']);
    assert.equal(a.detail, 'bouton');
    assert.equal(a.element, 'btn-ok');
    assert.deepEqual(Object.keys(b), ['t', 'etape', 'action']);
  });
});

test('numérotation des images et qualité 82', async () => {
  await avecDossier(async (dossier) => {
    const { horloge } = horlogeSimulee();
    const { appels, ecrire } = ecritureSimulee();
    const j = await creerJournal({ dossier, horloge, ecrire });
    await j.action('e1', 'Premier', { image: IMAGE });
    await j.action('e2', 'Sans image');
    await j.action('e3', 'Second', { image: IMAGE });
    await j.vider();
    assert.deepEqual(
      appels.map((a) => a.chemin),
      [join(dossier, 'etapes', '001.jpg'), join(dossier, 'etapes', '002.jpg')],
    );
    assert.ok(appels.every((a) => a.qualite === 82 && a.image === IMAGE));
    const ls = await lignes(dossier);
    assert.equal(ls[0].image, 'etapes/001.jpg');
    assert.equal(ls[1].image, undefined);
    assert.equal(ls[2].image, 'etapes/002.jpg');
  });
});

test('ordre des lignes avec 30 appels simultanés', async () => {
  await avecDossier(async (dossier) => {
    const { horloge } = horlogeSimulee();
    // Délais d'écriture variables pour provoquer des fins dans le désordre sans file.
    const ecrire = async () => {
      await new Promise((r) => setTimeout(r, (Math.random() * 10) | 0));
    };
    const j = await creerJournal({ dossier, horloge, ecrire });
    const promesses = [];
    for (let i = 0; i < 30; i++) {
      promesses.push(j.action(`e${i}`, 'A', i % 2 ? { image: IMAGE } : {}));
    }
    await Promise.all(promesses);
    await j.vider();
    const ls = await lignes(dossier);
    assert.equal(ls.length, 30);
    assert.deepEqual(ls.map((l) => l.etape), Array.from({ length: 30 }, (_, i) => `e${i}`));
    const images = ls.filter((l) => l.image).map((l) => l.image);
    assert.equal(images.length, 15);
    assert.equal(images[0], 'etapes/001.jpg');
    assert.equal(images[14], 'etapes/015.jpg');
  });
});

test('arrondi à 1 décimale, bornes 0..1000, note entière 0..100', async () => {
  await avecDossier(async (dossier) => {
    const { horloge } = horlogeSimulee();
    const j = await creerJournal({ dossier, horloge, ecrire: ecritureSimulee().ecrire });
    await j.action('e1', 'A', { boite: [1.24, -5, 1500.06, 500.04] });
    await j.action('e2', 'B', { note: 150 });
    await j.action('e3', 'C', { note: 42.6 });
    await j.action('e4', 'D', { note: -3 });
    await j.vider();
    const [a, b, c, d] = await lignes(dossier);
    assert.deepEqual(a.boite, [1.2, 0, 1000, 500]);
    assert.equal(b.note, 100);
    assert.equal(c.note, 43);
    assert.equal(d.note, 0);
  });
});

test('trait contenant un nombre non fini retiré', async () => {
  await avecDossier(async (dossier) => {
    const { horloge } = horlogeSimulee();
    const j = await creerJournal({ dossier, horloge, ecrire: ecritureSimulee().ecrire });
    await j.action('e1', 'A', {
      traits: [[10.04, 20.06, 3000], [1, NaN, 3], [4, Infinity], [5.57, 6]],
    });
    await j.vider();
    const [a] = await lignes(dossier);
    assert.deepEqual(a.traits, [[10, 20.1, 1000], [5.6, 6]]);
  });
});

test('enMillieme convertit en millièmes', () => {
  assert.deepEqual(enMillieme([50, 25], 200, 100), [250, 250]);
});

test('remise à zéro à la création : étapes numérotées supprimées, autres fichiers gardés', async () => {
  await avecDossier(async (dossier) => {
    await mkdir(join(dossier, 'etapes'), { recursive: true });
    await writeFile(join(dossier, 'actions.jsonl'), '{"ancien":true}\n');
    await writeFile(join(dossier, 'etapes', '001.jpg'), 'x');
    await writeFile(join(dossier, 'etapes', '0042.jpg'), 'x');
    await writeFile(join(dossier, 'etapes', 'notes.txt'), 'garder');
    await writeFile(join(dossier, 'etapes', '12.jpg'), 'garder');
    const { horloge } = horlogeSimulee();
    await creerJournal({ dossier, horloge, ecrire: ecritureSimulee().ecrire });
    assert.equal(await readFile(join(dossier, 'actions.jsonl'), 'utf8'), '');
    assert.deepEqual((await readdir(join(dossier, 'etapes'))).sort(), ['12.jpg', 'notes.txt']);
  });
});

test('échec d\'écriture d\'image : rejet pour cet appel, la suite continue', async () => {
  await avecDossier(async (dossier) => {
    const { horloge } = horlogeSimulee();
    let n = 0;
    const ecrire = async () => {
      n += 1;
      if (n === 1) throw new Error('disque plein');
    };
    const j = await creerJournal({ dossier, horloge, ecrire });
    const echec = j.action('e1', 'Image cassée', { image: IMAGE });
    const suite = j.action('e2', 'Suivante', { image: IMAGE, note: 7 });
    await assert.rejects(echec, /disque plein/);
    await suite;
    await j.action('e3', 'Encore');
    await j.vider();
    const ls = await lignes(dossier);
    assert.deepEqual(ls.map((l) => l.etape), ['e2', 'e3']);
    // Le numéro n'est consommé qu'à la réussite.
    assert.equal(ls[0].image, 'etapes/001.jpg');
    assert.equal(ls[0].note, 7);
  });
});
