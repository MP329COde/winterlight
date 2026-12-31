// Panneaux de l'éditeur : bibliothèque, hiérarchie et inspecteur.
import { decorModels } from '../decor-models.js';
import { TREE_MODELS } from '../tree-models.js';
import { decorFamilies, familiesOfObject, familyLabel } from './customize-decor.js';
import { spanParamActs } from '../span-types.js';
import { paramActs } from '../model-effects.js';
import { ALIGN_ACTIONS, runAlign } from './actions.js';
import { presetGrid, segmentRows, programButton } from './garland-tool.js';
import { waterGroup, worksOnIce } from '../water-look.js';
import { paramSections, waterPresets } from './water-panel.js';
import { TREE_PRESETS } from '../tree-design.js';
import { applyPreset } from '../garland-presets.js';
import { ELEMENT_TYPES, TEXTURES, TEXTURE_LABELS, baseObjectLabel, cleanLook, describeBaseObject, isBaseId, isEffectObject } from '../scene-data.js';
import { shadeOf } from '../model-tint.js';
import { nameCounts } from '../scene-overlay.js';
import { baseTreeKey } from '../base-trees.js';
import { placementSection } from './placement.js';
import { PARAM_LABELS, VALUE_LABELS, el, field, signedStep, vectorField } from './fields.js';
import { t, language } from '../i18n.js';
import { houseSection } from './house-panel.js';
import { hasIcon, icon } from './icons.js';

const typeIcon = (type, size) => icon(hasIcon(type) ? type : 'other', size);

// Libellés des valeurs propres aux nouveaux types (Chevreuil, Acier…), sans écraser les existants.
for (const spec of Object.values(ELEMENT_TYPES)) for (const [value, text] of Object.entries(spec.valueLabels ?? {})) VALUE_LABELS[value] ??= text;
const paramLabel = (type, key) => ELEMENT_TYPES[type]?.labels?.[key] ?? PARAM_LABELS[key] ?? key;

// Libellés français des valeurs d'enum, par réglage (valeur technique inchangée).
// Repris des menus de src/app.js quand ils existent, pour rester cohérent avec l'application.
export const ENUM_LABELS = {
  palette: { classic: 'Classique rouge et or', nordic: 'Nordique blanc et argent', royal: 'Bleu royal', emerald: 'Émeraude et cuivre', rose: 'Rose poudré' },
  ornamentPalette: { classic: 'Classique rouge et or', nordic: 'Nordique blanc et argent', royal: 'Bleu royal', emerald: 'Émeraude et cuivre', rose: 'Rose poudré' },
  lightColor: { warm: 'Blanc chaud', gold: 'Doré', cold: 'Blanc froid', multicolor: 'Multicolore', candy: 'Sucre d’orge', forest: 'Forêt dorée',
    ice: 'Glace', sunset: 'Coucher de soleil', heritage: 'Rétro', custom: 'Personnalisées' },
  lightAnimation: { steady: 'Fixe', twinkle: 'Scintillement', breathe: 'Respiration', chase: 'Vague', program: 'Mon programme' },
  treeDecor: { model: 'Comme le modèle', origin: 'Habillage d’origine', ...Object.fromEntries(TREE_PRESETS.map(preset => [preset.id, preset.label])) },
  snowStyle: { fine: 'Fins et denses', fluffy: 'Gros et duveteux', blizzard: 'Tempête' },
  snowColor: { white: 'Blanc', blue: 'Bleuté', gold: 'Doré', pink: 'Rosé' },
  skyMood: { night: 'Nuit profonde', dawn: 'Aube', day: 'Plein jour', blueHour: 'Heure bleue', dusk: 'Crépuscule' },
  look: { natural: 'Naturelle', cinematic: 'Cinéma', cozy: 'Chaleureuse', frost: 'Givrée', vintage: 'Pellicule ancienne' },
  texture: { none: 'Aucune', planks: 'Parquet', stone: 'Pierre', plaster: 'Enduit', bark: 'Écorce', snow: 'Neige', fabric: 'Tissu',
    wool: 'Laine', paper: 'Papier', wicker: 'Osier', knit: 'Tricot', curlywool: 'Laine bouclée', felt: 'Feutre', plaid: 'Écossais', velour: 'Velours', leather: 'Cuir', veinedstone: 'Marbre', frost: 'Givre' },
  shape: { box: 'Cube', sphere: 'Sphère', cylinder: 'Cylindre', cone: 'Cône', plane: 'Panneau', torus: 'Anneau' },
  style: { parcel: 'Paquet', hatbox: 'Boîte ronde', pouch: 'Sac en feutre' },
  // « kind » est partagé par la lumière (ponctuelle, projecteur) et les traces (pas, chevreuil…).
  kind: { point: 'Ponctuelle', spot: 'Projecteur', boots: 'Pas de randonneur', deer: 'Chevreuil', fox: 'Renard', hare: 'Lièvre', sled: 'Luge', ski: 'Ski de fond' },
  runners: { wood: 'Bois cintré', metal: 'Acier' }
};
// Valeurs sans contexte (repli de VALUE_LABELS, qui ne garde qu'une étiquette par valeur).
for (const table of Object.values(ENUM_LABELS)) for (const [value, text] of Object.entries(table)) VALUE_LABELS[value] ??= text;

// Affiche les options d'un <select> d'enum avec le libellé propre à son réglage.
export function localizeOptions(node, key) {
  const table = ENUM_LABELS[key];
  if (table) for (const option of node.querySelectorAll('option')) if (table[option.value]) option.textContent = t(table[option.value]);
  return node;
}

// Nom lisible d'un élément ajouté : « Sapin 3 », « Congère 2 »… (préfixe français par type).
export const NAME_PREFIX = { tree: 'Sapin', gift: 'Cadeau', candle: 'Bougie', light: 'Lumière', primitive: 'Forme', model: 'Modèle',
  tracks: 'Traces', snowdrift: 'Congère', snowman: 'Bonhomme', lantern: 'Lanterne', logpile: 'Bûches', sled: 'Luge' };
const sourcePrefix = type => NAME_PREFIX[type] ?? ELEMENT_TYPES[type]?.label ?? type;
// Les noms automatiques suivent la langue de l’éditeur (« Light 1 », pas « Lumière 1 »).
const prefixOf = type => t(sourcePrefix(type));

// Plus petit numéro libre pour ce type parmi les noms déjà donnés (« Sapin 1 », « Sapin 2 »…).
export function nextElementName(type, elements) {
  const taken = new Set(elements.filter(item => item.type === type && item.name).map(item => item.name));
  const prefix = prefixOf(type);
  for (let n = 1; ; n++) if (!taken.has(`${prefix} ${n}`)) return `${prefix} ${n}`;
}

