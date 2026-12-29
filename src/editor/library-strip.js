// Les trois fenêtres de bibliothèque portent la même barre d'onglets : une seule bibliothèque à l'usage.
import { el } from './fields.js';
import { t } from '../i18n.js';

export function libraryStrip(ed, dialog, current) {
  const strip = el('nav', { className: 'lib-strip', ariaLabel: t('Bibliothèques') });
  const draw = () => strip.replaceChildren(...[['models', 'Modèles'], ['seats', 'Canapés et fauteuils'], ['online', 'En ligne'], ['files', 'Mes fichiers']]
    .filter(([id]) => ed.libraries?.[id]).map(([id, label]) => {
      const tab = el('button', { type: 'button', textContent: t(label), ariaCurrent: String(id === current) });
      tab.addEventListener('click', () => { if (id === current) return; dialog.close(); ed.libraries[id](); });
      return tab;
    }));
  return { node: strip, draw };
}
