// Panneaux de l'éditeur : bibliothèque, hiérarchie et inspecteur.
import { paramActs } from '../model-effects.js';
import { placementControls, presetGrid, segmentRows } from './garland-tool.js';
import { applyPreset } from '../garland-presets.js';
import { ELEMENT_TYPES, baseObjectLabel, describeBaseObject, isBaseId, isEffectObject } from '../scene-data.js';
import { nameCounts } from '../scene-overlay.js';
import { baseTreeKey } from '../base-trees.js';
import { PARAM_LABELS, VALUE_LABELS, el, field, signedStep, vectorField } from './fields.js';
import { t } from '../i18n.js';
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
  lightAnimation: { steady: 'Fixe', twinkle: 'Scintillement', breathe: 'Respiration', chase: 'Vague' },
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
const prefixOf = type => NAME_PREFIX[type] ?? ELEMENT_TYPES[type]?.label ?? type;

// Plus petit numéro libre pour ce type parmi les noms déjà donnés (« Sapin 1 », « Sapin 2 »…).
export function nextElementName(type, elements) {
  const taken = new Set(elements.filter(item => item.type === type && item.name).map(item => item.name));
  const prefix = prefixOf(type);
  for (let n = 1; ; n++) if (!taken.has(`${prefix} ${n}`)) return `${prefix} ${n}`;
}

// Nom attribué automatiquement (« Sapin 3 ») plutôt que choisi par l'utilisateur.
export const isAutoName = element => !!element.name && new RegExp(`^${prefixOf(element.type).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\d+$`).test(element.name);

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
  cloudCover: { type: 'number', min: 0, max: 2, step: .05, label: 'Couverture du ciel' },
  cloudDrift: { type: 'number', min: -6, max: 6, step: .5, label: 'Vitesse des nuages' },
  fog: { type: 'bool', label: 'Brume' },
  fogDensity: { type: 'number', min: 0, max: .08, step: .001, label: 'Densité de la brume' },
  lights: { type: 'bool', label: 'Guirlandes' },
  lightColor: { type: 'enum', values: ['warm', 'gold', 'cold', 'multicolor', 'candy', 'forest', 'ice', 'sunset', 'heritage'], label: 'Couleur des guirlandes' },
  lightAnimation: { type: 'enum', values: ['steady', 'twinkle', 'breathe', 'chase'], label: 'Animation des guirlandes' },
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

function addGrid(ed, keep) {
  return el('div', { className: 'ed-add-grid' }, ...Object.entries(ELEMENT_TYPES).filter(keep).map(([type, spec]) => {
    const button = el('button', { type: 'button', className: 'ed-add', title: `${t(spec.label)} — ${spec.description}` },
      el('span', { className: 'ed-add-icon', ariaHidden: 'true' }, typeIcon(type, 20)), el('span', { textContent: t(spec.label) }));
    button.setAttribute('aria-description', spec.description);
    button.dataset.add = type;
    button.addEventListener('click', () => ed.addElement(type));
    return button;
  }));
}

