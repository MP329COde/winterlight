// Colonne de droite : onglets « Réglages » et « Assistant » (l'assistant reste fermé au démarrage).
import './side.css';
import { el } from './fields.js';
import { t } from '../i18n.js';

export function mountSide(ui) {
  const right = ui.root.querySelector('.ed-right'), toggle = ui.root.querySelector('.ai-toggle');
  // Sans assistant (application hors ligne), la colonne garde son titre.
  if (!toggle) return;
  const settings = el('button', { type: 'button', textContent: t('Réglages') });
  const assistant = el('button', { type: 'button', textContent: t('Assistant'), title: t('Assistant IA (Ctrl+J)') });
  const tabs = el('div', { className: 'ed-side-tabs', role: 'group', ariaLabel: t('Colonne de droite') }, settings, assistant);
  right.prepend(tabs);
  ui.root.classList.add('has-side-tabs');
  const open = () => toggle.getAttribute('aria-pressed') === 'true';
  settings.addEventListener('click', () => { if (open()) toggle.click(); });
  assistant.addEventListener('click', () => { if (!open()) toggle.click(); });
  const sync = () => { settings.setAttribute('aria-pressed', String(!open())); assistant.setAttribute('aria-pressed', String(open())); };
  new MutationObserver(sync).observe(toggle, { attributes: true, attributeFilter: ['aria-pressed'] });
  sync();
}
