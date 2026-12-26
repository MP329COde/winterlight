// Menu « Modèles en ligne » : parcourir les bibliothèques 3D libres, télécharger et poser dans la scène.
// Les recherches et téléchargements passent par le serveur de l'éditeur (tools/ai/assets.mjs).
import './asset-browser.css';
import { el } from './fields.js';
import { api } from './api.js';
import { renderLibrary } from './panels.js';
import { LICENSE_USAGES } from '../asset-licenses.js';
import { t, translateTree } from '../i18n.js';

const SOURCES = [['', 'Toutes les sources'], ['project', 'Ce projet'], ['shared', 'Bibliothèque partagée'], ['polyhaven', 'Poly Haven (photoréaliste)'],
  ['open3d', 'Open Source 3D Assets'], ['custom', 'Mes catalogues']];
const LICENSE_FILTERS = [['compatible', 'Licences compatibles'], ['libre', 'Domaine public seulement'], ['all', 'Toutes les licences']];
const PAGE = 48;

async function call(path, body) {
  const response = await fetch(`/__editor/ai/${path}`, body === undefined ? undefined : {
    method: 'POST', headers: { 'X-Winterlight-Editor': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Erreur ${response.status}`);
  return data;
}

export function mountAssetBrowser(ed, ui) {
  const dialog = el('dialog', { className: 'ab-dialog', ariaLabel: 'Modèles 3D en ligne' });
  const query = el('input', { type: 'search', placeholder: 'Fauteuil, table basse, lanterne…', ariaLabel: 'Rechercher un modèle' });
  const source = el('select', { ariaLabel: 'Source' }, ...SOURCES.map(([value, textContent]) => el('option', { value, textContent })));
  const license = el('select', { ariaLabel: 'Licence' }, ...LICENSE_FILTERS.map(([value, textContent]) => el('option', { value, textContent })));
  const status = el('p', { className: 'ed-hint', role: 'status' });
  const grid = el('ul', { className: 'ab-grid' });
  const more = el('button', { type: 'button', className: 'ed-button secondary', textContent: 'Voir plus', hidden: true });
  const close = el('button', { type: 'button', className: 'ed-button secondary', textContent: 'Fermer' });
  const catalogs = el('textarea', { rows: 2, placeholder: 'https://exemple.org/mon-catalogue.json', ariaLabel: 'Adresses de mes catalogues' });
  const saveCatalogs = el('button', { type: 'button', className: 'ed-button secondary', textContent: 'Enregistrer' });
  dialog.append(
    el('header', { className: 'ab-head' }, el('h2', { textContent: 'Modèles 3D en ligne' }), close),
    el('div', { className: 'ab-search' }, query, source, license),
    status,
    el('div', { className: 'ab-scroll' }, grid, more,
      el('details', { className: 'ab-catalogs' }, el('summary', { textContent: 'Ajouter mes propres catalogues' }),
        el('p', { className: 'ed-hint', textContent: 'Une adresse https par ligne, vers un fichier {"name", "assets": [{"name", "url" (.glb), "tags", "license", "thumbnail"}]} hébergé avec ses modèles.' }),
        catalogs, saveCatalogs)));
  ui.root.append(dialog);

  let offset = 0, request = 0;
  async function load(next = false) {
    const current = ++request;
    offset = next ? offset + PAGE : 0;
    if (!next) grid.replaceChildren();
    status.textContent = t('Recherche…'); more.hidden = true;
    try {
      const data = await call(`assets?${new URLSearchParams({ query: query.value, source: source.value, license: license.value, offset })}`);
      if (current !== request) return;
      grid.append(...data.items.map(card));
      more.hidden = offset + data.items.length >= data.total;
      status.textContent = [t('{n} modèle(s). Vérifiez la licence indiquée avant de publier une scène.', { n: data.total }),
        data.hidden ? t('{n} écarté(s) pour leur licence.', { n: data.hidden }) : '', ...data.errors].filter(Boolean).join(' ');
    } catch (error) { if (current === request) status.textContent = error.message; }
  }

  function card(item) {
    const add = el('button', { type: 'button', className: 'ed-button secondary', textContent: t('Ajouter à la scène') });
    const usage = LICENSE_USAGES[item.usage] ?? LICENSE_USAGES.unknown;
    if (!usage.ok) { add.disabled = true; add.title = t(usage.label); }
    add.addEventListener('click', async () => {
      add.disabled = true; add.textContent = t('Téléchargement…');
      try {
        const asset = await call('assets', { id: item.id });
        ed.models = await api.listModels(); renderLibrary(ed, ui.library); ed.modelsStale = true;
        if (ed.tab !== 'scene') ed.setTab('scene');
        ed.addElement('model', { model: asset.path, name: item.name });
        add.textContent = t('Ajouté ✓');
      } catch (error) { status.textContent = error.message; add.textContent = t('Réessayer'); }
      add.disabled = false;
    });
    return el('li', { className: 'ab-card' },
      item.thumbnail ? el('img', { src: item.thumbnail, alt: '', loading: 'lazy' }) : el('div', { className: 'ab-blank', textContent: '3D' }),
      el('strong', { textContent: item.name, title: item.name }),
      el('small', { textContent: [item.source, item.license, item.detail].filter(Boolean).join(' · ') }),
      el('span', { className: `ab-usage ab-usage-${item.usage}`, textContent: t(item.usage === 'libre' && !item.license ? 'Contenu du projet' : usage.label) }), add);
  }

  let typing;
  query.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => load(), 300); });
  source.addEventListener('change', () => load());
  license.addEventListener('change', () => load());
  more.addEventListener('click', () => load(true));
  close.addEventListener('click', () => dialog.close());
  // Les raccourcis de l'éditeur ne doivent pas agir depuis la fenêtre.
  dialog.addEventListener('keydown', event => event.stopPropagation());
  saveCatalogs.addEventListener('click', async () => {
    try { const config = await call('config', { assetLibraries: catalogs.value }); catalogs.value = (config.assetLibraries ?? []).join('\n'); await load(); }
    catch (error) { status.textContent = error.message; }
  });

  async function open() {
    dialog.showModal();
    query.focus();
    try { catalogs.value = ((await call('config')).assetLibraries ?? []).join('\n'); } catch { /* réglages indisponibles */ }
    await load();
  }
  const button = el('button', { type: 'button', className: 'ed-tool ab-open', textContent: 'Modèles en ligne', title: 'Parcourir les bibliothèques 3D libres' });
  button.addEventListener('click', open);
  button.title = t(button.title); dialog.ariaLabel = t('Modèles 3D en ligne');
  ui.helpButton.before(button);
  translateTree(dialog); translateTree(button);
  return open;
}
