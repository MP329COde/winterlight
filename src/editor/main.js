// Éditeur visuel des scènes Winterlight (développement : npm run editor).
import '../compat.js';
import './editor.css';
import { createGarlandTool } from './garland-tool.js';
import { ELEMENT_TYPES, NEW_SCENE_BASES, BASE_LABELS, createSceneData, isBaseId, uniqueId, validateSceneData } from '../scene-data.js';
import { registerScene } from '../scene-registry.js';
import { importScene } from './import-scene.js';
import { addHidden, baseTreeKey, coniferElementFromInstance, removeHidden } from '../base-trees.js';
import { profiles, validateSettings, defaults, loadSettings } from '../settings.js';
import { t, ensureLanguage, resolveLanguage, setLanguage } from '../i18n.js';
import { referenceScenes } from '../reference-scenes.js';
import { api } from './api.js';
import { isNative } from '../studio/native.js';
import { loadInstalledLibrary } from '../library-runtime.js';
import { adaptEditor } from '../studio/editor-native.js';
import { History } from './state.js';
import { createCompareState, setHeld, isShowingBefore, sceneToShow, needsRebuild, createSplitState, isSplitOn, setSplitOn, setCursor, cursorFromPointer, splitClip, isReadOnly } from './compare.js';
import { Viewport } from './viewport.js';
import { liftFor } from '../resting.js';
import { el, VALUE_LABELS } from './fields.js';
import { openScatterDialog } from './scatter.js';
import { openAlignDialog } from './align.js';
import { createWorkshop } from './workshop-view.js';
import { interiorModels } from '../settings.js';
import { TREE_MODELS, setCustomTrees } from '../tree-models.js';
import { setCustomComponents } from '../decor-models.js';
import { renderHierarchy, renderInspector, renderLibrary, nextElementName, isAutoName } from './panels.js';
import { buildShell, setStatus, openDialog } from './shell.js';
import { mountBakePanel } from './bake-panel.js';
import { mountAiPanel } from './ai-panel.js';
import { mountTracePanel } from './trace-panel.js';
import { mountModelCatalog } from './model-catalog.js';
import { mountAssetBrowser } from './asset-browser.js';
import { mountStudio } from './studio.js';
import { applyRenderOptions } from './render-options.js';
import { openShareDialog } from './share-dialog.js';
import { normalizeEditorMode, readEditorMode, writeEditorMode, EDITOR_MODE_HELP } from './modes.js';
import './skin.css';

// Langue de l'éditeur : celle du réglage `language` de l'application (localStorage), comme dans app.js.
// Chargée avant de construire la barre : les libellés passent par t() à la construction.
const editorLanguage = resolveLanguage(loadSettings(localStorage).language);
await ensureLanguage(editorLanguage);
setLanguage(editorLanguage);
const ui = buildShell(document.querySelector('#editor'));
let bakePanel = null; // créé à la première ouverture (il lit la scène courante)
const clone = value => structuredClone(value);
const json = value => JSON.stringify(value);

// Sauvegarde de secours (localStorage) : copie du document non enregistré, une clé par scène.
const RECOVERY_PREFIX = 'winterlight.editor.recovery.';
const recoveryKey = id => RECOVERY_PREFIX + id;
let recoveryTimer = null;
function writeRecovery(doc) {
  try { localStorage.setItem(recoveryKey(doc.id), JSON.stringify({ savedAt: Date.now(), doc })); } catch { /* stockage plein ou indisponible : ignoré */ }
}
function clearRecovery(id) {
  try { localStorage.removeItem(recoveryKey(id)); } catch { /* ignoré */ }
}
const sameItem = (a, b) => !!a && !!b && a.kind === b.kind &&
  (a.kind === 'element' ? a.id === b.id : a.kind === 'tree' ? baseTreeKey(a) === baseTreeKey(b) : a.name === b.name);
// Accord du message d'ajout : « Bougie ajoutée », « Traces dans la neige ajoutées ».
const FEMININE = new Set(['candle', 'light', 'primitive', 'snowdrift', 'lantern', 'sled']);
const PLURAL = new Set(['tracks']);
const added = type => PLURAL.has(type) ? t('ajoutées') : FEMININE.has(type) ? t('ajoutée') : t('ajouté');
export const SCATTER_TYPES = ['tree', 'gift', 'candle', 'light', 'primitive', 'model', 'snowdrift', 'snowman', 'lantern', 'logpile', 'sled', 'tracks'];

const BASE_ENTRIES = [
  ...['fireplace', 'forest', 'tree', 'night', 'cabin'].map(id => ({ id, label: BASE_LABELS[id], group: 'Scènes de l’application' })),
  ...referenceScenes.map((recipe, i) => ({ id: `photo-${i}`, label: recipe.name, group: 'Décors 3D' }))
];

