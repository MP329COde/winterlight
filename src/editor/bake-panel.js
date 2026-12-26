// Panneau de précalcul de l'éditeur : précalcul de la scène ouverte (étape, progression, temps
// restant, annulation, journal), file planifiée (tools/bake-queue.mjs) et état des boucles du
// catalogue (à jour / périmée / absente).
//   const panel = mountBakePanel(container, { api, getSceneId, beforeBake });
//   panel.open('scene' | 'queue' | 'status'); panel.close(); panel.bake(id?);
// beforeBake (facultatif) : appelé avant un précalcul ; false l'annule (scène non enregistrée…).
import { icon } from './icons.js';
import './bake-panel.css';
import { el as base } from './fields.js';

// el() de fields.js, avec dataset (propriété en lecture seule : copiée attribut par attribut).
const el = (tag, { dataset, ...props } = {}, ...children) => {
  const node = base(tag, props, ...children);
  if (dataset) Object.assign(node.dataset, dataset);
  return node;
};
import { createEstimator, formatDuration, parseBakeLog } from './bake-log.js';

const STATUS_LABELS = { queued: 'En attente', running: 'En cours', done: 'Terminé', failed: 'Échec', cancelled: 'Annulé' };
const STATE_LABELS = { fresh: 'À jour', stale: 'Périmée', absent: 'Absente' };
const BLOCKED_LABELS = { window: 'hors de la plage horaire', battery: 'sur batterie', active: 'machine utilisée' };

