// Atelier « Maison » : composer une maison de zéro ou depuis un modèle, puis la poser dans la scène.
import { historyFor, writeHistory } from './history-keep.js';
import { openDialog } from './shell.js';
import './house-builder.css';
import { el } from './fields.js';
import { t } from '../i18n.js';
import { api } from './api.js';
import { uniqueId } from '../scene-data.js';
import { FACES, FACE_LABELS, FEATURE_LABELS, LIMITS, cleanPlan, faceWidth, freeId } from '../house/plan.js';
import { DEFAULT_TEMPLATE, templatePlan } from '../house/templates.js';
import { createHousePreview } from './house-preview.js';
import { facadePoint } from './house-pick.js';
import { createStage } from './house-stage.js';
import { decorTab, materialsTab, modelsTab, randomVariant, volumesTab } from './house-tabs.js';
import { WINDOW_MODELS, inspector } from './house-inspector.js';
import { interiorTab } from './house-interior.js';
import { applyColor, assistTab } from './house-assist.js';
import { readPhoto, rectify } from './house-reference.js';
import { button, chips } from './house-controls.js';

const TABS = [['models', 'Modèles', modelsTab], ['volumes', 'Volumes', volumesTab], ['materials', 'Matières', materialsTab], ['interior', 'Intérieur', interiorTab], ['decor', 'Décor', decorTab], ['assist', 'Photos et IA', assistTab]];
const TOOLS = [['select', 'Sélection'], ['window', 'Fenêtre'], ['bay', 'Baie'], ['door', 'Porte'], ['garage', 'Garage'], ['garland', 'Guirlande'],
  ['chimney', 'Cheminée'], ['porch', 'Auvent'], ['balcony', 'Balcon'], ['dormer', 'Lucarne']];
// Photos gardées d'une ouverture à l'autre, le temps de la session.
const session = { photos: [], description: '' };

