// Structure de la page de l'éditeur, raccourcis clavier, glisser-déposer et boîtes de dialogue.
import logoUrl from '../../Winterlight_design-systeme/assets/Logos/winterlight-mark.svg';
import { el } from './fields.js';

const tool = (label, title, extra = {}) => el('button', { type: 'button', className: 'ed-tool', textContent: label, title, ...extra });

export function buildShell(root) {
  const ui = { root };
  ui.sceneSelect = el('select', { id: 'ed-scene', title: 'Scène éditée' });
  ui.newScene = el('button', { type: 'button', className: 'ed-button secondary', textContent: '+ Nouveau fond', id: 'ed-new' });
  ui.undo = tool('↶', 'Annuler (Ctrl+Z)', { id: 'ed-undo' });
  ui.redo = tool('↷', 'Rétablir (Ctrl+Maj+Z)', { id: 'ed-redo' });
  ui.modes = ['translate', 'rotate', 'scale'].map((mode, i) => {
    const button = tool(['Déplacer', 'Tourner', 'Échelle'][i], `${['Déplacer', 'Tourner', 'Mettre à l’échelle'][i]} (${'WER'[i]})`, { className: 'ed-tool ed-mode' });
    button.dataset.mode = mode;
    return button;
  });
  ui.snap = tool('Aimanter', 'Aimantation : 5 cm, 15°', { className: 'ed-tool ed-toggle', id: 'ed-snap' });
  ui.preview = tool('Caméra du précalcul', 'Voir la scène depuis sa caméra fixe (P)', { className: 'ed-tool ed-toggle', id: 'ed-preview' });
  ui.quality = el('select', { id: 'ed-quality', title: 'Qualité de l’aperçu' },
    el('option', { value: 'edit', textContent: 'Aperçu rapide' }), el('option', { value: 'final', textContent: 'Aperçu final' }));
  ui.bake = el('button', { type: 'button', className: 'ed-button secondary', textContent: 'Précalculer', id: 'ed-bake', title: 'Précalcule cette scène pour la livrer avec l’application' });
  ui.save = el('button', { type: 'button', className: 'ed-button primary', id: 'ed-save', title: 'Enregistrer (Ctrl+S)' }, 'Enregistrer');
  ui.dirty = el('span', { className: 'ed-dirty', textContent: 'Modifications non enregistrées', hidden: true });
  ui.canvas = el('canvas', { id: 'ed-canvas' });
  ui.library = el('div', { className: 'ed-panel-body', id: 'ed-library' });
  ui.hierarchy = el('div', { className: 'ed-panel-body', id: 'ed-hierarchy' });
  ui.inspector = el('div', { className: 'ed-panel-body', id: 'ed-inspector' });
  ui.status = el('p', { className: 'ed-status', id: 'ed-status', role: 'status' });
  ui.progressBar = el('span');
  ui.progressText = el('small', { textContent: 'Précalcul…' });
  ui.progress = el('div', { className: 'ed-progress', hidden: true }, el('div', { className: 'ed-progress-track' }, ui.progressBar), ui.progressText);
  ui.drop = el('div', { className: 'ed-drop', hidden: true }, el('strong', { textContent: 'Déposez vos modèles .glb / .gltf' }), el('span', { textContent: 'Ils seront copiés dans content/models/' }));
  ui.dialog = el('dialog', { className: 'ed-dialog' });
  ui.tabs = [['scene', 'Scène', 'Éditer la scène : placer, déplacer et régler les éléments'], ['trees', 'Modèles', 'Atelier des modèles : créer et modifier les sapins sans code']].map(([tab, label, title]) => {
    const button = tool(label, title, { className: 'ed-tool ed-tab' });
    button.dataset.tab = tab;
    return button;
  });
  ui.trees = el('section', { className: 'ed-trees', hidden: true });
  ui.help = el('p', { className: 'ed-help', textContent: 'Clic : sélectionner · Glisser : tourner · Clic droit : déplacer la vue · Molette : zoom · F : cadrer · Suppr : effacer' });

  root.className = 'ed';
  root.append(
    el('header', { className: 'ed-top' },
      el('div', { className: 'ed-brand' }, el('img', { src: logoUrl, alt: '' }), el('span', { className: 'ed-brand-text' }, el('strong', { textContent: 'Winterlight' }), ' ', el('em', { textContent: 'Éditeur' }))),
      el('div', { className: 'ed-group ed-segment ed-tabs' }, ...ui.tabs),
      el('div', { className: 'ed-group' }, ui.sceneSelect, ui.newScene),
      el('div', { className: 'ed-group' }, ui.undo, ui.redo),
      el('div', { className: 'ed-group ed-segment' }, ...ui.modes),
      el('div', { className: 'ed-group' }, ui.snap, ui.preview, ui.quality),
      el('div', { className: 'ed-spacer' }),
      ui.dirty, ui.bake, ui.save),
    el('aside', { className: 'ed-left' },
      el('div', { className: 'ed-panel' }, el('p', { className: 'ed-eyebrow', textContent: 'BIBLIOTHÈQUE' }), ui.library),
      el('div', { className: 'ed-panel grow' }, el('p', { className: 'ed-eyebrow', textContent: 'HIÉRARCHIE' }), ui.hierarchy)),
    el('main', { className: 'ed-view' }, ui.canvas, ui.drop, ui.help, ui.progress),
    el('aside', { className: 'ed-right' }, el('div', { className: 'ed-panel grow' }, el('p', { className: 'ed-eyebrow', textContent: 'INSPECTEUR' }), ui.inspector)),
    ui.trees,
    el('footer', { className: 'ed-foot' }, ui.status),
    ui.dialog);

  ui.bind = ed => {
      ui.tabs.forEach(button => button.addEventListener('click', () => ed.setTab(button.dataset.tab)));
      ui.tabs[0].setAttribute('aria-pressed', 'true');
    ui.sceneSelect.addEventListener('change', () => ed.loadScene(ui.sceneSelect.value));
    ui.newScene.addEventListener('click', () => ed.newScene());
    ui.undo.addEventListener('click', () => ed.undo());
    ui.redo.addEventListener('click', () => ed.redo());
    const setMode = mode => {
      ed.viewport.setMode(mode);
      ui.modes.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
    };
    ui.modes.forEach(button => button.addEventListener('click', () => setMode(button.dataset.mode)));
    ui.modes[0].setAttribute('aria-pressed', 'true');
    ui.snap.setAttribute('aria-pressed', 'false');
    ui.snap.addEventListener('click', () => {
      const on = ui.snap.getAttribute('aria-pressed') !== 'true';
      ui.snap.setAttribute('aria-pressed', String(on)); ed.viewport.setSnap(on);
    });
    ui.preview.setAttribute('aria-pressed', 'false');
    const togglePreview = () => {
      const on = ui.preview.getAttribute('aria-pressed') !== 'true';
      ui.preview.setAttribute('aria-pressed', String(on)); ed.setPreview(on);
    };
    ui.preview.addEventListener('click', togglePreview);
    ui.quality.addEventListener('change', () => ed.setQuality(ui.quality.value));
    ui.save.addEventListener('click', () => ed.save());
    ui.bake.addEventListener('click', () => ed.bake());

    window.addEventListener('keydown', event => {
      const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName) || ui.dialog.open;
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === 's') { event.preventDefault(); if (ed.tab === 'trees') ed.activeModels?.save(); else ed.save(); return; }
      if (ed.tab === 'trees') return;
      if (typing) return;
      if (mod && event.key.toLowerCase() === 'z') { event.preventDefault(); if (event.shiftKey) ed.redo(); else ed.undo(); return; }
      if (mod && event.key.toLowerCase() === 'y') { event.preventDefault(); ed.redo(); return; }
      if (mod && event.key.toLowerCase() === 'd') { event.preventDefault(); ed.duplicate(); return; }
      if (mod) return;
      const key = event.key.toLowerCase();
      if (key === 'w') setMode('translate');
      else if (key === 'e') setMode('rotate');
      else if (key === 'r') setMode('scale');
      else if (key === 'f') ed.viewport.focus();
      else if (key === 'p') togglePreview();
      else if (key === 'escape') ed.select(null);
      else if (key === 'delete' || key === 'backspace') { event.preventDefault(); ed.deleteSelection(); }
    });
    window.addEventListener('beforeunload', event => { if (ed.dirty || ed.trees?.dirty || ed.components?.dirty) { event.preventDefault(); event.returnValue = ''; } });

    // Glisser-déposer de modèles glTF sur la vue.
    const view = ui.canvas.parentElement;
    let depth = 0;
    view.addEventListener('dragenter', event => { if (event.dataTransfer?.types.includes('Files')) { depth++; ui.drop.hidden = false; } });
    view.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) ui.drop.hidden = true; });
    view.addEventListener('dragover', event => event.preventDefault());
    view.addEventListener('drop', event => {
      event.preventDefault(); depth = 0; ui.drop.hidden = true;
      [...(event.dataTransfer?.files ?? [])].forEach(file => ed.importModel(file));
    });
  };
  return ui;
}