// Nom attribué automatiquement (« Sapin 3 ») plutôt que choisi par l'utilisateur.
export const isAutoName = element => !!element.name && [sourcePrefix(element.type), prefixOf(element.type)]
  .some(prefix => new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\d+$`).test(element.name));

// Nom affiché : le nom donné, sinon un nom calculé (anciennes scènes sans nom), sans l'enregistrer.
export function displayName(element, elements) {
  if (element.name) return element.name;
  const same = elements.filter(item => item.type === element.type);
  return `${prefixOf(element.type)} ${same.indexOf(element) + 1 || same.length + 1}`;
}

// Aide d'un champ : petit texte sous le champ, relié au contrôle (aria-describedby)
// et repris en info-bulle sur le libellé.
let helpCount = 0;
function withHelp(node, text) {
  if (!text) return node;
  const id = `ed-help-${++helpCount}`;
  const hint = el('small', { className: 'ed-hint ed-field-help', id, textContent: text });
  hint.style.gridColumn = '1 / -1';
  hint.style.margin = '0';
  node.append(hint);
  node.querySelector('.ed-field-label')?.setAttribute('title', text);
  for (const control of node.querySelectorAll('input, select')) control.setAttribute('aria-describedby', id);
  return node;
}

// Réglages d'ambiance proposés au niveau de la scène (surcharges de settings).
export const SCENE_SETTINGS = {
  skyMood: { type: 'enum', values: ['night', 'dawn', 'day', 'blueHour', 'dusk'], label: 'Ciel',
    help: 'Nuit profonde, heure bleue ou crépuscule : le ciel, la lune et les étoiles suivent ce moment (pas de soleil dans les scènes).' },
  look: { type: 'enum', values: ['natural', 'cinematic', 'cozy', 'frost', 'vintage'], label: 'Étalonnage' },
  exposure: { type: 'number', min: .3, max: 2.5, step: .01, label: 'Exposition' },
  snow: { type: 'bool', label: 'Chute de neige' },
  snowSpeed: { type: 'number', min: 0, max: 2, step: .01, label: 'Vitesse de la neige' },
  snowSize: { type: 'number', min: .5, max: 2, step: .01, label: 'Taille des flocons' },
  wind: { type: 'number', min: -1, max: 1, step: .01, label: 'Vent' },
  snowStyle: { type: 'enum', values: ['fine', 'fluffy', 'blizzard'], label: 'Style des flocons' },
  snowColor: { type: 'enum', values: ['white', 'blue', 'gold', 'pink'], label: 'Couleur des flocons' },
  snowAmount: { type: 'number', min: 0, max: 3, step: .05, label: 'Quantité de flocons' },
  snowSway: { type: 'number', min: 0, max: 3, step: .05, label: 'Balancement des flocons' },
  snowPermanent: { type: 'number', min: 0, max: 1.5, step: .05, label: 'Couche permanente au sol' },
  rainAmount: { type: 'number', min: 0, max: 2, step: .05, label: 'Pluie' },
  lightning: { type: 'number', min: 0, max: 1, step: .05, label: 'Éclairs (extérieurs)',
    help: 'Fréquence des éclairs (0 : aucun).' },
  clouds: { type: 'bool', label: 'Nuages' },
  cloudModel: { type: 'enum', values: Object.keys(decorModels.cloudModel.choices), labels: decorModels.cloudModel.choices, label: 'Modèle de nuages' },
  cloudCover: { type: 'number', min: 0, max: 2, step: .05, label: 'Couverture du ciel' },
  cloudDrift: { type: 'number', min: -6, max: 6, step: .5, label: 'Vitesse des nuages' },
  fog: { type: 'bool', label: 'Brume' },
  fogDensity: { type: 'number', min: 0, max: .08, step: .001, label: 'Densité de la brume' },
  lights: { type: 'bool', label: 'Guirlandes' },
  lightColor: { type: 'enum', values: ['warm', 'gold', 'cold', 'multicolor', 'candy', 'forest', 'ice', 'sunset', 'heritage'], label: 'Couleur des guirlandes' },
  lightAnimation: { type: 'enum', values: ['steady', 'twinkle', 'breathe', 'chase', 'program'], label: 'Animation des guirlandes' },
  treeDecor: { type: 'enum', values: ['model', 'origin', ...TREE_PRESETS.map(preset => preset.id)], label: 'Disposition du sapin' },
  ornamentPalette: { type: 'enum', values: ['classic', 'nordic', 'royal', 'emerald', 'rose'], label: 'Décorations du sapin' },
  fireStrength: { type: 'number', min: 0, max: 2, step: .01, label: 'Intensité du feu' },
  fireColor: { type: 'number', min: -1, max: 1, step: .01, label: 'Température du feu' },
  roomLight: { type: 'number', min: 0, max: 2, step: .01, label: 'Lumière de la pièce',
    help: 'Intensité des lampes d’ambiance de la pièce (1 : normale, 0 : éteintes).' },
  roomLightTint: { type: 'number', min: -1, max: 1, step: .01, label: 'Teinte de la lumière',
    help: 'De la lumière froide (-1) à la lumière chaude (+1).' },
  moonLight: { type: 'number', min: 0, max: 2, step: .01, label: 'Lumière de la lune',
    help: 'Intensité du clair de lune et de la lune dans le ciel (1 : normale, 0 : aucune).' }
};

export { renderLibrary } from './library-panel.js';

// Libellé d'un objet de base : son nom lisible, sinon une description déduite de sa forme.
const GEOMETRY_LABELS = { BoxGeometry: 'Boîte', PlaneGeometry: 'Panneau', CylinderGeometry: 'Cylindre', SphereGeometry: 'Sphère',
  CircleGeometry: 'Disque', TorusGeometry: 'Anneau', TubeGeometry: 'Tube', ConeGeometry: 'Cône', LatheGeometry: 'Pièce tournée',
  ExtrudeGeometry: 'Pièce profilée', ShapeGeometry: 'Forme plate', RingGeometry: 'Anneau plat', CapsuleGeometry: 'Capsule' };
export function objectLabel(object) {
  if (object.userData.label) return object.userData.label;
  // Libellé composé (« famille · modèle ») : chaque partie se traduit.
  // Conifère du paysage : le nom du modèle, pas son identifiant (« pin-vaporeux »). Chaque partie se traduit.
  if (object.name) return baseObjectLabel(object.name).split(' · ').map(part => t(TREE_MODELS.find(model => model.id === part)?.label ?? part)).join(' · ');
  if (object.isLight) return object.isSpotLight ? t('Projecteur') : object.isPointLight ? t('Lumière ponctuelle') : object.isDirectionalLight ? t('Lumière directionnelle')
    : object.isHemisphereLight ? t('Lumière du ciel') : t('Lumière');
  if (object.isPoints) return 'Particules';
  if (object.isMesh) {
    const box = new object.position.constructor(), size = new object.position.constructor();
    const bounds = (object.geometry.boundingBox ?? (object.geometry.computeBoundingBox(), object.geometry.boundingBox)).clone().applyMatrix4(object.matrixWorld);
    bounds.getSize(size); bounds.getCenter(box);
    const max = Math.max(size.x, size.y, size.z);
    let label = t(GEOMETRY_LABELS[object.geometry.type] ?? 'Maillage');
    if (max > 2 && size.y < max * .06) label = box.y < .4 ? t('Sol') : box.y > 3 ? t('Plafond') : t('Plateau');
    else if (max > 2.4 && Math.min(size.x, size.z) < max * .06 && size.y > 2) label = t('Mur');
    return object.isInstancedMesh ? `${label} ×${object.count}` : label;
  }
  // Groupe anonyme : nommé d'après son premier descendant nommé (hors effets), sinon « Ensemble ».
  const kids = object.children.filter(child => !child.userData.editorHelper && child.name !== 'scene-overlay');
  let named = null;
  for (let queue = [...kids]; queue.length && !named;) {
    const next = queue.shift();
    if (next.name && !isEffectObject(next.name)) named = next;
    else queue.push(...next.children.filter(child => !child.userData.editorHelper));
  }
  if (named) return kids.length > 1 ? (kids.length > 2 ? t('{name} et {count} autres', { name: baseObjectLabel(named.name), count: kids.length - 1 }) : t('{name} et {count} autre', { name: baseObjectLabel(named.name), count: kids.length - 1 })) : baseObjectLabel(named.name);
  return kids.length === 1 ? t('Ensemble d’une pièce') : t('Ensemble de {count} pièces', { count: kids.length });
}

// Renommage sur place : Entrée valide, Échap annule.
function renameRow(ed, row, element) {
  const name = row?.querySelector('.ed-row-name');
  if (!name) return;
  const input = el('input', { type: 'text', value: displayName(element, ed.doc.elements), maxLength: 80, ariaLabel: t('Nom') });
  let done = false;
  const finish = keep => {
    if (done) return;
    done = true;
    const value = input.value.trim();
    if (keep && value && value !== name.textContent) ed.updateElement(element.id, item => { item.name = value; }, 'element');
    else input.replaceWith(name);
  };
  input.addEventListener('keydown', event => { event.stopPropagation(); if (event.key === 'Enter') finish(true); else if (event.key === 'Escape') finish(false); });
  input.addEventListener('blur', () => finish(true));
  input.addEventListener('click', event => event.stopPropagation());
  name.replaceWith(input);
  input.select();
}

export function renderHierarchy(ed, root) {
  ed.rowOf = id => root.querySelector(`.ed-row[data-element="${id}"]`);
  const { doc, viewport: vp } = ed;
  const additive = event => event.shiftKey || event.ctrlKey || event.metaKey;
  const choose = (event, item) => additive(event) ? ed.toggleSelect(item) : ed.select(item);
  const rows = doc.elements.map(element => {
    const item = { kind: 'element', id: element.id };
    const eye = el('button', { type: 'button', className: 'ed-eye', title: element.hidden ? 'Afficher (H)' : 'Masquer (H)', ariaLabel: element.hidden ? 'Afficher' : 'Masquer' });
    eye.append(icon('eye', 15));
    eye.addEventListener('click', event => { event.stopPropagation(); ed.toggleElementHidden(element.id); });
    const row = el('li', { className: `ed-row${ed.isSelected(item) ? ' selected' : ''}${element.hidden ? ' hidden-object' : ''}`, title: `${displayName(element, doc.elements)} — ${ELEMENT_TYPES[element.type].description} (${element.id})` },
      eye, el('span', { className: 'ed-row-name', textContent: displayName(element, doc.elements) }),
      el('small', { textContent: `${element.locked ? '🔒 ' : ''}${element.group ? '⛓ ' : ''}${t(ELEMENT_TYPES[element.type].label)}` }));
    row.dataset.element = element.id;
    row.addEventListener('click', event => choose(event, item));
    row.addEventListener('dblclick', event => { event.preventDefault(); renameRow(ed, row, element); });
    // Actions au survol (et toujours sur la ligne choisie) : sans passer par le panneau de droite.
    const act = (symbol, title, run) => {
      const node = el('button', { type: 'button', className: 'ed-row-act', title: t(title), ariaLabel: t(title), textContent: symbol });
      node.addEventListener('click', event => { event.stopPropagation(); ed.select(item); run(); });
      return node;
    };
    row.append(el('span', { className: 'ed-row-acts' }, act('◎', 'Cadrer', () => ed.viewport.focus()), act('✎', 'Renommer', () => renameRow(ed, ed.rowOf(element.id), element)),
      act('⧉', 'Dupliquer', () => ed.duplicate()), act('✕', 'Supprimer', () => ed.deleteSelection())));
    return row;
  });

  // Objets de la scène : arborescence (racines de la scène, enfants dépliables), cibles calculées une fois.
  const scene = vp.engine.scene, counts = nameCounts(scene);
  const removed = new Set(doc.remove), moved = new Set(doc.overrides.filter(item => item.position || item.rotation || item.scale).map(item => item.target));
  const selectedObjects = new Set(ed.selectedItems.filter(item => item.kind === 'base').map(item => vp.baseObject(item.name)).filter(Boolean));
  // Les ancêtres des objets sélectionnés sont dépliés.
  ed.openNodes ??= new Set();
  const openAuto = new Set();
  for (const object of selectedObjects) for (let o = object.parent; o && o !== scene; o = o.parent) openAuto.add(o);
  const LIMIT = 150;
  const nodeRows = (object, depth) => {
    const target = vp.targetOf(object, counts);
    if (!target) return [];
    const item = { kind: 'base', name: target };
    const hidden = removed.has(target), inactive = !hidden && !object.visible;
    const kids = vp.baseKids(object);
    const open = kids.length > 0 && (ed.openNodes.has(target) || openAuto.has(object));
    const eye = el('button', { type: 'button', className: 'ed-eye', title: hidden ? 'Afficher' : 'Masquer', ariaLabel: hidden ? 'Afficher' : 'Masquer' }, icon(hidden ? 'eyeoff' : 'eye'));
    eye.addEventListener('click', event => { event.stopPropagation(); ed.toggleBase(target); });
    const toggle = el('span', { style: 'display:inline-block;min-width:1.1em;color:var(--text-muted)', title: kids.length ? t('{count} sous-objet(s)', { count: kids.length }) : '' });
    if (kids.length) toggle.append(icon(open ? 'chevronDown' : 'chevronRight', 12));
    toggle.addEventListener('click', event => {
      if (!kids.length) return;
      event.stopPropagation();
      if (open) { ed.openNodes.delete(target); for (let o = object; o && o !== scene; o = o.parent) openAuto.delete(o); } else ed.openNodes.add(target);
      renderHierarchy(ed, root);
    });
    const label = objectLabel(object), description = object.name ? describeBaseObject(object.name) : null;
    const technical = object.name && label !== object.name ? el('small', { className: 'ed-row-technical', textContent: object.name, style: 'opacity:.6;font-family:var(--font-mono);font-size:10px' }) : null;
    const badge = hidden ? t('masqué') : moved.has(target) ? t('déplacé') : inactive ? t('inactif') : kids.length ? String(kids.length) : null;
    const row = el('li', { className: `ed-row base${hidden || inactive ? ' hidden-object' : ''}${ed.isSelected(item) ? ' selected' : ''}`,
      title: [label, object.name && label !== object.name ? `(${object.name})` : `(${target})`, description ? `— ${description}` : null,
        inactive ? '— variante inactive (masquée par les réglages de la scène)' : null].filter(Boolean).join(' ') },
    eye, el('span', { className: 'ed-row-name', style: `padding-left:${depth * 12}px` }, toggle, label, technical ? ' ' : null, technical), badge ? el('small', { textContent: badge }) : null);
    row.dataset.base = target;
    row.addEventListener('click', event => choose(event, item));
    row.addEventListener('dblclick', () => { ed.select(item); vp.focus(); });
    const list = [row];
    if (open) {
      for (const kid of kids.slice(0, LIMIT)) list.push(...nodeRows(kid, depth + 1));
      if (kids.length > LIMIT) list.push(el('li', { className: 'ed-hint', style: `padding-left:${(depth + 1) * 12 + 34}px`, textContent: `… ${kids.length - LIMIT} autres (cliquez dans la vue pour les atteindre)` }));
    }
    return list;
  };
  // Racines rangées : objets, familles « famille:variante » repliées, effets techniques à part.
  const groups = new Map(), plain = [], effects = [];
  // Un groupe racine anonyme (simple conteneur de la scène) est déplié : ses enfants deviennent des racines.
  const roots = vp.baseRoots().flatMap(object => !object.name && !object.isMesh && !object.isLight && vp.baseKids(object).length > 1 ? vp.baseKids(object) : [object]);
  for (const object of roots) {
    if (isEffectObject(object.name ?? '')) effects.push(object);
    else if (object.name?.includes(':') && !object.name.startsWith('reference:')) {
      const family = object.name.split(':')[0];
      if (!groups.has(family)) groups.set(family, []);
      groups.get(family).push(object);
    } else plain.push(object);
  }
  ed.openFamilies ??= new Set();
  const familyBlock = (key, title, tip, list) => {
    const open = ed.openFamilies.has(key) || list.some(object => selectedObjects.has(object) || openAuto.has(object));
    const details = el('details', { open });
    details.addEventListener('toggle', () => { if (details.open) ed.openFamilies.add(key); else ed.openFamilies.delete(key); });
    details.append(el('summary', { title: tip }, el('span', { textContent: title }), el('small', { textContent: String(list.length) })),
      el('ul', { className: 'ed-list' }, ...list.flatMap(object => nodeRows(object, 0))));
    return el('li', { className: 'ed-family' }, details);
  };
  const bases = [...plain.flatMap(object => nodeRows(object, 0)),
    ...[...groups].map(([family, list]) => familyBlock(family, baseObjectLabel(`${family}:`), [`${baseObjectLabel(`${family}:`)} (${family})`, describeBaseObject(`${family}:`)].filter(Boolean).join(' — '), list)),
    effects.length ? familyBlock('@effects', 'Effets', t('Ombres de contact, brumes, reflets, particules et lumières techniques.'), effects) : null].filter(Boolean);
  // Objets masqués : rappel avec un bouton pour les rétablir (même ceux enfouis dans l'arborescence).
  const hiddenRows = doc.remove.map(target => {
    const object = vp.baseObject(target);
    const restore = el('button', { type: 'button', className: 'ed-mini', textContent: t('Rétablir'), title: t('Afficher à nouveau cet objet') });
    restore.addEventListener('click', event => { event.stopPropagation(); ed.toggleBase(target); });
    const row = el('li', { className: `ed-row base hidden-object${ed.isSelected({ kind: 'base', name: target }) ? ' selected' : ''}`, title: target },
      el('span', {}, icon('eyeoff', 14)), el('span', { className: 'ed-row-name', textContent: object ? objectLabel(object) : `${target} (introuvable)` }), restore);
    row.addEventListener('click', event => object && choose(event, { kind: 'base', name: target }));
    return row;
  });
  // Le décor de la scène reste replié tant qu'on n'y touche pas.
  const decor = el('details', { className: 'ed-decor', open: ed.openDecor || selectedObjects.size > 0 },
    el('summary', {}, el('span', { textContent: t('Décor de la scène') }), el('small', { textContent: String(roots.length) })),
    el('p', { className: 'ed-hint' }, ...withIcon(t('Maj+clic : sélection multiple · {icon} : sous-objets · double-clic : cadrer.'), 'chevronRight')),
    bases.length ? el('ul', { className: 'ed-list' }, ...bases) : el('p', { className: 'ed-hint', textContent: t('Le studio vide ne contient que le sol et les lumières.') }));
  decor.addEventListener('toggle', () => { ed.openDecor = decor.open; });
  // Grande scène : éléments rangés par zone, pour la reprendre à la main sans chercher.
  const elementList = () => {
    if (rows.length <= 12) return el('ul', { className: 'ed-list' }, ...rows);
    const zones = new Map();
    doc.elements.forEach((element, i) => {
      const zone = elementZone(element);
      if (!zones.has(zone)) zones.set(zone, []);
      zones.get(zone).push(rows[i]);
    });
    ed.closedZones ??= new Set();
    return el('ul', { className: 'ed-list' }, ...ZONES.filter(zone => zones.has(zone)).map(zone => {
      const list = zones.get(zone);
      const details = el('details', { open: !ed.closedZones.has(zone) || list.some(row => row.classList.contains('selected')) });
      details.addEventListener('toggle', () => { if (details.open) ed.closedZones.delete(zone); else ed.closedZones.add(zone); });
      details.append(el('summary', {}, el('span', { textContent: t(zone) }), el('small', { textContent: String(list.length) })),
        el('ul', { className: 'ed-list' }, ...list));
      return el('li', { className: 'ed-family' }, details);
    }));
  };
  fill(root,
    el('h3', {}, t('Mes objets '), el('small', { textContent: String(doc.elements.length) })),
    rows.length ? elementList() : el('p', { className: 'ed-hint', textContent: t('Ajoutez des sapins, cadeaux, lumières, traces ou modèles depuis la bibliothèque.') }),
    decor,
    hiddenRows.length ? el('h3', {}, t('Objets masqués '), el('small', { textContent: String(hiddenRows.length) })) : null,
    hiddenRows.length ? el('ul', { className: 'ed-list' }, ...hiddenRows) : null
  );
  root.querySelector('.ed-row.selected')?.scrollIntoView?.({ block: 'nearest' });
}

const ZONES = ['Architecture', 'Mobilier et objets', 'Décor de Noël', 'Lumières', 'Extérieur'];
function elementZone(element) {
  const name = element.name ?? '';
  if (/dehors|^lac|ponton|montagne/i.test(name) || element.type === 'tracks' || element.type === 'snowdrift') return 'Extérieur';
  if (element.model?.startsWith('content/models/piece-')) return 'Architecture';
  if (element.type === 'light') return 'Lumières';
  return element.type === 'model' || element.type === 'primitive' ? 'Mobilier et objets' : 'Décor de Noël';
}

// replaceChildren n'ignore pas null : on retire les blocs optionnels absents.
// Les champs d'inspecteur sont reconstruits après validation ; garder le champ et le défilement actifs.
function fill(root, ...children) {
  const active = root.contains(document.activeElement) ? document.activeElement : null;
  const fieldKey = active?.closest?.('[data-param]')?.dataset.param;
  const scroll = root.scrollTop;
  root.replaceChildren(...children.filter(child => child !== null && child !== undefined && child !== false));
  root.scrollTop = scroll;
  if (!fieldKey) return;
  const wrapper = [...root.querySelectorAll('[data-param]')].find(node => node.dataset.param === fieldKey);
  const target = wrapper?.matches('input,select,textarea,button') ? wrapper : wrapper?.querySelector('input,select,textarea,button');
  target?.focus({ preventScroll: true });
}

// Section repliable de l'inspecteur ; l'état ouvert ou fermé est gardé pendant la séance.
const closedSections = new Set();
function section(title, ...children) {
  const details = el('details', { className: 'ed-section', open: !closedSections.has(title) },
    el('summary', {}, el('h3', { textContent: title })), el('div', { className: 'ed-section-body' }, ...children.filter(Boolean)));
  details.addEventListener('toggle', () => { if (details.open) closedSections.delete(title); else closedSections.add(title); });
  return details;
}
function actionOverflow(title, ...children) {
  return el('details', { className: 'ed-action-overflow' },
    el('summary', { textContent: t(title) }), el('div', { className: 'ed-action-overflow-body' }, ...children.filter(Boolean)));
}
// Boutons ± sous les valeurs : montrés à la demande (18 boutons sinon).
let showNudges = false;
function transformSection(ed, value, commit) {
  const body = section(t('Transformation'), ...transformFields(ed, value, commit));
  body.classList.toggle('no-nudges', !showNudges);
  const toggle = el('button', { type: 'button', className: 'ed-mini ed-nudge-toggle', textContent: '±', title: t('Afficher les pas rapides'), ariaPressed: String(showNudges) });
  toggle.addEventListener('click', event => {
    event.preventDefault(); showNudges = !showNudges;
    body.classList.toggle('no-nudges', !showNudges); toggle.setAttribute('aria-pressed', String(showNudges));
  });
  body.querySelector('summary').append(toggle);
  return body;
}

// Élément verrouillé : ses champs de position restent lisibles mais fermés.
function locked(element, node) {
  if (element.locked) for (const input of node.querySelectorAll('input, .ed-nudge, .ed-reset')) input.disabled = true;
  return node;
}

// Niveau d'affichage d'un contrôle (data-level, voir modes.js) ; renvoie le nœud.
const lv = (node, level) => { node.dataset.level = level; return node; };
const keyed = (key, node) => { node.dataset.param = key; return node; };
const WATER_TYPES = new Set(['icelake', 'icepond', 'river']);
// Réglages de base d'un élément (couleur, taille) ; les autres paramètres sont au niveau Avancé.
const SIMPLE_PARAMS = new Set(['item', 'colors', 'bulbColor', 'bulb', 'blink', 'sag', 'greenery', 'paper', 'bow', 'ribbon', 'accent', 'wood', 'fabric', 'decor', 'open', 'painted', 'opening', 'material', 'glassType', 'style', 'shutters', 'shutterOpen', 'wreath', 'garland', 'color', 'lightColor', 'height', 'width', 'depth', 'radius', 'length', 'size']);
const paramLevel = (type, key) => SIMPLE_PARAMS.has(key) || (WATER_TYPES.has(type) && waterGroup(key)) || (type === 'deciduous' && key !== 'seed') ? 'simple' : 'advanced';

function transformFields(ed, value, commit) {
  const commitScale = v => commit('scale', v.map(n => n === 0 ? .001 : n));
  const scale = vectorField('Échelle', value.scale, {
    key: 'scale', step: .05, onCommit: commitScale,
    nudges: [0.9, 1.1], nudgeMode: 'multiply',
    nudgeLabel: (factor) => `${factor < 1 ? '−' : '+'}${Math.round(Math.abs(1 - factor) * 100)} %`,
    nudgeTitle: (factor, axis) => factor < 1
      ? t('Réduire de {pct} % sur {axis}', { pct: Math.round((1 - factor) * 100), axis: axis.toUpperCase() })
      : t('Agrandir de {pct} % sur {axis}', { pct: Math.round((factor - 1) * 100), axis: axis.toUpperCase() })
  });
  // Échelle uniforme : multiplie les trois axes d'un coup, sous le champ.
  const uniform = (factor, text, title) => el('button', {
    type: 'button', className: 'ed-nudge', textContent: text, title,
    onclick: () => {
      const next = [...scale.querySelectorAll('input[data-axis]')].map(input => Math.max(.01, Number(input.value) * factor));
      scale.update(next.map(n => +n.toFixed(3)));
      commitScale(next);
    }
  });
  scale.append(el('div', { className: 'ed-nudges ed-uniform' },
    el('span', { className: 'ed-nudge-caption', textContent: 'Échelle uniforme' }),
    uniform(0.9, '−10 %', t('Réduire l’échelle de 10 % sur les trois axes')),
    uniform(1.1, '+10 %', t('Agrandir l’échelle de 10 % sur les trois axes'))));
  const fields = [
    vectorField('Position', value.position, { key: 'position', step: .01, onCommit: v => commit('position', v) }),
    vectorField('Rotation (°)', value.rotation, {
      key: 'rotation', step: 5, onCommit: v => commit('rotation', v),
      nudges: [-15, -1, 1, 15], nudgeMode: 'add',
      nudgeTitle: (amount, axis) => t('Tourner de {amount}° autour de {axis}', { amount: signedStep(amount), axis: axis.toUpperCase() })
    }),
    scale
  ];
  // Rotation et échelle précises : niveau Avancé (la position reste au niveau Simple).
  lv(fields[1], 'advanced'); lv(fields[2], 'advanced');
  ed.transformInputs = fields;
  return fields;
}

export function renderInspector(ed, root) {
  ed.placementUpdate = null;
  const { doc, selection } = ed;
  ed.inspectorRoot = root;
  ed.transformInputs = null;
  if (selection && ed.extras.length) { renderMultiInspector(ed, root); return; }
  if (selection?.kind === 'element') {
    const element = doc.elements.find(item => item.id === selection.id);
    if (!element) { ed.select(null); return; }
    const type = ELEMENT_TYPES[element.type];
    const name = el('input', { type: 'text', value: element.name ?? '', placeholder: displayName(element, doc.elements), maxLength: 80, title: t('Identifiant technique : {id}', { id: element.id }) });
    name.addEventListener('change', () => ed.updateElement(element.id, item => { item.name = name.value.trim() || undefined; }, 'list'));
    const params = Object.entries(type.params).filter(([key, rule]) => {
      // Le tracé d'une guirlande se choisit dans la scène, pas dans un champ.
      if (rule.type === 'path' || rule.type === 'strokes') return false;
      // Réglage sans effet sur ce modèle (le bois d'un igloo).
      if (!paramActs(element.type, element.params, key) || !spanParamActs(element.type, element.params, key)) return false;
      // Longueur et festons viennent alors des points posés.
      if (element.type === 'stringlights' && element.params.points.length > 1 && ['length', 'swags'].includes(key)) return false;
      // Eau gelée : ni vagues ni lumière au fond ; eau libre : ni patins ni neige soufflée.
      if (element.params.surface === 'ice' && !worksOnIce(key)) return false;
      if (element.params.surface === 'ice' && ['shoreIce', 'floats', 'rocks'].includes(key) && element.type === 'icelake') return key === 'rocks';
      if (element.params.surface === 'water' && ['dust', 'scratches'].includes(key)) return false;
      if (element.type === 'light' && ['angle', 'penumbra'].includes(key)) return element.params.kind === 'spot';
      if (element.type === 'model' && key in type.params && !['overrideMaterial', 'castShadow'].includes(key)) return element.params.overrideMaterial;
      return true;
    }).map(([key, rule]) => keyed(key, lv(localizeOptions(withHelp(field(key, { ...rule, labels: type.valueLabels }, element.params[key], {
      label: paramLabel(element.type, key),
      onInput: value => ed.previewParam(element.id, key, value),
      onCommit: value => ed.updateElement(element.id, item => {
        item.params[key] = value;
        // Choisir une disposition prête remplace la décoration dessinée.
        if (element.type === 'tree' && key === 'decor') item.params.design = null;
        // Remplacer le matériau part de la couleur que l'objet montrait, pas du blanc.
        if (element.type === 'model' && key === 'overrideMaterial' && value && item.params.color === type.defaults.color) item.params.color = mainShade(ed, item) ?? item.params.color;
      }, 'element')
    }), type.help?.[key]), key), paramLevel(element.type, key))));
    const water = WATER_TYPES.has(element.type);
    const sections = paramSections(params, water ? key => waterGroup(key) : () => null).map(([title, nodes]) => section(t(title), ...nodes));
    const actions = actionOverflow('Actions sur l’objet', el('div', { className: 'ed-actions' },
      lv(button(t('Dupliquer'), () => ed.duplicate(), 'secondary', 'Ctrl+D'), 'advanced'),
      lv(button(t('Copier'), () => ed.copy(), 'secondary', 'Ctrl+C'), 'advanced'),
      button(t('Remplacer…'), () => ed.replace()),
      button(t('Modifier dans Blender'), () => ed.editInBlender()),
      button(t('Poser au sol'), () => ed.dropToFloor()),
      button(element.locked ? t('Déverrouiller') : t('Verrouiller'), () => ed.toggleLock(), 'secondary', 'L'),
      lv(button(element.hidden ? 'Afficher' : 'Masquer', () => ed.toggleHidden(), 'secondary', ed.studio?.prefs.keys.hide.toUpperCase()), 'advanced'),
      button(t('Supprimer'), () => ed.deleteSelection(), 'danger', 'Suppr'),
      lv(button('Cadrer', () => ed.viewport.focus(), 'secondary', 'F'), 'advanced')));
    fill(root, 
      el('header', { className: 'ed-inspector-head' }, el('p', { className: 'ed-eyebrow', textContent: t(type.label).toUpperCase() }),
        type.description ? el('p', { className: 'ed-hint ed-type-description', textContent: type.description }) : null,
        el('label', { className: 'ed-field' }, el('span', { className: 'ed-field-label', textContent: t('Nom') }), name),
        lv(el('p', { className: 'ed-hint', textContent: element.id, style: 'font-family:var(--font-mono);margin-top:0' }), 'expert'),
        element.model ? lv(el('p', { className: 'ed-hint', textContent: element.model }), 'expert') : null,
        element.type === 'light' ? el('p', { className: 'ed-hint', textContent: t('Chaque lumière ajoutée se règle une par une : intensité, couleur et portée.') }) : null),
      element.type === 'ground' ? null : placementSection(ed),
      element.type === 'customhouse' || element.type === 'house' ? houseSection(ed, element) : null,
      actions,
      element.type === 'ground' ? button(t('Ouvrir la rubrique Terrain'), () => ed.showLibrary('terrain'), 'primary') : null,
      ['ground', 'customhouse', 'decorcopy', 'light'].includes(element.type) ? null : button(t('Personnaliser…'), () => ed.customize(element), 'primary'),
        ['tree', 'conifer'].includes(element.type) ? treeButton(ed, element.params.model) : null,
      ['ground', 'customhouse', 'house'].includes(element.type) ? null : animationSection(ed, element),
      ['tree', 'conifer'].includes(element.type) ? decorateButton(ed, element.id) : null,
      ['ornament', 'wreath', 'deciduous'].includes(element.type) ? button(t('Accrocher des décorations…'), () => ed.hang()) : null,
      element.locked ? el('p', { className: 'ed-hint', textContent: t('Verrouillé : ni déplacé ni supprimé tant qu’il l’est.') }) : null,
      element.type === 'stringlights' ? section(t('Préréglages'), presetGrid(element.params, id => ed.updateElement(element.id, item => { item.params = applyPreset(item.params, id); }, 'element'))) : null,
      element.type === 'wirefence' ? button(t('Tracer une clôture dans la vue…'), () => ed.fence.start(element.params.style)) : null,
      element.type === 'river' ? button(t('Tracer une rivière dans la vue…'), () => ed.river.start()) : null,
      element.type === 'model' && !element.params.overrideMaterial ? tintSection(ed, element) : null,
      water ? section(t('Allure de l’eau'), waterPresets(element.params, patched => ed.updateElement(element.id, item => { item.params = patched; }, 'element'))) : null,
      ...sections,
      element.type === 'stringlights' ? section(t('Clignotement sur mesure'), programButton(element.params.program, element.params.blink === 'program',
        program => ed.updateElement(element.id, item => { item.params.blink = 'program'; item.params.program = program; for (const segment of item.params.segments ?? []) { delete segment.blink; delete segment.program; } }, 'element'))) : null,
      element.type === 'stringlights' && element.params.points.length > 1 ? section(t('Segments'), ...segmentRows(ed, element)) : null,
      locked(element, transformSection(ed, element, (key, value) => ed.updateElement(element.id, item => { item[key] = value; }, 'transform'))),
      lv(section(t('Paramètres bruts'), el('pre', { className: 'ed-hint', textContent: JSON.stringify(element.params, null, 2), style: 'white-space:pre-wrap;font-family:var(--font-mono)' })), 'expert'),
    );
    return;
  }
  if (selection?.kind === 'tree') {
    // Sapin de base : sa première modification le convertit en conifère (même place, même taille).
    const hidden = (doc.hiddenBase ?? []).some(entry => baseTreeKey(entry) === baseTreeKey(selection));
    fill(root,
      el('header', { className: 'ed-inspector-head' }, el('p', { className: 'ed-eyebrow', textContent: 'SAPIN DE LA FORÊT' }), el('h2', { textContent: t('Sapin de base') }),
        el('p', { className: 'ed-hint', textContent: `${selection.species.slice('conifer:'.length)} · instance ${selection.index}`, style: 'font-family:var(--font-mono);margin-top:0' }),
        el('p', { className: 'ed-hint', textContent: t('Le déplacer, le tourner ou le redimensionner le convertit en conifère modifiable ; le sapin d’origine est alors retiré de la scène.') })),
      actionOverflow('Actions sur l’objet', el('div', { className: 'ed-actions' },
        button('Cadrer', () => ed.viewport.focus(), 'secondary', 'F'),
        hidden ? button(t('Rétablir'), () => ed.toggleHidden(), 'secondary', ed.studio?.prefs.keys.hide.toUpperCase()) : button(t('Supprimer'), () => ed.deleteSelection(), 'danger', 'Suppr'))));
    return;
  }
  if (selection?.kind === 'base') {
    const object = ed.viewport.baseObject(selection.name);
    const scene = ed.viewport.engine.scene, counts = nameCounts(scene);
    const parent = object?.parent && object.parent !== scene ? object.parent : null;
    const parentTarget = parent ? ed.viewport.targetOf(parent, counts) : null;
    const kids = object ? ed.viewport.baseKids(object) : [];
    const override = doc.overrides.find(item => item.target === selection.name);
    const toDeg = r => [r.x, r.y, r.z].map(v => v * 180 / Math.PI);
    const current = { position: object ? object.position.toArray() : [0, 0, 0], rotation: object ? toDeg(object.rotation) : [0, 0, 0], scale: object ? object.scale.toArray() : [1, 1, 1] };
    const hidden = doc.remove.includes(selection.name);
    fill(root, 
      el('header', { className: 'ed-inspector-head' }, el('p', { className: 'ed-eyebrow', textContent: 'OBJET DE LA SCÈNE' }), el('h2', { textContent: object ? objectLabel(object) : baseObjectLabel(selection.name) }),
        lv(el('p', { className: 'ed-hint', textContent: selection.name, style: 'font-family:var(--font-mono);margin-top:0' }), 'expert'),
        object?.name && describeBaseObject(object.name) ? el('p', { className: 'ed-hint ed-type-description', textContent: describeBaseObject(object.name) }) : null,
        el('p', { className: 'ed-hint', textContent: 'Objet procédural : vous pouvez changer sa couleur et sa matière, le déplacer, le masquer ou le supprimer (il est alors masqué dans la scène, et rétablissable) ; la modification est enregistrée dans le JSON de la scène.' }),
        object && !object.visible && !hidden ? el('p', { className: 'ed-hint', textContent: 'Variante inactive : masquée par les réglages de la scène (modèle de pied, de tapis…).' }) : null),
      hidden ? null : placementSection(ed),
      el('label', { className: 'ed-field' }, el('span', { className: 'ed-field-label', textContent: t('Nom') }),
        el('input', { type: 'text', maxLength: 60, value: override?.name ?? '', placeholder: object ? objectLabel(object) : '',
          onchange: event => { const name = event.target.value.trim(); if (name) ed.overrideBase(selection.name, { name }); else ed.dropOverride(selection.name, ['name']); } })),
      lv(section('Affichage', field('visible', { type: 'bool' }, !hidden, { label: 'Visible', onCommit: () => ed.toggleBase(selection.name) })), 'advanced'),
      transformSection(ed, current, (key, value) => ed.overrideBase(selection.name, { [key]: value })),
      object ? lookSection(ed, selection.name, object, override) : null,
      decorButtons(ed, familiesOfObject(doc, object)),
      familiesOfObject(doc, object).some(family => family.startsWith('tree')) ? el('div', { className: 'ed-actions' }, decorateButton(ed), treeButton(ed, ed.baseSettings.treeModel)) : null,
      actionOverflow('Actions sur l’objet', el('div', { className: 'ed-actions' }, hidden ? null : button(t('Remplacer…'), () => ed.replace(), 'primary'), hidden ? null : button(t('Modifier dans Blender'), () => ed.editInBlender()), hidden ? null : button(t('Dupliquer'), () => ed.duplicate()), hidden ? null : button(t('Copier'), () => ed.copy()), override?.position || override?.rotation || override?.scale ? lv(button(t('Rétablir la position d’origine'), () => ed.resetBase(selection.name), 'secondary'), 'advanced') : null,
        lv(button('Cadrer', () => ed.viewport.focus(), 'secondary', 'F'), 'advanced'),
        hidden ? button(t('Rétablir'), () => ed.toggleBase(selection.name), 'secondary', ed.studio?.prefs.keys.hide.toUpperCase()) : button(t('Supprimer'), () => ed.deleteSelection(), 'danger', 'Suppr'))),
      parentTarget || kids.length ? lv(section('Structure',
        parentTarget ? parentButton(t('Parent : {name}', { name: objectLabel(parent) }), () => ed.select({ kind: 'base', name: parentTarget })) : null,
        kids.length ? el('ul', { className: 'ed-list' }, ...kids.slice(0, 40).map(kid => {
          const target = ed.viewport.targetOf(kid, counts);
          const row = el('li', { className: `ed-row${kid.visible ? '' : ' hidden-object'}`, title: target ?? '' }, el('span', {}, icon('child', 14)),
            el('span', { className: 'ed-row-name', textContent: objectLabel(kid) }), el('small', { textContent: ed.viewport.baseKids(kid).length ? `${ed.viewport.baseKids(kid).length}` : '' }));
          if (target) row.addEventListener('click', () => ed.select({ kind: 'base', name: target }));
          return row;
        }), kids.length > 40 ? el('li', { className: 'ed-hint', textContent: `… ${kids.length - 40} autres` }) : null) : null,
        el('p', { className: 'ed-hint', textContent: t('Un clic dans la vue choisit l’objet entier ; Alt+clic la pièce exacte.') })), 'advanced') : null);
    return;
  }
  renderSceneProperties(ed, root);
}

// Couleur de la plus grande partie d'un modèle chargé, telle qu'on la voit.
function mainShade(ed, element) {
  const parts = ed.viewport.overlay.parts(element.id);
  const main = parts.reduce((best, part) => !best || part.size > best.size ? part : best, null);
  return main ? element.tints?.[parts.indexOf(main)] ?? main.shade() : null;
}

// Teinte d'un modèle 3D, une couleur par matière du fichier ; la texture est gardée.
function tintSection(ed, element) {
  const parts = ed.viewport.overlay.parts(element.id);
  if (!parts.length) {
    // Fichier pas encore lu : le panneau est redessiné une fois, à l'arrivée du modèle.
    const asked = ed.partsAsked ??= new Set();
    if (!asked.has(element.id)) {
      asked.add(element.id);
      ed.viewport.overlay.loaded(element.id).then(() => {
        asked.delete(element.id);
        if (ed.selection?.id === element.id && ed.viewport.overlay.parts(element.id).length) { ed.viewport.select({ ...ed.selection }); renderInspector(ed, ed.inspectorRoot); }
      });
    }
    return null;
  }
  const set = (index, value) => ed.updateElement(element.id, item => {
    const tints = { ...item.tints };
    if (value) tints[index] = value; else delete tints[index];
    if (Object.keys(tints).length) item.tints = tints; else delete item.tints;
  }, 'element');
  return section(t('Teinte'), ...parts.map((part, index) => {
    const own = part.shade();
    return field(`tint-${index}`, { type: 'color' }, element.tints?.[index] ?? own, {
      label: part.name || (parts.length > 1 ? t('Partie {n}', { n: index + 1 }) : t('Couleur')),
      defaultValue: own, onReset: () => set(index, null), onCommit: value => set(index, value)
    });
  }));
}

// Couleur et matière d'un objet de la scène, enregistrées avec sa place dans le fichier.
function lookSection(ed, name, object, override) {
  let material = null;
  object.traverse(mesh => { if (!material && mesh.isMesh && mesh.material?.color && !Array.isArray(mesh.material)) material = mesh.material; });
  if (!material) return null;
  const look = cleanLook(override), set = (key, value) => ed.lookBase(name, { [key]: value });
  return section(t('Apparence'),
    field('color', { type: 'color' }, look.color ?? shadeOf(material), { label: 'Couleur', onCommit: value => set('color', value) }),
    field('texture', { type: 'enum', values: TEXTURES, labels: { ...TEXTURE_LABELS, none: 'D’origine' } }, look.texture ?? 'none', { label: 'Matière', onCommit: value => set('texture', value) }),
    field('plain', { type: 'bool' }, !!look.plain, { label: 'Couleur unie, sans texture', onCommit: value => set('plain', value) }),
    Object.keys(look).length ? button(t('Rétablir l’apparence d’origine'), () => ed.resetLook(name), 'secondary') : null);
}

// Plusieurs objets sélectionnés : liste, actions groupées ; la poignée les déplace ensemble.
function renderMultiInspector(ed, root) {
  const items = ed.selectedItems;
  const label = item => {
    if (item.kind === 'element') { const element = ed.doc.elements.find(e => e.id === item.id); return element ? displayName(element, ed.doc.elements) : item.id; }
    const object = ed.viewport.baseObject(item.name);
    return object ? objectLabel(object) : item.name;
  };
  const elements = items.filter(item => item.kind === 'element').length;
  fill(root,
    el('header', { className: 'ed-inspector-head' }, el('p', { className: 'ed-eyebrow', textContent: 'SÉLECTION MULTIPLE' }), el('h2', { textContent: t('{count} objets', { count: items.length }) }),
      el('p', { className: 'ed-hint', textContent: 'La poignée déplace, tourne ou met à l’échelle tout le groupe autour de son centre (G, R, S). Maj+clic retire un objet de la sélection.' })),
    placementSection(ed),
    section('Objets', el('ul', { className: 'ed-list' }, ...items.map(item => {
      const row = el('li', { className: `ed-row${item === ed.selection ? ' selected' : ''}` }, el('span', {}, typeIcon(item.kind === 'element' ? ed.doc.elements.find(e => e.id === item.id)?.type : 'cube', 14)),
        el('span', { className: 'ed-row-name', textContent: label(item) }), el('small', { textContent: item.kind === 'element' ? t('élément') : t('scène') }));
      row.addEventListener('click', event => event.shiftKey ? ed.toggleSelect(item) : ed.select(item));
      return row;
    }))),
    actionOverflow('Actions sur la sélection', el('div', { className: 'ed-actions' },
      elements ? button(t('Dupliquer'), () => ed.duplicate(), 'secondary', 'Ctrl+D') : null,
      elements ? button(t('Copier'), () => ed.copy(), 'secondary', 'Ctrl+C') : null,
      elements > 1 ? button(t('Grouper'), () => ed.group(), 'secondary', 'Ctrl+G') : null,
      ed.selectedElements().some(element => element.group) ? button(t('Dégrouper'), () => ed.ungroup(), 'secondary', 'Ctrl+Maj+G') : null,
      elements ? button(t('Verrouiller / déverrouiller'), () => ed.toggleLock(), 'secondary', 'L') : null,
      elements ? button(t('Poser au sol'), () => ed.dropToFloor()) : null,
      elements > 1 ? button(t('Poser sur le dernier choisi'), () => ed.putOnTop()) : null,
      ed.selectedElements().some(element => element.type === 'primitive') ? button(t('En faire un objet'), () => ed.objectFromSelection()) : null,
      button('Masquer / afficher', () => ed.toggleHidden(), 'secondary', ed.studio?.prefs.keys.hide.toUpperCase()),
      button(t('Supprimer'), () => ed.deleteSelection(), 'danger', 'Suppr'),
      button(t('Désélectionner'), () => ed.select(null), 'secondary', 'Échap'))),
    elements > 1 ? actionOverflow('Aligner et répartir', el('div', { className: 'ed-actions' }, ...ALIGN_ACTIONS.map(([label, axis, edge]) => button(t(label), () => runAlign(ed, axis, edge))))) : null);
}

// Animation au choix pour les objets qui n'en ont pas déjà dans leurs réglages.
function animationSection(ed, element) {
  if (ELEMENT_TYPES[element.type].params.motion) return null;
  const motion = element.motion ?? { kind: 'none', speed: 1, amount: 1 };
  const set = change => ed.updateElement(element.id, item => { item.motion = { ...motion, ...change }; if (item.motion.kind === 'none') delete item.motion; }, 'element');
  const kind = el('select', { ariaLabel: t('Mouvement') }, ...MOTIONS.map(([value, label]) => el('option', { value, textContent: t(label) })));
  kind.value = motion.kind;
  kind.addEventListener('change', () => set({ kind: kind.value }));
  const amount = (key, label, min, max) => field(key, { type: 'number', min, max, step: .1 }, motion[key], { label, onCommit: value => set({ [key]: value }) });
  return section(t('Animation'), el('label', { className: 'ed-field' }, el('span', { className: 'ed-field-label', textContent: t('Mouvement') }), kind),
    motion.kind === 'none' ? null : amount('speed', 'Vitesse du mouvement', .1, 4), motion.kind === 'none' ? null : amount('amount', 'Amplitude du mouvement', .1, 5));
}
const MOTIONS = [['none', 'Immobile'], ['spin', 'Rotation'], ['float', 'Flottement'], ['sway', 'Balancement'], ['pulse', 'Pulsation'], ['swing', 'Pendule'], ['bounce', 'Rebond'], ['drift', 'Va-et-vient'], ['orbit', 'Orbite']];

function button(text, onClick, variant = 'secondary', shortcut) {
  const node = el('button', { type: 'button', className: `ed-button ${variant}`, textContent: text, title: shortcut ? `${text} (${shortcut})` : text });
  node.addEventListener('click', onClick);
  return node;
}

// Texte traduit où la marque {icon} est remplacée par le pictogramme.
function withIcon(text, name) {
  const [before, after = ''] = text.split('{icon}');
  return [before, icon(name, 12), after];
}

function decorateButton(ed, id) {
  const node = button(t('Décorer le sapin…'), () => ed.decorateTree(id), 'primary');
  node.dataset.action = 'decorate-tree';
  return node;
}

function treeButton(ed, model) {
  const node = button(t('Dessiner un sapin…'), () => ed.drawTree(model));
  node.dataset.action = 'draw-tree';
  return node;
}

function decorButtons(ed, families) {
  if (!families.length) return null;
  return el('div', { className: 'ed-actions' }, ...families.map(family => {
    const node = button(families.length > 1 ? familyLabel(family) : t('Personnaliser…'), () => ed.customizeDecor(family), families.length > 1 ? 'secondary' : 'primary');
    node.dataset.decor = family;
    return node;
  }));
}

function parentButton(text, onClick) {
  const node = button(text, onClick);
  node.prepend(icon('up', 14), ' ');
  return node;
}

// Champs des réglages d'ambiance choisis, avec leur retour à la valeur par défaut.
export function settingFields(ed, keys) {
  const { doc } = ed;
  return keys.map(key => {
    const rule = SCENE_SETTINGS[key];
    const overridden = key in doc.settings;
    const node = withHelp(localizeOptions(field(key, rule, overridden ? doc.settings[key] : ed.baseSettings[key], {
      label: t(rule.label),
      onInput: value => ed.previewSetting(key, value),
      onCommit: value => ed.mutate(d => { d.settings[key] = value; if (key === 'treeDecor') delete d.settings.treeDesign; }, 'settings')
    }), key), rule.help && t(rule.help));
    node.classList.toggle('overridden', overridden);
    if (overridden) {
      const reset = el('button', { type: 'button', className: 'ed-reset', title: t('Revenir à la valeur par défaut'), ariaLabel: t('Revenir à la valeur par défaut') }, icon('reset', 14));
      reset.addEventListener('click', event => { event.preventDefault(); ed.mutate(d => { delete d.settings[key]; }, 'settings'); });
      node.querySelector('.ed-field-label').after(reset);
    }
    return node;
  });
}
function renderSceneProperties(ed, root) {
  const { doc } = ed;
  const custom = !isBaseId(doc.id);
  const label = lang => {
    const input = el('input', { type: 'text', value: doc.label[lang] ?? '', placeholder: lang === 'fr' ? t('Nom affiché') : 'Optionnel' });
    input.addEventListener('change', () => ed.mutate(d => { if (input.value.trim()) d.label[lang] = input.value.trim(); else delete d.label[lang]; }, 'meta'));
    return el('label', { className: 'ed-field' }, el('span', { className: 'ed-field-label', textContent: `Nom (${lang})` }), input);
  };
  const camera = doc.camera;
  const cameraSection = section(t('Caméra du précalcul'),
    el('p', { className: 'ed-hint', textContent: camera ? t('Caméra fixe définie pour cette scène.') : t('Caméra par défaut de la scène de base.') }),
    camera ? vectorField('Position', camera.position, { key: 'camera-position', step: .1, onCommit: v => ed.mutate(d => { d.camera.position = v; }, 'camera') }) : null,
    camera ? vectorField('Cible', camera.target, { key: 'camera-target', step: .1, onCommit: v => ed.mutate(d => { d.camera.target = v; }, 'camera') }) : null,
    camera ? field('fov', { type: 'number', min: 10, max: 100, step: 1 }, camera.fov, { label: 'Champ de vision (°)', onCommit: v => ed.mutate(d => { d.camera.fov = v; }, 'camera') }) : null,
    el('div', { className: 'ed-actions' },
      button(t('Utiliser la vue actuelle'), () => ed.mutate(d => { d.camera = ed.viewport.currentCamera(); }, 'camera'), 'secondary'),
      camera ? button(t('Caméra par défaut'), () => ed.mutate(d => { d.camera = null; }, 'camera'), 'secondary') : null));
  fill(root, 
    el('header', { className: 'ed-inspector-head' }, el('p', { className: 'ed-eyebrow', textContent: custom ? 'FOND PERSONNALISÉ' : t('SURCHARGE D’UNE SCÈNE') }),
      el('h2', { textContent: doc.label[language()] || doc.label.fr || t(ed.sceneName(doc.id)) }),
      el('p', { className: 'ed-hint', textContent: custom ? t('Base : {base} · content/scenes/{id}.json', { base: VALUE_LABELS[doc.base] ?? doc.base, id: doc.id }) : `content/scenes/${doc.id}.json` })),
    custom ? lv(section(t('Identité'), label('fr'), label('en')), 'advanced') : null,
    decorFamilies(doc).length ? section(t('Décor'), el('p', { className: 'ed-hint', textContent: t('Personnaliser le décor de la scène :') }), decorButtons(ed, decorFamilies(doc))) : null,
    el('div', { className: 'ed-actions' }, ed.viewport?.baseObject('decorated-tree')?.visible ? decorateButton(ed) : null, treeButton(ed)),
    lv(cameraSection, 'advanced'),
    section(t('Ambiance'), el('p', { className: 'ed-hint', textContent: t('La météo, la lumière et les guirlandes de la scène se règlent dans la bibliothèque.') }),
      el('div', { className: 'ed-actions' }, button(t('Météo'), () => ed.showLibrary('weather')), button(t('Lumière'), () => ed.showLibrary('light')), button(t('Guirlandes'), () => ed.showLibrary('garlands')),
        ['night', 'forest'].includes(doc.base ?? doc.id) ? button(t('Montagnes'), () => ed.mountains.open()) : null)),
    custom ? el('div', { className: 'ed-actions' }, button(t('Supprimer ce fond…'), () => ed.confirmDeleteScene(), 'danger')) : null);
}

export { PARAM_LABELS };
