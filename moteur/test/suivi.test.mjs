// Tests du suivi de progression (horloge simulée, dossiers temporaires).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creerSuivi, etapeReprise, ecrireJson, lireJson } from '../io/suivi.mjs';

async function dossierTemp(t) {
  const dossier = await mkdtemp(join(tmpdir(), 'suivi-test-'));
  t.after(() => rm(dossier, { recursive: true, force: true }));
  return dossier;
}

function horlogeSimulee() {
  const h = { t: 0 };
  h.fn = () => h.t;
  return h;
}

const ETAPES = [
  { id: 'a', nom: 'Préparation', poids: 1 },
  { id: 'b', nom: 'Calcul', poids: 3 },
];

test('etat.json contient tous les champs attendus', async (t) => {
  const dossier = await dossierTemp(t);
  const h = horlogeSimulee();
  const suivi = creerSuivi({ dossier, etapes: ETAPES, materiel: 'CPU', horloge: h.fn });
  await suivi.debut('a');
  const etat = await lireJson(join(dossier, 'etat.json'));
  assert.equal(etat.etape, 'Préparation');
  assert.equal(etat.pourcent, 0);
  assert.equal(etat.restant_s, null);
  assert.equal(etat.fini, false);
  assert.equal(etat.erreur, null);
  assert.equal(etat.materiel, 'CPU');
  assert.equal(etat.avertissement, 'La machine peut chauffer et consommer davantage pendant le calcul.');
  assert.equal(new Date(etat.maj).toISOString(), etat.maj);
});

test('pourcentage pondéré par les poids des étapes', async (t) => {
  const dossier = await dossierTemp(t);
  const h = horlogeSimulee();
  const suivi = creerSuivi({ dossier, etapes: ETAPES, materiel: 'CPU', horloge: h.fn });
  const fichier = join(dossier, 'etat.json');
  await suivi.debut('a');
  h.t = 1000;
  await suivi.avance('a', 0.5); // 0.5 / 4 = 12.5 -> 12
  assert.equal((await lireJson(fichier)).pourcent, 12);
  h.t = 2000;
  await suivi.fin('a'); // 1 / 4 = 25
  assert.equal((await lireJson(fichier)).pourcent, 25);
  h.t = 3000;
  await suivi.debut('b');
  h.t = 4000;
  await suivi.avance('b', 0.5); // (1 + 1.5) / 4 = 62.5 -> 62
  assert.equal((await lireJson(fichier)).pourcent, 62);
});

test('le pourcentage ne recule jamais', async (t) => {
  const dossier = await dossierTemp(t);
  const h = horlogeSimulee();
  const suivi = creerSuivi({ dossier, etapes: ETAPES, materiel: 'CPU', horloge: h.fn });
  const fichier = join(dossier, 'etat.json');
  await suivi.debut('b');
  h.t = 1000;
  await suivi.avance('b', 0.5); // (3 * 0.5) / 4 = 37.5 -> 37
  assert.equal((await lireJson(fichier)).pourcent, 37);
  h.t = 2000;
  await suivi.avance('b', 0.1); // calcul brut 7, reste 37
  assert.equal((await lireJson(fichier)).pourcent, 37);
});

test('plafond à 99 avant termine, 100 après', async (t) => {
  const dossier = await dossierTemp(t);
  const h = horlogeSimulee();
  const suivi = creerSuivi({
    dossier,
    etapes: [{ id: 'x', nom: 'X', poids: 1 }],
    materiel: 'GPU',
    horloge: h.fn,
  });
  const fichier = join(dossier, 'etat.json');
  await suivi.debut('x');
  h.t = 1000;
  await suivi.avance('x', 1);
  let etat = await lireJson(fichier);
  assert.equal(etat.pourcent, 99);
  assert.equal(etat.fini, false);
  h.t = 2000;
  await suivi.termine();
  etat = await lireJson(fichier);
  assert.equal(etat.pourcent, 100);
  assert.equal(etat.fini, true);
  assert.equal(etat.erreur, null);
  assert.equal(etat.restant_s, 0);
});

test('restant_s : null avant 0.5 s écoulée', async (t) => {
  const dossier = await dossierTemp(t);
  const h = horlogeSimulee();
  const suivi = creerSuivi({
    dossier,
    etapes: [{ id: 'x', nom: 'X', poids: 1 }],
    materiel: 'CPU',
    horloge: h.fn,
  });
  const fichier = join(dossier, 'etat.json');
  await suivi.debut('x');
  h.t = 100;
  await suivi.avance('x', 1); // 99 % mais 0.1 s écoulée
  assert.equal((await lireJson(fichier)).restant_s, null);
});

