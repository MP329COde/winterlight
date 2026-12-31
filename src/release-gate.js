// Nouveautés sorties par vagues : chaque type d'élément, variante ou page porte la version qui le révèle.
// Module pur (lisible par les outils et les tests). RELEASE vaut null en développement : tout est visible.
// Sur la branche de publication, il vaut la version en cours (« 0.6 ») : le reste n'existe pas pour
// l'utilisateur, et un élément verrouillé trouvé dans une scène est ignoré sans erreur.
// Nouveauté absente de la table : un test échoue. Lui donner ici sa version cible.
export const RELEASE = null;

export const ELEMENT_RELEASES = {
  '0.5': ['hearthcustom', 'ornament', 'terrain', 'keepsake', 'decorcopy', 'tree', 'conifer', 'gift', 'candle', 'light', 'primitive', 'model', 'tracks', 'snowdrift', 'snowman', 'lantern', 'logpile', 'sled'],
  '0.6': ['stocking', 'wreath', 'nutcracker', 'stringlights', 'lightstar', 'candycane', 'timber', 'fence', 'streetlamp', 'bench', 'mailbox', 'brazier', 'campfire'],
  '0.7': ['furniture', 'tabletop', 'present', 'toy', 'fixture', 'window', 'door', 'frontdoor'],
  '0.8': ['house', 'garden', 'yarddecor', 'lightdecor', 'reindeer', 'santa', 'santasleigh', 'marketstall', 'deciduous', 'cobblepath', 'drystonewall', 'icicles'],
  '0.9': ['wall', 'roof', 'slab', 'stairs', 'railing', 'glazing'],
  '1.0': ['ground', 'river', 'icelake', 'icepond', 'icesculpture', 'frozenfountain', 'horizon', 'carousel', 'bandstand', 'woodbridge', 'lightarch', 'customhouse', 'bridge', 'wirefence', 'gate']
};

// Variantes plus tardives que leur élément : type → version → valeurs du paramètre « item ».
export const ITEM_RELEASES = { garden: { '1.0': ['igloo', 'snowfort', 'birdbath', 'pump', 'fireworks'] } };

// Pages et fonctions de l'application.
export const FEATURE_RELEASES = { eclairage: '0.7', decor: '0.8', editeur: '0.9', assistant: '0.9', trace: '0.9' };

const rank = version => { const [major, minor] = String(version).split('.').map(Number); return major * 1000 + minor; };
export const released = (version, current = RELEASE) => current === null || (version !== undefined && rank(version) <= rank(current));

const versionOf = new Map(Object.entries(ELEMENT_RELEASES).flatMap(([version, types]) => types.map(type => [type, version])));
export const elementRelease = type => versionOf.get(type);
export const elementReleased = (type, current = RELEASE) => released(versionOf.get(type), current);
export const elementLocked = (type, current = RELEASE) => versionOf.has(type) && !elementReleased(type, current);
export const featureReleased = (id, current = RELEASE) => !Object.hasOwn(FEATURE_RELEASES, id) || released(FEATURE_RELEASES[id], current);

/** Retire d'une table de types ce qui n'est pas encore sorti (types entiers, puis variantes). */
export function applyReleaseGate(types, current = RELEASE) {
  if (current === null) return types;
  for (const type of Object.keys(types)) if (!elementReleased(type, current)) delete types[type];
  for (const [type, byVersion] of Object.entries(ITEM_RELEASES)) {
    const item = types[type]?.params.item;
    if (!item) continue;
    const late = new Set(Object.entries(byVersion).filter(([version]) => !released(version, current)).flatMap(([, values]) => values));
    item.values = item.values.filter(value => !late.has(value));
  }
  return types;
}
