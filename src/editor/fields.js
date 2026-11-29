// Champs typés de l'inspecteur : nombre (curseur + saisie), couleur, interrupteur, liste, vecteur.
import { interiorModels } from '../settings.js';

export const PARAM_LABELS = {
  model: 'Silhouette', height: 'Hauteur (m)', palette: 'Décorations', lightColor: 'Guirlande', bulbs: 'Ampoules',
  lights: 'Guirlande allumée', ornaments: 'Décorations visibles', snow: 'Neige sur les branches',
  style: 'Forme', width: 'Largeur', depth: 'Profondeur', paper: 'Papier', radius: 'Rayon', wax: 'Cire', lit: 'Allumée',
  flame: 'Intensité de la flamme', kind: 'Type', color: 'Couleur', intensity: 'Intensité', distance: 'Portée (m)',
  angle: 'Ouverture', penumbra: 'Pénombre', castShadow: 'Projette des ombres', shape: 'Forme', roughness: 'Rugosité',
  metalness: 'Métal', emissive: 'Émission', emissiveIntensity: 'Intensité d’émission', texture: 'Texture',
  textureRepeat: 'Répétition de la texture', opacity: 'Opacité', overrideMaterial: 'Remplacer le matériau'
};

export const VALUE_LABELS = {
  classic: 'Classique', nordic: 'Nordique', royal: 'Royal', emerald: 'Émeraude', rose: 'Rose',
  warm: 'Blanc chaud', gold: 'Doré', cold: 'Blanc froid', multicolor: 'Multicolore',
  parcel: 'Paquet', hatbox: 'Boîte ronde', pouch: 'Sac en feutre', point: 'Ponctuelle', spot: 'Projecteur',
  box: 'Cube', sphere: 'Sphère', cylinder: 'Cylindre', cone: 'Cône', plane: 'Panneau', torus: 'Anneau',
  none: 'Aucune', planks: 'Parquet', stone: 'Pierre', plaster: 'Enduit', bark: 'Écorce', snow: 'Neige', fabric: 'Tissu',
  wool: 'Laine', paper: 'Papier cadeau', wicker: 'Osier', night: 'Nuit', blueHour: 'Heure bleue', dusk: 'Crépuscule',
  steady: 'Fixe', twinkle: 'Scintillement', breathe: 'Respiration', chase: 'Chenillard', fireplace: 'Cheminée',
  forest: 'Forêt', tree: 'Sapin', cabin: 'Chalet', empty: 'Studio vide', natural: 'Naturel', cinematic: 'Cinéma',
  cozy: 'Cosy', frost: 'Givre', vintage: 'Vintage'
};

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(child => child !== null && child !== undefined));
  return node;
};
export { el };

const decimals = step => Math.max(0, -Math.floor(Math.log10(step)));

// onInput : modification en cours (aperçu) ; onCommit : fin de saisie (historique).
export function field(key, rule, value, { onInput, onCommit, label = PARAM_LABELS[key] ?? key } = {}) {
  const wrap = el('label', { className: 'ed-field' });
  const caption = el('span', { className: 'ed-field-label', textContent: label });
  wrap.dataset.field = key;
  if (rule.type === 'bool') {
    const input = el('input', { type: 'checkbox', checked: !!value, role: 'switch' });
    input.addEventListener('change', () => { onInput?.(input.checked); onCommit?.(input.checked); });
    wrap.classList.add('ed-switch');
    wrap.append(caption, input);
    return wrap;
  }
  if (rule.type === 'color') {
    const input = el('input', { type: 'color', value });
    const hex = el('code', { textContent: value });
    input.addEventListener('input', () => { hex.textContent = input.value; onInput?.(input.value); });
    input.addEventListener('change', () => onCommit?.(input.value));
    wrap.classList.add('ed-color');
    wrap.append(caption, el('span', { className: 'ed-color-row' }, input, hex));
    return wrap;
  }
  if (rule.type === 'enum' || rule.type === 'treeModel') {
    const options = rule.type === 'treeModel' ? interiorModels.map(model => [model.id, model.label]) : rule.values.map(v => [v, VALUE_LABELS[v] ?? v]);
    const select = el('select', {}, ...options.map(([v, text]) => el('option', { value: v, textContent: text, selected: v === value })));
    select.addEventListener('change', () => { onInput?.(select.value); onCommit?.(select.value); });
    wrap.append(caption, select);
    return wrap;
  }
  // Nombre : curseur borné et saisie exacte synchronisés.
  const step = rule.step ?? .01, digits = decimals(step);
  const range = el('input', { type: 'range', min: rule.min, max: rule.max, step, value });
  const number = el('input', { type: 'number', min: rule.min, max: rule.max, step, value: (+value).toFixed(digits) });
  const read = raw => {
    const n = Number(raw);
    if (!Number.isFinite(n)) return null;
    const bounded = Math.max(rule.min, Math.min(rule.max, n));
    return rule.integer ? Math.round(bounded) : bounded;
  };
  range.addEventListener('input', () => { const v = read(range.value); number.value = v.toFixed(digits); onInput?.(v); });
  range.addEventListener('change', () => onCommit?.(read(range.value)));
  number.addEventListener('change', () => {
    const v = read(number.value);
    if (v === null) { number.value = (+range.value).toFixed(digits); return; }
    range.value = v; number.value = v.toFixed(digits); onInput?.(v); onCommit?.(v);
  });
  wrap.classList.add('ed-number');
  wrap.append(el('span', { className: 'ed-field-head' }, caption, number), range);
  return wrap;
}

// Vecteur X/Y/Z en saisie numérique (position, rotation en degrés, échelle).
export function vectorField(label, value, { step = .01, onCommit, key }) {
  const wrap = el('div', { className: 'ed-vector' });
  wrap.dataset.field = key;
  const inputs = ['x', 'y', 'z'].map((axis, i) => {
    const input = el('input', { type: 'number', step, value: +(+value[i]).toFixed(3), title: `${label} ${axis.toUpperCase()}` });
    input.dataset.axis = axis;
    input.addEventListener('change', () => {
      const next = inputs.map(item => Number(item.value));
      if (next.every(Number.isFinite)) onCommit?.(next);
    });
    return input;
  });
  wrap.append(el('span', { className: 'ed-field-label', textContent: label }),
    el('div', { className: 'ed-vector-row' }, ...inputs.map((input, i) => el('span', { className: `ed-axis ed-axis-${'xyz'[i]}` }, el('b', { textContent: 'XYZ'[i] }), input))));
  wrap.update = next => inputs.forEach((input, i) => { if (document.activeElement !== input) input.value = +(+next[i]).toFixed(3); });
  return wrap;
}
