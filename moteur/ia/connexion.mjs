// L'assistant choisi par l'utilisateur dans Winterlight (local ou en ligne) : le moteur lit ce choix et pose ses questions, rien d'autre.
// La clé reste dans le fichier de réglages : jamais en argument, jamais écrite dans un journal ni dans un message d'erreur. La photo ne part que vers ce fournisseur.
import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

const CONNUS = {
  ollama: { genre: 'ollama', adresse: 'http://127.0.0.1:11434', local: true }, lmstudio: { genre: 'openai', adresse: 'http://127.0.0.1:1234/v1', local: true },
  anthropic: { genre: 'anthropic', adresse: 'https://api.anthropic.com/v1', env: 'ANTHROPIC_API_KEY' }, openai: { genre: 'openai', adresse: 'https://api.openai.com/v1', env: 'OPENAI_API_KEY' }, custom: { genre: 'openai', adresse: '' }
};
export const cheminReglages = () => process.env.WINTERLIGHT_AI_CONFIG || join(homedir(), '.winterlight', 'ai.json');

// Rend { nom, genre, adresse, modele, local, cle } ou { erreur }.
export function lireFournisseur(reglages, env = process.env) {
  const id = reglages?.provider, f = CONNUS[id]; if (!f) return { erreur: 'Aucune IA n’est connectée dans Winterlight.' };
  const modele = reglages.models?.[id], adresse = (reglages.baseUrls?.[id] || f.adresse).replace(/\/+$/, ''), cle = reglages.keys?.[id] || (f.env && env[f.env]) || null;
  if (!modele) return { erreur: 'Aucun modèle n’est choisi dans les réglages de l’IA.' }; if (!/^https?:\/\//.test(adresse)) return { erreur: 'L’adresse de l’IA est absente ou invalide.' };
  if (f.env && !cle) return { erreur: 'La clé de l’IA est absente des réglages.' };
  return { nom: id, genre: f.genre, adresse, modele, local: /^https?:\/\/(127\.|localhost|\[::1\])/.test(adresse), cle };
}
export async function fournisseurChoisi(chemin = cheminReglages()) {
  let r; try { r = JSON.parse(await readFile(chemin, 'utf8')); } catch { return { erreur: 'Aucune IA n’est connectée dans Winterlight.' }; } return lireFournisseur(r);
}

// Requête propre à chaque protocole. images : JPEG en base64.
export function requete(f, question, images, jetons) {
  const json = { 'content-type': 'application/json' };
  if (f.genre === 'ollama') return { url: `${f.adresse}/api/chat`, entetes: json, corps: { model: f.modele, stream: false, think: false, options: { temperature: 0, num_predict: jetons }, messages: [{ role: 'user', content: question, images }] } };
  if (f.genre === 'anthropic') return { url: `${f.adresse}/messages`, entetes: { ...json, 'x-api-key': f.cle, 'anthropic-version': '2023-06-01' }, corps: { model: f.modele, max_tokens: jetons, messages: [{ role: 'user', content: [...images.map(data => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } })), { type: 'text', text: question }] }] } };
  return { url: `${f.adresse}/chat/completions`, entetes: { ...json, ...(f.cle ? { authorization: `Bearer ${f.cle}` } : {}) }, corps: { model: f.modele, ...(f.local ? { temperature: 0, reasoning_effort: 'none', max_tokens: jetons } : {}), messages: [{ role: 'user', content: [...images.map(d => ({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${d}` } })), { type: 'text', text: question }] }] } };
}
export const lireReponse = (f, r) => (f.genre === 'ollama' ? r.message?.content : f.genre === 'anthropic' ? r.content?.filter(b => b.type === 'text').map(b => b.text).join('') : r.choices?.[0]?.message?.content) ?? '';

// Fonction demander(question, images) → texte. Les pannes sont dites simplement, sans l'adresse complète ni la clé.
export function assistant(f, { signal, delai = 180000, jetons = 400, pause = 2000, appel = fetch } = {}) {
  const demander = async (question, images = []) => {
    const q = requete(f, question, images, jetons), coupures = [AbortSignal.timeout(delai), ...(signal ? [signal] : [])]; let r;
    try { r = await appel(q.url, { method: 'POST', headers: q.entetes, body: JSON.stringify(q.corps), signal: AbortSignal.any(coupures) }); }
    catch (e) { if (signal?.aborted) throw e; throw new Error(e.name === 'TimeoutError' ? 'L’IA met trop de temps à répondre.' : 'L’IA ne répond pas : vérifiez qu’elle est démarrée.'); }
    if (!r.ok) throw new Error(`L’IA a refusé la demande (code ${r.status}).`); return lireReponse(f, await r.json());
  };
  // Un serveur local refuse parfois une question pendant qu'il charge ou libère un modèle : on repose la même une seconde fois.
  return async (question, images) => { try { return await demander(question, images); } catch (e) { if (signal?.aborted) throw e; await new Promise(r => setTimeout(r, pause)); return demander(question, images); } };
}
