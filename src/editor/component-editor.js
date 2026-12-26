// Atelier des modèles de composants du décor (content/components/<famille>/<id>.json) :
// famille, liste, inspecteur généré depuis le schéma, aperçu temps réel avec le moteur de l'application.
// createComponentEditor(container, { api, onChange })
//   → { element, ready, refresh, select, setFamily, save, revert, dirty, current, setActive, destroy }
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Box3, Vector3 } from 'three';
import { Engine } from '../engine.js';
import { profiles, validateSettings, defaults } from '../settings.js';
import { sceneDataFor } from '../scene-registry.js';
import { ID_PATTERN } from '../scene-data.js';
import {
  COMPONENT_FAMILIES, READ_BY_BUILDERS, COMPONENT_ID_MAX, builtinBases, defaultParams, validateComponentModel
} from '../component-models.js';
import { el, field, arrowIcon } from './fields.js';
import { t } from '../i18n.js';
import { localizeOptions } from './panels.js';
import './tree-editor.css';
import './component-editor.css';

// Libellés courts des familles, dans l'ordre du sélecteur.
const FAMILY_LABELS = {
  hearthModel: 'Cheminée', flameModel: 'Feu', flakeModel: 'Neige', cloudModel: 'Nuages', auroraModel: 'Aurore',
  candleModel: 'Bougies', garlandModel: 'Guirlande', logModel: 'Bûches', basketModel: 'Réserve de bois',
  giftModel: 'Cadeaux', rugModel: 'Tapis', seatModel: 'Assise', lampModel: 'Suspension', rockModel: 'Rochers', ridgeModel: 'Montagnes',
  floorModel: 'Sol', wallModel: 'Murs', baseboardModel: 'Plinthes', treeStandModel: 'Pied du sapin',
  treeTrimModel: 'Suspensions du sapin', treeGarlandModel: 'Guirlande du sapin', treeTopperModel: 'Cimier du sapin'
};
const FAMILY_ORDER = Object.keys(FAMILY_LABELS).filter(family => family in COMPONENT_FAMILIES);
const SCENE_LABELS = { fireplace: 'Salon', cabin: 'Chalet', tree: 'Sapin', forest: 'Forêt', night: 'Nuit d’hiver' };
const PENDING_TEXT = 'Ces réglages seront appliqués au rendu prochainement.';
const PREVIEW_DELAY = 200;
// Familles du foyer : zone de la cheminée à cadrer (« Recadrer »).
const HEARTH_ZONES = { hearthModel: { zoom: .75 }, candleModel: { zoom: .6, lift: .9 }, garlandModel: { zoom: .55, lift: .6 }, logModel: { zoom: .45, lift: -1.2 }, flameModel: { zoom: .45, lift: -1.2 } };

