// « Signaler un défaut » d'une scène importée : on l'entoure sur la photo ou sur la reconstruction, la sélection
// s'accroche aux objets visés, l'assistant dit ce qui ne va pas, et le moteur ne corrige qu'après accord.
import { api } from './api.js';
import { el } from './fields.js';
import { t } from '../i18n.js';

const STORE = 'winterlight.imports';
const read = () => { try { return JSON.parse(localStorage.getItem(STORE)) ?? {}; } catch { return {}; } };
export const rememberImport = (scene, id) => { try { localStorage.setItem(STORE, JSON.stringify({ ...read(), [scene]: id })); } catch { /* stockage refusé : la scène reste utilisable */ } };
export const importOf = scene => read()[scene] ?? null;

const DEFECTS = { manque: 'Un objet manque', entrop: 'Quelque chose est en trop', forme: 'Forme, taille ou place fausse', matiere: 'Matière ou couleur fausse', rien: 'Pas de défaut net' };
const ACTIONS = { rechercher: 'Chercher de nouveau l’objet dans la zone', retirer: 'Retirer les objets sélectionnés', matiere: 'Changer la matière' };
const button = (textContent, className, extra = {}) => el('button', { type: 'button', className: `ed-button ${className}`, textContent: t(textContent), ...extra });
const svg = (name, attributes) => { const node = document.createElementNS('http://www.w3.org/2000/svg', name); for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value); return node; };
const path = points => points.map(p => p.join(',')).join(' ');

// Ce que la correction change au document : les éléments visés partent, les nouveaux arrivent sous des noms libres.
export function patchElements(elements, result, stamp) {
  const gone = new Set(result.retirer ?? []), kept = elements.filter(item => !gone.has(item.id)), taken = new Set(kept.map(item => item.id));
  const added = (result.ajouter ?? []).map(item => {
    let id = item.id;
    for (let n = 0; taken.has(id); n++) id = `${item.id.slice(0, 30)}-${stamp}${n || ''}`;
    taken.add(id);
    return { ...item, id };
  });
  return [...kept, ...added];
}

async function waitFix(id, mode, alive) {
  for (;;) {
    const state = await api.importFixState(id, mode);
    if (state.fini) { if (state.erreur) throw new Error(state.erreur); return state.resultat; }
    if (!alive()) return null;
    await new Promise(resolve => setTimeout(resolve, 1500));
  }
}

// Une image sur laquelle on trace à la souris, au doigt ou au stylet ; points de 0 à 1.
function pane(source, label, onDraw) {
  const image = el('img', { src: source, alt: t(label), draggable: false });
  const layer = svg('svg', { viewBox: '0 0 1 1', preserveAspectRatio: 'none' });
  const lasso = svg('polygon', { class: 'ed-defect-lasso' }), found = svg('g', {});
  layer.append(found, lasso);
  let points = null;
  const at = event => { const box = layer.getBoundingClientRect(); return [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height].map(v => Math.round(Math.max(0, Math.min(1, v)) * 1e4) / 1e4); };
  layer.addEventListener('pointerdown', event => { event.preventDefault(); layer.setPointerCapture(event.pointerId); points = [at(event)]; onDraw(null); });
  layer.addEventListener('pointermove', event => { if (!points || points.length >= 400) return; const p = at(event), last = points.at(-1); if (Math.hypot(p[0] - last[0], p[1] - last[1]) > .006) { points.push(p); lasso.setAttribute('points', path(points)); } });
  layer.addEventListener('pointerup', () => { if (points?.length >= 3) onDraw(points); points = null; });
  return {
    node: el('figure', { className: 'ed-defect-pane' }, el('div', {}, image, layer), el('figcaption', { textContent: t(label) })),
    show(contour, outlines) {
      lasso.setAttribute('points', path(contour));
      found.replaceChildren(...outlines.map(item => svg('polygon', { class: 'ed-defect-found', points: path(item.contour) })));
    }
  };
}

