// « Personnaliser » le décor de la scène (cheminée, sol, tapis, ciel…) : mêmes gestes que pour un
// élément. Le choix et les réglages sont enregistrés dans la scène (settings[famille] et
// settings.decorOverrides[famille]), sans créer de fichier de modèle.
import { COMPONENT_FAMILIES, COMPONENT_PRESETS, READ_BY_BUILDERS, resolveComponent, validateComponentModel } from '../component-models.js';
import { pickTargets } from '../pick-target.js';
import { isBaseId, uniqueId } from '../scene-data.js';
import { openDialog } from './shell.js';
import { defaults, profiles, validateSettings } from '../settings.js';
import { t } from '../i18n.js';
import { el, field } from './fields.js';
import { createPreview } from './decor-preview.js';
import { localizeOptions } from './panels.js';
import { History } from './state.js';
import './furniture-builder.css';
import './library-dialogs.css';

// Objets que montre l'image d'un modèle, quand la vue entière les rendrait trop petits.
const SUBJECT = { treeTopperModel: /^tree-(design-)?topper/, treeStandModel: /^tree-(stand|bases|skirt)/, treeTrimModel: /^decorated-tree/,
  treeGarlandModel: /^decorated-tree/, candleModel: /^candle/, garlandModel: /^garland/, logModel: /^(burning-logs|ember-bed)/, flameModel: /^fire$/,
  basketModel: /^(log-basket|wicker|crate|spare-logs)/, giftModel: /^gifts/ };
const TREE_FAMILIES = ['treeStandModel', 'treeTrimModel', 'treeGarlandModel', 'treeTopperModel'];
const sceneOf = doc => isBaseId(doc.id) ? doc.id : doc.base;
// Images des modèles, gardées jusqu'à la fermeture de l'éditeur.
const pictures = new Map();
// Les surfaces de la pièce ne sont pas au centre de la vue : partie montrée par leur image.
const FOCUS = { floorModel: [.2, .84, .34], wallModel: [.13, .32, .36], baseboardModel: [.14, .68, .2] };

// Familles réglables dans cette scène.
export const decorFamilies = doc => Object.entries(COMPONENT_FAMILIES)
  .filter(([family, spec]) => spec.scenes.includes(sceneOf(doc)) && READ_BY_BUILDERS[family].length).map(([family]) => family);

// Familles correspondant à un objet touché dans la vue (ses noms, de l'objet vers la racine).
export function familiesOfObject(doc, object) {
  const names = [];
  for (let node = object; node; node = node.parent) names.push(node.name);
  const control = pickTargets(names)?.control;
  const wanted = ['treeModel', 'ornamentPalette', 'lightColor'].includes(control) ? TREE_FAMILIES : [control];
  const available = decorFamilies(doc);
  return wanted.filter(family => available.includes(family));
}

export const familyLabel = family => t(COMPONENT_FAMILIES[family].label);