// ——— Accès au serveur (repli si l'objet api de l'éditeur n'a pas encore les méthodes des composants) ———
async function request(method, path, body) {
  const response = await fetch(path, {
    method, headers: { 'X-Winterlight-Editor': '1', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || `Erreur ${response.status}`);
    error.status = response.status; error.details = data.details;
    throw error;
  }
  return data;
}
const fallbackApi = {
  listComponents: () => request('GET', '/__editor/components'),
  saveComponent: (family, data) => request('PUT', `/__editor/components/${family}/${data.id}`, data),
  createComponent: (family, data) => request('POST', `/__editor/components/${family}/${data.id}`, data),
  deleteComponent: (family, id) => request('DELETE', `/__editor/components/${family}/${id}`)
};

// ——— Données ———
const clone = value => structuredClone(value);
const round = (value, digits = 4) => Math.round(value * 10 ** digits) / 10 ** digits;
const schemaOf = family => COMPONENT_FAMILIES[family].params;
const isPending = (family, key) => !(READ_BY_BUILDERS[family] ?? []).includes(key);
const keyOf = (family, id) => `${family}/${id}`;

// { id, name, base, params } : paramètres dans l'ordre du schéma, valeurs neutres omises.
function normalize(family, raw) {
  const out = { id: raw.id, name: clone(raw.name ?? { fr: raw.id }), base: raw.base };
  const params = {};
  for (const [key, rule] of Object.entries(schemaOf(family))) {
    const value = raw.params?.[key];
    if (value !== undefined && value !== rule.default) params[key] = value;
  }
  if (Object.keys(params).length) out.params = params;
  return out;
}
const snapshot = (family, def) => JSON.stringify(normalize(family, def));

function slugify(text) {
  return String(text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, COMPONENT_ID_MAX).replace(/-+$/, '');
}
const validId = id => typeof id === 'string' && ID_PATTERN.test(id) && id.length <= COMPONENT_ID_MAX && id !== 'none';
function uniqueSlug(base, taken) {
  const root = (slugify(base) || 'modele').slice(0, COMPONENT_ID_MAX - 4).replace(/-+$/, '');
  if (!taken.has(root)) return root;
  for (let i = 2; ; i++) if (!taken.has(`${root}-${i}`)) return `${root}-${i}`;
}

// Message de validation → champ concerné.
function errorKey(message) {
  const text = message.replace(/^l’/, '');
  const param = /^params\.([a-zA-Z]+)/.exec(text);
  if (param) return param[1];
  if (/^name\.en/.test(text)) return 'name-en';
  if (/^name/.test(text)) return 'name';
  if (/^base/.test(text)) return 'base';
  if (/^id\b/.test(text)) return 'id';
  return 'general';
}
function groupErrors(list = []) {
  const out = {};
  for (const message of list) (out[errorKey(message)] ??= []).push(message);
  return out;
}

// ——— Aperçu : une instance du moteur de l'application, caméra orbitale ———
const previewShared = { settings: null };
class PreviewEngine extends Engine {
  get freeCamera() { return !!this.free; }
  set freeCamera(value) { this.free = value; }
  // Les éléments de la scène JSON restent, mais ses réglages ne doivent pas écraser le modèle étudié.
  get sceneDataOverride() {
    const data = previewShared.settings ? sceneDataFor(previewShared.settings) : null;
    if (!data?.settings) return data;
    const settings = Object.fromEntries(Object.entries(data.settings).filter(([key]) => !(key in COMPONENT_FAMILIES) && key !== 'decorParams'));
    return { ...data, settings };
  }
}

function previewSettings(family, scene, base, params) {
  const settings = validateSettings({ ...defaults, ...profiles.balanced, scene, onboarded: true, fps: 30, automatic: false, language: 'fr' });
  const decorParams = Object.fromEntries(Object.keys(COMPONENT_FAMILIES).map(name => [name, defaultParams(name)]));
  decorParams[family] = { ...defaultParams(family), ...params };
  return { ...settings, renderMode: 'realtime', maxPixels: 2.5, [family]: base, decorParams };
}

function createPreview(stage, { onError, onBuilt }) {
  const canvas = el('canvas', { className: 'te-canvas' });
  stage.prepend(canvas);
  let engine = null, orbit = null, running = false;

  function sceneView() {
    engine.free = false;
    engine.apply(engine.requested);
    engine.free = true;
    orbit.target.copy(engine.cameraTarget); orbit.update();
  }
  function create(settings) {
    previewShared.settings = settings;
    try { engine = new PreviewEngine(canvas, settings, message => onError(message)); }
    catch (error) { engine = null; onError(error.message); console.error(error); return false; }
    orbit = new OrbitControls(engine.camera, canvas);
    orbit.enableDamping = true; orbit.dampingFactor = .12;
    orbit.minDistance = .4; orbit.maxDistance = 40;
    orbit.addEventListener('change', () => { if (!engine.running) engine.render(); });
    engine.afterRender = () => { if (engine.free) orbit.update(); };
    engine.free = true;
    orbit.target.copy(engine.cameraTarget); orbit.update();
    engine.setRunning(running);
    return true;
  }

  // Objet 3D de la variante `base` d'une famille : nommé comme la base, parmi des frères nommés comme les autres choix.
  function findComponent(family, base) {
    const choices = Object.keys(COMPONENT_FAMILIES[family].presets);
    let found = null;
    engine.scene.traverse(object => {
      if (found || object.name !== base || !object.parent) return;
      if (!object.parent.children.some(child => child !== object && choices.includes(child.name))) return;
      for (let node = object; node; node = node.parent) if (!node.visible) return;
      found = object;
    });
    return found;
  }

  return {
    get ready() { return !!engine; },
    get visible() { return canvas.clientWidth > 0 && canvas.clientHeight > 0 && canvas.isConnected; },
    // Applique des réglages ; un changement de scène (ou reframe) replace la caméra de la scène.
    show(settings, { reframe = false } = {}) {
      const start = performance.now();
      if (!engine) { if (!create(settings)) return false; }
      else {
        const sceneChanged = settings.scene !== engine.settings.scene;
        previewShared.settings = settings;
        if (sceneChanged || reframe) engine.free = false;
        try { engine.apply(settings); }
        catch (error) { onError(error.message); console.error(error); return false; }
        finally { engine.free = true; }
        if (sceneChanged || reframe) { orbit.target.copy(engine.cameraTarget); orbit.update(); }
      }
      onBuilt?.(performance.now() - start);
      return true;
    },
    // Cadre le composant s'il est identifiable dans la scène, sinon reprend la vue de la scène.
    frame(family, base) {
      if (!engine) return false;
      const object = base && base !== 'none' ? findComponent(family, base) : null;
      const box = object ? new Box3().setFromObject(object, true) : null;
      const size = box && !box.isEmpty() ? box.getSize(new Vector3()).length() : 0;
      const direction = () => engine.camera.position.clone().sub(orbit.target).normalize();
      if (object && size && size < 25) {
        const center = box.getCenter(new Vector3()), dir = direction();
        orbit.target.copy(center);
        engine.camera.position.copy(center).addScaledVector(dir, Math.max(1.1, size * 1.5));
      } else if (HEARTH_ZONES[family]) {
        // Composants du foyer sans variantes nommées : vue de la scène (cadrée sur la cheminée), rapprochée.
        sceneView();
        const zone = HEARTH_ZONES[family], distance = engine.camera.position.distanceTo(orbit.target), dir = direction();
        if (zone.lift) orbit.target.y = Math.max(.4, orbit.target.y + zone.lift);
        engine.camera.position.copy(orbit.target).addScaledVector(dir, distance * zone.zoom);
      } else { sceneView(); return false; }
      orbit.update();
      if (!engine.running) engine.render();
      return true;
    },
    sceneView() { if (engine) sceneView(); },
    setRunning(value) {
      running = value;
      if (engine && engine.running !== value) engine.setRunning(value);
    },
    dispose() { orbit?.dispose(); engine?.dispose(); engine = null; canvas.remove(); }
  };
}

// ——— Atelier ———
export function createComponentEditor(container, { api = {}, onChange } = {}) {
  const io = Object.fromEntries(Object.entries(fallbackApi).map(([name, fn]) => [name, typeof api[name] === 'function' ? api[name].bind(api) : fn]));
  const state = {
    data: null, family: FAMILY_ORDER.find(family => family === 'candleModel') ?? FAMILY_ORDER[0],
    drafts: new Map(), id: null, work: null, saved: null, draft: false, entry: null, locked: false,
    errors: {}, query: '', scene: null, busy: false, pending: false, active: false, reframe: true,
    compare: false, past: [], future: [], lastKey: null, lastTime: 0
  };
  // catalog : réponse à jour de GET /__editor/components, pour la mise à jour à chaud des scènes.
  const emit = (type, detail = {}) => onChange?.({ type, family: state.family, catalog: state.data, ...detail });

  // Colonne de gauche : famille, liste et commandes.
  const familySelect = el('select', { className: 'ce-family-select', ariaLabel: 'Famille de composants' });
  const familyHelp = el('p', { className: 'te-help ce-family-help' });
  const familyPending = el('p', { className: 'ce-pending ce-family-pending', textContent: t('Le rendu ne lit pas encore les paramètres de cette famille : ') + t(PENDING_TEXT).toLowerCase() });
  const search = el('input', { type: 'search', className: 'te-search', placeholder: t('Rechercher un modèle…'), ariaLabel: t('Rechercher un modèle') });
  const count = el('small', { className: 'te-list-count' });
  const list = el('ul', { className: 'te-list', role: 'listbox', ariaLabel: t('Modèles de composants') });
  const button = (text, title, kind = 'secondary') => el('button', { type: 'button', className: `ed-button ${kind}`, textContent: text, title });
  const actions = {
    create: button(t('Nouveau…'), t('Créer un modèle à partir d’un modèle existant de la famille')),
    duplicate: button('Dupliquer', t('Copier le modèle affiché (modifications comprises)')),
    rename: button('Renommer…', 'Changer le nom et l’identifiant'),
    remove: button('Supprimer', t('Supprimer ce modèle personnalisé')),
    restore: button(t('Rétablir l’original'), t('Supprimer le remplacement et revenir au modèle intégré'))
  };
  const side = el('aside', { className: 'te-side' },
    el('div', { className: 'te-side-head' }, el('p', { className: 'ed-eyebrow', textContent: 'MODÈLES DU DÉCOR' }), count),
    el('label', { className: 'ed-field ce-family' }, el('span', { className: 'ed-field-label', textContent: 'Famille' }), familySelect),
    familyHelp, familyPending, search, list,
    el('div', { className: 'te-side-actions' }, actions.create, actions.duplicate, actions.rename, actions.remove, actions.restore));

  // Centre : en-tête, aperçu, statut.
  const title = el('h2', { className: 'te-title' });
  const idLabel = el('code', { className: 'te-id' });
  const badges = el('span', { className: 'te-badges' });
  const dirtyMark = el('span', { className: 'te-dirty', textContent: t('Non enregistré') });
  const revert = button(t('Tout annuler'), t('Abandonner toutes les modifications et revenir à la version enregistrée'));
  const undoButton = el('button', { type: 'button', className: 'ed-tool', innerHTML: arrowIcon(false), title: 'Annuler la dernière modification (Ctrl+Z)', ariaLabel: 'Annuler' });
  const redoButton = el('button', { type: 'button', className: 'ed-tool', innerHTML: arrowIcon(true), title: 'Rétablir (Ctrl+Maj+Z)', ariaLabel: t('Rétablir') });
  const varyButton = el('button', { type: 'button', className: 'ed-tool', textContent: t('Varier'), title: 'Générer une variante plausible : petits écarts sur les dimensions, quantités et teintes' });
  const saveButton = button('Enregistrer', 'Enregistrer dans content/components (Ctrl+S)', 'primary');
  const sceneSelect = el('select', { className: 'ce-scene-select', title: t('Scène de l’aperçu'), ariaLabel: t('Scène de l’aperçu') });
  const recenter = el('button', { type: 'button', className: 'ed-tool', textContent: t('Recadrer'), title: 'Cadrer le composant (ou la vue de la scène s’il n’est pas localisable)' });
  const overview = el('button', { type: 'button', className: 'ed-tool', textContent: t('Vue de la scène'), title: t('Revenir au cadrage de la scène') });
  const compareButton = el('button', { type: 'button', className: 'ed-tool', textContent: t('Avant / après'), title: 'Afficher le modèle de base seul (paramètres neutres) pour comparer' });
  const compareTag = el('span', { className: 'te-frozen te-compare-tag', textContent: t('AVANT : modèle de base seul') });
  const timing = el('small', { className: 'te-timing' });
  const frozen = el('span', { className: 'te-frozen', textContent: t('Aperçu figé : modèle invalide') });
  const placeholder = el('p', { className: 'ce-placeholder', textContent: t('L’aperçu démarre quand l’onglet est affiché.') });
  const stage = el('div', { className: 'te-stage ce-stage' },
    placeholder, el('div', { className: 'te-stage-tools' }, sceneSelect, recenter, overview, compareButton), frozen, compareTag, timing);
  const status = el('p', { className: 'te-status', role: 'status' });
  const main = el('section', { className: 'te-main' },
    el('header', { className: 'te-head' },
      el('div', { className: 'te-head-text' }, el('div', { className: 'te-title-row' }, title, badges), el('div', { className: 'te-sub' }, idLabel, dirtyMark)),
      el('div', { className: 'te-head-actions' }, undoButton, redoButton, varyButton, revert, saveButton)),
    stage, status);

  const inspector = el('div', { className: 'te-inspector-body' });
  const generalError = el('p', { className: 'te-error te-general', role: 'alert' });
  const right = el('aside', { className: 'te-inspector' }, el('p', { className: 'ed-eyebrow', textContent: 'PARAMÈTRES' }), generalError, inspector);

  const dialog = el('dialog', { className: 'ed-dialog te-dialog' });
  const element = el('div', { className: 'te ce' }, side, main, right, dialog);
  container.append(element);

  // ——— Aperçu ———
  const preview = createPreview(stage, {
    onError: message => setStatus(`Aperçu : ${message}`, 'error'),
    onBuilt: ms => { buildCost = ms; timing.textContent = `Aperçu : ${Math.round(ms)} ms`; }
  });
  // Aperçu fluide : pendant un glissement, une mise à jour au plus toutes les 2 × (durée d'une
  // application des réglages), bornée ; la dernière valeur est toujours appliquée.
  let previewTimer = 0, buildCost = 30, lastBuild = 0;
  function schedulePreview(immediate = false) {
    if (!state.work) return;
    if (immediate) { clearTimeout(previewTimer); previewTimer = setTimeout(runPreview, 0); return; }
    if (previewTimer) return;
    const interval = Math.min(PREVIEW_DELAY * 3, Math.max(60, buildCost * 2));
    previewTimer = setTimeout(runPreview, Math.max(16, lastBuild + interval - performance.now()));
  }
  function runPreview() { previewTimer = 0; buildPreview(); lastBuild = performance.now(); }
  function buildPreview() {
    if (!state.active || !preview.visible) { state.pending = true; return; }
    state.pending = false;
    let def;
    if (state.locked) def = { base: state.work.base, params: {} };
    else if (state.compare) def = { base: state.work.base, params: {} };
    else {
      try { def = validateComponentModel(state.family, state.work); }
      catch { frozen.classList.add('shown'); return; }
    }
    frozen.classList.remove('shown');
    const first = !preview.ready;
    if (first) { setStatus(t('Construction de l’aperçu…')); placeholder.textContent = t('Construction de la scène…'); }
    // Laisse le navigateur peindre le message avant la construction synchrone de la scène.
    const run = () => {
      const reframe = state.reframe;
      const ok = preview.show(previewSettings(state.family, currentScene(), def.base, def.params ?? {}), { reframe });
      if (!ok) return;
      placeholder.hidden = true;
      if (reframe) { state.reframe = false; preview.frame(state.family, def.base); }
      if (first) setStatus(t('Aperçu prêt : glisser pour tourner, molette pour zoomer.'));
    };
    if (first) requestAnimationFrame(() => setTimeout(run, 0)); else run();
  }
  const currentScene = () => {
    const scenes = COMPONENT_FAMILIES[state.family].scenes;
    return scenes.includes(state.scene) ? state.scene : scenes[0];
  };

  // ——— État ———
  const familyData = (family = state.family) => state.data?.[family];
  const presetsOf = family => familyData(family)?.presets ?? [];
  const invalidOf = family => familyData(family)?.invalid ?? [];
  const draftsOf = family => [...state.drafts.entries()].filter(([key]) => key.startsWith(`${family}/`)).map(([, def]) => def);
  const isDirty = () => !!state.work && !state.locked && (state.draft || snapshot(state.family, state.work) !== state.saved);
  const allIds = () => new Set([...presetsOf(state.family).map(item => item.id), ...invalidOf(state.family).map(item => item.id), ...draftsOf(state.family).map(def => def.id)]);
  function entries(family = state.family) {
    const broken = invalidOf(family);
    const presets = presetsOf(family).map(item => {
      const error = broken.find(bad => bad.id === item.id);
      return error ? { ...item, overrideError: error } : item;
    });
    const orphans = broken.filter(bad => !presets.some(item => item.id === bad.id)).map(bad => ({ ...bad, name: { fr: bad.id } }));
    return [...presets, ...orphans, ...draftsOf(family).map(def => ({ ...def, draft: true }))];
  }
  const nameOf = item => item?.name?.fr || item?.id || '';
  const baseLabel = base => COMPONENT_FAMILIES[state.family].presets[base]?.name.fr ?? base;

  let statusTimer = 0;
  function setStatus(text, tone = 'info') {
    status.textContent = text; status.dataset.tone = tone;
    clearTimeout(statusTimer);
    if (tone === 'success') statusTimer = setTimeout(() => { status.dataset.tone = 'info'; }, 4000);
  }

  function validate() {
    if (!state.work || state.locked) { state.errors = {}; return; }
    try { validateComponentModel(state.family, state.work); state.errors = {}; }
    catch (error) { state.errors = groupErrors(error.errors ?? [error.message]); }
  }
  // Messages du validateur (clés du fichier JSON) → libellés de l'inspecteur.
  const humanize = message => message.replace(/^(l’)?(params\.[a-zA-Z]+|name\.fr|name\.en)/, (all, article, key) => {
    const label = key === 'name.fr' ? t('Nom (français)') : key === 'name.en' ? t('Nom (anglais)') : schemaOf(state.family)[key.slice(7)]?.label;
    return label ? `« ${label} »` : all;
  });
  function showErrors() {
    inspector.querySelectorAll('[data-error-for]').forEach(node => {
      const messages = state.errors[node.dataset.errorFor]?.map(humanize);
      node.textContent = messages ? messages.join(' ') : '';
      node.closest('.te-field')?.classList.toggle('invalid', !!messages);
    });
    const override = state.entry?.overrideError;
    generalError.textContent = [...(state.errors.general ?? []), ...(state.errors.id ?? [])].map(humanize).concat(
      override && !state.draft ? [`Le fichier de remplacement est invalide et ignoré : ${[override.error, ...(override.details ?? [])].join(' ')}`] : []).join(' ');
  }

  let wasDirty = false;
  function refreshChrome() {
    const dirty = isDirty(), entry = state.entry, work = state.work;
    element.classList.toggle('is-dirty', dirty);
    title.textContent = work ? nameOf(work) : entry?.error ? entry.id : t('Aucun modèle');
    idLabel.textContent = work || entry ? `content/components/${state.family}/${state.id}.json` : '';
    badges.replaceChildren(...badgeList(state.draft ? { draft: true } : entry));
    revert.disabled = !dirty || state.busy;
    saveButton.disabled = !work || state.locked || !dirty || state.busy || Object.keys(state.errors).length > 0;
    saveButton.classList.toggle('dirty', dirty);
    const custom = !!entry?.custom, builtin = !!entry?.builtin;
    actions.duplicate.disabled = !work || state.locked || state.busy;
    actions.rename.disabled = !work || state.locked || state.busy;
    actions.remove.hidden = builtin && !state.draft;
    actions.remove.disabled = state.busy || !(state.draft || (custom && !builtin) || entry?.error);
    actions.restore.hidden = !builtin || state.draft;
    actions.restore.disabled = state.busy || !(builtin && (custom || entry?.overrideError));
    actions.create.disabled = state.busy || !state.data;
    recenter.disabled = overview.disabled = !preview.ready;
    undoButton.disabled = !state.past.length || state.busy;
    redoButton.disabled = !state.future.length || state.busy;
    varyButton.disabled = !work || state.locked || state.busy;
    compareButton.disabled = !work || state.locked;
    compareButton.setAttribute('aria-pressed', String(state.compare));
    compareTag.classList.toggle('shown', state.compare);
    compareTag.textContent = `AVANT : ${baseLabel(work?.base ?? '')} sans réglages`;
    list.querySelectorAll('.te-row').forEach(row => {
      const current = row.dataset.id === state.id;
      row.setAttribute('aria-selected', String(current));
      row.classList.toggle('dirty', current && dirty);
    });
    if (dirty !== wasDirty) { wasDirty = dirty; emit('dirty', { dirty, id: state.id }); }
  }

  function badgeList(item) {
    if (!item) return [];
    const badge = (text, tone) => el('span', { className: `te-badge ${tone}`, textContent: text });
    if (item.draft) return [badge('brouillon', 'warn')];
    if (item.error) return [badge(t('erreur'), 'danger')];
    if (item.overrideError) return [badge(t('intégré'), 'cool'), badge(t('erreur'), 'danger')];
    if (item.builtin) return item.custom ? [badge(t('intégré'), 'cool'), badge(t('remplacé'), 'gold')] : [badge(t('intégré'), 'cool')];
    return [badge(t('personnalisé'), 'gold')];
  }

  // Pastille : première couleur personnalisée du modèle, sinon un simple anneau.
  function swatchFor(item) {
    const swatch = el('span', { className: 'te-swatch ce-swatch' });
    const color = Object.entries(schemaOf(state.family)).find(([key, rule]) => rule.type === 'color' && item.params?.[key] && item.params[key] !== rule.default);
    if (color && !item.error) swatch.style.background = item.params[color[0]];
    else swatch.classList.add('empty');
    if (item.id === 'none' || item.base === 'none') swatch.classList.add('none');
    return swatch;
  }

  function renderFamilies() {
    familySelect.replaceChildren(...FAMILY_ORDER.map(family => {
      const custom = state.data ? presetsOf(family).filter(item => item.custom).length + invalidOf(family).filter(item => !item.builtin).length : 0;
      const drafts = draftsOf(family).length;
      const extra = [custom ? `${custom} perso.` : '', drafts ? `${drafts} brouillon${drafts > 1 ? 's' : ''}` : ''].filter(Boolean).join(', ');
      return el('option', { value: family, textContent: `${t(FAMILY_LABELS[family])}${extra ? ` (${extra})` : ''}`, selected: family === state.family });
    }));
    const spec = COMPONENT_FAMILIES[state.family];
    familyHelp.textContent = `${spec.description} ${t('Scènes')} : ${spec.scenes.map(scene => t(SCENE_LABELS[scene] ?? scene)).join(', ')}.`;
    familyPending.hidden = (READ_BY_BUILDERS[state.family] ?? []).length > 0;
    sceneSelect.replaceChildren(...spec.scenes.map(scene => el('option', { value: scene, textContent: `${t('Aperçu')} : ${t(SCENE_LABELS[scene] ?? scene)}`, selected: scene === currentScene() })));
    sceneSelect.disabled = spec.scenes.length < 2;
  }

  function renderList() {
    const query = slugify(state.query);
    const all = entries();
    const items = all.filter(item => !query || slugify(`${item.id} ${nameOf(item)} ${item.name?.en ?? ''} ${item.base ?? ''}`).includes(query));
    count.textContent = `${items.length} / ${all.length}`;
    list.replaceChildren(...items.map(item => {
      const detail = item.error ? t('fichier invalide') : item.base && item.base !== item.id ? `${item.id} · base ${item.base}` : item.id;
      const row = el('li', { className: 'te-row', role: 'option', tabIndex: -1 },
        swatchFor(item),
        el('span', { className: 'te-row-text' }, el('span', { className: 'te-row-name', textContent: nameOf(item) }), el('code', { textContent: detail })),
        el('span', { className: 'te-row-badges' }, ...badgeList(item)));
      row.dataset.id = item.id;
      row.addEventListener('click', () => select(item.id));
      return row;
    }));
    if (!items.length) list.append(el('li', { className: 'te-empty', textContent: state.data ? t('Aucun modèle ne correspond.') : t('Chargement…') }));
    refreshChrome();
  }

  // ——— Inspecteur ———
  function wrapField(key, control, { help, errorKey: errKey = key, pending = false } = {}) {
    const node = el('div', { className: 'te-field' }, control,
      help ? el('p', { className: 'te-help', textContent: help }) : null,
      pending ? el('p', { className: 'ce-pending', textContent: t(PENDING_TEXT), title: t('Ce paramètre est enregistré et validé, mais le code de rendu ne le lit pas encore.') }) : null,
      el('p', { className: 'te-error', role: 'alert' }));
    node.lastChild.dataset.errorFor = errKey;
    node.dataset.key = key;
    if (pending) node.classList.add('is-pending');
    return node;
  }
  const labelled = (text, control, extra = '') => el('label', { className: `ed-field ${extra}` }, el('span', { className: 'ed-field-label', textContent: text }), control);
  const section = (text, ...children) => el('section', { className: 'te-section' }, el('h3', { textContent: text }), ...children);

  function setParam(key, value) {
    const rule = schemaOf(state.family)[key];
    update(work => {
      work.params = { ...work.params };
      if (value === rule.default) delete work.params[key]; else work.params[key] = value;
      if (!Object.keys(work.params).length) delete work.params;
    }, { list: rule.type === 'color', key: `param:${key}` });
    markChanged();
  }
  // Repères « modifié » et compteur, sans reconstruire l'inspecteur (le curseur garde le focus).
  function markChanged() {
    const schema = schemaOf(state.family);
    let changed = 0;
    inspector.querySelectorAll('.te-field[data-key]').forEach(node => {
      const rule = schema[node.dataset.key];
      if (!rule) return;
      const on = (state.work.params?.[node.dataset.key] ?? rule.default) !== rule.default;
      node.classList.toggle('changed', on);
      changed += on;
    });
    const counter = inspector.querySelector('.ce-params-count');
    if (counter) counter.textContent = counter.dataset.template.replace('#', `${changed} modifié${changed > 1 ? 's' : ''}`);
    const resetAll = inspector.querySelector('.ce-reset-all');
    if (resetAll) resetAll.disabled = !changed;
  }

  // Unité affichée : facteur (×) ou nombre d'éléments.
  const unitOf = rule => (rule.type !== 'number' ? undefined : rule.integer ? '' : rule.default === 1 ? '×' : '');
  function paramField(key, rule) {
    const value = state.work.params?.[key] ?? rule.default;
    const neutral = rule.type === 'enum' ? rule.values[rule.default] : rule.type === 'bool' ? (rule.default ? 'oui' : 'non') : rule.type === 'number' && rule.integer && rule.default === 0 ? '0 (automatique)' : rule.default;
    const options = { label: rule.label, unit: unitOf(rule), defaultValue: rule.default, resetTitle: `Revenir à la valeur neutre : ${neutral}` };
    let control;
    if (rule.type === 'number') control = field(key, rule, value, { ...options, onInput: v => setParam(key, rule.integer ? Math.round(v) : round(v, 3)) });
    else if (rule.type === 'color') control = field(key, { type: 'color' }, value, { ...options, onInput: hex => setParam(key, hex.toLowerCase()) });
    else if (rule.type === 'bool') control = field(key, { type: 'bool' }, value, { ...options, onInput: v => setParam(key, v) });
    else control = localizeOptions(field(key, { type: 'enum', values: rule.values }, value, { ...options, onInput: v => setParam(key, v) }), key);
    control.title = `Valeur neutre : ${neutral}`;
    const node = wrapField(key, control, { help: rule.help, pending: isPending(state.family, key) });
    node.classList.toggle('changed', value !== rule.default);
    return node;
  }

  function renderInspector() {
    const work = state.work;
    if (!work) { inspector.replaceChildren(el('p', { className: 'te-help', textContent: t('Choisissez un modèle dans la liste.') })); return; }
    if (state.locked) {
      inspector.replaceChildren(section('Absence du composant',
        el('p', { className: 'te-help', textContent: `« ${nameOf(work)} » retire ce composant des scènes : il n’a aucun paramètre. Pour créer une variante, choisissez un autre modèle puis « Dupliquer » ou « Nouveau… ».` })));
      showErrors();
      return;
    }
    const nameFr = el('input', { type: 'text', value: work.name?.fr ?? '', maxLength: 80 });
    nameFr.addEventListener('input', () => update(w => { w.name = { ...w.name, fr: nameFr.value }; }, { list: true, key: 'name' }));
    const nameEn = el('input', { type: 'text', value: work.name?.en ?? '', maxLength: 80, placeholder: 'Facultatif' });
    nameEn.addEventListener('input', () => update(w => {
      w.name = { fr: w.name?.fr ?? '' };
      if (nameEn.value.trim()) w.name.en = nameEn.value;
    }, { key: 'name-en' }));
    const renameLink = el('button', { type: 'button', className: 'ed-tool te-small', textContent: 'Renommer…' });
    renameLink.addEventListener('click', rename);
    const idRow = el('div', { className: 'ed-field' }, el('span', { className: 'ed-field-label', textContent: 'Identifiant (nom du fichier)' }),
      el('span', { className: 'te-id-row' }, el('code', { textContent: work.id }), renameLink));

    const bases = builtinBases(state.family);
    const baseSelect = el('select', {}, ...bases.map(base => el('option', { value: base, textContent: baseLabel(base), selected: base === work.base })));
    if (!bases.includes(work.base)) baseSelect.prepend(el('option', { value: work.base ?? '', textContent: `(inconnue : ${work.base})`, selected: true }));
    baseSelect.addEventListener('change', () => { state.reframe = true; update(w => { w.base = baseSelect.value; }, { list: true, key: 'base' }); });

    const params = Object.entries(schemaOf(state.family));
    const changed = params.filter(([key, rule]) => (work.params?.[key] ?? rule.default) !== rule.default).length;
    const resetAll = el('button', { type: 'button', className: 'ed-tool te-small ce-reset-all', textContent: t('Tout à neutre'), disabled: !changed,
      title: 'Les paramètres reprennent leur valeur neutre : le modèle se dessine alors exactement comme sa base' });
    resetAll.addEventListener('click', () => { update(w => { delete w.params; }, { list: true, key: 'reset-all' }); state.lastKey = null; renderInspector(); setStatus('Tous les paramètres sont revenus à leur valeur neutre (Ctrl+Z pour annuler).'); });
    const pendingCount = params.filter(([key]) => isPending(state.family, key)).length;
    const counter = el('small', { className: 'te-help ce-params-count' });
    counter.dataset.template = `# sur ${params.length}${pendingCount ? ` · ${pendingCount} pas encore lu${pendingCount > 1 ? 's' : ''} par le rendu` : ''}`;
    counter.textContent = counter.dataset.template.replace('#', `${changed} modifié${changed > 1 ? 's' : ''}`);

    inspector.replaceChildren(
      section(t('Identité'),
        wrapField('name', labelled(t('Nom (français)'), nameFr), { help: t('Affiché dans les menus de l’application et de l’éditeur.') }),
        wrapField('name-en', labelled(t('Nom (anglais)'), nameEn), { errorKey: 'name-en' }),
        wrapField('id', idRow)),
      section(t('Modèle de base'),
        wrapField('base', labelled(t('Base'), baseSelect), { help: 'Modèle intégré dont ce modèle reprend la construction ; les paramètres ci-dessous s’appliquent par-dessus.' })),
      section(t('Paramètres'),
        el('div', { className: 'ce-params-head' },
          counter,
          resetAll),
        ...params.map(([key, rule]) => paramField(key, rule))));
    showErrors();
  }

  // Applique une modification au brouillon de travail ; l'aperçu suit après un court délai.
  // Historique : une entrée par geste ; les modifications successives d'une même clé (curseur glissé,
  // frappe dans un champ) sont regroupées tant qu'elles se suivent de près.
  function remember(key) {
    const now = performance.now();
    if (key && key === state.lastKey && now - state.lastTime < 1200) { state.lastTime = now; return; }
    state.past.push(JSON.stringify(state.work));
    if (state.past.length > 200) state.past.shift();
    state.future = [];
    state.lastKey = key; state.lastTime = now;
  }
  function travel(from, to, label) {
    if (!state.work || state.locked || !from.length) return;
    to.push(JSON.stringify(state.work));
    const before = state.work.base;
    state.work = JSON.parse(from.pop());
    state.lastKey = null;
    if (state.work.base !== before) state.reframe = true;
    if (state.draft) state.drafts.set(keyOf(state.family, state.id), clone(state.work));
    validate(); renderInspector(); renderList(); schedulePreview(true);
    setStatus(label);
  }
  const undo = () => travel(state.past, state.future, t('Modification annulée (Ctrl+Maj+Z pour rétablir).'));
  const redo = () => travel(state.future, state.past, t('Modification rétablie.'));

  // « Varier » : petits écarts plausibles sur les nombres et les teintes (une seule entrée d'historique).
  function vary() {
    if (!state.work || state.locked) return;
    const schema = schemaOf(state.family);
    const varyColor = hex => {
      const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
      const warm = Math.random() * 2 - 1, amount = .06 + Math.random() * .06;
      const next = c.map((v, i) => Math.min(1, Math.max(0, v * (1 - amount * Math.random()) + (i === 0 ? warm : i === 2 ? -warm : 0) * amount * .5)));
      return `#${next.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`;
    };
    update(work => {
      const params = { ...work.params };
      for (const [key, rule] of Object.entries(schema)) {
        const current = params[key] ?? rule.default;
        let next = current;
        if (rule.type === 'number') {
          if (rule.integer && current === 0 && Math.random() < .6) continue; // « automatique » le plus souvent conservé
          const span = rule.max - rule.min, base = rule.integer && current === 0 ? Math.round((rule.min + rule.max) / 2) : current;
          const v = Math.min(rule.max, Math.max(rule.min, base + (Math.random() * 2 - 1) * span * .12));
          next = rule.integer ? Math.max(rule.min, Math.round(v)) : round(Math.round(v / (rule.step ?? .01)) * (rule.step ?? .01), 3);
        } else if (rule.type === 'color') next = varyColor(current);
        else continue;
        if (next === rule.default) delete params[key]; else params[key] = next;
      }
      // Bornes croisées (ex. hauteur minimale ≤ maximale) : on remet dans l'ordre.
      for (const [low, high] of [['heightMin', 'heightMax']]) {
        if (schema[low] && schema[high] && (params[low] ?? 1) > (params[high] ?? 1)) [params[low], params[high]] = [params[high] ?? 1, params[low] ?? 1];
      }
      work.params = params;
      if (!Object.keys(params).length) delete work.params;
    }, { list: true, key: 'vary' });
    state.lastKey = null;
    renderInspector();
    setStatus(t('Variante générée : Ctrl+Z pour revenir, « Varier » pour une autre.'));
  }

  function update(mutate, { list: relist = false, key = null } = {}) {
    if (!state.work || state.locked) return;
    remember(key);
    state.compare = false;
    mutate(state.work);
    if (state.draft) state.drafts.set(keyOf(state.family, state.id), clone(state.work));
    validate(); showErrors();
    if (relist) renderList(); else refreshChrome();
    schedulePreview();
  }

  function load(item, { draft = false } = {}) {
    state.id = item?.id ?? null;
    state.entry = item && !draft ? entries().find(entry => entry.id === item.id && !entry.draft) ?? null : null;
    state.draft = draft;
    state.work = item && !item.error ? normalize(state.family, item) : null;
    state.locked = !!state.work && state.work.base === 'none';
    state.saved = state.work && !draft ? snapshot(state.family, state.work) : null;
    state.reframe = true;
    state.past = []; state.future = []; state.lastKey = null; state.compare = false;
    validate();
    if (item?.error) {
      inspector.replaceChildren(el('div', { className: 'te-broken' },
        el('p', { textContent: `content/components/${state.family}/${item.id}.json est invalide et ignoré par l’application :` }),
        el('pre', { textContent: [item.error, ...(item.details ?? [])].join('\n') }),
        el('p', { className: 'te-help', textContent: t('Corrigez le fichier à la main ou supprimez-le.') })));
      generalError.textContent = '';
    } else renderInspector();
    renderList(); schedulePreview(true);
    list.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }

  async function confirmDiscard() {
    if (!isDirty() || state.draft) return true;
    return !!(await ask({ title: t('Modifications non enregistrées'), text: t('Abandonner les modifications de « {name} » ?', { name: nameOf(state.work) }),
      confirm: 'Abandonner', danger: true }));
  }

  // select('bougies') ou select('candleModel/bougies') ou select(id, { family }).
  async function select(id, { family, force = false } = {}) {
    if (typeof id === 'string' && id.includes('/')) [family, id] = id.split('/');
    if (family && family !== state.family) return setFamily(family, { id, force });
    if (id === state.id && !force) return;
    if (!force && !(await confirmDiscard())) return;
    const draft = state.drafts.get(keyOf(state.family, id));
    const all = entries().filter(item => !item.draft);
    if (draft) load(draft, { draft: true });
    else load(all.find(item => item.id === id) ?? all[0]);
  }

  async function setFamily(family, { id, force = false } = {}) {
    if (!FAMILY_ORDER.includes(family)) return;
    if (family !== state.family && !force && !(await confirmDiscard())) { familySelect.value = state.family; return; }
    state.family = family;
    state.query = ''; search.value = '';
    if (!COMPONENT_FAMILIES[family].scenes.includes(state.scene)) state.scene = null;
    renderFamilies();
    await select(id ?? entries()[0]?.id, { force: true });
    setStatus(t('{family} : {count} modèle(s). Choisissez-en un, ou « Nouveau… » pour créer une variante.', { family: t(FAMILY_LABELS[family]), count: entries().length }));
    emit('family', { id: state.id });
  }

  async function refresh(selectId = state.id) {
    try { state.data = await io.listComponents(); }
    catch (error) { setStatus(`Impossible de lire les modèles : ${error.message}`, 'error'); renderList(); return; }
    renderFamilies();
    const known = entries().some(item => item.id === selectId);
    if (selectId && known) {
      if (selectId === state.id && state.work && isDirty()) { state.entry = entries().find(e => e.id === selectId && !e.draft) ?? null; renderList(); }
      else await select(selectId, { force: true });
    } else await select(entries()[0]?.id, { force: true });
  }

  // ——— Enregistrement ———
  async function save() {
    if (!state.work || state.locked || state.busy) return false;
    validate(); showErrors();
    if (Object.keys(state.errors).length) { setStatus(t('Corrigez les paramètres signalés avant d’enregistrer.'), 'error'); return false; }
    const family = state.family, payload = normalize(family, state.work), wasDraft = state.draft;
    state.busy = true; refreshChrome(); setStatus('Enregistrement…');
    try {
      const result = await (wasDraft ? io.createComponent(family, payload) : io.saveComponent(family, payload));
      state.drafts.delete(keyOf(family, payload.id));
      state.data = await io.listComponents();
      renderFamilies();
      load(entries().find(item => item.id === payload.id && !item.draft) ?? result);
      setStatus(`« ${nameOf(payload)} » enregistré dans content/components/${family}/${payload.id}.json.`, 'success');
      emit(wasDraft ? 'create' : 'save', { id: payload.id, model: result });
      return true;
    } catch (error) {
      if (error.details?.length) { state.errors = groupErrors(error.details); showErrors(); }
      setStatus(error.status === 409 ? `Un modèle « ${payload.id} » existe déjà : renommez ce brouillon.` : `Échec de l’enregistrement : ${error.message}`, 'error');
      return false;
    } finally { state.busy = false; refreshChrome(); }
  }

  function revertChanges() {
    if (!state.work) return;
    if (state.draft) { setStatus('Brouillon : utilisez « Supprimer » pour l’abandonner.'); return; }
    load(entries().find(item => item.id === state.id && !item.draft));
    setStatus(t('Modifications annulées.'));
  }

  // ——— Boîte de dialogue maison (identique à l'atelier des sapins) ———
  function ask({ title: heading, text, fields = [], confirm = 'Valider', danger = false, check }) {
    const inputs = fields.map(spec => {
      const input = spec.options
        ? el('select', { name: spec.name }, ...spec.options.map(([value, label]) => el('option', { value, textContent: label, selected: value === spec.value })))
        : el('input', { type: 'text', name: spec.name, value: spec.value ?? '', placeholder: spec.placeholder ?? '', disabled: !!spec.disabled, maxLength: spec.max ?? 80 });
      return { spec, input, wrap: el('label', { className: 'ed-field' }, el('span', { className: 'ed-field-label', textContent: spec.label }), input,
        spec.help ? el('small', { className: 'te-help', textContent: spec.help }) : null) };
    });
    const message = el('p', { className: 'te-error te-dialog-error', role: 'alert' });
    const cancel = el('button', { type: 'button', className: 'ed-button secondary', textContent: 'Annuler' });
    const ok = el('button', { type: 'submit', className: `ed-button ${danger ? 'danger' : 'primary'}`, textContent: confirm });
    const form = el('form', { method: 'dialog' }, el('h2', { textContent: heading }), text ? el('p', { textContent: text }) : null,
      ...inputs.map(item => item.wrap), message, el('div', { className: 'ed-dialog-actions' }, cancel, ok));
    const values = () => Object.fromEntries(inputs.map(({ spec, input }) => [spec.name, input.value]));
    inputs.forEach(({ spec, input }) => input.addEventListener('input', () => {
      spec.onInput?.(input.value, Object.fromEntries(inputs.map(item => [item.spec.name, item.input])));
      message.textContent = '';
    }));
    dialog.replaceChildren(form);
    return new Promise(resolve => {
      let result = null;
      form.addEventListener('submit', event => {
        const problem = check?.(values());
        if (problem) { event.preventDefault(); message.textContent = problem; return; }
        result = fields.length ? values() : true;
      });
      cancel.addEventListener('click', () => dialog.close());
      dialog.addEventListener('close', () => resolve(result), { once: true });
      dialog.showModal();
      (inputs.find(item => !item.input.disabled)?.input ?? ok).focus();
    });
  }

  // Champs nom/id liés : l'id suit le nom tant qu'on ne l'a pas saisi soi-même.
  function identityFields({ fr, en = '', id, lockId = false }) {
    let manual = lockId;
    return [
      { name: 'fr', label: t('Nom (français)'), value: fr, onInput: (value, inputs) => { if (!manual) inputs.id.value = slugify(value); } },
      { name: 'en', label: t('Nom (anglais, facultatif)'), value: en },
      { name: 'id', label: 'Identifiant (nom du fichier)', value: id, max: COMPONENT_ID_MAX, disabled: lockId,
        help: lockId ? t('Modèle intégré : son identifiant ne change pas.') : t('Minuscules, chiffres et tirets ; proposé à partir du nom.'),
        onInput: () => { manual = true; } }
    ];
  }
  const checkIdentity = (taken, currentId) => ({ fr, id }) => {
    if (!fr.trim()) return t('Le nom français est obligatoire.');
    if (/[<>&"]/.test(fr)) return 'Le nom ne doit contenir ni <, >, & ni guillemets droits.';
    if (!validId(id)) return `Identifiant invalide : minuscules, chiffres et tirets, ${COMPONENT_ID_MAX} caractères au plus (« none » est réservé).`;
    if (id !== currentId && taken.has(id)) return `L’identifiant « ${id} » est déjà utilisé dans cette famille.`;
    return null;
  };
  const named = ({ fr, en }) => (en.trim() ? { fr: fr.trim(), en: en.trim() } : { fr: fr.trim() });

  function addDraft(def, message) {
    state.drafts.set(keyOf(state.family, def.id), def);
    renderFamilies();
    load(def, { draft: true });
    setStatus(message);
  }

  async function createModel() {
    const sources = entries().filter(item => !item.error);
    const firstBase = builtinBases(state.family)[0];
    const answer = await ask({
      title: t('Nouveau modèle : {family}', { family: t(FAMILY_LABELS[state.family]) }), confirm: t('Créer'),
      text: t('Le nouveau modèle reprend la base et les paramètres du modèle de départ.'),
      fields: [{ name: 'source', label: 'À partir de', value: state.work && !state.locked ? state.id : sources[0]?.id,
        options: sources.map(item => [item.id, `${nameOf(item)}${item.draft ? t(' (brouillon)') : item.builtin ? t(' (intégré)') : ''}`]) },
      ...identityFields({ fr: '', id: '' })],
      check: checkIdentity(allIds())
    });
    if (!answer || !(await confirmDiscard())) return;
    const source = answer.source === state.id && state.work ? state.work : sources.find(item => item.id === answer.source);
    const def = { ...normalize(state.family, source), id: answer.id, name: named(answer) };
    if (def.base === 'none') def.base = firstBase;
    addDraft(def, `Brouillon « ${answer.fr.trim()} » créé : enregistrez-le pour l’écrire dans content/components/${state.family}.`);
  }

  async function duplicate() {
    if (!state.work || state.locked) return;
    const fr = `${nameOf(state.work)} (copie)`.slice(0, 80);
    const def = { ...clone(state.work), id: uniqueSlug(`${state.work.id}-copie`, allIds()), name: { fr } };
    if (state.work.name?.en) def.name.en = `${state.work.name.en} (copy)`.slice(0, 80);
    if (!(await confirmDiscard())) return;
    addDraft(def, `Copie créée (« ${def.id} ») : enregistrez-la pour la conserver.`);
  }

  async function rename() {
    if (!state.work || state.locked) return;
    const family = state.family, builtin = !!state.entry?.builtin, savedCustom = !state.draft && !builtin;
    const answer = await ask({
      title: t('Renommer le modèle'), confirm: t('Renommer'),
      text: savedCustom ? 'Changer l’identifiant renomme aussi le fichier (enregistré immédiatement, modifications comprises).' : null,
      fields: identityFields({ fr: state.work.name?.fr ?? '', en: state.work.name?.en ?? '', id: state.work.id, lockId: builtin }),
      check: checkIdentity(allIds(), state.work.id)
    });
    if (!answer) return;
    const oldId = state.work.id, newId = builtin ? oldId : answer.id;
    if (state.draft) {
      state.drafts.delete(keyOf(family, oldId));
      addDraft({ ...state.work, id: newId, name: named(answer) }, t('Brouillon renommé.'));
      return;
    }
    if (newId === oldId) { update(w => { w.name = named(answer); }, { list: true }); renderInspector(); setStatus('Nom modifié : pensez à enregistrer.'); return; }
    const payload = normalize(family, { ...state.work, id: newId, name: named(answer) });
    try { validateComponentModel(family, payload); } catch (error) { setStatus(`Renommage impossible : ${error.errors?.[0] ?? error.message}`, 'error'); return; }
    state.busy = true; refreshChrome();
    try {
      await io.createComponent(family, payload);
      await io.deleteComponent(family, oldId);
      state.data = await io.listComponents();
      renderFamilies();
      load(entries().find(item => item.id === newId && !item.draft));
      setStatus(`Modèle renommé en « ${newId} ».`, 'success');
      emit('rename', { id: newId, previous: oldId });
    } catch (error) { setStatus(`Échec du renommage : ${error.message}`, 'error'); }
    finally { state.busy = false; refreshChrome(); }
  }

  async function removeModel() {
    const id = state.id;
    if (!id) return;
    if (state.draft) {
      state.drafts.delete(keyOf(state.family, id));
      renderFamilies();
      await select(entries()[0]?.id, { force: true });
      setStatus(t('Brouillon abandonné.'));
      return;
    }
    const ok = await ask({ title: t('Supprimer le modèle'), text: t('Supprimer définitivement content/components/{family}/{id}.json ? Les scènes qui l’utilisent reprendront le premier modèle de la famille.', { family: state.family, id }),
      confirm: 'Supprimer', danger: true });
    if (ok) await deleteFile(id, 'delete', `« ${id} » supprimé.`);
  }
  async function restoreOriginal() {
    const id = state.id;
    const ok = await ask({ title: t('Rétablir le modèle intégré'), text: t('Supprimer le remplacement de « {name} » et revenir aux paramètres d’origine ?', { name: nameOf(state.entry) }),
      confirm: t('Rétablir'), danger: true });
    if (ok) await deleteFile(id, 'restore', `« ${id} » rétabli dans sa version d’origine.`, id);
  }
  async function deleteFile(id, type, message, next) {
    state.busy = true; refreshChrome();
    try {
      await io.deleteComponent(state.family, id);
      state.data = await io.listComponents();
      renderFamilies();
      await select(next ?? entries()[0]?.id, { force: true });
      setStatus(message, 'success');
      emit(type, { id });
    } catch (error) { setStatus(`Échec : ${error.message}`, 'error'); }
    finally { state.busy = false; refreshChrome(); }
  }

  // ——— Liaisons ———
  familySelect.addEventListener('change', () => setFamily(familySelect.value));
  search.addEventListener('input', () => { state.query = search.value; renderList(); });
  list.addEventListener('keydown', event => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const rows = [...list.querySelectorAll('.te-row')], index = rows.findIndex(row => row.dataset.id === state.id);
    const next = rows[Math.min(rows.length - 1, Math.max(0, index + (event.key === 'ArrowDown' ? 1 : -1)))];
    if (next) { event.preventDefault(); select(next.dataset.id).then(() => next.focus()); }
  });
  actions.create.addEventListener('click', createModel);
  actions.duplicate.addEventListener('click', duplicate);
  actions.rename.addEventListener('click', rename);
  actions.remove.addEventListener('click', removeModel);
  actions.restore.addEventListener('click', restoreOriginal);
  saveButton.addEventListener('click', save);
  revert.addEventListener('click', revertChanges);
  sceneSelect.addEventListener('change', () => { state.scene = sceneSelect.value; state.reframe = true; schedulePreview(true); });
  recenter.addEventListener('click', () => {
    const found = preview.frame(state.family, state.work?.base);
    if (!found) setStatus(t('Composant non localisable dans la scène : vue d’ensemble.'));
  });
  overview.addEventListener('click', () => preview.sceneView());
  compareButton.addEventListener('click', () => { state.compare = !state.compare; refreshChrome(); schedulePreview(true); });
  stage.addEventListener('dblclick', event => { if (event.target.tagName === 'CANVAS') preview.frame(state.family, state.work?.base); });
  undoButton.addEventListener('click', undo);
  redoButton.addEventListener('click', redo);
  varyButton.addEventListener('click', vary);
  // Ctrl+Z / Ctrl+Maj+Z (ou Ctrl+Y) propres à l'atelier, actifs quand il est affiché ; les champs
  // texte gardent leur propre annulation.
  const onKey = event => {
    if (!state.active || !element.isConnected || dialog.open || document.querySelector('dialog[open]')) return;
    const mod = event.ctrlKey || event.metaKey, key = event.key.toLowerCase();
    if (!mod || (key !== 'z' && key !== 'y')) return;
    const target = document.activeElement;
    if (target?.tagName === 'TEXTAREA' || (target?.tagName === 'INPUT' && /^(text|search)$/.test(target.type))) return;
    event.preventDefault(); event.stopPropagation();
    if (key === 'y' || event.shiftKey) redo(); else undo();
  };
  window.addEventListener('keydown', onKey, true);
  // Un onglet masqué ne reconstruit pas l'aperçu : il le fait quand il redevient visible.
  const visibility = new ResizeObserver(() => { if (state.pending && state.active && preview.visible) schedulePreview(true); });
  visibility.observe(stage);

  renderFamilies();
  load(null);
  setStatus(t('Chargement des modèles…'));
  const ready = refresh().then(() => { if (state.data) setStatus(`${FAMILY_ORDER.length} familles chargées.`); });

  return {
    element, ready, refresh, select, setFamily, save,
    revert: revertChanges,
    get family() { return state.family; },
    get dirty() { return isDirty() || state.drafts.size > 0; },
    get current() { return state.work ? { family: state.family, ...clone(state.work) } : null; },
    // À appeler quand l'onglet devient visible (true) ou masqué (false) : le rendu est mis en pause.
    setActive(active) {
      state.active = !!active;
      preview.setRunning(state.active);
      if (state.active && (state.pending || !preview.ready)) schedulePreview(true);
    },
    undo, redo,
    destroy() {
      clearTimeout(previewTimer); clearTimeout(statusTimer); visibility.disconnect();
      window.removeEventListener('keydown', onKey, true);
      preview.dispose(); element.remove();
    }
  };
}
