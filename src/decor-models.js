import { BUILTIN_DECOR_MODELS, COMPONENT_PRESETS, resolveComponent, setCustomComponents as setPresets } from './component-models.js';

// Familles du décor (table intégrée : src/component-models.js) et leurs choix, modèles
// personnalisés de content/components/<famille>/ compris (libellé = name.fr). Le premier
// choix est aussi la valeur à utiliser pour une ancienne sauvegarde.
export const decorModels = Object.fromEntries(Object.entries(BUILTIN_DECOR_MODELS).map(([family, spec]) => [family, {
  label: spec.label, scenes: spec.scenes,
  choices: choicesOf(family)
}]));

function choicesOf(family) {
  return Object.fromEntries(COMPONENT_PRESETS[family].map(preset => [preset.id, preset.name.fr]));
}

// Modèle intégré dont le builder construit ce choix (un choix intégré est sa propre base).
export function decorBase(family, id) {
  return resolveComponent(family, id).base;
}

// Réglages où chaque famille du décor vaut sa base : les builders, qui comparent aux ids
// intégrés ('granite', 'tapers'…), construisent ainsi les modèles personnalisés.
// Contrat des builders : chaque famille *Model vaut l'id de sa base intégrée (que le code de construction
// sait dessiner) et decorParams[famille] porte les paramètres du modèle choisi (défauts neutres si absent).
export function resolveDecorSettings(settings) {
  if (settings?.decorParams) return settings;
  const result = { ...settings }, decorParams = {};
  for (const family of Object.keys(decorModels)) {
    if (!(family in result)) continue;
    decorParams[family] = resolveComponent(family, result[family]).params;
    result[family] = decorBase(family, result[family]);
  }
  result.decorParams = decorParams;
  return result;
}

// Paramètres du modèle choisi pour une famille, depuis des réglages résolus ou non.
export function decorParams(settings, family) {
  return settings?.decorParams?.[family] ?? resolveComponent(family, settings?.[family]).params;
}

// Id personnalisé → bases possibles (toutes familles), pour selectVariant qui ne connaît pas la famille.
const customBases = new Map();
function indexCustomBases() {
  customBases.clear();
  for (const list of Object.values(COMPONENT_PRESETS)) {
    for (const preset of list) if (preset.custom && preset.base !== preset.id) customBases.set(preset.id, [...(customBases.get(preset.id) ?? []), preset.base]);
  }
}
indexCustomBases();

// Mise à jour à chaud (éditeur, après un enregistrement) : presets personnalisés remplacés
// (voir component-models.js), puis choix des menus et bases recalculés en place.
export function setCustomComponents(files) {
  setPresets(files);
  for (const family of Object.keys(decorModels)) decorModels[family].choices = choicesOf(family);
  indexCustomBases();
  return decorModels;
}

// Les géométries partagent leurs matériaux et restent attachées à la scène :
// son parcours de libération couvre aussi les variantes masquées.
// Un id personnalisé affiche la variante de sa base (ambiguïté entre familles : la base
// présente dans le groupe l'emporte ; resolveDecorSettings en amont lève toute ambiguïté).
export function selectVariant(group, id) {
  // Un intégré remplacé par un fichier de base différente suit aussi sa nouvelle base.
  const base = customBases.get(id)?.find(name => group.children.some(child => child.name === name));
  if (base) id = base;
  group.visible = id !== 'none';
  for (const child of group.children) child.visible = child.name === id;
}