// onCameraView (facultatif) : onCameraView(true) place la vue de l'éditeur sur la caméra de rendu,
// onCameraView(false) rend la vue précédente.
export function mountBakePanel(container, { api, getSceneId = () => null, beforeBake = null, onCameraView = null } = {}) {
  let tab = 'scene', job = null, unsubscribe = null, queueState = null, catalog = null, statusLoading = null;

  // --- Squelette ----------------------------------------------------------------------------
  const close = el('button', { type: 'button', className: 'bp-close', title: 'Fermer (Échap)', ariaLabel: 'Fermer' }, icon('close'));
  const tabs = Object.fromEntries([['scene', 'Cette scène'], ['queue', 'File planifiée'], ['status', 'État des boucles']]
    .map(([id, label]) => [id, el('button', { type: 'button', className: 'bp-tab', role: 'tab', textContent: label, dataset: { tab: id } })]));
  const sections = {};
  const root = el('aside', { className: 'bp', hidden: true, role: 'dialog', ariaLabel: 'Précalcul' },
    el('header', { className: 'bp-head' }, el('h2', { textContent: 'Précalcul' }), close),
    el('nav', { className: 'bp-tabs', role: 'tablist' }, ...Object.values(tabs)),
    sections.scene = el('section', { className: 'bp-body', role: 'tabpanel' }),
    sections.queue = el('section', { className: 'bp-body', role: 'tabpanel' }),
    sections.status = el('section', { className: 'bp-body', role: 'tabpanel' }));
  container.append(root);

  // --- Onglet « Cette scène » -----------------------------------------------------------------
  const ui = {
    scene: el('p', { className: 'bp-scene' }),
    start: el('button', { type: 'button', className: 'ed-button primary', textContent: 'Précalculer maintenant' }),
    enqueue: el('button', { type: 'button', className: 'ed-button secondary', textContent: 'Mettre en file', title: 'Précalculer plus tard, dans la plage horaire de la file' }),
    cancel: el('button', { type: 'button', className: 'ed-button danger', textContent: 'Annuler', hidden: true }),
    viewCamera: el('button', { type: 'button', className: 'ed-button secondary', textContent: 'Voir par la caméra du précalcul',
      title: 'Place la vue de l’éditeur sur la caméra de rendu (cadre 16:9)' }),
    stage: el('p', { className: 'bp-stage', textContent: 'Aucun précalcul en cours.' }),
    bar: el('span'),
    numbers: el('p', { className: 'bp-numbers' }),
    result: el('p', { className: 'bp-result', hidden: true }),
    log: el('pre', { className: 'bp-log' }),
    logBox: null
  };
  ui.logBox = el('details', { className: 'bp-details' }, el('summary', { textContent: 'Journal' }), ui.log);
  let viewingCamera = false;
  ui.viewCamera.addEventListener('click', () => {
    viewingCamera = !viewingCamera;
    onCameraView?.(viewingCamera);
    ui.viewCamera.textContent = viewingCamera ? 'Revenir à la vue précédente' : 'Voir par la caméra du précalcul';
    ui.viewCamera.setAttribute('aria-pressed', String(viewingCamera));
  });
  sections.scene.append(ui.scene, el('div', { className: 'bp-actions' }, ui.start, ui.enqueue, ui.cancel), el('div', { className: 'bp-actions' }, ui.viewCamera), ui.stage,
    el('div', { className: 'bp-track', role: 'progressbar', ariaValueMin: 0, ariaValueMax: 100 }, ui.bar), ui.numbers, ui.result, ui.logBox);

  function showResult(text, kind) {
    ui.result.hidden = !text; ui.result.textContent = text ?? ''; ui.result.dataset.kind = kind ?? '';
  }

  function renderJob() {
    const id = job?.id ?? getSceneId();
    ui.scene.textContent = id ? `Variante : ${id}` : 'Aucune scène ouverte.';
    const running = !!job && !job.finished;
    ui.start.hidden = running; ui.enqueue.hidden = running; ui.cancel.hidden = !running;
    ui.start.disabled = ui.enqueue.disabled = !id;
    ui.cancel.disabled = !!job?.cancelling;
    if (!job) return;
    const { percent, stage } = job.parsed;
    const value = percent ?? 0;
    ui.bar.style.width = `${value}%`;
    ui.bar.parentElement.setAttribute('aria-valuenow', String(value));
    ui.stage.textContent = job.finished ? (job.ok ? 'Terminé.' : job.cancelled ? 'Annulé.' : 'Échec.') : job.cancelling ? 'Annulation…' : stage ?? 'Démarrage…';
    const parts = [];
    if (percent !== null) parts.push(`${percent} %`);
    parts.push(`${formatDuration(Date.now() - job.started)} écoulées`);
    if (!job.finished && job.remaining) parts.push(`environ ${formatDuration(job.remaining)} restantes`);
    ui.numbers.textContent = parts.join(' · ');
    const atBottom = ui.log.scrollTop + ui.log.clientHeight >= ui.log.scrollHeight - 4;
    ui.log.textContent = job.parsed.lines.join('\n');
    if (atBottom) ui.log.scrollTop = ui.log.scrollHeight;
  }

  async function bake(id = getSceneId()) {
    if (!id || (job && !job.finished)) return false;
    if (beforeBake && !(await beforeBake(id))) return false;
    const controller = new AbortController(), estimator = createEstimator();
    job = { id, controller, started: Date.now(), parsed: parseBakeLog(''), finished: false, remaining: null };
    const current = job;
    showResult(null);
    const tick = setInterval(renderJob, 1000);
    renderJob();
    try {
      const log = await api.bake(id, (text, all) => {
        current.parsed = parseBakeLog(all);
        current.remaining = estimator.update(current.parsed.percent);
        renderJob();
      }, { signal: controller.signal });
      current.parsed = parseBakeLog(log);
      current.ok = current.parsed.done?.code === 0;
      current.cancelled = !!current.parsed.done?.cancelled;
      if (current.ok) showResult('Boucle précalculée : elle sera livrée avec l’application.', 'success');
      else showResult(current.parsed.failure ?? 'Le précalcul s’est interrompu sans résultat.', current.cancelled ? 'info' : 'error');
      if (!current.ok && !current.cancelled) ui.logBox.open = true;
    } catch (error) {
      current.cancelled = error.name === 'AbortError';
      showResult(current.cancelled ? 'Précalcul annulé : Chromium et ffmpeg sont arrêtés, aucune boucle partielle n’est conservée.' : error.message,
        current.cancelled ? 'info' : 'error');
    } finally {
      clearInterval(tick);
      current.finished = true;
      renderJob();
      statusCache = null;
    }
    return !!current.ok;
  }

  ui.start.addEventListener('click', () => bake());
  ui.cancel.addEventListener('click', () => { if (job && !job.finished) { job.cancelling = true; job.controller.abort(); renderJob(); } });
  ui.enqueue.addEventListener('click', async () => {
    const id = getSceneId();
    if (!id) return;
    try { await api.queueAdd(id); showResult(`« ${id} » ajoutée à la file planifiée.`, 'success'); }
    catch (error) { showResult(error.message, 'error'); }
  });

  // --- Onglet « File planifiée » --------------------------------------------------------------
  const q = {
    enabled: el('input', { type: 'checkbox' }),
    start: el('input', { type: 'time', step: 60 }),
    end: el('input', { type: 'time', step: 60 }),
    battery: el('input', { type: 'checkbox' }),
    stopOutside: el('input', { type: 'checkbox' }),
    idle: el('input', { type: 'checkbox' }),
    state: el('p', { className: 'bp-queue-state' }),
    variant: el('select', { ariaLabel: 'Variante à ajouter' }),
    add: el('button', { type: 'button', className: 'ed-button secondary', textContent: 'Ajouter' }),
    runNow: el('button', { type: 'button', className: 'ed-button primary', textContent: 'Lancer maintenant' }),
    list: el('ul', { className: 'bp-items' }),
    error: el('p', { className: 'bp-result', hidden: true, dataset: { kind: 'error' } })
  };
  const check = (input, label) => el('label', { className: 'bp-check' }, input, el('span', { textContent: label }));
  sections.queue.append(
    el('fieldset', { className: 'bp-settings' }, el('legend', { textContent: 'Réglages' }),
      el('div', { className: 'bp-window' }, check(q.enabled, 'Seulement entre'), q.start, el('span', { textContent: 'et' }), q.end),
      check(q.stopOutside, 'Arrêter hors de la plage (reprise plus tard)'),
      check(q.battery, 'Pause sur batterie'),
      check(q.idle, 'Seulement si la machine est inutilisée')),
    q.state,
    el('div', { className: 'bp-actions' }, q.variant, q.add, q.runNow),
    q.error, q.list);

  const queueError = error => { q.error.hidden = !error; q.error.textContent = error?.message ?? ''; };
  const updateSettings = patch => api.queueSettings(patch).then(() => queueError(null), error => { queueError(error); renderQueue(); });
  q.enabled.addEventListener('change', () => updateSettings({ window: { enabled: q.enabled.checked } }));
  q.start.addEventListener('change', () => q.start.value && updateSettings({ window: { start: q.start.value } }));
  q.end.addEventListener('change', () => q.end.value && updateSettings({ window: { end: q.end.value } }));
  q.battery.addEventListener('change', () => updateSettings({ pauseOnBattery: q.battery.checked }));
  q.stopOutside.addEventListener('change', () => updateSettings({ stopOutsideWindow: q.stopOutside.checked }));
  q.idle.addEventListener('change', () => updateSettings({ idleOnly: q.idle.checked }));
  q.add.addEventListener('click', () => q.variant.value && api.queueAdd(q.variant.value).then(() => queueError(null), queueError));
  q.runNow.addEventListener('click', () => api.queueRunNow().then(() => queueError(null), queueError));

  function renderQueue() {
    if (!queueState) { q.state.textContent = 'Chargement de la file…'; return; }
    const { settings, items, window: win } = queueState;
    const focused = document.activeElement;
    if (focused !== q.start) q.start.value = settings.window.start;
    if (focused !== q.end) q.end.value = settings.window.end;
    q.enabled.checked = settings.window.enabled;
    q.start.disabled = q.end.disabled = !settings.window.enabled;
    q.battery.checked = settings.pauseOnBattery; q.stopOutside.checked = settings.stopOutsideWindow; q.idle.checked = settings.idleOnly;
    const waiting = items.filter(item => item.status === 'queued').length, running = items.filter(item => item.status === 'running').length;
    q.state.textContent = `${running} en cours, ${waiting} en attente` +
      (win.blocked ? ` — en pause : ${BLOCKED_LABELS[win.blocked] ?? win.blocked}` : win.runNow ? ' — lancement immédiat' : '') + '.';
    q.state.dataset.kind = win.blocked ? 'warning' : '';
    const recent = [...items].reverse().slice(0, 30);
    q.list.replaceChildren(...(recent.length ? recent.map(item => {
      const cancel = el('button', { type: 'button', className: 'ed-mini', textContent: 'Annuler', hidden: !['queued', 'running'].includes(item.status) });
      cancel.addEventListener('click', () => api.queueCancel(item.id).then(() => queueError(null), queueError));
      const bar = el('span', { style: `width:${Math.round((item.progress ?? 0) * 100)}%` });
      return el('li', { className: 'bp-item', dataset: { status: item.status } },
        el('div', { className: 'bp-item-head' }, el('strong', { textContent: item.variant }),
          el('span', { className: 'bp-badge', dataset: { status: item.status }, textContent: STATUS_LABELS[item.status] ?? item.status }), cancel),
        item.status === 'running' || item.status === 'queued' ? el('div', { className: 'bp-track small' }, bar) : null,
        el('small', { className: 'bp-item-log', textContent: item.log?.at(-1) ?? '', title: (item.log ?? []).join('\n') }));
    }) : [el('li', { className: 'bp-empty', textContent: 'La file est vide.' })]));
  }

  async function fillVariants() {
    try {
      catalog = await api.catalog();
      const selected = q.variant.value;
      q.variant.replaceChildren(...catalog.variants.map(variant => el('option', { value: variant.id, textContent: `${variant.label ?? variant.id} (${variant.id})` })));
      q.variant.value = selected || getSceneId() || '';
    } catch (error) { queueError(error); }
  }

  // --- Onglet « État des boucles » --------------------------------------------------------------
  const s = {
    refresh: el('button', { type: 'button', className: 'ed-button secondary', textContent: 'Actualiser' }),
    enqueueAll: el('button', { type: 'button', className: 'ed-button secondary', textContent: 'Mettre en file les boucles à refaire' }),
    summary: el('p', { className: 'bp-queue-state' }),
    list: el('ul', { className: 'bp-items' })
  };
  sections.status.append(el('div', { className: 'bp-actions' }, s.refresh, s.enqueueAll), s.summary, s.list);
  let statusCache = null;

  async function loadStatus(force = false) {
    if (statusLoading) return statusLoading;
    if (statusCache && !force) { renderStatus(); return; }
    s.summary.textContent = 'Calcul des empreintes…'; s.summary.dataset.kind = '';
    s.refresh.disabled = true;
    statusLoading = api.bakeStatus().then(data => { statusCache = data; renderStatus(); },
      error => { s.summary.textContent = error.message; s.summary.dataset.kind = 'error'; })
      .finally(() => { statusLoading = null; s.refresh.disabled = false; });
    return statusLoading;
  }
  function renderStatus() {
    const variants = statusCache?.variants ?? [];
    const counts = { fresh: 0, stale: 0, absent: 0 };
    variants.forEach(variant => { counts[variant.state]++; });
    s.summary.textContent = `${counts.fresh} à jour, ${counts.stale} périmée(s), ${counts.absent} absente(s).`;
    s.summary.dataset.kind = counts.stale + counts.absent ? 'warning' : 'success';
    s.enqueueAll.disabled = !(counts.stale + counts.absent);
    s.list.replaceChildren(...variants.map(variant => {
      const now = el('button', { type: 'button', className: 'ed-mini', textContent: 'Précalculer', disabled: !!job && !job.finished });
      now.addEventListener('click', () => { open('scene'); bake(variant.id); });
      const later = el('button', { type: 'button', className: 'ed-mini', textContent: 'En file' });
      later.addEventListener('click', () => api.queueAdd(variant.id).then(() => { later.textContent = 'Ajoutée'; later.disabled = true; },
        error => { s.summary.textContent = error.message; s.summary.dataset.kind = 'error'; }));
      return el('li', { className: 'bp-item row' },
        el('div', { className: 'bp-item-name' }, el('strong', { textContent: variant.label }), el('small', { textContent: variant.id })),
        el('span', { className: 'bp-badge', dataset: { state: variant.state }, textContent: STATE_LABELS[variant.state] ?? variant.state }),
        now, later);
    }));
  }
  s.refresh.addEventListener('click', () => loadStatus(true));
  s.enqueueAll.addEventListener('click', async () => {
    for (const variant of statusCache?.variants ?? []) {
      if (variant.state === 'fresh') continue;
      try { await api.queueAdd(variant.id); } catch (error) { s.summary.textContent = error.message; s.summary.dataset.kind = 'error'; return; }
    }
    s.summary.textContent = 'Boucles à refaire ajoutées à la file planifiée.'; s.summary.dataset.kind = 'success';
  });

  // --- Ouverture, onglets -----------------------------------------------------------------------
  function setTab(next) {
    tab = sections[next] ? next : 'scene';
    for (const [id, button] of Object.entries(tabs)) button.setAttribute('aria-selected', String(id === tab));
    for (const [id, section] of Object.entries(sections)) section.hidden = id !== tab;
    if (tab === 'queue') { renderQueue(); fillVariants(); }
    if (tab === 'status') loadStatus();
    if (tab === 'scene') renderJob();
  }
  function open(next = tab) {
    root.hidden = false;
    // Flux de la file seulement panneau ouvert (une connexion SSE de moins sinon).
    unsubscribe ||= api.queueEvents(state => { queueState = state; if (tab === 'queue') renderQueue(); });
    setTab(next);
    tabs[tab].focus({ preventScroll: true });
  }
  function hide() {
    root.hidden = true;
    unsubscribe?.(); unsubscribe = null;
  }
  for (const button of Object.values(tabs)) button.addEventListener('click', () => setTab(button.dataset.tab));
  close.addEventListener('click', hide);
  root.addEventListener('keydown', event => { if (event.key === 'Escape') { event.stopPropagation(); hide(); } });
  setTab('scene');

  return {
    element: root, open, close: hide, bake,
    toggle(next) { if (root.hidden) open(next); else hide(); },
    isOpen: () => !root.hidden,
    isBaking: () => !!job && !job.finished,
    destroy() { hide(); job?.controller.abort(); root.remove(); }
  };
}
