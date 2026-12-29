// Atelier Maison de l'éditeur.
//   POST   /__editor/house/ai          { description, images: [jpeg base64], plan } : plan proposé par l'IA réglée
//   GET    /__editor/house/models      maisons enregistrées comme modèles (content/houses)
//   PUT    /__editor/house/models/:id  { label, plan }
//   DELETE /__editor/house/models/:id
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assistant, fournisseurChoisi } from '../moteur/ia/connexion.mjs';
import { parseAnswer, question } from '../src/house/ai-schema.js';
import { cleanPlan } from '../src/house/plan.js';

const ID = /^[a-z0-9][a-z0-9-]{0,47}$/;
const MAX_BODY = 12 * 1024 * 1024;
const fail = (status, message) => Object.assign(new Error(message), { status });

export async function handleHouse(req, res, url, { dir, readBody, send, provider = fournisseurChoisi, call }) {
  const [, , resource, part, id] = url.pathname.split('/');
  if (resource !== 'house') return false;
  const json = async () => JSON.parse((await readBody(req, MAX_BODY)).toString('utf8'));
  const folder = join(dir, 'houses');

  if (part === 'ai' && req.method === 'POST') {
    const body = await json();
    const images = (Array.isArray(body.images) ? body.images : []).filter(data => typeof data === 'string' && /^[A-Za-z0-9+/=]+$/.test(data)).slice(0, 4);
    const chosen = await provider();
    if (chosen.erreur) throw fail(409, `${chosen.erreur} Ouvrez l’Assistant (Ctrl+J), onglet Réglages.`);
    const stop = new AbortController();
    res.on?.('close', () => { if (!res.writableEnded) stop.abort(); });
    const ask = assistant(chosen, { jetons: 6000, delai: 600_000, signal: stop.signal, ...(call ? { appel: call } : {}) });
    const plan = cleanPlan(body.plan);
    let answer;
    try { answer = await ask(question(String(body.description ?? '').slice(0, 4000), plan, images.length), images); }
    catch (error) { throw fail(502, error.message); }
    try { send(res, 200, { plan: parseAnswer(answer, plan), model: chosen.modele, local: chosen.local }); }
    catch (error) { throw fail(422, error.message); }
    return true;
  }

  if (part === 'models' && !id && req.method === 'GET') {
    const names = await readdir(folder).catch(() => []);
    const list = [];
    for (const name of names.filter(item => item.endsWith('.json')).sort()) {
      try {
        const data = JSON.parse(await readFile(join(folder, name), 'utf8'));
        list.push({ id: name.slice(0, -5), label: String(data.label ?? name.slice(0, -5)).slice(0, 60), plan: cleanPlan(data.plan) });
      } catch { /* fichier illisible : ignoré */ }
    }
    send(res, 200, list);
    return true;
  }
  if (part === 'models' && id && ID.test(id)) {
    const path = join(folder, `${id}.json`);
    if (req.method === 'PUT') {
      const body = await json();
      await mkdir(folder, { recursive: true });
      await writeFile(path, `${JSON.stringify({ label: String(body.label ?? id).slice(0, 60), plan: cleanPlan(body.plan) }, null, 2)}\n`);
      send(res, 200, { id });
      return true;
    }
    if (req.method === 'DELETE') { await rm(path, { force: true }); send(res, 200, { id }); return true; }
  }
  throw fail(404, 'Ressource inconnue.');
}
