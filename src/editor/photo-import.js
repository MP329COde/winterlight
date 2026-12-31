// « Importer une photo » (éditeur servi par npm run editor) : choisir la photo, avec ou sans assistant IA,
// suivre le calcul (tools/import-routes.mjs), puis ouvrir la scène obtenue comme un fond modifiable.
import { api } from './api.js';
import { el } from './fields.js';
import { language, t } from '../i18n.js';
import { ceilingFor } from './photo-ceiling.js';
import { missingList, openDefectReport, rememberImport } from './defect-report.js';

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
  const report = el('button', { type: 'button', className: 'ed-button secondary', id: 'ed-report-defect', textContent: t('Signaler un défaut'), title: t('Entourer un défaut d’une scène importée pour le corriger') });
  report.addEventListener('click', () => openDefectReport(ed, ui, (message, tone) => setStatusLine(ui, t(message), tone)));
  ui.importPhoto.after(input, report);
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

// Même photo, sans calcul automatique : on trace les éléments soi-même.
function byHand(ed, box, photo) {
  if (!ed.trace) return null;
  const hand = button(t('Tracer à la main'), 'secondary', { id: 'ed-photo-trace' });
  hand.addEventListener('click', () => { box.dialog.close(); ed.setTab('trace'); ed.trace.load(photo); });
  return hand;
}

function askOptions(ed, ui, photo) {
  const box = createDialog(ui);
  if (!['image/jpeg', 'image/png'].includes(photo.type)) { showError(box, 'Seules les photos JPEG ou PNG sont acceptées.'); return; }
  if (photo.size > MAX_PHOTO_BYTES) { showError(box, 'Photo trop lourde (40 Mo au plus).'); return; }
  const assistant = el('select', { id: 'ed-photo-ia' },
    el('option', { value: 'non', textContent: t('Sans IA : calcul sur cette machine seulement') }),
    el('option', { value: 'oui', textContent: t('Avec l’assistant IA : il reçoit la photo') }));
  const ask = el('input', { type: 'checkbox', id: 'ed-photo-validate', checked: true });
  // Sans nom choisi, la scène porterait celui du fichier photo.
  const name = el('input', { type: 'text', id: 'ed-photo-name', maxLength: 80, value: t('Ma scène photo') });
  const cancel = button(t('Fermer'), 'secondary'), launch = button(t('Lancer le calcul'), 'primary', { id: 'ed-photo-start' });
  cancel.addEventListener('click', () => box.dialog.close());
  launch.addEventListener('click', () => run(ed, ui, box, photo, assistant.value, ask.checked ? 'oui' : 'non', undefined, name.value.trim()));
  box.show(t('Importer une photo'),
    el('p', { textContent: photo.name }),
    el('label', { className: 'ed-field' }, el('span', { className: 'ed-field-label', textContent: t('Nom de la scène') }), name),
    el('p', { textContent: t('Le calcul peut durer plusieurs minutes et faire chauffer la machine.') }),
    el('label', { className: 'ed-field' }, el('span', { className: 'ed-field-label', textContent: t('Assistant IA') }), assistant),
    el('label', { className: 'ed-field' }, ask, el('span', { textContent: ` ${t('Me demander avant de corriger une erreur')}` })),
    ed.dirty ? el('p', { textContent: t('La scène de la photo remplacera la scène affichée : les modifications non enregistrées seront abandonnées.') }) : null,
    actions(cancel, byHand(ed, box, photo), launch));
  launch.focus();
}