export function renderLibrary(ed, root) {
  const catalog = el('button', { type: 'button', className: 'ed-button primary ed-catalog', textContent: t('Catalogue de modèles…'),
    title: t('Plus de mille modèles prêts à poser, avec vignettes et recherche') });
  catalog.addEventListener('click', () => ed.catalog.open());
  fill(root, 
    catalog,
    el('h3', { textContent: t('Ajouter') }),
    addGrid(ed, ([type, spec]) => type !== 'model' && !spec.category),
    el('h3', { textContent: t('Intérieur') }),
    addGrid(ed, ([, spec]) => spec.category === 'indoor'),
    el('h3', { textContent: t('Murs, portes et charpente') }),
    addGrid(ed, ([, spec]) => spec.category === 'structure'),
    el('h3', { textContent: t('Luminaires') }),
    addGrid(ed, ([, spec]) => spec.category === 'lighting'),
    el('h3', { textContent: t('Jouets et musique') }),
    addGrid(ed, ([, spec]) => spec.category === 'toys'),
    el('h3', { textContent: t('Cadeaux') }),
    addGrid(ed, ([, spec]) => spec.category === 'gifts'),
    el('h3', { textContent: t('Table et goûter') }),
    addGrid(ed, ([, spec]) => spec.category === 'table'),
    el('h3', { textContent: t('Vie extérieure') }),
    el('p', { className: 'ed-hint', textContent: t('Traces dans la neige et accessoires : à poser dehors ou sur le sol des vues par les fenêtres.') }),
    addGrid(ed, ([, spec]) => spec.category === 'outdoor'),
    (() => {
      const scatter = el('button', { type: 'button', className: 'ed-button secondary ed-scatter', textContent: 'Disperser…',
        title: 'Placer d’un coup de nombreux éléments tous différents (taille, modèle, réglages) dans une zone' });
      scatter.dataset.level = 'advanced';
      scatter.addEventListener('click', () => ed.scatter());
      return scatter;
    })(),
    (() => {
      const draw = el('button', { type: 'button', className: 'ed-button secondary ed-garland', textContent: t('Dessiner une guirlande…'),
        title: t('Cliquer les points d’accroche dans la vue, puis régler chaque segment') });
      draw.addEventListener('click', () => ed.garland.start());
      return draw;
    })(),
    placementControls(ed),
    (() => {
      const align = el('button', { type: 'button', className: 'ed-button secondary ed-align', textContent: t('Aligner des copies…'),
        title: t('Répéter l’élément choisi en rangée, en allée ou en cercle') });
      align.addEventListener('click', () => ed.align());
      return align;
    })(),
    lv(el('div', {}, el('h3', { textContent: t('Modèles 3D') }),
    ed.models.length
      ? el('ul', { className: 'ed-models' }, ...ed.models.map(model => {
        const item = el('li', {}, el('span', { className: 'ed-model-name', textContent: model.name, title: model.path }),
          el('small', { textContent: model.bytes < 1024 * 1024 ? `${Math.max(1, Math.round(model.bytes / 1024))} Kio` : `${(model.bytes / 1024 / 1024).toFixed(1)} Mio` }));
        const add = el('button', { type: 'button', className: 'ed-mini', textContent: t('Ajouter') });
        add.addEventListener('click', () => ed.addElement('model', { model: model.path, name: model.name.replace(/\.(glb|gltf)$/i, '') }));
        item.append(add);
        return item;
      }))
      : el('p', { className: 'ed-hint', textContent: t('Aucun modèle. Déposez un fichier .glb dans la vue ou importez-le.') }),
    (() => {
      const input = el('input', { type: 'file', accept: '.glb,.gltf', hidden: true, multiple: true });
      input.addEventListener('change', () => { ed.importModels(input.files); input.value = ''; });
      const button = el('button', { type: 'button', className: 'ed-button secondary ed-import', textContent: t('Importer des modèles…') });
      button.addEventListener('click', () => input.click());
      return el('div', {}, button, input);
    })()), 'expert')
  );
}

// Libellé d'un objet de base : son nom lisible, sinon une description déduite de sa forme.
const GEOMETRY_LABELS = { BoxGeometry: 'Boîte', PlaneGeometry: 'Panneau', CylinderGeometry: 'Cylindre', SphereGeometry: 'Sphère',
  CircleGeometry: 'Disque', TorusGeometry: 'Anneau', TubeGeometry: 'Tube', ConeGeometry: 'Cône', LatheGeometry: 'Pièce tournée',
  ExtrudeGeometry: 'Pièce profilée', ShapeGeometry: 'Forme plate', RingGeometry: 'Anneau plat', CapsuleGeometry: 'Capsule' };
