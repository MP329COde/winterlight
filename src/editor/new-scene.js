// « Nouvelle scène » : partir d'une ambiance, d'un décor 3D, d'un fond existant ou d'un fond de la bibliothèque en ligne.
import './new-scene.css';
import { el } from './fields.js';
import { t } from '../i18n.js';
import { api } from './api.js';
import { BASE_LABELS, NEW_SCENE_BASES, createSceneData, isBaseId, uniqueId, validateSceneData } from '../scene-data.js';
import { referenceScenes } from '../reference-scenes.js';
import { HOUSE_TEMPLATES } from '../house/templates.js';
import { sceneFromHouse } from '../house/scene.js';
import { thumbnail } from './house-tabs.js';

// Nouveau fond à partir de la source choisie : copie de ses éléments, objets masqués, caméra et ambiance.
export function copyScene(source, { id, label, base }) {
  const data = createSceneData({ id, base: 'empty', label });
  const decor = /^photo-(\d+)$/.exec(base);
  data.base = base;
  if (base !== 'empty') { data.camera = null; data.settings = decor ? { skyMood: referenceScenes[Number(decor[1])].mood } : {}; }
  if (base === 'empty' && !source) data.settings = { snow: false };
  if (source) {
    for (const key of ['elements', 'remove', 'overrides', 'hiddenBase', 'camera', 'weather']) if (source[key]) data[key] = structuredClone(source[key]);
    data.settings = { ...data.settings, ...source.settings };
  }
  return validateSceneData(data);
}

