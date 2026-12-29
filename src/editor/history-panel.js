// Fenêtre « Historique » : les actions de la séance (annulables d'un clic) et les versions enregistrées.
import './history-panel.css';
import { el } from './fields.js';
import { t } from '../i18n.js';
import { describeChange } from './describe-change.js';

const AUTHORS = { moi: 'Vous', ia: 'Avec l’assistant', externe: 'Modifiée hors de l’éditeur', origine: 'Avant votre premier enregistrement' };

export function openHistoryPanel(ed, ui, versions) {
  const dialog = el('dialog', { className: 'hp', ariaLabel: t('Historique') });
  const body = el('div', { className: 'hp-body' });
  const tabs = [['actions', t('Actions')], ['versions', t('Versions enregistrées')]].map(([id, label]) => {
    const node = el('button', { type: 'button', className: 'ed-tool hp-tab', textContent: label, onclick: () => show(id) });
    node.dataset.tab = id;
    return node;
  });
  dialog.append(el('header', {}, el('h2', { textContent: t('Historique') }), el('div', { className: 'ed-segment' }, ...tabs),
    el('button', { type: 'button', className: 'ed-button secondary', textContent: t('Fermer'), onclick: () => dialog.close() })), body);
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('close', () => dialog.remove());

  function actions() {
    const { undoStack, redoStack } = ed.history;
    // Tous les états, du plus ancien au plus récent ; « here » est celui affiché.
    const states = [...undoStack, JSON.stringify(ed.doc), ...[...redoStack].reverse()].map(text => JSON.parse(text));
    const here = undoStack.length;
    if (states.length < 2) return [el('p', { className: 'ed-hint', textContent: t('Aucune action pour le moment.') })];
    const rows = states.map((state, i) => {
      const row = el('button', { type: 'button', className: 'hp-action', textContent: i ? describeChange(states[i - 1], state) : t('État à l’ouverture') });
      row.setAttribute('aria-current', String(i === here));
      row.classList.toggle('undone', i > here);
      row.addEventListener('click', () => {
        for (let step = here; step > i; step--) ed.undo();
        for (let step = here; step < i; step++) ed.redo();
        show('actions');
      });
      return el('li', {}, row);
    });
    return [el('p', { className: 'ed-hint', textContent: t('Cliquez une ligne pour revenir à ce moment.') }), el('ol', { className: 'hp-actions' }, ...rows.reverse())];
  }

  const card = (version, buttons) => {
    const doc = JSON.parse(version.doc);
    return el('li', { className: 'hp-version' },
      version.thumb ? el('img', { src: version.thumb, alt: '' }) : el('span', { className: 'hp-blank' }),
      el('strong', { textContent: new Date(version.at).toLocaleString() }),
      el('small', { textContent: `${t(AUTHORS[version.author] ?? AUTHORS.moi)} · ${t('{count} éléments').replace('{count}', doc.elements.length)}` }),
      el('div', { className: 'hp-row' }, ...buttons(doc)));
  };
  const action = (text, run, kind = 'secondary') => el('button', { type: 'button', className: `ed-button ${kind}`, textContent: text, onclick: run });

  async function saved() {
    let list, deleted;
    try {
      list = (await versions.list(ed.doc.id)).reverse();
      const existing = new Set([ed.doc.id, ...ed.custom.map(item => item.id)]);
      deleted = (await versions.latest()).filter(entry => !existing.has(entry.scene) && ed.canRecreate(entry.scene));
    } catch { return [el('p', { className: 'ed-hint', textContent: t('Historique indisponible dans ce navigateur.') })]; }
    const done = promise => promise.then(ok => ok !== false && dialog.close());
    return [
      el('p', { className: 'ed-hint', textContent: t('Une version est gardée à chaque enregistrement, sur cet ordinateur (50 par scène).') }),
      list.length ? el('ul', { className: 'hp-versions' }, ...list.map(version => card(version, doc => [
        action(t('Restaurer'), () => { ed.restoreVersion(doc); dialog.close(); }, 'primary'),
        action(t('Dupliquer'), () => done(ed.duplicateVersion(doc)))
      ]))) : el('p', { className: 'ed-hint', textContent: t('Aucune version pour cette scène : enregistrez-la une première fois.') }),
      ...(deleted.length ? [el('h3', { textContent: t('Scènes supprimées') }), el('ul', { className: 'hp-versions' }, ...deleted.map(version => card(version, doc => [
        action(`${t('Recréer')} « ${doc.label?.fr || doc.id} »`, () => done(ed.recreateScene(doc)))
      ])))] : [])
    ];
  }

  let request = 0;
  async function show(tab) {
    const current = ++request;
    tabs.forEach(node => node.setAttribute('aria-pressed', String(node.dataset.tab === tab)));
    const content = tab === 'actions' ? actions() : await saved();
    if (current === request) body.replaceChildren(...content);
  }
  ui.root.append(dialog);
  dialog.showModal();
  show('actions');
  return dialog;
}
