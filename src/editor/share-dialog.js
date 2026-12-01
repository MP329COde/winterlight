// Proposer la scène ouverte à la bibliothèque partagée : règles à accepter une à une, licence,
// notes, puis envoi (tools/library.mjs › propose). La création n'est publiée qu'après examen.
import { el } from './fields.js';

export async function openShareDialog(ui, { api, getScene, beforeShare }) {
  const dialog = ui.dialog;
  const status = el('p', { className: 'ed-hint', role: 'status', textContent: 'Lecture des règles…' });
  const body = el('div', { className: 'ed-share' }, status);
  const cancel = el('button', { type: 'button', className: 'ed-button secondary', textContent: 'Fermer' });
  const send = el('button', { type: 'button', className: 'ed-button primary', textContent: 'Proposer', disabled: true });
  dialog.replaceChildren(el('form', { method: 'dialog', className: 'ed-share-form' },
    el('h2', { textContent: 'Proposer à la bibliothèque partagée' }), body, el('div', { className: 'ed-dialog-actions' }, cancel, send)));
  cancel.addEventListener('click', () => dialog.close('cancel'));
  dialog.returnValue = '';
  dialog.showModal();

  let rules, auth;
  try { [rules, auth] = await Promise.all([api.libraryRules(), api.libraryAuth()]); }
  catch (error) { status.textContent = `Bibliothèque indisponible : ${error.message}`; return; }
  const scene = getScene();
  const checks = rules.rules.map(text => el('input', { type: 'checkbox' }));
  const license = el('select', {}, ...Object.entries(rules.licenses).map(([id, text]) => el('option', { value: id, textContent: `${id} — ${text}` })));
  const notes = el('textarea', { rows: 3, maxLength: 2000, placeholder: 'Quelques mots sur la création (sans lien ni coordonnées).' });
  const update = () => { send.disabled = !auth.authenticated || !checks.every(box => box.checked); };
  checks.forEach(box => box.addEventListener('change', update));
  body.replaceChildren(
    el('p', { textContent: `« ${scene.label?.fr ?? scene.id} » sera envoyée à ${rules.shared} pour examen. Elle n’est publiée qu’après acceptation, et peut être refusée ou retirée à tout moment.` }),
    auth.authenticated ? null : el('p', { className: 'ed-error', textContent: `${auth.message} Le partage passe par votre compte GitHub (gh auth login).` }),
    el('fieldset', { className: 'ed-share-rules' }, el('legend', { textContent: `Règles (version ${rules.version}) : cochez chacune` }),
      ...rules.rules.map((text, i) => el('label', { className: 'ed-share-rule' }, checks[i], el('span', { textContent: text })))),
    el('label', { className: 'ed-field' }, el('span', { className: 'ed-field-label', textContent: 'Licence' }), license),
    el('label', { className: 'ed-field' }, el('span', { className: 'ed-field-label', textContent: 'Notes (facultatif)' }), notes),
    el('p', { className: 'ed-hint', textContent: 'La scène est d’abord enregistrée ; sa boucle doit être précalculée et à jour. Contrôles automatiques : formats, tailles, liens externes, données personnelles, marques.' }),
    status);
  status.textContent = '';
  update();
  send.addEventListener('click', async () => {
    send.disabled = true; cancel.disabled = true;
    status.className = 'ed-hint'; status.textContent = 'Vérification et envoi…';
    try {
      if (beforeShare && !(await beforeShare())) throw new Error('Enregistrement impossible.');
      const result = await api.propose(scene.id, { accept: rules.version, license: license.value, notes: notes.value });
      status.className = 'ed-success';
      status.textContent = `Proposition envoyée${result.issue ? ` : ${result.issue}` : ''}. Vous serez notifié sur GitHub de la décision.`;
      send.hidden = true;
    } catch (error) {
      status.className = 'ed-error';
      status.textContent = error.message;
      send.disabled = false;
    } finally { cancel.disabled = false; }
  });
}