let statusTimer = 0;
export function setStatus(ui, text, tone = 'info') {
  ui.status.textContent = text;
  ui.status.dataset.tone = tone;
  clearTimeout(statusTimer);
  if (tone === 'success') statusTimer = setTimeout(() => { ui.status.dataset.tone = 'info'; }, 4000);
}

// Boîte de dialogue maison (jamais confirm()/prompt() : ils bloquent la page).
export function openDialog(ui, { title, text, fields = [], confirm = 'Valider', danger = false }) {
  const dialog = ui.dialog;
  const inputs = fields.map(spec => {
    const input = spec.options
      ? el('select', { name: spec.name }, ...spec.options.map(([value, label]) => el('option', { value, textContent: label, selected: value === spec.value })))
      : el('input', { type: 'text', name: spec.name, value: spec.value ?? '', placeholder: spec.placeholder ?? '', ...(spec.pattern ? { pattern: spec.pattern } : {}) });
    return [spec.name, input, el('label', { className: 'ed-field' }, el('span', { className: 'ed-field-label', textContent: spec.label }), input)];
  });
  const cancel = el('button', { type: 'button', className: 'ed-button secondary', textContent: 'Annuler', value: 'cancel' });
  const ok = el('button', { type: 'submit', className: `ed-button ${danger ? 'danger' : 'primary'}`, textContent: confirm, value: 'ok' });
  const form = el('form', { method: 'dialog' }, el('h2', { textContent: title }), text ? el('p', { textContent: text }) : null,
    ...inputs.map(([, , wrap]) => wrap), el('div', { className: 'ed-dialog-actions' }, cancel, ok));
  dialog.replaceChildren(form);
  return new Promise(resolve => {
    cancel.addEventListener('click', () => dialog.close('cancel'));
    dialog.addEventListener('close', () => {
      resolve(dialog.returnValue === 'ok' ? (fields.length ? Object.fromEntries(inputs.map(([name, input]) => [name, input.value])) : true) : null);
    }, { once: true });
    dialog.returnValue = '';
    dialog.showModal();
    (inputs[0]?.[1] ?? ok).focus();
  });
}