test('restant_s : null sous 3 %, puis estimation', async (t) => {
  const dossier = await dossierTemp(t);
  const h = horlogeSimulee();
  const suivi = creerSuivi({
    dossier,
    etapes: [{ id: 'x', nom: 'X', poids: 1 }],
    materiel: 'CPU',
    horloge: h.fn,
  });
  const fichier = join(dossier, 'etat.json');
  await suivi.debut('x');
  h.t = 1000;
  await suivi.avance('x', 0.02); // 2 %
  assert.equal((await lireJson(fichier)).restant_s, null);
  h.t = 2000;
  await suivi.avance('x', 0.1); // 10 %, 2 s écoulées : 2 * 90 / 10 = 18
  assert.equal((await lireJson(fichier)).restant_s, 18);
});

test('écriture limitée à une fois par 200 ms, sauf fraction 1', async (t) => {
  const dossier = await dossierTemp(t);
  const h = horlogeSimulee();
  const suivi = creerSuivi({ dossier, etapes: ETAPES, materiel: 'CPU', horloge: h.fn });
  const fichier = join(dossier, 'etat.json');
  await suivi.debut('b'); // t=0 : écrit
  h.t = 50;
  await suivi.avance('b', 0.5); // ignoré (moins de 200 ms)
  assert.equal((await lireJson(fichier)).pourcent, 0);
  h.t = 250;
  await suivi.avance('b', 0.5); // écrit : (3*0.5)/4 = 37.5 -> 37
  assert.equal((await lireJson(fichier)).pourcent, 37);
  h.t = 260;
  await suivi.avance('b', 1); // fraction 1 : toujours écrit -> 75
  assert.equal((await lireJson(fichier)).pourcent, 75);
});

test('échec écrit fini et le message', async (t) => {
  const dossier = await dossierTemp(t);
  const h = horlogeSimulee();
  const suivi = creerSuivi({ dossier, etapes: ETAPES, materiel: 'CPU', horloge: h.fn });
  await suivi.debut('a');
  await suivi.echec('Mémoire insuffisante.');
  const etat = await lireJson(join(dossier, 'etat.json'));
  assert.equal(etat.fini, true);
  assert.equal(etat.erreur, 'Mémoire insuffisante.');
  assert.equal(etat.restant_s, null);
});

test('annulation écrit fini et erreur « Calcul annulé. »', async (t) => {
  const dossier = await dossierTemp(t);
  const h = horlogeSimulee();
  const suivi = creerSuivi({ dossier, etapes: ETAPES, materiel: 'CPU', horloge: h.fn });
  await suivi.debut('a');
  await suivi.annule();
  const etat = await lireJson(join(dossier, 'etat.json'));
  assert.equal(etat.fini, true);
  assert.equal(etat.erreur, 'Calcul annulé.');
});

test('reprise : même clé sans recalcul, clé différente recalcule', async (t) => {
  const dossier = await dossierTemp(t);
  let appels = 0;
  const calcul = async () => {
    appels += 1;
    return { n: appels };
  };

  const premier = await etapeReprise(dossier, 'scene1', 'v1', calcul);
  assert.deepEqual(premier, { valeur: { n: 1 }, repris: false });

  const repris = await etapeReprise(dossier, 'scene1', 'v1', calcul);
  assert.deepEqual(repris, { valeur: { n: 1 }, repris: true });
  assert.equal(appels, 1);

  const autre = await etapeReprise(dossier, 'scene1', 'v2', calcul);
  assert.deepEqual(autre, { valeur: { n: 2 }, repris: false });
  assert.equal(appels, 2);
});

test('50 appels simultanés à avance laissent un JSON valide', async (t) => {
  const dossier = await dossierTemp(t);
  const h = horlogeSimulee();
  const suivi = creerSuivi({ dossier, etapes: ETAPES, materiel: 'CPU', horloge: h.fn });
  await suivi.debut('b');
  const appels = [];
  for (let i = 1; i <= 50; i++) {
    appels.push(suivi.avance('b', i / 50));
  }
  await Promise.all(appels);
  const etat = await lireJson(join(dossier, 'etat.json'));
  assert.notEqual(etat, null);
  assert.equal(typeof etat.pourcent, 'number');
  assert.ok(etat.pourcent >= 0 && etat.pourcent <= 99);
  const restes = (await readdir(dossier)).filter((f) => f.endsWith('.tmp'));
  assert.deepEqual(restes, []);
});

test('ecrireJson crée le dossier et lireJson renvoie null si absent', async (t) => {
  const dossier = await dossierTemp(t);
  const chemin = join(dossier, 'sous', 'dossier', 'x.json');
  await ecrireJson(chemin, { ok: true });
  assert.deepEqual(await lireJson(chemin), { ok: true });
  assert.equal(await lireJson(join(dossier, 'absent.json')), null);
});