// plan : maison à modifier (sinon modèle de départ) ; onPlace(plan) la pose ou la met à jour dans la scène.
export function openHouseBuilder({ plan: initial, editing = false, onPlace, onScene, guide }) {
  const dialog = el('dialog', { className: 'hb' });
  let history = null;
  let pending = null, preview = null, stage = null, rebuild = 0;
  const app = {
    api, plan: cleanPlan(initial ?? templatePlan(DEFAULT_TEMPLATE)), blockId: 'v1', face: 'front', tool: 'select', selection: null,
    tab: editing ? 'volumes' : 'models', saved: [], model: 0, allVolumes: true, closed: false,
    photos: session.photos, photo: 0, description: session.description, underlays: new Map(), underlayAlpha: .7,
    block: () => app.plan.blocks.find(b => b.id === app.blockId) ?? app.plan.blocks[0],
    windowModel: () => WINDOW_MODELS[app.model][1],
    underlay: () => app.underlays.get(`${app.blockId}:${app.face}`),
    selected: () => app.selection ? app.plan[app.selection.type].find(item => item.id === app.selection.id) ?? null : null,
    draw: () => stage?.draw(),

    // commit false : geste en cours (dessin seulement) ; true : une étape d'historique.
    change(edit, commit = true) {
      pending ??= JSON.stringify(app.plan);
      const next = structuredClone(app.plan);
      edit(next);
      app.plan = cleanPlan(next);
      if (commit) {
        if (pending !== JSON.stringify(app.plan)) history.record(pending);
        pending = null;
        app.refresh();
      } else { stage.draw(); show(); }
    },
    replace(next) { app.selection = null; app.change(p => { for (const key of Object.keys(p)) delete p[key]; Object.assign(p, structuredClone(next)); }); preview.reframe(); },
    useModel(next, label) { app.blockId = 'v1'; app.face = 'front'; app.underlays.clear(); app.replace(next); title.value = app.plan.name || label; },
    step(way) {
      const previous = history[way](JSON.stringify(app.plan));
      if (previous === null) return;
      app.plan = JSON.parse(previous); pending = null; app.refresh();
    },
    showBlock(id) { app.blockId = id; app.selection = null; app.refresh(); },
    showFace(face) { app.face = face; app.selection = null; app.refresh(); preview.view(face); },
    setTool(tool) { app.tool = tool; if (tool !== 'select') app.selection = null; stage.cancel(); app.refresh(); },
    select(selection) { app.selection = selection; renderSide(); stage.draw(); },

    addOpening(opening) {
      if (app.plan.openings.length >= LIMITS.openings) return say(t('Nombre maximal d’ouvertures atteint.'));
      const id = freeId('o', app.plan.openings);
      app.selection = { type: 'openings', id };
      app.change(p => { p.openings.push({ ...opening, id, block: app.blockId, face: app.face }); });
    },
    addGarland(points) {
      const id = freeId('g', app.plan.garlands);
      app.selection = { type: 'garlands', id };
      app.change(p => { p.garlands.push({ id, block: app.blockId, face: app.face, points, colors: p.decor.colors }); });
    },
    addFeature(kind, x = 0) {
      if (app.plan.features.length >= LIMITS.features) return say(t('Nombre maximal de détails atteint.'));
      const block = app.block(), level = block.height / block.floors, id = freeId('f', app.plan.features);
      app.selection = { type: 'features', id };
      const extra = kind === 'balcony' ? { y: Math.max(1, level + .15), width: faceWidth(block, app.face) - .6 } : kind === 'chimney' ? { x: app.plan.features.some(f => f.kind === 'chimney') ? -.5 : .5 } : {};
      app.change(p => { p.features.push({ id, kind, block: app.blockId, face: app.face, x, ...extra }); });
      say(`${t(FEATURE_LABELS[kind])} : ${t('réglages à droite.')}`);
    },
    duplicate() {
      const item = app.selected();
      if (!item) return;
      const type = app.selection.type, id = freeId(type[0], app.plan[type]);
      app.selection = { type, id };
      app.change(p => {
        const copy = structuredClone(item);
        copy.id = id;
        if (copy.points) copy.points = copy.points.map(([x, y]) => [x, y + .35]);
        else if (copy.kind === 'chimney') copy.x = -copy.x || .4;
        else copy.x += (copy.width + .2) * (copy.x > 0 ? -1 : 1);
        p[type].push(copy);
      });
    },
    remove() {
      const { selection } = app;
      if (!selection) return;
      app.selection = null;
      app.change(p => { p[selection.type] = p[selection.type].filter(item => item.id !== selection.id); });
    },

    async addPhotos(files) {
      for (const file of files.slice(0, 8)) {
        try { app.photos.push(await readPhoto(file)); } catch (error) { say(error.message); }
      }
      app.photos.splice(0, Math.max(0, app.photos.length - 8));
      app.photo = app.photos.length - 1;
      app.refresh();
    },
    lookInside(floor) { preview.inside(app.plan, app.blockId, floor); },
    startCorners(photo) { app.tool = 'select'; app.selection = null; stage.corners(photo); },
    cornersDone(photo, quad) {
      const block = app.block();
      app.underlays.set(`${app.blockId}:${app.face}`, rectify(photo.canvas, quad, faceWidth(block, app.face) / block.height));
      say(t('Photo placée sous la façade : réglez largeur et hauteur, puis posez les fenêtres dessus.'));
      app.refresh();
    },
    startPick(photo, target) { stage.pick(photo, target); },
    picked(target, color) { applyColor(app, target, color); say(`${t('Couleur relevée')} : ${color}`); }
  };
  history = historyFor('maison', JSON.stringify(app.plan));
  const keep = () => writeHistory('maison', history, JSON.stringify(app.plan));
  dialog.addEventListener('close', keep);
  addEventListener('pagehide', keep);
  dialog.addEventListener('close', () => removeEventListener('pagehide', keep));

  const title = el('input', { type: 'text', className: 'hb-name', value: app.plan.name || t('Ma maison'), maxLength: 60, ariaLabel: t('Nom de la maison') });
  title.addEventListener('change', () => app.change(p => { p.name = title.value; }));
  const message = el('span', { className: 'hb-message', role: 'status' });
  function say(text) { message.textContent = text; }

  const undoButton = button('↶', () => app.step('undo'), 'hb-btn', t('Annuler (Ctrl+Z)'));
  const redoButton = button('↷', () => app.step('redo'), 'hb-btn', t('Rétablir (Ctrl+Y)'));
  const canvas = el('canvas', { className: 'hb-facade', tabIndex: 0, ariaLabel: t('Façade : poser et déplacer les ouvertures') });
  const view = el('canvas', { className: 'hb-view', ariaLabel: t('Aperçu 3D de la maison') });
  const tabs = el('div', { className: 'hb-tabs', role: 'tablist' });
  const panel = el('div', { className: 'hb-panel' }), side = el('div', { className: 'hb-side' });
  const faces = el('div', { className: 'hb-bar' }), tools = el('div', { className: 'hb-bar' });
  const center = el('div', { className: 'hb-center' }, faces, tools, canvas, view);

  // Travail non posé ni enregistré : on demande avant de fermer, et avant de quitter la page.
  const work = () => JSON.stringify(cleanPlan({ ...app.plan, name: title.value }));
  let kept = null;
  const unsaved = () => kept !== null && work() !== kept;
  const warn = event => { if (unsaved()) { event.preventDefault(); event.returnValue = ''; } };
  app.confirm = async options => {
    const confirmation = el('dialog', { className: 'ed-dialog' });
    document.querySelector('.ed').append(confirmation);
    const ok = await openDialog({ dialog: confirmation }, { ...options, danger: true });
    confirmation.remove();
    return ok;
  };
  const close = async () => {
    if (unsaved() && !(await app.confirm({ title: t('Modifications non enregistrées'), text: t('Fermer l’atelier ? La maison en cours sera perdue.'), confirm: 'Abandonner les modifications' }))) return;
    dialog.close();
  };
  dialog.append(
    el('header', { className: 'hb-head' }, el('strong', { textContent: t('Atelier Maison') }), title, undoButton, redoButton,
      button(t('Variante au hasard'), () => app.replace(randomVariant(app.plan)), 'hb-btn', t('Change matières et couleurs, garde les formes')),
      message, el('span', { className: 'hb-spacer' }),
      guide ? el('button', { type: 'button', className: 'ed-button secondary', textContent: t('Visite guidée'), onclick: () => guide(dialog) }) : null,
      button(t('Enregistrer comme modèle'), async () => {
        const id = uniqueId(title.value || 'maison', app.saved.map(item => item.id));
        try {
          await api.saveHouseModel(id, { label: title.value, plan: app.plan });
          kept = work();
          app.saved = await api.houseModels(); say(t('Modèle enregistré : onglet « Modèles ».')); app.refresh();
        } catch (error) { say(error.message); }
      }),
      // Nouvelle maison : le geste principal est d'en faire sa propre scène.
      onScene ? button(editing ? t('Créer un fond') : t('Créer ma scène avec cette maison'), () => { const plan = cleanPlan({ ...app.plan, name: title.value }); dialog.close(); onScene(plan); },
        editing ? 'hb-btn' : 'hb-btn primary', t('Un nouveau fond autour de cette maison')) : null,
      button(t('Fermer'), close),
      button(editing ? t('Mettre à jour la maison') : t('Poser dans la scène ouverte'), () => { onPlace(cleanPlan({ ...app.plan, name: title.value })); dialog.close(); }, editing || !onScene ? 'hb-btn primary' : 'hb-btn')),
    el('div', { className: 'hb-body' }, el('nav', { className: 'hb-left' }, tabs, panel), center, side));

  function renderSide() { side.replaceChildren(...inspector(app).filter(Boolean)); }

  // Reconstruction 3D regroupée : un curseur qu'on glisse ne reconstruit pas à chaque pixel.
  function show() {
    clearTimeout(rebuild);
    rebuild = setTimeout(() => {
      try { preview.show(app.plan); }
      catch (error) { console.error(error); say(`${t('Aperçu impossible')} : ${error.message}`); }
    }, 180);
  }

  app.refresh = () => {
    if (app.closed) return;
    if (!app.plan.blocks.some(b => b.id === app.blockId)) app.blockId = app.plan.blocks[0].id;
    if (app.selection && !app.selected()) app.selection = null;
    tabs.replaceChildren(...TABS.map(([key, label]) => {
      const node = button(t(label), () => { app.tab = key; app.refresh(); }, 'hb-tab');
      node.setAttribute('role', 'tab'); node.setAttribute('aria-selected', String(app.tab === key));
      return node;
    }));
    const scroll = panel.scrollTop;
    panel.replaceChildren(...TABS.find(([key]) => key === app.tab)[2](app).flat().filter(Boolean));
    panel.scrollTop = scroll;
    faces.replaceChildren(chips(app.face, FACES.map(face => [face, FACE_LABELS[face]]), face => app.showFace(face)),
      ...(app.plan.blocks.length > 1 ? [chips(app.blockId, app.plan.blocks.map((b, i) => [b.id, `${t('Volume')} ${i + 1}`]), id => app.showBlock(id))] : []));
    tools.replaceChildren(chips(app.tool, TOOLS, tool => app.setTool(tool)));
    undoButton.disabled = !history.canUndo; redoButton.disabled = !history.canRedo;
    renderSide(); stage.draw(); show();
    // Le bouton cliqué a pu être redessiné : les raccourcis (Entrée, Suppr, flèches) restent actifs.
    if (dialog.open && !dialog.contains(document.activeElement)) canvas.focus({ preventScroll: true });
  };

  // Échap : le geste en cours, puis l'outil, puis la sélection, puis l'atelier.
  const escape = () => {
    if (stage.cancel()) return;
    if (app.tool !== 'select') app.setTool('select');
    else if (app.selection) app.select(null);
    else close();
  };
  dialog.addEventListener('keydown', event => {
    // Les raccourcis de l'éditeur (scène) ne s'appliquent pas ici.
    event.stopPropagation();
    const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName) && !['range', 'checkbox', 'color'].includes(event.target.type);
    const key = event.key.toLowerCase(), mod = event.ctrlKey || event.metaKey;
    if (mod && key === 's') { event.preventDefault(); return; }
    if (key === 'escape') { event.preventDefault(); escape(); return; }
    if (typing) return;
    if (mod && key === 'z') { event.preventDefault(); app.step(event.shiftKey ? 'redo' : 'undo'); return; }
    if (mod && key === 'y') { event.preventDefault(); app.step('redo'); return; }
    if (mod && key === 'd') { event.preventDefault(); app.duplicate(); return; }
    if (key === 'enter' && stage.drafting) { event.preventDefault(); stage.finishGarland(); return; }
    if (event.target !== canvas) return;
    if (key === 'delete' || key === 'backspace') { event.preventDefault(); app.remove(); return; }
    const move = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, 1], arrowdown: [0, -1] }[key];
    const item = app.selected();
    if (!move || !item || app.selection.type === 'features') return;
    event.preventDefault();
    const [dx, dy] = move.map(v => v * (event.shiftKey ? .25 : .05));
    app.change(p => {
      const target = p[app.selection.type].find(entry => entry.id === item.id);
      if (target.points) target.points = target.points.map(([x, y]) => [x + dx, y + dy]);
      else { target.x += dx; target.y += dy; }
    });
  });
  // La fermeture native d'Échap sauterait la question : elle passe par close().
  // Elle arrive seule quand le focus est tombé hors de la fenêtre (bouton redessiné).
  dialog.addEventListener('cancel', event => { event.preventDefault(); escape(); });
  dialog.addEventListener('close', () => {
    removeEventListener('beforeunload', warn);
    app.closed = true; session.description = app.description;
    if (app.engineJob) api.importCancel(app.engineJob).catch(() => {});
    app.engineJob = null; app.aiAbort?.abort();
    clearTimeout(rebuild); stage.dispose(); preview.dispose(); dialog.remove();
  });

  document.querySelector('.ed').append(dialog);
  dialog.showModal();
  preview = createHousePreview(view);
  view.title = t('Cliquez la maison pour poser ou choisir ; glissez pour tourner.');
  stage = createStage(app, canvas);
  preview.onPick((ray, event) => {
    if (app.tool === 'garland') return say(t('La guirlande se trace sur la façade à plat, au-dessus.'));
    const at = facadePoint(app.plan, ray.origin, ray.direction);
    if (!at) return;
    app.blockId = at.block; app.face = at.face; app.selection = null;
    app.refresh();
    if (app.tool === 'select') {
      const found = stage.found(at.x, at.y);
      app.select(found ? { type: found.type, id: found.item.id } : null);
    } else {
      stage.place(app.tool, at.x, at.y);
      if (!event.shiftKey) app.setTool('select');
    }
  });
  app.refresh();
  kept = work();
  addEventListener('beforeunload', warn);
  api.houseModels?.().then(list => { app.saved = list; if (app.tab === 'models') app.refresh(); }).catch(() => {});
  return app;
}
