// Panneaux de l'éditeur : bibliothèque, hiérarchie et inspecteur.
import { ELEMENT_TYPES, isBaseId } from '../scene-data.js';
import { PARAM_LABELS, VALUE_LABELS, el, field, vectorField } from './fields.js';

const TYPE_ICONS = { tree: '🌲', gift: '🎁', candle: '🕯', light: '💡', primitive: '◼', model: '⬡' };

// Réglages d'ambiance proposés au niveau de la scène (surcharges de settings).
export const SCENE_SETTINGS = {
  skyMood: { type: 'enum', values: ['night', 'blueHour', 'dusk'], label: 'Ciel' },
  look: { type: 'enum', values: ['natural', 'cinematic', 'cozy', 'frost', 'vintage'], label: 'Étalonnage' },
  exposure: { type: 'number', min: .3, max: 2.5, step: .01, label: 'Exposition' },
  snow: { type: 'bool', label: 'Chute de neige' },
  snowSpeed: { type: 'number', min: 0, max: 2, step: .01, label: 'Vitesse de la neige' },
  snowSize: { type: 'number', min: .5, max: 2, step: .01, label: 'Taille des flocons' },
  wind: { type: 'number', min: -1, max: 1, step: .01, label: 'Vent' },
  fog: { type: 'bool', label: 'Brume' },
  fogDensity: { type: 'number', min: 0, max: .08, step: .001, label: 'Densité de la brume' },
  lights: { type: 'bool', label: 'Guirlandes' },
  lightColor: { type: 'enum', values: ['warm', 'gold', 'cold', 'multicolor'], label: 'Couleur des guirlandes' },
  lightAnimation: { type: 'enum', values: ['steady', 'twinkle', 'breathe', 'chase'], label: 'Animation des guirlandes' },
  ornamentPalette: { type: 'enum', values: ['classic', 'nordic', 'royal', 'emerald', 'rose'], label: 'Décorations du sapin' },
  fireStrength: { type: 'number', min: 0, max: 2, step: .01, label: 'Intensité du feu' },
  fireColor: { type: 'number', min: -1, max: 1, step: .01, label: 'Température du feu' },
  moonLight: { type: 'number', min: 0, max: 2, step: .01, label: 'Clair de lune' }
};

export function renderLibrary(ed, root) {
  fill(root, 
    el('h3', { textContent: 'Ajouter' }),
    el('div', { className: 'ed-add-grid' }, ...Object.entries(ELEMENT_TYPES).filter(([type]) => type !== 'model').map(([type, spec]) => {
      const button = el('button', { type: 'button', className: 'ed-add' }, el('span', { className: 'ed-add-icon', textContent: TYPE_ICONS[type] }), el('span', { textContent: spec.label }));
      button.dataset.add = type;
      button.addEventListener('click', () => ed.addElement(type));
      return button;
    })),
    el('h3', { textContent: 'Modèles 3D' }),
    ed.models.length
      ? el('ul', { className: 'ed-models' }, ...ed.models.map(model => {
        const item = el('li', {}, el('span', { className: 'ed-model-name', textContent: model.name, title: model.path }),
          el('small', { textContent: model.bytes < 1024 * 1024 ? `${Math.max(1, Math.round(model.bytes / 1024))} Kio` : `${(model.bytes / 1024 / 1024).toFixed(1)} Mio` }));
        const add = el('button', { type: 'button', className: 'ed-mini', textContent: 'Ajouter' });
        add.addEventListener('click', () => ed.addElement('model', { model: model.path, name: model.name.replace(/\.(glb|gltf)$/i, '') }));
        item.append(add);
        return item;
      }))
      : el('p', { className: 'ed-hint', textContent: 'Aucun modèle. Déposez un fichier .glb dans la vue ou importez-le.' }),
    (() => {
      const input = el('input', { type: 'file', accept: '.glb,.gltf', hidden: true, multiple: true });
      input.addEventListener('change', () => { [...input.files].forEach(file => ed.importModel(file)); input.value = ''; });
      const button = el('button', { type: 'button', className: 'ed-button secondary ed-import', textContent: 'Importer un modèle…' });
      button.addEventListener('click', () => input.click());
      return el('div', {}, button, input);
    })()
  );
}

