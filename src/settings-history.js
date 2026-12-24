// Annuler / rétablir les réglages de personnalisation. Module pur : chaque entrée ne retient que les
// clés modifiées, pour ne jamais écraser un réglage changé ailleurs entre-temps.
const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

export function createHistory({ keys, limit = 100, mergeMs = 900 }) {
  let past = [], future = [];
  return {
    record(previous, next, now = Date.now()) {
      const changed = keys.filter(key => !same(previous[key], next[key]));
      if (!changed.length) return false;
      const before = Object.fromEntries(changed.map(key => [key, previous[key]]));
      const after = Object.fromEntries(changed.map(key => [key, next[key]]));
      const last = past.at(-1), signature = changed.join(',');
      // Un curseur qu'on fait glisser ne doit produire qu'une seule étape.
      if (last && !future.length && last.signature === signature && now - last.time < mergeMs) {
        last.after = after; last.time = now;
      } else {
        past.push({ before, after, signature, time: now });
        if (past.length > limit) past.shift();
      }
      future = [];
      return true;
    },
    /** Valeurs à réappliquer, ou null. */
    undo() { const entry = past.pop(); if (!entry) return null; future.push(entry); return entry.before; },
    redo() { const entry = future.pop(); if (!entry) return null; entry.time = 0; past.push(entry); return entry.after; },
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; }
  };
}
