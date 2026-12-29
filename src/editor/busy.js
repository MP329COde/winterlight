// « Préparation de la scène… » tant que la vue ne peut pas encore dessiner (construction et compilation).
import './busy.css';
import { el } from './fields.js';
import { t } from '../i18n.js';

export function mountBusy(host, engine) {
  const veil = el('div', { className: 'ed-busy', role: 'status' }, el('i'), el('span', { textContent: t('Préparation de la scène…') }));
  host.append(veil);
  let quiet = 0;
  const timer = setInterval(() => {
    const current = engine();
    // Deux relevés calmes de suite : le premier rendu a eu le temps de passer.
    quiet = current && !current.warming ? quiet + 1 : 0;
    veil.hidden = quiet >= 2;
  }, 200);
  return () => { clearInterval(timer); veil.remove(); };
}