export function renderHierarchy(ed, root) {
  const { doc, selection } = ed;
  const selected = item => (selection?.kind === 'element' && selection.id === item) || (selection?.kind === 'base' && selection.name === item);
  const rows = doc.elements.map(element => {
    const row = el('li', { className: `ed-row${selected(element.id) ? ' selected' : ''}` },
      el('span', { className: 'ed-row-icon', textContent: TYPE_ICONS[element.type] }),
      el('span', { className: 'ed-row-name', textContent: element.name || element.id }),
      el('small', { textContent: ELEMENT_TYPES[element.type].label }));
    row.dataset.element = element.id;
    row.addEventListener('click', () => ed.select({ kind: 'element', id: element.id }));
    return row;
  });
  const removed = new Set(doc.remove), moved = new Set(doc.overrides.map(item => item.target));
  const baseRow = object => {
    const hidden = removed.has(object.name);
    const eye = el('button', { type: 'button', className: 'ed-eye', textContent: hidden ? '◌' : '●', title: hidden ? 'Afficher' : 'Masquer' });
    eye.addEventListener('click', event => { event.stopPropagation(); ed.toggleBase(object.name); });
    const row = el('li', { className: `ed-row base${hidden ? ' hidden-object' : ''}${selected(object.name) ? ' selected' : ''}` },
      eye, el('span', { className: 'ed-row-name', textContent: object.name }), moved.has(object.name) ? el('small', { textContent: 'déplacé' }) : null);
    row.dataset.base = object.name;
    row.addEventListener('click', () => ed.select({ kind: 'base', name: object.name }));
    return row;
  };
  // Les objets nommés « famille:variante » (conifères, variantes de décor…) sont regroupés et repliés.
  const groups = new Map();
  for (const object of ed.viewport.baseObjects()) {
    const family = object.name.includes(':') ? object.name.split(':')[0] : '';
    if (!groups.has(family)) groups.set(family, []);
    groups.get(family).push(object);
  }
  const count = [...groups.values()].reduce((sum, list) => sum + list.length, 0);
  const bases = [...(groups.get('') ?? []).map(baseRow), ...[...groups].filter(([family]) => family).map(([family, list]) => {
    const open = list.some(object => selected(object.name) || removed.has(object.name) || moved.has(object.name));
    return el('li', { className: 'ed-family' }, el('details', { open }, el('summary', {}, el('span', { textContent: family }), el('small', { textContent: String(list.length) })),
      el('ul', { className: 'ed-list' }, ...list.map(baseRow))));
  })];
  fill(root, 
    el('h3', {}, 'Éléments ajoutés ', el('small', { textContent: String(doc.elements.length) })),
    rows.length ? el('ul', { className: 'ed-list' }, ...rows) : el('p', { className: 'ed-hint', textContent: 'Ajoutez des sapins, cadeaux, lumières ou modèles depuis la bibliothèque.' }),
    el('h3', {}, 'Objets de la scène ', el('small', { textContent: String(count) })),
    bases.length ? el('ul', { className: 'ed-list' }, ...bases) : el('p', { className: 'ed-hint', textContent: 'Le studio vide ne contient que le sol et les lumières.' })
  );
}

// replaceChildren n'ignore pas null : on retire les blocs optionnels absents.
function fill(root, ...children) { root.replaceChildren(...children.filter(child => child !== null && child !== undefined && child !== false)); }

function section(title, ...children) {
  return el('section', { className: 'ed-section' }, el('h3', { textContent: title }), ...children);
}

