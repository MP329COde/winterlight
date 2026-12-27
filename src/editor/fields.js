// Champs typés de l'inspecteur : nombre (curseur + saisie), couleur, interrupteur, liste, vecteur.
import { icon } from './icons.js';
import { interiorModels } from '../settings.js';
import { t } from '../i18n.js';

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
  wool: 'Laine', paper: 'Papier cadeau', wicker: 'Osier', knit: 'Tricot', curlywool: 'Laine bouclée', felt: 'Feutre', plaid: 'Écossais', velour: 'Velours', leather: 'Cuir', veinedstone: 'Marbre', night: 'Nuit', blueHour: 'Heure bleue', dusk: 'Crépuscule', dawn: 'Aube', day: 'Plein jour',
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

// Flèche d'annulation dessinée (pictogramme SVG) ; même tracé que shell.js.
export const arrowIcon = flip => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${flip ? ' style="transform:scaleX(-1)"' : ''}><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>`;

const decimals = step => Math.max(0, -Math.floor(Math.log10(step)));

// onInput : modification en cours (aperçu) ; onCommit : fin de saisie (historique).
// Options facultatives : unit (suffixe affiché), defaultValue (+ onReset) : bouton de retour « revenir à cette valeur »,
// visible seulement quand la valeur en diffère. Le nœud renvoyé expose setValue(v) (mise à jour sans événement).
const same = (a, b) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-9 : String(a).toLowerCase() === String(b).toLowerCase());
const describeValue = (rule, v) => {
  if (rule.type === 'bool') return v ? t('oui') : t('non');
  if (rule.type === 'enum') return (Array.isArray(rule.values) ? t(VALUE_LABELS[v]) : rule.values?.[v]) ?? v;
  if (typeof v === 'number') return `${+v.toFixed(decimals(rule.step ?? .01))}${rule.unit ? ` ${rule.unit}` : ''}`;
  return String(v);
};
export function field(key, rule, value, { onInput, onCommit, label = PARAM_LABELS[key] ?? key, unit = rule.unit, defaultValue, onReset, resetTitle } = {}) {
  const wrap = el('label', { className: 'ed-field' });
  const caption = el('span', { className: 'ed-field-label', textContent: t(label) });
  wrap.dataset.field = key;
  let current = value, apply = () => {};
  const reset = defaultValue === undefined ? null : el('button', { type: 'button', className: 'ed-reset', 
    title: resetTitle ?? t('Revenir à {value}', { value: describeValue({ ...rule, unit }, defaultValue) }), ariaLabel: t('Réinitialiser {label}', { label: t(label) }) });
  reset?.append(icon('reset', 14));
  const sync = () => { reset?.classList.toggle('is-default', same(current, defaultValue)); };
  const emit = (v, commit = true) => { current = v; sync(); onInput?.(v); if (commit) onCommit?.(v); };
  if (reset) reset.addEventListener('click', event => {
    event.preventDefault(); event.stopPropagation();
    apply(defaultValue); current = defaultValue; sync();
    if (onReset) onReset(defaultValue); else { onInput?.(defaultValue); onCommit?.(defaultValue); }
  });
  wrap.setValue = v => { current = v; apply(v); sync(); };
  if (rule.type === 'bool') {
    const input = el('input', { type: 'checkbox', checked: !!value, role: 'switch' });
    input.addEventListener('change', () => emit(input.checked));
    apply = v => { input.checked = !!v; };
    wrap.classList.add('ed-switch');
    if (reset) wrap.classList.add('has-reset');
    wrap.append(caption, ...(reset ? [reset] : []), input);
    sync();
    return wrap;
  }
  if (rule.type === 'color') {
    const input = el('input', { type: 'color', value });
    const hex = el('code', { textContent: value });
    input.addEventListener('input', () => { hex.textContent = input.value; emit(input.value, false); });
    input.addEventListener('change', () => onCommit?.(input.value));
    apply = v => { input.value = v; hex.textContent = v; };
    wrap.classList.add('ed-color');
    wrap.append(caption, el('span', { className: 'ed-color-row' }, input, hex, ...(reset ? [reset] : [])));
    sync();
    return wrap;
  }
  if (rule.type === 'set') {
    // Plusieurs choix à la fois : une pastille par valeur.
    const boxes = rule.values.map(v => el('input', { type: 'checkbox', value: v, checked: value.includes(v) }));
    for (const box of boxes) box.addEventListener('change', () => emit(rule.values.filter((v, i) => boxes[i].checked)));
    apply = next => boxes.forEach(box => { box.checked = next.includes(box.value); });
    const group = el('div', { className: 'ed-chips', role: 'group', ariaLabel: t(label) },
      ...boxes.map(box => el('label', { className: 'ed-chip' }, box, el('span', { textContent: t(rule.labels?.[box.value] ?? VALUE_LABELS[box.value] ?? box.value) }))));
    // Un <div> : un <label> englobant cocherait la première pastille au clic sur le titre.
    const block = el('div', { className: 'ed-field' }, reset ? el('span', { className: 'ed-field-head' }, caption, reset) : caption, group);
    block.dataset.field = key; block.setValue = wrap.setValue;
    sync();
    return block;
  }
  if (rule.type === 'colors') {
    const row = el('div', { className: 'ed-palette', role: 'group', ariaLabel: t(label) });
    const paint = list => {
      const inputs = list.map((hex, i) => {
        const input = el('input', { type: 'color', value: hex, ariaLabel: t('Couleur {n}', { n: i + 1 }) });
        input.addEventListener('change', () => emit(current.map((c, k) => k === i ? input.value : c)));
        return input;
      });
      const add = el('button', { type: 'button', className: 'ed-mini', textContent: '+', title: t('Ajouter une couleur'), ariaLabel: t('Ajouter une couleur'), disabled: list.length >= 12 });
      add.addEventListener('click', event => { event.preventDefault(); emit([...current, list.at(-1) ?? '#ffd27a']); paint(current); });
      const remove = el('button', { type: 'button', className: 'ed-mini', textContent: '−', title: t('Retirer la dernière couleur'), ariaLabel: t('Retirer la dernière couleur'), disabled: !list.length });
      remove.addEventListener('click', event => { event.preventDefault(); emit(current.slice(0, -1)); paint(current); });
      row.replaceChildren(...inputs, add, remove);
    };
    paint(value);
    apply = next => paint(next);
    const block = el('div', { className: 'ed-field' }, reset ? el('span', { className: 'ed-field-head' }, caption, reset) : caption, row);
    block.dataset.field = key; block.setValue = wrap.setValue;
    sync();
    return block;
  }
  if (rule.type === 'enum' || rule.type === 'treeModel') {
    const options = rule.type === 'treeModel' ? interiorModels.map(model => [model.id, model.label])
      : Array.isArray(rule.values) ? rule.values.map(v => [v, t(rule.labels?.[v] ?? VALUE_LABELS[v] ?? v)]) : Object.entries(rule.values);
    const select = el('select', {}, ...options.map(([v, text]) => el('option', { value: v, textContent: text, selected: v === value })));
    select.addEventListener('change', () => emit(select.value));
    apply = v => { select.value = v; };
    wrap.append(reset ? el('span', { className: 'ed-field-head' }, caption, reset) : caption, select);
    sync();
    return wrap;
  }
  // Nombre : curseur borné et saisie exacte synchronisés (Entrée valide, Échap annule la saisie).
  const step = rule.step ?? .01, digits = decimals(step);
  const range = el('input', { type: 'range', min: rule.min, max: rule.max, step, value });
  const number = el('input', { type: 'number', min: rule.min, max: rule.max, step, value: (+value).toFixed(digits),
    title: `De ${rule.min} à ${rule.max}${unit ? ` (${unit})` : ''}` });
  const read = raw => {
    const n = Number(String(raw).replace(',', '.'));
    if (raw === '' || !Number.isFinite(n)) return null;
    const bounded = Math.max(rule.min, Math.min(rule.max, n));
    return rule.integer ? Math.round(bounded) : bounded;
  };
  apply = v => { range.value = v; if (document.activeElement !== number) number.value = (+v).toFixed(digits); };
  range.addEventListener('input', () => { const v = read(range.value); number.value = v.toFixed(digits); emit(v, false); });
  range.addEventListener('change', () => onCommit?.(read(range.value)));
  range.addEventListener('dblclick', () => { if (reset && !same(current, defaultValue)) reset.click(); });
  number.addEventListener('change', () => {
    const v = read(number.value);
    if (v === null) { number.value = (+range.value).toFixed(digits); return; }
    const clamped = Number(number.value.replace(',', '.')) !== v;
    range.value = v; number.value = v.toFixed(digits); emit(v);
    if (clamped) { number.animate?.([{ outline: '2px solid var(--warning, #d9a441)' }, { outline: '2px solid transparent' }], 900); number.title = `Valeur ramenée entre ${rule.min} et ${rule.max}`; }
  });
  number.addEventListener('keydown', event => {
    if (event.key === 'Escape') { number.value = (+range.value).toFixed(digits); number.blur(); event.stopPropagation(); }
    else if (event.key === 'Enter') number.blur();
  });
  wrap.classList.add('ed-number');
  const unitTag = unit ? el('small', { className: 'ed-unit', textContent: unit }) : null;
  wrap.append(el('span', { className: 'ed-field-head' }, caption, ...(reset ? [reset] : []),
    unitTag ? el('span', { className: 'ed-number-unit' }, number, unitTag) : number), range);
  sync();
  return wrap;
}

// Libellé signé d'un pas : « −15 », « +1 » (signe moins typographique).
export const signedStep = step =>`${step < 0 ? '−' : '+'}${Math.abs(step)}`;

// Vecteur X/Y/Z en saisie numérique (position, rotation en degrés, échelle).
// nudges : pas des boutons rapides sous chaque axe (ex. [-15, -1, 1, 15]) ;
// nudgeAxes : axes concernés ; nudgeMode : 'add' (ajout) ou 'multiply' (facteur, minimum 0.01) ;
// nudgeLabel(step, axis) et nudgeTitle(step, axis) : libellé et infobulle personnalisés.
export function vectorField(label, value, {
  step = .01, onCommit, key, nudges, nudgeAxes = ['x', 'y', 'z'], nudgeMode = 'add', nudgeLabel, nudgeTitle
} = {}) {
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
  const nudge = (input, axis, amount) => {
    const current = Number(input.value);
    const base = Number.isFinite(current) ? current : 0;
    const raw = nudgeMode === 'multiply' ? Math.max(.01, base * amount) : base + amount;
    input.value = +raw.toFixed(3);
    const next = inputs.map(item => Number(item.value));
    if (next.every(Number.isFinite)) onCommit?.(next);
  };
  const axisCells = ['x', 'y', 'z'].map((axis, i) => {
    const axisEl = el('span', { className: `ed-axis ed-axis-${axis}` }, el('b', { textContent: axis.toUpperCase() }), inputs[i]);
    if (!nudges?.length || !nudgeAxes.includes(axis)) return axisEl;
    const row = el('div', { className: 'ed-nudges' }, ...nudges.map(amount => el('button', {
      type: 'button',
      className: 'ed-nudge',
      textContent: nudgeLabel ? nudgeLabel(amount, axis) : signedStep(amount),
      title: nudgeTitle ? nudgeTitle(amount, axis) : `${label} ${axis.toUpperCase()} : ${signedStep(amount)}`,
      onclick: () => nudge(inputs[i], axis, amount)
    })));
    return el('div', { className: 'ed-axis-cell' }, axisEl, row);
  });
  wrap.append(el('span', { className: 'ed-field-label', textContent: t(label) }),
    el('div', { className: 'ed-vector-row' }, ...axisCells));
  wrap.update = next => inputs.forEach((input, i) => { if (document.activeElement !== input) input.value = +(+next[i]).toFixed(3); });
  return wrap;
}
