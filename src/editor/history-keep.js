// « Annuler » conservé d'une fois sur l'autre : un historique par scène ou par modèle, sur cet ordinateur.
import { History } from './state.js';

const PREFIX = 'winterlight.editor.undo.';
const SIZE = 600_000; // caractères par historique
const COUNT = 12; // historiques gardés, les plus récents
const local = () => { try { return globalThis.localStorage ?? null; } catch { return null; } };
const stored = storage => Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter(key => key?.startsWith(PREFIX));

export function writeHistory(id, history, present, storage = local()) {
  if (!storage || !id) return;
  const undo = [...history.undoStack], redo = [...history.redoStack];
  let size = [present, ...undo, ...redo].reduce((sum, text) => sum + text.length, 0);
  while (size > SIZE && (undo.length || redo.length)) size -= (undo.length ? undo : redo).shift().length;
  try {
    if (!undo.length && !redo.length) { storage.removeItem(PREFIX + id); return; }
    const at = key => { try { return JSON.parse(storage.getItem(key)).at; } catch { return 0; } };
    const others = stored(storage).filter(key => key !== PREFIX + id).sort((a, b) => at(b) - at(a));
    for (const key of others.slice(COUNT - 1)) storage.removeItem(key);
    storage.setItem(PREFIX + id, JSON.stringify({ at: Date.now(), present, undo, redo }));
  } catch { /* stockage plein : l'historique reste en mémoire */ }
}

// Rend { history, present } : `present` est l'état qu'il accompagnait, à comparer avec celui qu'on ouvre.
export function readHistory(id, storage = local()) {
  try {
    const data = JSON.parse(storage.getItem(PREFIX + id));
    if (!Array.isArray(data.undo) || !Array.isArray(data.redo)) return null;
    const history = new History();
    history.undoStack = data.undo; history.redoStack = data.redo;
    return { history, present: data.present };
  } catch { return null; }
}

// Pour les ateliers : l'historique gardé seulement s'il correspond à ce qui s'ouvre, sinon un neuf.
export function historyFor(id, present, storage = local()) {
  const kept = storage && readHistory(id, storage);
  return kept && kept.present === present ? kept.history : new History();
}

export function keepOnExit(entries) {
  globalThis.addEventListener?.('pagehide', () => { for (const [id, history, present] of entries()) writeHistory(id, history, present); });
}
