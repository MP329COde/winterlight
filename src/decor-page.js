// Page « Décor » de l'application : chaque élément de la scène se règle, se masque ou s'ajoute, les
// guirlandes se tracent d'un clic dans l'aperçu et les objets du décor se recolorent. Les données et leur
// validation sont dans scene-custom.js ; rien n'est écrit dans les fichiers de scène.
import './decor-page.css';
import * as THREE from 'three';
import { t } from './i18n.js';
import { ELEMENT_TYPES, TEXTURES, TEXTURE_LABELS, overlayKey } from './scene-data.js';
import { sceneDataFor } from './scene-registry.js';
import { describeParams } from './creator-logic.js';
import { GARLAND_PRESETS, applyPreset } from './garland-presets.js';
import { planGarland } from './ai/garland.js';
import { TREE_MODELS, crownRadius } from './tree-models.js';
import { defaults } from './settings.js';
import { customOf, editedElement, uniqueAddedId, withCustom, withoutScene, MAX_ADDED } from './scene-custom.js';
import { pickAt, surfaceAt } from './scene-view.js';

const esc = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const option = (value, label, selected) => `<option value="${esc(value)}"${selected ? ' selected' : ''}>${esc(label)}</option>`;
const round = value => Math.round(value * 1000) / 1000 || 0;
const typeLabel = type => t(ELEMENT_TYPES[type].label);
const TURNS = 4, TREE_POINTS = 64;
// Retouches d'un objet du décor (hors couleur et visibilité) : clé, libellé, bornes, pas, valeur neutre.
const LOOKS = [['roughness', 'Rugosité', 0, 1, .05, .8], ['metalness', 'Aspect métal', 0, 1, .05, 0], ['scale', 'Taille', .1, 4, .05, 1], ['turn', 'Orientation (°)', -180, 180, 5, 0]];
const NUDGES = [[0, 'Gauche – droite'], [1, 'Bas – haut'], [2, 'Fond – avant']];

// Un champ par réglage du type ; data-key sert à relire la saisie.
function fieldHtml(field, value) {
  const label = esc(t(field.label)), key = esc(field.key);
  if (field.kind === 'bool') return `<label class="setting-row"><span><strong>${label}</strong></span><input type="checkbox" role="switch" data-key="${key}"${value ? ' checked' : ''} /></label>`;
  if (field.kind === 'enum') return `<label class="field">${label}<select data-key="${key}">${field.options.map(o => option(o.value, t(o.label), o.value === value)).join('')}</select></label>`;
  if (field.kind === 'color') return `<label class="field decor-color">${label}<input type="color" data-key="${key}" value="${esc(value)}" /></label>`;
  if (field.kind === 'set') return `<fieldset class="field decor-set"><legend>${label}</legend>${field.options.map(o =>
    `<label class="decor-chip"><input type="checkbox" data-key="${key}" data-item="${esc(o.value)}"${value.includes(o.value) ? ' checked' : ''} /><span>${esc(t(o.label))}</span></label>`).join('')}</fieldset>`;
  if (field.kind === 'colors') return `<fieldset class="field decor-set"><legend>${label}</legend>${value.map((hex, i) =>
    `<input type="color" data-key="${key}" data-index="${i}" value="${esc(hex)}" aria-label="${esc(t('Couleur {n}', { n: i + 1 }))}" />`).join('')}
    <button type="button" class="decor-mini" data-color-add="${key}" aria-label="${esc(t('Ajouter une couleur'))}"${value.length >= 12 ? ' disabled' : ''}>+</button>
    <button type="button" class="decor-mini" data-color-remove="${key}" aria-label="${esc(t('Retirer la dernière couleur'))}"${value.length ? '' : ' disabled'}>−</button></fieldset>`;
  return `<label class="field">${label} <output>${esc(value)}</output><input type="range" data-key="${key}" min="${field.min}" max="${field.max}" step="${field.step}" value="${esc(value)}" /></label>`;
}
const slider = (label, attribute, min, max, step, value) => `<label class="field">${esc(t(label))} <output>${value}</output><input type="range" ${attribute} min="${min}" max="${max}" step="${step}" value="${value}" /></label>`;

