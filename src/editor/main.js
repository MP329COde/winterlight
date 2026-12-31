// Éditeur visuel des scènes Winterlight (développement : npm run editor).
import { keepOnExit, readHistory } from './history-keep.js';
import '../compat.js';
import './editor.css';
import { createGarlandTool } from './garland-tool.js';
import { createPathTool } from './fence-tool.js';
import * as THREE from 'three';
import { followHouses } from '../house/follow.js';
import { LIMITS, ROOF_TYPES } from '../house/plan.js';
import { furnish } from '../house/interior-plan.js';
import { lifeFactor, lifesize } from '../house/lifesize.js';
import { ELEMENT_TYPES, BASE_LABELS, createSceneData, isBaseId, uniqueId, validateSceneData } from '../scene-data.js';
import { registerScene } from '../scene-registry.js';
import { importScene } from './import-scene.js';
import { isTextEntry, takesLetters } from './typing.js';
import { describeChange } from './describe-change.js';
import { createDiskVersionStore, createVersionStore } from './versions.js';
import { openHistoryPanel } from './history-panel.js';
import { addHidden, baseTreeKey, coniferElementFromInstance, removeHidden } from '../base-trees.js';
import { profiles, validateSettings, defaults, loadSettings } from '../settings.js';
import { t, ensureLanguage, resolveLanguage, setLanguage, language } from '../i18n.js';
import { referenceScenes } from '../reference-scenes.js';
import { api } from './api.js';
import { isNative } from '../studio/native.js';
import { loadInstalledLibrary } from '../library-runtime.js';
import { adaptEditor } from '../studio/editor-native.js';
import { History } from './state.js';
import { createCompareState, setHeld, isShowingBefore, sceneToShow, createSplitState, isSplitOn, setSplitOn, setCursor, cursorFromPointer, splitClip, isReadOnly } from './compare.js';
import { Viewport } from './viewport.js';
import { warmTextures, rememberTextures } from './texture-warm.js';
import { liftFor } from '../resting.js';
import { el, VALUE_LABELS } from './fields.js';
import { openScatterDialog } from './scatter.js';
import { openAlignDialog } from './align.js';
import { interiorModels } from '../settings.js';
import { TREE_MODELS, setCustomTrees } from '../tree-models.js';
import { setCustomComponents } from '../decor-models.js';
import { renderHierarchy, renderInspector, renderLibrary, nextElementName, isAutoName, displayName, objectLabel } from './panels.js';
import { buildShell, setStatus, openDialog } from './shell.js';
import { mountBakePanel } from './bake-panel.js';
import { mountAiPanel } from './ai-panel.js';
import { watchScene } from './sync.js';
import { editInBlender } from './blender.js';
import { startHanging } from './hang.js';
import { openTreeDecorator } from './tree-decorate.js';
import { resolveDesign } from '../tree-design.js';
import { startSculpting } from './sculpt.js';
import { insertScale } from '../real-scale.js';
import { mountBusy } from './busy.js';
import { holdLoading, whileLoading } from './loading.js';
import './hang.css';
import { mountTracePanel } from './trace-panel.js';
import { featureReleased } from '../release-gate.js';
import { mountModelCatalog } from './model-catalog.js';
import { mountStudio } from './studio.js';
import { applyRenderOptions } from './render-options.js';
import { openHouseBuilder } from './house-builder.js';
import { planFromVillage, sceneFromHouse } from '../house/scene.js';
import { houseContents } from '../house/follow.js';
import { oversized, renderHouseBar } from './house-panel.js';
import { lifeScale } from '../house/life-scale.js';
import { openNewSceneDialog } from './new-scene.js';
import { normalizeEditorMode, readEditorMode, writeEditorMode, EDITOR_MODE_HELP } from './modes.js';
import './skin.css';
import { mountSceneBrowser } from './scene-browser.js';
import { translateLive } from './translate.js';
import { arrangeActions } from './arrange-actions.js';
import { groupMembers, recipeFromElements } from './arrange.js';
import { openCustomizer } from './customize.js';
import { openDecorCustomizer } from './customize-decor.js';
import { createStudios } from './studio-window.js';
import { pickPhoto } from './photo-compare.js';
import { cameraFromPhoto } from './photo-place.js';
import { isMountain, mountMountainEditor } from './mountain-editor.js';
import { mountOnboarding } from './onboarding.js';
import { mountTopbar } from './topbar.js';
import { mountRail } from './rail.js';
import { mountTerrain } from './terrain-panel.js';
import { mountTasks } from './worksite-panel.js';
import { mountSide } from './side.js';
import { installPointer } from './pointer.js';
import { actionOf } from './keymap.js';
import { createMarks } from './shapes.js';
import { contextSelect, openObjectMenu } from './actions.js';

// Langue de l'éditeur : celle du réglage `language` de l'application (localStorage), comme dans app.js.
// Chargée avant de construire la barre : les libellés passent par t() à la construction.
const editorLanguage = resolveLanguage(loadSettings(localStorage).language);
await ensureLanguage(editorLanguage);
setLanguage(editorLanguage);
const ui = buildShell(document.querySelector('#editor'));
translateLive(document.body);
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
// Ceux-là se posent contre ce que l'on regarde (mur, façade) ; les autres sur un sol dégagé.
const WALL_TYPES = new Set(['window', 'glazing', 'wreath', 'stocking', 'icicles', 'door', 'frontdoor', 'timber', 'stringlights']);
// « Piano droit », puis « Piano droit 2 ».
const numbered = (label, elements) => {
  const taken = new Set(elements.map(item => item.name));
  for (let n = 1; ; n++) { const name = n > 1 ? `${label} ${n}` : label; if (!taken.has(name)) return name; }
};
const OUTDOOR_BASES = new Set(['forest', 'night', 'empty']);

// Accord du message d'ajout : « Bougie ajoutée », « Traces dans la neige ajoutées ».
const FEMININE = new Set(['decorcopy', 'candle', 'light', 'primitive', 'snowdrift', 'lantern', 'sled', 'ornament', 'hearthcustom',
  'window', 'glazing', 'wreath', 'stocking', 'stringlights', 'yarddecor', 'river', 'house', 'fence', 'lightarch', 'lightstar', 'frontdoor',
  'mailbox', 'timber', 'door', 'customhouse', 'slab', 'cobblepath', 'icesculpture', 'frozenfountain', 'wirefence']);
const PLURAL = new Set(['tracks', 'icicles']);
const added = type => PLURAL.has(type) ? t('ajoutées') : FEMININE.has(type) ? t('ajoutée') : t('ajouté');
export const SCATTER_TYPES = ['tree', 'gift', 'candle', 'light', 'primitive', 'model', 'snowdrift', 'snowman', 'lantern', 'logpile', 'sled', 'tracks', 'ornament', 'keepsake'];

const BASE_ENTRIES = [
  ...['fireplace', 'forest', 'tree', 'night', 'cabin'].map(id => ({ id, label: BASE_LABELS[id], group: 'Scènes de l’application' })),
  ...referenceScenes.map((recipe, i) => ({ id: `photo-${i}`, label: recipe.name, group: 'Décors 3D' }))
];