export function openNewSceneDialog(ui, { custom, taken }) {
  const dialog = el('dialog', { className: 'ns' });
  let chosen = { kind: 'base', id: 'empty', label: BASE_LABELS.empty }, online = null, result = null;

  const name = el('input', { type: 'text', value: t('Mon fond d’hiver'), maxLength: 80 });
  const file = el('input', { type: 'text', placeholder: 'mon-fond-d-hiver', pattern: '[a-z0-9-]*' });
  const search = el('input', { type: 'search', placeholder: t('Chercher un fond…') });
  const keep = el('input', { type: 'checkbox', checked: true });
  const keepRow = el('label', { className: 'ns-check' }, keep, el('span', { textContent: t('Reprendre aussi les éléments ajoutés') }));
  const groups = el('div', { className: 'ns-groups' });
  const picked = el('p', { className: 'ns-picked', role: 'status' });
  const create = el('button', { type: 'submit', className: 'ed-button primary', textContent: t('Créer le fond') });
  const cancel = el('button', { type: 'button', className: 'ed-button secondary', textContent: t('Annuler'), onclick: () => dialog.close() });

  let houses = HOUSE_TEMPLATES.filter(item => item.id !== 'vide').map(item => ({ kind: 'house', id: item.id, label: item.label, plan: item.plan }));
  api.houseModels?.().then(list => { houses = [...list.map(item => ({ kind: 'house', id: `mine-${item.id}`, label: item.label, plan: item.plan })), ...houses]; draw(); }).catch(() => {});

  const card = item => {
    const builtin = item.kind === 'base' || item.kind === 'decor';
    const image = el('img', { src: builtin ? new URL(`./thumbs/${item.id}.jpg`, import.meta.url).href : `/baked/${item.id}/poster.webp`, alt: '', loading: 'lazy', onerror: () => image.remove() });
    const node = el('button', { type: 'button', className: 'ns-card' }, el('span', { className: 'ns-thumb' }, item.kind === 'online' ? null : item.kind === 'house' ? thumbnail(item.plan) : image), el('span', { textContent: item.label }),
      item.detail ? el('small', { textContent: item.detail }) : null);
    node.setAttribute('aria-pressed', String(chosen.kind === item.kind && chosen.id === item.id));
    node.addEventListener('click', () => { chosen = item; draw(); });
    return node;
  };
  const group = (title, items, ...extra) => {
    const word = search.value.trim().toLowerCase();
    const found = items.filter(item => !word || item.label.toLowerCase().includes(word));
    if (word && !found.length && !extra.length) return null;
    return el('section', {}, el('h3', { textContent: title }), el('div', { className: 'ns-cards' }, ...found.map(card)), ...extra);
  };

  async function loadOnline(event) {
    const node = event.currentTarget;
    node.disabled = true; node.textContent = t('Chargement de la bibliothèque…');
    try {
      const { items } = await api.libraryList();
      online = { items: items.map(item => ({ kind: 'online', id: item.id, tag: item.tag, label: item.name || item.id, detail: item.author || item.publisher || '' })) };
    } catch (error) { online = { items: [], error: error.message }; }
    draw();
  }

  function draw() {
    const onlineExtra = !online ? el('button', { type: 'button', className: 'ed-button secondary', textContent: t('Voir les fonds en ligne'), onclick: loadOnline })
      : online.error ? el('p', { className: 'ns-error', textContent: online.error })
        : !online.items.length ? el('p', { className: 'ed-hint', textContent: t('Aucun fond publié dans la bibliothèque.') }) : null;
    groups.replaceChildren(...[
      group(t('Ambiances de base'), NEW_SCENE_BASES.map(id => ({ kind: 'base', id, label: t(BASE_LABELS[id]) }))),
      group(t('Maisons'), houses),
      group(t('Décors 3D'), referenceScenes.map((recipe, i) => ({ kind: 'decor', id: `photo-${i}`, label: recipe.name }))),
      group(t('Fonds existants sur cet ordinateur'), custom.map(item => ({ kind: 'local', id: item.id, label: item.label?.fr || item.id }))),
      api.libraryList && group(t('Fonds en ligne'), online?.items ?? [], ...(onlineExtra ? [onlineExtra] : []))
    ].filter(Boolean));
    // La place reste réservée : les boutons ne bougent pas quand on change de point de départ.
    keepRow.style.visibility = chosen.id === 'empty' || chosen.kind === 'house' ? 'hidden' : '';
    picked.textContent = `${t('Point de départ')} : ${chosen.label}`;
  }

  // Données de la source : la bibliothèque en ligne installe d'abord le fond sur l'ordinateur.
  async function sourceOf() {
    if (chosen.kind === 'online') {
      try { await api.libraryInstall(chosen.tag); }
      catch (error) { if (error.status !== 409) throw error; }
      const data = await api.readScene(chosen.id);
      if (!data) throw new Error(t('Fond introuvable après installation.'));
      return data;
    }
    return chosen.id === 'empty' ? null : api.readScene(chosen.id);
  }

  const form = el('form', {},
    el('header', {}, el('h2', { textContent: t('Nouvelle scène') }), search),
    groups,
    el('footer', {}, el('label', {}, el('span', { textContent: t('Nom affiché') }), name), el('label', {}, el('span', { textContent: t('Identifiant (fichier)') }), file),
      keepRow, picked, el('div', { className: 'ns-actions' }, cancel, create)));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const label = name.value.trim(), id = file.value.trim() || uniqueId(label || 'fond', taken);
    create.disabled = true; picked.classList.remove('ns-error');
    try {
      if (taken.includes(id) || (chosen.kind === 'online' && id === chosen.id)) throw new Error(t('L’identifiant « {id} » est déjà utilisé.', { id }));
      if (chosen.kind === 'house') { result = sceneFromHouse(chosen.plan, { id, label: label || id }); dialog.close(); return; }
      const source = await sourceOf();
      const base = chosen.kind === 'decor' || (chosen.kind === 'base') ? chosen.id : source.base;
      // Sans les éléments : la base seule (la place et les objets d'origine restent ceux de la source).
      const kept = source && !keep.checked ? { ...source, elements: [] } : source;
      result = copyScene(kept, { id, label: label || id, base: isBaseId(base) || NEW_SCENE_BASES.includes(base) ? base : 'empty' });
      dialog.close();
    } catch (error) {
      picked.textContent = error.message; picked.classList.add('ns-error');
      create.disabled = false;
    }
  });
  search.addEventListener('input', draw);
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.append(form);
  draw();
  ui.root.append(dialog);
  dialog.showModal();
  name.focus();
  return new Promise(resolve => dialog.addEventListener('close', () => { dialog.remove(); resolve(result); }, { once: true }));
}
