// Raccourcis clavier : pause du fond, scène suivante, son coupé. Format « CommandOrControl+Alt+P »,
// compris par le module natif (raccourcis globaux) comme par la fenêtre (keydown).
export const ACTIONS = { pause: 'shortcutPause', next: 'shortcutNext', mute: 'shortcutMute' };

const keyName = code => /^Key([A-Z])$/.exec(code)?.[1] ?? /^Digit([0-9])$/.exec(code)?.[1] ??
  /^Arrow(Up|Down|Left|Right)$/.exec(code)?.[1] ?? (/^(F([1-9]|1[0-9])|Space)$/.test(code) ? code : null);

/** Raccourci correspondant à un événement clavier, ou null (touche seule ou non prise en charge). */
export function accelerator(event, mac) {
  const key = keyName(event.code ?? '');
  if (!key) return null;
  const parts = [];
  if (mac ? event.metaKey : event.ctrlKey) parts.push('CommandOrControl');
  if (mac && event.ctrlKey) parts.push('Control');
  if (event.altKey) parts.push('Alt');
  if (!mac && event.metaKey) parts.push('Super');
  if (!parts.length) return null;
  if (event.shiftKey) parts.push('Shift');
  return [...parts, key].join('+');
}

export function actionFor(event, settings, mac) {
  const pressed = accelerator(event, mac);
  return pressed ? Object.keys(ACTIONS).find(action => settings[ACTIONS[action]] === pressed) ?? null : null;
}

export function shortcutLabel(value, mac) {
  const names = mac ? { CommandOrControl: '⌘', Control: '⌃', Alt: '⌥', Shift: '⇧' }
    : { CommandOrControl: 'Ctrl', Control: 'Ctrl', Alt: 'Alt', Shift: 'Maj', Super: 'Super' };
  return value.split('+').map(part => names[part] ?? part).join(mac ? '' : ' + ');
}

/** Scène suivante : parmi les favoris s'il y en a au moins deux, sinon toutes, décors compris. */
export function nextScene(settings, scenes, photoCount = 16) {
  const list = settings.favorites.length > 1 ? settings.favorites : scenes;
  const pool = list.flatMap(scene => scene === 'photo'
    ? Array.from({ length: photoCount }, (_, photoIndex) => ({ scene, photoIndex })) : [{ scene }]);
  const at = pool.findIndex(item => item.scene === settings.scene && (item.scene !== 'photo' || item.photoIndex === settings.photoIndex));
  return pool[(at + 1) % pool.length];
}
