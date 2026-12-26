import test from 'node:test';
import assert from 'node:assert/strict';
import { assistant, lireFournisseur, requete } from '../ia/connexion.mjs';
import { choisir, lireChoix } from '../ia/questions.mjs';

const CHOIX = ['bois', 'métal', 'pierre', 'tissu'].map(t => ({ id: t, texte: t }));
test('le fournisseur choisi dans l’application est lu, avec un message clair s’il manque', () => {
  const f = lireFournisseur({ provider: 'lmstudio', models: { lmstudio: 'm' } }, {}); assert.equal(f.local, true); assert.equal(f.genre, 'openai');
  assert.match(lireFournisseur({ provider: 'anthropic', models: { anthropic: 'm' } }, {}).erreur, /clé/); assert.match(lireFournisseur({}, {}).erreur, /connectée/); assert.equal(lireFournisseur({ provider: 'custom', models: { custom: 'm' }, baseUrls: { custom: 'http://192.168.1.4/v1' } }, {}).local, false);
});
test('chaque protocole reçoit l’image à sa façon', () => { const f = g => ({ genre: g, adresse: 'http://x', modele: 'm', local: true, cle: 'secret' }); assert.deepEqual(requete(f('ollama'), 'q', ['A'], 9).corps.messages[0].images, ['A']); assert.equal(requete(f('anthropic'), 'q', ['A'], 9).corps.messages[0].content[0].source.data, 'A'); assert.match(requete(f('openai'), 'q', ['A'], 9).corps.messages[0].content[0].image_url.url, /base64,A$/); });
test('une panne est dite sans jamais montrer la clé', async () => { const f = { genre: 'openai', adresse: 'http://x', modele: 'm', cle: 'secret' }; for (const appel of [async () => { throw new Error('secret'); }, async () => ({ ok: false, status: 401 })]) await assert.rejects(assistant(f, { appel, pause: 1 })('q'), e => /IA/.test(e.message) && !/secret/.test(e.message)); });
test('une réponse bavarde est lue, un nombre hors liste est ignoré', () => { assert.equal(lireChoix('Je dirais 2.', 4), 2); assert.equal(lireChoix('<think>1 ou 4</think>3', 4), 3); assert.equal(lireChoix('12', 4), null); });
test('un modèle qui choisit toujours la même place n’est pas cru', async () => { assert.equal((await choisir(async () => '1', 'q', CHOIX, [])).id, null); });
test('une vraie réponse, stable quel que soit l’ordre, est crue en deux questions', async () => { let n = 0; const r = await choisir(async q => { n++; return q.split('\n').find(l => l.endsWith('métal')).split('.')[0]; }, 'q', CHOIX, []); assert.equal(r.id, 'métal'); assert.equal(n, 2); });
test('un refus passager ne fait pas perdre la question', async () => { let n = 0; const d = assistant({ genre: 'openai', adresse: 'http://x', modele: 'm' }, { pause: 1, appel: async () => n++ ? { ok: true, json: async () => ({ choices: [{ message: { content: '3' } }] }) } : { ok: false, status: 400 } }); assert.equal(await d('q'), '3'); });
