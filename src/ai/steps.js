// Actions courtes et dans l'ordre : règles imposées à l'agent intégré (les petits modèles ignorent
// les consignes du prompt). Module pur.
export const BATCH_LIMITS = { add_elements: ['elements', 8], update_elements: ['updates', 8], build_models: ['models', 2] };
const STRUCTURE_SIZE = 3; // m : à partir de là, une pièce relève de l'architecture.

// Les petits modèles envoient parfois les listes sous forme de texte JSON.
const parsed = value => { if (typeof value !== 'string') return value; try { return JSON.parse(value); } catch { return value; } };
const big = list => Array.isArray(list) && list.some(value => Math.abs(Number(value)) >= STRUCTURE_SIZE);
export const isStructure = parts => Array.isArray(parts) && parts.some(part => big(part?.size)
  || big(part?.repeat?.offset?.map(value => value * ((part.repeat.count ?? 1) - 1))));

// Lot trop grand : seul le début est exécuté, le reste est à renvoyer (le travail écrit n'est pas perdu).
export function limitBatch(name, args) {
  const [key, max] = BATCH_LIMITS[name] ?? [];
  const list = parsed(args?.[key]);
  if (!key || !Array.isArray(list)) return { args, note: '' };
  if (list.length <= max) return { args: { ...args, [key]: list }, note: '' };
  const left = list.slice(max).map(item => item?.name ?? item?.id ?? item?.type ?? '?');
  return { args: { ...args, [key]: list.slice(0, max) },
    note: `\nLot trop grand : ${max} au plus par appel. PAS ENCORE faits (${left.length}) : ${left.join(', ')}. Envoie-les dans les appels suivants, ${max} au plus à la fois.` };
}

// Reproduction d'une photo dans un décor vide : caméra, puis architecture, puis le reste.
export function orderError(name, args, progress) {
  if (!progress) return null;
  const places = name === 'use_asset' ? !!args?.place : name === 'add_elements';
  if ((name === 'build_room' || name === 'furnish') && progress.analysis === false) return 'Commence par analyze : la fiche détaillée de la photo.';
  if ((name === 'build_room' || name === 'furnish') && progress.plan === false) return 'Commence par plan : une tâche par élément de la photo.';
  const builds = name === 'build_model' || name === 'build_models' || name === 'blender_python';
  if (!places && !builds) return null;
  if (progress.analysis === false) return 'Commence par analyze : la fiche détaillée de la photo (caméra, pièce, chaque élément).';
  if (progress.plan === false) return 'Commence par plan : une tâche par élément de la photo (sol, murs, baies, plafond, mezzanine, escalier, extérieur, meubles…).';
  if (!progress.camera) return 'Ordre à respecter : pour un intérieur, commence par build_room ; sinon appelle d’abord set_camera (cadrage de la photo), puis set_scene_settings.';
  const primitives = name === 'add_elements' && [parsed(args.elements)].flat().every(item => item?.type === 'primitive');
  if (places && !progress.structure && !primitives) {
    return 'Ordre à respecter : construis d’abord l’architecture (sol, puis murs et baies, puis plafond, puis mezzanine et escalier), un objet par build_model avec « place ». Le mobilier et les petits objets viennent après.';
  }
  return null;
}

export function noteProgress(name, args, progress) {
  if (!progress) return;
  if (name === 'analyze') progress.analysis = true;
  if (name === 'plan') progress.plan = true;
  if (name === 'build_room') progress.camera = progress.structure = true;
  if (name === 'set_camera') progress.camera = true;
  const models = name === 'build_model' ? [args] : name === 'build_models' ? [parsed(args?.models)].flat() : [];
  if (models.some(model => model?.place && isStructure(parsed(model.parts)))) progress.structure = true;
  if (name === 'add_elements' && [parsed(args?.elements)].flat().some(item => item?.type === 'primitive' && big(item.scale))) progress.structure = true;
}

// Boucle : le même objet (mêmes pièces) reconstruit sans fin, une copie par appel.
export const MAX_REPEATS = 3;
export function repeatError(name, args, history) {
  // Étapes de préparation refaites en boucle : trois fois au plus par demande.
  if (name === 'analyze' || name === 'plan' || name === 'build_room') {
    history[name] = (history[name] ?? 0) + 1;
    if (history[name] > 3) return `« ${name} » a déjà été fait 3 fois : ne le rappelle plus. Étape suivante : ${name === 'analyze' ? 'plan puis build_room' : name === 'plan' ? 'build_room' : 'furnish, puis compare et retouches'}.`;
  }
  if (name !== 'build_model' || args?.id) return null;
  const key = JSON.stringify((Array.isArray(parsed(args?.parts)) ? parsed(args.parts) : []).map(part => [part.shape, part.size]));
  history.count = history.key === key ? history.count + 1 : 1;
  history.key = key;
  return history.count > MAX_REPEATS
    ? 'Le même objet a déjà été construit 3 fois : ne le reconstruis pas. Pour des copies, appelle arrange_copies avec l’id du premier ; sinon passe à l’élément suivant de la photo (mobilier, sapin, cadeaux, lumières).'
    : null;
}