const ed = {
  doc: null, saved: null, history: new History(), histories: new Map(), versions: isNative() ? createVersionStore() : createDiskVersionStore(api), aiTouched: false, lab: null, selection: null, extras: [], models: [], custom: [], viewport: null,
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
  // Point de comparaison « avant » : le début du labo, sinon la version enregistrée.
  get reference() { return this.lab ? this.lab.base : this.saved; },

  // Image de la vue, sans poignées, pour reconnaître une version.
  async thumbnail() {
    const viewport = this.viewport, helpers = viewport?.showHelpers;
    try {
      viewport.setHelpersVisible(false);
      let url;
      try { url = await viewport.engine.captureStill(.8); } finally { viewport.setHelpersVisible(helpers); }
      if (!url) return '';
      const image = await createImageBitmap(await (await fetch(url)).blob());
      const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: Math.round(320 * image.height / image.width) });
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', .7);
    } catch { return ''; }
  },
  // L'historique ne doit jamais empêcher d'enregistrer.
  async keepVersion(scene, doc, author, thumb) {
    try { await this.versions.add({ scene, doc, author, thumb }); }
    catch (error) { console.warn('Historique des versions indisponible', error); }
  },
  // Avant d'écraser le fichier : garder ce qu'il contient, s'il n'est pas déjà dans l'historique.
  async keepDiskVersion(scene) {
    if (!this.saved) return;
    const known = await this.versions.list(scene).catch(() => []);
    await this.keepVersion(scene, this.saved, known.length ? 'externe' : 'origine');
  },
  restoreVersion(doc) {
    const text = json(validateSceneData(doc));
    this.history.begin(json(this.doc));
    this.history.end(text);
    this.restore(text);
    setStatus(ui, t('Version restaurée. Enregistrez pour la garder, ou annulez.'), 'success');
  },
  canRecreate(id) { return !isBaseId(id); },
  async writeCopy(data) {
    if (!(await this.confirmLeave())) return false;
    try {
      await api.createScene(validateSceneData(data));
      await this.refreshSceneList();
      this.saved = json(this.doc);
      await this.loadScene(data.id);
      return true;
    } catch (error) { setStatus(ui, error.message, 'error'); return false; }
  },
  duplicateVersion(doc) {
    const name = `${doc.label?.fr || this.sceneName(doc.id)} (${t('copie')})`.slice(0, 80);
    const taken = [...BASE_ENTRIES.map(item => item.id), ...this.custom.map(item => item.id), 'photo', 'empty'];
    return this.writeCopy({ ...doc, id: uniqueId(`${doc.id}-copie`, taken), base: doc.base ?? doc.id, label: { fr: name } });
  },
  recreateScene(doc) { return this.writeCopy(doc); },
  openHistory() { openHistoryPanel(this, ui, this.versions); },

  // Labo : des essais sur la scène ouverte, sans rien écrire. « Jeter » revient au point de départ.
  startLab() {
    if (this.lab || this.frozen()) return;
    if (this.dirty) writeRecovery(this.doc);
    this.lab = { base: json(this.doc) };
    this.showLab();
    setStatus(ui, t('Labo : essayez librement, rien n’est enregistré.'));
  },
  keepLab() {
    if (!this.lab) return;
    this.lab = null; this.showLab(); this.scheduleRecovery();
    setStatus(ui, t('Essais gardés. Enregistrez pour les conserver.'), 'success');
  },
  dropLab() {
    if (!this.lab) return;
    if (this.compare && isShowingBefore(this.compare)) this.setCompare(false);
    if (isSplitOn(this.split)) this.setSplit(false);
    const { base } = this.lab;
    this.lab = null; this.showLab();
    if (json(this.doc) !== base) {
      this.history.begin(json(this.doc));
      this.history.end(base);
      this.restore(base);
    }
    setStatus(ui, t('Essais jetés : la scène est revenue à son état d’avant le labo.'), 'success');
  },
  showLab() {
    ui.labBar.hidden = !this.lab;
    ui.labButton.setAttribute('aria-pressed', String(!!this.lab));
    ui.root.querySelector('.ed-cursor-tag.left').textContent = this.lab ? t('Avant le labo') : t('Enregistré');
  },

  // Anti-rebond : 800 ms sans nouvelle modification, copie le document non enregistré.
  scheduleRecovery() {
    clearTimeout(recoveryTimer);
    if (this.lab) return;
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

  async confirmLeave() {
    if (this.lab) {
      if (json(this.doc) !== this.lab.base && !(await openDialog(ui, { title: t('Jeter les essais du labo ?'), text: t('Ils n’ont pas été gardés.'), confirm: 'Jeter', danger: true }))) return false;
      this.dropLab();
    }
    if (!this.dirty) return true;
    const answer = await openDialog(ui, { title: t('Modifications non enregistrées'), text: t('Enregistrer la scène avant de la quitter ?'), confirm: t('Abandonner les modifications'), danger: true, other: t('Enregistrer et continuer') });
    // Enregistrement refusé ou en échec : on reste sur la scène.
    if (answer === 'other') { await this.save(); return !this.dirty; }
    return !!answer;
  },

  async loadScene(id) {
    this.viewport?.leaveHouse();
    if (!(await this.confirmLeave())) { ui.sceneSelect.value = this.doc.id; return; }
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
    const loaded = await holdLoading();
    try {
    await warmTextures(id, this.settingsFor(doc));
    if (token !== this.loadToken) return;
    if (this.doc) this.histories.set(this.doc.id, { history: this.history, present: json(this.doc) });
    this.doc = doc;
    this.saved = json(this.doc);
    await this.offerRecovery(id);
    if (token !== this.loadToken) return;
    const kept = this.histories.get(id) ?? readHistory(`scene.${id}`);
    this.history = kept?.history ?? new History();
    this.history.pending = null;
    // Modifications abandonnées en partant : « Annuler » les retrouve.
    if (kept && kept.present !== json(this.doc)) { this.history.undoStack.push(kept.present); this.history.redoStack = []; }
    this.aiTouched = false;
    this.selection = null; this.extras = [];
    this.viewport?.select(null); // premier chargement : la vue n’existe pas encore
    if (!isBaseId(id)) registerScene(this.doc);
    const settings = this.settingsFor(this.doc);
    if (!this.viewport) {
      this.viewport = new Viewport(ui.canvas, {
        settings, data: this.doc,
        onSelect: (selection, { additive } = {}) => additive ? this.toggleSelect(selection) : this.selectGroup(selection),
        onContext: (hit, event) => {
          if (this.frozen()) return;
          contextSelect(this, hit);
          if (hit?.kind !== 'camera') openObjectMenu(this, ui, event.clientX, event.clientY);
        },
        onTransformStart: group => {
          this.history.begin(json(this.doc));
          // Première modification d'un sapin de base : il devient un élément (même place) avant le glissement.
          for (const item of group ?? []) if (item.kind === 'tree') this.convertTree(item);
        },
        onTransform: (selection, group) => this.syncTransform(selection, group),
        canTransform: () => this.tab === 'scene' && !ui.root.classList.contains('previewing') && !this.frozen(),
        onCameraChange: camera => this.mutate(d => { d.camera = camera; }, 'camera'),
        onTransformEnd: group => {
          // La carte d’ombres est figée entre les gestes. Après un déplacement
          // annulé, elle doit être recalculée à la position restaurée.
          this.viewport.engine.renderer.shadowMap.needsUpdate = true;
          if (this.history.pending) this.syncLinked(followHouses(JSON.parse(this.history.pending), this.doc));
          // Un simple clic sur la poignée ne compte pas comme un déplacement.
          if (this.history.end(json(this.doc))) this.guide?.note('move');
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
      this.pointer = installPointer({ viewport: this.viewport, canvas: ui.canvas, mode: () => this.studio.prefs.pointer, onKind: () => this.updateHint() });
    } else this.viewport.apply(settings, this.doc, { rebuild: true, reframe: true });
    rememberTextures(id, this.viewport.engine.textures);
    // Une scène choisie par l'utilisateur (pas celle du démarrage).
    if (this.opened) this.guide?.note('create');
    this.opened = true;
    history.replaceState(null, '', `?scene=${id}`);
    try { localStorage.setItem('winterlight.editor.lastScene', id); } catch { /* stockage indisponible */ }
    ui.sceneSelect.value = id;
    this.renderAll();
    setStatus(ui, t('Scène « {name} » prête.', { name: this.doc.label[language()] || this.doc.label.fr || t(this.sceneName(id)) }));
    this.keepPreview(id);
    } finally { loaded(); }
  },

  // Aperçu pour « Mes scènes » : pris à la première ouverture, une fois la vue prête.
  keepPreview(id, tries = 0) {
    setTimeout(async () => {
      if (this.doc.id !== id || this.dirty || tries > 10) return;
      if (this.viewport?.engine?.warming) return this.keepPreview(id, tries + 1);
      const image = await this.thumbnail();
      if (image && this.doc.id === id) try { localStorage.setItem(`winterlight.scene-preview.${id}`, image); } catch { /* stockage plein */ }
    }, 2500);
  },

  renderAll() {
    renderLibrary(this, ui.library);
    renderHierarchy(this, ui.hierarchy);
    renderInspector(this, ui.inspector);
    this.refreshChrome();
  },
  refreshChrome() {
    // La maison visitée a pu être supprimée ou l'ajout annulé.
    if (this.viewport?.inside && !this.doc.elements.some(item => item.id === this.viewport.inside)) this.viewport.leaveHouse();
    renderHouseBar(this, ui);
    this.showSceneName();
    ui.save.classList.toggle('dirty', !!this.dirty);
    ui.dirty.hidden = !this.dirty;
    ui.undo.disabled = !this.history.canUndo;
    ui.redo.disabled = !this.history.canRedo;
    document.title = `${this.dirty ? '• ' : ''}${this.doc.label[language()] || this.doc.label.fr || t(this.sceneName(this.doc.id))} · ${t('Éditeur Winterlight')}`;
  },

  // Modification du document ; kind détermine la mise à jour de la vue.
  mutate(change, kind) {
    if (this.frozen()) return false;
    const before = json(this.doc), next = clone(this.doc);
    let valid;
    // La modification porte sur une copie : refusée, elle laisse le document intact.
    let linked = { moved: [], removed: [] };
    try { change(next); linked = followHouses(JSON.parse(before), next); valid = clone(validateSceneData(next)); }
    catch (error) {
      setStatus(ui, `${error.message}${error.errors ? ` — ${error.errors.join(' ; ')}` : ''}`, 'error');
      renderInspector(this, ui.inspector);
      return false;
    }
    if (json(valid) === before) return true;
    this.doc = valid;
    this.history.begin(before); this.history.end(json(this.doc));
    this.syncLinked(linked);
    this.refreshView(kind);
    if (kind === 'settings') this.guide?.note('weather');
    if (kind === 'transform') this.guide?.note('move');
    this.scheduleRecovery();
    return true;
  },
  syncLinked({ moved, removed }) {
    for (const id of removed) this.viewport.overlay?.removeElement(id);
    for (const id of moved) this.viewport.overlay?.setElement(this.doc.elements.find(item => item.id === id));
    if (moved.length || removed.length) this.viewport.overlay?.apply(this.viewport.engine.settings);
  },
  refreshView(kind) {
    const viewport = this.viewport, settings = this.settingsFor(this.doc);
    if (!isBaseId(this.doc.id)) registerScene(this.doc);
    if (kind === 'settings' || kind === 'camera' || kind === 'all') viewport.apply(settings, this.doc);
    else if (kind === 'base') { viewport.overlay?.setBase(this.doc); viewport.engine.renderer.shadowMap.needsUpdate = true; }
    if (kind === 'camera' && !viewport.engine.freeCamera) viewport.engine.apply(viewport.engine.requested);
    this.viewSelect();
    renderHierarchy(this, ui.hierarchy);
    if ((['settings', 'all'].includes(kind) && this.libraryTab !== 'add') || (kind === 'element' && this.libraryTab === 'light')) renderLibrary(this, ui.library);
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
    renderHouseBar(this, ui);
    this.updateHint();
  },
  viewSelect() {
    this.viewport.isLocked = id => !!this.doc.elements.find(element => element.id === id)?.locked;
    this.viewport.select(this.selection ? { ...this.selection } : null, this.extras.map(item => ({ ...item })));
    this.garland?.handles(this.selection?.kind === 'element' && !this.extras.length ? this.selection.id : null);
    this.fence?.handles(this.selection?.kind === 'element' && !this.extras.length ? this.selection.id : null);
    this.river?.handles(this.selection?.kind === 'element' && !this.extras.length ? this.selection.id : null);
  },
  // Clic dans la vue : un élément groupé entraîne son groupe (la hiérarchie les prend un par un).
  selectGroup(selection) {
    if (selection?.kind !== 'element') { this.select(selection); return; }
    // De dehors, un meuble vu par la vitre désigne sa maison ; à l'intérieur (ou murs retirés), le meuble.
    const home = this.doc.elements.find(item => item.id === selection.id)?.home;
    const house = home && this.viewport.inside !== home && this.doc.elements.find(item => item.id === home);
    if (house && !house.params.plan?.interior.removed?.length) selection = { kind: 'element', id: house.id };
    this.select(selection, groupMembers(this.doc.elements, selection.id).filter(id => id !== selection.id).map(id => ({ kind: 'element', id })));
  },
  // « Personnaliser » : l'atelier qui convient à l'objet ; un sapin de base devient d'abord un élément.
  customize(element) {
    if (this.frozen()) return;
    if (isMountain(element)) this.mountains.open(element);
    else if (element.type === 'customhouse') this.openHouse(element.id);
    else openCustomizer(this, ui, element);
  },
  customizeDecor(family) {
    if (!this.frozen()) openDecorCustomizer(this, ui, family, api);
  },
  // Réglages d'un objet du catalogue avant de le poser.
  adjust(model, name) {
    if (this.frozen()) return;
    const spec = ELEMENT_TYPES[model.type];
    openCustomizer(this, ui, { type: model.type, name, scale: [1, 1, 1], rotation: [0, 0, 0], params: { ...spec.defaults, ...structuredClone(model.params) } }, { fresh: true });
  },
  // Assembler un objet : neuf, ou brouillon fait des formes simples choisies.
  async newObject(recipe) {
    const view = this.studios.open('objects');
    await view.ready;
    if (recipe) await view.start(recipe); else await view.create();
  },
  async objectFromSelection() {
    const taken = (this.models ?? []).map(model => String(model.name ?? model).replace(/\.gl(b|tf)$/i, ''));
    const recipe = recipeFromElements(this.selectedElements(), { id: uniqueId('objet', taken), name: t('Mon objet') });
    if (!recipe) { setStatus(ui, t('Choisissez une ou plusieurs formes simples pour en faire un objet.'), 'error'); return; }
    await this.newObject(recipe);
  },
  // La perspective d'une photo règle la caméra de la scène (la vue actuelle donne la direction).
  cameraFromPhoto() {
    if (this.frozen()) return;
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' });
    input.addEventListener('change', async () => {
      const camera = input.files[0] && await cameraFromPhoto(this, input.files[0]).catch(() => null);
      if (!camera) { setStatus(ui, t('Perspective illisible : il faut des lignes droites nettes (maison, meubles, murs).'), 'error'); return; }
      this.viewport.restoreView();
      if (!this.mutate(doc => { doc.camera = camera; }, 'camera')) return;
      this.viewport.viewFromSceneCamera();
      setStatus(ui, t('Caméra réglée d’après la photo (« Annuler » revient en arrière).'), 'success');
    });
    input.click();
  },
  comparePhoto() { pickPhoto(this, ui, (text, level) => setStatus(ui, text, level)); },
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

  // Onglet de la bibliothèque (ajouter, guirlandes, météo, lumière) ; field : réglage à montrer.
  showLibrary(tab, field) {
    this.libraryTab = tab; this.libraryQuery = '';
    renderLibrary(this, ui.library);
    ui.openDrawer?.('left');
    const target = field && ui.library.querySelector(`[data-field="${field}"]`);
    if (target) { target.scrollIntoView({ block: 'center' }); target.querySelector('input, select')?.focus({ preventScroll: true }); }
    else ui.library.parentElement.scrollTop = 0;
  },
  selectAll() {
    const items = this.doc.elements.map(element => ({ kind: 'element', id: element.id }));
    this.select(items.at(-1) ?? null, items.slice(0, -1));
  },
  setGizmo(mode) {
    this.viewport.steps.flush();
    this.viewport.setMode(mode);
    ui.modes.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
    this.placementUpdate?.();
  },
  // Rappel court des gestes, selon le pointeur et la sélection.
  updateHint() {
    ui.helpText.textContent = this.selection ? t('Tirer une flèche · G : déplacer · R : tourner · S : taille · Glisser ailleurs : tourner la vue')
      : this.pointer?.trackpad ? t('Deux doigts : tourner · Maj : déplacer · Pincer : zoomer · ? : raccourcis')
        : t('Glisser : tourner · Clic droit glissé : déplacer · Molette : zoom · ? : raccourcis');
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
    if (element.type === 'house' || element.type === 'customhouse') queueMicrotask(() => this.releaseFurniture(element.id));
    this.viewport.overlay.setElement(this.doc.elements.at(-1));
    this.viewport.overlay.apply(this.viewport.engine.settings);
    this.select({ kind: 'element', id: element.id });
  },

  sculpt() { startSculpting(this, { say: (text, level) => setStatus(ui, text, level) }); },
  hang() { startHanging(this, { say: (text, level) => setStatus(ui, text, level) }); },
  // Page « Décorer le sapin » : un élément donné, sinon le sapin du décor, sinon le premier sapin posé.
  decorateTree(id) {
    if (this.frozen()) return;
    const trees = this.doc.elements.filter(item => item.type === 'tree');
    const base = this.viewport?.baseObject('decorated-tree')?.visible ?? false;
    const element = id ? this.doc.elements.find(item => item.id === id) : base ? null : trees[0];
    if (!element && !base) { setStatus(ui, t('Ajoutez d’abord un sapin à la scène.'), 'error'); return; }
    const settings = { ...this.baseSettings, ...this.doc.settings };
    const wanted = element ? element.params.model : settings.treeModel;
    const model = TREE_MODELS.find(item => item.id === wanted && item.interior) ?? TREE_MODELS.find(item => item.id === 'nordmann');
    const current = element ? element.params.design ?? resolveDesign(element.params.decor ?? 'model', model.decor) : settings.treeDesign ?? resolveDesign(settings.treeDecor ?? 'model', model.decor);
    const dress = (item, design) => {
      // Un conifère nu devient un sapin décoré, à la même place et à la même hauteur.
      if (item.type === 'conifer') { item.params = { ...structuredClone(ELEMENT_TYPES.tree.defaults), model: model.id, height: item.params.height }; item.type = 'tree'; }
      Object.assign(item.params, { design: structuredClone(design), ornaments: true });
      if (!design) item.params.decor = 'origin';
    };
    const dressBase = (doc, design) => {
      doc.settings.treeOrnaments = true;
      if (design) doc.settings.treeDesign = structuredClone(design);
      else { delete doc.settings.treeDesign; doc.settings.treeDecor = 'origin'; }
    };
    const rest = trees.filter(item => item !== element).map(item => item.id);
    openTreeDecorator({
      root: ui.root, model, design: current,
      onApply: design => {
        if (element) this.updateElement(element.id, item => dress(item, design), 'element');
        else this.mutate(doc => dressBase(doc, design), 'settings');
        setStatus(ui, t('Sapin décoré.'), 'success');
      },
      others: {
        count: rest.length + (base && element ? 1 : 0),
        apply: design => {
          this.mutate(doc => {
            for (const item of doc.elements) if (rest.includes(item.id)) dress(item, design);
            if (base && element) dressBase(doc, design);
          }, 'scene');
          // Sans reconstruire la scène : seuls les sapins habillés sont refaits (mutate).
          setStatus(ui, t('Tous les sapins portent la même décoration.'), 'success');
        }
      }
    });
  },
  editInBlender() { return editInBlender(this, { say: (text, level) => setStatus(ui, text, level) }); },

  // « Remplacer… » : le prochain modèle posé prend la place et l'orientation de l'objet choisi.
  replace() {
    const selection = this.selection, object = this.viewport?.selection?.object;
    if (!selection || !object || !['element', 'base'].includes(selection.kind)) return;
    const element = selection.kind === 'element' ? this.doc.elements.find(item => item.id === selection.id) : null;
    if (element?.locked) { setStatus(ui, t('Verrouillé : déverrouillez (L) avant de remplacer.'), 'error'); return; }
    const box = new THREE.Box3().setFromObject(object), center = box.getCenter(new THREE.Vector3());
    const yaw = new THREE.Euler().setFromQuaternion(object.getWorldQuaternion(new THREE.Quaternion()), 'YXZ').y;
    const round = v => Math.round(v * 1000) / 1000;
    this.replacing = { kind: selection.kind, id: selection.id, name: selection.name,
      label: element ? displayName(element, this.doc.elements) : objectLabel(object),
      position: element?.position ?? [center.x, box.min.y, center.z].map(round),
      rotation: element?.rotation ?? [0, round(yaw * 180 / Math.PI), 0] };
    this.showLibrary('add');
    setStatus(ui, t('Choisissez le modèle qui remplacera « {name} » (Échap : annuler).', { name: this.replacing.label }));
  },
  cancelReplace() {
    if (!this.replacing) return false;
    this.replacing = null;
    renderLibrary(this, ui.library);
    setStatus(ui, t('Remplacement annulé.'));
    return true;
  },

  addElement(type, extra = {}) {
    const spec = ELEMENT_TYPES[type];
    const old = this.replacing;
    if (old) extra = { ...extra, at: [...old.position], rotation: [...old.rotation] };
    const id = uniqueId(extra.name || spec.label, this.doc.elements.map(item => item.id));
    // Nom lisible (« Sapin 3 ») si l'élément n'en a pas encore : l'identifiant technique reste inchangé.
    const element = { id, type, name: extra.name || (extra.label ? numbered(extra.label, this.doc.elements) : nextElementName(type, this.doc.elements)), position: extra.at ?? this.viewport.dropPoint({ avoid: true, wall: WALL_TYPES.has(type) }), rotation: extra.rotation ?? [0, 0, 0], scale: extra.scale ?? [1, 1, 1], params: { ...spec.defaults, ...structuredClone(extra.params ?? {}) } };
    if (!extra.scale) element.scale = Array(3).fill(insertScale(this.doc, type, element.params));
    // Posé depuis l'intérieur d'une maison : l'objet lui appartient et la suit.
    if (this.viewport.inside && type !== 'house' && type !== 'customhouse') element.home = this.viewport.inside;
    if (type === 'light') element.position[1] += 1.6;
    if (extra.model) element.model = extra.model;
    if (extra.tints) element.tints = structuredClone(extra.tints);
    // L'ancien part dans la même action : un seul « Annuler » rétablit tout.
    if (!this.mutate(doc => {
      if (old?.kind === 'element') doc.elements = doc.elements.filter(item => item.id !== old.id);
      if (old?.kind === 'base') doc.remove = [...new Set([...doc.remove, old.name])];
      doc.elements.push(element);
    }, old?.kind === 'base' ? 'base' : 'element')) return;
    if (old) {
      this.replacing = null;
      if (old.kind === 'element') { this.viewport.overlay.removeElement(old.id); this.viewport.engine.renderer.shadowMap.needsUpdate = true; }
      renderLibrary(this, ui.library);
    }
    let holder = this.viewport.overlay.setElement(this.doc.elements.at(-1));
    this.viewport.overlay.apply(this.viewport.engine.settings);
    // Suspensions, couronnes… : remontées pour ne pas apparaître sous le sol (dans la même action d'annulation).
    const lift = type === 'light' || extra.model ? 0 : liftFor(holder, element.position[1]);
    if (lift) {
      const added_ = this.doc.elements.find(item => item.id === id);
      added_.position = [added_.position[0], Math.round((added_.position[1] + lift) * 100) / 100, added_.position[2]];
      holder = this.viewport.overlay.setElement(added_);
    }
    // Après la remontée : l'animation d'arrivée mémorise la hauteur et la réécrit à chaque image.
    this.viewport.arrive(holder);
    this.select({ kind: 'element', id });
    this.guide?.note('add');
    // Accord : « Bougie ajoutée », « Sapin décoré ajouté ».
    setStatus(ui, `${t('{label} {added}.', { label: spec.label, added: added(type) })}${spec.category === 'outdoor' && OUTDOOR_BASES.has(this.doc.base) ? ` ${t('Déplacez-le sur la neige (G), orientez-le (R).')}` : ''}`);
  },

  // Atelier Maison : nouvelle maison, ou modification de celle d'un élément.
  openHouse(id) {
    const element = id ? this.doc.elements.find(item => item.id === id) : null;
    openHouseBuilder({ guide: host => ui.helpPanel.tour('house', host), plan: element?.params.plan, editing: !!element,
      contents: element ? houseContents(this.doc, element) : [], onScene: (plan, view) => this.sceneFromPlan(plan, view), onPlace: plan => {
        if (element) { this.updateElement(element.id, item => { item.params.plan = plan; }, 'element'); this.releaseFurniture(element.id); }
        else this.placeHouse(plan);
      } });
  },

  // Une maison neuve arrive devant la vue, façade vers soi, assez loin pour être vue en entier.
  placeHouse(plan) {
    this.viewport.leaveHouse();
    const { camera } = this.viewport;
    const size = Math.max(...plan.blocks.map(b => Math.max(b.width, b.depth, b.height)));
    const ahead = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    const spot = new THREE.Vector3(...this.viewport.dropPoint());
    const near = size * 1.2 + 3, away = spot.clone().sub(camera.position).setY(0).dot(ahead);
    if (away < near) spot.addScaledVector(ahead, near - away);
    const turn = Math.round(THREE.MathUtils.radToDeg(Math.atan2(-ahead.x, -ahead.z)) / 15) * 15;
    const round = v => Math.round(v * 100) / 100;
    this.addElement('customhouse', { name: plan.name || undefined, params: { plan }, at: [round(spot.x), Math.max(0, round(spot.y)), round(spot.z)], rotation: [0, turn, 0] });
    this.viewport.focus();
  },

  // Maison de village → maison sur mesure au même endroit : volumes, toits et ouvertures deviennent libres.
  shapeHouse(id) {
    const element = this.doc.elements.find(item => item.id === id);
    if (!element) return;
    const plan = lifesize(planFromVillage(element.params));
    openHouseBuilder({ guide: host => ui.helpPanel.tour('house', host), plan, editing: true, onScene: (next, view) => this.sceneFromPlan(next, view), onPlace: next => {
      // Les meubles de l'ancienne maison cèdent la place à ceux de la nouvelle.
      const old = this.doc.elements.filter(item => item.home === id);
      for (const item of old) this.viewport.overlay.removeElement(item.id);
      this.mutate(doc => {
        doc.elements = doc.elements.filter(item => item.home !== id);
        Object.assign(doc.elements.find(item => item.id === id), { type: 'customhouse', params: { plan: next } });
      }, 'element');
      this.viewport.overlay.setElement(this.doc.elements.find(item => item.id === id));
      this.releaseFurniture(id);
      this.select({ kind: 'element', id });
    } });
  },

  // Vue depuis l'intérieur de la maison : les éléments ajoutés se posent alors sur son plancher.
  toggleInside(id, floor) {
    const element = this.doc.elements.find(item => item.id === id);
    if (!element || (this.viewport.inside === id && floor === undefined)) this.viewport.leaveHouse();
    else this.viewport.enterHouse(id, element.type === 'house' ? planFromVillage(element.params) : element.params.plan, floor ?? 0);
    // Dedans, les poignées de la maison barreraient la pièce : on choisit les meubles, la barre du haut fait le reste.
    this.select(this.viewport.inside === id ? null : { kind: 'element', id });
  },

  // Retire ou remet un mur, le toit, les plafonds ou les cloisons. « facing » : le mur que la caméra regarde.
  toggleWall(id, part) {
    const holder = this.viewport.houseHolder(id);
    if (part === 'facing') {
      if (!holder) return;
      const local = point => holder.worldToLocal(point.clone());
      const look = local(this.viewport.orbit.target).sub(local(this.viewport.camera.position));
      // Dehors, le mur visé est celui qui est entre la caméra et la maison ; dedans, celui d'en face.
      const way = this.viewport.inside === id ? 1 : -1;
      part = Math.abs(look.x) > Math.abs(look.z) ? (look.x * way > 0 ? 'right' : 'left') : (look.z * way > 0 ? 'front' : 'back');
    }
    const floor = this.viewport.insideFloor;
    this.updateElement(id, item => {
      const inside = item.params.plan.interior, removed = inside.removed ?? [];
      inside.removed = removed.includes(part) ? removed.filter(entry => entry !== part) : [...removed, part];
    }, 'element');
    if (this.viewport.inside === id) {
      const element = this.doc.elements.find(item => item.id === id), view = [this.viewport.camera.position.clone(), this.viewport.orbit.target.clone()];
      this.viewport.enterHouse(id, element.params.plan, floor);
      this.viewport.camera.position.copy(view[0]); this.viewport.orbit.target.copy(view[1]); this.viewport.orbit.update();
    }
    this.select({ kind: 'element', id });
  },

  // Étages et toit, sans repasser par l'atelier : tous les volumes changent ensemble.
  changeHouse(id, what, step) {
    this.viewport.leaveHouse();
    this.updateElement(id, item => {
      const plan = item.params.plan;
      if (what === 'roof') {
        const type = ROOF_TYPES.includes(step) ? step : ROOF_TYPES[(ROOF_TYPES.indexOf(plan.blocks[0].roof.type) + step) % ROOF_TYPES.length];
        for (const block of plan.blocks) block.roof.type = type;
        return;
      }
      const main = plan.blocks[0], floors = Math.max(1, Math.min(LIMITS.floors, main.floors + step));
      if (floors === main.floors) return;
      const level = main.height / main.floors, top = main.floors * level;
      // Les fenêtres du dernier étage sont recopiées, ou retirées avec lui.
      const upper = plan.openings.filter(o => o.block === main.id && o.kind !== 'door' && o.y > top - level - .05 && o.y + o.height <= top + .05);
      if (step > 0) plan.openings.push(...upper.map((o, i) => ({ ...o, id: `etage${floors}-${i}`, y: o.y + level })));
      else plan.openings = plan.openings.filter(o => !upper.includes(o));
      // Ce qui était sur le toit ou les pignons suit le faîte.
      for (const o of plan.openings) if (o.block === main.id && !upper.includes(o) && o.y + o.height > top + .05) o.y += step * level;
      main.floors = floors; main.height = Math.round(floors * level * 100) / 100;
      // L'étage neuf arrive meublé.
      if (step > 0) plan.interior.items = furnish([main]).filter(entry => entry.floor === floors - 1).map(entry => ({ ...entry, id: `e${floors}-${entry.id}` }));
    }, 'element');
    if (what === 'floor') {
      const house = this.doc.elements.find(item => item.id === id), main = house.params.plan.blocks[0];
      // Les meubles d'un étage retiré partent avec lui.
      const top = house.position[1] + main.height * house.scale[1] - .05;
      const gone = this.doc.elements.filter(item => item.home === id && item.position[1] >= top).map(item => item.id);
      if (gone.length) {
        for (const key of gone) this.viewport.overlay.removeElement(key);
        this.mutate(doc => { doc.elements = doc.elements.filter(item => !gone.includes(item.id)); }, 'element');
      }
      if (step > 0) this.releaseFurniture(id);
    }
    this.select({ kind: 'element', id });
  },

  // Maison dessinée en miniature : agrandie à taille d'homme, ses meubles écartés d'autant.
  growHouse(id) {
    const element = this.doc.elements.find(item => item.id === id);
    if (element?.type !== 'customhouse') return;
    const k = lifeFactor(element.params.plan), { items, partitions } = element.params.plan.interior;
    const plan = lifesize(element.params.plan, k);
    Object.assign(plan.interior, { items: items.map(item => ({ ...item, x: item.x * k, z: item.z * k })), partitions });
    this.viewport.leaveHouse();
    this.mutate(doc => {
      const house = doc.elements.find(item => item.id === id), [x, y, z] = house.position;
      house.params.plan = plan;
      for (const item of doc.elements) if (item.home === id) item.position = [x + (item.position[0] - x) * k, y + (item.position[1] - y) * k, z + (item.position[2] - z) * k];
    }, 'element');
    for (const item of this.doc.elements) if (item.id === id || item.home === id) this.viewport.overlay.setElement(item);
    this.viewport.overlay.apply(this.viewport.engine.settings);
    this.select({ kind: 'element', id });
  },

  // Ramène à leur taille réelle les meubles restés à l'échelle du catalogue (un seul « Annuler »).
  fitFurniture(id) {
    const house = this.doc.elements.find(item => item.id === id);
    const keys = new Set(oversized(this.doc, house).map(item => item.id));
    if (!keys.size) return;
    const block = house.params.plan.blocks[0];
    if (!this.mutate(doc => {
      for (const item of doc.elements) if (keys.has(item.id)) { const k = lifeScale(block, item); item.scale = item.scale.map(v => Math.round(v * k * 1000) / 1000); }
    }, 'element')) return;
    for (const item of this.doc.elements) if (keys.has(item.id)) this.viewport.overlay.setElement(item);
    this.viewport.overlay.apply(this.viewport.engine.settings);
    this.select({ kind: 'element', id });
  },

  // Les meubles de l'atelier deviennent des éléments de la scène : on les choisit, déplace et supprime à la souris.
  releaseFurniture(id) {
    const element = this.doc.elements.find(item => item.id === id);
    const holder = this.viewport.houseHolder(id);
    if ((element?.type !== 'customhouse' && element?.type !== 'house') || !holder) return;
    holder.updateWorldMatrix(true, true);
    const parts = new Map();
    holder.traverse(node => { if (node.name.startsWith('interieur:') && node.userData.item) parts.set(node.userData.item.id, node); });
    const taken = this.doc.elements.map(item => item.id), round = v => Math.round(v * 1000) / 1000;
    const position = new THREE.Vector3(), turn = new THREE.Quaternion(), scale = new THREE.Vector3(), angles = new THREE.Euler();
    const added_ = [...parts.values()].map(node => node.userData.item).map(item => {
      parts.get(item.id).matrixWorld.decompose(position, turn, scale);
      angles.setFromQuaternion(turn, 'YXZ');
      const spec = ELEMENT_TYPES[item.type], key = uniqueId(item.params?.item ?? item.type, taken);
      taken.push(key);
      return { id: key, type: item.type, home: id, name: t(spec.valueLabels?.[item.params?.item ?? spec.defaults.item] ?? spec.label),
        position: position.toArray().map(round), rotation: [0, round(THREE.MathUtils.radToDeg(angles.y)), 0], scale: scale.toArray().map(round),
        params: { ...spec.defaults, ...structuredClone(item.params) } };
    });
    if (!added_.length) return;
    if (!this.mutate(doc => {
      const house = doc.elements.find(item => item.id === id);
      if (house.type === 'house') house.params.furnished = false;
      else house.params.plan.interior.items = [];
      doc.elements.push(...added_);
    }, 'element')) return;
    for (const item of [id, ...added_.map(entry => entry.id)]) this.viewport.overlay.setElement(this.doc.elements.find(entry => entry.id === item));
    this.viewport.overlay.apply(this.viewport.engine.settings);
    this.select({ kind: 'element', id });
    setStatus(ui, t('{count} meubles sont maintenant des éléments de la scène : cliquez-les pour les déplacer.', { count: added_.length }), 'success');
  },

  // La vue en cours, dans le repère d'une maison (ou de la scène sans maison donnée).
  viewShot(holder) {
    const { camera, orbit, inside } = this.viewport;
    const at = camera.position.clone(), look = inside ? orbit.target.clone().sub(at).normalize().multiplyScalar(2.5).add(at) : orbit.target.clone();
    if (holder) { holder.updateWorldMatrix(true, false); holder.worldToLocal(at); holder.worldToLocal(look); }
    const round = v => v.toArray().map(n => Math.round(n * 100) / 100);
    return { position: round(at), target: round(look), fov: Math.round(camera.fov) };
  },
  keepView() {
    const view = this.viewShot();
    if (this.mutate(doc => { doc.camera = view; }, 'camera')) setStatus(ui, t('Le fond sera vu d’ici : enregistrez pour le garder.'), 'success');
  },

  // Nouveau fond autour d'une maison de la scène : avec ses meubles, et la vue intérieure si on y est.
  sceneFromHouse(element) {
    if (element.type === 'house') return this.sceneFromPlan(lifesize(planFromVillage(element.params)));
    const inside = this.viewport.inside === element.id;
    return this.sceneFromPlan(element.params.plan, { contents: houseContents(this.doc, element), camera: inside ? this.viewShot(this.viewport.houseHolder(element.id)) : null });
  },

  async sceneFromPlan(plan, view = {}) {
    if (!(await this.confirmLeave())) return;
    this.viewport.leaveHouse();
    const taken = [...BASE_ENTRIES.map(item => item.id), ...this.custom.map(item => item.id), 'photo', 'empty'];
    const label = plan.name || t('Ma maison');
    await this.createAndLoad(sceneFromHouse(plan, { ...view, id: uniqueId(label, taken), label }));
    if (!this.doc.elements.some(item => item.id === 'maison')) return;
    // Les meubles deviennent aussitôt des éléments : on les choisit et les déplace.
    this.releaseFurniture('maison');
    // Vue intérieure : rien de choisi, sinon les poignées de la maison barrent la pièce.
    this.select(view.camera?.fov > 55 ? null : { kind: 'element', id: 'maison' });
  },

  async createAndLoad(data) {
    try {
      if (name) data.label = { fr: name.slice(0, 80) };
      await api.createScene(data);
      this.models = await api.listModels();
      renderLibrary(this, ui.library);
      await this.refreshSceneList();
      this.saved = json(this.doc);
      await this.loadScene(data.id);
      // Les meubles d'une maison sont d'emblée des objets de la scène.
      const houses = this.doc.elements.filter(item => item.type === 'customhouse' || item.type === 'house');
      for (const house of houses) this.releaseFurniture(house.id);
      if (houses.length) await this.save();
      setStatus(ui, t('Fond « {name} » créé et ajouté au catalogue de précalcul.', { name: data.label.fr }), 'success');
    } catch (error) { setStatus(ui, error.message, 'error'); }
  },

  // Modèle du catalogue donné à un élément existant : sa place, son nom et ses autres réglages restent.
  applyModel(id, params) {
    this.updateElement(id, item => { Object.assign(item.params, structuredClone(params)); }, 'element');
  },

  updateElement(id, change, kind) {
    const before = this.doc.elements.find(item => item.id === id);
    const previous = before ? structuredClone(before) : null;
    this.mutate(doc => { const item = doc.elements.find(element => element.id === id); if (item) change(item); }, kind === 'list' ? 'meta' : kind);
    const element = this.doc.elements.find(item => item.id === id);
    if (element) {
      this.viewport.overlay.setElement(element);
      if (kind === 'element') {
        this.viewport.overlay.apply(this.viewport.engine.settings);
        // Une lampe sans ombre ne modifie pas les cartes d'ombre. Les invalider ici
        // forçait le rendu suivant à recalculer toutes les ombres de la scène.
        const harmlessLampEdit = previous?.type === 'light' && element.type === 'light'
          && !previous.params.castShadow && !element.params.castShadow;
        if (!harmlessLampEdit) this.viewport.engine.renderer.shadowMap.needsUpdate = true;

        // Allumer ou éteindre une lampe change les variantes de shaders. Les compiler
        // pendant que l'ancienne image reste affichée évite le blocage au rendu suivant.
        const lampState = item => item && (item.hidden !== true && item.params.lit !== false && item.params.lights !== false);
        if (previous?.type === 'light' && element.type === 'light' && lampState(previous) !== lampState(element)) {
          this.viewport.engine.needsWarmup = true;
          this.viewport.engine.warmup();
        }
      }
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

  // Alt+G / R / S : rotation nulle, échelle 1, objet reposé (un objet du décor retrouve sa place d'origine).
  resetTransform(kind) {
    const key = { translate: 'position', rotate: 'rotation', scale: 'scale' }[kind];
    if (this.selection?.kind === 'base') { this.dropOverride(this.selection.name, [key]); return; }
    if (kind === 'translate') { this.dropToFloor(); return; }
    this.viewport.steps.edit(object => { if (kind === 'rotate') object.rotation.set(0, 0, 0); else object.scale.set(1, 1, 1); });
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
    this.placementUpdate?.();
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
  // La place et l'apparence d'un objet de la scène se rétablissent séparément.
  resetBase(name) { this.dropOverride(name, ['position', 'rotation', 'scale']); },
  resetLook(name) { this.dropOverride(name, ['color', 'plain', 'texture', 'repeat', 'roughness', 'metalness']); },
  lookBase(name, look) { this.overrideBase(name, look); },
  dropOverride(name, keys) {
    this.mutate(doc => {
      doc.overrides = doc.overrides.map(item => item.target === name ? Object.fromEntries(Object.entries(item).filter(([key]) => !keys.includes(key))) : item)
        .filter(item => Object.keys(item).length > 1);
    }, 'base');
  },

  // L'objet du décor sélectionné, décrit comme un élément prêt à copier.
  decorElement() {
    const object = this.viewport?.selection?.object;
    if (this.selection?.kind !== 'base' || !object) return null;
    const box = new THREE.Box3().setFromObject(object), center = box.getCenter(new THREE.Vector3());
    // Lumière du décor : rien à copier (boîte vide, place indéfinie).
    if (box.isEmpty()) return null;
    const round = v => Math.round(v * 1000) / 1000;
    return { id: 'copie', type: 'decorcopy', name: `${objectLabel(object)} (${t('copie')})`.slice(0, 60),
      position: [center.x, box.min.y, center.z].map(round), rotation: [0, 0, 0], scale: [1, 1, 1], params: { source: this.selection.name } };
  },

  // Ctrl+D : duplique la sélection.
  duplicate() {
    const decor = this.decorElement();
    const chosen = [...this.selectedItems.filter(item => item.kind === 'element').map(item => this.doc.elements.find(element => element.id === item.id)).filter(Boolean), ...(decor ? [decor] : [])];
    // Une maison se duplique avec ses meubles.
    const sources = [...chosen, ...this.doc.elements.filter(item => item.home && !chosen.includes(item) && chosen.some(house => house.id === item.home))];
    const copyOf = new Map();
    if (!sources.length) {
      if (this.selection) setStatus(ui, t('Cet objet ne se duplique pas.'), 'error');
      return;
    }
    const taken = this.doc.elements.map(item => item.id), named = [...this.doc.elements], copies = sources.map(source => {
      const copy = clone(source);
      copy.id = uniqueId(source.id, taken); taken.push(copy.id);
      if (isAutoName(source)) copy.name = nextElementName(source.type, named);
      named.push(copy);
      copyOf.set(source.id, copy.id);
      if (copyOf.has(source.home)) copy.home = copyOf.get(source.home);
      copy.position = [source.position[0] + .4, source.position[1], source.position[2] + .4];
      return copy;
    });
    if (!this.mutate(doc => { doc.elements.push(...copies); }, 'element')) return;
    for (const copy of copies) this.viewport.overlay.setElement(this.doc.elements.find(item => item.id === copy.id));
    this.viewport.overlay.apply(this.viewport.engine.settings);
    const items = copies.map(copy => ({ kind: 'element', id: copy.id }));
    this.select(items.at(-1), items.slice(0, -1));
    setStatus(ui, copies.length > 1 ? t('{count} éléments dupliqués.', { count: copies.length }) : t('Élément « {id} » dupliqué.', { id: copies[0].id }));
  },
  // Suppr : supprime les éléments ; masque les objets de la scène (restaurables par l'œil).
  deleteSelection({ confirmed = false } = {}) {
    const items = this.selectedItems;
    if (!items.length) return;
    if (!confirmed && this.studio?.prefs.confirmDelete) {
      openDialog(ui, { title: t('Supprimer la sélection ?'), text: t('{count} objet(s) sélectionné(s).', { count: items.length }), confirm: 'Supprimer', danger: true })
        .then(ok => { if (ok) this.deleteSelection({ confirmed: true }); });
      return;
    }
    const locked = new Set(this.doc.elements.filter(element => element.locked).map(element => element.id));
    const ids = new Set(items.filter(item => item.kind === 'element' && !locked.has(item.id)).map(item => item.id));
    if (!ids.size && items.every(item => item.kind === 'element')) { setStatus(ui, t('Verrouillé : déverrouillez (L) avant de supprimer.'), 'error'); return; }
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
    this.doc = JSON.parse(snapshot);
    this.viewport.syncBaseTrees(this.doc.hiddenBase);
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
  undo() { this.travel('undo'); },
  redo() { this.travel('redo'); },
  travel(way) {
    if (this.frozen()) return;
    const current = this.doc, snapshot = this.history[way](json(current));
    if (snapshot === null) return;
    this.restore(snapshot);
    // Annuler raconte le changement défait (ancien → actuel), rétablir celui qui revient.
    const what = way === 'undo' ? describeChange(this.doc, current) : describeChange(current, this.doc);
    setStatus(ui, t(way === 'undo' ? 'Annulé : {what}.' : 'Rétabli : {what}.').replace('{what}', what));
  },

  // Un seul enregistrement à la fois (Ctrl+S répété, précalcul et partage l'attendent).
  save() {
    if (this.lab) { setStatus(ui, t('Vous êtes dans le labo : gardez ou jetez vos essais avant d’enregistrer.'), 'error'); return Promise.resolve(false); }
    this.saving ??= this.writeScene().finally(() => { this.saving = null; });
    return this.saving;
  },
  async writeScene() {
    try {
      const sent = json(this.doc), id = this.doc.id;
      await this.keepDiskVersion(id);
      const author = this.aiTouched ? 'ia' : 'moi';
      const saved = await api.saveScene(this.doc);
      this.aiTouched = false;
      this.guide?.note('save');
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
      await this.keepVersion(id, json(saved), author, this.doc.id === id ? await this.thumbnail() : '');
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
    for (const entry of [...BASE_ENTRIES, ...this.custom.map(item => ({ id: item.id, label: item.label?.[language()] || item.label?.fr || item.id, group: 'Fonds personnalisés' }))]) {
      if (!groups.has(entry.group)) groups.set(entry.group, el('optgroup', { label: t(entry.group) }));
      groups.get(entry.group).append(el('option', { value: entry.id, textContent: entry.label }));
    }
    ui.sceneSelect.replaceChildren(...groups.values());
    if (this.doc) ui.sceneSelect.value = this.doc.id;
    this.showSceneName();
  },
  showSceneName() {
    if (!this.doc) return;
    ui.sceneName.textContent = this.sceneEntries().find(item => item.id === this.doc.id)?.label ?? (this.doc.label[language()] || this.doc.label.fr || this.doc.id);
  },

  sceneEntries() {
    return [...BASE_ENTRIES.map(item => ({ ...item, builtin: true })), ...this.custom.map(item => ({ id: item.id, label: item.label?.[language()] || item.label?.fr || item.id, group: 'Fonds personnalisés', builtin: false, base: item.base }))];
  },
  async readOrCreate(id) {
    if (id === this.doc.id) return clone(this.doc);
    return (await api.readScene(id)) ?? createSceneData({ id, ...(isBaseId(id) ? {} : { base: 'empty', label: id }) });
  },
  async duplicateScene(id) {
    try { await this.duplicateVersion(clone(validateSceneData(await this.readOrCreate(id)))); }
    catch (error) { setStatus(ui, error.message, 'error'); }
  },
  async renameScene(id) {
    const entry = this.sceneEntries().find(item => item.id === id);
    const answer = await openDialog(ui, { title: t('Renommer la scène'), fields: [{ name: 'label', label: t('Nom affiché'), value: entry?.label ?? id }], confirm: 'Renommer' });
    const label = answer?.label.trim().slice(0, 80);
    if (!label) return;
    try {
      // La scène ouverte est renommée dans le document (annulable) ; l'autre directement sur le disque.
      if (id === this.doc.id) { this.mutate(doc => { doc.label.fr = label; }, 'meta'); await this.save(); }
      else {
        const data = await this.readOrCreate(id);
        await api.saveScene(validateSceneData({ ...data, label: { ...data.label, fr: label } }));
      }
      await this.refreshSceneList();
    } catch (error) { setStatus(ui, error.message, 'error'); }
  },
  async removeScene(id) {
    if (id === this.doc.id) return this.confirmDeleteScene();
    const ok = await openDialog(ui, { title: t('Supprimer ce fond ?'), text: t('content/scenes/{id}.json et sa variante de précalcul seront supprimés.', { id }), confirm: t('Supprimer'), danger: true });
    if (!ok) return;
    try {
      const data = await this.readOrCreate(id);
      // La dernière version reste dans la corbeille.
      await this.keepVersion(id, json(data), 'moi', '');
      await api.deleteScene(id);
      this.histories.delete(id);
      await this.refreshSceneList();
      setStatus(ui, t('Fond supprimé. Il reste dans la corbeille de « Mes scènes ».'), 'success');
    } catch (error) { setStatus(ui, error.message, 'error'); }
  },

  async newScene() {
    if (!(await this.confirmLeave())) return;
    const taken = [...BASE_ENTRIES.map(item => item.id), ...this.custom.map(item => item.id), 'photo', 'empty'];
    const data = await openNewSceneDialog(ui, { custom: this.custom, taken });
    if (data) await this.createAndLoad(data);
  },

  // Scène reconstruite d'après une photo : scene.json devient un fond ordinaire, modifiable élément par élément.
  async importReconstruction(files, name) {
    if (!files.length || !(await this.confirmLeave())) return;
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
    const id = this.doc.id;
    await this.keepVersion(id, json(this.doc), 'moi', await this.thumbnail());
    try { await api.deleteScene(id); } catch (error) { setStatus(ui, error.message, 'error'); return; }
    this.lab = null; this.showLab(); this.histories.delete(id);
    this.doc = { ...this.doc }; this.saved = json(this.doc);
    await this.refreshSceneList();
    await this.loadScene('fireplace');
    this.histories.delete(id);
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
    ui.root.classList.toggle('trace-mode', tab === 'trace');
    if (tab !== 'scene') this.terrain?.leave();
    else if (this.libraryTab === 'terrain') renderLibrary(this, ui.library);
    ui.tabs.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.tab === tab)));
    this.trace?.setActive(tab === 'trace');
    this.studio?.applyPaused(true);
    if (this.modelsStale) this.rebuildScene();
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
    this.rebuildScene();
  },
  async rebuildScene() {
    this.modelsStale = false;
    if (!this.viewport || !this.doc) return;
    await whileLoading(t('Mise à jour des modèles…'), () => {
      this.viewport.apply(this.settingsFor(this.doc), this.doc, { rebuild: true });
      renderHierarchy(this, ui.hierarchy);
      renderInspector(this, ui.inspector);
    });
  },

  // Un modèle a changé dans un atelier : message, puis tables et scène mises à jour.
  modelNotice(event) {
    if (event.kind === 'model') { this.objectChanged(event); return; }
    if (!['create', 'save', 'rename', 'delete', 'restore'].includes(event.type)) return;
    const what = event.family ? `${event.family}/${event.id}` : event.id;
    setStatus(ui, t('Modèle « {what} » : {action}, disponible dans les scènes.', { what, action: t({ create: 'créé', save: 'enregistré', rename: 'renommé', delete: 'supprimé', restore: 'rétabli' }[event.type]) }), 'success');
    this.modelsChanged(event);
  },
  async drawTree(model) {
    if (this.frozen()) return;
    const view = this.studios.open('trees');
    await view.ready;
    // Le sapin de la scène, s'il figure dans la liste.
    if (model) await view.select(model).catch(error => console.warn('Sapin introuvable :', model, error));
  },
  openLibraries() { this.studios.open('libraries'); },

  // Atelier 3D et bibliothèques : la liste des modèles est relue ; « place » pose l'objet dans la scène.
  async objectChanged(event) {
    try {
      this.models = await api.listModels();
      renderLibrary(this, ui.library);
    } catch (error) { setStatus(ui, error.message, 'error'); return; }
    if (event.type === 'place') { this.setTab('scene'); this.placeModels([event.model]); }
    else this.rebuildScene();
  },

  // Avant / après : tant que B (ou le bouton) est maintenu, la vue montre l'état enregistré.
  // Le document courant n'est pas modifié ; seule la scène affichée est reconstruite.
  setCompare(held) {
    const before = this.compare, after = setHeld(before, held);
    if (after === before) return;
    if (held && (!this.saved || !this.viewport || !this.doc || isSplitOn(this.split) || this.splitBusy)) return;
    this.compare = after;
    const showing = isShowingBefore(after);
    // La sélection est mémorisée avant l'avant, puis reprise au relâchement (si l'élément existe encore).
    if (showing) this.keptSelection = this.selection ? { ...this.selection } : null;
    if (this.viewport && this.doc) {
      const shown = sceneToShow(after, { saved: JSON.parse(this.reference), current: this.doc });
      this.viewport.apply(this.settingsFor(shown), shown);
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
    if (!this.saved || !this.viewport || !this.doc || isShowingBefore(this.compare)) return;
    this.splitBusy = true;
    let image = null;
    this.keptSelection = this.selection ? { ...this.selection } : null;
    try {
      const saved = JSON.parse(this.reference);
      this.viewport.apply(this.settingsFor(saved), saved);
      image = await this.viewport.engine.captureStill(.92);
    } catch { image = null; }
    // La vue courante revient dans tous les cas (la capture ne doit pas rester à l'écran).
    this.viewport.apply(this.settingsFor(this.doc), this.doc);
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
ed.sceneBrowser = mountSceneBrowser(ed, ui);
ed.studios = createStudios(ui, { api, onChange: event => ed.modelNotice(event) });
mountTopbar(ed, ui);
mountRail(ed, ui);
ed.guide = mountOnboarding(ui);
ui.helpPanel.steps = () => ed.guide.restart();

// Niveau d'affichage : le CSS masque les contrôles de niveau supérieur (data-level) selon data-mode.
const editorMode = readEditorMode(localStorage);
function applyEditorMode(mode) {
  ui.root.dataset.mode = mode;
  ui.modeButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.editorMode === mode)));
  ui.modeHelp.textContent = t(EDITOR_MODE_HELP[mode]);
}
ui.modeButtons.forEach(button => button.addEventListener('click', () => {
  const mode = normalizeEditorMode(button.dataset.editorMode);
  writeEditorMode(localStorage, mode);
  applyEditorMode(mode);
}));
ui.exportJson.addEventListener('click', () => ed.exportJson());
applyEditorMode(editorMode);
// Raccourcis de gestion des éléments (en plus de ceux de shell.js, écoutés avant eux) :
Object.assign(ed, arrangeActions(ed, (text, level) => setStatus(ui, text, level)));
ed.terrain = mountTerrain(ed, ui, (text, level) => setStatus(ui, text, level));
ed.tasks = mountTasks(ed);
ed.garland = createGarlandTool(ed, { say: (text, level) => setStatus(ui, text, level) });
ed.fence = createPathTool(ed, { say: (text, level) => setStatus(ui, text, level) });
ed.river = createPathTool(ed, { say: (text, level) => setStatus(ui, text, level) }, 'river');
// G / R / S : déplacer, tourner, mettre à l'échelle (comme Blender ; W et E restent valables),
// H : masquer ou afficher la sélection, Ctrl+A : sélectionner tous les éléments ajoutés.
window.addEventListener('keydown', event => {
  if (ed.garland.active || ed.fence.active || ed.river.active || document.querySelector('dialog[open]')) return;
  // Les flèches ajustent la sélection pas à pas, selon la fonction choisie.
  if (ed.tab === 'scene' && ed.selection && ed.viewport?.steps.key(event)) { event.preventDefault(); event.stopImmediatePropagation(); return; }
  const mod = event.ctrlKey || event.metaKey, key = event.key.toLowerCase();
  const handled = () => { event.preventDefault(); event.stopImmediatePropagation(); };
  if (mod ? isTextEntry(document.activeElement) : takesLetters(document.activeElement)) return;
  if (mod && key === 'a') { handled(); ed.selectAll(); return; }
  // Presse-papiers des éléments ; le texte sélectionné dans la page garde Ctrl+C.
  if (mod && key === 'c' && !String(getSelection())) { handled(); ed.copy(); return; }
  if (mod && key === 'x') { handled(); ed.cut(); return; }
  if (mod && key === 'v') { handled(); ed.paste(); return; }
  if (mod && key === 'g') { handled(); if (event.shiftKey) ed.ungroup(); else ed.group(); return; }
  if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
    handled();
    const rect = ui.canvas.getBoundingClientRect();
    openObjectMenu(ed, ui, rect.left + rect.width / 2, rect.top + rect.height / 2);
    return;
  }
  if (event.key === 'Escape' && ed.cancelReplace()) { handled(); return; }
  const keys = ed.studio.prefs.keys;
  // Alt+G / R / S : remettre à zéro (touche physique : avec Alt, le Mac tape un autre caractère).
  const reset = !mod && event.altKey && ['translate', 'rotate', 'scale'].find(name => event.code === `Key${keys[name].toUpperCase()}`);
  if (reset && ed.selection) { handled(); ed.resetTransform(reset); return; }
  if (!mod && !event.altKey && event.shiftKey && key === 'd' && ed.selection) { handled(); ed.duplicate(); return; }
  if (mod || event.altKey) return;
  const action = actionOf(keys, key);
  if (['translate', 'rotate', 'scale'].includes(action)) { handled(); ed.setGizmo(action); }
  else if (action === 'hide') { handled(); ed.toggleHidden(); }
  else if (action === 'lock') { handled(); ed.toggleLock(); }
}, { capture: true });
// Avant / après : B maintenu ou bouton maintenu affichent l'état enregistré ; relâcher revient à l'après.
window.addEventListener('keydown', event => {
  if (actionOf(ed.studio.prefs.keys, event.key) !== 'compare' || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  if (takesLetters(document.activeElement) || document.querySelector('dialog[open]')) return;
  event.preventDefault(); ed.setCompare(true);
});
window.addEventListener('keyup', event => { if (actionOf(ed.studio.prefs.keys, event.key) === 'compare') ed.setCompare(false); });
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
const titleModes = keys => ui.modes.forEach((button, i) => {
  button.title = `${t(['Déplacer', 'Tourner', 'Mettre à l’échelle'][i])} (${keys[['translate', 'rotate', 'scale'][i]].toUpperCase()})`;
});
titleModes(ed.studio.prefs.keys);
// Paramètres modifiés : bande, raccourcis et favoris suivent sans recharger la page.
let knownFavorites = createMarks(localStorage, 'favorites').list().join();
ed.onPrefs = prefs => {
  ed.applyRail?.(prefs);
  titleModes(prefs.keys);
  const favorites = createMarks(localStorage, 'favorites').list().join();
  if (favorites !== knownFavorites && ed.doc) renderLibrary(ed, ui.library);
  knownFavorites = favorites;
};
ui.helpClose.addEventListener('click', () => ed.studio.setPrefs({ ...ed.studio.prefs, showHelp: false }));
// Clic droit dans la hiérarchie : le même menu que dans la vue.
ui.hierarchy.addEventListener('contextmenu', event => {
  const row = event.target.closest('.ed-row');
  if (!row || (!row.dataset.element && !row.dataset.base)) return;
  event.preventDefault();
  contextSelect(ed, row.dataset.element ? { kind: 'element', id: row.dataset.element } : { kind: 'base', name: row.dataset.base });
  openObjectMenu(ed, ui, event.clientX, event.clientY);
});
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
  if (!ed.lab) writeRecovery(ed.doc);
  else if (ed.lab.base !== ed.saved) writeRecovery(JSON.parse(ed.lab.base));
  event.preventDefault();
  event.returnValue = '';
});

// Sans scène dans l'adresse : la cheminée, ou la dernière ouverte si elle existe encore.
const startPrefs = ed.studio.prefs;
let lastScene = null;
try { lastScene = localStorage.getItem('winterlight.editor.lastScene'); } catch { /* stockage indisponible */ }
const startId = startPrefs.startScene === 'last' && [...ui.sceneSelect.options].some(option => option.value === lastScene) ? lastScene : 'fireplace';
await ed.loadScene(requested && /^[a-z0-9-]+$/.test(requested) ? requested : startId);
// Assistant IA : monté une fois la scène chargée (tools/ai/, docs/assistant-ia.md).
ed.catalog = mountModelCatalog(ed, ui);
ed.mountains = mountMountainEditor(ed, ui);
// Écran de chargement pendant les compilations : dans le navigateur comme dans l'application.
mountBusy(ui.canvas.parentElement, () => ed.viewport?.engine);
if (!isNative()) {
  if (featureReleased('assistant')) mountAiPanel(ed, ui);
  watchScene(ed, { read: id => api.readScene(id), say: (text, level) => setStatus(ui, text, level) });
  mountSide(ui);
  if (featureReleased('trace')) ed.trace = mountTracePanel(ed, ui);
}
else ui.tabs[1].hidden = true;
// Une seule bibliothèque à l'usage : les mêmes onglets dans chacune de ses fenêtres.
ed.libraries = { models: () => ed.catalog.open(),
  files: () => { ed.shelfCategory = 'files'; ed.showLibrary('add'); ui.library.querySelector('.ed-import')?.scrollIntoView({ block: 'center' }); } };
if (requestedTab === 'trace' && ed.trace) ed.setTab('trace');
// Choix de démarrage des paramètres.
if (startPrefs.startRubric === 'none') ui.root.classList.add('rail-closed');
else if (startPrefs.startRubric !== 'add' && !startPrefs.railHidden.includes(startPrefs.startRubric)) ed.showLibrary(startPrefs.startRubric);
if (startPrefs.startTool !== 'translate') ed.setGizmo(startPrefs.startTool);
if (startPrefs.startSnap) ui.snap.click();
if (startPrefs.startAssistant) ui.root.querySelector('.ai-toggle')?.click();

// « Annuler » est retrouvé après fermeture.
keepOnExit(() => [...[...ed.histories].map(([id, kept]) => [`scene.${id}`, kept.history, kept.present]),
  ...(ed.doc ? [[`scene.${ed.doc.id}`, ed.history, JSON.stringify(ed.doc)]] : [])]);