const ed = {
  doc: null, saved: null, history: new History(), selection: null, extras: [], models: [], custom: [], viewport: null,
  tab: 'scene', trees: null, compare: createCompareState(), split: createSplitState(), splitBusy: false, keptSelection: null, splitView: null,
  studio: null, loadToken: 0, saving: null, pendingPreview: null, baseSettings: validateSettings(defaults), transformInputs: null,

  // Réglages du moteur pour la scène éditée (rendu temps réel, options de l’aperçu comprises).
  settingsFor(doc) {
    const photo = /^photo-(\d+)$/.exec(doc.id);
    const scene = photo ? { scene: 'photo', photoIndex: Number(photo[1]), skyMood: referenceScenes[Number(photo[1])].mood } : { scene: doc.id };
    const profile = profiles.balanced;
    const base = validateSettings({ ...defaults, ...profile, ...scene, onboarded: true, fps: 60, automatic: false, language: 'fr' });
    this.baseSettings = base;
    return { ...applyRenderOptions(base, this.studio.render, this.studio.display), renderMode: 'realtime' };
  },

  sceneName(id) { return BASE_ENTRIES.find(entry => entry.id === id)?.label ?? id; },
  get dirty() { return this.doc && json(this.doc) !== this.saved; },

  // Anti-rebond : 800 ms sans nouvelle modification, copie le document non enregistré.
  scheduleRecovery() {
    clearTimeout(recoveryTimer);
    recoveryTimer = setTimeout(() => { recoveryTimer = null; if (this.dirty) writeRecovery(this.doc); }, 800);
  },

  // Propose de reprendre la sauvegarde de secours d'une scène, si elle diffère du disque.
  async offerRecovery(id) {
    let recovered, savedAt;
    try {
      const raw = localStorage.getItem(recoveryKey(id));
      if (!raw) return;
      const entry = JSON.parse(raw);
      recovered = clone(validateSceneData(entry.doc));
      savedAt = entry.savedAt;
    } catch {
      // Sauvegarde illisible ou invalide : suppression sans question.
      clearRecovery(id); return;
    }
    if (json(recovered) === this.saved) { clearRecovery(id); return; }
    // Ouverture par l'assistant : aucune question bloquante. Le brouillon est mis de côté, pas perdu.
    if (this.quietLoad) {
      try { localStorage.setItem(`${recoveryKey(id)}:mis-de-cote`, localStorage.getItem(recoveryKey(id))); } catch { /* stockage plein : tant pis */ }
      clearRecovery(id); return;
    }
    const when = new Date(savedAt).toLocaleString('fr-FR');
    const keep = await openDialog(ui, { title: t('Reprendre le travail non enregistré ?'), text: t('Une version non enregistrée de cette scène, du {when}, a été retrouvée.', { when }), confirm: t('Reprendre cette version') });
    // La scène reste « non enregistrée » : this.saved garde la version du disque.
    if (keep) this.doc = recovered; else clearRecovery(id);
  },

  async loadScene(id) {
    if (this.dirty && !(await openDialog(ui, { title: t('Modifications non enregistrées'), text: t('Quitter cette scène sans enregistrer ?'), confirm: t('Abandonner les modifications'), danger: true }))) {
      ui.sceneSelect.value = this.doc.id; return;
    }
    setStatus(ui, t('Chargement de « {id} »…', { id }));
    // Un changement de scène pendant ce chargement l'emporte : la réponse plus ancienne est ignorée.
    const token = ++this.loadToken;
    let doc = await api.readScene(id).catch(error => { setStatus(ui, error.message, 'error'); return null; });
    if (token !== this.loadToken) return;
    try {
      doc = clone(validateSceneData(doc ?? createSceneData({ id, ...(isBaseId(id) ? {} : { base: 'empty', label: id }) })));
    } catch (error) {
      // Fichier illisible : la scène affichée reste en place, avec la raison.
      setStatus(ui, `${error.message}${error.errors ? ` — ${error.errors.join(' ; ')}` : ''}`, 'error');
      if (this.doc) ui.sceneSelect.value = this.doc.id;
      return;
    }
    this.doc = doc;
    this.saved = json(this.doc);
    await this.offerRecovery(id);
    if (token !== this.loadToken) return;
    this.history.reset();
    this.selection = null; this.extras = [];
    if (!isBaseId(id)) registerScene(this.doc);
    const settings = this.settingsFor(this.doc);
    if (!this.viewport) {
      this.viewport = new Viewport(ui.canvas, {
        settings, data: this.doc,
        onSelect: (selection, { additive } = {}) => additive ? this.toggleSelect(selection) : this.select(selection),
        onTransformStart: group => {
          this.history.begin(json(this.doc));
          // Première modification d'un sapin de base : il devient un élément (même place) avant le glissement.
          for (const item of group ?? []) if (item.kind === 'tree') this.convertTree(item);
        },
        onTransform: (selection, group) => this.syncTransform(selection, group),
        onCameraChange: camera => this.mutate(d => { d.camera = camera; }, 'camera'),
        onTransformEnd: group => {
          this.history.end(json(this.doc));
          this.scheduleRecovery();
          // Les éléments posés sur le relief (traces) s'y recalent à leur nouvelle place.
          for (const item of group ?? []) if (item.kind === 'element') this.viewport.overlay?.placeElement(item.id);
          renderHierarchy(this, ui.hierarchy);
          this.refreshChrome();
          // Le sapin converti reste sélectionné, cette fois comme élément.
          if (this.converted) { const { id } = this.converted; this.converted = null; this.select({ kind: 'element', id }); }
        },
        onError: message => setStatus(ui, message, 'error')
      });
      this.studio.attach(this.viewport);
    } else this.viewport.apply(settings, this.doc, { rebuild: true });
    history.replaceState(null, '', `?scene=${id}${this.tab === 'trees' ? '&tab=trees' : ''}`);
    ui.sceneSelect.value = id;
    this.renderAll();
    setStatus(ui, t('Scène « {name} » prête.', { name: this.doc.label.fr || this.sceneName(id) }));
  },

  renderAll() {
    renderLibrary(this, ui.library);
    renderHierarchy(this, ui.hierarchy);
    renderInspector(this, ui.inspector);
    this.refreshChrome();
  },
  refreshChrome() {
    ui.save.classList.toggle('dirty', !!this.dirty);
    ui.dirty.hidden = !this.dirty;
    ui.undo.disabled = !this.history.canUndo;
    ui.redo.disabled = !this.history.canRedo;
    document.title = `${this.dirty ? '• ' : ''}${this.doc.label.fr || this.sceneName(this.doc.id)} · ${t('Éditeur Winterlight')}`;
  },

  // Modification du document ; kind détermine la mise à jour de la vue.
  mutate(change, kind) {
    if (this.frozen()) return false;
    const before = json(this.doc), next = clone(this.doc);
    let valid;
    // La modification porte sur une copie : refusée, elle laisse le document intact.
    try { change(next); valid = clone(validateSceneData(next)); }
    catch (error) {
      setStatus(ui, `${error.message}${error.errors ? ` — ${error.errors.join(' ; ')}` : ''}`, 'error');
      renderInspector(this, ui.inspector);
      return false;
    }
    if (json(valid) === before) return true;
    this.doc = valid;
    this.history.begin(before); this.history.end(json(this.doc));
    this.refreshView(kind);
    this.scheduleRecovery();
    return true;
  },
  refreshView(kind) {
    const viewport = this.viewport, settings = this.settingsFor(this.doc);
    if (!isBaseId(this.doc.id)) registerScene(this.doc);
    if (kind === 'settings' || kind === 'camera' || kind === 'all') viewport.apply(settings, this.doc);
    else if (kind === 'base') { viewport.overlay?.setBase(this.doc); viewport.engine.renderer.shadowMap.needsUpdate = true; }
    if (kind === 'camera' && !viewport.engine.freeCamera) viewport.engine.apply(viewport.engine.requested);
    this.viewSelect();
    renderHierarchy(this, ui.hierarchy);
    if (kind !== 'transform') renderInspector(this, ui.inspector);
    else this.updateTransformInputs();
    this.refreshChrome();
  },

  // Sélection principale (selection) et autres objets sélectionnés (extras, Maj+clic).
  select(selection, extras = []) {
    if (selection && this.frozen()) return;
    const plain = item => item && (item.kind === 'element' ? { kind: 'element', id: item.id }
      : item.kind === 'tree' ? { kind: 'tree', species: item.species, stand: item.stand, index: item.index, matrix: item.matrix }
      : { kind: 'base', name: item.name });
    this.selection = plain(selection) ?? null;
    this.extras = this.selection ? extras.map(plain).filter(item => !sameItem(item, this.selection)) : [];
    this.viewSelect();
    renderHierarchy(this, ui.hierarchy);
    renderInspector(this, ui.inspector);
  },
  viewSelect() {
    this.viewport.select(this.selection ? { ...this.selection } : null, this.extras.map(item => ({ ...item })));
    this.garland?.handles(this.selection?.kind === 'element' && !this.extras.length ? this.selection.id : null);
  },
  get selectedItems() { return this.selection ? [...this.extras, this.selection] : []; },
  isSelected(item) { return this.selectedItems.some(other => sameItem(other, item)); },
  // Maj+clic : ajoute l'objet à la sélection, ou l'en retire s'il y est déjà.
  toggleSelect(selection) {
    if (!selection) return;
    if (!this.selection) { this.select(selection); return; }
    if (this.isSelected(selection)) {
      const rest = this.selectedItems.filter(item => !sameItem(item, selection));
      this.select(rest.at(-1) ?? null, rest.slice(0, -1));
    } else this.select(selection, this.selectedItems);
  },

  // Dispersion : un lot d'éléments tous différents, annulable d'un seul Ctrl+Z.
  scatter() {
    // Centre de la zone : la cible de la caméra (dans la pièce), pas le point visé qui peut passer derrière un mur.
    const target = this.viewport.orbit.target, x = Math.round(target.x * 100) / 100, z = Math.round(target.z * 100) / 100;
    openScatterDialog(ui, {
      types: SCATTER_TYPES,
      models: { tree: interiorModels.map(m => ({ id: m.id, label: m.label })), model: this.models.map(m => ({ path: m.path, name: m.name })) },
      existing: this.doc.elements,
      area: { x, z, width: 4, depth: 4 },
      valueLabels: VALUE_LABELS,
      onApply: elements => {
        if (!elements?.length) return;
        // Les éléments dispersés reçoivent des noms libres à la suite de ceux de la scène.
        const pool = [...this.doc.elements], fresh = structuredClone(elements);
        for (const element of fresh) { element.name ||= nextElementName(element.type, pool); pool.push(element); }
        this.mutate(doc => { doc.elements.push(...fresh); }, 'element');
        for (const element of this.doc.elements.slice(-elements.length)) this.viewport.overlay.setElement(element);
        this.viewport.overlay.apply(this.viewport.engine.settings);
        this.select({ kind: 'element', id: elements.at(-1).id });
        setStatus(ui, elements.length > 1 ? t('{count} éléments dispersés.', { count: elements.length }) : t('{count} élément dispersé.', { count: elements.length }));
      }
    });
  },

  // Alignement : copies de l’élément choisi en rangée, en allée ou en cercle, annulables d’un seul Ctrl+Z.
  align() {
    const source = this.selection?.kind === 'element' && this.doc.elements.find(element => element.id === this.selection.id);
    if (!source) { setStatus(ui, t('Choisissez d’abord l’élément à répéter.'), 'error'); return; }
    openAlignDialog(ui, {
      source: clone(source), label: source.name || ELEMENT_TYPES[source.type].label,
      onApply: copies => {
        if (!copies.length) return;
        const pool = [...this.doc.elements], taken = pool.map(item => item.id);
        for (const element of copies) {
          element.id = uniqueId(source.id, taken); taken.push(element.id);
          element.name = nextElementName(element.type, pool); pool.push(element);
        }
        this.mutate(doc => { doc.elements.push(...copies); }, 'element');
        for (const element of this.doc.elements.slice(-copies.length)) this.viewport.overlay.setElement(element);
        this.viewport.overlay.apply(this.viewport.engine.settings);
        setStatus(ui, t('{count} copies alignées.', { count: copies.length }));
      }
    });
  },

  // Guirlande dessinée dans la vue : un seul pas d'historique, et elle devient la sélection.
  addGarland(element) {
    element.name = nextElementName(element.type, this.doc.elements);
    if (!this.mutate(doc => { doc.elements.push(element); }, 'element')) return;
    this.viewport.overlay.setElement(this.doc.elements.at(-1));
    this.viewport.overlay.apply(this.viewport.engine.settings);
    this.select({ kind: 'element', id: element.id });
  },

  addElement(type, extra = {}) {
    const spec = ELEMENT_TYPES[type];
    const id = uniqueId(extra.name || spec.label, this.doc.elements.map(item => item.id));
    // Nom lisible (« Sapin 3 ») si l'élément n'en a pas encore : l'identifiant technique reste inchangé.
    const element = { id, type, name: extra.name || nextElementName(type, this.doc.elements), position: this.viewport.dropPoint(), rotation: [0, 0, 0], scale: [1, 1, 1], params: { ...spec.defaults, ...structuredClone(extra.params ?? {}) } };
    if (type === 'light') element.position[1] += 1.6;
    if (extra.model) element.model = extra.model;
    if (!this.mutate(doc => { doc.elements.push(element); }, 'element')) return;
    const holder = this.viewport.overlay.setElement(this.doc.elements.at(-1));
    this.viewport.overlay.apply(this.viewport.engine.settings);
    // Suspensions, couronnes… : remontées pour ne pas apparaître sous le sol (dans la même action d'annulation).
    const lift = type === 'light' || extra.model ? 0 : liftFor(holder, element.position[1]);
    if (lift) {
      const added_ = this.doc.elements.find(item => item.id === id);
      added_.position = [added_.position[0], Math.round((added_.position[1] + lift) * 100) / 100, added_.position[2]];
      this.viewport.overlay.setElement(added_);
    }
    this.select({ kind: 'element', id });
    // Accord : « Bougie ajoutée », « Sapin décoré ajouté ».
    setStatus(ui, `${t('{label} {added}.', { label: spec.label, added: added(type) })}${spec.category === 'outdoor' ? ` ${t('Déplacez-le sur la neige (G), orientez-le (R).')}` : ''}`);
  },

  // Modèle du catalogue donné à un élément existant : sa place, son nom et ses autres réglages restent.
  applyModel(id, params) {
    this.updateElement(id, item => { Object.assign(item.params, structuredClone(params)); }, 'element');
  },

  updateElement(id, change, kind) {
    this.mutate(doc => { const item = doc.elements.find(element => element.id === id); if (item) change(item); }, kind === 'list' ? 'meta' : kind);
    const element = this.doc.elements.find(item => item.id === id);
    if (element) {
      this.viewport.overlay.setElement(element);
      if (kind === 'element') { this.viewport.overlay.apply(this.viewport.engine.settings); this.viewport.engine.renderer.shadowMap.needsUpdate = true; }
      this.viewport.select({ ...this.selection });
    }
  },
  // Aperçu immédiat d'un paramètre pendant un glissement (sans entrée d'historique).
  previewParam(id, key, value) {
    this.schedulePreview(`param:${id}:${key}`, () => this.applyPreviewParam(id, key, value));
  },
  // Un curseur émet bien plus d'événements qu'il n'y a d'images : une seule application par image.
  schedulePreview(key, apply) {
    if (!this.pendingPreview) {
      this.pendingPreview = new Map();
      requestAnimationFrame(() => {
        const pending = this.pendingPreview;
        this.pendingPreview = null;
        for (const run of pending.values()) run();
        this.studio.redraw();
      });
    }
    this.pendingPreview.set(key, apply);
  },
  applyPreviewParam(id, key, value) {
    const element = this.doc.elements.find(item => item.id === id);
    if (!element || ['model', 'bulbs', 'height', 'shape', 'style'].includes(key)) return;
    this.viewport.overlay.setElement({ ...element, params: { ...element.params, [key]: value } });
    this.viewport.overlay.apply(this.viewport.engine.settings);
    this.viewport.select({ ...this.selection });
  },
  previewSetting(key, value) {
    this.schedulePreview(`setting:${key}`, () => this.viewport.engine.apply({ ...this.viewport.engine.requested, [key]: value }));
  },

  // Sapin de base modifié pour la première fois : il devient un élément « conifer » à la même place,
  // et l'instance d'origine est retirée (hiddenBase). Fait dans l'entrée d'historique du glissement.
  convertTree(item) {
    if (this.converted) return;
    const id = uniqueId('conifer', this.doc.elements.map(e => e.id));
    const element = coniferElementFromInstance(item.matrix, { id, model: item.species.slice('conifer:'.length) });
    element.name = nextElementName('conifer', this.doc.elements);
    this.doc.elements.push(element);
    this.doc.hiddenBase = addHidden(this.doc.hiddenBase ?? [], item);
    this.doc = clone(validateSceneData(this.doc));
    this.converted = { id, key: baseTreeKey(item) };
    this.viewport.setBaseTreeHidden(item, true);
    this.viewport.overlay.setElement(this.doc.elements.at(-1));
    this.viewport.overlay.apply(this.viewport.engine.settings);
  },

  // La poignée déplace l'objet : on recopie sa transformation dans le document.
  syncTransform(selection, group = [selection]) {
    for (const item of group?.length ? group : [selection]) this.syncOne(item);
    this.updateTransformInputs();
    ui.dirty.hidden = false; ui.save.classList.add('dirty');
  },
  syncOne(selection) {
    const object = selection?.object;
    if (!object) return;
    const round = v => Math.round(v * 1000) / 1000;
    const transform = {
      position: object.position.toArray().map(round),
      rotation: [object.rotation.x, object.rotation.y, object.rotation.z].map(r => round(r * 180 / Math.PI)),
      scale: object.scale.toArray().map(round)
    };
    if (selection.kind === 'tree') {
      // Sapin converti en cours de glissement : son élément suit le proxy.
      const element = this.converted?.key === baseTreeKey(selection) ? this.doc.elements.find(item => item.id === this.converted.id) : null;
      if (element) { Object.assign(element, transform); this.viewport.overlay.setElement(element); }
      return;
    }
    if (selection.kind === 'element') Object.assign(this.doc.elements.find(item => item.id === selection.id) ?? {}, transform);
    else {
      const override = this.doc.overrides.find(item => item.target === selection.name);
      if (override) Object.assign(override, transform); else this.doc.overrides.push({ target: selection.name, ...transform });
    }
  },
  updateTransformInputs() {
    const sel = this.selection, object = this.viewport.selection?.object;
    if (!sel || !object || !this.transformInputs) return;
    const [position, rotation, scale] = this.transformInputs;
    position.update(object.position.toArray());
    rotation.update([object.rotation.x, object.rotation.y, object.rotation.z].map(r => r * 180 / Math.PI));
    scale.update(object.scale.toArray());
  },

  toggleBase(name) {
    this.mutate(doc => { doc.remove = doc.remove.includes(name) ? doc.remove.filter(item => item !== name) : [...doc.remove, name]; }, 'base');
  },
  overrideBase(name, transform) {
    this.mutate(doc => {
      const override = doc.overrides.find(item => item.target === name);
      if (override) Object.assign(override, transform); else doc.overrides.push({ target: name, ...transform });
    }, 'base');
  },
  resetBase(name) { this.mutate(doc => { doc.overrides = doc.overrides.filter(item => item.target !== name); }, 'base'); },

  // Ctrl+D : duplique les éléments sélectionnés (les objets de la scène ne se dupliquent pas).
  duplicate() {
    const sources = this.selectedItems.filter(item => item.kind === 'element').map(item => this.doc.elements.find(element => element.id === item.id)).filter(Boolean);
    if (!sources.length) {
      if (this.selection) setStatus(ui, t('Les objets de la scène ne peuvent pas être dupliqués : ajoutez un élément depuis la bibliothèque.'), 'error');
      return;
    }
    const taken = this.doc.elements.map(item => item.id), named = [...this.doc.elements], copies = sources.map(source => {
      const copy = clone(source);
      copy.id = uniqueId(source.id, taken); taken.push(copy.id);
      if (isAutoName(source)) copy.name = nextElementName(source.type, named);
      named.push(copy);
      copy.position = [source.position[0] + .4, source.position[1], source.position[2] + .4];
      return copy;
    });
    this.mutate(doc => { doc.elements.push(...copies); }, 'element');
    for (const copy of copies) this.viewport.overlay.setElement(this.doc.elements.find(item => item.id === copy.id));
    this.viewport.overlay.apply(this.viewport.engine.settings);
    const items = copies.map(copy => ({ kind: 'element', id: copy.id }));
    this.select(items.at(-1), items.slice(0, -1));
    setStatus(ui, copies.length > 1 ? t('{count} éléments dupliqués.', { count: copies.length }) : t('Élément « {id} » dupliqué.', { id: copies[0].id }));
  },
  // Suppr : supprime les éléments ; masque les objets de la scène (restaurables par l'œil).
  deleteSelection() {
    const items = this.selectedItems;
    if (!items.length) return;
    const ids = new Set(items.filter(item => item.kind === 'element').map(item => item.id));
    const targets = items.filter(item => item.kind === 'base').map(item => item.name);
    const trees = items.filter(item => item.kind === 'tree');
    this.selection = null; this.extras = [];
    this.viewport.select(null);
    ids.forEach(id => this.viewport.overlay.removeElement(id));
    if (ids.size) this.viewport.engine.renderer.shadowMap.needsUpdate = true; // sinon l'ombre de l'élément supprimé reste
    trees.forEach(item => this.viewport.setBaseTreeHidden(item, true));
    this.mutate(doc => {
      doc.elements = doc.elements.filter(item => !ids.has(item.id));
      doc.remove = [...new Set([...doc.remove, ...targets])];
      doc.hiddenBase = trees.reduce((list, item) => addHidden(list, item), doc.hiddenBase ?? []);
    }, targets.length || trees.length ? 'base' : 'element');
    const parts = [];
    if (trees.length) parts.push(trees.length > 1 ? t('{count} sapins de base supprimés', { count: trees.length }) : t('Sapin de base supprimé (il reste rétablissable en annulant)'));
    if (ids.size) parts.push(ids.size > 1 ? t('{count} éléments supprimés', { count: ids.size }) : t('Élément « {id} » supprimé', { id: [...ids][0] }));
    if (targets.length) parts.push(targets.length > 1 ? t('{count} objets de la scène masqués', { count: targets.length }) : t('Objet « {id} » masqué (œil de la hiérarchie pour le rétablir)', { id: targets[0] }));
    setStatus(ui, `${parts.join(' ; ')}.`);
  },
  // H : masque ou affiche la sélection (éléments comme objets de la scène), sans la supprimer.
  toggleHidden() {
    const items = this.selectedItems;
    if (!items.length) return;
    const treeHidden = item => (this.doc.hiddenBase ?? []).some(entry => baseTreeKey(entry) === baseTreeKey(item));
    const hide = items.some(item => item.kind === 'element' ? !this.doc.elements.find(e => e.id === item.id)?.hidden
      : item.kind === 'tree' ? !treeHidden(item) : !this.doc.remove.includes(item.name));
    this.mutate(doc => {
      for (const item of items) {
        if (item.kind === 'element') { const element = doc.elements.find(e => e.id === item.id); if (element) element.hidden = hide || undefined; }
        else if (item.kind === 'tree') doc.hiddenBase = hide ? addHidden(doc.hiddenBase ?? [], item) : removeHidden(doc.hiddenBase ?? [], item);
        else doc.remove = hide ? [...new Set([...doc.remove, item.name])] : doc.remove.filter(name => name !== item.name);
      }
    }, 'base');
    for (const item of items) if (item.kind === 'element') this.viewport.overlay.setElement(this.doc.elements.find(e => e.id === item.id));
    for (const item of items) if (item.kind === 'tree') this.viewport.setBaseTreeHidden(item, hide);
    setStatus(ui, hide ? t('Sélection masquée (H pour l’afficher).') : t('Sélection affichée.'));
  },
  toggleElementHidden(id) {
    this.mutate(doc => { const element = doc.elements.find(e => e.id === id); if (element) element.hidden = !element.hidden || undefined; }, 'meta');
    const element = this.doc.elements.find(e => e.id === id);
    if (element) this.viewport.overlay.setElement(element);
  },

  restore(snapshot) {
    if (snapshot === null) return;
    const before = new Set(this.doc.elements.map(item => item.id));
    const hiddenBefore = json(this.doc.hiddenBase ?? []);
    this.doc = JSON.parse(snapshot);
    // Sapins de base retirés ou rétablis : la forêt se reconstruit (ses instances dépendent des données).
    if (json(this.doc.hiddenBase ?? []) !== hiddenBefore) this.viewport.apply(this.settingsFor(this.doc), this.doc, { rebuild: true });
    const exists = item => item.kind !== 'element' || this.doc.elements.some(element => element.id === item.id);
    this.extras = this.extras.filter(exists);
    if (this.selection && !exists(this.selection)) { this.selection = this.extras.pop() ?? null; }
    // Annuler une suppression : l'élément qui revient est resélectionné.
    const back = this.doc.elements.filter(item => !before.has(item.id));
    if (!this.selection && back.length === 1) this.selection = { kind: 'element', id: back[0].id };
    this.refreshView('all');
  },
  // Pendant l'affichage de l'avant ou le mode curseur, la scène est en lecture seule.
  frozen() {
    if (!isReadOnly(this.compare, this.split) && !this.splitBusy) return false;
    setStatus(ui, t(isSplitOn(this.split) ? 'Comparaison en deux moitiés : quittez-la pour modifier la scène.' : 'Relâchez B (ou le bouton Avant / après) pour modifier la scène.'), 'error');
    return true;
  },
  undo() { if (!this.frozen()) this.restore(this.history.undo(json(this.doc))); },
  redo() { if (!this.frozen()) this.restore(this.history.redo(json(this.doc))); },

  // Un seul enregistrement à la fois (Ctrl+S répété, précalcul et partage l'attendent).
  save() {
    this.saving ??= this.writeScene().finally(() => { this.saving = null; });
    return this.saving;
  },
  async writeScene() {
    try {
      const sent = json(this.doc), id = this.doc.id;
      const saved = await api.saveScene(this.doc);
      clearTimeout(recoveryTimer); clearRecovery(id);
      if (this.doc.id !== id) return true;
      // Modifications faites pendant l'envoi : elles restent à enregistrer, sans être écrasées.
      const unchanged = json(this.doc) === sent;
      if (unchanged) this.doc = clone(saved);
      this.saved = json(saved);
      if (!unchanged) this.scheduleRecovery();
      if (!isBaseId(this.doc.id) && !this.custom.some(item => item.id === this.doc.id)) await this.refreshSceneList();
      this.refreshChrome();
      setStatus(ui, t('Enregistré dans content/scenes/{id}.json', { id: this.doc.id }), 'success');
      return true;
    } catch (error) {
      setStatus(ui, `${error.message}${error.details ? ` — ${error.details.join(' ; ')}` : ''}`, 'error');
      return false;
    }
  },

  // Import groupé : envois un par un, puis modèles posés côte à côte (une seule entrée d'historique)
  // et tous sélectionnés. Un fichier refusé n'interrompt pas les autres.
  async importModels(files) {
    const list = [...files], models = [], errors = [];
    if (!list.length) return;
    for (const [index, file] of list.entries()) {
      setStatus(ui, `${t('Import de {name}…', { name: file.name })}${list.length > 1 ? ` (${index + 1}/${list.length})` : ''}`);
      try { models.push(await api.uploadModel(file)); }
      catch (error) { errors.push(`${file.name} : ${error.message}`); }
    }
    try {
      if (models.length) {
        this.models = await api.listModels();
        renderLibrary(this, ui.library);
        this.placeModels(models);
      }
    } catch (error) { errors.push(error.message); }
    if (errors.length) setStatus(ui, errors.join(' ; '), 'error');
    else setStatus(ui, models.length > 1 ? t('{count} modèles importés dans content/models/.', { count: models.length })
      : t('Modèle {name} importé dans content/models/.', { name: models[0].name }), 'success');
  },

  // Grille centrée sur le point de pose, alignée sur l'écran (1,2 m entre deux modèles).
  placeModels(models) {
    if (this.frozen()) return;
    const origin = this.viewport.dropPoint(), [x, , z] = this.viewport.camera.matrixWorld.elements;
    const length = Math.hypot(x, z) || 1, right = [x / length, z / length];
    const columns = Math.ceil(Math.sqrt(models.length)), rows = Math.ceil(models.length / columns);
    const ids = this.doc.elements.map(item => item.id);
    const elements = models.map((model, index) => {
      const dx = (index % columns - (columns - 1) / 2) * 1.2, dz = (Math.floor(index / columns) - (rows - 1) / 2) * 1.2;
      const name = model.name.replace(/\.(glb|gltf)$/i, ''), id = uniqueId(name, ids);
      ids.push(id);
      const position = [origin[0] + right[0] * dx - right[1] * dz, origin[1], origin[2] + right[1] * dx + right[0] * dz];
      return { id, type: 'model', name, model: model.path, position: position.map(v => Math.round(v * 100) / 100),
        rotation: [0, 0, 0], scale: [1, 1, 1], params: { ...ELEMENT_TYPES.model.defaults } };
    });
    this.mutate(doc => { doc.elements.push(...elements); }, 'element');
    for (const element of this.doc.elements.slice(-elements.length)) this.viewport.overlay.setElement(element);
    this.viewport.overlay.apply(this.viewport.engine.settings);
    const selection = ids.slice(-elements.length).map(id => ({ kind: 'element', id }));
    this.select(selection.at(-1), selection.slice(0, -1));
  },

  async refreshSceneList() {
    this.custom = (await api.listScenes()).filter(item => !item.overlay && !item.error);
    const groups = new Map();
    for (const entry of [...BASE_ENTRIES, ...this.custom.map(item => ({ id: item.id, label: item.label?.fr || item.id, group: 'Fonds personnalisés' }))]) {
      if (!groups.has(entry.group)) groups.set(entry.group, el('optgroup', { label: t(entry.group) }));
      groups.get(entry.group).append(el('option', { value: entry.id, textContent: entry.label }));
    }
    ui.sceneSelect.replaceChildren(...groups.values());
    if (this.doc) ui.sceneSelect.value = this.doc.id;
  },

  async newScene() {
    const result = await openDialog(ui, {
      title: t('Nouveau fond'), confirm: t('Créer le fond'),
      fields: [
        { name: 'label', label: t('Nom affiché'), value: t('Mon fond d’hiver') },
        { name: 'id', label: t('Identifiant (fichier)'), value: '', placeholder: 'mon-fond-d-hiver', pattern: '[a-z0-9-]+' },
        { name: 'base', label: t('Point de départ'), options: NEW_SCENE_BASES.map(base => [base, BASE_LABELS[base]]), value: 'empty' }
      ]
    });
    if (!result) return;
    const taken = [...BASE_ENTRIES.map(item => item.id), ...this.custom.map(item => item.id), 'photo', 'empty'];
    const id = result.id ? result.id.trim() : uniqueId(result.label, taken);
    try {
      if (taken.includes(id)) throw new Error(t('L’identifiant « {id} » est déjà utilisé.', { id }));
      const data = createSceneData({ id, base: result.base, label: result.label.trim() || id });
      await api.createScene(data);
      await this.refreshSceneList();
      this.saved = json(this.doc);
      await this.loadScene(id);
      setStatus(ui, t('Fond « {name} » créé et ajouté au catalogue de précalcul.', { name: data.label.fr }), 'success');
    } catch (error) { setStatus(ui, error.message, 'error'); }
  },

  // Scène reconstruite d'après une photo : scene.json devient un fond ordinaire, modifiable élément par élément.
  async importReconstruction(files) {
    if (!files.length) return;
    try {
      const taken = [...BASE_ENTRIES.map(item => item.id), ...this.custom.map(item => item.id)];
      const data = await importScene(files, { taken, upload: file => api.uploadModel(file) });
      await api.createScene(data);
      this.models = await api.listModels();
      renderLibrary(this, ui.library);
      await this.refreshSceneList();
      this.saved = json(this.doc);
      await this.loadScene(data.id);
      setStatus(ui, t('Scène « {name} » importée : {count} éléments.', { name: data.label.fr ?? data.id, count: data.elements.length }), 'success');
    } catch (error) { setStatus(ui, error.message, 'error'); }
  },

  async confirmDeleteScene() {
    const ok = await openDialog(ui, { title: t('Supprimer ce fond ?'), text: t('content/scenes/{id}.json et sa variante de précalcul seront supprimés.', { id: this.doc.id }), confirm: t('Supprimer'), danger: true });
    if (!ok) return;
    await api.deleteScene(this.doc.id);
    this.saved = json(this.doc);
    await this.refreshSceneList();
    await this.loadScene('fireplace');
  },

  async share() {
    if (!this.doc) return;
    await openShareDialog(ui, { api, getScene: () => this.doc, beforeShare: async () => !this.dirty || this.save() });
  },
  async bake() {
    bakePanel ??= mountBakePanel(ui.root, { api, getSceneId: () => this.doc?.id, beforeBake: async () => !this.dirty || this.save(),
      onCameraView: on => (on ? this.viewport.viewFromSceneCamera() : this.viewport.restoreView()) });
    bakePanel.toggle('scene');
  },

  // Export JSON (niveau Expert) : télécharge le document de la scène tel qu'il sera enregistré.
  exportJson() {
    const url = URL.createObjectURL(new Blob([`${JSON.stringify(this.doc, null, 2)}\n`], { type: 'application/json' }));
    const link = el('a', { href: url, download: `${this.doc.id}.json` });
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus(ui, `JSON exporté : ${this.doc.id}.json`);
  },

  setTab(tab) {
    this.tab = tab;
    ui.root.classList.toggle('trees-mode', tab === 'trees');
    ui.trees.hidden = tab !== 'trees';
    ui.tabs.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.tab === tab)));
    this.trace?.setActive(tab === 'trace');
    this.studio?.applyPaused(tab !== 'trees'); // une seule scène 3D rendue à la fois
    if (tab === 'trees') this.setModelKind(this.modelKind ?? 'trees');
    else {
      this.workshop?.setActive(false);
      if (this.modelsStale) this.rebuildScene();
    }
  },

  // Un modèle (sapin ou décor) a été créé, enregistré, renommé ou supprimé : les tables de
  // modèles sont remplacées en place, puis la scène est reconstruite (tout de suite si elle
  // est affichée, sinon au retour sur l'onglet Scène). Le document non enregistré est conservé.
  async modelsChanged(event) {
    try {
      if (event.family) setCustomComponents(event.catalog ?? await api.listComponents());
      else {
        setCustomTrees(event.list ?? await api.listTrees());
        interiorModels.splice(0, interiorModels.length, ...TREE_MODELS.filter(model => model.interior));
      }
    } catch (error) { setStatus(ui, t('Mise à jour des modèles impossible : {message}', { message: error.message }), 'error'); return; }
    this.modelsStale = true;
    if (this.tab !== 'trees') this.rebuildScene();
  },
  rebuildScene() {
    this.modelsStale = false;
    if (!this.viewport || !this.doc) return;
    this.viewport.apply(this.settingsFor(this.doc), this.doc, { rebuild: true });
    renderHierarchy(this, ui.hierarchy);
    renderInspector(this, ui.inspector);
  },

  // Atelier des modèles : sapins (content/trees) ou une famille du décor (content/components), choisis dans la liste de gauche.
  async setModelKind(kind) {
    const notify = event => {
      if (event.kind === 'model') { this.objectChanged(event); return; }
      if (!['create', 'save', 'rename', 'delete', 'restore'].includes(event.type)) return;
      const what = event.family ? `${event.family}/${event.id}` : event.id;
      setStatus(ui, t('Modèle « {what} » : {action}, disponible dans les scènes.', { what, action: t({ create: 'créé', save: 'enregistré', rename: 'renommé', delete: 'supprimé', restore: 'rétabli' }[event.type]) }), 'success');
      this.modelsChanged(event);
    };
    if (!this.workshop) { ui.trees.classList.add('ed-workshop'); this.workshop = createWorkshop(ui.trees, { api, onChange: notify }); }
    await this.workshop.show(kind);
    this.modelKind = this.workshop.activeId;
    this.trees = this.workshop.trees; this.components = this.workshop.components;
  },
  get activeModels() { return this.tab !== 'trees' ? null : this.workshop?.current ?? null; },

  // Atelier 3D et bibliothèques : la liste des modèles est relue ; « place » pose l'objet dans la scène.
  async objectChanged(event) {
    try {
      this.models = await api.listModels();
      renderLibrary(this, ui.library);
    } catch (error) { setStatus(ui, error.message, 'error'); return; }
    this.modelsStale = true;
    if (event.type === 'place') { this.setTab('scene'); this.placeModels([event.model]); }
    else if (this.tab !== 'trees') this.rebuildScene();
  },

  // Avant / après : tant que B (ou le bouton) est maintenu, la vue montre l'état enregistré.
  // Le document courant n'est pas modifié ; seule la scène affichée est reconstruite.
  setCompare(held) {
    const before = this.compare, after = setHeld(before, held);
    if (after === before) return;
    if (held && (this.tab === 'trees' || !this.saved || !this.viewport || !this.doc || isSplitOn(this.split) || this.splitBusy)) return;
    this.compare = after;
    const showing = isShowingBefore(after);
    // La sélection est mémorisée avant l'avant, puis reprise au relâchement (si l'élément existe encore).
    if (showing) this.keptSelection = this.selection ? { ...this.selection } : null;
    if (this.viewport && this.doc) {
      const shown = sceneToShow(after, { saved: JSON.parse(this.saved), current: this.doc });
      this.viewport.apply(this.settingsFor(shown), shown, { rebuild: needsRebuild(this.doc, shown) });
      if (!showing) this.restoreSelection(shown);
    }
    ui.compare.setAttribute('aria-pressed', String(showing));
    ui.root.classList.toggle('comparing', showing);
    setStatus(ui, t(showing ? 'Avant : état enregistré. Relâchez B pour revenir.' : 'Après : scène modifiée.'));
  },
  // Resélectionne l'élément mémorisé avant l'avant ; sans effet s'il a disparu de la scène affichée.
  restoreSelection(doc) {
    const kept = this.keptSelection;
    this.keptSelection = null;
    if (kept?.kind === 'element' && doc.elements.some(element => element.id === kept.id)) this.select(kept);
  },

  // Mode curseur (lecture seule) : l'avant est capturé une fois, puis la vue courante reste en direct à droite.
  async setSplit(on) {
    if (this.splitBusy || isSplitOn(this.split) === !!on) return;
    if (!on) { this.split = setSplitOn(this.split, false); this.refreshSplit(); return; }
    if (this.tab === 'trees' || !this.saved || !this.viewport || !this.doc || isShowingBefore(this.compare)) return;
    this.splitBusy = true;
    let image = null;
    this.keptSelection = this.selection ? { ...this.selection } : null;
    try {
      const saved = JSON.parse(this.saved);
      this.viewport.apply(this.settingsFor(saved), saved, { rebuild: needsRebuild(this.doc, saved) });
      image = await this.viewport.engine.captureStill(.92);
    } catch { image = null; }
    // La vue courante revient dans tous les cas (la capture ne doit pas rester à l'écran).
    this.viewport.apply(this.settingsFor(this.doc), this.doc, { rebuild: needsRebuild(this.doc, JSON.parse(this.saved)) });
    this.restoreSelection(this.doc);
    this.splitBusy = false;
    if (!image) { setStatus(ui, t('Aperçu de l’avant indisponible : la scène n’est pas encore prête.'), 'error'); return; }
    this.splitView.img.src = image;
    this.split = setSplitOn(this.split, true);
    this.refreshSplit();
  },
  setSplitCursor(value) {
    const next = setCursor(this.split, value);
    if (next === this.split) return;
    this.split = next;
    this.applySplitCursor();
  },
  refreshSplit() {
    const on = isSplitOn(this.split);
    ui.root.classList.toggle('splitting', on);
    ui.root.classList.toggle('comparing', on);
    ui.split.setAttribute('aria-pressed', String(on));
    this.splitView.box.hidden = !on;
    this.applySplitCursor();
    setStatus(ui, t(on ? 'Avant à gauche, après à droite. Glissez la ligne (lecture seule).' : 'Comparaison en deux moitiés désactivée.'));
  },
  applySplitCursor() {
    const { cursor } = this.split, view = this.splitView;
    view.img.style.clipPath = splitClip(cursor);
    view.line.style.left = `${cursor * 100}%`;
    view.handle.setAttribute('aria-valuenow', String(Math.round(cursor * 100)));
  },

  setPreview(on) {
    ui.root.classList.toggle('previewing', on);
    this.viewport.setHelpersVisible(!on);
    this.viewport.setFreeCamera(!on);
    this.studio.refreshHelpers();
    setStatus(ui, on ? t('Aperçu depuis la caméra du précalcul.') : t('Vue libre : clic pour sélectionner, glisser pour tourner.'));
  }
};

