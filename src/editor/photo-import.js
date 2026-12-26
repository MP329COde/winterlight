// « Importer une photo » (éditeur servi par npm run editor) : choisir la photo, avec ou sans assistant IA,
// suivre le calcul (tools/import-routes.mjs), puis ouvrir la scène obtenue comme un fond modifiable.
import { api } from './api.js';
import { el } from './fields.js';
import { language, t } from '../i18n.js';

const MAX_PHOTO_BYTES = 40 * 1024 * 1024;
const POLL_MS = 1000;
const MAX_FAILED_POLLS = 5;

const button = (textContent, className, extra = {}) => el('button', { type: 'button', className: `ed-button ${className}`, textContent, ...extra });

export function remainingText(seconds) {
  if (seconds === null || seconds === undefined) return t('Estimation du temps restant…');
  if (seconds < 60) return t('Moins d’une minute restante');
  return t('Environ {n} min restantes', { n: Math.ceil(seconds / 60) });
}

// Boîte de dialogue propre à l'import, retirée de la page à sa fermeture.
function createDialog(ui) {
  const dialog = el('dialog', { className: 'ed-dialog', id: 'ed-photo-dialog' });
  ui.root.append(dialog);
  dialog.addEventListener('close', () => dialog.remove());
  return {
    dialog,
    show(title, ...content) {
      dialog.replaceChildren(el('form', { method: 'dialog' }, el('h2', { textContent: title }), ...content));
      if (!dialog.open) dialog.showModal();
    }
  };
}
const actions = (...buttons) => el('div', { className: 'ed-dialog-actions' }, ...buttons);

export function mountPhotoImport(ed, ui) {
  const input = el('input', { type: 'file', accept: 'image/jpeg,image/png', hidden: true, id: 'ed-photo-file' });
  ui.importPhoto.after(input);
  ui.importPhoto.addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    const [photo] = input.files;
    input.value = '';
    if (photo) askOptions(ed, ui, photo);
  });
}

function showError(box, message) {
  const close = button(t('Fermer'), 'primary', { id: 'ed-photo-close' });
  close.addEventListener('click', () => box.dialog.close());
  box.show(t('Import impossible'), el('p', { role: 'alert', textContent: t(message) }), actions(close));
}

function askOptions(ed, ui, photo) {
  const box = createDialog(ui);
  if (!['image/jpeg', 'image/png'].includes(photo.type)) { showError(box, 'Seules les photos JPEG ou PNG sont acceptées.'); return; }
  if (photo.size > MAX_PHOTO_BYTES) { showError(box, 'Photo trop lourde (40 Mo au plus).'); return; }
  const assistant = el('select', { id: 'ed-photo-ia' },
    el('option', { value: 'non', textContent: t('Sans IA : calcul sur cette machine seulement') }),
    el('option', { value: 'oui', textContent: t('Avec l’assistant IA : il reçoit la photo') }));
  const cancel = button(t('Fermer'), 'secondary'), launch = button(t('Lancer le calcul'), 'primary', { id: 'ed-photo-start' });
  cancel.addEventListener('click', () => box.dialog.close());
  launch.addEventListener('click', () => run(ed, ui, box, photo, assistant.value));
  box.show(t('Importer une photo'),
    el('p', { textContent: photo.name }),
    el('p', { textContent: t('Le calcul peut durer plusieurs minutes et faire chauffer la machine.') }),
    el('label', { className: 'ed-field' }, el('span', { className: 'ed-field-label', textContent: t('Assistant IA') }), assistant),
    ed.dirty ? el('p', { textContent: t('La scène de la photo remplacera la scène affichée : les modifications non enregistrées seront abandonnées.') }) : null,
    actions(cancel, launch));
  launch.focus();
}

async function run(ed, ui, box, photo, ia) {
  let id = null, cancelled = false;
  const bar = el('span'), step = el('p', { id: 'ed-photo-step', role: 'status', textContent: t('Envoi de la photo…') });
  const detail = el('p', { textContent: '' }), remaining = el('p', { id: 'ed-photo-remaining', textContent: '' });
  const track = el('div', { className: 'ed-progress-track', role: 'progressbar', ariaValueMin: '0', ariaValueMax: '100', ariaValueNow: '0', ariaLabel: t('Avancement du calcul') }, bar);
  const stop = button(t('Annuler le calcul'), 'secondary', { id: 'ed-photo-cancel' });
  const cancel = () => {
    if (cancelled) return;
    cancelled = true;
    if (id) api.importCancel(id).then(
      () => setStatusLine(ui, t('Calcul annulé.'), 'info'),
      error => setStatusLine(ui, t(error.message), 'error'));
  };
  const leave = () => cancel();
  stop.addEventListener('click', () => box.dialog.close());
  // Fermer la boîte (bouton ou Échap) ou quitter la page annule le calcul.
  box.dialog.addEventListener('close', cancel);
  window.addEventListener('pagehide', leave);
  box.show(t('Calcul de la scène'), step, track, remaining, detail, actions(stop));
  stop.focus();

  try {
    ({ id } = await api.importStart(photo, ia));
    if (cancelled) { await api.importCancel(id); return; }
    let next = 0, failures = 0, state;
    for (;;) {
      try { state = await api.importState(id, next); failures = 0; }
      catch (error) {
        if (error.status === 404 || ++failures >= MAX_FAILED_POLLS) throw error;
        state = null;
      }
      if (cancelled) return;
      if (state) {
        next = state.suivant;
        bar.style.width = `${state.pourcent}%`;
        track.ariaValueNow = String(state.pourcent);
        step.textContent = `${state.etape ? t(state.etape) : t('Démarrage du calcul…')} · ${state.pourcent} %`;
        remaining.textContent = state.fini ? '' : remainingText(state.restant_s);
        // Le journal du moteur n'est écrit qu'en français.
        if (language() === 'fr' && state.actions.length) detail.textContent = state.actions.at(-1).action;
        if (state.fini) break;
      }
      await new Promise(resolve => setTimeout(resolve, POLL_MS));
      if (cancelled) return;
    }
    if (state.erreur) throw new Error(state.erreur);

    step.textContent = t('Ouverture de la scène…');
    stop.disabled = true;
    const files = await Promise.all(['scene.json', ...state.modeles].map(name => api.importFile(id, name)));
    if (cancelled) return;
    box.dialog.removeEventListener('close', cancel);
    await ed.importReconstruction(files);
    // importReconstruction signale son échec dans la barre d'état.
    if (ui.status.dataset.tone === 'error') throw new Error(ui.status.textContent);
    if (ed.tab !== 'scene') ed.setTab('scene');
    const serious = state.problemes.filter(problem => problem.gravite === 'grave');
    if (serious.length) {
      const close = button(t('Fermer'), 'primary', { id: 'ed-photo-close' });
      close.addEventListener('click', () => box.dialog.close());
      box.show(t('Scène ouverte, à vérifier'), ...serious.map(problem => el('p', { textContent: `${problem.sujet} : ${problem.message}` })), actions(close));
    } else box.dialog.close();
  } catch (error) {
    box.dialog.removeEventListener('close', cancel);
    if (cancelled) return;
    if (id) api.importCancel(id).catch(() => {});
    if (!box.dialog.open) ui.root.append(box.dialog);
    showError(box, error.message);
  } finally {
    window.removeEventListener('pagehide', leave);
  }
}

function setStatusLine(ui, text, tone) {
  ui.status.textContent = text;
  ui.status.dataset.tone = tone;
}