export function objectLabel(object) {
  if (object.name) return baseObjectLabel(object.name);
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

export function renderHierarchy(ed, root) {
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
      el('small', { textContent: t(ELEMENT_TYPES[element.type].label) }));
    row.dataset.element = element.id;
    row.addEventListener('click', event => choose(event, item));
    return row;
  });

  // Objets de la scène : arborescence (racines de la scène, enfants dépliables), cibles calculées une fois.
  const scene = vp.engine.scene, counts = nameCounts(scene);
  const removed = new Set(doc.remove), moved = new Set(doc.overrides.map(item => item.target));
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
    el('h3', {}, t('Éléments ajoutés '), el('small', { textContent: String(doc.elements.length) })),
    rows.length ? elementList() : el('p', { className: 'ed-hint', textContent: t('Ajoutez des sapins, cadeaux, lumières, traces ou modèles depuis la bibliothèque.') }),
    el('h3', {}, t('Objets de la scène '), el('small', { textContent: String(roots.length) })),
    el('p', { className: 'ed-hint' }, ...withIcon(t('Maj+clic : sélection multiple · {icon} : sous-objets · double-clic : cadrer.'), 'chevronRight')),
    bases.length ? el('ul', { className: 'ed-list' }, ...bases) : el('p', { className: 'ed-hint', textContent: t('Le studio vide ne contient que le sol et les lumières.') }),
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
function fill(root, ...children) { root.replaceChildren(...children.filter(child => child !== null && child !== undefined && child !== false)); }

function section(title, ...children) {
  return el('section', { className: 'ed-section' }, el('h3', { textContent: title }), ...children);
}

