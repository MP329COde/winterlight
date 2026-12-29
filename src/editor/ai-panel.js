// Panneau « Assistant » : discussion, contexte et réglages. L'agent tourne dans le serveur de
// l'éditeur (tools/ai/) ; la page exécute ses demandes (ai-live.js).
import './ai-panel.css';
import { detachable } from './ai-detach.js';
import { el } from './fields.js';
import { icon, setIcon } from './icons.js';
import { createLiveActions, shrinkImage } from './ai-live.js';
import { openConnectAi } from './connect-ai.js';
import { createAiCursor } from './ai-cursor.js';
import { createAiHud } from './ai-hud.js';
import { createChat, picture, TOOL_LABELS } from './ai-chat.js';
import { button, renderContextTab, renderSettingsTab } from './ai-settings.js';
import { describeEditor } from './ai-context.js';

async function call(path, body) {
  const response = await fetch(`/__editor/ai/${path}`, body === undefined ? undefined : {
    method: 'POST', headers: { 'X-Winterlight-Editor': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Erreur ${response.status}`);
  return data;
}
const store = (key, value) => { try { localStorage.setItem(key, value); } catch { /* non mémorisé */ } };
const WIDTH_KEY = 'winterlight.editor.ai.width';

export function mountAiPanel(ed, ui) {
  let config = null, models = [], usage = null, busy = false, attached = [], tab = 'chat', blenderText = 'Recherche de Blender…';

  // --- Dans la vue 3D : état, journal des changements, photo de référence -----------------------
  const feed = el('ul', { className: 'ai-feed', ariaLive: 'polite' });
  const referenceImage = el('img', { alt: 'Photo de référence' });
  const opacity = el('input', { type: 'range', min: 0, max: 1, step: .05, value: .5, title: 'Opacité de la photo' });
  opacity.addEventListener('input', () => { referenceImage.style.opacity = opacity.value; });
  const reference = el('div', { className: 'ai-reference', hidden: true }, referenceImage,
    el('div', { className: 'ai-reference-bar' }, el('span', { textContent: 'Référence' }), opacity,
      button('', 'Retirer la photo de la vue', () => { reference.hidden = true; }, 'ed-tool', 'close')));
  referenceImage.style.opacity = opacity.value;
  ui.canvas.parentElement.append(feed, reference);
  const hud = createAiHud(ui.canvas.parentElement);
  const showReference = image => { referenceImage.src = `data:${image.mime};base64,${image.data}`; reference.hidden = false; };
  const announce = note => {
    const item = el('li', { textContent: note });
    feed.append(item);
    while (feed.childElementCount > 3) feed.firstChild.remove();
    setTimeout(() => item.remove(), 6000);
  };
  const cursor = createAiCursor();
  const perform = createLiveActions(ed, ui, { onReference: showReference, onChange: announce, cursor });

  // --- En-tête ----------------------------------------------------------------------------------
  const providerSelect = el('select', { title: 'Fournisseur', ariaLabel: 'Fournisseur' });
  const modelSelect = el('select', { title: 'Modèle', ariaLabel: 'Modèle' });
  const state = el('small', { textContent: 'Prêt' });
  const note = el('p', { className: 'ai-note', hidden: true, role: 'alert' });
  const report = error => { note.textContent = error?.message ?? ''; note.hidden = !error; };
  const guard = fn => async (...args) => { try { report(null); return await fn(...args); } catch (error) { report(error); } };

  const save = guard(async (patch, reload) => {
    config = await call('config', patch);
    if (reload) await refreshModels();
    renderHeader(); renderTab();
    if ('contextTokens' in patch || 'compactAt' in patch || 'instructions' in patch) await refreshUsage();
  });
  providerSelect.addEventListener('change', () => save({ provider: providerSelect.value }, true));
  modelSelect.addEventListener('change', () => save({ model: modelSelect.value }));

  function renderHeader() {
    if (!config) return;
    providerSelect.replaceChildren(...config.providers.map(item => el('option', { value: item.id, textContent: item.label })));
    providerSelect.value = config.provider;
    const options = models.map(model => el('option', { value: model.id, textContent: `${model.label || model.id}${model.tools === false ? ' · sans outils' : ''}` }));
    if (config.model && !models.some(model => model.id === config.model)) options.unshift(el('option', { value: config.model, textContent: config.model }));
    if (!config.model) options.unshift(el('option', { value: '', textContent: models.length ? 'Choisir un modèle…' : 'Aucun modèle' }));
    modelSelect.replaceChildren(...options);
    modelSelect.value = config.model ?? '';
  }
  async function refreshModels() {
    try { models = await call('models'); report(null); }
    catch (error) { models = []; report(error); }
    renderHeader();
  }
  const modelAction = guard(async (action, model) => {
    await call('models', { action, model });
    if (action !== 'pull') { await refreshModels(); renderTab(); }
  });

  // --- Contexte ---------------------------------------------------------------------------------
  const meter = el('button', { type: 'button', className: 'ai-meter', title: 'Contexte utilisé : voir le détail' },
    el('span', { className: 'ai-meter-bar' }), el('small', { textContent: 'Contexte' }));
  meter.addEventListener('click', () => setTab('context'));
  function renderMeter(used, window) {
    const share = window ? Math.min(100, used / window * 100) : 0;
    meter.firstChild.style.setProperty('--fill', `${share}%`);
    meter.classList.toggle('high', !!config && share >= config.compactAt);
    const k = n => (Math.round(n / 100) / 10).toLocaleString('fr-FR');
    meter.lastChild.textContent = `Contexte ${k(used)} k / ${k(window)} k`;
  }
  async function refreshUsage() {
    try { usage = await call('context'); renderMeter(usage.total, usage.window); if (tab === 'context') renderTab(); }
    catch (error) { report(error); }
  }
  const selected = () => ed.selectedItems ?? [];
  const context = () => describeEditor(ed.doc, selected());

  // --- Discussion -------------------------------------------------------------------------------
  const chat = createChat({
    onSuggestion: prompt => { if (prompt === null) file.click(); else { input.value = prompt; grow(); input.focus(); } },
    onApproval: (id, allowed, answer) => call('approval', { id, allowed, answer }).catch(report),
    savePreview: async () => {
      const before = perform.peekTurn()?.picture;
      return before ? { before, after: await perform('picture') } : null;
    },
    onUndo: turn => { try { perform.undoTurn(turn); report(null); return true; } catch (error) { report(error); return false; } },
    onStatus: text => { state.textContent = text; }
  });

  const input = el('textarea', { rows: 2, placeholder: 'Décrivez le fond voulu, ou demandez un changement…', ariaLabel: 'Message à l’assistant' });
  const grow = () => { input.style.height = 'auto'; input.style.height = `${input.scrollHeight + 2}px`; };
  input.addEventListener('input', grow);
  const thumbs = el('div', { className: 'ai-thumbs' });
  const file = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true });
  const sceneChip = el('button', { type: 'button', className: 'ai-chip' });
  sceneChip.addEventListener('click', () => config && save({ sceneContext: !config.sceneContext }).then(renderChips));
  const selectionChip = el('span', { className: 'ai-chip static', hidden: true });
  function renderChips() {
    const on = config?.sceneContext !== false;
    setIcon(sceneChip, on ? 'eye' : 'close', on ? 'Scène jointe' : 'Scène non jointe');
    sceneChip.setAttribute('aria-pressed', String(on));
    sceneChip.title = 'Joindre l’état de la scène et la sélection à la demande';
    const count = selected().length;
    selectionChip.hidden = !count || !on;
    if (count) setIcon(selectionChip, 'target', count > 1 ? `${count} objets sélectionnés` : '1 objet sélectionné');
  }
  // L'inspecteur d'un objet sélectionné propose d'en parler à l'assistant.
  function offerHelp() {
    renderChips();
    if (!selected().length || ui.inspector.querySelector('.ed-ask-ai')) return;
    ui.inspector.append(button('Demander à l’assistant', 'Modifier la sélection en le décrivant (Ctrl+J)', () => ed.askAssistant(), 'ed-button secondary ed-ask-ai', 'sparkles'));
  }
  new MutationObserver(offerHelp).observe(ui.inspector, { childList: true });

  async function attach(files) {
    for (const item of [...files].filter(item => item.type.startsWith('image/')).slice(0, 4 - attached.length)) attached.push(await shrinkImage(item, 1536));
    if (attached.length) showReference(attached.at(-1));
    renderThumbs();
  }
  function renderThumbs() {
    thumbs.replaceChildren(...attached.map((image, i) => {
      const chip = el('button', { type: 'button', className: 'ai-thumb', title: 'Retirer cette photo' }, picture(image), icon('close', 12));
      chip.addEventListener('click', () => { attached.splice(i, 1); renderThumbs(); });
      return chip;
    }));
  }
  file.addEventListener('change', () => { attach(file.files).catch(report); file.value = ''; });
  input.addEventListener('paste', event => { if (event.clipboardData?.files.length) { event.preventDefault(); attach(event.clipboardData.files).catch(report); } });

  const submit = guard(async () => {
    const text = input.value.trim() || (attached.length ? 'Reproduis cette photo en fond d’hiver.' : '');
    if (!text || busy) return;
    perform.takeTurn();
    await call('chat', { text, images: attached, context: config?.sceneContext === false ? '' : context() });
    input.value = ''; grow(); attached = []; renderThumbs();
  });
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); submit(); }
  });
  const sendButton = button('Envoyer', 'Envoyer (Entrée)', () => submit(), 'ed-button primary', 'send');
  const stopButton = button('Arrêter', 'Arrêter l’assistant', () => call('stop', {}).catch(report), 'ed-button danger', 'stop');
  stopButton.hidden = true;

  function setBusy(value) {
    busy = value;
    sendButton.hidden = value; stopButton.hidden = !value;
    toggle.classList.toggle('ai-working', value);
    panel.classList.toggle('working', value);
    if (!value) state.textContent = 'Prêt';
  }
  const closeTurn = async () => {
    const turn = perform.takeTurn();
    if (turn) chat.changes(turn, await perform('picture').catch(() => null));
  };

  // Le curseur accompagne aussi ce qui ne touche pas un objet : réflexion, boutons, vérifications.
  function follow(event) {
    if (event.type === 'done') return cursor.hide();
    if (event.type === 'progress') return cursor.say(event.kind === 'thinking' ? 'réfléchit…' : 'prépare son action…');
    if (event.type !== 'tool') return;
    const spot = { create_scene: ['#ed-new', 'crée un fond'], save_scene: ['#ed-save', 'enregistre'] }[event.name];
    if (spot) { cursor.point(document.querySelector(spot[0]), spot[1]); return cursor.click(); }
    if (/^(compare|screenshot|inspect_scene|inspect_element|check_scene)$/.test(event.name)) return cursor.point(document.querySelector('canvas'), 'observe le rendu');
    cursor.say(TOOL_LABELS[event.name] ?? event.name);
  }
  function show(event) {
    if (event.type === 'usage') { renderMeter(event.used, event.window); return; }
    if (event.type === 'done') { follow(event); chat.show(event); hud.show(event, ed.doc?.elements.length); setBusy(false); closeTurn(); refreshUsage(); return; }
    if (event.type === 'user' || event.type === 'tool') setBusy(true);
    chat.show(event);
    follow(event);
    hud.show(event);
    if (event.type === 'approval' || event.type === 'question') { setOpen(true); setTab('chat'); }
    // Un outil appelé par un client MCP n'a pas de « done » : le tour s'arrête à son résultat.
    if (event.type === 'tool_result' && event.id.startsWith('mcp-')) { setBusy(false); closeTurn(); }
  }

  // --- Panneau et onglets -----------------------------------------------------------------------
  const composer = el('footer', {}, meter, el('div', { className: 'ai-chips' }, sceneChip, selectionChip), thumbs, input,
    el('div', { className: 'ai-row' }, button('Photo', 'Joindre une photo à reproduire', () => file.click(), 'ed-button secondary', 'image'), file,
      el('span', { className: 'ai-spacer' }), stopButton, sendButton));
  const views = { chat: chat.log, context: el('div', { className: 'ai-view' }), settings: el('div', { className: 'ai-view' }) };
  const pullState = el('p', { className: 'ai-hint' });
  const tabs = [['chat', 'chat', 'Discussion'], ['context', 'gauge', 'Contexte'], ['settings', 'sliders', 'Réglages']].map(([id, name, label]) => {
    const node = button(label, label, () => setTab(id), 'ai-tab', name);
    node.dataset.tab = id;
    node.setAttribute('role', 'tab');
    return node;
  });

  function renderTab() {
    if (tab === 'chat') return;
    const view = views[tab], scroll = view.scrollTop;
    if (tab === 'context') renderContextTab(view, { config, usage, save, preview: context,
      compact: guard(async () => { const result = await call('compact', {}); if (!result.compacted) report(new Error('Rien à compresser pour le moment.')); await refreshUsage(); }) });
    else renderSettingsTab(view, { config, models, save, modelAction, blenderText, pullState });
    view.scrollTop = scroll;
  }
  function setTab(next) {
    tab = next;
    for (const node of tabs) node.setAttribute('aria-selected', String(node.dataset.tab === tab));
    for (const [id, view] of Object.entries(views)) view.hidden = id !== tab;
    composer.hidden = tab !== 'chat';
    renderTab();
    if (tab === 'context') refreshUsage();
    if (tab === 'settings') {
      refreshModels().then(renderTab);
      call('blender').then(found => {
        blenderText = found.live ? `Blender ${found.live} ouvert et relié.`
          : found.path ? `Sans interface : ${found.path}. Pour voir la modélisation, installez l’extension ${found.addon} dans Blender.` : 'Blender introuvable.';
        renderTab();
      }).catch(report);
    }
  }

  const handle = el('div', { className: 'ai-resize', tabIndex: 0, role: 'separator', ariaLabel: 'Largeur de l’assistant', title: 'Glisser pour élargir, double-clic pour rétablir' });
  const header = el('header', {},
    el('div', { className: 'ai-title' }, el('span', { className: 'ai-orb' }, icon('sparkles', 16)), el('div', {}, el('h2', { textContent: 'Assistant' }), state),
      button('', 'Connecter mon IA', () => ed.connectAi(), 'ed-tool', 'dock'),
      button('', 'Nouvelle conversation', () => call('reset', {}).then(() => { chat.clear(); hud.hide(); perform.takeTurn(); setBusy(false); setTab('chat'); return refreshUsage(); }).catch(report), 'ed-tool', 'reset'),
      button('', 'Détacher dans une autre fenêtre', () => detached.open(), 'ed-tool ai-detach', 'external'),
      button('', 'Fermer l’assistant', () => setOpen(false), 'ed-tool', 'close')),
    el('div', { className: 'ai-pickers' }, providerSelect, modelSelect),
    el('nav', { className: 'ai-tabs', role: 'tablist' }, ...tabs));
  const panel = el('aside', { className: 'ai-panel', hidden: true }, handle, header, note, ...Object.values(views), composer);
  panel.addEventListener('dragover', event => event.preventDefault());
  panel.addEventListener('drop', event => { event.preventDefault(); attach(event.dataTransfer?.files ?? []).catch(report); });
  // Les raccourcis de l'éditeur (Suppr, lettres) ne doivent pas agir depuis le panneau.
  panel.addEventListener('keydown', event => event.stopPropagation());

  // Largeur réglable, mémorisée.
  const setWidth = width => {
    if (width === null) { ui.root.style.removeProperty('--ai-w'); store(WIDTH_KEY, ''); return; }
    const bounded = Math.round(Math.max(300, Math.min(innerWidth * .5, width)));
    ui.root.style.setProperty('--ai-w', `${bounded}px`); store(WIDTH_KEY, String(bounded));
  };
  handle.addEventListener('pointerdown', event => {
    event.preventDefault();
    const right = panel.getBoundingClientRect().right;
    handle.setPointerCapture(event.pointerId);
    const move = e => setWidth(right - e.clientX);
    handle.addEventListener('pointermove', move);
    handle.addEventListener('lostpointercapture', () => handle.removeEventListener('pointermove', move), { once: true });
  });
  handle.addEventListener('dblclick', () => setWidth(null));
  handle.addEventListener('keydown', event => {
    const delta = { ArrowLeft: 24, ArrowRight: -24 }[event.key];
    if (delta) { event.preventDefault(); setWidth(panel.offsetWidth + delta); }
  });

  // Fenêtre flottante : déplaçable par son titre.
  header.addEventListener('pointerdown', event => {
    if (ui.root.dataset.aiDock !== 'float' || event.target.closest('button, select')) return;
    const box = panel.getBoundingClientRect(), dx = event.clientX - box.left, dy = event.clientY - box.top;
    header.setPointerCapture(event.pointerId);
    const move = e => Object.assign(panel.style, { left: `${Math.max(0, Math.min(innerWidth - 120, e.clientX - dx))}px`,
      top: `${Math.max(0, Math.min(innerHeight - 60, e.clientY - dy))}px`, right: 'auto', bottom: 'auto' });
    header.addEventListener('pointermove', move);
    header.addEventListener('lostpointercapture', () => header.removeEventListener('pointermove', move), { once: true });
  });
  new MutationObserver(() => { if (ui.root.dataset.aiDock !== 'float') panel.removeAttribute('style'); }).observe(ui.root, { attributeFilter: ['data-ai-dock'] });

  const detached = detachable(panel, ui.root, () => setOpen(false));
  const toggle = button('Assistant', 'Assistant IA : reproduire une photo, créer et ajuster (Ctrl+J)', () => setOpen(panel.hidden), 'ed-tool ed-toggle ai-toggle', 'sparkles');
  function setOpen(open) {
    // Détaché : « ouvrir » ramène sa fenêtre devant, « fermer » le range d'abord dans l'éditeur.
    if (detached.window) { if (open) { detached.window.focus(); return; } detached.close(); }
    panel.hidden = !open;
    toggle.setAttribute('aria-pressed', String(open));
    ui.root.classList.toggle('ai-open', open);
    store('winterlight.editor.ai', open ? '1' : '');
    if (open) { renderChips(); if (tab === 'chat') input.focus(); }
  }
  ui.helpButton.before(toggle);
  ui.root.append(panel);
  addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'j') { event.preventDefault(); setOpen(panel.hidden); }
  });
  // « Demander à l'assistant » depuis l'inspecteur ou la palette.
  ed.connectAi = () => openConnectAi(ui, () => { setOpen(true); setTab('settings'); });
  ed.askAssistant = (text = '') => { setOpen(true); setTab('chat'); if (text) { input.value = text; grow(); } input.focus(); };

  const source = new EventSource('/__editor/ai/events');
  source.onmessage = async message => {
    const data = JSON.parse(message.data);
    if (data.type === 'hello') {
      chat.clear();
      data.history.forEach(event => { if (event.type !== 'approval') show(event); });
      if (!data.busy) hud.hide();
      setBusy(data.busy);
      try { config = await call('config'); } catch (error) { report(error); return; }
      await refreshModels(); renderChips(); renderTab(); await refreshUsage();
      return;
    }
    if (data.type === 'request') {
      try { await call('reply', { id: data.id, result: await perform(data.action, data.args) }); }
      catch (error) { await call('reply', { id: data.id, error: error.message }).catch(() => {}); }
      return;
    }
    const event = data.event;
    if (event.type === 'pull') {
      const percent = event.total ? ` ${Math.round((event.completed ?? 0) / event.total * 100)} %` : '';
      pullState.textContent = event.error ? `Échec : ${event.error}` : event.finished ? `${event.model} : prêt.` : `${event.model} : ${event.status ?? ''}${percent}`;
      if (event.finished) refreshModels().then(renderTab);
      return;
    }
    show(event);
  };

  setTab('chat');
  const width = Number(localStorage.getItem(WIDTH_KEY));
  if (width) setWidth(width);
  // Demande préparée ailleurs dans l'éditeur (atelier 3D) : le panneau s'ouvre, l'utilisateur complète et envoie.
  window.addEventListener('winterlight:ask-ai', event => { setOpen(true); input.value = event.detail.text; input.focus(); });
  // Panneau posé sur l'inspecteur : choisir un autre objet (vue ou hiérarchie) le referme pour
  // montrer ses réglages. Jamais pendant que l'assistant travaille.
  let picked = null;
  const selectionKey = () => ed.selection ? `${ed.selection.kind}:${ed.selection.id ?? ed.selection.name ?? ''}` : '';
  document.addEventListener('pointerdown', () => { picked = selectionKey(); }, true);
  document.addEventListener('pointerup', event => {
    if (panel.hidden || ui.root.dataset.aiDock !== 'overlay' || !stopButton.hidden || !event.target.closest?.('canvas, .ed-left')) return;
    const before = picked;
    setTimeout(() => { if (selectionKey() && selectionKey() !== before) setOpen(false); });
  }, true);
  // Rouvert au démarrage seulement s'il ne recouvre pas l'inspecteur.
}

