// Dispersion d'éléments : génère des éléments tous différents (graine par élément) dans
// une zone, avec un espacement minimal (échantillonnage de Poisson par lancer de
// fléchettes). scatterElements est pure (aucun DOM) ; openScatterDialog est l'interface.
import { ELEMENT_TYPES, uniqueId } from '../scene-data.js';
import { PARAM_LABELS } from './fields.js';

export const SCATTER_MAX = 500;
// Paramètres « de modèle » proposés par défaut dans la boîte de dialogue pour un sapin.
const TREE_SCATTER_PARAMS = ['bulbs', 'palette', 'lightColor'];

// Générateur pseudo-aléatoire déterministe (mulberry32) et hachage de graine.
function hashSeed(...parts) {
  let h = 2166136261 >>> 0;
  for (const char of parts.join('|')) { h ^= char.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h;
}
export function createRandom(seed) {
  let a = hashSeed(seed) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = (value, digits = 3) => Math.round(value * 10 ** digits) / 10 ** digits;
const isRange = value => Array.isArray(value) && value.length === 2 && value.every(Number.isFinite);
const between = (random, [min, max]) => min + (max - min) * random();
const pick = (random, list) => list[Math.min(list.length - 1, Math.floor(random() * list.length))];

// Tire une valeur valide pour un paramètre : plage [min, max] (nombres) ou liste de valeurs.
function drawParam(random, rule, spec) {
  if (rule.type === 'number') {
    const value = isRange(spec) ? between(random, spec) : pick(random, spec);
    if (!Number.isFinite(value)) return undefined;
    const bounded = Math.max(rule.min, Math.min(rule.max, value));
    return rule.integer ? Math.round(bounded) : round(bounded);
  }
  const value = pick(random, spec);
  if (rule.type === 'enum') return rule.values.includes(value) ? value : undefined;
  if (rule.type === 'bool') return typeof value === 'boolean' ? value : undefined;
  if (rule.type === 'color') return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : undefined;
  if (rule.type === 'treeModel') return typeof value === 'string' && /^[a-z0-9-]{1,40}$/.test(value) ? value : undefined;
  return undefined;
}

// Point uniforme dans la zone : rectangle centré { x, z, width, depth } ou disque { x, z, radius }.
function samplePoint(random, area) {
  if (Number.isFinite(area.radius)) {
    const r = area.radius * Math.sqrt(random()), angle = random() * Math.PI * 2;
    return [area.x + Math.cos(angle) * r, area.z + Math.sin(angle) * r];
  }
  return [area.x + (random() - .5) * area.width, area.z + (random() - .5) * area.depth];
}

function checkArea(area) {
  if (!area || !Number.isFinite(area.x) || !Number.isFinite(area.z)) throw new Error('Zone de dispersion invalide (x et z requis).');
  if (Number.isFinite(area.radius)) { if (area.radius < 0) throw new Error('Rayon de dispersion négatif.'); return; }
  if (!Number.isFinite(area.width) || !Number.isFinite(area.depth) || area.width < 0 || area.depth < 0)
    throw new Error('Zone de dispersion invalide (width et depth, ou radius, requis).');
}

/**
 * Disperse `count` éléments de type `type` dans `area`.
 * ranges : { height: [min, max] (paramètre height du type, en mètres), scale: [min, max] (échelle uniforme),
 *            rotationY: [min, max] (degrés), params: { <param>: [min, max] | [valeurs…] } }.
 *   Pour un paramètre numérique, deux nombres forment une plage ; plus de deux nombres une liste.
 * models : ids de modèles de sapin (type tree → params.model) ou chemins content/models/… (type model).
 * existing : éléments déjà présents (ids réservés, positions respectant aussi l'espacement).
 * Renvoie les éléments placés ; s'il est impossible de respecter l'espacement, la liste est plus courte
 * que `count` (abandon propre après un nombre borné d'essais).
 */
export function scatterElements({ type, count, area, ranges = {}, models = [], seed = 1, minSpacing = 0, existing = [], y } = {}) {
  const spec = ELEMENT_TYPES[type];
  if (!spec) throw new Error(`Type d'élément inconnu « ${type} ».`);
  checkArea(area);
  const total = Math.max(0, Math.min(SCATTER_MAX, Math.floor(Number(count) || 0)));
  if (type === 'model' && !models.length) throw new Error('Choisissez au moins un modèle 3D à disperser.');
  const spacing = Math.max(0, Number(minSpacing) || 0), spacing2 = spacing * spacing;
  const baseY = Number.isFinite(y) ? y : Number.isFinite(area.y) ? area.y : (type === 'light' ? 1.6 : 0);
  const taken = new Set(existing.map(item => item?.id).filter(Boolean));
  const points = existing.filter(item => Array.isArray(item?.position)).map(item => [item.position[0], item.position[2]]);
  const random = createRandom(`${seed}:place`);
  const maxAttempts = Math.max(200, total * 60);
  const placed = [];
  const root = type === 'model' ? 'modele' : spec.label;
  for (let attempt = 0; placed.length < total && attempt < maxAttempts; attempt++) {
    const [px, pz] = samplePoint(random, area);
    if (spacing2 && points.some(([qx, qz]) => (qx - px) ** 2 + (qz - pz) ** 2 < spacing2)) continue;
    points.push([px, pz]);
    const index = placed.length;
    const own = createRandom(`${seed}:element:${index}`); // graine propre à chaque élément
    const params = { ...spec.defaults };
    if (models.length && type !== 'model' && spec.params.model) params.model = pick(own, models);
    if (isRange(ranges.height) && spec.params.height) params.height = drawParam(own, spec.params.height, ranges.height);
    for (const [key, value] of Object.entries(ranges.params ?? {})) {
      const rule = spec.params[key];
      if (!rule || !Array.isArray(value) || !value.length) continue;
      const drawn = drawParam(own, rule, value);
      if (drawn !== undefined) params[key] = drawn;
    }
    const s = isRange(ranges.scale) ? round(Math.max(.01, between(own, ranges.scale))) : 1;
    const rotationY = isRange(ranges.rotationY) ? round(between(own, ranges.rotationY), 1) : 0;
    const id = uniqueId(root, taken);
    taken.add(id);
    const element = { id, type, position: [round(px), round(baseY), round(pz)], rotation: [0, rotationY, 0], scale: [s, s, s], params };
    if (type === 'model') element.model = pick(own, models);
    placed.push(element);
  }
  return placed;
}

// --- Boîte de dialogue ------------------------------------------------------------------

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(child => child !== null && child !== undefined && child !== false));
  return node;
};
const labelled = (text, ...controls) => el('label', { className: 'ed-field' }, el('span', { className: 'ed-field-label', textContent: text }), ...controls);
// step « any » : une valeur proposée (centre de la vue, -6,06…) ne doit jamais bloquer l'envoi du formulaire.
const numberInput = (value, { min, max, name } = {}) => el('input', { type: 'number', value, step: 'any', name: name ?? '', ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}) });
const row = (...children) => el('div', { style: 'display:flex;gap:8px;align-items:end;flex-wrap:wrap' }, ...children);
const pair = (label, [min, max], rule = {}) => {
  const a = numberInput(min, { ...rule, name: `${label}-min` }), b = numberInput(max, { ...rule, name: `${label}-max` });
  a.style.width = b.style.width = '84px';
  a.setAttribute('aria-label', `${label} minimum`); b.setAttribute('aria-label', `${label} maximum`);
  const node = labelled(label, row(a, el('span', { textContent: '→' }), b));
  node.read = () => [Number(a.value), Number(b.value)].sort((x, y) => x - y);
  return node;
};
// Liste de cases à cocher (valeurs d'un paramètre ou modèles).
const checklist = (label, options, checked = options.map(([value]) => value)) => {
  const boxes = options.map(([value, text]) => {
    const box = el('input', { type: 'checkbox', checked: checked.includes(value) });
    box.dataset.value = JSON.stringify(value);
    return [box, el('label', { style: 'display:inline-flex;gap:4px;align-items:center;margin-right:10px;font-size:12px' }, box, String(text))];
  });
  const node = el('fieldset', { style: 'border:0;padding:0;margin:0;display:grid;gap:4px' },
    el('legend', { className: 'ed-field-label', textContent: label, style: 'padding:0;margin-bottom:4px' }),
    el('div', {}, ...boxes.map(([, item]) => item)));
  node.read = () => boxes.filter(([box]) => box.checked).map(([box]) => JSON.parse(box.dataset.value));
  return node;
};

