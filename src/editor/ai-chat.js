import { t } from '../i18n.js';
// Fil de discussion de l'assistant : messages, outils, autorisations et bilan d'un tour.
import { el } from './fields.js';
import { icon } from './icons.js';
import { renderMarkdown } from './ai-markdown.js';
import { button } from './ai-settings.js';
import { describeCall } from '../ai/describe.js';

export const TOOL_LABELS = {
  place_from_photo: 'Place les objets d’après la photo', create_object: 'Crée un objet', garland: 'Accroche une guirlande', edit_element: 'Retouche un élément',
  design_house: 'Compose la maison', decompose: 'Décompose la photo', survey: 'Relève la photo et construit', draw: 'Dessine le plan', build: 'Construit l’étape', review_stage: 'Juge l’étape', measure: 'Mesure la photo', build_exterior: 'Construit la maison', optimize_scene: 'Optimise la scène', cut_zone: 'Découpe une zone', adjust_camera: 'Déplace la caméra', match_camera: 'Cale la caméra sur la photo', sculpt: 'Modélise un objet', compare_elements: 'Compare élément par élément', zoom: 'Zoome sur un détail', set_mood: 'Change l’ambiance', frame_view: 'Cadre la vue', compose_scene: 'Compose le décor', scatter: 'Disperse des éléments', fix_scene: 'Corrige les défauts',
  get_catalog: 'Consulte le catalogue', get_scene: 'Lit la scène', create_scene: 'Crée un fond', open_scene: 'Ouvre une scène',
  add_elements: 'Ajoute des éléments', update_elements: 'Ajuste des éléments', remove_elements: 'Retire des éléments', set_camera: 'Place la caméra',
  set_scene_settings: 'Règle l’ambiance', save_version: 'Garde une version', list_versions: 'Liste les versions', restore_version: 'Restaure une version', set_color: 'Change la couleur', set_weather: 'Change la météo', place_free: 'Écarte les éléments', object_from_shapes: 'Assemble un objet', scene_budget: 'Mesure le coût', list_base_objects: 'Liste les objets', set_base_objects: 'Modifie le décor de base', screenshot: 'Regarde le rendu',
  save_scene: 'Enregistre', plan: 'Prépare la liste des tâches', furnish: 'Meuble la pièce', analyze: 'Analyse la photo', ask_user: 'Vous pose une question', task: 'Met à jour la liste', inspect_element: 'Examine un élément', inspect_scene: 'Visite la scène', build_room: 'Construit la pièce', find_texture: 'Cherche une texture', use_texture: 'Télécharge une texture', create_texture: 'Fabrique une texture', load_reference_photo: 'Charge la photo', build_model: 'Modélise un objet', blender_python: 'Script Blender',
  get_model: 'Lit un objet', preview_model: 'Regarde l’objet', save_library: 'Crée une bibliothèque', export_library: 'Exporte une bibliothèque', import_library: 'Installe une bibliothèque',
  import_model: 'Importe un modèle', save_tree_model: 'Crée un sapin', save_component: 'Crée un modèle de décor'
};
const SUGGESTIONS = [
  ['image', 'Reproduire une photo', 'Joignez une photo et décrivez ce qui compte.', null],
  ['sparkles', 'Embellir la scène', 'Ajoute des détails de Noël crédibles.', 'Ajoute quelques détails de Noël cohérents avec la scène, sans la surcharger.'],
  ['eye', 'Critiquer la composition', 'Avis et corrections proposées.', 'Regarde le rendu et critique la composition (équilibre, lumière, profondeur). Propose des corrections sans les appliquer.'],
  ['flame', 'Réchauffer l’ambiance', 'Lumière, ciel et étalonnage.', 'Rends l’ambiance plus chaleureuse (lumières, ciel, étalonnage).']
];

export const picture = image => el('img', { className: 'ai-shot', src: `data:${image.mime};base64,${image.data}`, alt: '' });