function transformFields(ed, value, commit) {
  const fields = [
    vectorField('Position', value.position, { key: 'position', step: .05, onCommit: v => commit('position', v) }),
    vectorField('Rotation (°)', value.rotation, { key: 'rotation', step: 5, onCommit: v => commit('rotation', v) }),
    vectorField('Échelle', value.scale, { key: 'scale', step: .05, onCommit: v => commit('scale', v.map(n => n === 0 ? .001 : n)) })
  ];
  ed.transformInputs = fields;
  return fields;
}

export function renderInspector(ed, root) {
  const { doc, selection } = ed;
  ed.transformInputs = null;
  if (selection?.kind === 'element') {
    const element = doc.elements.find(item => item.id === selection.id);
    if (!element) { ed.select(null); return; }
    const type = ELEMENT_TYPES[element.type];
    const name = el('input', { type: 'text', value: element.name ?? '', placeholder: element.id });
    name.addEventListener('change', () => ed.updateElement(element.id, item => { item.name = name.value.trim() || undefined; }, 'list'));
    const params = Object.entries(type.params).filter(([key]) => {
      if (element.type === 'light' && ['angle', 'penumbra'].includes(key)) return element.params.kind === 'spot';
      if (element.type === 'model' && key in type.params && !['overrideMaterial', 'castShadow'].includes(key)) return element.params.overrideMaterial;
      return true;
    }).map(([key, rule]) => field(key, rule, element.params[key], {
      onInput: value => ed.previewParam(element.id, key, value),
      onCommit: value => ed.updateElement(element.id, item => { item.params[key] = value; }, 'element')
    }));
    const actions = el('div', { className: 'ed-actions' },
      button('Dupliquer', () => ed.duplicate(), 'secondary', 'Ctrl+D'),
      button('Supprimer', () => ed.deleteSelection(), 'danger', 'Suppr'),
      button('Cadrer', () => ed.viewport.focus(), 'secondary', 'F'));
    fill(root, 
      el('header', { className: 'ed-inspector-head' }, el('p', { className: 'ed-eyebrow', textContent: type.label.toUpperCase() }),
        el('label', { className: 'ed-field' }, el('span', { className: 'ed-field-label', textContent: 'Nom' }), name),
        element.model ? el('p', { className: 'ed-hint', textContent: element.model }) : null),
      section('Transformation', ...transformFields(ed, element, (key, value) => ed.updateElement(element.id, item => { item[key] = value; }, 'transform'))),
      section('Paramètres', ...params),
      actions);
    return;
  }
  if (selection?.kind === 'base') {
    const object = ed.viewport.baseObject(selection.name);
    const override = doc.overrides.find(item => item.target === selection.name);
    const toDeg = r => [r.x, r.y, r.z].map(v => v * 180 / Math.PI);
    const current = { position: object ? object.position.toArray() : [0, 0, 0], rotation: object ? toDeg(object.rotation) : [0, 0, 0], scale: object ? object.scale.toArray() : [1, 1, 1] };
    const hidden = doc.remove.includes(selection.name);
    fill(root, 
      el('header', { className: 'ed-inspector-head' }, el('p', { className: 'ed-eyebrow', textContent: 'OBJET DE LA SCÈNE' }), el('h2', { textContent: selection.name }),
        el('p', { className: 'ed-hint', textContent: 'Objet procédural : vous pouvez le masquer ou le déplacer ; la modification est enregistrée dans la scène.' })),
      section('Affichage', field('visible', { type: 'bool' }, !hidden, { label: 'Visible', onCommit: () => ed.toggleBase(selection.name) })),
      section('Transformation', ...transformFields(ed, current, (key, value) => ed.overrideBase(selection.name, { [key]: value }))),
      el('div', { className: 'ed-actions' }, override ? button('Rétablir la position d’origine', () => ed.resetBase(selection.name), 'secondary') : null,
        button('Cadrer', () => ed.viewport.focus(), 'secondary', 'F')));
    return;
  }
  renderSceneProperties(ed, root);
}