// Niveau d'affichage d'un contrôle (data-level, voir modes.js) ; renvoie le nœud.
const lv = (node, level) => { node.dataset.level = level; return node; };
// Réglages de base d'un élément (couleur, taille) ; les autres paramètres sont au niveau Avancé.
const SIMPLE_PARAMS = new Set(['item', 'colors', 'bulbColor', 'bulb', 'blink', 'sag', 'greenery', 'paper', 'bow', 'ribbon', 'accent', 'wood', 'fabric', 'decor', 'open', 'painted', 'wreath', 'garland', 'color', 'lightColor', 'height', 'width', 'depth', 'radius', 'length', 'size']);
const paramLevel = (type, key) => SIMPLE_PARAMS.has(key) || (type === 'deciduous' && key !== 'seed') ? 'simple' : 'advanced';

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
  const { doc, selection } = ed;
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
      if (rule.type === 'path') return false;
      // Réglage sans effet sur ce modèle (le bois d'un igloo).
      if (!paramActs(element.type, element.params, key)) return false;
      // Longueur et festons viennent alors des points posés.
      if (element.type === 'stringlights' && element.params.points.length > 1 && ['length', 'swags'].includes(key)) return false;
      if (element.type === 'light' && ['angle', 'penumbra'].includes(key)) return element.params.kind === 'spot';
      if (element.type === 'model' && key in type.params && !['overrideMaterial', 'castShadow'].includes(key)) return element.params.overrideMaterial;
      return true;
    }).map(([key, rule]) => lv(localizeOptions(withHelp(field(key, { ...rule, labels: type.valueLabels }, element.params[key], {
      label: paramLabel(element.type, key),
      onInput: value => ed.previewParam(element.id, key, value),
      onCommit: value => ed.updateElement(element.id, item => { item.params[key] = value; }, 'element')
    }), type.help?.[key]), key), paramLevel(element.type, key)));
    const actions = el('div', { className: 'ed-actions' },
      lv(button(t('Dupliquer'), () => ed.duplicate(), 'secondary', 'Ctrl+D'), 'advanced'),
      lv(button(element.hidden ? 'Afficher' : 'Masquer', () => ed.toggleHidden(), 'secondary', 'H'), 'advanced'),
      button(t('Supprimer'), () => ed.deleteSelection(), 'danger', 'Suppr'),
      lv(button('Cadrer', () => ed.viewport.focus(), 'secondary', 'F'), 'advanced'));
    fill(root, 
      el('header', { className: 'ed-inspector-head' }, el('p', { className: 'ed-eyebrow', textContent: t(type.label).toUpperCase() }),
        type.description ? el('p', { className: 'ed-hint ed-type-description', textContent: type.description }) : null,
        el('label', { className: 'ed-field' }, el('span', { className: 'ed-field-label', textContent: t('Nom') }), name),
        el('p', { className: 'ed-hint', textContent: element.id, style: 'font-family:var(--font-mono);margin-top:0' }),
        element.model ? el('p', { className: 'ed-hint', textContent: element.model }) : null,
        element.type === 'light' ? el('p', { className: 'ed-hint', textContent: t('Chaque lumière ajoutée se règle une par une : intensité, couleur et portée.') }) : null),
      section('Transformation', ...transformFields(ed, element, (key, value) => ed.updateElement(element.id, item => { item[key] = value; }, 'transform'))),
      element.type === 'stringlights' ? section(t('Préréglages'), presetGrid(element.params, id => ed.updateElement(element.id, item => { item.params = applyPreset(item.params, id); }, 'element'))) : null,
      section(t('Paramètres'), ...params),
      element.type === 'stringlights' && element.params.points.length > 1 ? section(t('Segments'), ...segmentRows(ed, element)) : null,
      lv(section(t('Paramètres bruts'), el('pre', { className: 'ed-hint', textContent: JSON.stringify(element.params, null, 2), style: 'white-space:pre-wrap;font-family:var(--font-mono)' })), 'expert'),
      actions);
    return;
  }
  if (selection?.kind === 'tree') {
    // Sapin de base : sa première modification le convertit en conifère (même place, même taille).
    const hidden = (doc.hiddenBase ?? []).some(entry => baseTreeKey(entry) === baseTreeKey(selection));
    fill(root,
      el('header', { className: 'ed-inspector-head' }, el('p', { className: 'ed-eyebrow', textContent: 'SAPIN DE LA FORÊT' }), el('h2', { textContent: t('Sapin de base') }),
        el('p', { className: 'ed-hint', textContent: `${selection.species.slice('conifer:'.length)} · instance ${selection.index}`, style: 'font-family:var(--font-mono);margin-top:0' }),
        el('p', { className: 'ed-hint', textContent: t('Le déplacer, le tourner ou le redimensionner le convertit en conifère modifiable ; le sapin d’origine est alors retiré de la scène.') })),
      el('div', { className: 'ed-actions' },
        button('Cadrer', () => ed.viewport.focus(), 'secondary', 'F'),
        hidden ? button(t('Rétablir'), () => ed.toggleHidden(), 'secondary', 'H') : button(t('Supprimer'), () => ed.deleteSelection(), 'danger', 'Suppr')));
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
        el('p', { className: 'ed-hint', textContent: selection.name, style: 'font-family:var(--font-mono);margin-top:0' }),
        object?.name && describeBaseObject(object.name) ? el('p', { className: 'ed-hint ed-type-description', textContent: describeBaseObject(object.name) }) : null,
        el('p', { className: 'ed-hint', textContent: 'Objet procédural : vous pouvez le déplacer, le masquer ou le supprimer (il est alors masqué dans la scène, et rétablissable) ; la modification est enregistrée dans le JSON de la scène.' }),
        object && !object.visible && !hidden ? el('p', { className: 'ed-hint', textContent: 'Variante inactive : masquée par les réglages de la scène (modèle de pied, de tapis…).' }) : null),
      lv(section('Affichage', field('visible', { type: 'bool' }, !hidden, { label: 'Visible', onCommit: () => ed.toggleBase(selection.name) })), 'advanced'),
      section('Transformation', ...transformFields(ed, current, (key, value) => ed.overrideBase(selection.name, { [key]: value }))),
      el('div', { className: 'ed-actions' }, override ? lv(button(t('Rétablir la position d’origine'), () => ed.resetBase(selection.name), 'secondary'), 'advanced') : null,
        lv(button('Cadrer', () => ed.viewport.focus(), 'secondary', 'F'), 'advanced'),
        hidden ? button(t('Rétablir'), () => ed.toggleBase(selection.name), 'secondary', 'H') : button(t('Supprimer'), () => ed.deleteSelection(), 'danger', 'Suppr')),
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
    el('header', { className: 'ed-inspector-head' }, el('p', { className: 'ed-eyebrow', textContent: 'SÉLECTION MULTIPLE' }), el('h2', { textContent: `${items.length} objets` }),
      el('p', { className: 'ed-hint', textContent: 'La poignée déplace, tourne ou met à l’échelle tout le groupe autour de son centre (G, R, S). Maj+clic retire un objet de la sélection.' })),
    section('Objets', el('ul', { className: 'ed-list' }, ...items.map(item => {
      const row = el('li', { className: `ed-row${item === ed.selection ? ' selected' : ''}` }, el('span', {}, typeIcon(item.kind === 'element' ? ed.doc.elements.find(e => e.id === item.id)?.type : 'cube', 14)),
        el('span', { className: 'ed-row-name', textContent: label(item) }), el('small', { textContent: item.kind === 'element' ? t('élément') : t('scène') }));
      row.addEventListener('click', event => event.shiftKey ? ed.toggleSelect(item) : ed.select(item));
      return row;
    }))),
    el('div', { className: 'ed-actions' },
      elements ? button(t('Dupliquer'), () => ed.duplicate(), 'secondary', 'Ctrl+D') : null,
      button('Masquer / afficher', () => ed.toggleHidden(), 'secondary', 'H'),
      button(t('Supprimer'), () => ed.deleteSelection(), 'danger', 'Suppr'),
      button(t('Désélectionner'), () => ed.select(null), 'secondary', 'Échap')));
}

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