window.__editor = ed;
ui.bind(ed);
// Avant les raccourcis ci-dessous : la palette et les préférences doivent les précéder.
ed.studio = mountStudio(ui, ed);

// Niveau d'affichage : le CSS masque les contrôles de niveau supérieur (data-level) selon data-mode.
const editorMode = readEditorMode(localStorage);
function applyEditorMode(mode) {
  ui.root.dataset.mode = mode;
  ui.modeButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.editorMode === mode)));
  ui.modeHelp.textContent = t(EDITOR_MODE_HELP[mode]);
  if (mode === 'simple' && ed.tab === 'trees') ed.setTab('scene');
}
ui.modeButtons.forEach(button => button.addEventListener('click', () => {
  const mode = normalizeEditorMode(button.dataset.editorMode);
  writeEditorMode(localStorage, mode);
  applyEditorMode(mode);
}));
ui.exportJson.addEventListener('click', () => ed.exportJson());
ui.moreModels.addEventListener('click', () => {
  ui.modeButtons.find(button => button.dataset.editorMode === 'advanced')?.click();
  ed.setTab('trees');
});
applyEditorMode(editorMode);
// Raccourcis de gestion des éléments (en plus de ceux de shell.js, écoutés avant eux) :
ed.garland = createGarlandTool(ed, { say: (text, level) => setStatus(ui, text, level) });
// G / R / S : déplacer, tourner, mettre à l'échelle (comme Blender ; W et E restent valables),
// H : masquer ou afficher la sélection, Ctrl+A : sélectionner tous les éléments ajoutés.
function setGizmoMode(mode) {
  ed.viewport.setMode(mode);
  ui.modes.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
}
window.addEventListener('keydown', event => {
  if (ed.garland.active || ed.tab === 'trees' || /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName) || document.querySelector('dialog[open]')) return;
  const mod = event.ctrlKey || event.metaKey, key = event.key.toLowerCase();
  const handled = () => { event.preventDefault(); event.stopImmediatePropagation(); };
  if (mod && key === 'a') { handled(); const items = ed.doc.elements.map(element => ({ kind: 'element', id: element.id })); ed.select(items.at(-1) ?? null, items.slice(0, -1)); return; }
  if (mod || event.altKey) return;
  if (key === 'g') { handled(); setGizmoMode('translate'); }
  else if (key === 'r') { handled(); setGizmoMode('rotate'); }
  else if (key === 's') { handled(); setGizmoMode('scale'); }
  else if (key === 'h') { handled(); ed.toggleHidden(); }
}, { capture: true });
// Avant / après : B maintenu ou bouton maintenu affichent l'état enregistré ; relâcher revient à l'après.
window.addEventListener('keydown', event => {
  if (event.key.toLowerCase() !== 'b' || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName) || document.querySelector('dialog[open]')) return;
  event.preventDefault(); ed.setCompare(true);
});
window.addEventListener('keyup', event => { if (event.key.toLowerCase() === 'b') ed.setCompare(false); });
window.addEventListener('blur', () => ed.setCompare(false));
ui.compare.addEventListener('pointerdown', event => { event.preventDefault(); ed.setCompare(true); });
for (const type of ['pointerup', 'pointerleave', 'pointercancel']) ui.compare.addEventListener(type, () => ed.setCompare(false));
// Mode curseur : image de l'avant clipée à gauche de la ligne ; la vue en direct reste à droite.
{
  const img = el('img', { className: 'ed-cursor-before', alt: '' });
  const handle = el('span', { className: 'ed-cursor-handle', tabIndex: 0, role: 'slider', title: t('Glisser pour comparer') });
  handle.setAttribute('aria-label', t('Position de la ligne de comparaison'));
  handle.setAttribute('aria-valuemin', '0'); handle.setAttribute('aria-valuemax', '100');
  const line = el('div', { className: 'ed-cursor-line' }, handle);
  const box = el('div', { className: 'ed-cursor', hidden: true }, img, el('span', { className: 'ed-cursor-tag left' }, t('Enregistré')), el('span', { className: 'ed-cursor-tag right' }, t('Actuel')), line);
  ui.canvas.parentElement.append(box);
  ed.splitView = { box, img, line, handle };
  const moveTo = event => { const rect = box.getBoundingClientRect(); ed.setSplitCursor(cursorFromPointer(event.clientX, rect.left, rect.width)); };
  let dragging = false;
  box.addEventListener('pointerdown', event => {
    if (!isSplitOn(ed.split)) return;
    event.preventDefault(); dragging = true; box.setPointerCapture(event.pointerId); moveTo(event);
  });
  box.addEventListener('pointermove', event => { if (dragging) moveTo(event); });
  for (const type of ['pointerup', 'pointercancel']) box.addEventListener(type, () => { dragging = false; });
  handle.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault(); ed.setSplitCursor(ed.split.cursor + (event.key === 'ArrowLeft' ? -.02 : .02));
  });
  ui.split.addEventListener('click', () => ed.setSplit(!isSplitOn(ed.split)));
}
ui.modes.forEach((button, i) => { button.title = `${t(['Déplacer', 'Tourner', 'Mettre à l’échelle'][i])} (${'GRS'[i]})`; });
ui.help.textContent = t('Clic : sélectionner · Maj+clic : sélection multiple · Alt+clic : pièce exacte · G/R/S : déplacer/tourner/échelle · H : masquer · Suppr : supprimer · Ctrl+D : dupliquer · F : cadrer · Échap : désélectionner');
// Dans l'application : créations installées et atelier connus avant d'ouvrir une scène.
if (isNative()) { await loadInstalledLibrary(); adaptEditor(ed, ui); }
await ed.refreshSceneList();
try { ed.models = await api.listModels(); } catch { ed.models = []; }
// Paramètres lus avant le chargement : loadScene réécrit l'URL (?scene=…).
const params = new URLSearchParams(location.search), requested = params.get('scene'), requestedTab = params.get('tab');
// Fermeture ou plantage : écrit la sauvegarde de secours sans attendre l'anti-rebond.
window.addEventListener('beforeunload', event => {
  if (!ed.dirty) return;
  clearTimeout(recoveryTimer);
  writeRecovery(ed.doc);
  event.preventDefault();
  event.returnValue = '';
});

await ed.loadScene(requested && /^[a-z0-9-]+$/.test(requested) ? requested : 'fireplace');
if (['modeles', 'trees'].includes(requestedTab) && editorMode !== 'simple') ed.setTab('trees');
// Assistant IA : monté une fois la scène chargée (tools/ai/, docs/assistant-ia.md).
ed.catalog = mountModelCatalog(ed, ui);
if (!isNative()) { mountAiPanel(ed, ui); mountAssetBrowser(ed, ui); ed.trace = mountTracePanel(ed, ui); }
else ui.tabs[2].hidden = true;
if (requestedTab === 'trace' && ed.trace) ed.setTab('trace');