// « Ajouter » : les éléments vus sur la photo mais absents, à cocher ; le moteur les recherche un par un.
export async function missingList(ed, ui, id) {
  const { elements } = await api.importMissing(id, ed.doc.elements.map(element => element.id));
  if (!elements.length) return null;
  const checks = elements.map(() => el('input', { type: 'checkbox' }));
  const add = button('Rechercher les éléments cochés', 'secondary', { id: 'ed-missing-add' });
  const status = el('p', { role: 'status', textContent: t('Chaque recherche peut durer plusieurs minutes.') });
  add.addEventListener('click', async () => {
    const chosen = elements.filter((_, i) => checks[i].checked);
    if (!chosen.length) { status.textContent = t('Cochez au moins un élément.'); return; }
    add.disabled = true;
    let added = 0;
    for (const [i, item] of chosen.entries()) {
      status.textContent = t('Recherche {n} sur {total} : {name}…', { n: i + 1, total: chosen.length, name: item.id });
      try {
        await api.importFix(id, 'corriger', { points: item.points, actions: ['rechercher'], ia: 'non' });
        const change = await waitFix(id, 'corriger', () => add.isConnected);
        if (!change) return;
        // Une recherche n'enlève rien de ce qui est déjà là.
        added += (await apply(ed, id, { ...change, retirer: [] })).added;
      } catch (error) { status.textContent = `${item.id} : ${t(error.message)}`; }
    }
    status.textContent = t('{count} éléments ajoutés. Vous pouvez annuler.', { count: added });
    add.disabled = false;
  });
  return el('details', { className: 'ed-missing' }, el('summary', { textContent: t('{count} éléments vus sur la photo manquent', { count: elements.length }) }),
    ...elements.map((item, i) => el('label', { className: 'ed-check' }, checks[i], el('span', { textContent: ` ${item.id}` }))), add, status);
}