function button(text, onClick, variant = 'secondary', shortcut) {
  const node = el('button', { type: 'button', className: `ed-button ${variant}`, textContent: text, title: shortcut ? `${text} (${shortcut})` : text });
  node.addEventListener('click', onClick);
  return node;
}

function renderSceneProperties(ed, root) {
  const { doc } = ed;
  const custom = !isBaseId(doc.id);
  const label = lang => {
    const input = el('input', { type: 'text', value: doc.label[lang] ?? '', placeholder: lang === 'fr' ? 'Nom affiché' : 'Optionnel' });
    input.addEventListener('change', () => ed.mutate(d => { if (input.value.trim()) d.label[lang] = input.value.trim(); else delete d.label[lang]; }, 'meta'));
    return el('label', { className: 'ed-field' }, el('span', { className: 'ed-field-label', textContent: `Nom (${lang})` }), input);
  };
  const camera = doc.camera;
  const cameraSection = section('Caméra du précalcul',
    el('p', { className: 'ed-hint', textContent: camera ? 'Caméra fixe définie pour cette scène.' : 'Caméra par défaut de la scène de base.' }),
    camera ? vectorField('Position', camera.position, { key: 'camera-position', step: .1, onCommit: v => ed.mutate(d => { d.camera.position = v; }, 'camera') }) : null,
    camera ? vectorField('Cible', camera.target, { key: 'camera-target', step: .1, onCommit: v => ed.mutate(d => { d.camera.target = v; }, 'camera') }) : null,
    camera ? field('fov', { type: 'number', min: 10, max: 100, step: 1 }, camera.fov, { label: 'Champ de vision (°)', onCommit: v => ed.mutate(d => { d.camera.fov = v; }, 'camera') }) : null,
    el('div', { className: 'ed-actions' },
      button('Utiliser la vue actuelle', () => ed.mutate(d => { d.camera = ed.viewport.currentCamera(); }, 'camera'), 'secondary'),
      camera ? button('Caméra par défaut', () => ed.mutate(d => { d.camera = null; }, 'camera'), 'secondary') : null));
  const settings = Object.entries(SCENE_SETTINGS).map(([key, rule]) => {
    const overridden = key in doc.settings;
    const node = field(key, rule, overridden ? doc.settings[key] : ed.baseSettings[key], {
      label: rule.label,
      onInput: value => ed.previewSetting(key, value),
      onCommit: value => ed.mutate(d => { d.settings[key] = value; }, 'settings')
    });
    node.classList.toggle('overridden', overridden);
    if (overridden) {
      const reset = el('button', { type: 'button', className: 'ed-reset', textContent: '↺', title: 'Revenir à la valeur par défaut' });
      reset.addEventListener('click', event => { event.preventDefault(); ed.mutate(d => { delete d.settings[key]; }, 'settings'); });
      node.querySelector('.ed-field-label').after(reset);
    }
    return node;
  });
  fill(root, 
    el('header', { className: 'ed-inspector-head' }, el('p', { className: 'ed-eyebrow', textContent: custom ? 'FOND PERSONNALISÉ' : 'SURCHARGE D’UNE SCÈNE' }),
      el('h2', { textContent: doc.label.fr || ed.sceneName(doc.id) }),
      el('p', { className: 'ed-hint', textContent: custom ? `Base : ${VALUE_LABELS[doc.base] ?? doc.base} · content/scenes/${doc.id}.json` : `content/scenes/${doc.id}.json` })),
    custom ? section('Identité', label('fr'), label('en')) : null,
    cameraSection,
    section('Ambiance', el('p', { className: 'ed-hint', textContent: 'Les valeurs marquées ↺ sont propres à cette scène.' }), ...settings),
    custom ? el('div', { className: 'ed-actions' }, button('Supprimer ce fond…', () => ed.confirmDeleteScene(), 'danger')) : null);
}

export { PARAM_LABELS };