async function run(ed, ui, box, photo, ia, valider, champ, name) {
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
    ({ id } = await api.importStart(photo, ia, valider, champ));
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
    await ed.importReconstruction(files, name);
    // importReconstruction signale son échec dans la barre d'état.
    if (ui.status.dataset.tone === 'error') throw new Error(ui.status.textContent);
    rememberImport(ed.doc.id, id);
    if (ed.tab !== 'scene') ed.setTab('scene');
    await showReview(ed, ui, box, state, id, angle => run(ed, ui, box, photo, ia, valider, angle, name));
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

// Après l'ouverture, les questions : les erreurs certaines et les doutes, preuve à l'appui, puis ce qui a été retiré d'office.
export function doubtful(list, elements) {
  const present = new Set(elements.map(element => element.id));
  return (Array.isArray(list) ? list : []).filter(item => !item.retire)
    .map(item => ({ ...item, ids: (item.ids ?? []).filter(id => present.has(id)) })).filter(item => item.ids.length);
}

async function proof(id, name) {
  if (!name) return null;
  try {
    const source = URL.createObjectURL(await api.importFile(id, name));
    const image = el('img', { src: source, alt: t('À gauche la photo, à droite la reconstruction') });
    image.style.cssText = 'display:block;max-width:100%;max-height:220px';
    image.addEventListener('load', () => URL.revokeObjectURL(source));
    return image;
  } catch { return null; }
}

const VERDICTS = { erreur: 'Erreur probable', doute: 'À confirmer', forme: 'Forme ou place à revoir' };

async function showReview(ed, ui, box, state, id, redo) {
  const serious = state.problemes.filter(problem => problem.gravite === 'grave');
  const items = doubtful(state.verification, ed.doc.elements);
  const removed = (state.verification ?? []).filter(item => item.retire);
  const doubt = redo ? state.camera : null;
  const missing = await missingList(ed, ui, id).catch(() => null);
  const ceiling = ceilingFor(ed.doc.elements);
  if (!serious.length && !items.length && !removed.length && !doubt && !missing && !ceiling) { box.dialog.close(); return; }
  const roof = ceiling ? button(t('Ajouter un plafond'), 'secondary', { id: 'ed-photo-ceiling' }) : null;
  roof?.addEventListener('click', () => { if (ed.mutate(doc => { doc.elements.push({ rotation: [0, 0, 0], scale: [1, 1, 1], ...structuredClone(ceiling) }); }, 'element')) ed.viewport.overlay.setElement(ed.doc.elements.at(-1)); roof.disabled = true; });
  // La question de caméra vient en dernier : la suivre relance le calcul avec l'autre champ.
  const views = doubt ? await Promise.all(doubt.preuves.map(name => proof(id, name))) : [];
  if (views[0]) views[0].alt = t('Cadrage retenu'); if (views[1]) views[1].alt = t('Cadrage proposé');
  const retry = doubt ? button(t('Recalculer avec {angle}°', { angle: doubt.propose }), 'secondary', { id: 'ed-photo-camera' }) : null;
  retry?.addEventListener('click', () => redo(doubt.propose));
  const question = doubt ? [el('p', { textContent: t('Le champ de la caméra est incertain. Retenu : {kept}° ; les réseaux proposent {other}°. Quelles lignes suivent le mieux les bords de la pièce ?', { kept: doubt.retenu, other: doubt.propose }) }),
    el('figure', {}, views[0], el('figcaption', { textContent: t('Cadrage retenu') })), el('figure', {}, views[1], el('figcaption', { textContent: t('Cadrage proposé') })), retry] : [];
  // Une erreur confirmée est cochée d'avance ; un doute ne l'est jamais.
  const checks = items.map(item => el('input', { type: 'checkbox', value: item.id, checked: item.verdict === 'erreur' }));
  const images = await Promise.all(items.map(item => proof(id, item.preuve)));
  // Les raisons viennent du moteur, en français.
  const rows = items.map((item, i) => el('div', {},
    el('label', { className: 'ed-field' }, checks[i], el('span', { textContent: ` ${item.nom} — ${t(VERDICTS[item.verdict] ?? VERDICTS.doute)} : ${item.raisons.map(reason => t(reason)).join(', ')}` })),
    images[i]));
  const close = button(t(items.length ? 'Tout garder' : 'Fermer'), items.length ? 'secondary' : 'primary', { id: 'ed-photo-close' });
  close.addEventListener('click', () => box.dialog.close());
  const remove = items.length ? button(t('Retirer la sélection'), 'primary', { id: 'ed-photo-remove' }) : null;
  remove?.addEventListener('click', () => {
    const picked = items.filter((item, i) => checks[i].checked).flatMap(item => item.ids.map(element => ({ kind: 'element', id: element })));
    box.dialog.close();
    if (!picked.length) return;
    ed.select(picked.at(-1), picked.slice(0, -1));
    ed.deleteSelection({ confirmed: true });
  });
  box.show(t('Scène ouverte, à vérifier'),
    ...serious.map(problem => el('p', { textContent: `${problem.sujet} : ${problem.message}` })),
    removed.length ? el('p', { textContent: t('Retirés d’office : {names}', { names: removed.map(item => item.nom).join(', ') }) }) : null,
    items.length ? el('p', { textContent: t('Cochez les objets à retirer. Vous pourrez annuler.') }) : null,
    ceiling ? el('p', { textContent: t('Aucun plafond n’a été reconnu : le ciel se voit dans la pièce.') }) : null, roof,
    ...rows, ...(missing ? [missing] : []), ...question, actions(close, ...(remove ? [remove] : [])));
}

function setStatusLine(ui, text, tone) {
  ui.status.textContent = text;
  ui.status.dataset.tone = tone;
}