/**
 * Ouvre la boîte de dialogue de dispersion.
 * types : ids de types proposés (défaut : tous sauf « model » si aucun modèle) ;
 * models : { tree?: [{ id, label }], model?: [{ path, name }] } ou liste [{ id, label }] (modèles de sapin) ;
 * existing : éléments déjà présents ; area : zone initiale ; onApply(elements) à la validation.
 */
export function openScatterDialog(ui, { types, models = {}, existing = [], area: initialArea, valueLabels = {}, onApply } = {}) {
  const dialog = ui?.dialog ?? document.body.appendChild(el('dialog', { className: 'ed-dialog' }));
  const modelLists = Array.isArray(models) ? { tree: models } : models;
  const treeModels = (modelLists.tree ?? []).map(item => [item.id, item.label ?? item.id]);
  const fileModels = (modelLists.model ?? []).map(item => [item.path, item.name ?? item.path]);
  const available = (types ?? Object.keys(ELEMENT_TYPES)).filter(type => ELEMENT_TYPES[type] && (type !== 'model' || fileModels.length));
  const state = { type: available[0] ?? 'tree' };

  const typeSelect = el('select', { name: 'type' }, ...available.map(type => el('option', { value: type, textContent: ELEMENT_TYPES[type].label })));
  const countInput = numberInput(20, { min: 1, max: SCATTER_MAX, step: 1, name: 'count' });
  const seedInput = el('input', { type: 'text', name: 'seed', value: String(Math.floor(Math.random() * 1e6)) });
  const reseed = el('button', { type: 'button', className: 'ed-button secondary', textContent: '🎲', title: 'Nouvelle graine' });
  reseed.setAttribute('aria-label', 'Tirer une nouvelle graine');
  const shapeSelect = el('select', { name: 'shape' }, el('option', { value: 'rect', textContent: 'Rectangle' }), el('option', { value: 'disc', textContent: 'Disque' }));
  const a = initialArea ?? { x: 0, z: 0, width: 10, depth: 10 };
  const ax = numberInput(a.x, { step: .1, name: 'x' }), az = numberInput(a.z, { step: .1, name: 'z' });
  const aw = numberInput(a.width ?? (a.radius ?? 5) * 2, { min: 0, step: .1, name: 'width' }), ad = numberInput(a.depth ?? (a.radius ?? 5) * 2, { min: 0, step: .1, name: 'depth' });
  const ar = numberInput(a.radius ?? 5, { min: 0, step: .1, name: 'radius' });
  if (Number.isFinite(a.radius)) shapeSelect.value = 'disc';
  for (const input of [ax, az, aw, ad, ar]) input.style.width = '84px';
  const spacingInput = numberInput(1, { min: 0, step: .05, name: 'spacing' });
  spacingInput.style.width = '84px';
  const preview = el('p', { className: 'ed-hint', role: 'status' });
  preview.setAttribute('aria-live', 'polite');
  const specific = el('div', { style: 'display:grid;gap:10px' });
  const rectFields = row(labelled('Largeur (m)', aw), labelled('Profondeur (m)', ad));
  const discFields = row(labelled('Rayon (m)', ar));

  // Champs propres au type : hauteur, échelle, rotation, paramètres et modèles.
  let controls = {};
  const buildSpecific = () => {
    const spec = ELEMENT_TYPES[state.type];
    controls = { params: {} };
    const nodes = [];
    if (spec.params.height) {
      const h = spec.defaults.height;
      controls.height = pair('Hauteur (m)', [round(Math.max(spec.params.height.min, h * .7), 2), round(Math.min(spec.params.height.max, h * 1.3), 2)], spec.params.height);
      nodes.push(controls.height);
    }
    controls.scale = pair('Échelle', [1, 1], { min: .05, step: .05 });
    controls.rotationY = pair('Rotation Y (°)', [0, 360], { step: 5 });
    nodes.push(row(controls.scale, controls.rotationY));
    const keys = state.type === 'tree' ? TREE_SCATTER_PARAMS.filter(key => spec.params[key])
      : Object.keys(spec.params).filter(key => key !== 'height' && ['number', 'enum'].includes(spec.params[key].type));
    for (const key of keys) {
      const rule = spec.params[key], name = spec.labels?.[key] ?? PARAM_LABELS[key] ?? key, label = spec.help?.[key] ? `${name} — ${spec.help[key]}` : name;
      if (rule.type === 'number') {
        const d = spec.defaults[key];
        controls.params[key] = pair(label, [d, d], rule);
      } else if (rule.type === 'enum') {
        // Sapins : décorations et guirlandes variées par défaut ; autres types : la valeur par défaut seule.
        controls.params[key] = checklist(label, rule.values.map(v => [v, spec.valueLabels?.[v] ?? valueLabels[v] ?? v]), state.type === 'tree' ? undefined : [spec.defaults[key]]);
      } else continue;
      nodes.push(controls.params[key]);
    }
    if (state.type === 'tree' && treeModels.length) {
      // Tous les modèles cochés par défaut : chaque sapin dispersé a sa propre silhouette.
      controls.models = checklist('Modèles de sapin', treeModels);
      nodes.push(controls.models);
    } else if (state.type === 'model') {
      controls.models = checklist('Modèles 3D', fileModels);
      nodes.push(controls.models);
    }
    specific.replaceChildren(...nodes);
  };

  const readOptions = () => {
    const disc = shapeSelect.value === 'disc';
    const area = disc ? { x: Number(ax.value), z: Number(az.value), radius: Math.max(0, Number(ar.value)) }
      : { x: Number(ax.value), z: Number(az.value), width: Math.max(0, Number(aw.value)), depth: Math.max(0, Number(ad.value)) };
    const ranges = { scale: controls.scale.read(), rotationY: controls.rotationY.read(), params: {} };
    if (controls.height) ranges.height = controls.height.read();
    for (const [key, node] of Object.entries(controls.params)) {
      const value = node.read();
      if (value.length) ranges.params[key] = value;
    }
    return {
      type: state.type, count: Math.max(1, Math.min(SCATTER_MAX, Math.round(Number(countInput.value) || 1))), area, ranges,
      models: controls.models ? controls.models.read() : [], seed: seedInput.value.trim() || '1',
      minSpacing: Math.max(0, Number(spacingInput.value) || 0), existing
    };
  };

  let result = [];
  const update = () => {
    rectFields.hidden = shapeSelect.value === 'disc';
    discFields.hidden = shapeSelect.value !== 'disc';
    try {
      const options = readOptions();
      if (options.type === 'model' && !options.models.length) throw new Error('Cochez au moins un modèle 3D.');
      result = scatterElements(options);
      preview.textContent = result.length === options.count
        ? `${result.length} élément${result.length > 1 ? 's' : ''} placé${result.length > 1 ? 's' : ''}.`
        : `${result.length} élément${result.length > 1 ? 's' : ''} placé${result.length > 1 ? 's' : ''} sur ${options.count} : réduisez l’espacement ou agrandissez la zone.`;
      preview.dataset.tone = result.length === options.count ? 'info' : 'warning';
    } catch (error) {
      result = [];
      preview.textContent = error.message;
      preview.dataset.tone = 'error';
    }
    ok.disabled = !result.length;
  };

  const cancel = el('button', { type: 'button', className: 'ed-button secondary', textContent: 'Annuler', value: 'cancel' });
  const ok = el('button', { type: 'submit', className: 'ed-button primary', textContent: 'Disperser', value: 'ok' });
  const form = el('form', { method: 'dialog', noValidate: true, style: 'max-height:80vh;overflow:auto' },
    el('h2', { textContent: 'Disperser des éléments' }),
    el('p', { textContent: 'Place de nombreux éléments tous différents dans une zone, avec un espacement minimal. Même graine, même résultat.' }),
    row(labelled('Type', typeSelect), labelled('Nombre', countInput)),
    row(labelled('Zone', shapeSelect), labelled('Centre X (m)', ax), labelled('Centre Z (m)', az)),
    rectFields, discFields,
    row(labelled('Espacement min. (m)', spacingInput), labelled('Graine', row(seedInput, reseed))),
    specific, preview,
    el('div', { className: 'ed-dialog-actions' }, cancel, ok));
  countInput.style.width = '84px';
  seedInput.style.width = '110px';

  typeSelect.addEventListener('change', () => { state.type = typeSelect.value; buildSpecific(); update(); });
  reseed.addEventListener('click', () => { seedInput.value = String(Math.floor(Math.random() * 1e6)); update(); });
  form.addEventListener('input', update);
  form.addEventListener('change', update);
  cancel.addEventListener('click', () => dialog.close('cancel'));

  buildSpecific();
  dialog.style.width = 'min(560px, 94vw)';
  dialog.replaceChildren(form);
  update();
  return new Promise(resolve => {
    dialog.addEventListener('close', () => {
      dialog.style.width = '';
      const applied = dialog.returnValue === 'ok' && result.length ? result : null;
      if (applied) onApply?.(applied);
      resolve(applied);
    }, { once: true });
    dialog.returnValue = '';
    dialog.showModal();
    countInput.focus();
  });
}
