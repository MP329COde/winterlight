import { mergeStaticMeshes } from './static-merge.js';

// Fusion des pièces immobiles d'un élément de scène (lot de décor ajouté par l'utilisateur).
//
// Un élément est un petit assemblage : chaque pièce coûte un appel de dessin. On ne fusionne que ce qui
// ne bouge jamais. Pour le savoir sans lire le code des animations, on les rejoue à des instants irréguliers
// de 0 à 120 s (avec les trois états de vent) et l'on compare chaque nœud à son état initial : position,
// rotation, échelle, visibilité, et géométrie (version de l'attribut position). Tout nœud qui a bougé, ou dont
// un descendant a bougé, reste à part. La racine peut bouger : la fusion se fait dans son repère.

const DURATION = 120;
const SAMPLES = 60;
const WINDS = [-.8, 0, .9];

// Instants irréguliers, espacés de 2 s ± 0,4 s : écart minimal 1,2 s, donc aucun geste d'une
// durée supérieure à 1,2 s n'échappe à la détection, quelle que soit sa période (ex. 14 s).
export function sampleTimes() {
  const times = [];
  let seed = 7;
  for (let i = 0; i < SAMPLES; i++) {
    seed = seed * 16807 % 2147483647;
    const jitter = (seed / 2147483647 - .5) * .8;
    times.push(Math.min(DURATION - .5, i * 2 + 1 + jitter));
  }
  return times;
}

function snapshot(node) {
  return {
    position: node.position.clone(), quaternion: node.quaternion.clone(), scale: node.scale.clone(),
    visible: node.visible, geometry: node.geometry ?? null, version: node.geometry?.attributes.position?.version
  };
}

function changed(node, before) {
  return node.visible !== before.visible || !node.position.equals(before.position) || !node.quaternion.equals(before.quaternion)
    || !node.scale.equals(before.scale) || (node.geometry ?? null) !== before.geometry
    || node.geometry?.attributes.position?.version !== before.version;
}

// Renvoie le nombre d'appels de dessin économisés. built : { object, animate?(time, settings), dispose() }.
export function mergeElement(built, { settings = {} } = {}) {
  const root = built?.object;
  // Une racine qui est elle-même un maillage ne peut pas être fusionnée (elle porte l'élément).
  if (!root || root.isMesh || !built.animate) return 0;
  const nodes = [];
  root.traverse(node => nodes.push(node));
  root.updateWorldMatrix(true, true);
  built.animate(0, settings);
  const start = new Map(nodes.map(node => [node, snapshot(node)]));
  const moving = new Set();
  sampleTimes().forEach((time, i) => {
    built.animate(time, { ...settings, wind: WINDS[i % WINDS.length] });
    for (const node of nodes) if (!moving.has(node) && changed(node, start.get(node))) moving.add(node);
  });
  // État d'origine remis avant la fusion.
  built.animate(0, settings);
  // Un nœud mobile reste à part avec ses descendants. Ses ancêtres ne sont écartés que pour eux-mêmes (retirer un
  // maillage fusionné emporterait la pièce mobile qu'il porte) : leurs autres pièces immobiles sont fusionnées.
  const skip = new Set(), keep = new Set();
  for (const node of moving) {
    if (node !== root) skip.add(node);
    for (let parent = node.parent; parent && parent !== root; parent = parent.parent) keep.add(parent);
  }
  const before = new Set(root.children);
  const saved = mergeStaticMeshes(root, { skip, keep });
  if (saved) {
    // Les géométries fusionnées sont libérées avec l'élément, même si son dispose() ne parcourt pas le groupe.
    const created = root.children.filter(child => !before.has(child));
    const dispose = built.dispose;
    built.dispose = () => { dispose?.(); created.forEach(mesh => mesh.geometry.dispose()); };
  }
  return saved;
}
