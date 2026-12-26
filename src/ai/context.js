// Compression automatique du contexte d'une conversation avec outils.
// Messages neutres : { role: 'user'|'assistant'|'tool', text, images?, calls?, id?, name?, pinned? }.
// 1. anciennes images retirées (la photo de référence, « pinned », reste) ; 2. anciens résultats d'outils tronqués ;
// 3. si cela ne suffit pas, le début de la conversation est remplacé par un résumé rédigé par le modèle.
export const IMAGE_TOKENS = 1200;
const KEEP_RECENT = 8;
const KEEP_IMAGES = 2;

export const estimateText = text => Math.ceil(String(text ?? '').length / 3.5);
export function estimateTokens(messages, extra = '') {
  let total = estimateText(extra);
  for (const message of messages) {
    total += 6 + estimateText(message.text) + (message.images?.length ?? 0) * IMAGE_TOKENS;
    if (message.calls?.length) total += estimateText(JSON.stringify(message.calls));
  }
  return total;
}

// Répartition de ce qui occupe le contexte, pour la jauge du panneau.
export function contextBreakdown(messages, { system = '', tools = 0 } = {}) {
  const parts = { system: estimateText(system), tools, chat: 0, results: 0, images: 0 };
  for (const message of messages) {
    const calls = message.calls?.length ? estimateText(JSON.stringify(message.calls)) : 0;
    parts[message.role === 'tool' ? 'results' : 'chat'] += 6 + estimateText(message.text) + calls;
    parts.images += (message.images?.length ?? 0) * IMAGE_TOKENS;
  }
  return { ...parts, total: parts.system + parts.tools + parts.chat + parts.results + parts.images, messages: messages.length };
}

export function pruneImages(messages, keep = KEEP_IMAGES) {
  let left = keep;
  return messages.slice().reverse().map(message => {
    if (!message.images?.length || message.pinned) return message;
    if (left > 0) { left--; return message; }
    const { images, ...rest } = message;
    return { ...rest, text: `${rest.text ?? ''}\n[image retirée pour économiser le contexte]` };
  }).reverse();
}

export function trimToolResults(messages, recent = KEEP_RECENT, max = 300) {
  const limit = messages.length - recent;
  return messages.map((message, i) => i < limit && message.role === 'tool' && message.text?.length > max
    ? { ...message, text: `${message.text.slice(0, max)}… [tronqué]` } : message);
}

// Coupe entre l'ancien (à résumer) et le récent, sans séparer un appel d'outil de son résultat.
export function splitForSummary(messages, recent = KEEP_RECENT) {
  let cut = Math.max(0, messages.length - recent);
  while (cut > 0 && messages[cut]?.role === 'tool') cut--;
  return [messages.slice(0, cut), messages.slice(cut)];
}

export const SUMMARY_PROMPT = 'Résume la conversation pour pouvoir la poursuivre : demande de l’utilisateur, description de la photo, scène travaillée et son id, ids des éléments créés avec leur rôle, ce qui reste à faire. 250 mots au plus, sans préambule.';

export function transcript(messages) {
  return messages.map(message => {
    if (message.role === 'tool') return `résultat ${message.name} : ${String(message.text).slice(0, 400)}`;
    const calls = message.calls?.map(call => `${call.name}(${JSON.stringify(call.args).slice(0, 300)})`).join(' ; ') ?? '';
    return `${message.role === 'user' ? 'utilisateur' : 'assistant'} : ${message.text ?? ''} ${calls}`.trim();
  }).join('\n');
}

// window : taille du contexte du modèle ; reserved : réponse et outils. summarize(texte) → résumé.
export async function compactMessages(messages, { window, reserved = 4000, system = '', summarize, force = false,
  threshold = .8, keepRecent = KEEP_RECENT, keepImages = KEEP_IMAGES, toolMax = 300 }) {
  const budget = Math.max(2000, Math.floor((window - reserved) * threshold));
  const before = estimateTokens(messages, system);
  if (!force && before <= budget) return { messages, compacted: false, before, after: before };
  let next = trimToolResults(pruneImages(messages, keepImages), keepRecent, toolMax);
  if (force || estimateTokens(next, system) > budget) {
    const [old, recent] = splitForSummary(next, estimateTokens(next, system) > budget * 1.5 ? Math.min(4, keepRecent) : keepRecent);
    if (old.length > 1 && summarize) {
      const pinned = old.filter(message => message.pinned && message.images?.length).flatMap(message => message.images).slice(-1);
      const summary = await summarize(transcript(old));
      next = [{ role: 'user', text: `[Résumé de la conversation précédente]\n${summary}`, ...(pinned.length ? { images: pinned, pinned: true } : {}) }, ...recent];
    }
  }
  const after = estimateTokens(next, system);
  return { messages: next, compacted: after < before, before, after };
}