export function createChat({ onSuggestion, onApproval, onUndo, onStatus, savePreview }) {
  const log = el('div', { className: 'ai-log', role: 'log', ariaLive: 'polite' });
  const cards = new Map();
  let streaming = null, streamed = '';

  const follow = () => { if (log.scrollHeight - log.scrollTop - log.clientHeight < 200) log.scrollTop = log.scrollHeight; };
  const welcome = () => el('div', { className: 'ai-welcome' }, el('h3', { textContent: 'Que construisons-nous ?' }),
    el('p', { textContent: 'L’assistant agit dans la scène : vous voyez chaque changement, et pouvez l’annuler.' }),
    ...SUGGESTIONS.map(([name, title, text, prompt]) => {
      const node = el('button', { type: 'button', className: 'ai-suggestion' }, icon(name, 18), el('span', {}, el('strong', { textContent: title }), el('small', { textContent: text })));
      node.addEventListener('click', () => onSuggestion(prompt));
      return node;
    }));
  const push = node => { log.querySelector('.ai-welcome')?.remove(); log.append(node); follow(); return node; };
  const status = (text, className = 'ai-status') => push(el('p', { className, textContent: text }));
  const assistant = text => push(el('div', { className: 'ai-msg assistant' }, ...renderMarkdown(text)));

  // Ce que fait le modèle, en direct : action en cours, durée, réflexion.
  const activityText = el('span'), activity = el('div', { className: 'ai-activity', hidden: true }, el('em', { className: 'ai-spin' }), activityText);
  const thought = el('pre'), thinking = el('details', { className: 'ai-thinking', open: true }, el('summary', { textContent: 'Réflexion du modèle' }), thought);
  let timer = null, since = 0, label = '';
  const tick = () => { activityText.textContent = `${label} · ${Math.round((Date.now() - since) / 1000)} s`; };
  function working(text) {
    if (text !== label) { label = text; since = Date.now(); }
    activity.hidden = false; log.append(activity); tick(); follow();
    timer ??= setInterval(tick, 1000);
  }
  // Durée totale d'une demande, depuis le premier geste.
  let started = 0;
  function idle() { clearInterval(timer); timer = null; label = ''; activity.hidden = true; }
  const closeThought = () => { if (thinking.isConnected) { thinking.open = false; thinking.replaceWith(thinking.cloneNode(true)); } };
  let board = null;
  function plan(tasks) {
    const done = tasks.filter(item => item.status === 'done').length;
    const list = el('ol', {}, ...tasks.map(item => el('li', { className: item.status, textContent: `${item.status === 'done' ? '✓ ' : item.status === 'doing' ? '▶ ' : ''}${item.title}` })));
    const next = el('details', { className: 'ai-plan', open: board ? board.open : true }, el('summary', { textContent: `Tâches : ${done} / ${tasks.length}` }), list);
    if (board?.isConnected) board.replaceWith(next); else log.prepend(next);
    board = next;
    list.querySelector('.doing')?.scrollIntoView?.({ block: 'nearest' });
  }

  function clear() { idle(); board = null; log.replaceChildren(welcome()); cards.clear(); streaming = null; }

  function show(event) {
    if (event.type === 'plan') { plan(event.tasks); return; }
    if (event.type === 'done') {
      idle(); closeThought();
      if (started) status(t('Terminé en {seconds} s.', { seconds: Math.round((Date.now() - started) / 1000) }));
      started = 0;
      return;
    }
    if (event.type === 'user') started = Date.now();
    if (event.type === 'user') working('Le modèle lit la demande');
    if (event.type === 'tool_result') working('Le modèle réfléchit à la suite');
    if (event.type === 'tool') { closeThought(); working(`En cours : ${TOOL_LABELS[event.name] ?? event.name}`); }
    if (event.type === 'progress') {
      working(event.kind === 'thinking' ? 'Le modèle réfléchit' : `Le modèle écrit l’action « ${TOOL_LABELS[event.name] ?? event.name ?? '…'} »`);
      if (event.kind === 'thinking' && event.tail) { thought.textContent = event.tail; if (!thinking.isConnected) { thinking.open = true; log.append(thinking); log.append(activity); } thought.scrollTop = thought.scrollHeight; follow(); }
      onStatus(event.kind === 'thinking' ? `Réflexion… (${event.size} caractères)` : `Prépare : ${TOOL_LABELS[event.name] ?? event.name ?? 'action'} (${event.size} caractères)`);
    } else if (event.type === 'delta') {
      if (!streaming) { streaming = push(el('div', { className: 'ai-msg assistant streaming' })); streamed = ''; }
      streamed += event.text; streaming.replaceChildren(...renderMarkdown(streamed)); follow();
    } else if (event.type === 'assistant_end') { streaming?.classList.remove('streaming'); streaming = null; }
    else if (event.type === 'assistant') assistant(event.text);
    else if (event.type === 'user') push(el('div', { className: 'ai-msg user' }, el('span', { textContent: event.text }), ...(event.images ?? []).map(picture)));
    else if (event.type === 'status') status(event.text);
    else if (event.type === 'error') status(event.text, 'ai-status error');
    else if (event.type === 'compacted') status(`Contexte compressé : ${event.before} → ${event.after} jetons.`);
    else if (event.type === 'tool') {
      const state = el('em', { className: 'ai-spin', ariaLabel: 'en cours' });
      const label = `${event.source ? `${event.source} · ` : ''}${TOOL_LABELS[event.name] ?? event.name}`;
      const what = describeCall(event.name, event.args);
      const card = push(el('details', { className: 'ai-tool' }, el('summary', {}, el('span', {}, el('b', { textContent: label }), ...(what ? [el('small', { textContent: what })] : [])), state),
        el('pre', { textContent: JSON.stringify(event.args, null, 1) })));
      card.dataset.since = String(Date.now());
      cards.set(event.id, card);
      onStatus(`${TOOL_LABELS[event.name] ?? event.name}…`);
    } else if (event.type === 'tool_result') {
      const card = cards.get(event.id);
      if (!card) return;
      // Durée de l'étape, à côté de son nom.
      const seconds = (Date.now() - Number(card.dataset.since)) / 1000;
      card.querySelector('summary b')?.after(el('time', { textContent: ` · ${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)} s` }));
      card.classList.toggle('failed', !event.ok);
      const state = card.querySelector('em');
      state.className = ''; state.ariaLabel = event.ok ? 'réussi' : 'échec';
      state.replaceChildren(event.ok ? 'OK' : 'Échec');
      card.append(el('pre', { textContent: event.text }));
      if (event.image) card.after(picture(event.image));
      follow();
    } else if (event.type === 'question') {
      const reply = text => { if (!text) return; onApproval(event.id, undefined, text); box.replaceChildren(el('p', { textContent: `${event.question} — ${text}` })); };
      const field = el('input', { type: 'text', placeholder: 'Votre réponse', ariaLabel: 'Réponse à l’assistant', onkeydown: e => { if (e.key === 'Enter') reply(field.value.trim()); } });
      const box = push(el('div', { className: 'ai-approval' }, el('strong', { textContent: event.question }),
        el('div', { className: 'ai-row' }, ...(event.options ?? []).map(option => button(option, option, () => reply(option), 'ed-button secondary'))),
        el('div', { className: 'ai-row' }, field, button('Répondre', 'Envoyer la réponse', () => reply(field.value.trim()), 'ed-button primary'))));
    } else if (event.type === 'approval') {
      const answer = allowed => { onApproval(event.id, allowed); box.replaceChildren(el('p', { textContent: allowed ? 'Autorisé.' : 'Refusé.' })); };
      // Avant d'enregistrer : l'avant et l'après, pour choisir en voyant.
      const saving = event.kind === 'save';
      const [no, yes] = saving ? ['Ne pas enregistrer', 'Garder et enregistrer'] : ['Refuser', 'Autoriser'];
      const preview = el('div');
      const box = push(el('div', { className: 'ai-approval' }, el('strong', { textContent: event.title }), el('pre', { textContent: event.detail }), preview,
        el('div', { className: 'ai-row' }, button(no, no, () => answer(false), 'ed-button secondary'), button(yes, yes, () => answer(true), 'ed-button primary'))));
      if (saving) savePreview?.().then(images => { if (images && preview.isConnected) preview.append(comparison(images.before, images.after)); follow(); }).catch(() => {});
    }
  }

  // Bilan d'un tour : ce qui a changé, annulable d'un clic.
  // Avant et après, superposés : le curseur découvre l'un ou l'autre.
  function comparison(before, after) {
    const top = picture(after), slider = el('input', { type: 'range', min: 0, max: 100, value: 50, ariaLabel: 'Comparer avant et après' });
    top.className = 'ai-after';
    const stage = el('div', { className: 'ai-stage' }, picture(before), top, el('i'), el('span', { textContent: 'Avant' }), el('span', { textContent: 'Après' }));
    const set = () => stage.style.setProperty('--cut', `${slider.value}%`);
    slider.addEventListener('input', set); set();
    return el('div', { className: 'ai-compare' }, stage, slider);
  }

  function changes(turn, after) {
    if (turn.picture && after) push(comparison(turn.picture, after));
    const undo = button('Annuler ces changements', 'Revenir à l’état d’avant (Ctrl+Z pour les retrouver)', () => {
      if (onUndo(turn)) { undo.disabled = true; box.classList.add('undone'); }
    }, 'ed-button secondary', 'undo');
    const box = push(el('div', { className: 'ai-changes' }, el('strong', { textContent: `${turn.count} modification${turn.count > 1 ? 's' : ''} dans la scène` }), undo));
  }

  clear();
  return { log, show, changes, clear };
}