export async function openDefectReport(ed, ui, say) {
  const id = importOf(ed.doc?.id);
  if (!id) { say('Ouvrez une scène importée depuis une photo sur cet appareil.', 'error'); return; }
  let photo, render;
  try { [photo, render] = await Promise.all([api.importPhoto(id), api.importFile(id, 'rendu.jpg')]); }
  catch (error) { say(error.message, 'error'); return; }

  const dialog = el('dialog', { className: 'ed-dialog ed-defect', id: 'ed-defect-dialog' });
  const sources = [URL.createObjectURL(photo), URL.createObjectURL(render)];
  dialog.addEventListener('close', () => { sources.forEach(source => URL.revokeObjectURL(source)); dialog.remove(); });
  let contour = null;
  const status = el('p', { id: 'ed-defect-status', role: 'status', textContent: t('Entourez le défaut sur l’une des deux images.') });
  const answer = el('div', { id: 'ed-defect-answer' });
  const assistant = el('input', { type: 'checkbox', id: 'ed-defect-ia', checked: true });
  const analyse = button('Analyser', 'primary', { id: 'ed-defect-analyse', disabled: true });
  const close = button('Fermer', 'secondary');
  close.addEventListener('click', () => dialog.close());

  const draw = async points => {
    contour = null; analyse.disabled = true; answer.replaceChildren();
    panes.forEach(item => item.show(points ?? [], []));
    if (!points) return;
    try {
      const { elements } = await api.importZone(id, points);
      contour = points; analyse.disabled = false;
      panes.forEach(item => item.show(points, elements));
      status.textContent = elements.length ? t('Objets sélectionnés : {names}', { names: elements.map(item => item.id).join(', ') }) : t('Aucun objet reconnu ici : il en manque peut-être un.');
    } catch (error) { status.textContent = t(error.message); }
  };
  const panes = [pane(sources[0], 'Photo', draw), pane(sources[1], 'Reconstruction', draw)];

  analyse.addEventListener('click', async () => {
    analyse.disabled = true; status.textContent = t('Analyse du défaut…');
    try {
      await api.importFix(id, 'analyser', { points: contour, ia: assistant.checked ? 'oui' : 'non' });
      const result = await waitFix(id, 'analyser', () => dialog.open);
      if (result) propose(result);
    } catch (error) { status.textContent = t(error.message); }
    analyse.disabled = !contour;
  });

  function propose(result) {
    status.textContent = result.defaut ? t('Avis de l’assistant : {verdict}', { verdict: t(DEFECTS[result.defaut]) }) : t('Choisissez la correction à appliquer.');
    const checks = Object.entries(ACTIONS).map(([value, label]) => [el('input', { type: 'checkbox', value, checked: result.propose === value }), label]);
    const material = el('select', { id: 'ed-defect-material' }, ...result.matieres.map(value => el('option', { value, textContent: t(value), selected: value === result.matiere })));
    const fix = button('Corriger', 'primary', { id: 'ed-defect-fix' });
    fix.addEventListener('click', async () => {
      const actions = checks.filter(([box]) => box.checked).map(([box]) => box.value);
      if (!actions.length) { status.textContent = t('Cochez au moins une correction.'); return; }
      fix.disabled = true; status.textContent = t('Correction en cours, cela peut durer plusieurs minutes…');
      try {
        await api.importFix(id, 'corriger', { points: contour, actions, matiere: material.value, ia: assistant.checked ? 'oui' : 'non' });
        const change = await waitFix(id, 'corriger', () => true);
        const done = await apply(ed, id, change);
        dialog.close();
        say(t('Zone corrigée : {removed} éléments retirés, {added} ajoutés. Vous pouvez annuler.', done), 'success');
      } catch (error) { status.textContent = t(error.message); fix.disabled = false; }
    });
    answer.replaceChildren(...checks.map(([box, label]) => el('label', { className: 'ed-check' }, box, el('span', { textContent: ` ${t(label)}` }))),
      el('label', { className: 'ed-field' }, el('span', { className: 'ed-field-label', textContent: t('Matière') }), material), fix);
  }

  dialog.append(el('form', { method: 'dialog' }, el('h2', { textContent: t('Signaler un défaut') }),
    el('div', { className: 'ed-defect-panes' }, ...panes.map(item => item.node)),
    status, el('label', { className: 'ed-check' }, assistant, el('span', { textContent: ` ${t('Demander l’avis de l’assistant IA')}` })), answer,
    el('div', { className: 'ed-dialog-actions' }, close, analyse)));
  // Comparer directement dans la vue 3D : photo superposée, rideau et pipette.
  const overlay = button('Superposer la photo à la vue', 'secondary');
  overlay.addEventListener('click', async () => { dialog.close(); (await import('./photo-compare.js')).openPhotoCompare(ed, ui, say, photo); });
  close.before(overlay);
  missingList(ed, ui, id).then(node => { if (node) answer.before(node); }).catch(() => {});
  ui.root.append(dialog);
  dialog.showModal();
}

// Les nouveaux modèles sont envoyés, puis le document change en une fois : « Annuler » le rétablit.
async function apply(ed, id, change) {
  const stamp = Date.now().toString(36).slice(-4);
  const added = [];
  for (const item of change.ajouter) {
    if (item.type !== 'model') { added.push(item); continue; }
    const name = item.model.split('/').pop(), file = await api.importFile(id, name);
    added.push({ ...item, model: (await api.uploadModel(new File([file], `${stamp}-${name}`))).path });
  }
  ed.models = await api.listModels();
  ed.select(null);
  const gone = new Set(change.retirer), removed = ed.doc.elements.filter(item => gone.has(item.id)).length;
  if (!ed.mutate(doc => { doc.elements = patchElements(doc.elements, { retirer: change.retirer, ajouter: added }, stamp); }, 'base')) throw new Error('La correction n’a pas pu être appliquée à la scène.');
  ed.rebuildScene();
  return { removed, added: added.length };
}
