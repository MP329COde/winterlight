// Libellés des raccourcis : « Ctrl » et « Maj » deviennent les symboles du Mac.
const MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
export const keyLabel = text => MAC ? String(text).replace(/Ctrl\+?/g, '⌘').replace(/Maj\+/g, '⇧') : text;