export function initDecorPage({ section, preview, canvas, getSettings, getEngine, patch, onPage }) {
  const $ = selector => section.querySelector(selector);
  const listBox = $('[data-decor-list]'), editor = $('[data-decor-editor]'), objectsBox = $('[data-decor-objects]'), status = $('[data-decor-status]');
  const typeSelect = $('[data-decor-type]'), presetSelect = $('[data-decor-preset]'), bar = $('[data-decor-bar]');
  let selected = null, mode = null, points = [], rendered = '', language = '';

  const say = (text, vars) => { status.textContent = text ? t(text, vars) : ''; };
  const custom = () => customOf(getSettings());
  const change = work => patch({ sceneCustom: withCustom(getSettings().sceneCustom, getSettings(), work) });
  // Éléments de la scène (composés ou ajoutés), tels qu'ils sont dessinés.
  function elements() {
    const { edits, added } = custom();
    return [...(sceneDataFor(getSettings())?.elements ?? []).map(element => ({ element, mine: false })), ...(added ?? []).map(element => ({ element, mine: true }))]
      .map(({ element, mine }) => ({ element: editedElement(element, edits?.[element.id]), mine, edited: !!edits?.[element.id] }));
  }
  const find = id => elements().find(item => item.element.id === id);
  // Une retouche s'écrit dans l'élément lui-même s'il a été ajouté ici, sinon par-dessus l'original.
  function edit(id, work) {
    change(scene => {
      const own = scene.added.find(element => element.id === id);
      if (own) { work.own(own); return; }
      scene.edits[id] ??= {};
      work.other(scene.edits[id]);
    });
  }
  const setParams = (id, params) => edit(id, { own: el => Object.assign(el.params, params), other: item => { item.params = { ...item.params, ...params }; } });

  function add(element) {
    if ((custom().added?.length ?? 0) >= MAX_ADDED) { say('Cette scène a atteint son nombre maximal d’ajouts.'); return; }
    const id = uniqueAddedId(element.type, elements().map(item => item.element));
    selected = id;
    change(scene => scene.added.push({ rotation: [0, 0, 0], scale: [1, 1, 1], ...element, id }));
  }
  const garland = (position, params) => {
    const full = { ...ELEMENT_TYPES.stringlights.defaults, ...params };
    add({ type: 'stringlights', position, params: presetSelect.value ? applyPreset(full, presetSelect.value) : full });
  };

  // Sapin décoré de la scène affichée, s'il y en a un.
  function decoratedTree() {
    const tree = getEngine()?.scene?.getObjectByName('decorated-tree');
    for (let node = tree; node; node = node.parent) if (!node.visible) return null;
    return tree ?? null;
  }
  // Guirlande en spirale qui suit la silhouette du modèle de sapin, réglable comme les autres.
  function dressTree() {
    const tree = decoratedTree(), trunk = tree?.getObjectByName('tree-trunk');
    if (!trunk) return;
    const model = TREE_MODELS.find(item => item.id === getSettings().treeModel) ?? TREE_MODELS[0], height = trunk.geometry.parameters.height;
    tree.updateWorldMatrix(true, false);
    const world = Array.from({ length: TREE_POINTS }, (_, i) => {
      const u = i / (TREE_POINTS - 1), y = .2 + .66 * u, r = .88 * height * crownRadius(model, y), angle = u * TURNS * Math.PI * 2;
      return tree.localToWorld(new THREE.Vector3(Math.cos(angle) * r, y * height, Math.sin(angle) * r)).toArray().map(round);
    });
    const first = world[0];
    patch({ treeGarlandModel: 'none' });
    garland(first, { points: world.map(p => p.map((v, k) => round(v - first[k]))), sag: 0, segments: [], density: 6, bulbSize: .7, halo: .5, glow: .8 });
    say('Sapin habillé : réglez la guirlande ci-dessous.');
  }

  // ——— Affichage ———
  function renderList() {
    const items = elements();
    if (selected && !items.some(item => item.element.id === selected)) selected = null;
    listBox.innerHTML = items.length ? items.map(({ element, mine, edited }) => `<li><button type="button" data-select="${esc(element.id)}" aria-pressed="${element.id === selected}">
      <span>${esc(element.name || typeLabel(element.type))}</span><small>${esc(mine ? t('Ajouté') : edited ? t('Modifié') : typeLabel(element.type))}${element.hidden ? ` · ${esc(t('Masqué'))}` : ''}</small></button></li>`).join('')
      : `<li class="hint">${esc(t('Cette scène n’a pas encore d’élément réglable : ajoutez-en un.'))}</li>`;
    // La guirlande composée avec la cheminée figure aussi dans la liste : un clic la rend entièrement réglable.
    if (hasMantel()) listBox.insertAdjacentHTML('afterbegin', `<li><button type="button" data-mantel><span>${esc(t('Guirlande de cheminée'))}</span><small>${esc(t('Personnaliser'))}</small></button></li>`);
  }
  function renderEditor() {
    const item = selected && find(selected);
    if (!item) { editor.innerHTML = `<p class="hint">${esc(t('Choisissez un élément dans la liste, ou cliquez « Choisir dans l’aperçu ».'))}</p>`; return; }
    const { element, mine } = item, delta = custom().edits?.[element.id] ?? {};
    const fields = describeParams(element.type).filter(field => !(element.type === 'stringlights' && element.params.points?.length > 1 && ['length', 'swags'].includes(field.key)));
    const offsets = mine ? element.position : delta.offset ?? [0, 0, 0];
    editor.innerHTML = `<h3>${esc(element.name || typeLabel(element.type))}</h3>
      <label class="setting-row"><span><strong>${esc(t('Affiché'))}</strong></span><input type="checkbox" role="switch" data-shown${element.hidden ? '' : ' checked'} /></label>
      ${element.type === 'stringlights' ? `<div class="decor-presets" role="group" aria-label="${esc(t('Préréglages'))}">${GARLAND_PRESETS.map(preset =>
        `<button type="button" data-preset="${preset.id}"><i aria-hidden="true" style="--a:${preset.swatch[0]};--b:${preset.swatch[1]};--c:${preset.swatch[2]}"></i>${esc(t(preset.label))}</button>`).join('')}</div>` : ''}
      <details class="decor-group" open><summary>${esc(t('Place et taille'))}</summary><div class="decor-fields">
        ${NUDGES.map(([axis, label]) => slider(label, `data-axis="${axis}"`, mine ? round(offsets[axis] - 6) : -6, mine ? round(offsets[axis] + 6) : 6, .05, offsets[axis])).join('')}
        ${slider('Taille', 'data-size', .1, 4, .05, mine ? element.scale[0] : delta.scale ?? 1)}
        ${slider('Orientation (°)', 'data-turn', -180, 180, 5, mine ? element.rotation[1] : delta.turn ?? 0)}
      </div></details>
      <details class="decor-group" open><summary>${esc(t('Apparence'))}</summary><div class="decor-fields">${fields.map(field => fieldHtml(field, element.params[field.key] ?? field.default)).join('')}</div></details>
      <div class="decor-actions">
        <button type="button" class="button secondary" data-duplicate>${esc(t('Dupliquer'))}</button>
        ${element.type === 'stringlights' ? `<button type="button" class="button secondary" data-apply-all>${esc(t('Appliquer ce style à toutes les guirlandes'))}</button>` : ''}
        ${mine ? `<button type="button" class="button secondary" data-remove>${esc(t('Retirer'))}</button>` : `<button type="button" class="button secondary" data-restore${item.edited ? '' : ' disabled'}>${esc(t('Valeurs d’origine'))}</button>`}
      </div>`;
  }
  const hasMantel = () => !!getEngine()?.scene?.getObjectByName('garland') && !custom().objects?.garland?.hidden;
  function renderObjects() {
    const objects = Object.entries(custom().objects ?? {});
    objectsBox.innerHTML = objects.map(([name, item]) => `<li data-object="${esc(name)}"><span>${esc(name)}</span>
      <input type="color" data-tint value="${esc(item.color ?? '#b9603a')}" aria-label="${esc(t('Couleur'))}" />
      <label><input type="checkbox" data-object-hidden${item.hidden ? ' checked' : ''} /> ${esc(t('Masqué'))}</label>
      <button type="button" class="decor-mini" data-object-reset aria-label="${esc(t('Valeurs d’origine'))}">↺</button>
      <details class="decor-group decor-object-more"><summary>${esc(t('Matière et place'))}</summary><div class="decor-fields">
        <label class="setting-row"><span><strong>${esc(t('Couleur unie, sans texture'))}</strong></span><input type="checkbox" role="switch" data-object-plain${item.plain ? ' checked' : ''} /></label>
        <label class="field">${esc(t('Matière'))}<select data-object-texture>${TEXTURES.map(name => option(name, t(name === 'none' ? 'D’origine' : TEXTURE_LABELS[name]), name === (item.texture ?? 'none'))).join('')}</select></label>
        ${item.texture ? slider('Répétition du motif', 'data-object-look="repeat"', .5, 20, .5, item.repeat ?? 2) : ''}
        ${NUDGES.map(([axis, label]) => slider(label, `data-object-axis="${axis}"`, -6, 6, .05, item.offset?.[axis] ?? 0)).join('')}
        ${LOOKS.map(([key, label, min, max, step, neutral]) => slider(label, `data-object-look="${key}"`, min, max, step, item[key] ?? neutral)).join('')}
      </div></details></li>`).join('');
  }

  // Redessine seulement si la scène ou la personnalisation a changé : un curseur en cours garde la main.
  function sync(force = false) {
    const settings = getSettings(), lang = document.documentElement.lang;
    // La scène 3D arrive après l'interface : ce qu'elle contient (sapin, cheminée) fait partie de la clé.
    const key = `${overlayKey(settings)}|${lang}|${JSON.stringify(custom())}|${selected}|${mode}|${getEngine()?.scene?.uuid}|${!!decoratedTree()}|${hasMantel()}|${settings.treeLights}`;
    if (!force && key === rendered) return;
    rendered = key;
    if (language !== lang) {
      language = lang;
      typeSelect.innerHTML = Object.keys(ELEMENT_TYPES).filter(type => type !== 'model' && !ELEMENT_TYPES[type].hidden).map(type => option(type, typeLabel(type))).sort((a, b) => a.replace(/<[^>]+>/g, '').localeCompare(b.replace(/<[^>]+>/g, ''), lang)).join('');
      presetSelect.innerHTML = option('', t('Guirlande simple')) + GARLAND_PRESETS.map(preset => option(preset.id, t(preset.label))).join('');
    }
    const tree = decoratedTree();
    $('[data-tree]').hidden = !tree;
    $('[data-tree-lights]').checked = settings.treeLights !== false;
    const active = document.activeElement;
    if (active?.type === 'range' && editor.contains(active)) { renderList(); renderObjects(); return; }
    if (active?.type === 'range' && objectsBox.contains(active)) { renderList(); renderEditor(); return; }
    // Les volets « Matière et place » ouverts le restent après reconstruction.
    const open = [...objectsBox.querySelectorAll('details[open]')].map(node => node.closest('[data-object]').dataset.object);
    // Le focus revient au même contrôle après reconstruction.
    const focus = active && section.contains(active) ? ['data-key', 'data-item', 'data-index', 'data-select', 'data-preset', 'data-axis', 'data-object-axis', 'data-object-look', 'data-object-plain', 'data-object-texture'].filter(name => active.hasAttribute(name)).map(name => `[${name}="${CSS.escape(active.getAttribute(name))}"]`).join('') : '';
    renderList(); renderEditor(); renderObjects();
    for (const name of open) objectsBox.querySelector(`[data-object="${CSS.escape(name)}"] details`)?.setAttribute('open', '');
    $('.decor-toolbar [data-mantel]').hidden = !hasMantel();
    if (focus) section.querySelector(focus)?.focus({ preventScroll: true });
    bar.hidden = !mode;
    if (mode) bar.querySelector('[data-done]').hidden = mode !== 'draw';
  }

  // La guirlande du manteau laisse sa place à une guirlande au tracé identique, entièrement réglable.
  // Ses accroches sont données dans le repère de la cheminée (voir garlandCurve dans fireplace-scene.js).
  function replaceMantel() {
    const mantel = getEngine()?.scene?.getObjectByName('garland');
    if (!mantel?.parent) return;
    mantel.parent.updateWorldMatrix(true, false);
    const world = [[-2.25, 3.34, -2.15], [-2.12, 3.69, -2.05], [-.71, 3.69, -2.05], [.71, 3.69, -2.05], [2.12, 3.69, -2.05], [2.25, 3.34, -2.15]]
      .map(p => mantel.parent.localToWorld(new THREE.Vector3(...p)).toArray().map(round));
    const first = world[0];
    change(scene => { scene.objects.garland = { hidden: true }; });
    garland(first, { points: world.map(p => p.map((v, k) => round(v - first[k]))), sag: .16, greenery: true, segments: [] });
    say('Guirlande de cheminée remplacée : réglez-la ci-dessous.');
  }

  // ——— Gestes dans l'aperçu ———
  function aim(next) {
    mode = next; points = [];
    preview.toggleAttribute('data-placing', !!next);
    say({ draw: 'Cliquez les points d’accroche dans l’aperçu, puis « Terminer ». Échap pour annuler.', add: 'Cliquez dans l’aperçu à l’endroit voulu. Échap pour annuler.',
      pick: 'Cliquez l’objet à régler. Échap pour annuler.' }[next] ?? '');
    // Les modes de pose demandent la scène en direct, avec l'aperçu sous les yeux.
    if (next && !getSettings().pinPreview) patch({ pinPreview: true });
    sync(true);
    if (next) preview.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  function finishGarland() {
    if (points.length < 2) { say('Posez au moins deux points.'); return; }
    const first = points[0], relative = points.map(p => p.map((v, k) => round(v - first[k])));
    garland(first, { points: relative, sag: .18, segments: [] });
    aim(null);
    say('Guirlande posée : réglez-la ci-dessous.');
  }
  preview.addEventListener('click', event => {
    if (!mode || event.target.closest('button, a, input, select')) return;
    event.stopImmediatePropagation();
    const box = canvas().getBoundingClientRect(), x = (event.clientX - box.left) / box.width, y = (event.clientY - box.top) / box.height;
    if (mode === 'pick') {
      const hit = pickAt(getEngine(), x, y);
      if (!hit) { say('Rien à cet endroit : visez un objet.'); return; }
      if (hit.elementId && find(hit.elementId)) selected = hit.elementId;
      else if (hit.names.length) {
        const name = hit.names[0];
        change(scene => { scene.objects[name] ??= { color: '#b9603a' }; });
      } else { say('Cet objet ne se règle pas.'); return; }
      aim(null);
      return;
    }
    const at = surfaceAt(getEngine(), x, y, .06);
    if (!at) { say('Rien à cet endroit : visez un mur, un meuble ou le sol.'); return; }
    if (mode === 'draw') { if (points.length < 40) points.push(at); say('{count} point(s) posé(s). « Terminer » pour créer la guirlande.', { count: points.length }); return; }
    const type = typeSelect.value;
    add({ type, position: at, params: { ...ELEMENT_TYPES[type].defaults } });
    aim(null);
  }, true);
  document.addEventListener('keydown', event => {
    if (!mode) return;
    if (event.key === 'Escape') { event.preventDefault(); aim(null); }
    else if (event.key === 'Enter' && mode === 'draw') { event.preventDefault(); finishGarland(); }
  });
  addEventListener('hashchange', () => { if (mode && !onPage()) aim(null); });

  // ——— Saisies ———
  function read(input) {
    const item = find(selected);
    if (!item) return;
    const { element, mine } = item;
    if (input.dataset.key) {
      const key = input.dataset.key, current = element.params[key] ?? ELEMENT_TYPES[element.type].defaults[key];
      let value = input.type === 'checkbox' ? input.checked : input.type === 'range' ? Number(input.value) : input.value;
      if (input.dataset.item) value = input.checked ? [...current, input.dataset.item] : current.filter(v => v !== input.dataset.item);
      else if (input.dataset.index !== undefined) value = current.map((hex, i) => i === Number(input.dataset.index) ? input.value : hex);
      setParams(element.id, { [key]: value });
    } else if (input.dataset.axis !== undefined) {
      const axis = Number(input.dataset.axis), put = list => list.map((v, i) => i === axis ? Number(input.value) : v);
      edit(element.id, { own: el => { el.position = put(el.position); }, other: delta => { delta.offset = put(delta.offset ?? [0, 0, 0]); } });
    } else if ('size' in input.dataset) {
      const size = Number(input.value);
      edit(element.id, { own: el => { el.scale = [size, size, size]; }, other: delta => { delta.scale = size; } });
    } else if ('turn' in input.dataset) {
      const turn = Number(input.value);
      edit(element.id, { own: el => { el.rotation = [0, turn, 0]; }, other: delta => { delta.turn = turn; } });
    } else if ('shown' in input.dataset) {
      change(scene => {
        scene.edits[element.id] ??= {};
        if (input.checked) delete scene.edits[element.id].hidden; else scene.edits[element.id].hidden = true;
      });
    }
  }
  section.addEventListener('input', event => { const out = event.target.type === 'range' && event.target.closest('.field')?.querySelector('output'); if (out) out.textContent = event.target.value; });
  section.addEventListener('change', event => {
    const input = event.target, row = input.closest('[data-object]');
    if (row) {
      change(scene => {
        const item = scene.objects[row.dataset.object] ??= {};
        const data = input.dataset;
        if ('tint' in data) item.color = input.value;
        else if ('objectTexture' in data) { if (input.value === 'none') { delete item.texture; delete item.repeat; } else item.texture = input.value; }
        else if ('objectPlain' in data) { if (input.checked) item.plain = true; else delete item.plain; }
        else if (data.objectAxis !== undefined) { item.offset ??= [0, 0, 0]; item.offset[Number(data.objectAxis)] = Number(input.value); }
        else if (data.objectLook) item[data.objectLook] = Number(input.value);
        else if (input.checked) item.hidden = true; else delete item.hidden;
      });
    } else if ('treeLights' in input.dataset) patch({ treeLights: input.checked });
    else if (editor.contains(input)) read(input);
  });
  section.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const data = button.dataset, item = selected && find(selected), element = item?.element;
    if (data.select) { selected = data.select; sync(true); listBox.querySelector(`[data-select="${CSS.escape(selected)}"]`)?.focus({ preventScroll: true }); }
    else if ('draw' in data) aim('draw');
    else if ('ceiling' in data) {
      // Sans pièce connue : une pièce de taille courante, côté caméra laissé ouvert.
      const [plan] = planGarland({ style: 'ceiling', room: { width: 8.4, depth: 6, height: 4.4 }, greenery: false });
      garland(plan.position, { ...plan.params, segments: [] });
    } else if ('add' in data) aim('add');
    else if ('mantel' in data) replaceMantel();
    else if ('dress' in data) dressTree();
    else if ('pick' in data) aim('pick');
    else if ('done' in data) finishGarland();
    else if ('cancel' in data) aim(null);
    else if ('resetScene' in data) {
      selected = null;
      // Sapin habillé ici : son ruban d'origine revient avec ses ampoules.
      const dressed = custom().added?.some(el => el.params.points?.length === TREE_POINTS);
      patch({ sceneCustom: withoutScene(getSettings().sceneCustom, getSettings()), treeLights: true,
        ...(dressed ? { treeGarlandModel: defaults.treeGarlandModel } : {}) });
      say('Décor d’origine rétabli pour cette scène.');
    }
    else if (button.closest('[data-object]')) { const name = button.closest('[data-object]').dataset.object; change(scene => { delete scene.objects[name]; }); }
    else if (!element) return;
    else if (data.preset) setParams(element.id, applyPreset(element.params, data.preset));
    else if (data.colorAdd) setParams(element.id, { [data.colorAdd]: [...(element.params[data.colorAdd] ?? []), element.params[data.colorAdd]?.at(-1) ?? '#ffd27a'] });
    else if (data.colorRemove) setParams(element.id, { [data.colorRemove]: element.params[data.colorRemove].slice(0, -1) });
    else if ('duplicate' in data) add({ type: element.type, position: element.position.map((v, i) => round(v + [.4, 0, .15][i])), rotation: element.rotation, scale: element.scale, params: structuredClone(element.params) });
    else if ('remove' in data) change(scene => { scene.added = scene.added.filter(el => el.id !== element.id); delete scene.edits[element.id]; });
    else if ('restore' in data) change(scene => { delete scene.edits[element.id]; });
    else if ('applyAll' in data) {
      const keep = new Set(['points', 'segments', 'length', 'sag', 'swags']);
      const look = Object.fromEntries(Object.entries(element.params).filter(([key]) => !keep.has(key)));
      for (const other of elements()) if (other.element.type === 'stringlights' && other.element.id !== element.id) setParams(other.element.id, look);
      say('Style appliqué à toutes les guirlandes de la scène.');
    }
  });

  return { sync: () => sync() };
}