export function openDecorCustomizer(ed, ui, family, api) {
  const spec = COMPONENT_FAMILIES[family], doc = ed.doc, scene = sceneOf(doc);
  const initial = {
    model: doc.settings[family] ?? ed.baseSettings[family],
    params: structuredClone(doc.settings.decorOverrides?.[family] ?? {})
  };
  let state = structuredClone(initial), history = new History(), preview = null, timer = 0, reframe = true, shooting = true;
  let modelsOpen = false, modelQuery = '';

  const button = (text, kind = 'secondary') => el('button', { type: 'button', className: `ed-button ${kind}`, textContent: text });
  const close = button(t('Fermer')), apply = button(t('Appliquer'), 'primary'), reset = button(t('Revenir aux réglages d’origine'));
  const undo = button('↶'), redo = button('↷');
  // Modèles à soi : gardés dans content/components, proposés dans toutes les scènes.
  const keep = button(t('Garder comme modèle…')), update = button(t('Mettre à jour le modèle')), rename = button(t('Renommer…')), remove = button(t('Supprimer'), 'danger');
  const mine = el('div', { className: 'fb-views' }, keep, update, rename, remove);
  const modelActions = el('details', { className: 'fb-more-actions' }, el('summary', { textContent: t('Gérer les modèles') }), mine);
  undo.title = t('Annuler (Ctrl+Z)'); redo.title = t('Rétablir (Ctrl+Y)');
  const stage = el('div', { className: 'fb-stage te-stage' });
  const recenter = button(t('Recadrer')), overview = button(t('Vue de la scène'));
  const status = el('p', { className: 'fb-hint', role: 'status', textContent: t('Construction de la scène…') });
  const form = el('div', { className: 'fb-form' });
  const cover = el('div', { className: 'dc-cover', textContent: t('Préparation des images…') });
  stage.append(cover);
  const title = `${t('Personnaliser')} · ${familyLabel(family)}`;
  const dialog = el('dialog', { className: 'ab-dialog fb-dialog ed-customize-decor', ariaLabel: title },
    el('header', { className: 'ab-head' }, el('h2', { textContent: title }), close),
    el('div', { className: 'fb-studio' },
      el('div', { className: 'fb-view' }, stage, el('div', { className: 'fb-views' }, recenter, overview), status),
      el('div', { className: 'fb-side' }, form, modelActions,
        el('div', { className: 'ed-actions' }, undo, redo, apply),
        el('details', { className: 'fb-more-actions' }, el('summary', { textContent: t('Autres actions') }),
          el('div', { className: 'ed-actions' }, reset)))));
  ui.root.append(dialog);

  // La scène de la vue, avec un modèle et ses réglages.
  const settingsFor = (model, params) => validateSettings({ ...defaults, ...profiles.balanced, ...doc.settings, scene, onboarded: true, fps: 30,
    automatic: false, language: 'fr', renderMode: 'realtime', maxPixels: 2.5, [family]: model,
    decorOverrides: { ...doc.settings.decorOverrides, [family]: params } });
  const baseOf = model => resolveComponent(family, model).base;
  const pictureKey = model => `${scene}/${family}/${model}`;
  // Le moteur doit tourner avant le premier cadrage : à l'arrêt, la caméra et le rendu se relanceraient en boucle.
  function ready() {
    if (!preview) {
      preview = createPreview(stage, { onError: message => { status.textContent = message; }, onBuilt: () => { status.textContent = t('Glissez pour tourner, molette pour zoomer.'); } });
      preview.setRunning(true);
    }
    return preview;
  }

  function show() {
    clearTimeout(timer);
    // Pendant la prise des images, le choix en cours est montré à la fin.
    if (shooting) return;
    timer = setTimeout(() => {
      if (!dialog.open) return;
      if (ready().show(settingsFor(state.model, state.params), { reframe }) && reframe) { reframe = false; preview.frame(family, baseOf(state.model)); }
    }, 60);
  }

  const modelIds = () => COMPONENT_PRESETS[family].map(preset => preset.id);
  // Réglages complets du modèle affiché, sans les valeurs d'origine.
  const paramsNow = () => Object.fromEntries(Object.entries({ ...resolveComponent(family, state.model).params, ...state.params })
    .filter(([key, value]) => value !== spec.params[key]?.default));

  async function save(definition, created) {
    validateComponentModel(family, definition);
    await (created ? api.createComponent : api.saveComponent)(family, definition);
    await reload();
  }
  async function reload() {
    await ed.modelsChanged({ family, catalog: await api.listComponents() });
  }
  // Une action sur les fichiers : message en cas d'échec, puis liste et images refaites.
  async function manage(task) {
    try {
      await task();
      for (const id of [...pictures.keys()]) if (id.startsWith(`${scene}/${family}/`)) pictures.delete(id);
      history = new History();
      shooting = true; stage.append(cover); draw();
      await shoot();
    } catch (error) { status.textContent = `${error.message}${error.details ? ` — ${error.details.join(' ; ')}` : ''}`; }
  }
  const askName = (title, value) => openDialog(ui, { title, confirm: t('Enregistrer'), fields: [{ name: 'label', label: t('Nom'), value }] });

  keep.addEventListener('click', async () => {
    const answer = await askName(t('Garder comme modèle'), t('Mon modèle'));
    const label = answer?.label.trim();
    if (!label) return;
    const id = uniqueId(label, ['none', ...modelIds()]);
    manage(async () => {
      const params = paramsNow();
      await save({ id, name: { fr: label.slice(0, 80) }, base: baseOf(state.model), ...(Object.keys(params).length ? { params } : {}) }, true);
      state = { model: id, params: {} };
    });
  });
  update.addEventListener('click', () => manage(async () => {
    const { id, name, base } = resolveComponent(family, state.model), params = paramsNow();
    await save({ id, name, base, ...(Object.keys(params).length ? { params } : {}) }, false);
    state = { model: id, params: {} };
  }));
  rename.addEventListener('click', async () => {
    const { id, name, base, params } = resolveComponent(family, state.model);
    const answer = await askName(t('Renommer le modèle'), name.fr);
    const label = answer?.label.trim();
    if (!label) return;
    const own = Object.fromEntries(Object.entries(params).filter(([key, value]) => value !== spec.params[key]?.default));
    manage(() => save({ id, name: { ...name, fr: label.slice(0, 80) }, base, ...(Object.keys(own).length ? { params: own } : {}) }, false));
  });
  remove.addEventListener('click', async () => {
    const { id, builtin, base } = resolveComponent(family, state.model);
    const ok = await openDialog(ui, { title: t(builtin ? 'Rétablir l’original ?' : 'Supprimer ce modèle ?'), danger: true, confirm: t(builtin ? 'Rétablir' : 'Supprimer'),
      text: t('Le fichier sera supprimé de content/. Les scènes qui l’utilisent reprendront le modèle d’origine.') });
    if (ok) manage(async () => {
      await api.deleteComponent(family, id);
      await reload();
      state = { model: builtin ? id : base, params: {} };
    });
  });

  // Une image par modèle, prise avec l'aperçu ; « sans » en dernier, au même cadrage.
  async function shoot() {
    const missing = modelIds().filter(id => !pictures.has(pictureKey(id))).sort((a, b) => (a === 'none') - (b === 'none'));
    // « Sans » n'a plus d'objet à situer : il garde le cadrage du précédent.
    let first = true, place = FOCUS[family];
    for (const id of missing) {
      await new Promise(done => setTimeout(done, 30));
      if (!dialog.open) return;
      if (!ready().show(settingsFor(id, {}), { reframe: first })) break;
      first = false;
      if (id !== 'none') preview.frame(family, baseOf(id));
      if (SUBJECT[family]) place = preview.locate(SUBJECT[family]) ?? place;
      const picture = await preview.capture(240, place);
      if (!dialog.open) return;
      pictures.set(pictureKey(id), picture);
      const image = form.querySelector(`[data-model="${id}"] img`);
      if (image) image.src = picture;
    }
    shooting = false; reframe = true; cover.remove();
    show();
  }

  function change(apply_, group) {
    history.record(JSON.stringify(state), group);
    apply_();
    draw(); show();
  }
  function travel(way) {
    const previous = history[way](JSON.stringify(state));
    if (previous === null) return;
    state = JSON.parse(previous);
    draw(); show();
  }

  function draw() {
    const scroll = form.scrollTop, chosen = resolveComponent(family, state.model);
    const models = el('div', { className: 'dc-grid', role: 'group', ariaLabel: t('Modèles') }, ...[...new Set([...modelIds(), state.model])].map(id => {
      const name = t(resolveComponent(family, id).name.fr), image = el('img', { alt: '', draggable: false });
      if (pictures.get(pictureKey(id))) image.src = pictures.get(pictureKey(id));
      const node = el('button', { type: 'button', className: 'mc-card', ariaPressed: String(id === state.model) }, image, el('strong', { textContent: name }));
      node.dataset.model = id;
      node.dataset.modelSearch = name.toLocaleLowerCase();
      node.hidden = !!modelQuery && !node.dataset.modelSearch.includes(modelQuery.toLocaleLowerCase());
      // Un autre modèle repart de ses propres réglages.
      node.addEventListener('click', () => change(() => { state = { model: id, params: {} }; reframe = true; }));
      return node;
    }));
    const search = el('input', { type: 'search', className: 'fb-model-search', value: modelQuery,
      placeholder: t('Rechercher un modèle…'), ariaLabel: t('Rechercher un modèle') });
    search.addEventListener('input', () => {
      modelQuery = search.value.trim();
      for (const card of models.querySelectorAll('[data-model-search]')) {
        card.hidden = !!modelQuery && !card.dataset.modelSearch.includes(modelQuery.toLocaleLowerCase());
      }
    });
    const modelPicker = el('details', { className: 'fb-model-picker', open: modelsOpen },
      el('summary', { textContent: t('Modèle : {name} · {count} disponibles', { name: t(chosen.name.fr), count: models.children.length }) }), search, models);
    modelPicker.addEventListener('toggle', () => { modelsOpen = modelPicker.open; });
    const fields = Object.entries(spec.params).filter(([key]) => READ_BY_BUILDERS[family].includes(key)).map(([key, rule]) => {
      const own = chosen.params[key] ?? rule.default;
      const set = value => change(() => { if (value === own) delete state.params[key]; else state.params[key] = value; }, key);
      const options = { label: rule.label, defaultValue: own, onReset: () => set(own), onCommit: set };
      const value = state.params[key] ?? own;
      if (rule.type === 'enum') return localizeOptions(field(key, { type: 'enum', values: rule.values }, value, options), key);
      return field(key, rule, value, options);
    });
    form.replaceChildren(modelPicker, ...(state.model === 'none' ? [] : [el('h3', { textContent: t('Réglages') }), ...fields]));
    form.scrollTop = scroll;
    mine.hidden = state.model === 'none';
    modelActions.hidden = state.model === 'none';
    update.hidden = !chosen.custom || !Object.keys(state.params).length;
    rename.hidden = remove.hidden = !chosen.custom;
    remove.textContent = t(chosen.builtin ? 'Rétablir l’original' : 'Supprimer');
    undo.disabled = !history.canUndo; redo.disabled = !history.canRedo;
  }

  apply.addEventListener('click', () => {
    ed.mutate(d => {
      d.settings[family] = state.model;
      // Régler les suspensions, la guirlande ou le cimier d'origine remplace la décoration dessinée.
      if (['treeTrimModel', 'treeGarlandModel', 'treeTopperModel'].includes(family)) { delete d.settings.treeDesign; d.settings.treeDecor = 'origin'; }
      const all = { ...d.settings.decorOverrides };
      if (Object.keys(state.params).length) all[family] = structuredClone(state.params); else delete all[family];
      if (Object.keys(all).length) d.settings.decorOverrides = all; else delete d.settings.decorOverrides;
    }, 'settings');
    dialog.close();
  });
  reset.addEventListener('click', () => change(() => { state = structuredClone(initial); reframe = true; }));
  undo.addEventListener('click', () => travel('undo'));
  redo.addEventListener('click', () => travel('redo'));
  recenter.addEventListener('click', () => preview?.frame(family, resolveComponent(family, state.model).base));
  overview.addEventListener('click', () => preview?.sceneView());
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('keydown', event => {
    event.stopPropagation();
    const letter = event.key.toLowerCase();
    if (!(event.ctrlKey || event.metaKey) || (letter !== 'z' && letter !== 'y') || event.target.matches('input[type=text]')) return;
    event.preventDefault();
    travel(letter === 'y' || event.shiftKey ? 'redo' : 'undo');
  });
  dialog.addEventListener('close', event => { if (event.target !== dialog) return; clearTimeout(timer); preview?.dispose(); preview = null; dialog.remove(); });

  dialog.showModal();
  draw();
  shoot().catch(error => { console.warn('Images des modèles impossibles :', error); shooting = false; cover.remove(); show(); });
}