function parentButton(text, onClick) {
  const node = button(text, onClick);
  node.prepend(icon('up', 14), ' ');
  return node;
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
  const settings = Object.entries(SCENE_SETTINGS).map(([key, rule]) => {
    const overridden = key in doc.settings;
    const node = withHelp(localizeOptions(field(key, rule, overridden ? doc.settings[key] : ed.baseSettings[key], {
      label: t(rule.label),
      onInput: value => ed.previewSetting(key, value),
      onCommit: value => ed.mutate(d => { d.settings[key] = value; }, 'settings')
    }), key), rule.help && t(rule.help));
    node.classList.toggle('overridden', overridden);
    if (overridden) {
      const reset = el('button', { type: 'button', className: 'ed-reset', title: t('Revenir à la valeur par défaut'), ariaLabel: t('Revenir à la valeur par défaut') }, icon('reset', 14));
      reset.addEventListener('click', event => { event.preventDefault(); ed.mutate(d => { delete d.settings[key]; }, 'settings'); });
      node.querySelector('.ed-field-label').after(reset);
    }
    return node;
  });
  fill(root, 
    el('header', { className: 'ed-inspector-head' }, el('p', { className: 'ed-eyebrow', textContent: custom ? 'FOND PERSONNALISÉ' : t('SURCHARGE D’UNE SCÈNE') }),
      el('h2', { textContent: doc.label.fr || ed.sceneName(doc.id) }),
      el('p', { className: 'ed-hint', textContent: custom ? t('Base : {base} · content/scenes/{id}.json', { base: VALUE_LABELS[doc.base] ?? doc.base, id: doc.id }) : `content/scenes/${doc.id}.json` })),
    custom ? lv(section(t('Identité'), label('fr'), label('en')), 'advanced') : null,
    lv(cameraSection, 'advanced'),
    lv(section('Ambiance', el('p', { className: 'ed-hint' }, ...withIcon(t('Les valeurs marquées {icon} sont propres à cette scène.'), 'reset')), ...settings), 'advanced'),
    custom ? lv(section('Partager', el('p', { className: 'ed-hint', textContent: t('Proposez ce fond à la bibliothèque partagée : il est examiné avant publication, selon des règles à accepter.') }),
      el('div', { className: 'ed-actions' }, button(t('Proposer à la bibliothèque…'), () => ed.share(), 'secondary'))), 'advanced') : null,
    custom ? el('div', { className: 'ed-actions' }, button(t('Supprimer ce fond…'), () => ed.confirmDeleteScene(), 'danger')) : null);
}

export { PARAM_LABELS };
